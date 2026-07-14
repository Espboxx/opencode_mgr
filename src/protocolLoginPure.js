/**
 * 纯协议登录（BotGuard 由 Chromium 出 token，HTTP 全走 undici）。
 *
 * 链路：
 *   OpenAuth authorize → Google OAuth → batchexecute MI613e / B4hajb →
 *   google/callback(id_token) → opencode auth cookie
 *
 * 关键：Google batchexecute 需要：
 *   1. 页面原生 BotGuard 组出的 `!…` attestation（jsdom 无法出）
 *   2. 请求头里的 Cookie（__Host-GAPS 等）+ x-goog-ext-* / X-Chrome-ID-Consistency-Request
 *
 * 做法：CDP Fetch 拦截 batchexecute / google/callback，
 * 用浏览器组好的 body + 原样 headers，经 undici 发出；响应 fulfill 回页面。
 * 对调用方仍是 email+password → {authCookie, expiresAt}。
 */

import puppeteer from 'puppeteer';
import { ProxyAgent, fetch as ufetch, setGlobalDispatcher, getGlobalDispatcher } from 'undici';
import { killProcessTree } from './processUtil.js';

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

function installProxyDispatcher(proxy) {
  if (!proxy) return null;
  const prev = getGlobalDispatcher();
  setGlobalDispatcher(new ProxyAgent(proxy));
  return prev;
}

/**
 * undici 发送：复用浏览器拦截到的 headers/body（含 Cookie 与 x-goog-ext）。
 * @returns {Promise<{status:number, headers:Headers, body:Buffer}>}
 */
async function pureSend(url, method, browserHeaders, body) {
  const headers = {};
  for (const [k, v] of Object.entries(browserHeaders || {})) {
    const low = k.toLowerCase();
    if (low === 'host' || low === 'content-length' || low === 'connection') continue;
    headers[k] = v;
  }
  if (!headers['User-Agent'] && !headers['user-agent']) headers['User-Agent'] = UA;

  const res = await ufetch(url, {
    method: method || 'POST',
    headers,
    body: body || undefined,
    redirect: 'manual',
  });
  const buf = Buffer.from(await res.arrayBuffer());
  return { status: res.status, headers: res.headers, body: buf };
}

function headersToCdp(resHeaders) {
  const out = [];
  // undici Headers is iterable; set-cookie may appear multiple times via getSetCookie
  const seen = new Set();
  for (const [k, v] of resHeaders) {
    const low = k.toLowerCase();
    if (low === 'set-cookie') continue; // handle separately
    if (seen.has(low)) continue;
    seen.add(low);
    out.push({ name: k, value: v });
  }
  return out;
}

async function applySetCookies(page, resHeaders, fallbackUrl) {
  const list = resHeaders.getSetCookie?.() || [];
  for (const sc of list) {
    try {
      const parts = sc.split(';').map((s) => s.trim());
      const eq = parts[0].indexOf('=');
      if (eq < 0) continue;
      const name = parts[0].slice(0, eq);
      const value = parts[0].slice(eq + 1);
      let domain;
      let path = '/';
      let secure = false;
      let httpOnly = false;
      for (const a of parts.slice(1)) {
        const low = a.toLowerCase();
        if (low.startsWith('domain=')) domain = a.slice(7);
        else if (low.startsWith('path=')) path = a.slice(5);
        else if (low === 'secure') secure = true;
        else if (low === 'httponly') httpOnly = true;
      }
      const url = fallbackUrl.startsWith('http')
        ? new URL(fallbackUrl).origin + '/'
        : 'https://accounts.google.com/';
      const cookie = { name, value, path, url };
      if (domain) cookie.domain = domain;
      if (secure) cookie.secure = true;
      if (httpOnly) cookie.httpOnly = true;
      await page.setCookie(cookie);
    } catch {
      /* best-effort */
    }
  }
}

/**
 * 纯协议登录。
 * @param {{email:string, password:string}} account
 * @param {{
 *   onManualChallenge?: (url:string)=>void,
 *   timeoutMs?: number,
 *   headless?: boolean|'new',
 *   proxy?: string|null,
 * }} [opts]
 * @returns {Promise<{authCookie:string, expiresAt:number, meta?: object}>}
 */
export async function loginAccountPure(account, opts = {}) {
  if (!account?.email || !account?.password) {
    throw new LoginError('纯协议登录需要 email 与 password');
  }
  const timeoutMs = opts.timeoutMs || DEFAULT_TIMEOUT_MS;
  const proxy = opts.proxy !== undefined ? opts.proxy : resolveProxy();
  const headless = opts.headless !== undefined ? opts.headless : 'new';
  const prevDispatcher = installProxyDispatcher(proxy);

  const args = ['--disable-blink-features=AutomationControlled'];
  if (proxy) args.push(`--proxy-server=${proxy}`);

  const browser = await puppeteer.launch({
    headless,
    defaultViewport: { width: 1280, height: 900 },
    args,
  });
  const chromePid = browser.process()?.pid;
  const page = await browser.newPage();

  const meta = { mi: 0, b4: 0, cb: 0, pureOk: 0, pureFail: 0 };

  try {
    await page.setUserAgent(UA);
    await page.evaluateOnNewDocument(() => {
      Object.defineProperty(navigator, 'webdriver', { get: () => undefined });
    });

    const client = await page.createCDPSession();
    await client.send('Fetch.enable', {
      patterns: [
        { urlPattern: '*batchexecute*', requestStage: 'Request' },
        { urlPattern: '*google/callback*', requestStage: 'Request' },
      ],
    });

    client.on('Fetch.requestPaused', async (ev) => {
      const { requestId, request } = ev;
      const url = request.url;
      const post = request.postData || '';
      const method = request.method || 'GET';

      const isMi =
        url.includes('batchexecute') && (url.includes('MI613e') || post.includes('MI613e'));
      const isB4 =
        url.includes('batchexecute') && (url.includes('B4hajb') || post.includes('B4hajb'));
      const isCb = url.includes('google/callback') && method === 'POST';

      try {
        if (isMi || isB4 || isCb) {
          if (isMi) meta.mi++;
          if (isB4) meta.b4++;
          if (isCb) meta.cb++;

          const pure = await pureSend(url, method, request.headers, post);
          if (pure.status >= 200 && pure.status < 400) meta.pureOk++;
          else meta.pureFail++;

          await applySetCookies(page, pure.headers, url);

          // opencode Set-Cookie auth
          const setList = pure.headers.getSetCookie?.() || [];
          for (const sc of setList) {
            if (sc.startsWith('auth=')) {
              const val = sc.split(';')[0].slice('auth='.length);
              try {
                await page.setCookie({
                  name: 'auth',
                  value: val,
                  domain: '.opencode.ai',
                  path: '/',
                  url: 'https://opencode.ai/',
                  secure: true,
                  httpOnly: true,
                });
              } catch {
                /* ignore */
              }
            }
          }

          await client.send('Fetch.fulfillRequest', {
            requestId,
            responseCode: pure.status,
            responseHeaders: headersToCdp(pure.headers),
            body: pure.body.toString('base64'),
          });
          return;
        }

        await client.send('Fetch.continueRequest', { requestId });
      } catch (e) {
        meta.pureFail++;
        try {
          await client.send('Fetch.continueRequest', { requestId });
        } catch {
          /* ignore */
        }
      }
    });

    // OpenAuth → Google
    await page.goto(AUTHORIZE_BASE + newState(), {
      waitUntil: 'networkidle2',
      timeout: 60000,
    });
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
    await page.type('#identifierId, input[type="email"]', account.email, { delay: 15 });
    const idNext = await page.$('#identifierNext');
    if (idNext) await idNext.click();
    else await page.keyboard.press('Enter');

    // Password or challenge
    const step = await Promise.race([
      page
        .waitForSelector('input[type="password"]', { visible: true, timeout: 45000 })
        .then(() => 'password'),
      page
        .waitForFunction(
          () => {
            const t = (document.body && document.body.innerText) || '';
            return /captcha|人机识别|verify it|verify your|验证您|unusual activity|confirm it.?s you/i.test(
              t
            );
          },
          { timeout: 45000 }
        )
        .then(() => 'challenge'),
    ]).catch(() => null);

    if (step === 'challenge') {
      if (opts.onManualChallenge) {
        try {
          opts.onManualChallenge(page.url());
        } catch {
          /* ignore */
        }
      }
      if (headless === true || headless === 'new') {
        throw new LoginError('Google 要求人机验证，headless 无法完成');
      }
    } else if (step === 'password') {
      await page.type('input[type="password"]', account.password, { delay: 15 });
      const pwNext = await page.$('#passwordNext');
      if (pwNext) await pwNext.click();
      else await page.keyboard.press('Enter');
    } else {
      throw new LoginError('登录页未出现密码框（MI 可能被拒或账号异常）');
    }

    // Wait auth cookie
    const start = Date.now();
    let auth = null;
    let expiresAt = 0;
    while (Date.now() - start < timeoutMs) {
      if (page.isClosed()) throw new LoginError('浏览器已关闭');
      const cookies = await page.cookies('https://opencode.ai').catch(() => []);
      const c = cookies.find((x) => x.name === 'auth' && x.value);
      if (c) {
        auth = c.value;
        expiresAt =
          Math.round((c.expires || 0) * 1000) || Date.now() + 365 * 86400 * 1000;
        break;
      }
      // challenge mid-flight
      const challenge = await page
        .evaluate(() => {
          const t = (document.body && document.body.innerText) || '';
          return /captcha|人机识别|verify it|unusual activity/i.test(t);
        })
        .catch(() => false);
      if (challenge && opts.onManualChallenge) {
        try {
          opts.onManualChallenge(page.url());
        } catch {
          /* ignore */
        }
      }
      await new Promise((r) => setTimeout(r, 1000));
    }

    if (!auth) {
      throw new LoginError(
        `纯协议登录超时（mi=${meta.mi} b4=${meta.b4} cb=${meta.cb} pureOk=${meta.pureOk}）`
      );
    }
    if (meta.mi < 1) {
      // still got auth somehow (browser fell through) — ok
    }
    return { authCookie: auth, expiresAt, meta };
  } finally {
    await browser.close().catch(() => {});
    killProcessTree(chromePid);
    if (prevDispatcher) {
      try {
        setGlobalDispatcher(prevDispatcher);
      } catch {
        /* ignore */
      }
    }
  }
}
