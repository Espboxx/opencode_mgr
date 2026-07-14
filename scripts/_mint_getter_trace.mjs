/**
 * Hook deeper: property getters BotGuard hits during mint + Error stack samples.
 */
import { readFileSync, writeFileSync } from "node:fs";
import {
  CookieJar, resolveProxy, installProxy, jarFetch, absUrl,
} from "../src/httpJar.js";
import { extractBotguardPack } from "../src/botguardMint.js";
import { createFingerprintEnv, OPENAUTH } from "../src/env.js";
import { parseAccounts } from "../src/accountParser.js";

const SCRATCH =
  "C:/Users/93715/AppData/Local/Temp/grok-goal-67a1457cd9bc/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
installProxy(resolveProxy());
const jar = new CookieJar();
const authUrl = OPENAUTH.authorizeBase + "ma" + Math.random().toString(36).slice(2);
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

const { window: w } = await createFingerprintEnv({
  url: pageUrl,
  html: html.replace(/<script\b([^>]*)\bsrc\s*=\s*(["'])[^"']*\2([^>]*)>\s*<\/script>/gi, ""),
});
const log = [];
const counts = Object.create(null);
const hit = (k, v) => {
  counts[k] = (counts[k] || 0) + 1;
  if (log.length < 500) log.push({ k, v: v === undefined ? undefined : String(v).slice(0, 120) });
};

// wrap key getters
function wrapGet(obj, key, label) {
  try {
    const d = Object.getOwnPropertyDescriptor(obj, key);
    if (!d) return;
    if (d.get) {
      const og = d.get;
      Object.defineProperty(obj, key, {
        configurable: true,
        enumerable: d.enumerable,
        get() {
          const v = og.call(this);
          hit(label || key, typeof v === "object" ? (v && v.length) : v);
          return v;
        },
      });
    }
  } catch (e) {
    hit("wrapErr:" + key, e.message);
  }
}

const nav = w.navigator;
for (const k of [
  "userAgent",
  "platform",
  "language",
  "languages",
  "hardwareConcurrency",
  "deviceMemory",
  "maxTouchPoints",
  "webdriver",
  "plugins",
  "mimeTypes",
  "vendor",
  "userAgentData",
  "connection",
  "cookieEnabled",
  "pdfViewerEnabled",
]) {
  wrapGet(nav, k, "nav." + k);
}
for (const k of ["width", "height", "availWidth", "availHeight", "colorDepth", "pixelDepth", "orientation"]) {
  wrapGet(w.screen, k, "screen." + k);
}
for (const k of [
  "innerWidth",
  "innerHeight",
  "outerWidth",
  "outerHeight",
  "devicePixelRatio",
  "isSecureContext",
  "crossOriginIsolated",
  "SharedArrayBuffer",
]) {
  wrapGet(w, k, "win." + k);
}

// performance.now
try {
  const op = w.performance.now.bind(w.performance);
  w.performance.now = function () {
    const v = op();
    hit("perf.now", v);
    return v;
  };
} catch {}

// Math.random
try {
  const om = w.Math.random.bind(w.Math);
  w.Math.random = function () {
    const v = om();
    hit("Math.random", v);
    return v;
  };
} catch {}

// Function.toString
const fts = Function.prototype.toString;
Function.prototype.toString = function () {
  hit("Function.toString", this.name || "");
  return fts.call(this);
};

// Error construction
const OE = w.Error;
w.Error = function (...a) {
  const e = new OE(...a);
  hit("new Error", e.stack?.slice(0, 80));
  return e;
};
w.Error.prototype = OE.prototype;

// Date.now
const od = w.Date.now;
w.Date.now = function () {
  const v = od();
  hit("Date.now", v);
  return v;
};

if (pack.cookie) {
  for (const part of pack.cookie.split(";")) {
    const t = part.trim();
    if (t) try { w.document.cookie = t + "; path=/"; } catch {}
  }
}
let id = w.document.querySelector("#identifierId");
if (!id) {
  id = w.document.createElement("input");
  id.id = "identifierId";
  w.document.body.appendChild(id);
}
id.value = acc.email;
id.setAttribute("data-initial-value", acc.email);
w.eval(pack.interpreter);
const bg = w.botguard;
const token = await new Promise((resolve) => {
  let done = false;
  const t = setTimeout(() => resolve(null), 18000);
  let asyncSnap = null;
  const ret = bg.a(
    pack.program,
    (s) => {
      if (typeof s === "function") asyncSnap = s;
    },
    true,
    undefined,
    () => {},
    [[], []],
    "",
    false,
    [() => {}, () => {}, () => {}, () => {}]
  );
  setTimeout(() => {
    if (typeof asyncSnap === "function") {
      asyncSnap((tok) => {
        if (!done) {
          done = true;
          clearTimeout(t);
          resolve(String(tok));
        }
      }, [null, null, null, null]);
    }
    try {
      if (Array.isArray(ret) && typeof ret[0] === "function") {
        const s = ret[0](() => {});
        if (typeof s === "string" && s.startsWith("!") && !done) {
          done = true;
          clearTimeout(t);
          resolve(s);
        }
      }
    } catch {}
  }, 4000);
});

writeFileSync(
  SCRATCH + "/mint_getter_trace.json",
  JSON.stringify({ tokenLen: token?.length, bang: !!token?.startsWith("!"), counts, log: log.slice(0, 200) }, null, 2)
);
console.log(JSON.stringify({ tokenLen: token?.length, counts }, null, 2));
