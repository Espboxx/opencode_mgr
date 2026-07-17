/**
 * HTTP layer for signup — reuses parent opencodego_mgr CookieJar + proxy undici.
 * Falls back to global fetch only if parent import fails (tests without monorepo).
 */

import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const parentSrc = join(__dirname, '..', '..', 'src');

let parent = null;
try {
  parent = await import(join(parentSrc, 'httpJar.js').replace(/\\/g, '/'));
} catch {
  try {
    // Windows path via file URL
    parent = await import(
      new URL('../../src/httpJar.js', import.meta.url).href
    );
  } catch {
    parent = null;
  }
}

export const hasParentHttp = !!parent;

export function CookieJar() {
  if (parent?.CookieJar) return new parent.CookieJar();
  return new SimpleJar();
}

export async function ensureNetwork(proxy) {
  if (parent?.ensureNetworkDispatcher) {
    return parent.ensureNetworkDispatcher({
      proxy: proxy === undefined ? parent.resolveProxy?.() : proxy,
    });
  }
  return { proxy: proxy ?? null, mode: proxy ? 'proxy' : 'direct' };
}

export function createDispatcher(proxy) {
  if (parent?.createSessionDispatcher) {
    return parent.createSessionDispatcher(proxy);
  }
  return null;
}

export function installProxy(proxy) {
  if (parent?.installProxy) return parent.installProxy(proxy);
}

/**
 * @param {object} jar
 * @param {string} url
 * @param {object} [opts]
 */
export async function jarFetch(jar, url, opts = {}) {
  if (parent?.jarFetch) {
    return parent.jarFetch(jar, url, {
      ...opts,
      dispatcher: opts.dispatcher,
      retries: opts.retries ?? 2,
    });
  }
  // minimal fallback
  const headers = {
    'user-agent':
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/150.0.0.0 Safari/537.36',
    accept:
      'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    ...(opts.headers || {}),
  };
  const cookie = jar.header?.(url);
  if (cookie) headers.cookie = cookie;
  const res = await fetch(url, {
    method: opts.method || 'GET',
    headers,
    body: opts.body,
    redirect: 'manual',
  });
  jar.setFrom?.(res, new URL(url).hostname);
  return res;
}

export function absUrl(base, loc) {
  if (parent?.absUrl) return parent.absUrl(base, loc);
  if (!loc) return null;
  return new URL(loc, base).href;
}

export function resolveProxy() {
  if (parent?.resolveProxy) {
    // Prefer signup-specific env
    if (process.env.GOOGLE_SIGNUP_PROXY)
      return process.env.GOOGLE_SIGNUP_PROXY;
    if (process.env.GOOGLE_SIGNUP_NO_PROXY === '1') return null;
    return parent.resolveProxy();
  }
  return process.env.GOOGLE_SIGNUP_PROXY || null;
}

/** Fallback jar when parent unavailable */
export class SimpleJar {
  constructor() {
    this.m = new Map();
  }
  setFrom(res, host) {
    let list = [];
    try {
      list = res.headers.getSetCookie?.() || [];
    } catch {
      list = [];
    }
    if (!list.length) {
      const single = res.headers.get('set-cookie');
      if (single) list = [single];
    }
    for (const raw of list) {
      const eq = raw.indexOf('=');
      if (eq < 0) continue;
      const name = raw.slice(0, eq);
      const value = raw.slice(eq + 1).split(';')[0];
      this.m.set(name + '\t' + host, { name, value, domain: host, path: '/' });
    }
  }
  header(url) {
    const host = new URL(url).hostname;
    const out = [];
    for (const c of this.m.values()) {
      if (host === c.domain || host.endsWith('.' + c.domain))
        out.push(c.name + '=' + c.value);
    }
    return out.join('; ');
  }
  entries() {
    return [...this.m.values()];
  }
}
