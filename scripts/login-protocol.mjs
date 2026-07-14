/**
 * CLI login:
 *   node scripts/login-protocol.mjs [email] [zero|pure|browser]
 * default mode: zero (absolute no Chromium)
 */
import { readFileSync } from 'node:fs';
import { parseAccounts } from '../src/accountParser.js';
import { loginAccountProtocol } from '../src/protocolLogin.js';
import { loginAccountPure } from '../src/protocolLoginPure.js';
import { loginAccountZeroBrowser } from '../src/protocolLoginZero.js';
import { fetchDashboardHttp, getWorkspaceIdHttp } from '../src/opencodeClient.js';

const list = parseAccounts(readFileSync('测试账号.txt', 'utf8'));
const emailArg = process.argv[2];
const modeArg = process.argv[3] || process.env.OPENCODE_LOGIN_MODE || 'zero';
const modes = ['zero', 'zero-browser', 'pure', 'browser'];
const acc =
  emailArg && !modes.includes(emailArg)
    ? list.find((a) => a.email === emailArg)
    : list[0];
if (!acc) {
  console.error('无账号');
  process.exit(1);
}
const mode = modes.includes(emailArg) ? emailArg : modeArg;
console.log('login', acc.email, 'mode', mode);
const t0 = Date.now();
let result;
if (mode === 'zero' || mode === 'zero-browser') {
  result = await loginAccountZeroBrowser(acc, {
    onManualChallenge: (url) => console.warn('challenge', url),
  });
} else if (mode === 'pure') {
  result = await loginAccountPure(acc, {
    onManualChallenge: (url) => console.warn('challenge', url),
  });
} else {
  result = await loginAccountProtocol(acc, {
    mode: 'browser',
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
  meta || ''
);
const wid = await getWorkspaceIdHttp(authCookie);
const dash = await fetchDashboardHttp(authCookie, wid);
console.log('dashboard', {
  email: dash.email,
  balance: dash.balance,
  subscribed: dash.subscribed,
  fiveHour: dash.limits?.fiveHour,
  keys: dash.keys?.length,
});
