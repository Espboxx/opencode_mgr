/**
 * 协议化 provider → OpenAuth → opencode auth cookie 登录。
 *
 * 链路：
 *   auth.opencode.ai/authorize
 *   → /google/authorize → accounts.google.com OAuth (id_token form_post)
 *   → batchexecute MI613e (email) + B4hajb (password)
 *
 * Google 模式（OPENCODE_LOGIN_MODE）：
 *   purecalc — jsdom + in-VM chrome-band afterR52 + undici（默认；无 Chromium）
 *   zero     — jsdom+env.js 铸 token，compact residual（无 Chromium）
 *
 * Chromium mint / pure 模式 / 整页浏览器登录已移除。
 * GitHub provider 使用动态 HTML 表单 + OAuth Web Flow，全程纯 HTTP。
 *
 * 代理：HTTPS_PROXY / HTTP_PROXY / OPENCODE_PROXY，默认 127.0.0.1:7897。
 */

import { loginAccountZeroBrowser } from './protocolLoginZero.js';
import { loginAccountGithub } from './protocolLoginGithub.js';

export class LoginError extends Error {
  constructor(message) {
    super(message);
    this.name = 'LoginError';
  }
}

/**
 * 协议登录：email + password → { authCookie, expiresAt, meta? }
 * @param {{ email: string, password: string }} account
 * @param {{
 *   onManualChallenge?: (url: string) => void,
 *   timeoutMs?: number,
 *   proxy?: string | null,
 *   mode?: 'purecalc' | 'zero' | 'zero-browser',
 *   provider?: 'google' | 'github',
 *   onProgress?: (p: object) => void,
 * }} [opts]
 */
export async function loginAccountProtocol(account, opts = {}) {
  const requestedProvider = String(
    opts.provider ||
      account?.provider ||
      (String(opts.mode || '').toLowerCase() === 'github' ? 'github' : '') ||
      process.env.OPENCODE_LOGIN_PROVIDER ||
      'google'
  ).toLowerCase();

  if (requestedProvider === 'github' || requestedProvider === 'gh') {
    const githubLogin = account?.login || account?.username || account?.email;
    if (!githubLogin || !account?.password) {
      throw new LoginError('GitHub 纯协议登录需要 login/email 与 password');
    }
    return loginAccountGithub(account, opts);
  }
  if (requestedProvider !== 'google') {
    throw new LoginError(`不支持的登录 provider "${requestedProvider}"`);
  }

  if (!account?.email || !account?.password) {
    throw new LoginError('协议登录需要 email 与 password');
  }

  const mode = opts.mode || process.env.OPENCODE_LOGIN_MODE || 'purecalc';

  // Removed modes
  if (
    mode === 'pure' ||
    mode === 'browser' ||
    mode === 'manual' ||
    mode === 'chrome'
  ) {
    throw new LoginError(
      `登录模式 "${mode}" 已移除（Chromium mint 已下线）。请使用 purecalc 或 zero（OPENCODE_LOGIN_MODE）`
    );
  }

  // purecalc / zero / zero-browser → undici + jsdom mint (no Chromium)
  const prevMintEngine = process.env.OPENCODE_MINT_ENGINE;
  if (mode === 'purecalc' || mode === 'pure-calc' || mode === 'calc') {
    process.env.OPENCODE_MINT_ENGINE = 'purecalc';
  }

  try {
    return await loginAccountZeroBrowser(account, {
      ...opts,
      mode:
        mode === 'purecalc' || mode === 'pure-calc' || mode === 'calc'
          ? 'purecalc'
          : opts.mode,
    });
  } finally {
    if (prevMintEngine === undefined) delete process.env.OPENCODE_MINT_ENGINE;
    else process.env.OPENCODE_MINT_ENGINE = prevMintEngine;
  }
}

/**
 * 统一入口：必须提供 email + password，走协议登录（purecalc/zero）。
 * @param {{ email: string, password: string }} account
 * @param {object} [opts]
 */
export async function loginAccount(account, opts = {}) {
  return loginAccountProtocol(account, opts);
}

export { loginAccountZeroBrowser };
export {
  GithubLoginError,
  generateTotp,
  loginAccountGithub,
  probeGithubProvider,
} from './protocolLoginGithub.js';
