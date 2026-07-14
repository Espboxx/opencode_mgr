import { readFileSync, writeFileSync } from "node:fs";
import { CookieJar, resolveProxy, installProxy, jarFetch, absUrl } from "../src/httpJar.js";
import { extractBotguardPack } from "../src/botguardMint.js";
import { createFingerprintEnv, CHROME_UA, OPENAUTH } from "../src/env.js";
import { parseAccounts } from "../src/accountParser.js";

const S = "C:/Users/93715/AppData/Local/Temp/grok-goal-449fced5b757/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
installProxy(resolveProxy());
const jar = new CookieJar();
const auth = OPENAUTH.authorizeBase + "pf" + Math.random().toString(36).slice(2);
let r = await jarFetch(jar, auth);
r = await jarFetch(jar, OPENAUTH.googleAuthorize, { referer: auth });
let loc = absUrl(OPENAUTH.googleAuthorize, r.headers.get("location"));
r = await jarFetch(jar, loc);
loc = absUrl(loc, r.headers.get("location"));
let pageUrl = loc;
while (loc && r.status >= 300 && r.status < 400) {
  pageUrl = loc; r = await jarFetch(jar, loc);
  const n = absUrl(loc, r.headers.get("location")); if (!n) break; loc = n;
}
const html = await r.text(); pageUrl = loc || pageUrl;
const pack = extractBotguardPack(html);
const shell = html.replace(
  /<script\b([^>]*)\bsrc\s*=\s*(["'])([^"']*)\2([^>]*)>\s*<\/script>/gi,
  (full, pre, q, src, post) => {
    const attrs = String(pre) + String(post);
    if (/\bid\s*=\s*["']base-js["']/i.test(attrs)) {
      return "<script" + pre + ' id="base-js" data-src=' + q + src + q + post + "></script>";
    }
    return "";
  }
);
const { window: w } = await createFingerprintEnv({ url: pageUrl, html: shell, userAgent: CHROME_UA });
for (const part of (jar.header(pageUrl) || "").split(";")) {
  const t = part.trim();
  if (t) try { w.document.cookie = t + "; path=/"; } catch {}
}

let n = 0;
const stacks = [];
const keys = {};
const d = Object.getOwnPropertyDescriptor(w, "performance");
const base = d?.get ? d.get.bind(w) : () => w.performance;
if (d?.get) {
  Object.defineProperty(w, "performance", {
    configurable: true,
    enumerable: true,
    get() {
      n++;
      if (stacks.length < 6) {
        try { throw new Error("p"); } catch (e) {
          stacks.push(String(e.stack || "").split("\n").slice(1, 8).map((l) => l.trim()));
        }
      }
      const p = base();
      // also count property access on performance object
      return p;
    },
  });
}

// also count keys on performance
const perf = w.performance;
const proxy = new Proxy(perf, {
  get(t, k) {
    const ks = String(k);
    keys[ks] = (keys[ks] || 0) + 1;
    const v = Reflect.get(t, k);
    return typeof v === "function" ? v.bind(t) : v;
  },
  ownKeys(t) {
    keys["[[ownKeys]]"] = (keys["[[ownKeys]]"] || 0) + 1;
    return Reflect.ownKeys(t);
  },
  getOwnPropertyDescriptor(t, k) {
    keys["[[getOwnPropertyDescriptor]]:" + String(k)] = (keys["[[getOwnPropertyDescriptor]]:" + String(k)] || 0) + 1;
    return Reflect.getOwnPropertyDescriptor(t, k);
  },
});
// re-bind get to return proxy
Object.defineProperty(w, "performance", {
  configurable: true,
  enumerable: true,
  get() {
    n++;
    return proxy;
  },
});

w.eval(pack.interpreter);
const bg = w.botguard;
const el = w.document.querySelector("#identifierId");
if (el) { el.value = acc.email; el.setAttribute("data-initial-value", acc.email); }
const empty = [() => {}, () => {}, () => {}, () => {}];
let fCalled = false;
const callF = () => {
  if (fCalled || typeof bg.f !== "function") return;
  try { bg.f(() => {}); fCalled = true; } catch {}
};
const ap = w.Array.prototype.push;
w.Array.prototype.push = function (...args) {
  const r = ap.apply(this, args);
  if (args[0] === 15) { Promise.resolve().then(callF); setTimeout(callF, 0); }
  return r;
};
for (const ms of [40, 100, 200]) setTimeout(callF, ms);

const tok = await new Promise((resolve) => {
  const t = setTimeout(() => resolve(null), 14000);
  let snap = null;
  bg.a(pack.program, (s) => { snap = s; }, true, undefined, () => {}, [[], []], "", false, empty);
  setTimeout(() => {
    if (typeof snap === "function") snap((t2) => { clearTimeout(t); resolve(String(t2)); }, [null, null, null, null]);
    else { clearTimeout(t); resolve(null); }
  }, 5500);
});

const top = Object.entries(keys).sort((a, b) => b[1] - a[1]).slice(0, 25);
const out = { n, top, stacks, AAAA: !!tok?.includes("AAAA"), len: tok?.length };
writeFileSync(S + "/perf_access_probe.json", JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
