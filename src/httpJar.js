/**
 * Cookie jar + undici helpers for Google / OpenAuth pure HTTP.
 */
import {
  Agent,
  ProxyAgent,
  fetch as ufetch,
  setGlobalDispatcher,
  getGlobalDispatcher,
} from 'undici';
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

/** Default local Clash/V2Ray HTTP port used when no env proxy is set. */
export const DEFAULT_PROXY = 'http://127.0.0.1:7897';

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
    DEFAULT_PROXY;
  if (!raw || raw === '0' || raw === 'off') return null;
  return raw;
}

/**
 * Enrich undici TypeError("fetch failed") with cause code/message.
 * Electron GUI previously only showed "fetch failed" — useless for proxy debug.
 */
export function formatFetchError(err, url) {
  const parts = [];
  const msg = err?.message || String(err || 'fetch failed');
  parts.push(msg);
  const c = err?.cause;
  if (c) {
    if (c.code) parts.push(String(c.code));
    if (c.syscall) parts.push(String(c.syscall));
    if (c.address) parts.push(String(c.address) + (c.port != null ? ':' + c.port : ''));
    if (c.message && c.message !== msg) parts.push(String(c.message));
    if (Array.isArray(c.errors)) {
      for (const sub of c.errors.slice(0, 3)) {
        if (sub?.code) parts.push(String(sub.code));
        else if (sub?.message) parts.push(String(sub.message));
      }
    }
  }
  if (url) {
    try {
      parts.push(new URL(url).host);
    } catch {
      /* ignore */
    }
  }
  // de-dupe while preserving order
  const seen = new Set();
  const uniq = [];
  for (const p of parts) {
    const s = String(p).trim();
    if (!s || seen.has(s)) continue;
    seen.add(s);
    uniq.push(s);
  }
  return uniq.join(' · ');
}

/** Sticky dispatcher for jarFetch — avoid relying on undici global after long mint. */
let _activeDispatcher = null;
let _activeProxyKey = null;

function makeDispatcher(proxy) {
  if (!proxy) return new Agent({ connect: { timeout: 15_000 } });
  const uri = String(proxy).trim();
  if (!/^https?:\/\//i.test(uri)) {
    throw new Error('installProxy: proxy must be http(s) URL, got ' + uri.slice(0, 40));
  }
  try {
    // Keep-alive pool: login does many sequential Google hops; reuse TLS to proxy.
    // Larger connect timeout avoids mid-chain proxy blips that force full re-login.
    return new ProxyAgent({
      uri,
      requestTls: { rejectUnauthorized: true },
      connect: { timeout: 20_000 },
      connections: 64,
      pipelining: 1,
      keepAliveTimeout: 90_000,
      keepAliveMaxTimeout: 180_000,
    });
  } catch {
    return new ProxyAgent(uri);
  }
}

/**
 * Active undici dispatcher used by jarFetch/googleBatch.
 * Prefer this over getGlobalDispatcher() which can become destroyed.
 */
export function getActiveDispatcher() {
  if (_activeDispatcher) return _activeDispatcher;
  try {
    return getGlobalDispatcher();
  } catch {
    return undefined;
  }
}

/**
 * @param {string|null} proxy
 * @param {{ force?: boolean }} [opts] force=true rebuilds sticky agent even if key matches
 *   (long purecalc mint can leave a closed ProxyAgent referenced → unknown scheme)
 * @returns {import('undici').Dispatcher|null} previous dispatcher
 */
export function installProxy(proxy, opts = {}) {
  let prev = null;
  try {
    prev = getGlobalDispatcher();
  } catch {
    prev = null;
  }
  const key = proxy ? String(proxy).trim() : 'direct';
  const force = opts.force === true;
  // Reuse sticky dispatcher when proxy target unchanged — unless force rebuild
  if (!force && _activeDispatcher && _activeProxyKey === key) {
    try {
      setGlobalDispatcher(_activeDispatcher);
    } catch {
      /* ignore */
    }
    return prev;
  }
  // Create NEW agent first, then swap sticky pointer. Do NOT close the previous
  // agent synchronously — multi-try purecalc mint was force-rebuilding every
  // loop and closing the live ProxyAgent → post-TL "unknown scheme".
  // Old agents are closed after a delay so in-flight undici requests can finish.
  const old = _activeDispatcher;
  const next = makeDispatcher(proxy);
  _activeDispatcher = next;
  _activeProxyKey = key;
  try {
    setGlobalDispatcher(next);
  } catch {
    /* ignore */
  }
  if (old && old !== next) {
    setTimeout(() => {
      try {
        old.close?.();
      } catch {
        /* ignore */
      }
    }, 15_000);
  }
  return prev;
}

/**
 * Probe whether proxy is reachable (TCP-ish via HEAD to a known host through it).
 * Returns { ok, proxy, error? }.
 */
export async function probeProxy(proxy = resolveProxy()) {
  if (!proxy) return { ok: true, proxy: null, mode: 'direct' };
  // Probe on a private ProxyAgent — do NOT swap global dispatcher and restore
  // a possibly-closed prev (unknown scheme race under concurrent logins).
  let agent = null;
  try {
    const uri = String(proxy).trim();
    agent = new ProxyAgent({
      uri,
      requestTls: { rejectUnauthorized: true },
      connect: { timeout: 12_000 },
    });
    const res = await ufetch('https://auth.opencode.ai/', {
      method: 'HEAD',
      redirect: 'manual',
      headers: { 'user-agent': CHROME_UA },
      dispatcher: agent,
      signal: AbortSignal.timeout?.(12_000),
    });
    return { ok: true, proxy, mode: 'proxy', status: res.status };
  } catch (e) {
    return {
      ok: false,
      proxy,
      mode: 'proxy',
      error: formatFetchError(e, 'https://auth.opencode.ai/'),
    };
  } finally {
    try {
      await agent?.close?.();
    } catch {
      /* ignore */
    }
  }
}

/**
 * Install best available network path for protocol login.
 * - Prefer configured proxy when it works
 * - If default local proxy is dead and OPENCODE_PROXY_STRICT is not set,
 *   fall back to direct (no proxy) so GUI is not stuck on ECONNREFUSED
 *
 * @returns {Promise<{ proxy: string|null, mode: string, note?: string }>}
 */
export async function ensureNetworkDispatcher(opts = {}) {
  const strict =
    opts.strict === true ||
    process.env.OPENCODE_PROXY_STRICT === '1' ||
    process.env.OPENCODE_PROXY_STRICT === 'true';
  const want = opts.proxy !== undefined ? opts.proxy : resolveProxy();
  if (!want) {
    return { proxy: null, mode: 'direct' };
  }
  // Fast path (default): install proxy without HEAD probe (~200–800ms saved).
  // Probe only when OPENCODE_PROXY_PROBE=1 or strict mode needs reachability.
  const doProbe =
    opts.probe === true ||
    process.env.OPENCODE_PROXY_PROBE === '1' ||
    process.env.OPENCODE_PROXY_PROBE === 'true' ||
    strict;
  if (!doProbe) {
    installProxy(want);
    return { proxy: want, mode: 'proxy' };
  }
  const probe = await probeProxy(want);
  if (probe.ok) {
    installProxy(want);
    return { proxy: want, mode: 'proxy' };
  }
  // Only auto-fallback for the implicit default local proxy, not user-set proxies
  const isDefault =
    want === DEFAULT_PROXY &&
    !process.env.OPENCODE_PROXY &&
    !process.env.HTTPS_PROXY &&
    !process.env.HTTP_PROXY &&
    !process.env.https_proxy &&
    !process.env.http_proxy;
  if (!strict && isDefault) {
    installProxy(null);
    return {
      proxy: null,
      mode: 'direct-fallback',
      note:
        '默认代理 ' +
        want +
        ' 不可用 (' +
        (probe.error || 'fetch failed') +
        ')，已改直连。设置 OPENCODE_PROXY 或启动本地代理。',
    };
  }
  // Keep proxy installed (user asked for it) — errors will surface with cause
  installProxy(want);
  return {
    proxy: want,
    mode: 'proxy-unreachable',
    note: probe.error || 'proxy unreachable',
  };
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
    // undici auto-decompresses; gzip/br cuts multi-MB gaia HTML download time
    'accept-encoding': opts.acceptEncoding || 'gzip, deflate, br',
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
/**
 * Create a session-scoped undici dispatcher for one login run.
 * Prefer this over sticky global when multi-mint can race agent lifetime.
 * @param {string|null} [proxy]
 */
export function createSessionDispatcher(proxy = resolveProxy()) {
  return makeDispatcher(proxy || null);
}

export async function jarFetch(jar, url, opts = {}) {
  const method = opts.method || 'GET';
  const headers = buildJarFetchHeaders(url, opts, jar.header(url));

  // Default 2 retries (was 5): login is latency-sensitive; recover once then fail.
  // Override: OPENCODE_FETCH_RETRIES or opts.retries.
  const retries = Math.max(
    1,
    Number(
      opts.retries ??
        process.env.OPENCODE_FETCH_RETRIES ??
        2
    )
  );
  let lastErr;
  for (let i = 0; i < retries; i++) {
    try {
      const fetchOpts = {
        redirect: 'manual',
        method,
        headers,
        body: opts.body,
      };
      // Optional per-request timeout (undici AbortSignal)
      if (opts.timeoutMs && typeof AbortSignal !== 'undefined' && AbortSignal.timeout) {
        fetchOpts.signal = AbortSignal.timeout(opts.timeoutMs);
      }
      // Prefer explicit session dispatcher, then sticky, then install sticky.
      let d = opts.dispatcher || getActiveDispatcher();
      if (!d) {
        installProxy(resolveProxy());
        d = getActiveDispatcher();
      }
      if (d) fetchOpts.dispatcher = d;
      // Guard: undici throws opaque "unknown scheme" for non-http(s) URLs
      const abs = String(url || '');
      if (!/^https?:\/\//i.test(abs)) {
        throw new Error('jarFetch: invalid URL scheme · ' + abs.slice(0, 120));
      }
      const res = await ufetch(abs, fetchOpts);
      jar.setFrom(res, new URL(abs).hostname);
      return res;
    } catch (e) {
      lastErr = e;
      const detail = formatFetchError(e, url);
      // Recover from destroyed ProxyAgent / "unknown scheme" by reinstalling sticky
      // (session dispatcher is caller-owned — only rebuild sticky fallback).
      if (
        !opts.dispatcher &&
        /unknown scheme|client is destroyed|ECONNRESET|ECONNREFUSED|UND_ERR|fetch failed/i.test(
          detail
        )
      ) {
        try {
          installProxy(resolveProxy(), { force: true });
        } catch {
          /* ignore */
        }
      }
      if (i + 1 < retries) {
        // Short backoff: 50ms, 100ms (was 200/400/…) — proxy blips recover fast
        await new Promise((r) => setTimeout(r, 50 * (i + 1)));
      }
    }
  }
  const detail = formatFetchError(lastErr, url);
  const err = new Error(detail);
  err.cause = lastErr?.cause || lastErr;
  err.name = lastErr?.name || 'FetchError';
  throw err;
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
export async function googleBatch(jar, { url, dsh, body, referer, dispatcher }) {
  const headers = buildGoogleXhrHeaders({
    dsh,
    cookie: jar.header(url),
    referer: referer || 'https://accounts.google.com/',
  });
  // Accept-Encoding on XHR: undici decompresses; smaller MI/B4 payloads over proxy.
  if (!headers['Accept-Encoding'] && !headers['accept-encoding']) {
    headers['Accept-Encoding'] = 'gzip, deflate, br';
  }
  // buildGoogleXhrHeaders already sets Cookie; attach session/sticky dispatcher
  // (bare global after multi-mint purecalc → unknown scheme on B4/MI).
  // Retries: 2 default (was 5 × 200ms backoff — multi-second floor on blips).
  const maxTries = Math.max(
    1,
    Number(process.env.OPENCODE_BATCH_RETRIES || 2)
  );
  let lastErr;
  for (let i = 0; i < maxTries; i++) {
    try {
      let d = dispatcher || getActiveDispatcher();
      if (!d) {
        installProxy(resolveProxy());
        d = getActiveDispatcher();
      }
      const res = await ufetch(url, {
        method: 'POST',
        headers,
        body,
        redirect: 'manual',
        dispatcher: d,
      });
      jar.setFrom(res, new URL(url).hostname);
      return res;
    } catch (e) {
      lastErr = e;
      const detail = formatFetchError(e, url);
      if (
        !dispatcher &&
        /unknown scheme|client is destroyed|ECONNRESET|ECONNREFUSED|UND_ERR|fetch failed/i.test(
          detail
        )
      ) {
        try {
          installProxy(resolveProxy(), { force: true });
        } catch {
          /* ignore */
        }
      }
      if (i + 1 < maxTries) await new Promise((r) => setTimeout(r, 50 * (i + 1)));
    }
  }
  throw new Error(formatFetchError(lastErr, url));
}

export { CHROME_UA, buildGoogleXhrHeaders };
