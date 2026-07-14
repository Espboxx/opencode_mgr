/**
 * During jsdom mint, count EVERY access to navigator.userAgent via Proxy on navigator.
 * Also verify Client Hints / UA high entropy.
 */
import { createFingerprintEnv, CHROME_UA } from "../src/env.js";
import { extractBotguardPack } from "../src/botguardMint.js";
import { CookieJar, resolveProxy, installProxy, jarFetch, absUrl } from "../src/httpJar.js";
import { OPENAUTH } from "../src/env.js";
import { readFileSync } from "node:fs";
import { parseAccounts } from "../src/accountParser.js";

installProxy(resolveProxy());
const jar = new CookieJar();
const authUrl = OPENAUTH.authorizeBase + "ua" + Math.random().toString(36).slice(2);
let r = await jarFetch(jar, authUrl);
r = await jarFetch(jar, OPENAUTH.googleAuthorize, { referer: authUrl });
let loc = absUrl(OPENAUTH.googleAuthorize, r.headers.get("location"));
r = await jarFetch(jar, loc);
loc = absUrl(loc, r.headers.get("location"));
let pageUrl = loc;
while (loc && r.status >= 300 && r.status < 400) {
  pageUrl = loc;
  r = await jarFetch(jar, loc);
  const n = absUrl(loc, r.headers.get("location"));
  if (!n) break;
  loc = n;
}
const html = await r.text();
pageUrl = loc || pageUrl;
const pack = extractBotguardPack(html);
const { window: w } = await createFingerprintEnv({ url: pageUrl });

// Instrument after fingerprint
const counts = {};
const bump = (k) => { counts[k] = (counts[k] || 0) + 1; };
const nav = w.navigator;
for (const key of ["userAgent", "appVersion", "platform", "vendor", "language", "languages", "webdriver", "hardwareConcurrency", "deviceMemory", "maxTouchPoints", "userAgentData", "plugins", "mimeTypes"]) {
  try {
    const d = Object.getOwnPropertyDescriptor(nav, key);
    if (d && d.get) {
      Object.defineProperty(nav, key, {
        configurable: true,
        enumerable: true,
        get() {
          bump("nav." + key);
          return d.get.call(this);
        },
      });
    } else if (d && "value" in d) {
      let v = d.value;
      Object.defineProperty(nav, key, {
        configurable: true,
        enumerable: true,
        get() {
          bump("nav." + key);
          return v;
        },
      });
    }
  } catch (e) {
    counts["err." + key] = e.message;
  }
}

// also proxy document.cookie
try {
  const cd = Object.getOwnPropertyDescriptor(w.Document.prototype, "cookie") ||
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(w.document), "cookie");
  if (cd?.get) {
    Object.defineProperty(w.document, "cookie", {
      configurable: true,
      enumerable: true,
      get() { bump("doc.cookie"); return cd.get.call(this); },
      set(v) { bump("doc.cookie.set"); return cd.set.call(this, v); },
    });
  }
} catch {}

w.eval(pack.interpreter);
const el = w.document.createElement("input");
el.id = "identifierId";
el.type = "text";
w.document.body.appendChild(el);
el.value = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0].email;
el.setAttribute("data-initial-value", el.value);

const token = await new Promise((resolve) => {
  const t = setTimeout(() => resolve(null), 16000);
  let snap = null;
  w.botguard.a(
    pack.program,
    (s) => { if (typeof s === "function") snap = s; },
    true,
    undefined,
    () => {},
    [[], []],
    "",
    false,
    [() => {}, () => {}, () => {}, () => {}]
  );
  setTimeout(() => {
    if (typeof snap === "function") {
      snap((tok) => { clearTimeout(t); resolve(tok); }, [null, null, null, null]);
    } else {
      clearTimeout(t);
      resolve(null);
    }
  }, 4000);
});

console.log(JSON.stringify({
  counts,
  bang: !!(token && String(token).startsWith("!") && token.length > 800),
  tokenLen: token?.length,
  ua: w.navigator.userAgent.slice(0, 60),
  match: w.navigator.userAgent === CHROME_UA,
}, null, 2));
