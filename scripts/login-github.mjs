/**
 * Pure HTTP OpenCode login through GitHub.
 *
 * Probe only:
 *   node scripts/login-github.mjs --probe
 *
 * Login sources (password is never accepted as a command-line argument):
 *   GITHUB_LOGIN=octocat GITHUB_PASSWORD=... node scripts/login-github.mjs
 *   node scripts/login-github.mjs user@example.com
 *     -> reads the matching entry from 测试账号.txt
 *
 * Optional 2FA:
 *   GITHUB_OTP=123456
 *   GITHUB_TOTP_SECRET=BASE32SECRET
 */
import { existsSync, readFileSync } from 'node:fs';
import { createInterface } from 'node:readline/promises';
import { stdin, stdout } from 'node:process';
import { parseAccounts } from '../src/accountParser.js';
import {
  loginAccountGithub,
  probeGithubProvider,
} from '../src/protocolLoginGithub.js';
import {
  fetchDashboardHttp,
  getWorkspaceIdHttp,
} from '../src/opencodeClient.js';

const args = process.argv.slice(2);

if (args.includes('--probe')) {
  const snapshot = await probeGithubProvider();
  console.log(JSON.stringify(snapshot, null, 2));
  process.exit(0);
}

const loginArg = args.find((value) => !value.startsWith('--'));
let account = null;
if (process.env.GITHUB_LOGIN && process.env.GITHUB_PASSWORD) {
  account = {
    login: process.env.GITHUB_LOGIN,
    password: process.env.GITHUB_PASSWORD,
  };
} else if (existsSync('测试账号.txt')) {
  const accounts = parseAccounts(readFileSync('测试账号.txt', 'utf8'));
  const selected = loginArg
    ? accounts.find((item) => item.email === loginArg)
    : null;
  if (selected) account = { login: selected.email, password: selected.password };
}

if (!account) {
  console.error(
    '缺少 GitHub 凭据。设置 GITHUB_LOGIN/GITHUB_PASSWORD，或传入 测试账号.txt 中的账号。'
  );
  process.exit(1);
}

async function promptOtp() {
  if (!stdin.isTTY || !stdout.isTTY) return '';
  const rl = createInterface({ input: stdin, output: stdout });
  try {
    return await rl.question('GitHub 2FA code: ');
  } finally {
    rl.close();
  }
}

console.log('login', account.login, 'provider github', 'mode pure-http');
const startedAt = Date.now();
try {
  const result = await loginAccountGithub(account, {
    otp: process.env.GITHUB_OTP,
    totpSecret: process.env.GITHUB_TOTP_SECRET,
    onTwoFactor: promptOtp,
    onProgress: ({ phase }) => console.log('phase', phase),
  });
  const { authCookie, expiresAt, meta } = result;
  console.log(
    'auth',
    authCookie.slice(0, 48) + '...',
    'expires',
    new Date(expiresAt).toISOString(),
    'ms',
    Date.now() - startedAt,
    '2fa',
    Boolean(meta?.twoFactor),
    'consent',
    Boolean(meta?.consent)
  );

  try {
    const [dashboard, workspaceId] = await Promise.all([
      fetchDashboardHttp(authCookie),
      getWorkspaceIdHttp(authCookie),
    ]);
    console.log('dashboard ok', Boolean(dashboard), 'workspace', workspaceId);
  } catch (error) {
    console.warn('post-login check', error.message || String(error));
  }
} catch (error) {
  console.error(
    'login failed',
    error.kind || error.name || 'error',
    error.message || String(error)
  );
  process.exitCode = 1;
}
