/**
 * Absolute zero-browser login orchestrator.
 * No browser process / CDP. BotGuard runs in jsdom + src/env.js fingerprint.
 * HTTP via undici + CookieJar + Google exact headers.
 *
 * MI613e/B4hajb payloads are built by deep-patching a captured live template
 * (src/fixtures/*_inner.json) so nested OAuth session blobs match Google's shape.
 *
 * Research north star (not this file's job): reverse BotGuard seal_fn + env_vector
 * so mint is content-correct and single-session TL is stable — see
 * docs/BOTGUARD_SEAL_REVERSE.md. Parallel mint race here is a product bridge only.
 */
import { readFileSync } from 'node:fs';
import { generateKeyPairSync } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  CookieJar,
  resolveProxy,
  installProxy,
  ensureNetworkDispatcher,
  createSessionDispatcher,
  formatFetchError,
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
import {
  mintPureCalcToken,
  applyPureCalcEnvDefaults,
} from './bgPureCalcMint.js';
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
 * Resolve mint host for zero-browser / pure-calc path.
 * Default is always jsdom+env.js. Chrome/CDP mint is removed.
 * OPENCODE_MINT_ENGINE:
 *   jsdom|env|zero     → interpreter-only (compact afterR52)
 *   purecalc|pure-calc → interpreter + in-VM chrome-band stream grow
 */
export function resolveZeroMintEngine() {
  const raw = (process.env.OPENCODE_MINT_ENGINE || 'jsdom').toLowerCase();
  if (raw === 'purecalc' || raw === 'pure-calc' || raw === 'calc') return 'purecalc';
  if (raw === 'jsdom' || raw === 'env' || raw === 'zero') return 'jsdom';
  // chrome/pure engines no longer exist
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
 * Mint a BotGuard bang token without Chromium.
 *
 * Engines (OPENCODE_MINT_ENGINE / pack.engine):
 *   purecalc — jsdom interpreter mint + chrome-band afterR52 expand (default for purecalc mode)
 *   jsdom    — interpreter mint only (compact ~1100 afterR52)
 *
 * @param {{ email: string, html: string, pageUrl: string, cookie?: string, engine?: string }} pack
 * @returns {Promise<{ token: string, tokenCandidates: string[], engine: string, bang: boolean, meta?: object }>}
 */
export async function mintAcceptedBgToken({
  email,
  html,
  pageUrl,
  cookie,
  jar,
  program,
  interpreter,
  engine: engineOpt,
  expand,
}) {
  const eng = String(
    engineOpt ||
      process.env.OPENCODE_MINT_ENGINE ||
      resolveZeroMintEngine() ||
      'jsdom'
  ).toLowerCase();

  // pure-calc path: no Chromium; interpreter mint (content residual, not length pad).
  // Post-mint XOR expand defaults OFF (kills TL). Pass expand:true only for research.
  if (eng === 'purecalc' || eng === 'pure-calc' || eng === 'calc') {
    // Content residual path (2026-07-15): always applyPureCalcEnvDefaults —
    // early snaps + DATE_FORCE_NEW=0 + TIMER_PAD=0 + TAGNAME=0.
    // Product late multi-snap (500–1200) thrash prev and co-move mid flip.
    // OPENCODE_MINT_LATE_SNAPS=1 / OPENCODE_MINT_REVERSE_BAND=1 still opt-in.
    // OPENCODE_MINT_FAST=1 → short single-ish path via purecalc defaults + FAST.
    applyPureCalcEnvDefaults();
    const fast =
      process.env.OPENCODE_MINT_FAST === '1' ||
      process.env.OPENCODE_MINT_FAST === 'true';
    if (process.env.OPENCODE_MINT_PRIME_ON_SNAP == null)
      process.env.OPENCODE_MINT_PRIME_ON_SNAP = '0';
    if (process.env.OPENCODE_MINT_EARLY_F == null)
      process.env.OPENCODE_MINT_EARLY_F = '0';
    if (process.env.OPENCODE_MINT_F_COUNT == null)
      process.env.OPENCODE_MINT_F_COUNT = '0';
    if (process.env.OPENCODE_MINT_SNAP_AFTER_15_MS == null)
      process.env.OPENCODE_MINT_SNAP_AFTER_15_MS = fast ? '40' : '60';
    if (process.env.OPENCODE_BSC_LOAD_MS == null)
      process.env.OPENCODE_BSC_LOAD_MS = fast ? '20' : '80';
    // Multi-candidate MI is cheap vs re-mint.
    if (process.env.OPENCODE_MI_CANDIDATES == null)
      process.env.OPENCODE_MI_CANDIDATES = fast ? '2' : '6';
    if (process.env.OPENCODE_MINT_CANDIDATE_LIMIT == null)
      process.env.OPENCODE_MINT_CANDIDATE_LIMIT = fast ? '3' : '8';
    if (fast) {
      // Fast: fewer snaps / shorter collect (still purecalc content path).
      if (process.env.OPENCODE_MINT_MULTI == null)
        process.env.OPENCODE_MINT_MULTI = '0';
      if (process.env.OPENCODE_MINT_ALL_CANDIDATES == null)
        process.env.OPENCODE_MINT_ALL_CANDIDATES = '0';
      if (process.env.BOTGUARD_COLLECT_MS == null)
        process.env.BOTGUARD_COLLECT_MS = '200';
    }
    const cookieStr =
      cookie ||
      (jar && typeof jar.header === 'function'
        ? jar.header(pageUrl) || jar.header('https://accounts.google.com/')
        : '') ||
      '';
    // Always mintPureCalcToken: framing rank (fullGate>near>layout) + defaults.
    // invm length-grow remains opt-in OPENCODE_PURECALC_INVM=1.
    const invm =
      process.env.OPENCODE_PURECALC_INVM === '1' ||
      process.env.OPENCODE_PURECALC_INVM === 'true';
    const mint = await mintPureCalcToken({
      email,
      html,
      pageUrl,
      cookie: cookieStr,
      jar,
      program,
      interpreter,
      invm,
      expand: expand === true,
    });
    if (!mint.bang || !mint.token?.startsWith('!')) {
      throw new LoginError(
        'purecalc BotGuard mint failed (no ! token). ' +
          JSON.stringify(mint.meta || {}).slice(0, 400)
      );
    }
    const miToken = mint.token;
    const cands = [];
    const seen = new Set();
    for (const t of [miToken, mint.tokenRaw, ...(mint.tokenCandidates || [])]) {
      if (t?.startsWith('!') && !seen.has(t)) {
        seen.add(t);
        cands.push(t);
      }
    }
    return {
      token: miToken,
      tokenRaw: mint.tokenRaw || miToken,
      tokenCandidates: cands,
      rankedCandidates:
        mint.rankedCandidates ||
        rankBgTokenCandidates(
          cands,
          Number(process.env.OPENCODE_MINT_CANDIDATE_LIMIT || 8)
        ),
      engine: 'purecalc',
      bang: true,
      expanded: !!mint.expanded,
      invm: !!mint.invm,
      framing: mint.framing,
      framingRaw: mint.framingRaw,
      meta: mint.meta,
    };
  }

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
  /**
   * @param {string} message
   * @param {{ meta?: object }} [opts]
   */
  constructor(message, opts = {}) {
    super(message);
    this.name = 'LoginError';
    if (opts.meta) this.meta = opts.meta;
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
 * Absolute zero-browser / purecalc login (no Chromium).
 * Stages:
 *   1) undici OpenAuth → identifier HTML
 *   2) mintAcceptedBgToken (jsdom + env.js; purecalc enables in-VM grow)
 *   3) undici MI613e → B4hajb → google/callback → auth cookie
 *
 * @param {{email:string,password:string}} account
 * @param {{proxy?:string|null, onManualChallenge?:Function}} [opts]
 * @returns {Promise<{authCookie:string, expiresAt:number, meta:object}>}
 */
export async function loginAccountZeroBrowser(account, opts = {}) {
  if (!account?.email || !account?.password) {
    throw new LoginError('zero-browser login requires email and password');
  }

  const wantProxy = opts.proxy !== undefined ? opts.proxy : resolveProxy();
  const net = await ensureNetworkDispatcher({ proxy: wantProxy });
  // Session-scoped ProxyAgent for this login. Pass into every jarFetch/googleBatch.
  // On unknown scheme, recreate agent once (never close the live one mid-flight).
  let sessionDispatcher = createSessionDispatcher(net.proxy);
  installProxy(net.proxy);
  const jar = new CookieJar();
  const refreshSessionDispatcher = () => {
    const next = createSessionDispatcher(net.proxy);
    const old = sessionDispatcher;
    sessionDispatcher = next;
    installProxy(net.proxy);
    setTimeout(() => {
      try {
        old?.close?.();
      } catch {
        /* ignore */
      }
    }, 15_000);
    return next;
  };
  /** @param {string} url @param {object} [o] */
  const sFetch = async (url, o = {}) => {
    try {
      return await jarFetch(jar, url, {
        ...o,
        dispatcher: sessionDispatcher,
        retries: o.retries ?? 2,
      });
    } catch (e) {
      if (/unknown scheme|client is destroyed/i.test(String(e.message || e))) {
        refreshSessionDispatcher();
        return jarFetch(jar, url, {
          ...o,
          dispatcher: sessionDispatcher,
          retries: 3,
        });
      }
      throw e;
    }
  };
  /** session jar variant */
  const sJarFetch = async (j, url, o = {}) => {
    try {
      return await jarFetch(j, url, {
        ...o,
        dispatcher: sessionDispatcher,
        retries: o.retries ?? 2,
      });
    } catch (e) {
      if (/unknown scheme|client is destroyed/i.test(String(e.message || e))) {
        refreshSessionDispatcher();
        return jarFetch(j, url, {
          ...o,
          dispatcher: sessionDispatcher,
          retries: 3,
        });
      }
      throw e;
    }
  };
  const sBatch = async (j, o) => {
    try {
      return await googleBatch(j, { ...o, dispatcher: sessionDispatcher });
    } catch (e) {
      if (/unknown scheme|client is destroyed/i.test(String(e.message || e))) {
        refreshSessionDispatcher();
        return googleBatch(j, { ...o, dispatcher: sessionDispatcher });
      }
      throw e;
    }
  };
  const mintEngine = resolveZeroMintEngine();
  const meta = {
    mode:
      mintEngine === 'purecalc'
        ? 'purecalc'
        : 'zero-browser',
    mintEngine,
    network: {
      proxy: net.proxy,
      mode: net.mode,
      note: net.note || null,
    },
    hops: [],
    hopMs: [],
    mint: null,
    mint2: null,
    miStatus: null,
    b4Status: null,
    cbStatus: null,
  };
  // loginT0 assigned immediately after; hopMark closes over meta._t0
  let loginT0 = Date.now();
  meta._t0 = loginT0;
  const hopMark = (step, extra = {}) => {
    const now = Date.now();
    const t0 = meta._t0 || loginT0 || now;
    const from = meta.hopMs.length ? meta.hopMs[meta.hopMs.length - 1].t : t0;
    const row = {
      step,
      ms: now - from,
      t: now,
      wall: now - t0,
      ...extra,
    };
    meta.hopMs.push(row);
    meta.hops.push({ step, ms: row.ms, wall: row.wall, ...extra });
    return row;
  };
  if (net.note) {
    console.warn('[login] network:', net.note);
  }
  // Stage A+B+C: fresh OpenAuth session + jsdom mint + MI613e
  // purecalc: default serial single-session (PARALLEL=1). Parallel race is
  // product bridge only — OPENCODE_MINT_PARALLEL=N (N>1) opts in.
  // OPENCODE_MINT_FAST=1 → 1 try only. Explicit OPENCODE_MINT_TL_TRIES wins.
  {
    const fast =
      process.env.OPENCODE_MINT_FAST === '1' ||
      process.env.OPENCODE_MINT_FAST === 'true';
    const mintTries = Math.max(
      1,
      Number(
        process.env.OPENCODE_MINT_TL_TRIES ||
          opts.mintTlTries ||
          (fast ? 1 : 16)
      )
    );
    // purecalc default parallel=1 (serial single-session). Race is opt-in.
    const purecalcEng =
      mintEngine === 'purecalc' ||
      mintEngine === 'pure-calc' ||
      mintEngine === 'calc';
    const parallelDefault = purecalcEng ? 1 : fast ? 1 : 8;
    const parallel = Math.max(
      1,
      Math.min(
        32,
        Number(
          process.env.OPENCODE_MINT_PARALLEL ||
            opts.mintParallel ||
            parallelDefault
        )
      )
    );
    meta.mintParallel = parallel;
    meta.mintTriesBudget = mintTries;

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
    /** @type {object[]} */
    const miAttempts = [];
    let nextTry = 0;
    let doneTries = 0;
    /** @type {null | {
     *   tryJar: CookieJar,
     *   mint1Token: string,
     *   TL: string,
     *   miText: string,
     *   miAccept: object,
     *   miParsed: object,
     *   wiz: object,
     *   pageUrl: string,
     *   html: string,
     *   mint1: object,
     *   ranked: object[],
     *   mt: number,
     * }} */
    let winner = null;

    /**
     * One independent OAuth + mint + multi-cand MI attempt.
     * Own CookieJar so parallel workers never share session cookies.
     * @param {number} mt
     */
    async function runMintMiAttempt(mt) {
      if (winner) return null;
      const tryJar = new CookieJar();
      const appState = newState();
      const authUrl = OPENAUTH.authorizeBase + appState;
      let rr = await sJarFetch(tryJar, authUrl);
      if (rr.status !== 200) {
        return { err: 'authorize ' + rr.status, mt };
      }
      if (winner) return null;

      rr = await sJarFetch(tryJar, OPENAUTH.googleAuthorize, {
        referer: authUrl,
        retries: 2,
      });
      let loc = absUrl(
        OPENAUTH.googleAuthorize,
        rr.headers.get('location')
      );
      if (!loc) return { err: 'missing oauth loc', mt };
      if (winner) return null;

      let pUrl = loc;
      // OAuth redirect chain: manual hop but no body read on 3xx (headers only).
      rr = await sJarFetch(tryJar, loc, { retries: 2 });
      loc = absUrl(pUrl, rr.headers.get('location'));
      let hops = 0;
      while (loc && rr.status >= 300 && rr.status < 400 && hops < 8) {
        pUrl = loc;
        rr = await sJarFetch(tryJar, loc, { retries: 2 });
        const next = absUrl(loc, rr.headers.get('location'));
        if (!next) break;
        loc = next;
        hops++;
      }
      if (rr.status !== 200) {
        return { err: 'identifier HTTP ' + rr.status, mt };
      }
      if (winner) return null;

      const pageHtml = await rr.text();
      pUrl = loc || pUrl;
      const pageWiz = extractWizContext(pageHtml, pUrl);
      if (!pageWiz?.at || !pageWiz?.fSid || !pageWiz?.bl || !pageWiz?.dsh) {
        return { err: 'missing WIZ', mt };
      }
      if (!pageWiz.rart || !pageWiz.continue || !pageWiz.client_id) {
        return { err: 'missing oauth params', mt };
      }
      if (winner) return null;

      const bgPack = extractBotguardPack(pageHtml);
      const mint1 = await mintAcceptedBgToken({
        email: account.email,
        html: pageHtml,
        pageUrl: pUrl,
        jar: tryJar,
        cookie:
          tryJar.header(pUrl) ||
          tryJar.header('https://accounts.google.com/'),
        program: bgPack.program,
        interpreter: bgPack.interpreter,
        engine: mintEngine,
        expand: false,
      });
      if (winner) return null;
      if (!mint1?.bang || !mint1.token?.startsWith('!')) {
        return { err: 'mint no bang', mt };
      }

      // purecalc multi-snap seals 4–8 cands; TL often not rank#1 (body 14–20
      // layout+mid vs thrash body≥24). Default 6 so product MI does not bury TL.
      // Opt-down: OPENCODE_MI_CANDIDATES=2 for latency.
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

      if (typeof opts.onProgress === 'function') {
        try {
          opts.onProgress({
            phase: 'mint',
            try: mt + 1,
            tries: mintTries,
            parallel,
            engine: mint1.engine,
            afterR52: mint1.framing?.afterR52Bytes,
            email: account.email,
          });
        } catch {
          /* ignore */
        }
      }

      const miUrl = batchUrl({
        rpcids: RPC.email,
        sourcePath: RPC.sourceIdentifier,
        fSid: pageWiz.fSid,
        bl: pageWiz.bl,
        dsh: pageWiz.dsh,
        hl: 'zh-CN',
      });

      // Serial MI on ranked cands — stop on first TL (avoid N parallel batch RTTs).
      let lastUicdLocal = false;
      for (let ci = 0; ci < ranked.length; ci++) {
        if (winner) return null;
        const cand = ranked[ci];
        const miParams = buildMi613eParams({
          email: account.email,
          bgToken: cand.token,
          wiz: pageWiz,
          templateName: 'legacy',
        });
        const miBody = batchBody(RPC.email, miParams, pageWiz.at);
        const miRes = await sBatch(tryJar, {
          url: miUrl,
          dsh: pageWiz.dsh,
          body: miBody,
          referer: pUrl,
        });
        const text = await miRes.text();
        const accept = assertMiAcceptsToken(text);
        const parsed = parseWrbFr(text, RPC.email);
        miAttempts.push({
          try: mt,
          cand: ci,
          status: miRes.status,
          TL: !!accept.tlValue,
          uicd: accept.uicd,
          firstAuth: accept.firstAuth,
          tokLen: cand.token?.length,
          prev: cand.r52?.prev ?? decodeR52(cand.token)?.prev,
          bodyLen: cand.r52?.bodyLen,
          score: cand.score,
        });
        if (typeof opts.onProgress === 'function') {
          try {
            opts.onProgress({
              phase: 'mi',
              try: mt + 1,
              tries: mintTries,
              parallel,
              cand: ci + 1,
              TL: !!accept.tlValue,
              uicd: accept.uicd,
              email: account.email,
            });
          } catch {
            /* ignore */
          }
        }
        if (accept.uicd) lastUicdLocal = true;
        if (parsed && !parsed.empty && accept.tlValue) {
          return {
            tryJar,
            mint1Token: cand.token,
            TL: accept.tlValue,
            miText: text,
            miAccept: accept,
            miParsed: parsed,
            wiz: pageWiz,
            pageUrl: pUrl,
            html: pageHtml,
            mint1,
            ranked,
            mt,
          };
        }
      }
      return {
        err: 'uicd',
        mt,
        lastUicd: lastUicdLocal,
        mint1,
        ranked,
      };
    }

    const workerCount = Math.min(parallel, mintTries);
    const workers = Array.from({ length: workerCount }, async () => {
      while (!winner) {
        const mt = nextTry++;
        if (mt >= mintTries) return;
        try {
          const res = await runMintMiAttempt(mt);
          doneTries++;
          if (res?.TL && res.tryJar && !winner) {
            winner = res;
            return;
          }
          if (res?.lastUicd) lastUicd = true;
          if (res?.mint1 && !meta.mint) {
            meta.mint = {
              engine: res.mint1.engine,
              bang: res.mint1.bang,
              len: res.mint1.token?.length,
              try: mt,
              invm: res.mint1.invm,
              expanded: res.mint1.expanded,
              afterR52: res.mint1.framing?.afterR52Bytes,
              mid: res.mint1.framing?.midEqChromePrefix,
              chromeBand: res.mint1.framing?.chromeBand,
              growN: res.mint1.meta?.invmGrow,
              candidates: (res.ranked || []).map((c) => ({
                score: c.score,
                prev: c.r52?.prev,
                bodyLen: c.r52?.bodyLen,
                len: c.token?.length,
              })),
              detail: res.mint1.meta,
            };
          }
        } catch (e) {
          doneTries++;
          miAttempts.push({
            try: mt,
            err: String(e.message || e).slice(0, 160),
          });
        }
      }
    });
    await Promise.all(workers);

    if (winner) {
      mint1Token = winner.mint1Token;
      TL = winner.TL;
      miText = winner.miText;
      miAccept = winner.miAccept;
      miParsed = winner.miParsed;
      wiz = winner.wiz;
      pageUrl = winner.pageUrl;
      html = winner.html;
      sessionJar = winner.tryJar;
      meta.mint = {
        engine: winner.mint1.engine,
        bang: winner.mint1.bang,
        len: winner.mint1.token?.length,
        try: winner.mt,
        invm: winner.mint1.invm,
        expanded: winner.mint1.expanded,
        afterR52: winner.mint1.framing?.afterR52Bytes,
        mid: winner.mint1.framing?.midEqChromePrefix,
        chromeBand: winner.mint1.framing?.chromeBand,
        growN: winner.mint1.meta?.invmGrow,
        candidates: (winner.ranked || []).map((c) => ({
          score: c.score,
          prev: c.r52?.prev,
          bodyLen: c.r52?.bodyLen,
          len: c.token?.length,
        })),
        detail: winner.mint1.meta,
        // true only when multi-worker race (PARALLEL>1); serial purecalc is false
        parallelWin: parallel > 1,
        serial: parallel <= 1,
      };
      hopMark('mint1+MI', {
        engine: winner.mint1.engine,
        len: winner.mint1.token?.length,
        candidates: winner.ranked?.length,
        try: winner.mt,
        parallel,
        afterR52: winner.mint1.framing?.afterR52Bytes,
        TL: true,
      });
      meta.miStatus = 200;
      try {
        jar.m.clear();
        for (const [k, v] of winner.tryJar.m.entries()) jar.m.set(k, v);
      } catch {
        /* best-effort */
      }
      try {
        installProxy(net.proxy);
      } catch {
        /* ignore */
      }
    }

    meta.miAttempts = miAttempts;
    meta.ms = Date.now() - loginT0;
    meta.mintTriesDone = doneTries;
    if (!winner || !miParsed || miParsed.empty) {
      throw new LoginError(
        !miParsed || miParsed.empty
          ? 'MI613e rejected (empty wrb). status=' +
              (meta.miStatus || '?') +
              ' tries=' +
              mintTries +
              ' parallel=' +
              parallel +
              ' body=' +
              String(miText).slice(0, 200)
          : 'MI613e missing TL (BotGuard mint not accepted). status=' +
              (meta.miStatus || '?') +
              ' uicd=' +
              lastUicd +
              ' tries=' +
              mintTries +
              ' parallel=' +
              parallel +
              ' done=' +
              doneTries +
              ' engine=' +
              (meta.mint?.engine || mintEngine) +
              ' ms=' +
              meta.ms +
              ' body=' +
              String(miText).slice(0, 180).replace(/\n/g, '|'),
        { meta }
      );
    }
    if (!TL) {
      throw new LoginError(
        'MI613e missing TL (BotGuard mint not accepted). status=' +
          (meta.miStatus || '?') +
          ' uicd=' +
          lastUicd +
          ' tries=' +
          mintTries +
          ' parallel=' +
          parallel +
          ' engine=' +
          (meta.mint?.engine || mintEngine) +
          ' ms=' +
          meta.ms +
          ' body=' +
          String(miText).slice(0, 180).replace(/\n/g, '|'),
        { meta }
      );
    }
    const challenge =
      extractChallengePath(miParsed.data) || extractChallengePath(miText);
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

    // Password challenge referer URL (also used as B4 referer).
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
    // Skip password-page HTML: B4 accepts identifier wiz + pwd referer (LIVE
    // 2026-07-17 n3 ok). Saves ~200–400ms download of 1.2MB pwd HTML.
    // Opt-out OPENCODE_SKIP_PWD_PAGE=0 if B4 rejects without pwd wiz.
    // Default ON (product speed). Explicit "0"/"false" forces pwd fetch.
    const skipPwdPage =
      process.env.OPENCODE_SKIP_PWD_PAGE !== '0' &&
      process.env.OPENCODE_SKIP_PWD_PAGE !== 'false';
    try {
      if (process.env.OPENCODE_FORCE_DISPATCHER_REFRESH === '1') {
        refreshSessionDispatcher();
      }
    } catch {
      /* ignore */
    }
    try {
      if (skipPwdPage) {
        hopMark('pwdPage-skip', { via: 'identifier-wiz' });
        meta.pwdPage = { skipped: true, via: 'identifier-wiz' };
        meta.mint2 = { reused: true, len: pwdToken?.length, via: 'identifier' };
        hopMark('mint2-skip', { reused: true });
      } else {
      const pwdRes = await sJarFetch(sessionJar, pwdReferer, {
        referer: pageUrl,
        accept: 'text/html,application/xhtml+xml',
        retries: 2,
      });
      pwdHtml = await pwdRes.text();
      hopMark('pwdPage', { status: pwdRes.status, len: pwdHtml.length });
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
      // Password-view re-mint: second full purecalc mint (~0.2–1.5s local).
      // LIVE product: identifier TL token is enough for B4 when MI already TL.
      // Default OFF for speed (OPENCODE_MINT_PWD_RETOKEN=1 to force).
      const doPwdMint =
        process.env.OPENCODE_MINT_PWD_RETOKEN === '1' ||
        process.env.OPENCODE_MINT_PWD_RETOKEN === 'true';
      if (doPwdMint) {
        try {
          try {
            installProxy(net.proxy);
          } catch {
            /* ignore */
          }
          const bgPack2 = extractBotguardPack(pwdHtml);
          const mint2t0 = Date.now();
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
            engine: mintEngine,
            expand: false,
          });
          hopMark('mint2-pwd', {
            bang: mint2.bang,
            len: mint2.token?.length,
            msLocal: Date.now() - mint2t0,
          });
          meta.mint2 = {
            engine: mint2.engine,
            bang: mint2.bang,
            len: mint2.token.length,
            via: 'pwd-page',
          };
          if (mint2.bang && mint2.token) pwdToken = mint2.token;
          try {
            installProxy(net.proxy);
          } catch {
            /* ignore */
          }
        } catch (e) {
          meta.mint2 = { err: e.message, reused: true, via: 'pwd-page' };
        }
      } else {
        meta.mint2 = { reused: true, len: pwdToken?.length, via: 'identifier' };
        hopMark('mint2-skip', { reused: true });
      }
      } // end !skipPwdPage
    } catch (e) {
      meta.pwdPage = { err: e.message };
      meta.mint2 = { reused: true, len: pwdToken?.length, via: 'identifier-fallback' };
      try {
        installProxy(net.proxy);
      } catch {
        /* ignore */
      }
    }

    async function runB4(wizForB4, refererForB4) {
      const b4Params = buildB4hajbParams({
        password: account.password,
        bgToken: pwdToken,
        wiz: wizForB4,
        TL,
        sessionPairs: miPairs,
      });
      const b4Url = batchUrl({
        rpcids: RPC.password,
        sourcePath: RPC.sourcePassword,
        fSid: wizForB4.fSid,
        bl: wizForB4.bl,
        dsh: wizForB4.dsh,
        hl: 'zh-CN',
        TL,
        soc: false,
      });
      const b4Body = batchBody(RPC.password, b4Params, wizForB4.at);
      const b4Res = await sBatch(sessionJar, {
        url: b4Url,
        dsh: wizForB4.dsh,
        body: b4Body,
        referer: refererForB4,
      });
      const text = await b4Res.text();
      return { status: b4Res.status, text };
    }

    // Overlap B4 server work (~2s di) with TLS warm to auth.opencode + opencode.
    // Real JWT callback is still ~1.5–2s server-side; warm only cuts cold connect.
    // Opt-out: OPENCODE_WARM_POSTAUTH=0.
    const doWarm =
      process.env.OPENCODE_WARM_POSTAUTH !== '0' &&
      process.env.OPENCODE_WARM_POSTAUTH !== 'false';
    const warmDuringB4 = doWarm
      ? Promise.all(
          ['https://auth.opencode.ai/', 'https://opencode.ai/'].map(
            async (u) => {
              try {
                const wr = await sJarFetch(sessionJar, u, {
                  method: 'GET',
                  retries: 1,
                  timeoutMs: 3500,
                  accept: '*/*',
                  navigate: false,
                });
                try {
                  if (typeof wr.body?.cancel === 'function')
                    await wr.body.cancel();
                  else await wr.arrayBuffer();
                } catch {
                  /* ignore */
                }
              } catch {
                /* best-effort */
              }
            }
          )
        )
      : Promise.resolve();

    const b4Promise = runB4(pwdWiz, pwdReferer);
    let b4Pack = await b4Promise;
    hopMark('B4hajb', {
      status: b4Pack.status,
      bodyLen: b4Pack.text?.length || 0,
      via: skipPwdPage ? 'ident-wiz' : 'pwd-wiz',
    });
    // Skip-pwd fallback ONLY when B4 truly failed (no CheckCookie / id_token).
    // Prior regex /null\s*,\s*null/ matched successful B4 nested JSON → false
    // fallback (+2.5s pwd HTML + re-B4) on every skip-pwd run.
    const b4LooksOk = (text) => {
      if (!text || text.length < 80) return false;
      if (extractCheckCookieUrl(text)) return true;
      if (/"id_token","(eyJ[^"]+)"/.test(text)) return true;
      if (/CheckCookie\?continue/i.test(text)) return true;
      // Real empty wrb: short body or explicit er/400 without CheckCookie
      if (/\[\"er\"/.test(text.slice(0, 200)) && text.length < 400)
        return false;
      return false;
    };
    if (skipPwdPage && !b4LooksOk(b4Pack.text)) {
      hopMark('pwdPage-fallback', {
        reason: 'b4-no-checkcookie',
        bodyLen: b4Pack.text?.length || 0,
      });
      try {
        const pwdRes = await sJarFetch(sessionJar, pwdReferer, {
          referer: pageUrl,
          accept: 'text/html,application/xhtml+xml',
          retries: 1,
        });
        pwdHtml = await pwdRes.text();
        const pw = extractWizContext(pwdHtml, pwdReferer);
        if (pw?.at && pw?.fSid) {
          pwdWiz = {
            ...wiz,
            ...pw,
            continue: pw.continue || wiz.continue,
            client_id: pw.client_id || wiz.client_id,
            nonce: pw.nonce || wiz.nonce,
            state: pw.state || wiz.state,
            redirect_uri: pw.redirect_uri || wiz.redirect_uri,
            rart: pw.rart || wiz.rart,
            dsh: pw.dsh || wiz.dsh,
          };
        }
        b4Pack = await runB4(pwdWiz, pwdReferer);
        hopMark('B4hajb-retry', {
          status: b4Pack.status,
          bodyLen: b4Pack.text?.length || 0,
        });
      } catch (e) {
        hopMark('pwdPage-fallback-err', { err: e.message?.slice?.(0, 80) });
      }
    }
    try {
      await warmDuringB4;
    } catch {
      /* ignore */
    }
    const b4Text = b4Pack.text;
    meta.b4Status = b4Pack.status;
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

    // B4 body is often escaped JSON (\"id_token\",\"eyJ…\"); also bare query form.
    const idm =
      b4Text.match(/"id_token","(eyJ[^"]+)"/) ||
      b4Text.match(/\\"id_token\\",\\"(eyJ[^\\"]+)/) ||
      b4Text.match(/\["id_token","(eyJ[^"]+)"/) ||
      b4Text.match(/id_token=([^&"\\]+)/);
    if (idm) {
      idToken = idm[1];
      hopMark('b4-id_token', { tokLen: idToken.length });
    }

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
      // Post-auth entry order (speed):
      // 1) nestedConsent from CheckCookie?continue= — jump straight to consent SPA
      //    (skips CheckCookie+SetSID ~0.4–0.5s when cookies already on jar after B4).
      // 2) Full CheckCookie URL (sets SID family if (1) fails).
      // 3) wiz.continue fallback only if B4 extract failed.
      // OPENCODE_POSTAUTH_CHECKCOOKIE=1 forces CheckCookie-first (old path).
      const forceCc =
        process.env.OPENCODE_POSTAUTH_CHECKCOOKIE === '1' ||
        process.env.OPENCODE_POSTAUTH_CHECKCOOKIE === 'true';
      const hops2 = [];
      if (!forceCc && nestedConsent && /consent|oauth/i.test(nestedConsent)) {
        hops2.push(nestedConsent);
      }
      if (continueUrl) hops2.push(continueUrl);
      if (!hops2.length && wiz.continue) {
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
        hopMark('post-auth-start', {
          u: u0.slice(0, 100),
          via: /consent/i.test(u0)
            ? 'nested-consent'
            : /CheckCookie/i.test(u0)
              ? 'checkcookie'
              : 'continue',
        });
        for (let i = 0; i < 20; i++) {
          const hopReferer = prevReferer;
          r = await sJarFetch(sessionJar, u, {
            referer: hopReferer,
            accept:
              'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
          });
          hopMark('post-auth-hop', {
            status: r.status,
            u: u.slice(0, 120),
            ref: hopReferer?.slice?.(0, 60),
            cookiesN: sessionJar.entries().length,
          });
          // auth cookie may appear mid-hop
          {
            const ac = sessionJar.get('auth');
            if (ac) {
              hopMark('auth-cookie', { via: 'mid-hop' });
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
                const auth = await finishOpencodeCallback(
                  sessionJar,
                  loc2,
                  sessionDispatcher
                );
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
            // Speed: SetSID body is only needed for meta-refresh URL. When B4
            // already gave nestedConsent (full consent URL with rapt/part), skip
            // reading multi-KB SetSID HTML — Set-Cookie headers already applied.
            if (
              r.status === 200 &&
              nestedConsent &&
              /SetSID|ssdc=1/i.test(u) &&
              /consent/i.test(nestedConsent)
            ) {
              try {
                if (typeof r.body?.cancel === 'function') await r.body.cancel();
                else await r.arrayBuffer();
              } catch {
                /* ignore drain */
              }
              hopMark('post-auth-setsid-fast', {
                u: u.slice(0, 100),
                to: nestedConsent.slice(0, 100),
                cookiesN: sessionJar.entries().length,
              });
              prevReferer = u;
              u = nestedConsent;
              continue;
            }
            // Consent SPA: id_token appears ~3–4KB into ~9KB HTML. Stream-read
            // and cancel once found to shave body download tail (small win).
            let body = '';
            const wantStream =
              /consent|oauth/i.test(u) &&
              r.body &&
              typeof r.body.getReader === 'function' &&
              process.env.OPENCODE_CONSENT_STREAM !== '0';
            if (wantStream) {
              try {
                const reader = r.body.getReader();
                const dec = new TextDecoder();
                while (true) {
                  const { done, value } = await reader.read();
                  if (done) break;
                  body += dec.decode(value, { stream: true });
                  if (
                    /id_token/.test(body) &&
                    /eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\./.test(body)
                  ) {
                    try {
                      await reader.cancel();
                    } catch {
                      /* ignore */
                    }
                    break;
                  }
                  if (body.length > 120000) break;
                }
              } catch {
                body = await r.text();
              }
            } else {
              body = await r.text();
            }
            try {
              const scratch = process.env.OPENCODE_SCRATCH;
              if (
                scratch &&
                (r.status === 401 ||
                  /SetSID|consent|oauth|Login/i.test(u) ||
                  /id_token|consent/i.test(body.slice(0, 5000)))
              ) {
                const { writeFileSync } = await import('node:fs');
                const tag = /SetSID/i.test(u)
                  ? 'setsid'
                  : /consent/i.test(u)
                    ? 'consent'
                    : 'hop';
                writeFileSync(
                  scratch +
                    '/postauth_last_' +
                    r.status +
                    '_' +
                    tag +
                    '.html',
                  body.slice(0, 200000)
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
            // OAuth consent SPA (gaiafe_materialnext): id_token lives in
            // data-initial-setup-data / data-credential-response as
            // ["id_token","eyJ..."] with HTML entities &quot; — not a form field.
            const embedTok =
              body.match(
                /\[\\?&quot;id_token\\?&quot;,\s*\\?&quot;(eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)\\?&quot;/
              ) ||
              body.match(
                /\["id_token",\s*"(eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)"/
              ) ||
              body.match(
                /id_token\\?&quot;,\s*\\?&quot;(eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)/
              );
            if (embedTok) {
              idToken = embedTok[1];
              const st =
                body.match(
                  /\[\\?&quot;state\\?&quot;,\s*\\?&quot;([^\\&"]+)\\?&quot;/
                ) ||
                body.match(/\["state",\s*"([^"]+)"/);
              if (st) providerState = st[1];
              meta.hops.push({
                step: 'consent-embed-id_token',
                tokLen: idToken.length,
                u: u.slice(0, 80),
              });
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
              let actionUrl = absUrl(u, action[1].replace(/&amp;/g, '&'));
              // Skip non-http form actions (about:blank / javascript: → undici unknown scheme)
              if (
                !actionUrl ||
                !/^https?:\/\//i.test(actionUrl)
              ) {
                meta.hops.push({
                  step: 'post-auth-form-skip',
                  action: String(action[1] || '').slice(0, 80),
                });
                break;
              }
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
              refreshSessionDispatcher();
              r = await sJarFetch(sessionJar, actionUrl, {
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
                    const auth = await finishOpencodeCallback(
                      sessionJar,
                      loc3,
                      sessionDispatcher
                    );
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
      r = await sJarFetch(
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
    r = await sJarFetch(sessionJar, OPENAUTH.googleCallback, {
      method: 'POST',
      contentType: 'application/x-www-form-urlencoded',
      origin: 'https://accounts.google.com',
      referer: 'https://accounts.google.com/',
      body: cbBody,
      // latency path: single try; warm already ran during mint/B4
      retries: 1,
    });
    meta.cbStatus = r.status;
    hopMark('google/callback', { status: r.status });
    let cbLoc = absUrl(OPENAUTH.googleCallback, r.headers.get('location'));
    for (let i = 0; i < 6 && cbLoc; i++) {
      r = await sJarFetch(sessionJar, cbLoc, { retries: 1 });
      hopMark('opencode-hop', {
        status: r.status,
        u: cbLoc.slice(0, 100),
      });
      const auth = sessionJar.get('auth') || jar.get('auth');
      if (auth) {
        hopMark('auth-cookie', { via: 'opencode-hop' });
        meta.ms = Date.now() - loginT0;
        return authResult(auth, meta);
      }
      cbLoc = absUrl(cbLoc, r.headers.get('location'));
    }

    const auth = jar.get('auth');
    if (!auth) throw new LoginError('callback completed but auth cookie missing');
    hopMark('auth-cookie', { via: 'final' });
    meta.ms = Date.now() - loginT0;
    return authResult(auth, meta);
  }
}

async function finishOpencodeCallback(jar, url, dispatcher) {
  let u = url;
  for (let i = 0; i < 6; i++) {
    const r = await jarFetch(jar, u, dispatcher ? { dispatcher } : {});
    const auth = jar.get('auth');
    if (auth) return auth;
    const loc = absUrl(u, r.headers.get('location'));
    if (!loc) break;
    u = loc;
  }
  return jar.get('auth');
}

function authResult(authCookie, meta) {
  if (meta && meta._t0 != null) {
    meta.ms = Date.now() - meta._t0;
    delete meta._t0;
  }
  return {
    authCookie,
    expiresAt: Date.now() + 365 * 86400 * 1000,
    meta,
  };
}
