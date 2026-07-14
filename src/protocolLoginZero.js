/**
 * Absolute zero-browser login orchestrator.
 * No browser process / CDP. BotGuard runs in jsdom + src/env.js fingerprint.
 * HTTP via undici + CookieJar + Google exact headers.
 *
 * MI613e/B4hajb payloads are built by deep-patching a captured live template
 * (src/fixtures/*_inner.json) so nested OAuth session blobs match Google's shape.
 */
import { readFileSync } from 'node:fs';
import { generateKeyPairSync } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  CookieJar,
  resolveProxy,
  installProxy,
  jarFetch,
  absUrl,
  batchUrl,
  batchBody,
  googleBatch,
} from './httpJar.js';
import {
  extractBotguardPack,
  extractWizContext,
  mintBotguardToken,
  rankBgTokenCandidates,
  decodeR52,
} from './botguardMint.js';
import { OPENAUTH, RPC } from './env.js';

export function initialPostAuthReferer(documentUrl) {
  return new URL(documentUrl).origin + '/';
}

export function advancePostAuthNavigation(
  currentUrl,
  target,
  referer,
  { metaRefresh = false } = {}
) {
  let url = absUrl(currentUrl, target);
  if (metaRefresh && url) url = url.replace(/#.*$/, '');
  return {
    url,
    referer: metaRefresh ? new URL(currentUrl).origin + '/' : referer,
  };
}

/**
 * Resolve mint host for zero-browser path.
 * Default is always jsdom+env.js (criterion 1+4). Chrome/CDP is never default.
 * OPENCODE_MINT_ENGINE=jsdom|env forces jsdom; any other value is ignored on zero path
 * (use OPENCODE_LOGIN_MODE=pure|browser for Chromium-assisted fallback).
 */
export function resolveZeroMintEngine() {
  const raw = (process.env.OPENCODE_MINT_ENGINE || 'jsdom').toLowerCase();
  if (raw === 'jsdom' || raw === 'env' || raw === 'zero') return 'jsdom';
  // Explicit non-jsdom engines are not allowed on absolute zero path
  return 'jsdom';
}

/**
 * Classify MI613e response: accepted TL vs gf.uicd reject.
 * Pure helper for mint-acceptance probes and unit tests.
 * @param {string} miResponseText
 * @returns {{ TL: boolean, uicd: boolean, firstAuth: boolean, pwd: boolean, tlValue: string|null }}
 */
export function assertMiAcceptsToken(miResponseText) {
  const text = miResponseText || '';
  // Prefer full TL from session pairs (often 64 chars); extractTL walk can
  // still work but pairs path is authoritative for B4hajb.
  const pairs = extractMiSessionPairs(text);
  const walked =
    extractTLFromText(text) || extractTL(parseWrbFr(text, 'MI613e')?.data);
  let tlValue = pairs.TL || walked || null;
  if (pairs.TL && walked && pairs.TL.length >= walked.length) tlValue = pairs.TL;
  else if (walked && (!pairs.TL || walked.length > pairs.TL.length)) tlValue = walked;
  return {
    TL: !!tlValue,
    uicd: text.includes('gf.uicd'),
    firstAuth: text.includes('FIRST_AUTH') || text.includes('firstAuth'),
    pwd: /challenge\/pwd/.test(text),
    tlValue: tlValue || null,
  };
}

/**
 * Mint a BotGuard bang token inside jsdom + env.js (only JS host on zero path).
 * @param {{ email: string, html: string, pageUrl: string, cookie?: string }} pack
 * @returns {Promise<{ token: string, tokenCandidates: string[], engine: 'jsdom', bang: boolean, meta?: object }>}
 */
export async function mintAcceptedBgToken({
  email,
  html,
  pageUrl,
  cookie,
  jar,
  program,
  interpreter,
}) {
  const pack = extractBotguardPack(html);
  pack.pageUrl = pageUrl;
  pack.email = email;
  pack.html = html;
  // Prefer explicit program/interpreter (mint_tl_hunt path) when provided
  if (typeof program === 'string' && program.length > 500) pack.program = program;
  if (typeof interpreter === 'string' && interpreter.length > 100)
    pack.interpreter = interpreter;
  const cookieStr =
    cookie ||
    (jar && typeof jar.header === 'function'
      ? jar.header(pageUrl) || jar.header('https://accounts.google.com/')
      : '') ||
    '';
  if (cookieStr) pack.cookie = cookieStr;
  if (jar) pack.jar = jar;
  const mint = await mintBotguardToken(pack);
  if (!mint.bang || !mint.token?.startsWith('!')) {
    throw new LoginError(
      'BotGuard mint failed (no ! token). attempts=' +
        JSON.stringify(
          mint.diagnostic ||
            mint.attempts?.map((a) => ({ label: a.label, bang: a.bang, len: a.len, err: a.err }))
        )?.slice(0, 400)
    );
  }
  const rawCands = Array.isArray(mint.tokenCandidates)
    ? mint.tokenCandidates
    : [mint.token];
  const ranked =
    Array.isArray(mint.rankedCandidates) && mint.rankedCandidates.length
      ? mint.rankedCandidates
      : rankBgTokenCandidates(rawCands, Number(process.env.OPENCODE_MINT_CANDIDATE_LIMIT || 8));
  const best = ranked[0]?.token || mint.token;
  return {
    token: best,
    tokenCandidates: ranked.map((x) => x.token),
    rankedCandidates: ranked,
    engine: 'jsdom',
    bang: true,
    meta:
      mint.diagnostic ||
      mint.attempts?.map((a) => ({ label: a.label, bang: a.bang, len: a.len, err: a.err })),
  };
}

const __dirname = dirname(fileURLToPath(import.meta.url));
const FIX = join(__dirname, 'fixtures');

export class LoginError extends Error {
  constructor(message) {
    super(message);
    this.name = 'LoginError';
  }
}

function newState() {
  return 'mgr-' + Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2);
}

function loadInnerFixture(name) {
  return JSON.parse(readFileSync(join(FIX, name), 'utf8'));
}

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Chrome sends an uncompressed P-256 public point in p37[4]. A random 65-byte
 * blob has the right length but is almost never a valid curve point and is
 * rejected by MI as gf.uicd.
 */
function generateDeviceProof() {
  const { publicKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const spki = publicKey.export({ type: 'spki', format: 'der' });
  const point = spki.subarray(-65);
  if (point.length !== 65 || point[0] !== 4) {
    throw new Error('unexpected P-256 public key encoding');
  }
  return point.toString('base64');
}

/**
 * Deep-walk and replace session fields in a captured payload template.
 * Bare UUIDs (not only under key "state"/"nonce") must be remapped — live
 * payloads put OAuth state at p37[3][5][14] without a key wrapper.
 */
export function patchSessionFields(node, wiz, { email, password, bgToken, TL, view, fixtureUuids } = {}) {
  if (node == null) return node;
  if (Array.isArray(node)) {
    // identity-signin-* token pair
    if (
      node.length === 2 &&
      typeof node[0] === 'string' &&
      node[0].startsWith('identity-signin-') &&
      typeof node[1] === 'string' &&
      bgToken
    ) {
      if (!view || node[0] === view || node[0].includes(view)) {
        node[1] = bgToken;
      }
    }
    // key/value pairs used throughout Google payloads
    if (node.length === 2 && typeof node[0] === 'string') {
      const k = node[0];
      if (k === 'dsh' && wiz.dsh) node[1] = Array.isArray(node[1]) ? [wiz.dsh] : wiz.dsh;
      if (k === 'rart' && wiz.rart) node[1] = Array.isArray(node[1]) ? [wiz.rart] : wiz.rart;
      if (k === 'continue' && wiz.continue)
        node[1] = Array.isArray(node[1]) ? [wiz.continue] : wiz.continue;
      if (k === 'state' && wiz.state) node[1] = Array.isArray(node[1]) ? [wiz.state] : wiz.state;
      if (k === 'nonce' && wiz.nonce) node[1] = Array.isArray(node[1]) ? [wiz.nonce] : wiz.nonce;
      if (k === 'client_id' && wiz.client_id)
        node[1] = Array.isArray(node[1]) ? [wiz.client_id] : wiz.client_id;
      if (k === 'redirect_uri' && wiz.redirect_uri)
        node[1] = Array.isArray(node[1]) ? [wiz.redirect_uri] : wiz.redirect_uri;
      if (k === 'TL' && TL) node[1] = TL;
      // The value under an explicit nonce/state pair is already patched above.
      // Do not recurse into its UUID and reinterpret nonce as the OAuth state.
      if (k === 'nonce' || k === 'state') return node;
    }
    for (let i = 0; i < node.length; i++) {
      const v = node[i];
      if (typeof v === 'string') {
        // dsh tokens
        if (/^S-?\d+:\d+$/.test(v) && wiz.dsh) node[i] = wiz.dsh;
        // rart
        else if (v.startsWith('ANgoxc') && wiz.rart) node[i] = wiz.rart;
        // consent continue
        else if (v.includes('signin/oauth/consent') && wiz.continue) node[i] = wiz.continue;
        // client id
        else if (v.includes('apps.googleusercontent.com') && wiz.client_id) node[i] = wiz.client_id;
        // bare OAuth state UUID (p37[3][5][14] and similar) — not key-wrapped
        else if (UUID_RE.test(v) && wiz.state && fixtureUuids?.has(v)) node[i] = wiz.state;
        // emails
        else if (email && /@/.test(v) && /rogurgaonkvs|@/.test(v)) {
          if (v.includes('@')) node[i] = email;
        }
      } else {
        patchSessionFields(v, wiz, { email, password, bgToken, TL, view, fixtureUuids });
      }
    }
    return node;
  }
  return node;
}

function collectUuids(node, out = new Set()) {
  if (typeof node === 'string' && UUID_RE.test(node)) out.add(node);
  else if (Array.isArray(node)) for (const x of node) collectUuids(x, out);
  return out;
}

/**
 * Build MI613e params by patching a real captured template.
 * Locale/checkConnection match live Chrome (CN + empty youtube probe).
 */
export function buildMi613eParams({
  email,
  bgToken,
  wiz,
  checkConnection = '',
  locale = 'CN',
  deviceProof,
  templateName = 'legacy',
} = {}) {
  const inner = loadInnerFixture(
    templateName === 'current' ? 'mi613e_inner_current.json' : 'mi613e_inner.json'
  );
  const fixtureUuids = collectUuids(inner);
  // clone
  const p = JSON.parse(JSON.stringify(inner));
  p[1] = email;
  // locale / connection hints — live Chrome sends CN + ["","",0]
  if (typeof p[21] === 'string') p[21] = locale || p[21] || 'CN';
  if (Array.isArray(p[23])) {
    if (checkConnection) p[23] = [checkConnection, 'youtube', 1];
    else p[23] = ['', '', 0];
  }
  // session root
  if (Array.isArray(p[37])) {
    p[37][0] = wiz.dsh;
    if (Array.isArray(p[37][2]?.[0])) {
      p[37][2][0] = ['identity-signin-identifier', bgToken];
    }
    // p37[4] is session device proof (65-byte btoa EC-like blob). Prefer
    // caller-provided; else synthesize fresh random (stale fixture is worse).
    if (deviceProof) p[37][4] = deviceProof;
    else p[37][4] = generateDeviceProof();
  }
  patchSessionFields(p, wiz, {
    email,
    bgToken,
    view: 'identity-signin-identifier',
    fixtureUuids,
  });
  // ensure identifier token after walk
  if (Array.isArray(p[37]?.[2]?.[0])) {
    p[37][2][0] = ['identity-signin-identifier', bgToken];
  }
  // force bare state/nonce slots that may sit outside key pairs
  if (wiz.state && Array.isArray(p[37]?.[3]?.[5]) && typeof p[37][3][5][14] === 'string') {
    p[37][3][5][14] = wiz.state;
  }
  if (wiz.nonce && Array.isArray(p[37]?.[3]?.[1]?.[6])) {
    for (const pair of p[37][3][1][6]) {
      if (Array.isArray(pair) && pair[0] === 'nonce') pair[1] = wiz.nonce;
      if (Array.isArray(pair) && pair[0] === 'state') pair[1] = wiz.state;
    }
  }
  // Current Chrome appends an unkeyed null plus a nested [null, redirect_uri]
  // after the OAuth session slots. Without this exact shape MI returns gf.uicd;
  // a flat redirect string only reaches the generic payload validator.
  const sessionSlots = p[37]?.[3]?.[5];
  if (
    wiz.redirect_uri &&
    Array.isArray(sessionSlots) &&
    !(sessionSlots.length >= 2 &&
      sessionSlots[sessionSlots.length - 2] === null &&
      Array.isArray(sessionSlots[sessionSlots.length - 1]) &&
      sessionSlots[sessionSlots.length - 1].length === 2 &&
      sessionSlots[sessionSlots.length - 1][0] === null &&
      sessionSlots[sessionSlots.length - 1][1] === wiz.redirect_uri)
  ) {
    sessionSlots.push(null, [null, wiz.redirect_uri]);
  }
  return p;
}

/**
 * Build B4hajb params by patching captured template.
 *
 * chrome_click_next live pwd URL uses empty checkConnection/checkedDomains
 * and pstMsg=0. Stale fixture had youtube:1230 / pstMsg=1 and caused wrb
 * null [3] even after MI613e TL:true (dual-login residual 2026-07-14).
 */
export function buildB4hajbParams({
  password,
  bgToken,
  wiz,
  TL,
  rartSession,
  sessionPairs,
}) {
  const inner = loadInnerFixture('b4hajb_inner.json');
  const p = JSON.parse(JSON.stringify(inner));
  // password slot: [1,null,null,null,[password,null,1]]
  if (Array.isArray(p[3]?.[4])) {
    p[3][4][0] = password;
  }
  patchSessionFields(p, wiz, {
    password,
    bgToken,
    TL,
    view: 'identity-signin-password',
  });
  // force password token + TL + chrome-shaped session kv
  const force = {
    TL: TL || sessionPairs?.TL,
    rart: rartSession || sessionPairs?.rart || wiz?.rart,
    dsh: sessionPairs?.dsh || wiz?.dsh,
    continue: sessionPairs?.continue || wiz?.continue,
    client_id: sessionPairs?.client_id || wiz?.client_id,
    state: sessionPairs?.state || wiz?.state,
    nonce: sessionPairs?.nonce || wiz?.nonce,
    redirect_uri: sessionPairs?.redirect_uri || wiz?.redirect_uri,
    // Match live chrome pwd hop (not fixture youtube probe)
    checkConnection:
      sessionPairs?.checkConnection != null
        ? sessionPairs.checkConnection
        : '',
    checkedDomains:
      sessionPairs?.checkedDomains != null ? sessionPairs.checkedDomains : '',
    pstMsg: sessionPairs?.pstMsg != null ? String(sessionPairs.pstMsg) : '0',
    cid: sessionPairs?.cid || '3',
    app_domain: sessionPairs?.app_domain || 'https://auth.opencode.ai',
  };
  const walkForce = (node) => {
    if (!Array.isArray(node)) return;
    if (node.length === 2 && node[0] === 'identity-signin-password') node[1] = bgToken;
    if (node.length === 2 && typeof node[0] === 'string' && force[node[0]] != null) {
      node[1] = force[node[0]];
    }
    for (const x of node) walkForce(x);
  };
  walkForce(p);
  // also set rart on session row if present
  if (Array.isArray(p[4]) && force.rart) {
    p[4][0] = force.rart;
  }
  if (Array.isArray(p[4]) && force.continue) {
    p[4][4] = force.continue;
  }
  if (Array.isArray(p[4]) && force.client_id) {
    p[4][7] = force.client_id;
  }
  return p;
}

/**
 * Pull session kv pairs from MI613e batchexecute text (escaped or plain).
 * Used to align B4hajb continue/dsh/rart with the accepted email hop.
 */
export function extractMiSessionPairs(miText) {
  const pairs = {};
  if (!miText) return pairs;
  const keys = [
    'TL',
    'cid',
    'continue',
    'dsh',
    'rart',
    'client_id',
    'state',
    'nonce',
    'redirect_uri',
    'flowName',
    'service',
    'checkConnection',
    'checkedDomains',
    'pstMsg',
    'app_domain',
    'o2v',
    'opparams',
    'scope',
    'response_type',
  ];
  const keySet = new Set(keys);
  const re = /\\?"([A-Za-z_]+)\\?"\s*,\s*\\?"([^"\\]*)/g;
  let m;
  while ((m = re.exec(miText))) {
    if (!keySet.has(m[1])) continue;
    pairs[m[1]] = m[2]
      .replace(/\\u003d/g, '=')
      .replace(/\\u0026/g, '&')
      .replace(/\\u003d/g, '=');
  }
  return pairs;
}

/**
 * Parse batchexecute wrb.fr payload.
 */
export function parseWrbFr(text, rpcid) {
  if (!text) return null;
  for (const line of text.split('\n')) {
    if (!line.includes('wrb.fr')) continue;
    try {
      const arr = JSON.parse(line);
      const payload = arr.find((x) => x[0] === 'wrb.fr' && (!rpcid || x[1] === rpcid));
      if (!payload) continue;
      if (payload[2] == null) return { empty: true, raw: payload };
      const data = typeof payload[2] === 'string' ? JSON.parse(payload[2]) : payload[2];
      return { data, raw: payload };
    } catch {
      /* next line */
    }
  }
  return null;
}

export function extractTL(miData) {
  if (!miData) return null;
  // Walk nested arrays for ["TL", value] pairs (preferred)
  const walk = (node) => {
    if (!node) return null;
    if (Array.isArray(node)) {
      if (
        node.length === 2 &&
        node[0] === 'TL' &&
        typeof node[1] === 'string' &&
        node[1].length > 8
      ) {
        return node[1];
      }
      for (const x of node) {
        const hit = walk(x);
        if (hit) return hit;
      }
    }
    return null;
  };
  const nested = walk(miData);
  if (nested) return nested;
  // Fallback regex on stringified / raw text
  const s = typeof miData === 'string' ? miData : JSON.stringify(miData);
  const m =
    s.match(/"TL","([^"]+)"/) ||
    s.match(/\\"TL\\",\\"([^\\"]+)/) ||
    s.match(/\["TL","([^"]+)"\]/);
  return m ? m[1] : null;
}

/**
 * Extract TL from raw batchexecute response text (handles escaped JSON).
 */
export function extractTLFromText(text) {
  if (!text) return null;
  const parsed = parseWrbFr(text, 'MI613e');
  if (parsed?.data) {
    const tl = extractTL(parsed.data);
    if (tl) return tl;
  }
  const m =
    text.match(/\\"TL\\",\\"([^\\"]+)/) ||
    text.match(/"TL","([^"]+)"/) ||
    text.match(/\[\\"TL\\",\\"([^\\"]+)/);
  return m ? m[1] : null;
}

export function extractChallengePath(miData) {
  if (!miData) return null;
  const s = typeof miData === 'string' ? miData : JSON.stringify(miData);
  const m =
    s.match(/"(\/v3\/signin\/challenge\/[^"]+)"/) ||
    s.match(/\\(\/v3\/signin\/challenge\/[^\\"]+)/);
  return m ? m[1].replace(/\\/g, '') : null;
}

/**
 * Extract CheckCookie continue URL from B4hajb batchexecute body.
 * Prefer parseWrbFr walk (handles nested JSON string payload). Regex
 * fallback for partial/truncated dumps.
 */
export function extractCheckCookieUrl(b4Text) {
  if (!b4Text) return null;
  const walk = (node) => {
    if (typeof node === 'string') {
      if (node.includes('CheckCookie') && node.startsWith('http')) {
        return node
          .replace(/\\u003d/gi, '=')
          .replace(/\\u0026/gi, '&')
          .replace(/\\u003f/gi, '?');
      }
      return null;
    }
    if (Array.isArray(node)) {
      for (const x of node) {
        const hit = walk(x);
        if (hit) return hit;
      }
    }
    return null;
  };
  const parsed = parseWrbFr(b4Text, 'B4hajb');
  if (parsed?.data) {
    const fromTree = walk(parsed.data);
    if (fromTree) return fromTree;
  }
  // Fallback: unescape then plain match
  if (/CheckCookie/i.test(b4Text)) {
    const unesc = b4Text
      .replace(/\\u003d/gi, '=')
      .replace(/\\u0026/gi, '&')
      .replace(/\\\//g, '/')
      .replace(/\\"/g, '"');
    const m = unesc.match(
      /https:\/\/accounts\.google\.com\/CheckCookie\?[^"\s\\]{20,}/
    );
    if (m) return m[0].replace(/[\]\},]+$/, '');
  }
  return null;
}

/**
 * Absolute zero-browser login.
 * Stages:
 *   1) undici OpenAuth → identifier HTML
 *   2) mintAcceptedBgToken (jsdom + env.js only — no Chromium process)
 *   3) undici MI613e → B4hajb → google/callback → auth cookie
 *
 * Chromium-assisted login lives under OPENCODE_LOGIN_MODE=pure|browser only.
 *
 * @param {{email:string,password:string}} account
 * @param {{proxy?:string|null, onManualChallenge?:Function}} [opts]
 * @returns {Promise<{authCookie:string, expiresAt:number, meta:object}>}
 */
export async function loginAccountZeroBrowser(account, opts = {}) {
  if (!account?.email || !account?.password) {
    throw new LoginError('zero-browser login requires email and password');
  }

  const proxy = opts.proxy !== undefined ? opts.proxy : resolveProxy();
  const prev = installProxy(proxy);
  const jar = new CookieJar();
  const mintEngine = resolveZeroMintEngine();
  const meta = {
    mode: 'zero-browser',
    mintEngine,
    hops: [],
    mint: null,
    mint2: null,
    miStatus: null,
    b4Status: null,
    cbStatus: null,
  };

  try {
    // ── Stage A+B+C: fresh OpenAuth session + jsdom mint + MI613e ──
    // mint_tl_hunt (2026-07-14): jsdom MI TL:true is real but rare (~1/60) and
    // only observed on *fresh* OAuth sessions (new html/wiz/jar each open).
    // Retry must re-open identifier HTML, not re-mint on the same page pack.
    const mintTries = Math.max(
      1,
      Number(process.env.OPENCODE_MINT_TL_TRIES || opts.mintTlTries || 40)
    );
    let mint1Token = null;
    let TL = null;
    let miAccept = null;
    let miParsed = null;
    let miText = '';
    let lastUicd = null;
    let html = '';
    let pageUrl = '';
    let wiz = null;
    let r = null;
    /** @type {CookieJar} session jar for remaining hops after TL */
    let sessionJar = jar;
    const miAttempts = [];

    for (let mt = 0; mt < mintTries; mt++) {
      // Fresh jar + OpenAuth hops each try (matches mint_tl_hunt open())
      const tryJar = new CookieJar();
      const appState = newState();
      const authUrl = OPENAUTH.authorizeBase + appState;
      r = await jarFetch(tryJar, authUrl);
      if (mt === 0) meta.hops.push({ step: 'authorize', status: r.status });
      if (r.status !== 200) {
        if (mt === mintTries - 1)
          throw new LoginError('OpenAuth authorize HTTP ' + r.status);
        continue;
      }

      r = await jarFetch(tryJar, OPENAUTH.googleAuthorize, { referer: authUrl });
      if (mt === 0) {
        meta.hops.push({
          step: 'google/authorize',
          status: r.status,
          loc: r.headers.get('location')?.slice(0, 80),
        });
      }
      let loc = absUrl(OPENAUTH.googleAuthorize, r.headers.get('location'));
      if (!loc) {
        if (mt === mintTries - 1) throw new LoginError('missing Google OAuth location');
        continue;
      }

      pageUrl = loc;
      r = await jarFetch(tryJar, loc);
      if (mt === 0) meta.hops.push({ step: 'oauth', status: r.status });
      loc = absUrl(pageUrl, r.headers.get('location'));
      let hops = 0;
      while (loc && r.status >= 300 && r.status < 400 && hops < 8) {
        pageUrl = loc;
        r = await jarFetch(tryJar, loc);
        if (mt === 0) meta.hops.push({ step: 'oauth-hop', status: r.status });
        const next = absUrl(loc, r.headers.get('location'));
        if (!next) break;
        loc = next;
        hops++;
      }
      if (r.status !== 200) {
        if (mt === mintTries - 1)
          throw new LoginError('identifier page HTTP ' + r.status);
        continue;
      }
      html = await r.text();
      pageUrl = loc || pageUrl;

      wiz = extractWizContext(html, pageUrl);
      if (!wiz?.at || !wiz?.fSid || !wiz?.bl || !wiz?.dsh) {
        if (mt === mintTries - 1)
          throw new LoginError('missing WIZ tokens (at/fSid/bl/dsh)');
        continue;
      }
      if (!wiz.rart || !wiz.continue || !wiz.client_id) {
        if (mt === mintTries - 1)
          throw new LoginError('missing OAuth page params (rart/continue/client_id)');
        continue;
      }

      const bgPack = extractBotguardPack(html);
      const mint1 = await mintAcceptedBgToken({
        email: account.email,
        html,
        pageUrl,
        jar: tryJar,
        cookie:
          tryJar.header(pageUrl) || tryJar.header('https://accounts.google.com/'),
        program: bgPack.program,
        interpreter: bgPack.interpreter,
      });
      mint1Token = mint1.token;
      const candLimit = Math.max(
        1,
        Number(process.env.OPENCODE_MI_CANDIDATES || 6)
      );
      const ranked =
        Array.isArray(mint1.rankedCandidates) && mint1.rankedCandidates.length
          ? mint1.rankedCandidates.slice(0, candLimit)
          : rankBgTokenCandidates(
              mint1.tokenCandidates || [mint1.token],
              candLimit
            );
      meta.mint = {
        engine: mint1.engine,
        bang: mint1.bang,
        len: mint1.token.length,
        try: mt,
        candidates: ranked.map((c) => ({
          score: c.score,
          prev: c.r52?.prev,
          bodyLen: c.r52?.bodyLen,
          len: c.token.length,
        })),
        detail: mint1.meta,
      };
      meta.hops.push({
        step: 'mint1',
        engine: mint1.engine,
        len: mint1.token.length,
        candidates: ranked.length,
        try: mt,
      });

      // Skip browserinfo: can rotate session state and invalidate fresh BotGuard tokens.
      // Natural accepted captures req56/req44 match the legacy fixture exactly:
      // p37 session pairs contain app_domain (14 pairs). The current fixture
      // omits that pair and consistently yields gf.uicd on this path.
      // Multi-candidate MI: same session jar/wiz, try ranked bang tokens before
      // re-opening a full OAuth identifier session (cheap vs mintTries reopen).
      const miUrl = batchUrl({
        rpcids: RPC.email,
        sourcePath: RPC.sourceIdentifier,
        fSid: wiz.fSid,
        bl: wiz.bl,
        dsh: wiz.dsh,
        hl: 'zh-CN',
      });
      let gotTl = false;
      for (let ci = 0; ci < ranked.length; ci++) {
        const cand = ranked[ci];
        mint1Token = cand.token;
        const miParams = buildMi613eParams({
          email: account.email,
          bgToken: mint1Token,
          wiz,
          templateName: 'legacy',
        });
        const miBody = batchBody(RPC.email, miParams, wiz.at);
        r = await googleBatch(tryJar, {
          url: miUrl,
          dsh: wiz.dsh,
          body: miBody,
          referer: pageUrl,
        });
        miText = await r.text();
        meta.miStatus = r.status;
        miAccept = assertMiAcceptsToken(miText);
        miParsed = parseWrbFr(miText, RPC.email);
        lastUicd = miAccept.uicd;
        miAttempts.push({
          try: mt,
          cand: ci,
          status: r.status,
          TL: !!miAccept.tlValue,
          uicd: miAccept.uicd,
          firstAuth: miAccept.firstAuth,
          tokLen: mint1Token?.length,
          prev: cand.r52?.prev ?? decodeR52(mint1Token)?.prev,
          bodyLen: cand.r52?.bodyLen,
          score: cand.score,
        });
        meta.hops.push({
          step: 'MI613e',
          status: r.status,
          try: mt,
          cand: ci,
          TL: !!miAccept.tlValue,
          uicd: miAccept.uicd,
          prev: cand.r52?.prev,
        });
        if (miParsed && !miParsed.empty && miAccept.tlValue) {
          TL = miAccept.tlValue;
          gotTl = true;
          // Keep the successful session jar for B4hajb/callback (do not re-mint on a
          // different cookie set — jar promote lost session edges in dual-login).
          sessionJar = tryJar;
          try {
            jar.m.clear();
            for (const [k, v] of tryJar.m.entries()) jar.m.set(k, v);
          } catch {
            /* best-effort mirror into outer jar */
          }
          break;
        }
        // Stop burning candidates on hard rejects that look session-level
        if (r.status >= 400 && r.status !== 200) break;
      }
      if (gotTl) break;
    }
    meta.miAttempts = miAttempts;
    if (!miParsed || miParsed.empty) {
      throw new LoginError(
        'MI613e rejected (empty wrb). status=' +
          (meta.miStatus || '?') +
          ' tries=' +
          mintTries +
          ' body=' +
          String(miText).slice(0, 200)
      );
    }
    const challenge = extractChallengePath(miParsed.data) || extractChallengePath(miText);
    if (!TL) {
      throw new LoginError(
        'MI613e missing TL (jsdom mint not accepted). status=' +
          (meta.miStatus || '?') +
          ' uicd=' +
          lastUicd +
          ' tries=' +
          mintTries +
          ' engine=jsdom body=' +
          String(miText).slice(0, 180).replace(/\n/g, '|')
      );
    }
    if (challenge && !challenge.includes('/pwd')) {
      if (opts.onManualChallenge) {
        try {
          opts.onManualChallenge(challenge);
        } catch {
          /* ignore */
        }
      }
      throw new LoginError('unexpected challenge path: ' + challenge);
    }

    // Prefer full TL from MI session pairs (64-char) over extractTL if longer.
    const miPairs = extractMiSessionPairs(miText);
    if (miPairs.TL && miPairs.TL.length > String(TL || '').length) {
      TL = miPairs.TL;
    }
    meta.miPairs = {
      hasTL: !!miPairs.TL,
      tlLen: TL ? String(TL).length : 0,
      cid: miPairs.cid || null,
      pstMsg: miPairs.pstMsg || null,
      checkConnection: miPairs.checkConnection ?? null,
    };
    // Align wiz continue/dsh/rart with MI-accepted session when present
    if (miPairs.continue) wiz.continue = miPairs.continue;
    if (miPairs.dsh) wiz.dsh = miPairs.dsh;
    if (miPairs.rart) wiz.rart = miPairs.rart;
    if (miPairs.state) wiz.state = miPairs.state;
    if (miPairs.nonce) wiz.nonce = miPairs.nonce;

    // Load password challenge HTML so B4 uses the pwd-view at/fSid/bl
    // (identifier tokens alone produce wrb null [3] even after MI TL).
    // chrome_click_next: empty checkConnection/checkedDomains + pstMsg=0.
    const pwdReferer =
      'https://accounts.google.com/v3/signin/challenge/pwd?' +
      new URLSearchParams({
        TL,
        app_domain: miPairs.app_domain || 'https://auth.opencode.ai',
        checkConnection: '',
        checkedDomains: '',
        cid: miPairs.cid || '3',
        client_id: wiz.client_id || '',
        continue: wiz.continue || '',
        dsh: wiz.dsh || '',
        flowName: 'GeneralOAuthFlow',
        nonce: wiz.nonce || '',
        o2v: '2',
        opparams: '%3Fresponse_mode%3Dform_post',
        pstMsg: '0',
        rart: wiz.rart || '',
        redirect_uri: wiz.redirect_uri || 'https://auth.opencode.ai/google/callback',
        response_type: 'id_token',
        scope: 'openid openid email',
        service: 'lso',
        state: wiz.state || '',
      }).toString();

    let pwdToken = mint1Token;
    let pwdWiz = wiz;
    let pwdHtml = '';
    try {
      const pwdRes = await jarFetch(sessionJar, pwdReferer, {
        referer: pageUrl,
        accept: 'text/html,application/xhtml+xml',
      });
      pwdHtml = await pwdRes.text();
      const pw = extractWizContext(pwdHtml, pwdReferer);
      meta.pwdPage = {
        status: pwdRes.status,
        len: pwdHtml.length,
        hasPwd: /type=["']?password/i.test(pwdHtml),
        hasAt: !!pw?.at,
        hasFsid: !!pw?.fSid,
      };
      if (pw?.at && pw?.fSid) {
        pwdWiz = {
          ...wiz,
          ...pw,
          // keep OAuth params from identifier if pwd page omits them
          continue: pw.continue || wiz.continue,
          client_id: pw.client_id || wiz.client_id,
          nonce: pw.nonce || wiz.nonce,
          state: pw.state || wiz.state,
          redirect_uri: pw.redirect_uri || wiz.redirect_uri,
          rart: pw.rart || wiz.rart,
          dsh: pw.dsh || wiz.dsh,
        };
      }
      // Mint password-view BotGuard when pack present (identity-signin-password).
      // Default ON after dual residual showed identifier token → B4 [3].
      // Disable with OPENCODE_MINT_PWD_RETOKEN=0.
      const doPwdMint = process.env.OPENCODE_MINT_PWD_RETOKEN !== '0';
      if (doPwdMint) {
        try {
          const bgPack2 = extractBotguardPack(pwdHtml);
          const mint2 = await mintAcceptedBgToken({
            email: account.email,
            html: pwdHtml,
            pageUrl: pwdReferer,
            jar: sessionJar,
            cookie:
              sessionJar.header(pwdReferer) ||
              sessionJar.header('https://accounts.google.com/'),
            program: bgPack2.program,
            interpreter: bgPack2.interpreter,
          });
          meta.mint2 = {
            engine: mint2.engine,
            bang: mint2.bang,
            len: mint2.token.length,
            via: 'pwd-page',
          };
          if (mint2.bang && mint2.token) pwdToken = mint2.token;
        } catch (e) {
          meta.mint2 = { err: e.message, reused: true, via: 'pwd-page' };
        }
      } else {
        meta.mint2 = { reused: true, len: pwdToken?.length, via: 'identifier' };
      }
    } catch (e) {
      meta.pwdPage = { err: e.message };
      meta.mint2 = { reused: true, len: pwdToken?.length, via: 'identifier-fallback' };
    }

    const b4Params = buildB4hajbParams({
      password: account.password,
      bgToken: pwdToken,
      wiz: pwdWiz,
      TL,
      sessionPairs: miPairs,
    });
    // chrome_b4_full_capture: B4 URL must carry TL= query (64-char); live
    // chrome omits soc-* on password hop.
    const b4Url = batchUrl({
      rpcids: RPC.password,
      sourcePath: RPC.sourcePassword,
      fSid: pwdWiz.fSid,
      bl: pwdWiz.bl,
      dsh: pwdWiz.dsh,
      hl: 'zh-CN',
      TL,
      soc: false,
    });
    const b4Body = batchBody(RPC.password, b4Params, pwdWiz.at);
    r = await googleBatch(sessionJar, {
      url: b4Url,
      dsh: pwdWiz.dsh,
      body: b4Body,
      referer: pwdReferer,
    });
    const b4Text = await r.text();
    meta.b4Status = r.status;
    meta.hops.push({ step: 'B4hajb', status: r.status });
    // Persist full B4 body for residual analysis (SCRATCH when set)
    try {
      const scratch = process.env.OPENCODE_SCRATCH;
      if (scratch) {
        const { writeFileSync } = await import('node:fs');
        writeFileSync(scratch + '/last_b4_body.txt', b4Text);
      }
    } catch {
      /* ignore */
    }

    let idToken = null;
    let providerState = wiz.state || pwdWiz.state;

    const idm = b4Text.match(/"id_token","([^"]+)"/) || b4Text.match(/id_token=([^&"]+)/);
    if (idm) idToken = idm[1];

    // B4 after TL+URL-TL fix returns nested CheckCookie URL inside escaped JSON:
    //   \"https://accounts.google.com/CheckCookie?continue\\u003dhttps://...
    // Old regex stopped at first backslash so only "...CheckCookie?continue" was kept.
    let continueUrl = extractCheckCookieUrl(b4Text);
    /** Full nested consent URL from CheckCookie?continue= (prefer over SetSID meta) */
    let nestedConsent = null;
    // Nested continue= is often percent-encoded; authuser=unknown must become 0
    // or CheckCookie lands on accounts.google.com.vn then oauth 401.
    if (continueUrl) {
      try {
        const cu = new URL(continueUrl);
        let nested = cu.searchParams.get('continue');
        if (nested) {
          nested = nested
            .replace(/authuser=unknown/gi, 'authuser=0')
            .replace(/authuser%3Dunknown/gi, 'authuser%3D0');
          nestedConsent = nested;
          cu.searchParams.set('continue', nested);
          continueUrl = cu.href;
        } else {
          continueUrl = continueUrl
            .replace(/authuser(=|%3D)unknown/gi, 'authuser$10')
            .replace(/authuser%3Dunknown/gi, 'authuser%3D0');
        }
      } catch {
        continueUrl = continueUrl
          .replace(/authuser(=|%3D)unknown/gi, 'authuser$10')
          .replace(/authuser%3Dunknown/gi, 'authuser%3D0');
      }
    }
    meta.b4Continue = continueUrl ? continueUrl.slice(0, 200) : null;
    meta.nestedConsent = nestedConsent ? nestedConsent.slice(0, 160) : null;
    meta.b4HasCheckCookie = /CheckCookie/i.test(b4Text);
    meta.b4BodyLen = b4Text.length;
    meta.b4ExtractOk = !!continueUrl;

    if (!idToken) {
      const hops2 = [];
      if (continueUrl) hops2.push(continueUrl);
      // Also try continue with authuser=0 nested in CheckCookie if we have TL
      if (wiz.continue) {
        const c0 = wiz.continue.replace(/authuser=unknown/g, 'authuser=0');
        hops2.push(c0);
        if (TL) {
          hops2.push(
            'https://accounts.google.com/CheckCookie?continue=' +
              encodeURIComponent(c0)
          );
        }
      }

      for (const u0 of hops2) {
        let u = u0;
        // HTTP redirects preserve the initiating-document Referer; meta refresh updates it.
        let prevReferer = initialPostAuthReferer(pwdReferer || pageUrl);
        for (let i = 0; i < 20; i++) {
          const hopReferer = prevReferer;
          r = await jarFetch(sessionJar, u, {
            referer: hopReferer,
            accept:
              'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
          });
          meta.hops.push({
            step: 'post-auth-hop',
            status: r.status,
            u: u.slice(0, 120),
            ref: hopReferer?.slice?.(0, 60),
            cookiesN: sessionJar.entries().length,
          });
          // auth cookie may appear mid-hop
          {
            const ac = sessionJar.get('auth');
            if (ac) {
              return authResult(
                { authCookie: ac, expiresAt: Date.now() + 86400e3 },
                meta
              );
            }
          }
          const redirectHop = advancePostAuthNavigation(
            u,
            r.headers.get('location'),
            prevReferer
          );
          const loc2 = redirectHop.url;
          if (r.status >= 300 && r.status < 400 && loc2) {
            if (loc2.includes('auth.opencode.ai') || loc2.includes('opencode.ai')) {
              const codeM = loc2.match(/[?&]code=([^&]+)/);
              if (codeM) {
                const auth = await finishOpencodeCallback(sessionJar, loc2);
                if (auth) return authResult(auth, meta);
              }
              // form_post may land with id_token later
            }
            prevReferer = redirectHop.referer;
            u = loc2;
            continue;
          }
          // 200 and soft-fail 401 both carry HTML (SetSID refresh / consent form).
          // Prior code only parsed 200, so consent 401 aborted the hop chain.
          if (r.status === 200 || r.status === 401) {
            const body = await r.text();
            try {
              const scratch = process.env.OPENCODE_SCRATCH;
              if (scratch && (r.status === 401 || /SetSID/i.test(u))) {
                const { writeFileSync } = await import('node:fs');
                writeFileSync(
                  scratch +
                    '/postauth_last_' +
                    r.status +
                    '_' +
                    (u.includes('SetSID') ? 'setsid' : 'hop') +
                    '.html',
                  body.slice(0, 100000)
                );
              }
            } catch {
              /* ignore */
            }
            const formTok = body.match(/name="id_token"\s+value="([^"]+)"/);
            const formState = body.match(/name="state"\s+value="([^"]+)"/);
            if (formTok) {
              idToken = formTok[1];
              if (formState) providerState = formState[1];
              break;
            }
            const jsTok = body.match(/id_token['"]\s*[:=]\s*['"]([^'"]+)/);
            if (jsTok) {
              idToken = jsTok[1];
              break;
            }
            // SetSID HTML: meta refresh + location.replace with \x3d / \/ escapes
            // content="0; url='https://...consent?...'"
            // location.replace('https:\/\/accounts.google.com\/signin\/oauth\/consent?authuser\x3d0\x26part\x3d...')
            const metaR =
              body.match(/content=["'][^"']*url=['"]([^'"]+)['"]/i) ||
              body.match(/url=['"](https?:\/\/[^'"]+)['"]/i) ||
              body.match(
                /location\.replace\(\s*['"]([^'"]+)['"]\s*\)/i
              ) ||
              body.match(/url=(https?:\/\/[^"'\s>]+)/i) ||
              body.match(/location\.(?:href|replace)\s*=\s*['"]([^'"]+)/i);
            if (metaR || (/SetSID/i.test(u) && nestedConsent)) {
              // Prefer CheckCookie nested continue (full rapt/as/flowName) over
              // SetSID meta URL when both exist — meta can be truncated in some
              // regional SetSID responses and yields consent 401 malformed.
              let next = nestedConsent;
              if (metaR) {
                const fromMeta = metaR[1]
                  .replace(/\\\//g, '/')
                  .replace(/\\x3d/gi, '=')
                  .replace(/\\x26/gi, '&')
                  .replace(/\\x3f/gi, '?')
                  .replace(/&amp;/g, '&')
                  .replace(/\\u003d/gi, '=')
                  .replace(/\\u0026/gi, '&')
                  .replace(/\\u003f/gi, '?')
                  .replace(/['"]+$/, '');
                if (
                  !next ||
                  (fromMeta.includes('rapt=') && fromMeta.length >= next.length)
                ) {
                  next = fromMeta;
                }
              }
              if (!next && metaR) next = metaR[1];
              const metaHop = advancePostAuthNavigation(
                u,
                next,
                prevReferer,
                { metaRefresh: true }
              );
              prevReferer = metaHop.referer;
              u = metaHop.url;
              meta.hops.push({
                step: 'post-auth-meta-refresh',
                status: r.status,
                u: u.slice(0, 160),
                via: nestedConsent && u.includes(nestedConsent.slice(0, 40))
                  ? 'nested-continue'
                  : 'meta',
              });
              continue;
            }
            // Google 401 robot page is terminal for this hop chain
            if (r.status === 401 && /Error 401|malformed/i.test(body)) {
              meta.hops.push({
                step: 'post-auth-401-malformed',
                status: 401,
                u: u.slice(0, 120),
              });
              break;
            }
            // auto-submit form (consent / form_post) — only real HTML forms
            const action = body.match(
              /<form[^>]+action=["']([^"']+)["'][^>]*>/i
            );
            if (action && !/Error 401/i.test(body)) {
              const actionUrl = absUrl(u, action[1].replace(/&amp;/g, '&'));
              // collect inputs
              const inputs = [
                ...body.matchAll(
                  /<input[^>]+name=["']([^"']+)["'][^>]*value=["']([^"']*)["'][^>]*>/gi
                ),
              ];
              const params = new URLSearchParams();
              for (const m of inputs) params.set(m[1], m[2]);
              if (params.has('id_token')) {
                idToken = params.get('id_token');
                if (params.has('state')) providerState = params.get('state');
                break;
              }
              // POST the form (e.g. form_post to auth.opencode.ai)
              r = await jarFetch(sessionJar, actionUrl, {
                method: 'POST',
                contentType: 'application/x-www-form-urlencoded',
                origin: new URL(u).origin,
                referer: u,
                body: params.toString(),
                accept: 'text/html,application/xhtml+xml',
              });
              meta.hops.push({
                step: 'post-auth-form',
                status: r.status,
                u: actionUrl.slice(0, 100),
              });
              const loc3 = absUrl(actionUrl, r.headers.get('location'));
              if (r.status >= 300 && r.status < 400 && loc3) {
                if (
                  loc3.includes('auth.opencode.ai') ||
                  loc3.includes('opencode.ai')
                ) {
                  const codeM = loc3.match(/[?&]code=([^&]+)/);
                  if (codeM) {
                    const auth = await finishOpencodeCallback(sessionJar, loc3);
                    if (auth) return authResult(auth, meta);
                  }
                }
                u = loc3;
                continue;
              }
              if (r.status === 200) {
                const b2 = await r.text();
                const t2 =
                  b2.match(/name="id_token"\s+value="([^"]+)"/) ||
                  b2.match(/id_token['"]\s*[:=]\s*['"]([^'"]+)/);
                if (t2) {
                  idToken = t2[1];
                  break;
                }
                // auth cookie may already be set after form_post
                const authC = sessionJar.get('auth');
                if (authC) {
                  return authResult(
                    { authCookie: authC, expiresAt: Date.now() + 86400e3 },
                    meta
                  );
                }
              }
            }
          }
          // no progress on this hop chain
          break;
        }
        if (idToken) break;
      }
    }

    if (!idToken) {
      r = await jarFetch(
        sessionJar,
        wiz.continue.replace('authuser=unknown', 'authuser=0'),
        {
          accept: 'text/html',
        }
      );
      const body = await r.text();
      const formTok =
        body.match(/name="id_token"\s+value="([^"]+)"/) ||
        body.match(/id_token['"]\s*[:=]\s*['"]([^'"]+)/);
      if (formTok) idToken = formTok[1];
      const formState = body.match(/name="state"\s+value="([^"]+)"/);
      if (formState) providerState = formState[1];
    }

    if (!idToken) {
      throw new LoginError(
        'password step produced no id_token (b4=' +
          meta.b4Status +
          ' extractOk=' +
          meta.b4ExtractOk +
          ' cont=' +
          (meta.b4Continue || 'null') +
          ' hops=' +
          meta.hops
            .filter((h) => h.step === 'post-auth-hop')
            .map((h) => h.status + '@' + (h.u || '').slice(0, 40))
            .join('|') +
          ' bodyHead=' +
          b4Text.slice(0, 160).replace(/\n/g, ' ') +
          ')'
      );
    }

    const cbBody = new URLSearchParams({
      state: providerState,
      id_token: idToken,
      authuser: '0',
      prompt: 'none',
    }).toString();
    r = await jarFetch(sessionJar, OPENAUTH.googleCallback, {
      method: 'POST',
      contentType: 'application/x-www-form-urlencoded',
      origin: 'https://accounts.google.com',
      referer: 'https://accounts.google.com/',
      body: cbBody,
    });
    meta.cbStatus = r.status;
    meta.hops.push({ step: 'google/callback', status: r.status });
    loc = absUrl(OPENAUTH.googleCallback, r.headers.get('location'));
    for (let i = 0; i < 6 && loc; i++) {
      r = await jarFetch(sessionJar, loc);
      meta.hops.push({ step: 'opencode-hop', status: r.status, u: loc.slice(0, 100) });
      const auth = sessionJar.get('auth') || jar.get('auth');
      if (auth) return authResult(auth, meta);
      loc = absUrl(loc, r.headers.get('location'));
    }

    const auth = jar.get('auth');
    if (!auth) throw new LoginError('callback completed but auth cookie missing');
    return authResult(auth, meta);
  } finally {
    if (prev) {
      try {
        const { setGlobalDispatcher } = await import('undici');
        setGlobalDispatcher(prev);
      } catch {
        /* ignore */
      }
    }
  }
}

async function finishOpencodeCallback(jar, url) {
  let u = url;
  for (let i = 0; i < 6; i++) {
    const r = await jarFetch(jar, u);
    const auth = jar.get('auth');
    if (auth) return auth;
    const loc = absUrl(u, r.headers.get('location'));
    if (!loc) break;
    u = loc;
  }
  return jar.get('auth');
}

function authResult(authCookie, meta) {
  return {
    authCookie,
    expiresAt: Date.now() + 365 * 86400 * 1000,
    meta,
  };
}
