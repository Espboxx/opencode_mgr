/**
 * CLI login:
 *   node scripts/login-protocol.mjs [email] [purecalc|zero]
 * default mode: purecalc (no Chromium)
 */
import { readFileSync } from 'node:fs';
import { parseAccounts } from '../src/accountParser.js';
import { loginAccountProtocol } from '../src/protocolLogin.js';
import { loginAccountZeroBrowser } from '../src/protocolLoginZero.js';
import { fetchDashboardHttp, getWorkspaceIdHttp } from '../src/opencodeClient.js';

const list = parseAccounts(readFileSync('测试账号.txt', 'utf8'));
const emailArg = process.argv[2];
const modeArg = process.argv[3] || process.env.OPENCODE_LOGIN_MODE || 'purecalc';
const modes = ['zero', 'zero-browser', 'purecalc', 'pure-calc', 'calc'];
const acc =
  emailArg && !modes.includes(emailArg)
    ? list.find((a) => a.email === emailArg)
    : list[0];
if (!acc) {
  console.error('无账号');
  process.exit(1);
}
const mode = modes.includes(emailArg) ? emailArg : modeArg;
if (mode === 'pure' || mode === 'browser' || mode === 'chrome' || mode === 'manual') {
  console.error(
    `模式 "${mode}" 已移除（Chromium mint 下线）。请用 purecalc 或 zero。`
  );
  process.exit(1);
}
console.log('login', acc.email, 'mode', mode);
const t0 = Date.now();
let result;
if (mode === 'zero' || mode === 'zero-browser') {
  result = await loginAccountZeroBrowser(acc, {
    onManualChallenge: (url) => console.warn('challenge', url),
  });
} else {
  result = await loginAccountProtocol(acc, {
    mode: mode === 'pure-calc' || mode === 'calc' ? 'purecalc' : mode,
    onManualChallenge: (url) => console.warn('challenge', url),
  });
}
const { authCookie, expiresAt, meta } = result;
console.log(
  'auth',
  authCookie.slice(0, 48) + '…',
  'expires',
  new Date(expiresAt).toISOString(),
  'ms',
  Date.now() - t0,
  'meta',
  meta?.mode || meta?.mintEngine || ''
);
try {
  const dash = await fetchDashboardHttp(authCookie);
  const wid = await getWorkspaceIdHttp(authCookie);
  console.log('dashboard ok', !!dash, 'workspace', wid);
} catch (e) {
  console.warn('post-login check', e.message);
}
