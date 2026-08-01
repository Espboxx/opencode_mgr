/**
 * Pure HTTP GitHub -> OpenAuth -> opencode login.
 *
 * GitHub's login and OAuth approval pages contain per-request CSRF, timestamp,
 * and honeypot fields. This module parses and replays the served forms instead
 * of hard-coding those values. No browser or JavaScript runtime is used.
 */
import { createHmac, randomUUID } from 'node:crypto';
import { JSDOM } from 'jsdom';
import {
  CookieJar,
  absUrl,
  ensureNetworkDispatcher,
  jarFetch,
} from './httpJar.js';
import { fetchGithubDeviceCodeFromOutlook } from './githubEmailOtp.js';

export const GITHUB_OPENAUTH = {
  authorizeBase:
    'https://auth.opencode.ai/authorize?client_id=app&redirect_uri=' +
    encodeURIComponent('https://opencode.ai/auth/callback') +
    '&response_type=code&state=',
  providerAuthorize: 'https://auth.opencode.ai/github/authorize',
  providerCallback: 'https://auth.opencode.ai/github/callback',
};

const ALLOWED_NAVIGATION_HOSTS = new Set([
  'auth.opencode.ai',
  'github.com',
  'opencode.ai',
]);

export class GithubLoginError extends Error {
  constructor(message, details = {}) {
    super(message);
    this.name = 'GithubLoginError';
    this.kind = details.kind || 'protocol';
    if (details.status != null) this.status = details.status;
    if (details.url) this.url = details.url;
  }
}

function decodeBase32(value) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const clean = String(value || '')
    .toUpperCase()
    .replace(/[\s=-]/g, '');
  if (!clean || /[^A-Z2-7]/.test(clean)) {
    throw new GithubLoginError('TOTP secret 不是有效的 Base32', {
      kind: 'two-factor',
    });
  }

  let bits = 0;
  let bitCount = 0;
  const bytes = [];
  for (const ch of clean) {
    bits = (bits << 5) | alphabet.indexOf(ch);
    bitCount += 5;
    while (bitCount >= 8) {
      bitCount -= 8;
      bytes.push((bits >>> bitCount) & 0xff);
      bits &= (1 << bitCount) - 1;
    }
  }
  return Buffer.from(bytes);
}

/** Generate an RFC 6238 TOTP code locally from a Base32 secret. */
export function generateTotp(
  secret,
  { timeMs = Date.now(), period = 30, digits = 6, algorithm = 'sha1' } = {}
) {
  if (!Number.isFinite(timeMs) || !Number.isFinite(period) || period <= 0) {
    throw new GithubLoginError('TOTP 时间参数无效', { kind: 'two-factor' });
  }
  if (!Number.isInteger(digits) || digits < 6 || digits > 10) {
    throw new GithubLoginError('TOTP digits 必须是 6 到 10', {
      kind: 'two-factor',
    });
  }

  const counter = BigInt(Math.floor(timeMs / 1000 / period));
  const counterBytes = Buffer.alloc(8);
  counterBytes.writeBigUInt64BE(counter);
  const digest = createHmac(algorithm, decodeBase32(secret))
    .update(counterBytes)
    .digest();
  const offset = digest[digest.length - 1] & 0x0f;
  const binary =
    ((digest[offset] & 0x7f) << 24) |
    ((digest[offset + 1] & 0xff) << 16) |
    ((digest[offset + 2] & 0xff) << 8) |
    (digest[offset + 3] & 0xff);
  return String(binary % 10 ** digits).padStart(digits, '0');
}

function safeUrl(raw, base) {
  let url;
  try {
    url = new URL(raw, base);
  } catch {
    throw new GithubLoginError('登录链返回无效 URL', { kind: 'redirect' });
  }
  if (
    url.protocol !== 'https:' ||
    !ALLOWED_NAVIGATION_HOSTS.has(url.hostname.toLowerCase())
  ) {
    throw new GithubLoginError(
      `登录链拒绝跳转到未允许主机 ${url.hostname || '(empty)'}`,
      { kind: 'redirect', url: url.origin + url.pathname }
    );
  }
  return url.href;
}

function publicUrl(raw) {
  const url = new URL(raw);
  return url.origin + url.pathname;
}

function formAction(form, pageUrl) {
  return safeUrl(form.getAttribute('action') || pageUrl, pageUrl);
}

function successfulFormParams(form, overrides = {}, submitter = null) {
  const params = new URLSearchParams();
  for (const el of form.elements) {
    const name = el.name;
    if (!name || el.disabled) continue;
    const tag = el.tagName.toLowerCase();
    const type = String(el.type || '').toLowerCase();
    if (tag === 'button' || type === 'submit' || type === 'button' || type === 'image') {
      if (el === submitter) params.append(name, el.value || '');
      continue;
    }
    if (type === 'reset' || type === 'file') continue;
    if ((type === 'checkbox' || type === 'radio') && !el.checked) continue;
    if (tag === 'select' && el.multiple) {
      for (const option of el.options) {
        if (option.selected) params.append(name, option.value);
      }
      continue;
    }
    params.append(name, el.value || '');
  }

  for (const [name, value] of Object.entries(overrides)) {
    params.delete(name);
    params.append(name, String(value ?? ''));
  }
  return params;
}

function pageDocument(html, url) {
  return new JSDOM(html || '<!doctype html>', { url }).window.document;
}

function findSessionForm(doc) {
  return [...doc.forms].find((form) => {
    try {
      return (
        new URL(form.action, doc.URL).pathname === '/session' &&
        Boolean(form.querySelector('input[name="login"]')) &&
        Boolean(form.querySelector('input[name="password"]'))
      );
    } catch {
      return false;
    }
  });
}

function otpInput(form) {
  return form.querySelector(
    'input[name="app_otp"], input[name="sms_otp"], input[name="otp"], input[name="totp"], input[name="two_factor_code"], input[name$="_otp"], input[autocomplete="one-time-code"]'
  );
}

function findTwoFactorForm(doc) {
  const forms = [...doc.forms];
  const withCode = forms.find((form) => Boolean(otpInput(form)));
  if (withCode) return withCode;
  return forms.find((form) => {
    let path = '';
    try {
      path = new URL(form.action, doc.URL).pathname;
    } catch {
      return false;
    }
    return Boolean(otpInput(form)) || /two-factor|two_factor|otp/i.test(path);
  });
}

function positiveSubmitter(form, names = []) {
  const controls = [
    ...form.querySelectorAll('button, input[type="submit"], input[type="image"]'),
  ];
  for (const name of names) {
    const found = controls.find((el) => el.name === name);
    if (found) return found;
  }
  return (
    controls.find((el) =>
      /authorize|approve|continue|verify|sign in/i.test(
        `${el.name || ''} ${el.value || ''} ${el.textContent || ''}`
      )
    ) || null
  );
}

function findConsentForm(doc) {
  const candidates = [...doc.forms]
    .filter((form) => {
      try {
        return new URL(form.action, doc.URL).pathname === '/login/oauth/authorize';
      } catch {
        return false;
      }
    })
    .map((form) => {
      const submitter = positiveSubmitter(form, ['authorize']);
      let score = submitter ? 10 : 0;
      if (form.querySelector('[name="client_id"]')) score += 2;
      if (form.querySelector('[name="state"]')) score += 2;
      if (/authorize|approve/i.test(form.textContent || '')) score += 1;
      if (form.querySelector('[name="cancel"]') && !submitter) score -= 10;
      return { form, submitter, score };
    })
    .sort((a, b) => b.score - a.score);
  return candidates[0]?.score >= 0 ? candidates[0] : null;
}

function decodeHtmlEntities(value) {
  return String(value || '')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'");
}

/**
 * GitHub may return a 200 "OAuth application authorized" page with a meta
 * refresh / manual link instead of an HTTP redirect when the app was already
 * approved. Follow that HTML redirect into OpenAuth.
 */
function extractHtmlRedirect(doc, pageUrl) {
  const manual = doc.querySelector(
    'a#js-manual-authorize-redirect[href], a[href*="auth.opencode.ai/github/callback"]'
  );
  if (manual?.getAttribute('href')) {
    return safeUrl(decodeHtmlEntities(manual.getAttribute('href')), pageUrl);
  }

  for (const meta of doc.querySelectorAll('meta[http-equiv]')) {
    if (!/^refresh$/i.test(meta.getAttribute('http-equiv') || '')) continue;
    const content = meta.getAttribute('content') || '';
    const match = content.match(/url\s*=\s*(.+)$/i);
    if (!match) continue;
    return safeUrl(decodeHtmlEntities(match[1].trim()), pageUrl);
  }

  const dataUrl = doc
    .querySelector('meta[http-equiv="refresh"][data-url], meta[data-url*="callback"]')
    ?.getAttribute('data-url');
  if (dataUrl) return safeUrl(decodeHtmlEntities(dataUrl), pageUrl);

  return null;
}

function visiblePageText(doc) {
  const clone = doc.body?.cloneNode(true);
  if (!clone) return '';
  for (const el of clone.querySelectorAll('script, style, noscript, template')) {
    el.remove();
  }
  return String(clone.textContent || '').replace(/\s+/g, ' ').trim();
}

function extractPageError(doc) {
  const selectors = [
    '[role="alert"]',
    '.flash-error',
    '.flash.flash-error',
    '#js-flash-container',
    '.js-flash-alert',
  ];
  for (const selector of selectors) {
    for (const el of doc.querySelectorAll(selector)) {
      const value = String(el.textContent || '').replace(/\s+/g, ' ').trim();
      if (value && value.length <= 500) return value;
    }
  }
  const text = visiblePageText(doc);
  const known = text.match(
    /(Incorrect username or password\.?|There have been several failed attempts[^.]*\.?|Your account has been flagged[^.]*\.?)/i
  );
  return known?.[1] || null;
}

function isChallengePage(doc, url) {
  const path = new URL(url).pathname;
  if (
    /\/(?:captcha|challenge|verified-device)(?:\/|$)/i.test(path) ||
    /verification/i.test(path)
  ) {
    return true;
  }
  const text = visiblePageText(doc);
  return /verify (?:your|this) account|\bcaptcha\b|suspicious sign.?in|security key verification|required to use a passkey/i.test(
    text
  );
}

function opencodeAuthCookie(jar) {
  const candidates = jar
    .entries()
    .filter(
      (cookie) =>
        cookie.name === 'auth' &&
        cookie.domain === 'opencode.ai'
    );
  return candidates.at(-1)?.value;
}

function formHeaders() {
  return {
    'sec-fetch-dest': 'document',
    'sec-fetch-mode': 'navigate',
    'sec-fetch-site': 'same-origin',
    'sec-fetch-user': '?1',
  };
}

async function readPage(ctx, url, opts = {}) {
  const requestOpts = {
    ...opts,
    ...(ctx.dispatcher && !opts.dispatcher ? { dispatcher: ctx.dispatcher } : {}),
  };
  const response = await ctx.request(ctx.jar, url, requestOpts);
  const html = await response.text();
  ctx.meta.hops.push({
    method: requestOpts.method || 'GET',
    status: response.status,
    url: publicUrl(url),
  });
  return { response, html, url };
}

async function submitForm(ctx, page, form, overrides = {}, submitter = null) {
  const action = formAction(form, page.url);
  const params = successfulFormParams(form, overrides, submitter);
  return readPage(ctx, action, {
    method: String(form.method || 'post').toUpperCase(),
    body: params.toString(),
    contentType: 'application/x-www-form-urlencoded',
    origin: new URL(page.url).origin,
    referer: page.url,
    headers: formHeaders(),
    retries: 1,
  });
}

async function createContext(opts = {}) {
  const request = opts.request || jarFetch;
  let network = { proxy: null, mode: 'mock' };
  if (request === jarFetch) {
    network = await ensureNetworkDispatcher({
      proxy: opts.proxy,
      probe: opts.probeProxy,
      strict: opts.strictProxy,
    });
  }
  return {
    jar: opts.jar || new CookieJar(),
    request,
    dispatcher: opts.dispatcher,
    meta: {
      mode: 'github-pure-http',
      provider: 'github',
      network: network.mode,
      hops: [],
      twoFactor: false,
      consent: false,
    },
  };
}

async function startProvider(ctx, opts = {}) {
  const appState = opts.state || `github-${randomUUID()}`;
  const authorizeUrl = GITHUB_OPENAUTH.authorizeBase + encodeURIComponent(appState);
  let page = await readPage(ctx, authorizeUrl, { retries: 1 });
  if (page.response.status < 200 || page.response.status >= 300) {
    throw new GithubLoginError(
      `OpenAuth authorize 返回 HTTP ${page.response.status}`,
      { kind: 'openauth', status: page.response.status, url: publicUrl(authorizeUrl) }
    );
  }

  page = await readPage(ctx, GITHUB_OPENAUTH.providerAuthorize, {
    referer: authorizeUrl,
    retries: 1,
  });
  const location = page.response.headers.get('location');
  if (page.response.status < 300 || page.response.status >= 400 || !location) {
    throw new GithubLoginError(
      `OpenAuth GitHub provider 未返回 OAuth 跳转（HTTP ${page.response.status}）`,
      {
        kind: 'openauth',
        status: page.response.status,
        url: publicUrl(GITHUB_OPENAUTH.providerAuthorize),
      }
    );
  }
  const oauthUrl = safeUrl(location, GITHUB_OPENAUTH.providerAuthorize);
  if (new URL(oauthUrl).hostname !== 'github.com') {
    throw new GithubLoginError('OpenAuth GitHub provider 跳转主机不正确', {
      kind: 'redirect',
      url: publicUrl(oauthUrl),
    });
  }
  return { authorizeUrl, oauthUrl };
}

function isVerifiedDeviceUrl(url) {
  try {
    return /\/sessions\/verified-device(?:\/|$)/i.test(new URL(url).pathname);
  } catch {
    return /verified-device/i.test(String(url || ''));
  }
}

async function resolveEmailDeviceCode(account, opts, url) {
  if (typeof opts.fetchEmailOtp === 'function') {
    return opts.fetchEmailOtp({
      provider: 'github',
      url: publicUrl(url),
      email: account.email || account.login,
      emailPassword: account.emailPassword,
    });
  }
  const email = String(account.email || account.login || '').trim();
  const emailPassword = String(account.emailPassword || '').trim();
  if (!email || !emailPassword) return null;
  opts.onProgress?.({ phase: 'github-email-otp' });
  return fetchGithubDeviceCodeFromOutlook({
    email,
    password: emailPassword,
    timeoutMs: opts.emailOtpTimeoutMs,
    show: Boolean(opts.showEmailBrowser),
    BrowserWindow: opts.BrowserWindow,
    session: opts.session,
  });
}

async function resolveTwoFactorCode(account, opts, url) {
  let code = opts.otp ?? account.otp ?? process.env.GITHUB_OTP;
  const secret =
    opts.totpSecret ?? account.totpSecret ?? process.env.GITHUB_TOTP_SECRET;
  if (!code && secret) {
    code = generateTotp(secret, {
      timeMs: typeof opts.now === 'function' ? opts.now() : opts.now ?? Date.now(),
    });
  }
  if (
    !code &&
    (account.emailPassword || typeof opts.fetchEmailOtp === 'function') &&
    (isVerifiedDeviceUrl(url) || opts.preferEmailOtp)
  ) {
    try {
      code = await resolveEmailDeviceCode(account, opts, url);
    } catch (e) {
      throw new GithubLoginError(
        e?.message || '从邮箱读取 GitHub 设备验证码失败',
        {
          kind: e?.kind || 'two-factor',
          url: publicUrl(url),
        }
      );
    }
  }
  if (!code && typeof opts.onTwoFactor === 'function') {
    code = await opts.onTwoFactor({ provider: 'github', url: publicUrl(url) });
  }
  code = String(code || '').trim().replace(/\s+/g, '');
  if (!code) {
    throw new GithubLoginError(
      isVerifiedDeviceUrl(url)
        ? 'GitHub 需要邮箱设备验证；请提供 emailPassword（Outlook）或 otp'
        : 'GitHub 需要二次验证；请提供 otp、totpSecret、emailPassword 或 onTwoFactor',
      { kind: 'two-factor', url: publicUrl(url) }
    );
  }
  if (!/^[A-Za-z0-9-]{6,32}$/.test(code)) {
    throw new GithubLoginError('GitHub 二次验证码格式无效', {
      kind: 'two-factor',
      url: publicUrl(url),
    });
  }
  return code;
}

function finishResult(ctx, startedAt) {
  const authCookie = opencodeAuthCookie(ctx.jar);
  if (!authCookie) return null;
  ctx.meta.ms = Date.now() - startedAt;
  return {
    authCookie,
    expiresAt: Date.now() + 365 * 86400 * 1000,
    meta: ctx.meta,
  };
}

/**
 * Read the live OpenAuth/GitHub entry without submitting credentials.
 * The returned snapshot intentionally excludes OAuth state and CSRF values.
 */
export async function probeGithubProvider(opts = {}) {
  const ctx = await createContext(opts);
  const { oauthUrl } = await startProvider(ctx, opts);
  const oauth = new URL(oauthUrl);
  let current = oauthUrl;
  let referer = GITHUB_OPENAUTH.providerAuthorize;
  for (let i = 0; i < 5; i++) {
    const page = await readPage(ctx, current, { referer, retries: 1 });
    const location = page.response.headers.get('location');
    if (location) {
      referer = current;
      current = safeUrl(location, current);
      continue;
    }
    const doc = pageDocument(page.html, current);
    const form = findSessionForm(doc);
    return {
      provider: 'github',
      oauth: {
        clientId: oauth.searchParams.get('client_id'),
        redirectUri: oauth.searchParams.get('redirect_uri'),
        responseType: oauth.searchParams.get('response_type'),
        scope: oauth.searchParams.get('scope'),
        stateLength: oauth.searchParams.get('state')?.length || 0,
      },
      login: form
        ? {
            url: publicUrl(current),
            action: publicUrl(formAction(form, current)),
            inputNames: [...form.elements].map((el) => el.name).filter(Boolean),
          }
        : null,
      hops: ctx.meta.hops,
    };
  }
  throw new GithubLoginError('GitHub provider 探针跳转次数过多', {
    kind: 'redirect',
  });
}

/**
 * Login with a GitHub username/email and password, then complete OpenAuth.
 *
 * @param {{login?:string,username?:string,email?:string,password:string,otp?:string,totpSecret?:string,emailPassword?:string}} account
 * @param {{otp?:string,totpSecret?:string,emailPassword?:string,fetchEmailOtp?:Function,onTwoFactor?:(info:object)=>Promise<string>|string,onProgress?:(info:object)=>void,request?:Function,jar?:CookieJar,proxy?:string|null,maxSteps?:number,BrowserWindow?:any,session?:any,showEmailBrowser?:boolean,emailOtpTimeoutMs?:number}} opts
 */
export async function loginAccountGithub(account, opts = {}) {
  const login = String(account?.login || account?.username || account?.email || '').trim();
  const password = String(account?.password || '');
  if (!login || !password) {
    throw new GithubLoginError('GitHub 纯协议登录需要 login/email 与 password', {
      kind: 'input',
    });
  }

  const startedAt = Date.now();
  const ctx = await createContext(opts);
  const { oauthUrl } = await startProvider(ctx, opts);
  let current = oauthUrl;
  let referer = GITHUB_OPENAUTH.providerAuthorize;
  let page = null;
  let credentialsSubmitted = false;
  let twoFactorSubmitted = false;
  let consentSubmitted = false;
  const requestedMaxSteps = Number(opts.maxSteps ?? 24);
  const maxSteps = Number.isFinite(requestedMaxSteps)
    ? Math.min(64, Math.max(8, Math.floor(requestedMaxSteps)))
    : 24;

  opts.onProgress?.({ phase: 'github-oauth' });
  for (let step = 0; step < maxSteps; step++) {
    if (!page) {
      page = await readPage(ctx, current, { referer, retries: 1 });
    }

    const finished = finishResult(ctx, startedAt);
    if (finished) return finished;

    const location = page.response.headers.get('location');
    if (location) {
      referer = page.url;
      current = safeUrl(location, page.url);
      const host = new URL(current).hostname;
      if (host === 'auth.opencode.ai' || host === 'opencode.ai') {
        opts.onProgress?.({ phase: 'opencode-callback' });
      }
      page = null;
      continue;
    }

    if (page.response.status < 200 || page.response.status >= 300) {
      throw new GithubLoginError(
        `GitHub 登录链返回 HTTP ${page.response.status}`,
        {
          kind: 'http',
          status: page.response.status,
          url: publicUrl(page.url),
        }
      );
    }

    const doc = pageDocument(page.html, page.url);
    const sessionForm = findSessionForm(doc);
    if (sessionForm) {
      if (credentialsSubmitted) {
        const message = extractPageError(doc) || 'GitHub 用户名或密码未被接受';
        throw new GithubLoginError(message, {
          kind: isChallengePage(doc, page.url) ? 'challenge' : 'credentials',
          url: publicUrl(page.url),
        });
      }
      opts.onProgress?.({ phase: 'github-credentials' });
      const submitter = positiveSubmitter(sessionForm, ['commit']);
      page = await submitForm(
        ctx,
        page,
        sessionForm,
        { login, password },
        submitter
      );
      current = page.url;
      credentialsSubmitted = true;
      continue;
    }

    const twoFactorForm = findTwoFactorForm(doc);
    if (twoFactorForm) {
      if (twoFactorSubmitted) {
        throw new GithubLoginError(
          extractPageError(doc) || 'GitHub 二次验证码未被接受',
          { kind: 'two-factor', url: publicUrl(page.url) }
        );
      }
      const input = otpInput(twoFactorForm);
      if (!input?.name) {
        throw new GithubLoginError('GitHub 二次验证页缺少可提交的 OTP 字段', {
          kind: 'two-factor',
          url: publicUrl(page.url),
        });
      }
      // Optional resend: only when explicitly requested (can race with mailbox lag).
      if (
        opts.resendDeviceEmail &&
        isVerifiedDeviceUrl(page.url) &&
        (account.emailPassword || typeof opts.fetchEmailOtp === 'function') &&
        !ctx.meta.deviceResent
      ) {
        const resend = [...doc.forms].find((form) => {
          try {
            return /verified-device\/resend/i.test(
              new URL(form.action, page.url).pathname
            );
          } catch {
            return false;
          }
        });
        if (resend) {
          opts.onProgress?.({ phase: 'github-email-resend' });
          page = await submitForm(ctx, page, resend, {}, null);
          current = page.url;
          ctx.meta.deviceResent = true;
          continue;
        }
      }
      const code = await resolveTwoFactorCode(account, opts, page.url);
      opts.onProgress?.({ phase: 'github-two-factor' });
      page = await submitForm(
        ctx,
        page,
        twoFactorForm,
        { [input.name]: code },
        positiveSubmitter(twoFactorForm, ['commit', 'verify'])
      );
      current = page.url;
      twoFactorSubmitted = true;
      ctx.meta.twoFactor = true;
      continue;
    }

    const consent = findConsentForm(doc);
    if (consent) {
      if (consentSubmitted) {
        throw new GithubLoginError('GitHub OAuth 授权页重复出现', {
          kind: 'consent',
          url: publicUrl(page.url),
        });
      }
      opts.onProgress?.({ phase: 'github-consent' });
      page = await submitForm(ctx, page, consent.form, {}, consent.submitter);
      current = page.url;
      consentSubmitted = true;
      ctx.meta.consent = true;
      continue;
    }

    const htmlRedirect = extractHtmlRedirect(doc, page.url);
    if (htmlRedirect) {
      opts.onProgress?.({ phase: 'opencode-callback' });
      referer = page.url;
      current = htmlRedirect;
      page = null;
      continue;
    }

    if (isChallengePage(doc, page.url)) {
      throw new GithubLoginError(
        extractPageError(doc) || 'GitHub 要求额外的交互式账号验证',
        { kind: 'challenge', url: publicUrl(page.url) }
      );
    }

    throw new GithubLoginError(
      extractPageError(doc) || 'GitHub/OpenAuth 返回了无法识别的页面',
      { kind: 'protocol', url: publicUrl(page.url) }
    );
  }

  throw new GithubLoginError(`GitHub 登录链超过 ${maxSteps} 个步骤`, {
    kind: 'redirect',
  });
}
