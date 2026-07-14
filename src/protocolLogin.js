/**
 * 协议化 Google → OpenAuth → opencode auth cookie 登录。
 *
 * 实测链路：
 *   auth.opencode.ai/authorize
 *   → /google/authorize → accounts.google.com OAuth (id_token form_post)
 *   → batchexecute MI613e (email) + B4hajb (password)  // 需 默认 zero-browser：jsdom+env.js 铸 BotGuard + undici 全链路，不 launch Chromium。
 * fallback：pure(CDP-undici) / browser 整页。
 *
 * 代理：读 HTTPS_PROXY / HTTP_PROXY / OPENCODE_PROXY，默认 127.0.0.1:7897（可关）。
 */

import puppeteer from 'puppeteer';
import { killProcessTree } from './processUtil.js';
import { loginAccountPure } from './protocolLoginPure.js';
import { loginAccountZeroBrowser } from './protocolLoginZero.js';

const AUTHORIZE_BASE =
  'https://auth.opencode.ai/authorize?client_id=app&redirect_uri=https%3A%2F%2Fopencode.ai%2Fauth%2Fcallback&response_type=code&state=';
const DEFAULT_TIMEOUT_MS = 3 * 60 * 1000;
const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

export class LoginError extends Error {
  constructor(message) {
    super(message);
    this.name = 'LoginError';
  }
}

function newState() {
  return 'mgr-' + Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2);
}

function resolveProxy() {
  if (process.env.OPENCODE_NO_PROXY === '1' || process.env.OPENCODE_NO_PROXY === 'true') {
    return null;
  }
  const raw =
    process.env.OPENCODE_PROXY ||
    process.env.HTTPS_PROXY ||
    process.env.HTTP_PROXY ||
    process.env.https_proxy ||
    process.env.http_proxy ||
    'http://127.0.0.1:7897';
  if (!raw || raw === '0' || raw === 'off') return null;
  return raw;
}

/**
 * 协议登录：email + password → { authCookie, expiresAt }
 * @param {{ email: string, password: string }} account
 * @param {{
 *   onManualChallenge?: (url: string) => void,
 *   timeoutMs?: number,
 *   headless?: boolean | 'new',
 *   proxy?: string | null,
 * }} [opts]
 */
export async function loginAccountProtocol(account, opts = {}) {
  if (!account?.email || !account?.password) {
    throw new LoginError('协议登录需要 email 与 password');
  }
  // zero = absolute no Chromium (criterion 1); pure/browser = explicit fallback only (criterion 4).
  // Zero mode NEVER auto-spawns Chromium. Opt-in fallback:
  //   OPENCODE_LOGIN_FALLBACK=1  → on zero failure try pure then browser
  //   OPENCODE_LOGIN_NO_FALLBACK=1 → always throw (legacy alias)
  const mode = opts.mode || process.env.OPENCODE_LOGIN_MODE || 'zero';
  if (mode === 'zero' || mode === 'zero-browser') {
    try {
      return await loginAccountZeroBrowser(account, opts);
    } catch (e) {
      const allowFallback =
        process.env.OPENCODE_LOGIN_FALLBACK === '1' ||
        process.env.OPENCODE_LOGIN_FALLBACK === 'true';
      if (!allowFallback || process.env.OPENCODE_LOGIN_NO_FALLBACK === '1') throw e;
      console.warn('[login] zero-browser 失败，OPENCODE_LOGIN_FALLBACK=1 → pure(CDP):', e.message);
      try {
        return await loginAccountPure(account, opts);
      } catch (e2) {
        if (process.env.OPENCODE_LOGIN_NO_FALLBACK === '1') throw e2;
        console.warn('[login] pure 失败，降级 browser:', e2.message);
      }
    }
  } else if (mode === 'pure') {
    try {
      return await loginAccountPure(account, opts);
    } catch (e) {
      if (process.env.OPENCODE_LOGIN_NO_FALLBACK === '1') throw e;
      console.warn('[login] pure 失败，降级 browser:', e.message);
    }
  }
  return loginAccountBrowser(account, opts);
}

/** 整页浏览器自动填账密（降级路径） */
export async function loginAccountBrowser(account, opts = {}) {
  if (!account?.email || !account?.password) {
    throw new LoginError('协议登录需要 email 与 password');
  }
  const timeoutMs = opts.timeoutMs || DEFAULT_TIMEOUT_MS;
  const proxy = opts.proxy !== undefined ? opts.proxy : resolveProxy();
  const headless = opts.headless !== undefined ? opts.headless : 'new';
  const args = ['--disable-blink-features=AutomationControlled'];
  if (proxy) args.push(`--proxy-server=${proxy}`);

  const browser = await puppeteer.launch({
    headless,
    defaultViewport: { width: 1280, height: 900 },
    args,
  });
  const chromePid = browser.process()?.pid;
  const page = await browser.newPage();
  try {
    await page.setUserAgent(UA);
    await page.evaluateOnNewDocument(() => {
      Object.defineProperty(navigator, 'webdriver', { get: () => undefined });
    });

    const url = AUTHORIZE_BASE + newState();
    await page.goto(url, { waitUntil: 'networkidle2', timeout: 60000 });

    // OpenAuth 选择页 → Google
    const googleLink = await page
      .waitForSelector('a[href*="/google/authorize"]', { timeout: 8000 })
      .catch(() => null);
    if (googleLink) {
      await Promise.all([
        page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 60000 }).catch(() => {}),
        googleLink.click(),
      ]);
    }

    // Email
    await page.waitForSelector('#identifierId, input[type="email"]', {
      visible: true,
      timeout: 30000,
    });
    await page.click('#identifierId, input[type="email"]', { clickCount: 3 }).catch(() => {});
    await page.type('#identifierId, input[type="email"]', account.email, { delay: 20 });
    const idNext = await page.$('#identifierNext');
    if (idNext) await idNext.click();
    else await page.keyboard.press('Enter');

    // Password 或挑战
    const pwdOrChallenge = await Promise.race([
      page
        .waitForSelector('input[type="password"]', { visible: true, timeout: 45000 })
        .then(() => 'password'),
      page
        .waitForFunction(
          () => {
            const t = (document.body && document.body.innerText) || '';
            return /captcha|人机识别|verify it|verify your|验证您|challenge|输入您听到|输入您看到|unusual activity|confirm it.?s you/i.test(
              t
            );
          },
          { timeout: 45000 }
        )
        .then(() => 'challenge'),
    ]).catch(() => null);

    if (pwdOrChallenge === 'challenge') {
      if (opts.onManualChallenge) {
        try {
          opts.onManualChallenge(page.url());
        } catch {
          /* ignore */
        }
      }
      // 挑战出现时降级为有头等待用户（若当前 headless 则提示失败）
      if (headless === true || headless === 'new') {
        throw new LoginError(
          'Google 要求人机验证，headless 无法完成。请设 headless:false 或手动过验证后重试'
        );
      }
    } else if (pwdOrChallenge === 'password') {
      await page.type('input[type="password"]', account.password, { delay: 20 });
      const pwNext = await page.$('#passwordNext');
      if (pwNext) await pwNext.click();
      else await page.keyboard.press('Enter');
    } else {
      throw new LoginError('登录页未出现密码框（可能被拦截或账号状态异常）');
    }

    const result = await waitForAuthCookie(page, opts.onManualChallenge, timeoutMs);
    if (!result) {
      throw new LoginError('登录超时：未在限定时间内拿到 opencode auth cookie');
    }
    return result;
  } finally {
    await browser.close().catch(() => {});
    killProcessTree(chromePid);
  }
}

/**
 * 兼容旧手动模式：不传账密，开有头浏览器由用户自己登。
 * @param {{ onManualChallenge?: (url:string)=>void, timeoutMs?: number }} [opts]
 */
export async function loginAccountManual(opts = {}) {
  const timeoutMs = opts.timeoutMs || DEFAULT_TIMEOUT_MS;
  const proxy = resolveProxy();
  const args = ['--disable-blink-features=AutomationControlled'];
  if (proxy) args.push(`--proxy-server=${proxy}`);

  const browser = await puppeteer.launch({
    headless: false,
    defaultViewport: null,
    args,
  });
  const chromePid = browser.process()?.pid;
  const page = await browser.newPage();
  try {
    await page.setUserAgent(UA);
    await page.goto(AUTHORIZE_BASE + newState(), {
      waitUntil: 'networkidle2',
      timeout: 60000,
    });
    const googleLink = await page
      .waitForSelector('a[href*="/google/authorize"]', { timeout: 5000 })
      .catch(() => null);
    if (googleLink) await googleLink.click().catch(() => {});

    const result = await waitForAuthCookie(page, opts.onManualChallenge, timeoutMs);
    if (!result) {
      throw new LoginError('登录超时：未在限定时间内拿到 opencode auth cookie');
    }
    return result;
  } finally {
    await browser.close().catch(() => {});
    killProcessTree(chromePid);
  }
}

/**
 * 统一入口：有 password 走协议自动登，否则手动。
 * 签名兼容旧 `loginAccount(opts)` 与新 `loginAccount(account, opts)`。
 */
export async function loginAccount(accountOrOpts, maybeOpts) {
  // loginAccount(opts) 旧手动
  if (
    accountOrOpts &&
    !accountOrOpts.email &&
    (accountOrOpts.onManualChallenge !== undefined ||
      accountOrOpts.timeoutMs !== undefined ||
      accountOrOpts.headless !== undefined ||
      Object.keys(accountOrOpts).every((k) =>
        ['onManualChallenge', 'timeoutMs', 'headless', 'proxy'].includes(k)
      ))
  ) {
    return loginAccountManual(accountOrOpts);
  }
  // loginAccount(account, opts)
  if (accountOrOpts?.email && accountOrOpts?.password) {
    return loginAccountProtocol(accountOrOpts, maybeOpts || {});
  }
  // loginAccount() / loginAccount({}) → 手动
  return loginAccountManual(accountOrOpts || maybeOpts || {});
}

async function waitForAuthCookie(page, onManualChallenge, timeoutMs) {
  const start = Date.now();
  let manualNotified = false;
  while (Date.now() - start < timeoutMs) {
    const browser = page.browser();
    if (page.isClosed() || !browser || !browser.isConnected()) {
      throw new LoginError('用户取消登录（浏览器已关闭）');
    }
    const cookies = await page.cookies('https://opencode.ai').catch(() => []);
    const auth = cookies.find((c) => c.name === 'auth' && c.value);
    if (auth) {
      return {
        authCookie: auth.value,
        expiresAt: Math.round((auth.expires || 0) * 1000) || Date.now() + 365 * 86400 * 1000,
      };
    }

    if (!manualNotified) {
      const isChallenge = await page
        .evaluate(() => {
          const t = (document.body && document.body.innerText) || '';
          return /captcha|人机识别|verify it|verify your|验证您|challenge|输入您听到|输入您看到|unusual activity|confirm it.?s you/i.test(
            t
          );
        })
        .catch(() => false);
      if (isChallenge && onManualChallenge) {
        manualNotified = true;
        try {
          onManualChallenge(page.url());
        } catch {
          /* ignore */
        }
      }
    }
    await new Promise((r) => setTimeout(r, 1200));
  }
  return null;
}

export { loginAccountZeroBrowser };
