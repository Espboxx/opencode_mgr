/**
 * Minimal HTTP helpers for the signup skeleton.
 * Later: import parent ../src/httpJar.js for production CookieJar/proxy.
 */

/** @typedef {{ name: string, value: string, domain: string, path: string }} Cookie */

export class SimpleJar {
  constructor() {
    /** @type {Map<string, Cookie>} */
    this.m = new Map();
  }

  /**
   * @param {Response} res
   * @param {string} host
   */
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
      const parts = raw.split(';').map((s) => s.trim());
      const eq = parts[0].indexOf('=');
      if (eq < 0) continue;
      const name = parts[0].slice(0, eq);
      const value = parts[0].slice(eq + 1);
      const key = name + '\t' + host;
      this.m.set(key, {
        name,
        value,
        domain: host,
        path: '/',
      });
    }
  }

  header(url) {
    const host = new URL(url).hostname;
    const out = [];
    for (const c of this.m.values()) {
      if (host === c.domain || host.endsWith('.' + c.domain)) {
        out.push(c.name + '=' + c.value);
      }
    }
    return out.join('; ');
  }

  entries() {
    return [...this.m.values()];
  }
}

/**
 * @param {SimpleJar} jar
 * @param {string} url
 * @param {RequestInit & { proxy?: string|null }} [opts]
 */
export async function jarFetch(jar, url, opts = {}) {
  const headers = {
    'user-agent':
      opts.headers?.['user-agent'] ||
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/150.0.0.0 Safari/537.36',
    accept:
      opts.headers?.accept ||
      'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    'accept-language': 'en-US,en;q=0.9',
    ...(opts.headers || {}),
  };
  const cookie = jar.header(url);
  if (cookie) headers.cookie = cookie;

  // Node 18+ global fetch. Proxy: leave to parent httpJar / undici later.
  const res = await fetch(url, {
    method: opts.method || 'GET',
    headers,
    body: opts.body,
    redirect: 'manual',
  });
  jar.setFrom(res, new URL(url).hostname);
  return res;
}

export function absUrl(base, loc) {
  if (!loc) return null;
  return new URL(loc, base).href;
}
