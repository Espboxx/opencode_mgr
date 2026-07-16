/**
 * Profile purecalc OAuth + mint wall time (fast defaults).
 *   node scripts/_bench_fast_mint.mjs
 */
process.env.OPENCODE_LOGIN_MODE = process.env.OPENCODE_LOGIN_MODE || 'purecalc';
process.env.OPENCODE_MINT_ENGINE = process.env.OPENCODE_MINT_ENGINE || 'purecalc';
process.env.OPENCODE_MINT_TL_TRIES = process.env.OPENCODE_MINT_TL_TRIES || '1';
process.env.OPENCODE_MI_CANDIDATES = process.env.OPENCODE_MI_CANDIDATES || '1';
process.env.BOTGUARD_COLLECT_MS = process.env.BOTGUARD_COLLECT_MS || '100';
process.env.OPENCODE_MINT_MULTI = process.env.OPENCODE_MINT_MULTI || '0';
process.env.OPENCODE_MINT_ALL_CANDIDATES =
  process.env.OPENCODE_MINT_ALL_CANDIDATES || '0';
process.env.OPENCODE_MINT_SNAP_AFTER_15_MS =
  process.env.OPENCODE_MINT_SNAP_AFTER_15_MS || '40';
process.env.OPENCODE_MINT_TIMER_PAD = process.env.OPENCODE_MINT_TIMER_PAD || '0';
process.env.OPENCODE_PURECALC_INVM = process.env.OPENCODE_PURECALC_INVM || '0';
process.env.OPENCODE_MINT_HARD_MS = process.env.OPENCODE_MINT_HARD_MS || '350';
process.env.OPENCODE_MINT_HOST_PAD = process.env.OPENCODE_MINT_HOST_PAD || '0';
process.env.OPENCODE_MINT_SURFACE_PRIME =
  process.env.OPENCODE_MINT_SURFACE_PRIME || '0';
process.env.OPENCODE_MINT_EARLY_F = process.env.OPENCODE_MINT_EARLY_F || '0';
process.env.OPENCODE_MINT_F_COUNT = process.env.OPENCODE_MINT_F_COUNT || '0';
process.env.OPENCODE_MINT_TYPE_EMAIL = process.env.OPENCODE_MINT_TYPE_EMAIL || '0';
process.env.OPENCODE_MINT_FULL_HTML = process.env.OPENCODE_MINT_FULL_HTML || '0';
process.env.OPENCODE_BSC_LOAD_MS = process.env.OPENCODE_BSC_LOAD_MS || '20';

import { readFileSync } from 'node:fs';
import { parseAccounts } from '../src/accountParser.js';
import {
  CookieJar,
  jarFetch,
  installProxy,
  ensureNetworkDispatcher,
  absUrl,
  resolveProxy,
} from '../src/httpJar.js';
import { OPENAUTH, createFingerprintEnv } from '../src/env.js';
import {
  extractBotguardPack,
  mintBotguardToken,
} from '../src/botguardMint.js';
import { mintAcceptedBgToken } from '../src/protocolLoginZero.js';

function newState() {
  const alphabet =
    'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  let s = '';
  for (let i = 0; i < 32; i++) {
    s += alphabet[(Math.random() * alphabet.length) | 0];
  }
  return s;
}

const list = parseAccounts(readFileSync('测试账号.txt', 'utf8'));
const acc = list[0];
if (!acc) {
  console.error('no account');
  process.exit(1);
}

const net = await ensureNetworkDispatcher({ proxy: resolveProxy() });
installProxy(net.proxy);
const jar = new CookieJar();
const t0 = Date.now();
const mark = (s) => console.log(String(Date.now() - t0).padStart(5), s);

const appState = newState();
const authUrl = OPENAUTH.authorizeBase + appState;
let r = await jarFetch(jar, authUrl);
mark('authorize ' + r.status);
r = await jarFetch(jar, OPENAUTH.googleAuthorize, { referer: authUrl });
let loc = absUrl(OPENAUTH.googleAuthorize, r.headers.get('location'));
mark('google/auth ' + r.status);
r = await jarFetch(jar, loc);
let pageUrl = loc;
loc = absUrl(pageUrl, r.headers.get('location'));
let hops = 0;
while (loc && r.status >= 300 && r.status < 400 && hops < 8) {
  pageUrl = loc;
  r = await jarFetch(jar, loc);
  const next = absUrl(loc, r.headers.get('location'));
  if (!next) break;
  loc = next;
  hops++;
}
const html = await r.text();
pageUrl = loc || pageUrl;
mark('identifier html=' + html.length);

const pack = extractBotguardPack(html);
mark(
  'pack prog=' + pack.program.length + ' interp=' + pack.interpreter.length
);

// Strip external scripts (same as mintBotguardToken)
let htmlOpt = html.replace(
  /<script\b([^>]*)\bsrc\s*=\s*(["'])([^"']*)\2([^>]*)>\s*<\/script>/gi,
  (full, pre, q, src, post) => {
    const attrs = String(pre) + String(post);
    if (
      /\bid\s*=\s*["']base-js["']/i.test(attrs) ||
      /\bid\s*=\s*["']base-js["']/i.test(full)
    ) {
      return (
        '<script' +
        pre +
        ' id="base-js" data-src=' +
        q +
        src +
        q +
        post +
        '></script>'
      );
    }
    return '';
  }
);

const e0 = Date.now();
await createFingerprintEnv({ url: pageUrl, html: htmlOpt });
console.log('env_ms', Date.now() - e0);
mark('env ready');

const i0 = Date.now();
// second env for eval timing only
const { window } = await createFingerprintEnv({ url: pageUrl, html: htmlOpt });
window.eval(pack.interpreter);
console.log('eval_ms', Date.now() - i0, 'bg.a', typeof window.botguard?.a);
mark('eval done');

const m0 = Date.now();
const mint = await mintBotguardToken({
  ...pack,
  pageUrl,
  email: acc.email,
  html,
  cookie: jar.header(pageUrl) || '',
});
console.log(
  'full_mint_ms',
  Date.now() - m0,
  'len',
  mint.token?.length,
  'bang',
  mint.bang
);
mark('after full mint');

const a0 = Date.now();
const accepted = await mintAcceptedBgToken({
  email: acc.email,
  html,
  pageUrl,
  jar,
  cookie: jar.header(pageUrl) || jar.header('https://accounts.google.com/'),
  program: pack.program,
  interpreter: pack.interpreter,
  engine: 'purecalc',
  expand: false,
});
console.log(
  'accepted_ms',
  Date.now() - a0,
  'len',
  accepted.token?.length,
  'bang',
  accepted.bang
);
mark('total');
