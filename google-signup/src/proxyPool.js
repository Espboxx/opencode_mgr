/**
 * Proxy pool interface for multi-account signup.
 */

/**
 * @typedef {object} ProxySlot
 * @property {string} id
 * @property {string|null} url  http://host:port or null for direct
 */

export class SingleProxyPool {
  /**
   * @param {string|null} url
   */
  constructor(url) {
    this.url = url;
  }

  /** @returns {Promise<ProxySlot>} */
  async acquire() {
    return { id: 'single', url: this.url };
  }

  /** @param {ProxySlot} _slot */
  async release(_slot) {
    /* sticky single proxy */
  }
}

/**
 * Round-robin list of proxy URLs (one line each).
 */
export class RoundRobinProxyPool {
  /**
   * @param {string[]} urls
   */
  constructor(urls) {
    this.urls = urls.filter(Boolean);
    this.i = 0;
  }

  async acquire() {
    if (!this.urls.length) return { id: 'direct', url: null };
    const url = this.urls[this.i % this.urls.length];
    this.i++;
    return { id: 'rr-' + (this.i - 1), url };
  }

  async release() {
    /* no-op */
  }
}
