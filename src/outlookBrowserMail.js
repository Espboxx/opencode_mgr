/**
 * Outlook.com helpers for reading GitHub device-verification mail.
 *
 * Strategy:
 * 1) HTTP password login on login.live.com to obtain MSAAUTH cookies
 *    (often interrupted by proofs/Add or Abuse — we do not complete those pages)
 * 2) Inject cookies into an Electron session partition
 * 3) Open outlook.live.com/mail and scrape the inbox text for the code
 */

import { fetch as undiciFetch } from 'undici';
import {
  extractGithubDeviceVerificationCode,
  extractGithubDeviceVerificationCodes,
} from './githubEmailOtp.js';

export class OutlookMailError extends Error {
  constructor(message, details = {}) {
    super(message);
    this.name = 'OutlookMailError';
    this.kind = details.kind || 'outlook';
  }
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

class SimpleJar {
  constructor() {
    /** @type {Map<string,string>} */
    this.map = new Map();
  }
  absorb(res) {
    const list =
      typeof res.headers.getSetCookie === 'function'
        ? res.headers.getSetCookie()
        : [];
    for (const raw of list) {
      const [nv] = raw.split(';');
      const i = nv.indexOf('=');
      if (i > 0) this.map.set(nv.slice(0, i), nv.slice(i + 1));
    }
  }
  header() {
    return [...this.map.entries()].map(([k, v]) => `${k}=${v}`).join('; ');
  }
  entries() {
    return [...this.map.entries()].map(([name, value]) => ({ name, value }));
  }
  hasAuth() {
    return [...this.map.keys()].some((k) =>
      /MSAAUTH|MSPAuth|WLSSC|RPSSecAuth/i.test(k)
    );
  }
}

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

async function http(jar, url, opts = {}) {
  // Prefer undici: Electron's global fetch can return a different login.live page
  // (missing PPFT) than Node/undici.
  const res = await undiciFetch(url, {
    redirect: 'manual',
    ...opts,
    headers: {
      'user-agent': UA,
      cookie: jar.header(),
      ...(opts.headers || {}),
    },
  });
  jar.absorb(res);
  const text = Buffer.from(await res.arrayBuffer()).toString('utf8');
  return {
    status: res.status,
    loc: res.headers.get('location'),
    text,
    url,
  };
}

async function follow(jar, startUrl, max = 8) {
  let cur = startUrl;
  let last;
  for (let i = 0; i < max; i++) {
    last = await http(jar, cur);
    if (last.status >= 300 && last.status < 400 && last.loc) {
      cur = new URL(last.loc, cur).href;
      continue;
    }
    return last;
  }
  return last;
}

/**
 * Password-login to Microsoft account enough to mint MSAAUTH cookies.
 * @returns {Promise<{jar: SimpleJar, interrupt?: 'proof'|'abuse'|null, error?: string}>}
 */
export async function loginOutlookHttp(email, password) {
  const jar = new SimpleJar();
  let page = await follow(
    jar,
    'https://login.live.com/login.srf?wa=wsignin1.0&wreply=' +
      encodeURIComponent('https://outlook.live.com/owa/?nlp=1') +
      '&id=292841&cobrandid=90015'
  );
  let ppft =
    page.text.match(/name="PPFT"[^>]*value="([^"]+)"/)?.[1] ||
    page.text.match(/name='PPFT'[^>]*value='([^']+)'/)?.[1] ||
    page.text.match(/sFTTag":"<input[^>]*value=\\"([^\\"]+)/)?.[1] ||
    page.text.match(/"sFT"\s*:\s*"([^"]+)"/)?.[1] ||
    page.text.match(/sFT['"]\s*:\s*['"]([^'"]+)/)?.[1];
  let urlPost =
    page.text.match(/urlPost":"([^"]+)"/)?.[1]?.replace(/\\u0026/g, '&') ||
    page.text.match(/urlPost['"]\s*:\s*['"]([^'"]+)/)?.[1]?.replace(/\\u0026/g, '&');
  if (!ppft || !urlPost) {
    try {
      const { writeFileSync, mkdirSync } = await import('node:fs');
      mkdirSync('tmp', { recursive: true });
      writeFileSync('tmp/outlook-login-fail.html', page.text);
    } catch {
      /* ignore */
    }
    throw new OutlookMailError(
      `Outlook 登录页缺少 PPFT/urlPost（HTTP ${page.status}, title=${
        page.text.match(/<title[^>]*>([^<]*)/i)?.[1] || '?'
      }）`,
      { kind: 'protocol' }
    );
  }

  const gct = await http(jar, 'https://login.live.com/GetCredentialType.srf', {
    method: 'POST',
    headers: { 'content-type': 'application/json; charset=utf-8' },
    body: JSON.stringify({
      username: email,
      isOtherIdpSupported: true,
      checkPhones: false,
      isRemoteNGCSupported: true,
      isCookieBannerShown: false,
      isFidoSupported: true,
      forceotclogin: false,
      otclogindisallowed: false,
      isExternalFederationDisallowed: false,
      isRemoteConnectSupported: false,
      federationFlags: 0,
      isSignup: false,
      flowToken: ppft,
    }),
  });
  try {
    const gctJson = JSON.parse(gct.text);
    if (gctJson.FlowToken) ppft = gctJson.FlowToken;
  } catch {
    /* ignore */
  }

  page = await http(jar, urlPost, {
    method: 'POST',
    headers: {
      'content-type': 'application/x-www-form-urlencoded',
      origin: 'https://login.live.com',
      referer: 'https://login.live.com/',
    },
    body: new URLSearchParams({
      i13: '0',
      login: email,
      loginfmt: email,
      type: '11',
      LoginOptions: '3',
      passwd: password,
      PPFT: ppft,
      PPSX: 'Passpor',
      NewUser: '1',
      fspost: '0',
      i21: '0',
      CookieDisclosure: '0',
      IsFidoSupported: '1',
      isSignupPost: '0',
      isRecoveryAttemptPost: '0',
      i19: String(Date.now() % 1e7),
    }).toString(),
  });

  const err =
    page.text.match(/"sErrorCode"\s*:\s*"([^"]*)"/)?.[1] ||
    (/incorrect|密码不正确|account or password is incorrect/i.test(page.text)
      ? 'bad-password'
      : null);
  if (err && !jar.hasAuth()) {
    throw new OutlookMailError(
      err === '80046709' || err === 'bad-password'
        ? 'Outlook 邮箱账号或密码错误'
        : `Outlook 登录失败（${err}）`,
      { kind: 'credentials' }
    );
  }

  let interrupt = null;
  const fm = page.text.match(
    /<form[^>]*name="fmHF"[^>]*action="([^"]+)"[\s\S]*?<\/form>/i
  );
  if (fm) {
    const action = fm[1].replace(/&amp;/g, '&');
    if (/proofs\/Add/i.test(action)) interrupt = 'proof';
    if (/\/Abuse/i.test(action)) interrupt = 'abuse';
    const fields = {};
    for (const m of fm[0].matchAll(
      /name="([^"]+)"[^>]*value="([^"]*)"/gi
    )) {
      fields[m[1]] = m[2];
    }
    // Completing proofs/Add requires a secondary mailbox; skip.
    // Still post once for Abuse/proofs only if we need cookies refreshed — prefer not.
    void fields;
    void action;
  }

  if (!jar.hasAuth()) {
    throw new OutlookMailError('Outlook 登录未拿到 MSAAUTH cookie', {
      kind: 'protocol',
    });
  }
  return { jar, interrupt };
}

async function loadElectron() {
  try {
    return await import('electron');
  } catch {
    return null;
  }
}

/**
 * Inject SimpleJar cookies into an Electron session for login.live / outlook hosts.
 */
export async function injectJarIntoSession(ses, jar) {
  const expires = Math.floor(Date.now() / 1000) + 7 * 86400;
  for (const { name, value } of jar.entries()) {
    const hosts = name.startsWith('__Host-')
      ? ['https://login.live.com']
      : [
          'https://login.live.com',
          'https://account.live.com',
          'https://outlook.live.com',
          'https://outlook.office.com',
        ];
    for (const url of hosts) {
      try {
        await ses.cookies.set({
          url,
          name,
          value,
          path: '/',
          secure: true,
          httpOnly: /AUTH|MSP|WLSSC|IPT/i.test(name),
          expirationDate: expires,
        });
      } catch {
        /* some cookie names are host-only / rejected on other hosts */
      }
    }
  }
}

/**
 * @param {{email:string,password:string,timeoutMs?:number,show?:boolean,BrowserWindow?:any,session?:any}} opts
 */
export async function fetchGithubDeviceCodeFromOutlook(opts = {}) {
  const email = String(opts.email || '').trim();
  const password = String(opts.password || '');
  if (!email || !password) {
    throw new OutlookMailError('Outlook 取码需要 email 与 emailPassword', {
      kind: 'input',
    });
  }

  const electron = await loadElectron();
  const BrowserWindow = opts.BrowserWindow || electron?.BrowserWindow;
  const sessionMod = opts.session || electron?.session;
  const app = electron?.app;
  if (!BrowserWindow || !sessionMod) {
    throw new OutlookMailError(
      'Outlook 邮箱取码需要在 Electron 应用内运行',
      { kind: 'runtime' }
    );
  }

  // Destroying the temporary OTP window must not quit the whole Electron app
  // (default window-all-closed behavior would abort GitHub login mid-flight).
  const holdQuit =
    app &&
    typeof app.on === 'function' &&
    typeof app.removeListener === 'function';
  const preventQuit = (e) => {
    e.preventDefault();
  };
  if (holdQuit) app.on('window-all-closed', preventQuit);

  const { jar, interrupt } = await loginOutlookHttp(email, password);
  const timeoutMs = Math.max(20000, Number(opts.timeoutMs) || 90000);
  const partition =
    'temp:outlook-otp-' +
    Buffer.from(email + String(Date.now())).toString('base64url').slice(0, 28);
  const ses = sessionMod.fromPartition(partition);
  await injectJarIntoSession(ses, jar);

  const win = new BrowserWindow({
    width: 1200,
    height: 860,
    show: Boolean(opts.show),
    webPreferences: {
      session: ses,
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  const started = Date.now();
  try {
    // Wait for GitHub resend/login mail before opening OWA.
    await sleep(Math.min(15000, Math.max(5000, Number(opts.initialDelayMs) || 10000)));
    await win.loadURL('https://outlook.live.com/mail/0/');

    const code = await waitUntil(win, timeoutMs, async () => {
      const url = win.webContents.getURL();
      if (/login\.live\.com|account\.live\.com\/proofs|\/Abuse/i.test(url)) {
        if (Date.now() - started < 25000) {
          await win.loadURL('https://outlook.live.com/mail/0/');
          await sleep(1500);
        }
      }

      const page = await win.webContents
        .executeJavaScript(
          `(() => {
            const bodyText = document.body ? document.body.innerText : '';
            if (/stay signed|保持登录/i.test(bodyText)) {
              const btn = [...document.querySelectorAll('input[type="submit"], button')]
                .find((el) => /yes|是|accept|下一步|next/i.test(el.value || el.textContent || ''));
              btn?.click();
            }
            const opts = [...document.querySelectorAll('[role="option"]')];
            const hit = opts.find((el) =>
              /verify your device|Verification code/i.test(
                el.innerText || el.getAttribute('aria-label') || ''
              )
            );
            const newest = hit
              ? String(hit.innerText || hit.getAttribute('aria-label') || '')
              : '';
            if (hit) hit.click();
            return { newest, bodyText };
          })()`
        )
        .catch(() => null);

      const fromNewest = extractGithubDeviceVerificationCode(page?.newest || '');
      if (fromNewest) {
        if (process.env.OPENCODE_DEBUG_EMAIL_OTP) {
          console.error('[outlook-otp] newest=', fromNewest, page?.newest?.slice(0, 160));
        }
        return fromNewest;
      }
      const fromBody = extractGithubDeviceVerificationCodes(page?.bodyText || '');
      if (fromBody[0]) return fromBody[0];
      if ((Date.now() - started) > 15000 && (Date.now() - started) < 17000) {
        await win.webContents.reload();
      }
      return null;
    });

    if (!code) {
      if (interrupt === 'abuse') {
        throw new OutlookMailError(
          'Outlook 账号触发 Abuse/风控，无法读取 GitHub 验证码',
          { kind: 'outlook-abuse' }
        );
      }
      if (interrupt === 'proof') {
        throw new OutlookMailError(
          'Outlook 要求添加备用邮箱，浏览器未能打开收件箱读取验证码',
          { kind: 'outlook-proof' }
        );
      }
      throw new OutlookMailError(
        '未在 Outlook 收件箱找到 GitHub 设备验证码',
        { kind: 'not-found' }
      );
    }
    return String(code);
  } finally {
    try {
      if (!win.isDestroyed()) win.destroy();
    } catch {
      /* GPU/teardown races on some Windows GPU drivers */
    }
    if (holdQuit) {
      try {
        app.removeListener('window-all-closed', preventQuit);
      } catch {
        /* ignore */
      }
    }
  }
}

async function waitUntil(win, budgetMs, probe) {
  const deadline = Date.now() + Math.max(1000, budgetMs);
  let lastErr;
  while (Date.now() < deadline) {
    if (win.isDestroyed()) {
      throw new OutlookMailError('Outlook 取码窗口已关闭', { kind: 'runtime' });
    }
    try {
      const value = await probe();
      if (value) return value;
    } catch (e) {
      lastErr = e;
    }
    await sleep(1000);
  }
  if (lastErr) throw lastErr;
  return null;
}
