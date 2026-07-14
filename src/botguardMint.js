/**
 * Zero-browser BotGuard token mint.
 * Loads bfkj interpreter + dynamic program from Google identifier HTML
 * inside the Chrome fingerprint env (src/env.js).
 *
 * Prefers evaluating the live gstatic AccountsSignInUi bundle (same script
 * Chrome loads) so window.botguard matches production init, then falls back
 * to ds:4 interpreter string only.
 */
import {
  createFingerprintEnv,
  CHROME_UA,
  WINDOW_METRICS,
  SCREEN_PROPS,
} from './env.js';
import { fetch as ufetch, getGlobalDispatcher } from 'undici';

/**
 * Extract BotGuard pack from identifier HTML (ds:4 AF_initDataCallback).
 * @param {string} html
 * @returns {{ view: string, interpreter: string, program: string, globalName: string, hash?: string }}
 */
export function extractBotguardPack(html) {
  if (!html || typeof html !== 'string') throw new Error('extractBotguardPack: html required');

  // Walk all AF_initDataCallback ds:N blobs for bfkj pack.
  // Live chrome-devtools: bfkj may sit under ds:3 (accountchooser) or ds:4
  // (identifier). Prefer longest program string (real attestation program).
  const candidates = [];
  const keys = ['ds:4', 'ds:3', 'ds:2', 'ds:1', 'ds:5', 'ds:0'];
  for (const key of keys) {
    const marker = "key: '" + key + "'";
    let idx = 0;
    while (true) {
      const start = html.indexOf(marker, idx);
      if (start < 0) break;
      const chunk = html.slice(start, start + 300000);
      const dataStart = chunk.indexOf('data:');
      if (dataStart < 0) {
        idx = start + 5;
        continue;
      }
      const dataPart = chunk.slice(dataStart + 5);
      const end = dataPart.indexOf(', sideChannel');
      if (end <= 0) {
        idx = start + 5;
        continue;
      }
      try {
        const data = Function('return (' + dataPart.slice(0, end) + ')')();
        const walk = (node, viewHint) => {
          if (!node) return;
          if (Array.isArray(node)) {
            if (node[0] === 'bfkj') {
              const interpreter = node[1]?.[5];
              const program = node[4];
              const globalName = node[5] || 'botguard';
              if (typeof interpreter === 'string' && typeof program === 'string' && program.length > 500) {
                candidates.push({
                  view:
                    typeof viewHint === 'string'
                      ? viewHint
                      : typeof data?.[3] === 'string'
                        ? data[3]
                        : 'identity-signin-identifier',
                  interpreter,
                  program,
                  globalName,
                  hash: typeof node[3] === 'string' ? node[3] : undefined,
                  key,
                  programLen: program.length,
                });
              }
            }
            for (const c of node) walk(c, viewHint);
          }
        };
        walk(data, data?.[3]);
      } catch {
        /* next */
      }
      idx = start + 5;
    }
  }
  if (candidates.length) {
    // Live chrome-devtools: natural mint uses AOa-prefixed program from ds:3/ds:4
    // (~35k, ~2996B bang tokens with AAAA marker). Prefer AOa/EOa over bare pOa
    // or longest-only ranking — longest pOa programs mint ~1600B without AAAA
    // and MI always returns gf.uicd under both hosts when program is wrong-shaped.
    const prefixRank = (p) => {
      if (typeof p !== 'string') return 0;
      // path_c_oracle / path_c_proto_hits / hook_bg_timeout_m: chrome cold TL
      // consistently uses pOa-prefixed programs (~36k). Prefer pOa over EOa —
      // EOa mints bang+AAAA under jsdom but MI stays gf.uicd even when chrome
      // TL baseline is pOa. AOa still highest if present (once-TL lucky pack).
      // mint_accept_once residual: unknown prefixes like "BODE" (rank was 20)
      // could beat short pOa via programLen — demote unknowns to 0.
      if (p.startsWith('AOa')) return 100;
      if (p.startsWith('pOa')) return 96;
      if (p.startsWith('EOa')) return 90;
      if (p.startsWith('uOa')) return 70;
      if (p.startsWith('vOY') || p.startsWith('vOa')) return 40;
      if (p.startsWith('oOa')) return 5;
      if (p.startsWith('ZOV') || p.startsWith('ZOVx') || p.startsWith('ZOVC')) return 1;
      return 0;
    };
    // Prefer ds:3/ds:4 (identifier / accountchooser live packs) over ds:0-2
    const keyRank = (k) =>
      k === 'ds:3' ? 30 : k === 'ds:4' ? 28 : k === 'ds:2' ? 10 : 0;
    // path_c TL baseline is pOa (~36k). Prefer pOa/AOa only when available —
    // mint_accept_midblock residual: EOa/dOPZ packs mint AAAA but stay uicd.
    // Unknown prefixes (kORk/BODE/dOPZ) and EOa are fallbacks only if no pOa/AOa.
    const preferred = candidates.filter(
      (c) =>
        typeof c.program === 'string' &&
        (c.program.startsWith('pOa') || c.program.startsWith('AOa'))
    );
    const known = candidates.filter((c) => prefixRank(c.program) > 0);
    const pool = preferred.length
      ? preferred
      : known.length
        ? known
        : candidates;
    pool.sort((a, b) => {
      const pr = prefixRank(b.program) - prefixRank(a.program);
      if (pr) return pr;
      const kr = keyRank(b.key) - keyRank(a.key);
      if (kr) return kr;
      // Prefer ~36k path_c size over huge outliers
      const sizeScore = (len) => Math.abs(len - 36000);
      const sr = sizeScore(a.programLen) - sizeScore(b.programLen);
      if (sr) return sr;
      return b.programLen - a.programLen;
    });
    const best = pool[0];
    return {
      view: best.view,
      interpreter: best.interpreter,
      program: best.program,
      globalName: best.globalName,
      hash: best.hash,
    };
  }

  // Fallback regex for interpreter only
  const m = html.match(
    /identity-signin-identifier",\["bfkj",\[null,null,null,null,null,"((?:\\.|[^"\\])*)"\]/
  );
  if (!m) throw new Error('extractBotguardPack: bfkj interpreter not found');
  const interpreter = JSON.parse('"' + m[1] + '"');
  const ds2 = html.match(/key: 'ds:2'[\s\S]{0,300}?data:(\[[\s\S]*?\]), sideChannel/);
  let program = '';
  if (ds2) {
    try {
      program = String(Function('return (' + ds2[1] + ')')()[0] || '');
    } catch {
      program = '';
    }
  }
  return {
    view: 'identity-signin-identifier',
    interpreter,
    program,
    globalName: 'botguard',
  };
}

/**
 * Extract WIZ tokens from identifier HTML / URL.
 */
export function extractWizContext(html, pageUrl) {
  const at = (html.match(/"SNlM0e":"([^"]+)"/) || [])[1];
  const fSid = (html.match(/"FdrFJe":"([^"]+)"/) || [])[1];
  const bl = (html.match(/"cfb2h":"([^"]+)"/) || [])[1];
  const dshHtml = (html.match(/"Qzxixc":"([^"]+)"/) || [])[1];
  let dsh = dshHtml;
  let rart;
  let cont;
  let client_id;
  let nonce;
  let state;
  let redirect_uri;
  try {
    const u = new URL(pageUrl);
    dsh = u.searchParams.get('dsh') || dsh;
    rart = u.searchParams.get('rart');
    cont = u.searchParams.get('continue');
    client_id = u.searchParams.get('client_id');
    nonce = u.searchParams.get('nonce');
    state = u.searchParams.get('state');
    redirect_uri = u.searchParams.get('redirect_uri');
  } catch {
    /* ignore */
  }
  return {
    at,
    fSid: fSid != null ? String(fSid) : undefined,
    bl,
    dsh,
    rart,
    continue: cont,
    client_id,
    nonce,
    state,
    redirect_uri,
    pageUrl,
  };
}

function callMint(bg, program, label) {
  return new Promise((resolve) => {
    const t = setTimeout(() => resolve({ label, err: 'timeout' }), 12000);
    try {
      if (!bg || typeof bg.a !== 'function') {
        clearTimeout(t);
        return resolve({ label, err: 'no botguard.a' });
      }
      const ret = bg.a(
        program,
        function (asyncSnap) {
          if (typeof asyncSnap === 'function') {
            try {
              asyncSnap(
                (tok) => {
                  clearTimeout(t);
                  resolve(tokenResult(label, 'async', tok));
                },
                [null, null, null, null]
              );
            } catch (e) {
              clearTimeout(t);
              resolve({ label, err: e.message, via: 'async-throw' });
            }
          }
        },
        true,
        null,
        () => {},
        [[], []]
      );
      if (Array.isArray(ret) && typeof ret[0] === 'function') {
        try {
          const s = ret[0]((tok) => {
            clearTimeout(t);
            resolve(tokenResult(label, 'sync-cb', tok));
          });
          if (typeof s === 'string') {
            clearTimeout(t);
            resolve(tokenResult(label, 'sync-ret', s));
          }
        } catch {
          /* wait async */
        }
      }
    } catch (e) {
      clearTimeout(t);
      resolve({ label, err: e.message });
    }
  });
}

function tokenResult(label, via, tok) {
  const full = String(tok ?? '');
  // Program-echo / FNL noise is not an attestation token.
  // Live chrome-devtools natural mint: ~2996–4348B bang tokens with AAAA.
  // Upper bound was 4000 and rejected valid long chrome-pair mints (4036/4348).
  const bang =
    full.startsWith('!') &&
    full.length >= 800 &&
    full.length <= 6000 &&
    !full.startsWith('!uOa') &&
    !full.startsWith('!EOa') &&
    !full.startsWith('!pOa') &&
    !/^!FNL/.test(full);
  return {
    label,
    via,
    full,
    len: full.length,
    bang,
    head: full.slice(0, 64),
    r52: bang ? decodeR52(full) : null,
  };
}

/**
 * Decode first 0x52 attestation field (path_c residual metric).
 * Chrome TL compact: next≈34–47, bodyLen≈28–36 after marker 6801077e004b.
 */
function decodeR52(tok) {
  if (!tok?.startsWith('!')) return null;
  try {
    let b = tok.slice(1).replace(/-/g, '+').replace(/_/g, '/');
    while (b.length % 4) b += '=';
    const buf = Buffer.from(b, 'base64');
    for (let i = 85; i < 140 && i < buf.length - 8; i++) {
      if (buf[i] !== 0x52) continue;
      const next = buf.readUInt32BE(i + 1);
      if (next <= 0 || next > 4000) continue;
      const payload = buf.subarray(i + 5, Math.min(i + 5 + next, buf.length));
      return {
        prev: buf.readUInt32BE(i - 4),
        next,
        bodyLen: Math.max(0, payload.length - 6),
        hasAAAA: tok.includes('AAAA'),
        marker: payload.subarray(0, 6).toString('hex'),
      };
    }
  } catch {
    /* ignore */
  }
  return null;
}

/**
 * chrome r52_body_writers / chrome_tl_body_capture: cold mint emits
 * layout vector twice (+ optional browserinfo/f.mt), reads dpr×4 / ua×4.
 * Pure interpreter jsdom skips gstatic layout emitter → bloated 0x52 body.
 *
 * layout_size_ab: synthetic layout shrinks body 250→15–20 (over-compact, still
 * uicd). chrome TL bodyLen≈28–36. So emit layout carefully:
 *  - default: layout×2 only (chrome json layout hits) + host read pad
 *  - OPENCODE_MINT_STREAMZ=1 also emits browserinfo/f.mt (can over-compact)
 *  - OPENCODE_MINT_LAYOUT_EMIT=0 disables entirely
 *
 * @param {object} win
 * @param {{ streamz?: boolean, reads?: boolean, layoutN?: number }} [opts]
 */
/**
 * Pad host property reads toward chrome cold mint counts without injecting
 * JSON (which over-compacts the 0x52 body). Safe default ON.
 */
function padChromeHostReads(win) {
  if (!win || process.env.OPENCODE_MINT_HOST_PAD === '0') return;
  try {
    for (let i = 0; i < 4; i++) void win.devicePixelRatio;
    for (let i = 0; i < 3; i++) {
      void win.innerWidth;
      void win.innerHeight;
    }
    for (let i = 0; i < 2; i++) {
      void win.outerWidth;
      void win.outerHeight;
    }
    // fe_flag_reverse near layout emit: screenX/Y/Left/Top ×2, all BarProp
    // .visible ×6, closed/opener/frameElement/length, screen.avail* ×3
    void win.screenX;
    void win.screenY;
    void win.screenLeft;
    void win.screenTop;
    for (const bar of [
      'menubar',
      'toolbar',
      'locationbar',
      'personalbar',
      'scrollbars',
      'statusbar',
    ]) {
      try {
        void win[bar];
        void win[bar]?.visible;
        void win[bar]?.visible;
      } catch {
        /* ignore */
      }
    }
    void win.closed;
    void win.opener;
    void win.frameElement;
    void win.length;
    try {
      void win.screen?.width;
      void win.screen?.height;
      void win.screen?.availWidth;
      void win.screen?.availHeight;
      void win.screen?.availLeft;
      void win.screen?.availTop;
      void win.screen?.colorDepth;
      void win.screen?.pixelDepth;
      void win.screen?.orientation;
    } catch {
      /* ignore */
    }
    void win.isSecureContext;
    for (let i = 0; i < 4; i++) void win.navigator?.userAgent;
    for (let i = 0; i < 3; i++) void win.navigator?.plugins;
    void win.navigator?.plugins?.length;
    void win.navigator?.mimeTypes;
    void win.navigator?.languages;
    void win.navigator?.hardwareConcurrency;
    void win.navigator?.deviceMemory;
    void win.navigator?.maxTouchPoints;
    void win.navigator?.connection;
    void win.navigator?.mediaDevices;
    void win.navigator?.webdriver;
    try {
      void win.document?.hasFocus?.();
    } catch {
      /* ignore */
    }
    // Date.now pad: chrome ~8–9; bare jsdom often 6
    if (typeof win.Date?.now === 'function') {
      win.Date.now();
      win.Date.now();
      win.Date.now();
    }
    // Do NOT pad Math.random / Function.toString — host_delta_mint showed
    // pre-mint random thrash inflated prev (→96) and flipped marker 004b→004c.
  } catch {
    /* ignore */
  }
}

function emitChromeLayoutSurfaces(win, opts = {}) {
  // OPENCODE_MINT_LAYOUT_EMIT=0 disables. Default path schedules this late
  // (~2.2s, chrome_layout_stack). Immediate/early inject over-compacts body.
  if (!win || process.env.OPENCODE_MINT_LAYOUT_EMIT === '0') return;
  try {
    const dpr = Number(win.devicePixelRatio) || WINDOW_METRICS.devicePixelRatio;
    const sw = Number(win.screen?.width) || SCREEN_PROPS.width;
    const sh = Number(win.screen?.height) || SCREEN_PROPS.height;
    const iw = Number(win.innerWidth) || WINDOW_METRICS.innerWidth;
    const ih = Number(win.innerHeight) || WINDOW_METRICS.innerHeight;
    // chrome cold: [9,1,1.5,[null,2160,3840],[null,904,1525],[1,1,null,1],[0,0,0]]
    const layout = [
      9,
      1,
      dpr,
      [null, sh * dpr, sw * dpr],
      [null, ih, iw],
      [1, 1, null, 1],
      [0, 0, 0],
    ];
    const doReads = opts.reads !== false;
    if (doReads) {
      try {
        void win.devicePixelRatio;
        void win.devicePixelRatio;
        void win.innerWidth;
        void win.innerHeight;
        void win.outerWidth;
        void win.outerHeight;
        void win.navigator?.userAgent;
        void win.navigator?.plugins;
        void win.navigator?.webdriver;
      } catch {
        /* ignore */
      }
    }
    try {
      const js = win.JSON?.stringify?.bind(win.JSON);
      if (typeof js !== 'function') return;
      const n = Number(opts.layoutN ?? 2);
      for (let i = 0; i < n; i++) js(layout);
      const streamz =
        opts.streamz === true || process.env.OPENCODE_MINT_STREAMZ === '1';
      if (streamz) {
        js([
          0,
          'xK4gQc',
          2,
          'POST',
          0,
          'V1GM4b',
          2,
          '/v3/signin/_/AccountsSignInUi/browserinfo',
          0,
          'OWXEXe',
        ]);
        js([0, 'IE0Oi', 2, '4', 0, 'cESSm', 2, 'f.mt', 0, 'OWXEXe']);
      }
    } catch {
      /* ignore */
    }
  } catch {
    /* ignore */
  }
}

/**
 * Mint BotGuard attestation token inside fingerprint env.
 *
 * Critical (verified against live Chrome):
 * - Use FULL program from ds:4 (with `uOa`/`EOa` prefix).
 * - Prefer **async** snapshot; sync-ret often returns `FNL~` noise — ignore non-bang.
 * - **Must set #identifierId value to the account email before snap** — tokens
 *   minted with empty/partial email get gf.uicd on MI613e (session-order A/B).
 * - Match natural a() signature: (prog, cb, true, undefined, h, [[],[]], "", false, fns)
 *
 * @param {{ interpreter: string, program: string, globalName?: string, pageUrl?: string, email?: string }} pack
 * @returns {Promise<{ token: string|null, tokenCandidates: string[], attempts: object[], bang: boolean }>}
 */
/**
 * Pull external AccountsSignInUi script URL from identifier HTML (same one Chrome loads).
 */
export function extractAccountsSignInUiScriptUrl(html) {
  if (!html) return null;
  const m = html.match(
    /<script[^>]+src=["'](https:\/\/www\.gstatic\.com\/_\/mss\/boq-identity\/[^"']+)["']/i
  );
  return m ? m[1] : null;
}

async function fetchText(url, { cookie, referer } = {}) {
  const headers = {
    'User-Agent': CHROME_UA,
    Accept: '*/*',
    'Accept-Language': 'zh-CN,zh;q=0.9',
    Referer: referer || 'https://accounts.google.com/',
  };
  if (cookie) headers.Cookie = cookie;
  const init = { headers, dispatcher: getGlobalDispatcher() };
  const res = await ufetch(url, init);
  if (!res.ok) throw new Error('fetch ' + url.slice(0, 80) + ' HTTP ' + res.status);
  return res.text();
}

/**
 * AccountsSignInUi gstatic throws Error("ib") unless yga/xga see a valid
 * base-js URL: xga requires (/_/js/)|(/_/ss/) AND /k= in the URL string.
 * yga reads _.ia._F_jsUrl or #base-js script/link src|href.
 * scripts/_gstatic_xga_fix.mjs: with markers, gstatic evalOk=true (8/8).
 */
function installGstaticBaseJsMarkers(win, gstaticUrl) {
  if (!win || !gstaticUrl) return;
  try {
    win._F_jsUrl = gstaticUrl;
  } catch {
    /* ignore */
  }
  try {
    if (!win._) win._ = {};
    if (!win._.ia) win._.ia = {};
    win._.ia._F_jsUrl = gstaticUrl;
  } catch {
    /* ignore */
  }
  try {
    let el = win.document.getElementById('base-js');
    if (!el) {
      el = win.document.createElement('script');
      el.id = 'base-js';
      // Do NOT set el.src — that triggers ResourceLoader load → onJsLoad →
      // performance.now (perf_now_stack / path_c_host_hits chrome×0 jsdom×1).
      // yga reads #base-js src OR _.ia._F_jsUrl; markers above cover URL check.
      try {
        el.setAttribute('data-src', gstaticUrl);
      } catch {
        /* ignore */
      }
      try {
        (win.document.head || win.document.body).appendChild(el);
      } catch {
        /* ignore */
      }
    } else {
      try {
        // Clear any loadable src left on the shell element
        try {
          el.removeAttribute('src');
        } catch {
          /* ignore */
        }
        el.setAttribute('data-src', gstaticUrl);
      } catch {
        /* ignore */
      }
    }
  } catch {
    /* ignore */
  }
}

export async function mintBotguardToken(pack) {
  if (!pack?.interpreter) throw new Error('mintBotguardToken: interpreter required');
  const program = pack.program || '';
  const globalName = pack.globalName || 'botguard';
  const pageUrl = pack.pageUrl || 'https://accounts.google.com/v3/signin/identifier';
  const email = pack.email || '';

  // Keep full identifier HTML (including script tags) so AF_initDataCallback +
  // form DOM match Chrome. External scripts are NOT auto-run by jsdom without
  // a ResourceLoader — we fetch the gstatic bundle ourselves and eval it.
  let htmlOpt;
  let gstaticUrl = null;
  if (pack.html && typeof pack.html === 'string' && pack.html.length > 500) {
    gstaticUrl = extractAccountsSignInUiScriptUrl(pack.html);
    // Strip external script tags so jsdom doesn't hang on resource loads;
    // we inject the bundle manually after fingerprint apply.
    // KEEP #base-js shell: live accounts HTML has
    //   <script ... id="base-js" src="https://www.gstatic.com/_/mss/.../k=...">
    // yga/xga and AccountsSignInUi expect that element (chrome-devtools).
    // Replace its src with empty and re-point after markers — or keep tag without
    // loading by removing only the src attribute so id="base-js" remains.
    htmlOpt = pack.html.replace(
      /<script\b([^>]*)\bsrc\s*=\s*(["'])([^"']*)\2([^>]*)>\s*<\/script>/gi,
      (full, pre, q, src, post) => {
        const attrs = String(pre) + String(post);
        if (/\bid\s*=\s*["']base-js["']/i.test(attrs) || /\bid\s*=\s*["']base-js["']/i.test(full)) {
          // Keep id=base-js for yga/xga markers WITHOUT a loadable src.
          // path_c_host_hits / perf_now_stack: loading base-js (even empty
          // interceptor body) fires page onJsLoad → performance.now×1 while
          // chrome cold mint re-eval path has perf.now×0. Markers restore URL
          // as a non-loading data attribute + installGstaticBaseJsMarkers.
          return (
            '<script' +
            pre +
            ' id="base-js" data-src=' +
            q +
            (gstaticUrl || src) +
            q +
            post +
            '></script>'
          );
        }
        return '';
      }
    );
  }

  const { window } = await createFingerprintEnv({
    url: pageUrl,
    userAgent: CHROME_UA,
    html: htmlOpt,
  });

  // path_c / block_mid_iframe residual (2026-07-14):
  // After first bscframe success, jsdom BG creates a second blank iframe
  // (PO @t~40, display:none, no src) that chrome cold does not.
  // snap_window_ops: chrome snap creates 1 late iframe; mid must not steal
  // iframeN or poison BG state. Default ON — only kill early blank mid.
  // OPENCODE_BLOCK_MID_IFRAME=0 disables.
  try {
    if (process.env.OPENCODE_BLOCK_MID_IFRAME !== '0') {
      installBlockMidIframe(window);
    }
  } catch {
    /* ignore */
  }

  // Inject session cookies if provided (GAPS / NID / etc.) so document.cookie
  // matches the HTTP jar BotGuard may fingerprint.
  if (pack.cookie && typeof pack.cookie === 'string') {
    try {
      for (const part of pack.cookie.split(';')) {
        const t = part.trim();
        if (!t) continue;
        try {
          window.document.cookie = t + '; path=/';
        } catch {
          /* ignore */
        }
      }
    } catch {
      /* ignore */
    }
  }

  const body = window.document.body;

  // Identifier form — live DOM after real Chrome typing (dom_after_type.json):
  //   type="text", autocomplete="username webauthn", data-initial-value=<email>,
  //   class="whsOnd zHQkBf", jsname="YPqjbf", selection at end, focused.
  // set-value alone leaves data-initial-value="" → MI gf.uicd.
  let identifierInput = window.document.querySelector('#identifierId');
  if (!identifierInput) {
    identifierInput = window.document.createElement('input');
    identifierInput.id = 'identifierId';
    identifierInput.type = 'text';
    identifierInput.name = 'identifier';
    identifierInput.autocomplete = 'username webauthn';
    identifierInput.className = 'whsOnd zHQkBf';
    identifierInput.setAttribute('jsname', 'YPqjbf');
    identifierInput.setAttribute('aria-label', '邮箱或电话号码');
    body.appendChild(identifierInput);
  }

  // Full gstatic AccountsSignInUi is opt-in (OPENCODE_MINT_GSTATIC=1).
  // Default is interpreter-only: gstatic often schedules async Error("je") that
  // escapes jsdom and crashes the Node process even after xga/base-js markers
  // (passive_body_probe / shipped_mint_accept). Markers still applied so opt-in
  // loads past Error("ib") (yga/xga URL check — scripts/_gstatic_xga_fix.mjs).
  let loadVia = 'none';
  const tryGstatic =
    !!gstaticUrl && process.env.OPENCODE_MINT_GSTATIC === '1';
  if (gstaticUrl) {
    try {
      installGstaticBaseJsMarkers(window, gstaticUrl);
    } catch {
      /* ignore */
    }
  }
  if (tryGstatic) {
    const onUnhandled = (reason) => {
      const msg = String(reason?.message || reason || '');
      if (/^(ib|je|gb|hb)/.test(msg) || /gstatic|boq-identity/i.test(msg)) {
        /* swallow gstatic async noise */
      }
    };
    try {
      process.on('uncaughtException', onUnhandled);
      process.on('unhandledRejection', onUnhandled);
    } catch {
      /* ignore */
    }
    try {
      const bundle = await fetchText(gstaticUrl, {
        cookie: pack.cookie,
        referer: pageUrl,
      });
      if (bundle && bundle.length > 1000) {
        const preamble =
          'try{this._F_jsUrl=' +
          JSON.stringify(gstaticUrl) +
          ';if(!this._)this._={};if(!this._.ia)this._.ia={};this._.ia._F_jsUrl=' +
          JSON.stringify(gstaticUrl) +
          ';}catch(e){}\n';
        try {
          try {
            window.addEventListener?.('error', function (ev) {
              try {
                ev.preventDefault?.();
                ev.stopPropagation?.();
              } catch {
                /* ignore */
              }
              return true;
            });
          } catch {
            /* ignore */
          }
          window.eval(preamble + bundle);
          loadVia = 'gstatic';
        } catch {
          loadVia = 'gstatic_fail';
        }
      }
    } catch {
      loadVia = 'gstatic_fetch_fail';
    } finally {
      try {
        process.off('uncaughtException', onUnhandled);
        process.off('unhandledRejection', onUnhandled);
      } catch {
        /* ignore */
      }
    }
  }

  if (!window[globalName]?.a && !window.botguard?.a) {
    try {
      window.eval(pack.interpreter);
      loadVia =
        loadVia === 'gstatic'
          ? 'gstatic+interpreter'
          : loadVia.startsWith('gstatic')
            ? loadVia + '+interpreter'
            : 'interpreter';
    } catch (e) {
      return {
        token: null,
        tokenCandidates: [],
        bang: false,
        attempts: [{ err: 'interpreter eval: ' + e.message, loadVia }],
      };
    }
  }

  const bg = window[globalName] || window.botguard;
  if (!bg || typeof bg.a !== 'function') {
    return {
      token: null,
      tokenCandidates: [],
      bang: false,
      attempts: [{ err: 'botguard.a missing after eval', loadVia }],
    };
  }

  /**
   * Set identifier email for BotGuard. Critical: data-initial-value must equal
   * final email (empty data-initial-value → MI gf.uicd).
   * Default is set-value (lucky once-TL path). Char-by-char typing is opt-in
   * via OPENCODE_MINT_TYPE_EMAIL=1 (slower; not required for bang/AAAA).
   */
  async function typeEmailIntoIdentifier(addr) {
    if (!addr || !identifierInput) return;
    const typeChars = process.env.OPENCODE_MINT_TYPE_EMAIL === '1';
    try {
      identifierInput.focus?.();
      identifierInput.dispatchEvent(new window.Event('focus', { bubbles: true }));
    } catch {
      /* ignore */
    }
    // bg.f is optional — lucky once-TL keys were [m,bg,a,AOa_] without f
    try {
      if (typeof bg.f === 'function' && process.env.OPENCODE_MINT_CALL_F !== '0')
        bg.f(() => {});
    } catch {
      /* ignore */
    }
    if (!typeChars) {
      identifierInput.value = addr;
      identifierInput.setAttribute('data-initial-value', addr);
      try {
        identifierInput.setSelectionRange?.(addr.length, addr.length);
        identifierInput.dispatchEvent(new window.Event('input', { bubbles: true }));
        identifierInput.dispatchEvent(new window.Event('change', { bubbles: true }));
      } catch {
        /* ignore */
      }
      return;
    }
    try {
      identifierInput.value = '';
      identifierInput.setAttribute('data-initial-value', '');
    } catch {
      /* ignore */
    }
    for (let i = 0; i < addr.length; i++) {
      const ch = addr[i];
      const partial = addr.slice(0, i + 1);
      identifierInput.value = partial;
      identifierInput.setAttribute('data-initial-value', partial);
      try {
        const opts = {
          key: ch,
          code: /[a-zA-Z]/.test(ch)
            ? 'Key' + ch.toUpperCase()
            : /[0-9]/.test(ch)
              ? 'Digit' + ch
              : ch,
          keyCode: ch.charCodeAt(0),
          which: ch.charCodeAt(0),
          charCode: ch.charCodeAt(0),
          bubbles: true,
          cancelable: true,
        };
        identifierInput.dispatchEvent(new window.KeyboardEvent('keydown', opts));
        identifierInput.dispatchEvent(new window.KeyboardEvent('keypress', opts));
        identifierInput.dispatchEvent(
          new (window.InputEvent || window.Event)('input', {
            bubbles: true,
            data: ch,
            inputType: 'insertText',
          })
        );
        identifierInput.dispatchEvent(new window.KeyboardEvent('keyup', opts));
      } catch {
        try {
          identifierInput.dispatchEvent(new window.Event('input', { bubbles: true }));
        } catch {
          /* ignore */
        }
      }
      try {
        identifierInput.setSelectionRange?.(partial.length, partial.length);
      } catch {
        /* ignore */
      }
      await new Promise((r) => setTimeout(r, 12 + ((i * 3) % 8)));
      try {
        body.dispatchEvent(
          new window.MouseEvent('mousemove', {
            clientX: 80 + i * 3,
            clientY: 120 + (i % 7),
            bubbles: true,
          })
        );
      } catch {
        /* ignore */
      }
    }
    identifierInput.value = addr;
    identifierInput.setAttribute('data-initial-value', addr);
    try {
      identifierInput.setSelectionRange?.(addr.length, addr.length);
      identifierInput.dispatchEvent(new window.Event('change', { bubbles: true }));
    } catch {
      /* ignore */
    }
  }

  // 2) Email AFTER BotGuard is loaded (order matches real page)
  if (email) {
    await typeEmailIntoIdentifier(email);
  }

  // Host read pad (no JSON inject): chrome_tl_body_capture shows dpr×4, ua×4,
  // inner×3, Date.now×7–9 during cold mint. jsdom under-reads (dpr×2, ua×1,
  // date×6). Pad property gets only.
  try {
    padChromeHostReads(window);
  } catch {
    /* ignore */
  }
  // chrome_body_ops TL:true: real Fe layout @t≈2513 then snap host collect
  // @3045 (canvas/webgl/span/a/audio/video). Synthetic layout+streamz often
  // over-compacts body to 14–20 while chrome TL is 29–42 (token_hex_ab).
  // snap_collect_ab: layout inject never reached bodyLen 28–40 band.
  // Default OFF; opt-in late/immediate for research.
  try {
    const mode = process.env.OPENCODE_MINT_LAYOUT_EMIT || '0';
    if (mode === 'immediate' || mode === '1') {
      emitChromeLayoutSurfaces(window, {
        layoutN: 2,
        reads: true,
        streamz: true,
      });
    } else if (mode === 'late') {
      const lateMs = Number(process.env.OPENCODE_MINT_LAYOUT_MS || 2510);
      setTimeout(() => {
        try {
          emitChromeLayoutSurfaces(window, {
            layoutN: 2,
            reads: true,
            streamz: process.env.OPENCODE_MINT_STREAMZ !== '0',
          });
        } catch {
          /* ignore */
        }
      }, lateMs);
    }
  } catch {
    /* ignore */
  }

  // chrome_body_ops timers: 16000, 3000, 30000 (×1 during mint). body_host_reads
  // also saw 5500/30000×2 on gstatic path. Book chrome-like idle timers (no-op).
  try {
    if (process.env.OPENCODE_MINT_TIMER_PAD !== '0') {
      const st = window.setTimeout?.bind(window);
      if (typeof st === 'function') {
        st(() => {}, 16000);
        st(() => {}, 3000);
        st(() => {}, 5500);
        st(() => {}, 30000);
      }
    }
  } catch {
    /* ignore */
  }

  const attempts = [];
  const tokenCandidates = [];
  const seenTokenCandidates = new Set();
  const rememberToken = (res) => {
    if (!res?.bang || typeof res.full !== 'string' || seenTokenCandidates.has(res.full)) {
      return;
    }
    seenTokenCandidates.add(res.full);
    tokenCandidates.push(res.full);
  };

  /**
   * BotGuard collects signals over time. Warm-up then snap.
   * Prefer async bang token; also poll ret[0] as backup (jsdom sometimes
   * delays asyncSnap registration).
   * Live chrome-devtools natural mint on this host: ~2996B bang tokens
   * (path_c re-mint often ~1600-1700). Prefer longer tokens closer to 3000.
   * Compact chrome TL: r52 next≈34–47 bodyLen≈28–36 after 6801077e004b.
   */
  // chrome_snap_timeline: TL body at first snap ~140ms after a/f, not 3200ms.
  // COLLECT_MS only bounds final timeout; real snap is after push.15.
  const COLLECT_MS = Number(process.env.BOTGUARD_COLLECT_MS || 800);

  function attemptA(prog, label) {
    return new Promise((resolve) => {
      let settled = false;
      const finish = (result) => {
        if (settled) return;
        if (result.bang) {
          settled = true;
          clearTimeout(t);
          resolve(result);
        } else if (result.err === 'timeout' || result.force) {
          settled = true;
          clearTimeout(t);
          resolve(result);
        } else {
          attempts.push(result);
        }
      };
      const t = setTimeout(() => {
        finish({ label, err: 'timeout', force: true });
      }, Math.max(18000, COLLECT_MS + 12000));

      try {
        let asyncSnapFn = null;
        // Natural Chrome AccountsSignInUi signature (live hook):
        // a(program, cb, true, undefined, h, [[],[]], "", false, [fn,fn,fn,fn])
        const emptyFns = [() => {}, () => {}, () => {}, () => {}];
        const ret = bg.a(
          prog,
          function (asyncSnap) {
            if (typeof asyncSnap === 'function') asyncSnapFn = asyncSnap;
          },
          true,
          undefined,
          () => {},
          [[], []],
          '',
          false,
          emptyFns
        );

        // chrome_snap_timeline (2026-07-14): first asyncSnap @t≈138ms after f.W
        // yields bodyLen≈39 prev≈29 TL:true. Later snaps thrash → bodyLen 3–7.
        // The natural push.15 stamp is ~156ms on this host. Keep the historical
        // eager queue by default; OPENCODE_MINT_F_DELAY_MS allows the reverse
        // A/B where f is queued after push.15 instead of before it.
        const earlyF = process.env.OPENCODE_MINT_EARLY_F !== '0';
        const fDelayMs = Math.max(
          0,
          Number(process.env.OPENCODE_MINT_F_DELAY_MS || 0)
        );
        let saw15At = 0;
        try {
          let fCalls = 0;
          let saw15 = false;
          const maxF = Number(process.env.OPENCODE_MINT_F_COUNT || 2);
          const callF = () => {
            if (fCalls >= maxF || typeof bg.f !== 'function') return false;
            try {
              bg.f(() => {});
              fCalls++;
              return true;
            } catch {
              return false;
            }
          };
          const delayedF = fDelayMs > 0;
          const scheduleF = (delay = fDelayMs) => {
            if (fCalls >= maxF) return;
            setTimeout(() => {
              if (fCalls >= maxF) return;
              if (!callF()) setTimeout(() => callF(), 1);
              if (!delayedF && fCalls < maxF) setTimeout(() => callF(), 1);
            }, Math.max(0, delay));
          };
          if (process.env.OPENCODE_MINT_CALL_F === '1' || earlyF || delayedF) {
            // Poll for G.f after a() — F installs it early; queue W while M pending
            let polls = 0;
            const pollF = () => {
              polls++;
              if (fCalls >= maxF) return;
              if (typeof bg.f === 'function') {
                if (delayedF && !saw15) {
                  if (polls < 40) setTimeout(pollF, 0);
                  return;
                }
                if (delayedF) scheduleF();
                else {
                  callF();
                  if (fCalls < maxF) setTimeout(() => callF(), 1);
                }
                return;
              }
              if (polls < 40) setTimeout(pollF, 0);
            };
            Promise.resolve().then(pollF);
            try {
              const ap = window.Array?.prototype?.push;
              if (typeof ap === 'function' && !ap.__fpEarlyF) {
                const orig = ap;
                window.Array.prototype.push = function (...args) {
                  const r = orig.apply(this, args);
                  try {
                    if (
                      !saw15 &&
                      args[0] === 15 &&
                      typeof bg.f === 'function'
                    ) {
                      saw15 = true;
                      saw15At = Date.now();
                      if (delayedF) scheduleF();
                      else {
                        // Ensure f delivered (if poll missed queue window)
                        Promise.resolve().then(() => {
                          if (fCalls < maxF) {
                            callF();
                            setTimeout(() => callF(), 1);
                          }
                        });
                      }
                    }
                  } catch {
                    /* ignore */
                  }
                  return r;
                };
                window.Array.prototype.push.__fpEarlyF = true;
              }
            } catch {
              /* ignore */
            }
            setTimeout(() => {
              if (!saw15 && fCalls < maxF) {
                if (delayedF) scheduleF();
                else {
                  callF();
                  setTimeout(() => callF(), 1);
                }
              }
            }, 800);
          }
        } catch {
          /* optional */
        }

        // Live chrome-devtools mint on identifier: ~2996B. Prefer longer.
        // path_c TL tokens are often ~1600–1700B compact r52; natural submit
        // is ~2600B. Prefer compact AAAA with chrome-like r52 bodyLen (~28–36).
        // layout inject alone can shrink body to 15–20 and still uicd — score
        // toward chrome_tl_body_capture bodyLen≈28–36 / next≈34–47.
        const CHROME_LEN_TARGET = Number(process.env.BOTGUARD_LEN_TARGET || 1650);
        // chrome_body_ops TL bodyLen=42; path_c often 29–36. Prefer ~36.
        const BODY_TARGET = Number(process.env.BOTGUARD_R52_BODY_TARGET || 36);
        const NEXT_TARGET = Number(process.env.BOTGUARD_R52_NEXT_TARGET || 42);
        let bestBang = null;
        // snap_host_once_perfbrand (2026-07-14): jsdom MI TL:true once with
        // bodyLen=13 prev=55 AAAA marker 004b — previous scorer hard-penalized
        // body<24 (+120) and prev>40 (+80), so early-finish never kept that
        // band and multi-snap later overwrote with other AAAA tokens.
        // Prefer AAAA+004b async bang; soft-prefer chrome body/prev without
        // discarding the proven TL compact band.
        const scoreBang = (res) => {
          const dist = Math.abs(res.len - CHROME_LEN_TARGET);
          const aaaaBonus =
            res.full && String(res.full).includes('AAAA') ? -40 : 30;
          const shortPenalty = res.len < 1200 ? 200 : 0;
          const viaBias =
            res.via === 'async' || String(res.label).includes('async') ? 0 : 30;
          let r52Score = 0;
          const r = res.r52;
          if (r) {
            if (r.marker === '6801077e004b') r52Score -= 20;
            else r52Score += 40;
            // Soft body target — allow compact 12–24 that once hit TL
            const bl = r.bodyLen ?? 0;
            if (bl >= 12 && bl <= 48) {
              r52Score += Math.abs(bl - BODY_TARGET) * 3;
            } else if (bl > 0 && bl < 12) {
              r52Score += 80;
            } else if (bl > 48 && bl <= 80) {
              r52Score += 40;
            } else if (bl > 80) {
              r52Score += 160;
            }
            r52Score += Math.abs((r.next ?? 0) - NEXT_TARGET) * 2;
            if (r.hasAAAA) r52Score -= 15;
            // Soft prev: chrome ~27–32 preferred, jsdom TL-hit ~45–60 allowed
            if (r.prev != null) {
              if (r.prev >= 24 && r.prev <= 36) r52Score -= 25;
              else if (r.prev >= 40 && r.prev <= 70) r52Score += 10;
              else r52Score += Math.abs(r.prev - 29) * 3;
            }
          } else {
            r52Score += 60;
          }
          return dist + shortPenalty + viaBias + aaaaBonus + r52Score;
        };
        const collectAll = process.env.OPENCODE_MINT_ALL_CANDIDATES === '1';
        const consider = (tok, via) => {
          const res = tokenResult(label + '/' + via, via, tok);
          if (res.bang) {
            rememberToken(res);
            if (!bestBang || scoreBang(res) < scoreBang(bestBang)) bestBang = res;
            const r = res.r52;
            // Chrome-like band (path_c TL)
            const chromeLike =
              r &&
              r.hasAAAA &&
              r.marker === '6801077e004b' &&
              r.bodyLen >= 24 &&
              r.bodyLen <= 48 &&
              r.next >= 28 &&
              r.next <= 60 &&
              r.prev != null &&
              r.prev >= 24 &&
              r.prev <= 36;
            // Proven jsdom TL band (snap_host_once_perfbrand): compact body
            // with AAAA+004b even when prev is still elevated
            const jsdomTlBand =
              r &&
              r.hasAAAA &&
              r.marker === '6801077e004b' &&
              r.bodyLen >= 12 &&
              r.bodyLen <= 28 &&
              r.next >= 16 &&
              r.next <= 36 &&
              r.prev != null &&
              r.prev >= 40 &&
              r.prev <= 70;
            if (!collectAll &&
              via === 'async' &&
              res.len >= 1500 &&
              res.len <= 2800 &&
              (chromeLike || jsdomTlBand)
            ) {
              finish(res);
            }
            // Also accept natural-band long tokens
            if (!collectAll && via === 'async' && res.len >= 2400 && res.len <= 5500) {
              finish(res);
            }
          } else {
            attempts.push(res);
          }
        };

        // Layout-on-15 disabled by default (OPENCODE_MINT_LAYOUT_EMIT=0).
        // Opt-in: OPENCODE_MINT_LAYOUT_ON_15=1 re-emits once after bsc success.
        try {
          if (process.env.OPENCODE_MINT_LAYOUT_ON_15 === '1') {
            const ap = window.Array?.prototype?.push;
            if (typeof ap === 'function' && !ap.__fpLayout15) {
              const orig = ap;
              let layout15 = false;
              window.Array.prototype.push = function (...args) {
                const r = orig.apply(this, args);
                try {
                  if (!layout15 && args[0] === 15) {
                    layout15 = true;
                    Promise.resolve().then(() => {
                      try {
                        emitChromeLayoutSurfaces(window, {
                          layoutN: 1,
                          reads: false,
                          streamz: false,
                        });
                      } catch {
                        /* ignore */
                      }
                    });
                  }
                } catch {
                  /* ignore */
                }
                return r;
              };
              window.Array.prototype.push.__fpLayout15 = true;
            }
          }
        } catch {
          /* ignore */
        }

        // chrome_snap_timeline TL:true: first asyncSnap @t≈138ms bodyLen=39
        // prev=29. Second snap @225 already bodyLen=7 (over-compact).
        // async_band_hunt jsdom: first useful snap ~240–250 bodyLen 16–21 AAAA
        // then collapses. Strategy: ONE primary snap soon after push.15
        // (+OPENCODE_MINT_SNAP_AFTER_15_MS default 20), one backup +80ms.
        // Prefer asyncSnap only (ret0 path over-compacts differently).
        const snapOnce = (via) => {
          if (settled) return;
          try {
            if (typeof asyncSnapFn === 'function') {
              asyncSnapFn((tok) => {
                consider(tok, via);
                if (!collectAll && !settled && bestBang) {
                  const r = bestBang.r52;
                  if (
                    r &&
                    r.hasAAAA &&
                    (r.marker === '6801077e004b' ||
                      r.marker === '6801077e004c') &&
                    r.bodyLen >= 26 &&
                    r.bodyLen <= 48 &&
                    r.prev != null &&
                    r.prev >= 24 &&
                    r.prev <= 36
                  ) {
                    finish(bestBang);
                  }
                }
              }, [null, null, null, null]);
              return;
            }
          } catch (e) {
            attempts.push({ label, err: e.message, via: via + '-throw' });
          }
          try {
            if (Array.isArray(ret) && typeof ret[0] === 'function') {
              const s = ret[0](() => {});
              if (typeof s === 'string') consider(s, via + '-ret0');
            }
          } catch {
            /* ignore */
          }
        };

        const after15 = Number(process.env.OPENCODE_MINT_SNAP_AFTER_15_MS || 20);
        const forceSnapMs = process.env.OPENCODE_MINT_SNAP_MS
          ? Number(process.env.OPENCODE_MINT_SNAP_MS)
          : 0;
        // If forced absolute snap ms, use it; else schedule from push.15
        if (forceSnapMs > 0) {
          setTimeout(() => snapOnce('async'), forceSnapMs);
          setTimeout(() => snapOnce('async2'), forceSnapMs + 80);
        } else {
          // Watch push.15 then snap quickly (chrome TL window)
          try {
            const ap = window.Array?.prototype?.push;
            if (typeof ap === 'function' && !ap.__fpSnap15) {
              const orig = ap;
              let scheduled = false;
              window.Array.prototype.push = function (...args) {
                const r = orig.apply(this, args);
                try {
                  if (!scheduled && args[0] === 15) {
                    scheduled = true;
                    setTimeout(() => snapOnce('async'), after15);
                    setTimeout(() => snapOnce('async2'), after15 + 80);
                  }
                } catch {
                  /* ignore */
                }
                return r;
              };
              window.Array.prototype.push.__fpSnap15 = true;
            }
          } catch {
            /* ignore */
          }
          // Fallback if push.15 never seen: snap at ~200ms (chrome first window)
          setTimeout(() => snapOnce('async-fallback'), 200);
          setTimeout(() => snapOnce('async-fallback2'), 280);
        }

        setTimeout(() => {
          if (settled) return;
          if (bestBang) finish(bestBang);
          else if (typeof asyncSnapFn !== 'function') {
            try {
              if (Array.isArray(ret) && typeof ret[0] === 'function') {
                const s = ret[0](() => {});
                if (typeof s === 'string') consider(s, 'final-ret0');
              }
            } catch {
              /* ignore */
            }
            if (bestBang) finish(bestBang);
            else finish({ label, err: 'no asyncSnap', force: true });
          } else {
            snapOnce('final');
            setTimeout(() => {
              if (settled) return;
              if (bestBang) finish(bestBang);
              else finish({ label, err: 'no bang token', force: true });
            }, 200);
          }
        }, Math.max(COLLECT_MS + 500, 1500));
      } catch (e) {
        finish({ label, err: e.message, force: true });
      }
    });
  }

  // Prefer full program as extracted from ds:4 (with uOa/EOa/pOa prefix intact).
  // Do NOT double-prefix.
  const variants = [];
  if (program) {
    variants.push(['full', program]);
  }

  for (const [label, prog] of variants) {
    const r = await attemptA(prog, label);
    attempts.push(r);
    if (r.bang && r.full) {
      rememberToken(r);
      return {
        token: r.full,
        tokenCandidates: [r.full, ...tokenCandidates.filter((t) => t !== r.full)],
        bang: true,
        attempts,
        loadVia,
      };
    }
  }

  // Fallback: uOa_ / EOa_ with stripped program + async only
  for (const name of ['uOa_', 'EOa_']) {
    if (typeof bg[name] !== 'function' || !program) continue;
    const prog = /^(uOa|EOa|pOa)/.test(program) ? program.slice(3) : program;
    const r = await new Promise((resolve) => {
      let settled = false;
      const t = setTimeout(() => {
        if (!settled) {
          settled = true;
          resolve({ label: name, err: 'timeout' });
        }
      }, 15000);
      try {
        bg[name](
          prog,
          function (asyncSnap) {
            if (typeof asyncSnap === 'function') {
              asyncSnap((tok) => {
                if (settled) return;
                const res = tokenResult(name + '/async', 'async', tok);
                if (res.bang) {
                  settled = true;
                  clearTimeout(t);
                  resolve(res);
                }
              }, [null, null, null, null]);
            }
          },
          true,
          body,
          () => {},
          [[], []]
        );
      } catch (e) {
        if (!settled) {
          settled = true;
          clearTimeout(t);
          resolve({ label: name, err: e.message });
        }
      }
    });
    attempts.push(r);
    if (r.bang && r.full) {
      rememberToken(r);
      return {
        token: r.full,
        tokenCandidates: [r.full, ...tokenCandidates.filter((t) => t !== r.full)],
        bang: true,
        attempts,
      };
    }
  }

  return {
    token: null,
    tokenCandidates,
    bang: false,
    attempts,
    diagnostic: attempts.map((a) => ({
      label: a.label,
      via: a.via,
      bang: a.bang,
      len: a.len,
      head: a.head,
      err: a.err,
      types: a.types,
    })),
  };
}

/**
 * Suppress the extra blank iframe BG creates ~40ms after first bscframe on
 * jsdom (path_c: chrome iframe×2 TL, jsdom iframe×3 uicd). Mid iframe has
 * display:none, no src, and bloats the 0x52 host digest (next≈400→≈100).
 * Detach mid iframe if appended within first 3s after mint starts.
 */
function installBlockMidIframe(win) {
  if (!win?.document || win.document.__fpBlockMidIframe) return;
  win.document.__fpBlockMidIframe = true;
  const t0 = Date.now();
  let iframeN = 0;
  let bscSeen = false;

  // Track first bscframe src so mid-block starts after bsc, not from t0.
  try {
    const proto = win.HTMLIFrameElement?.prototype;
    const desc = proto && Object.getOwnPropertyDescriptor(proto, 'src');
    if (desc?.set && !desc.set.__fpMidBsc) {
      const os = desc.set;
      const set = function (v) {
        if (/bscframe/i.test(String(v ?? ''))) bscSeen = true;
        return os.call(this, v);
      };
      set.__fpMidBsc = true;
      Object.defineProperty(proto, 'src', {
        configurable: true,
        enumerable: true,
        get: desc.get,
        set,
      });
    }
  } catch {
    /* ignore */
  }

  const killEl = (el) => {
    try {
      if (el.parentNode) el.parentNode.removeChild(el);
    } catch {
      /* ignore */
    }
  };

  const oce = win.document.createElement.bind(win.document);
  win.document.createElement = function createElement(tag, ...rest) {
    const el = oce(tag, ...rest);
    if (String(tag).toLowerCase() === 'iframe') {
      iframeN++;
      // After first bscframe, next iframe within 800ms is the blank mid probe
      // (path_c: id=1 @t~40, display:none, no src). Snap iframe is @t~3200
      // (chrome_body_ops) — must NOT be blocked. Kill mid after create; do NOT
      // suppress create (that broke bang mint — BG expects create+load path).
      const isMid =
        bscSeen &&
        iframeN >= 2 &&
        Date.now() - t0 < 800 &&
        iframeN < 3;
      if (isMid) {
        el.__fpMidBlocked = true;
        try {
          const obs = new win.MutationObserver(() => killEl(el));
          obs.observe(win.document.documentElement, {
            childList: true,
            subtree: true,
          });
          setTimeout(() => {
            try {
              obs.disconnect();
            } catch {
              /* ignore */
            }
          }, 2000);
        } catch {
          /* ignore */
        }
        try {
          queueMicrotask(() => killEl(el));
        } catch {
          setTimeout(() => killEl(el), 0);
        }
        setTimeout(() => killEl(el), 0);
        setTimeout(() => killEl(el), 5);
        setTimeout(() => killEl(el), 20);
        try {
          Object.defineProperty(el, 'src', {
            configurable: true,
            set() {},
            get() {
              return '';
            },
          });
        } catch {
          /* ignore */
        }
      }
    }
    return el;
  };
}

/**
 * Convenience: html → mint
 * @param {string} html
 * @param {string} pageUrl
 * @param {{ email?: string }} [opts]
 */
export async function mintFromIdentifierHtml(html, pageUrl, opts = {}) {
  const pack = extractBotguardPack(html);
  pack.pageUrl = pageUrl;
  if (opts.email) pack.email = opts.email;
  const wiz = extractWizContext(html, pageUrl);
  const mint = await mintBotguardToken(pack);
  return { pack, wiz, mint };
}
