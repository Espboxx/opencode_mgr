import puppeteer from 'puppeteer';
import { execSync } from 'node:child_process';

const AUTHORIZE_BASE =
  'https://auth.opencode.ai/authorize?client_id=app&redirect_uri=https%3A%2F%2Fopencode.ai%2Fauth%2Fcallback&response_type=code&state=';
const DEFAULT_TIMEOUT_MS = 5 * 60 * 1000;

export class LoginError extends Error {
  constructor(message) {
    super(message);
    this.name = 'LoginError';
  }
}

function newState() {
  return (
    'mgr-' +
    Math.random().toString(36).slice(2) +
    Math.random().toString(36).slice(2)
  );
}

/**
 * 登录单账号，返回 opencode auth cookie。
 *
 * 实测流程：authorize URL → OpenAuth 自动重定向 Google 登录页 →
 * 自动填 email/密码（若已登录则跳过）→ 触发 captcha 时调
 * onManualChallenge 让调用方弹窗，用户在浏览器窗口手动过 →
 * 轮询 page.cookies() 直到出现 opencode.ai 域的 auth cookie。
 *
 * @param {{email:string,password:string}} account
 * @param {{onManualChallenge?: (a:object, url:string)=>void, timeoutMs?: number}} [opts]
 * @returns {Promise<{authCookie:string, expiresAt:number}>}
 */
export async function loginAccount(account, opts = {}) {
  const timeoutMs = opts.timeoutMs || DEFAULT_TIMEOUT_MS;
  const url = AUTHORIZE_BASE + newState();
  const browser = await puppeteer.launch({
    headless: false,
    defaultViewport: null,
    args: ['--disable-blink-features=AutomationControlled'],
  });
  const chromePid = browser.process()?.pid;
  const page = await browser.newPage();
  try {
    await page.goto(url, { waitUntil: 'networkidle2', timeout: 60000 });

    // 若停在 OpenAuth 选择页（未自动跳 Google），点 "Continue with Google"
    const googleLink = await page
      .waitForSelector('a[href*="/google/authorize"]', { timeout: 5000 })
      .catch(() => null);
    if (googleLink) await googleLink.click().catch(() => {});

    // 填 email（已登录场景下无此 input，跳过）
    const emailInput = await page
      .waitForSelector('input[type="email"]', { timeout: 20000 })
      .catch(() => null);
    if (emailInput) {
      await emailInput.type(account.email, { delay: 80 });
      await page
        .click('#identifierNext, [role=button], button[type=submit]')
        .catch(() => {});
    }

    // 填 password（已登录 / 仍停在 email 步骤时无此 input，跳过）
    const pwInput = await page
      .waitForSelector('input[type="password"]', {
        visible: true,
        timeout: 25000,
      })
      .catch(() => null);
    if (pwInput) {
      await pwInput.type(account.password, { delay: 80 });
      await page
        .click('#passwordNext, [role=button], button[type=submit]')
        .catch(() => {});
    }

    // 等 opencode auth cookie 出现（期间检测 captcha 页并通知一次）
    const result = await waitForAuthCookie(
      page,
      account,
      opts.onManualChallenge,
      timeoutMs
    );
    if (!result) {
      throw new LoginError(
        '登录超时：未在限定时间内拿到 opencode auth cookie（可能需人工验证未完成）'
      );
    }
    return result;
  } finally {
    await browser.close().catch(() => {});
    // Windows 下 puppeteer browser.close 常留 zombie chrome，强杀进程树避免锁下次 launch
    if (chromePid) {
      try { execSync(`taskkill /PID ${chromePid} /T /F`, { stdio: 'ignore' }); } catch {}
    }
  }
}

/**
 * 轮询 page.cookies() 直到出现 opencode.ai 域的 auth cookie。
 * 期间检测 captcha/挑战页（只回调一次 onManualChallenge）。
 * @returns {Promise<{authCookie:string, expiresAt:number}|null>}
 */
async function waitForAuthCookie(page, account, onManualChallenge, timeoutMs) {
  const start = Date.now();
  let manualNotified = false;
  while (Date.now() - start < timeoutMs) {
    const cookies = await page.cookies().catch(() => []);
    const auth = cookies.find(
      (c) => c.name === 'auth' && /opencode\.ai/i.test(c.domain) && c.value
    );
    if (auth) {
      return {
        authCookie: auth.value,
        expiresAt: Math.round((auth.expires || 0) * 1000),
      };
    }

    // 检测 captcha/人机验证页（只在首次出现时通知）
    if (!manualNotified) {
      const isChallenge = await page
        .evaluate(() => {
          const t = (document.body && document.body.innerText) || '';
          return /captcha|人机识别|verify it|verify your|验证您|challenge|输入您听到|输入您看到/i.test(
            t
          );
        })
        .catch(() => false);
      if (isChallenge && onManualChallenge) {
        manualNotified = true;
        try {
          onManualChallenge(account, page.url());
        } catch {
          /* 调用方回调出错不影响主流程 */
        }
      }
    }

    await new Promise((r) => setTimeout(r, 1500));
  }
  return null;
}
