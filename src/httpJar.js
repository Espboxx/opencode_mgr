/**
 * Cookie jar + undici helpers for Google / OpenAuth pure HTTP.
 */
import { ProxyAgent, fetch as ufetch, setGlobalDispatcher, getGlobalDispatcher } from 'undici';
import {
  CHROME_UA,
  SEC_CH_HEADERS,
  buildGoogleXhrHeaders,
  chromeIdConsistencyHeader,
} from './env.js';

const COMMON_CCTLD_SECOND_LEVEL = new Set([
  'com',
  'co',
  'net',
  'org',
  'gov',
  'edu',
  'ac',
]);

function isValidCookieDomain(domain) {
  if (!domain || domain.length > 253) return false;
  const labels = domain.split('.');
  if (labels.length < 2) return false;
  if (
    labels.some(
      (label) =>
        label.length > 63 ||
        !/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/i.test(label)
    )
  ) {
    return false;
  }
  return !(
    labels.length === 2 &&
    labels[1].length === 2 &&
    COMMON_CCTLD_SECOND_LEVEL.has(labels[0])
  );
}

function pathMatches(requestPath, cookiePath) {
  if (requestPath === cookiePath) return true;
  if (!requestPath.startsWith(cookiePath)) return false;
  return cookiePath.endsWith('/') || requestPath[cookiePath.length] === '/';
}

export class CookieJar {
  constructor() {
    /** @type {Map<string,{name:string,value:string,domain:string,path:string,hostOnly:boolean}>} */
    this.m = new Map();
  }

  /**
   * @param {Response} res
   * @param {string} host default host
   */
  setFrom(res, host) {
    // Prefer getSetCookie (multi). Fallback: some undici builds only surface one
    // via get('set-cookie') — CheckCookie/SetSID set a whole SID family.
    let list = [];
    try {
      list = res.headers.getSetCookie?.() || [];
    } catch {
      list = [];
    }
    if (!list.length) {
      const single = res.headers.get('set-cookie');
      if (single) {
        // RFC 6265 multi may be joined with ", " but Expires also has commas —
        // split carefully on ", " only when next token looks like a cookie name.
        list = single.split(/,(?=\s*[^;=]+=)/).map((s) => s.trim());
      }
    }
    for (const raw of list) this.setRaw(raw, host);
  }

  setRaw(raw, host) {
    const parts = raw.split(';').map((s) => s.trim());
    const eq = parts[0].indexOf('=');
    if (eq < 0) return;
    const name = parts[0].slice(0, eq);
    const value = parts[0].slice(eq + 1);
    let domain = String(host || '').toLowerCase();
    let hostOnly = true;
    let path = '/';
    for (const attr of parts.slice(1)) {
      const low = attr.toLowerCase();
      if (low.startsWith('domain=')) {
        const candidate = attr.slice(7).replace(/^\./, '').toLowerCase();
        const responseHost = String(host || '').toLowerCase();
        if (
          !isValidCookieDomain(candidate) ||
          (candidate !== responseHost && !responseHost.endsWith('.' + candidate))
        ) {
          return;
        }
        domain = candidate;
        hostOnly = false;
      } else if (low.startsWith('path=')) {
        path = attr.slice(5) || '/';
      }
    }
    const key = [name, domain, path, hostOnly ? 'H' : 'D'].join('\t');
    this.m.set(key, { name, value, domain, path, hostOnly });
  }

  /**
   * @param {string} url
   * @param {{ googleOnly?: boolean }} [opts]
   */
  header(url, opts = {}) {
    const u = new URL(url);
    const out = [];
    const googleHost = /google\.(com|[a-z]{2,3})(:\d+)?$/i.test(u.hostname);
    for (const c of this.m.values()) {
      // Never send OpenAuth/opencode cookies to Google (malformed Cookie → 401)
      if (googleHost && /opencode/i.test(c.domain || '')) continue;
      if (
        googleHost &&
        opts.googleOnly !== false &&
        /^(authorization|provider|auth)$/i.test(c.name)
      ) {
        continue;
      }
      const host = u.hostname.toLowerCase();
      const hostOk = c.hostOnly
        ? host === c.domain
        : host === c.domain || host.endsWith('.' + c.domain);
      if (!hostOk) continue;
      if (c.path && !pathMatches(u.pathname, c.path)) continue;
      out.push(c);
    }
    out.sort((a, b) => b.path.length - a.path.length);
    return out.map((c) => c.name + '=' + c.value).join('; ');
  }

  get(name) {
    for (const c of this.m.values()) if (c.name === name) return c.value;
    return undefined;
  }

  /** All cookies as array for tests */
  entries() {
    return [...this.m.values()];
  }
}

export function resolveProxy() {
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

export function installProxy(proxy) {
  if (!proxy) return null;
  const prev = getGlobalDispatcher();
  setGlobalDispatcher(new ProxyAgent(proxy));
  return prev;
}

function siteKey(url) {
  const labels = url.hostname.toLowerCase().split('.').filter(Boolean);
  const suffixLength =
    labels.at(-1)?.length === 2 &&
    COMMON_CCTLD_SECOND_LEVEL.has(labels.at(-2))
      ? 3
      : 2;
  return url.protocol + '//' + labels.slice(-suffixLength).join('.');
}

export function classifyFetchSite(url, referer) {
  if (!referer) return 'none';
  const target = new URL(url);
  const source = new URL(referer);
  if (target.origin === source.origin) return 'same-origin';
  if (siteKey(target) === siteKey(source)) return 'same-site';
  return 'cross-site';
}

export function buildJarFetchHeaders(url, opts = {}, cookie = '') {
  const method = opts.method || 'GET';
  const isNav = opts.navigate !== false && method === 'GET' && !opts.contentType;
  const isAccountsGoogle = new URL(url).hostname === 'accounts.google.com';
  const isAccountsNavigation = isAccountsGoogle && isNav;
  const headers = {
    'user-agent': CHROME_UA,
    accept:
      opts.accept ||
      'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8,application/signed-exchange;v=b3;q=0.7',
    // Current Chrome OAuth navigation sends the short locale header. Keep the
    // broader application default for non-Google hops.
    ...(opts.acceptLanguage
      ? { 'accept-language': opts.acceptLanguage }
      : isAccountsNavigation
        ? { 'accept-language': 'zh-CN,zh;q=0.9' }
        : !isAccountsGoogle
        ? { 'accept-language': 'zh-CN,zh;q=0.9,en-US;q=0.8,en;q=0.7' }
        : {}),
    ...(isAccountsGoogle
      ? {
          ...SEC_CH_HEADERS,
          'X-Chrome-ID-Consistency-Request': chromeIdConsistencyHeader(),
        }
      : {}),
    ...(isNav
      ? {
          'upgrade-insecure-requests': '1',
          'sec-fetch-dest': 'document',
          'sec-fetch-mode': 'navigate',
          'sec-fetch-site': classifyFetchSite(url, opts.referer),
          'sec-fetch-user': '?1',
          ...(isAccountsNavigation ? { priority: 'u=0, i' } : {}),
        }
      : {}),
    ...(opts.headers || {}),
  };
  if (cookie) headers.cookie = cookie;
  if (opts.referer) headers.referer = opts.referer;
  else if (isAccountsNavigation) headers.referer = 'https://www.google.com/';
  if (opts.origin) headers.origin = opts.origin;
  if (opts.contentType) headers['content-type'] = opts.contentType;
  return headers;
}

/**
 * @param {CookieJar} jar
 * @param {string} url
 * @param {object} [opts]
 */
export async function jarFetch(jar, url, opts = {}) {
  const method = opts.method || 'GET';
  const headers = buildJarFetchHeaders(url, opts, jar.header(url));

  const retries = opts.retries ?? 3;
  let lastErr;
  for (let i = 0; i < retries; i++) {
    try {
      const res = await ufetch(url, {
        redirect: 'manual',
        method,
        headers,
        body: opts.body,
      });
      jar.setFrom(res, new URL(url).hostname);
      return res;
    } catch (e) {
      lastErr = e;
      if (i + 1 < retries) {
        await new Promise((r) => setTimeout(r, 800 * (i + 1)));
      }
    }
  }
  throw lastErr;
}

export function absUrl(base, loc) {
  if (!loc) return null;
  return new URL(loc, base).href;
}

/**
 * Force Google accounts host to apex accounts.google.com.
 * CheckCookie often 302s to accounts.google.com.vn (or other TLD) for SetSID;
 * cookies set there (LSID=s.VN:...) do not satisfy consent on .com → HTTP 401
 * "malformed". Chrome stays on .com; undici must rewrite the hop.
 * cookie_consent_diag 2026-07-14: SetSID on .vn + consent on .com = 401.
 */
export function forceAccountsGoogleCom(url) {
  if (!url || typeof url !== 'string') return url;
  return url.replace(
    /https?:\/\/accounts\.google\.com\.[a-z]{2,3}(?=[:/?#]|$)/gi,
    'https://accounts.google.com'
  );
}

/**
 * Build batchexecute URL.
 *
 * chrome_b4_full_capture (2026-07-14): live B4hajb URL includes TL=… query
 * param (full 64-char session token from MI). Without it Google returns
 * wrb null [3] even after MI613e TL:true. Fresh js-reverse captures show
 * Chrome omits soc-app/platform/device on both MI613e and B4hajb; callers
 * can opt into the legacy fields with soc=true when replaying an old fixture.
 */
export function batchUrl({
  rpcids,
  sourcePath,
  fSid,
  bl,
  dsh,
  hl = 'en-US',
  TL,
  soc = false,
}) {
  const qs = new URLSearchParams({
    rpcids,
    'source-path': sourcePath,
    'f.sid': fSid,
    bl,
    hl,
  });
  if (soc !== false) {
    qs.set('soc-app', '1');
    qs.set('soc-platform', '1');
    qs.set('soc-device', '1');
  }
  if (TL) qs.set('TL', TL);
  qs.set('_reqid', String(100000 + Math.floor(Math.random() * 900000)));
  qs.set('rt', 'c');
  if (dsh) qs.set('dsh', dsh);
  return 'https://accounts.google.com/v3/signin/_/AccountsSignInUi/data/batchexecute?' + qs;
}

export function batchBody(rpcid, params, at, generic = 'generic') {
  const inner = JSON.stringify(params);
  const freq = JSON.stringify([[[rpcid, inner, null, generic]]]);
  return new URLSearchParams({ 'f.req': freq, at }).toString();
}

/**
 * Google accounts XHR with exact required headers.
 */
export async function googleBatch(jar, { url, dsh, body, referer }) {
  const headers = buildGoogleXhrHeaders({
    dsh,
    cookie: jar.header(url),
    referer: referer || 'https://accounts.google.com/',
  });
  // buildGoogleXhrHeaders already sets Cookie; jarFetch would double — use ufetch directly
  let lastErr;
  for (let i = 0; i < 3; i++) {
    try {
      const res = await ufetch(url, {
        method: 'POST',
        headers,
        body,
        redirect: 'manual',
      });
      jar.setFrom(res, new URL(url).hostname);
      return res;
    } catch (e) {
      lastErr = e;
      if (i < 2) await new Promise((r) => setTimeout(r, 1000 * (i + 1)));
    }
  }
  throw lastErr;
}

export { CHROME_UA, buildGoogleXhrHeaders };
