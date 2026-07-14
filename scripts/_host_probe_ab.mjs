/**
 * Broad host API probe on jsdom — mirror chrome-devtools hit list.
 * Chrome live (this session): performance.now 19 (may be wrap-inflated),
 * createElement 7, Math.random 5, Date.now 3, getElementById 3, atob 2,
 * devicePixelRatio 1, chrome.csi 1, getEntriesByType 1, outer/inner 1 each.
 */
import { readFileSync, writeFileSync } from "node:fs";
import {
  CookieJar,
  resolveProxy,
  installProxy,
  jarFetch,
  absUrl,
  batchUrl,
  batchBody,
  googleBatch,
} from "../src/httpJar.js";
import { extractBotguardPack, extractWizContext } from "../src/botguardMint.js";
import {
  createFingerprintEnv,
  CHROME_UA,
  OPENAUTH,
  RPC,
} from "../src/env.js";
import {
  assertMiAcceptsToken,
  buildMi613eParams,
} from "../src/protocolLoginZero.js";
import { parseAccounts } from "../src/accountParser.js";

const S =
  "C:/Users/93715/AppData/Local/Temp/grok-goal-9fa9d0f211cd/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
installProxy(resolveProxy());

const jar = new CookieJar();
const authUrl =
  OPENAUTH.authorizeBase + "thb" + Math.random().toString(36).slice(2);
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
const wiz = extractWizContext(html, pageUrl);
const shell = html.replace(
  /<script\b([^>]*)\bsrc\s*=\s*(["'])([^"']*)\2([^>]*)>\s*<\/script>/gi,
  (full, pre, q, src, post) => {
    const attrs = String(pre) + String(post);
    if (/\bid\s*=\s*["']base-js["']/i.test(attrs)) return full;
    return "";
  }
);

const { window: w } = await createFingerprintEnv({
  url: pageUrl,
  html: shell,
  userAgent: CHROME_UA,
});
for (const part of (jar.header(pageUrl) || "").split(";")) {
  const t = part.trim();
  if (t)
    try {
      w.document.cookie = t + "; path=/";
    } catch {}
}
Object.defineProperty(w, "outerWidth", { configurable: true, get: () => 1540 });
Object.defineProperty(w, "outerHeight", { configurable: true, get: () => 1054 });
Object.defineProperty(w, "innerWidth", { configurable: true, get: () => 1525 });
Object.defineProperty(w, "innerHeight", { configurable: true, get: () => 904 });

const hits = Object.create(null);
const touch = (n) => {
  hits[n] = (hits[n] || 0) + 1;
};
const wrapFn = (obj, key, label) => {
  try {
    const o = obj[key];
    if (typeof o !== "function") return false;
    obj[key] = function (...a) {
      touch(label || key);
      return o.apply(this, a);
    };
    return true;
  } catch {
    return false;
  }
};
const wrapGet = (obj, key, label) => {
  try {
    const d = Object.getOwnPropertyDescriptor(obj, key);
    if (!d?.get) return false;
    const g = d.get.bind(obj);
    Object.defineProperty(obj, key, {
      configurable: true,
      enumerable: d.enumerable,
      get() {
        touch(label || key);
        return g();
      },
    });
    return true;
  } catch {
    return false;
  }
};

wrapFn(w.Date, "now", "Date.now");
wrapFn(w.performance, "now", "performance.now");
wrapFn(w.performance, "getEntriesByType", "getEntriesByType");
wrapFn(w.crypto, "getRandomValues", "grv");
wrapFn(w.Math, "random", "Math.random");
wrapFn(w.document, "createElement", "createElement");
wrapFn(w.document, "getElementById", "getElementById");
wrapFn(w, "atob", "atob");
wrapFn(w, "btoa", "btoa");
wrapGet(w, "outerWidth", "outerWidth");
wrapGet(w, "outerHeight", "outerHeight");
wrapGet(w, "innerWidth", "innerWidth");
wrapGet(w, "innerHeight", "innerHeight");
wrapGet(w, "devicePixelRatio", "devicePixelRatio");
try {
  wrapFn(w.chrome, "csi", "chrome.csi");
} catch {}
try {
  wrapFn(w.chrome, "loadTimes", "chrome.loadTimes");
} catch {}
try {
  if (w.crypto?.subtle) {
    for (const k of [
      "digest",
      "encrypt",
      "sign",
      "importKey",
      "exportKey",
      "generateKey",
    ]) {
      wrapFn(w.crypto.subtle, k, "subtle." + k);
    }
  }
} catch {}

// reset after install
for (const k of Object.keys(hits)) delete hits[k];

w.eval(pack.interpreter);
const bg = w.botguard;
let el = w.document.querySelector("#identifierId");
if (!el) {
  el = w.document.createElement("input");
  el.id = "identifierId";
  w.document.body.appendChild(el);
}
el.value = acc.email;
el.setAttribute("data-initial-value", acc.email);
for (const k of Object.keys(hits)) delete hits[k];

const emptyFns = [() => {}, () => {}, () => {}, () => {}];
const jTok = await new Promise((resolve) => {
  const t = setTimeout(() => resolve(null), 16000);
  let snap = null;
  try {
    bg.a(
      pack.program,
      (s) => {
        snap = s;
      },
      true,
      undefined,
      () => {},
      [[], []],
      "",
      false,
      emptyFns
    );
  } catch (e) {
    clearTimeout(t);
    return resolve("ERR:" + e.message);
  }
  setTimeout(() => {
    if (typeof snap === "function") {
      snap((t2) => {
        clearTimeout(t);
        resolve(String(t2));
      }, [null, null, null, null]);
    } else {
      clearTimeout(t);
      resolve(null);
    }
  }, 5500);
});

const p = buildMi613eParams({ email: acc.email, bgToken: jTok, wiz });
const url = batchUrl({
  rpcids: RPC.email,
  sourcePath: RPC.sourceIdentifier,
  fSid: wiz.fSid,
  bl: wiz.bl,
  dsh: wiz.dsh,
  hl: "zh-CN",
});
const body = batchBody(RPC.email, p, wiz.at);
const res = await googleBatch(jar, {
  url,
  dsh: wiz.dsh,
  body,
  referer: pageUrl,
});
const mi = { status: res.status, ...assertMiAcceptsToken(await res.text()) };

const chromeHits = {
  "performance.now": 19,
  createElement: 7,
  "Math.random": 5,
  "Date.now": 3,
  getElementById: 3,
  atob: 2,
  devicePixelRatio: 1,
  "chrome.csi": 1,
  getEntriesByType: 1,
  outerWidth: 1,
  outerHeight: 1,
  innerWidth: 1,
  innerHeight: 1,
};

const hitList = Object.entries(hits).sort((a, b) => b[1] - a[1]);
const delta = {};
for (const [k, v] of Object.entries(chromeHits)) {
  const jv = hits[k] || 0;
  if (jv !== v) delta[k] = { chrome: v, jsdom: jv };
}
for (const [k, v] of hitList) {
  if (!(k in chromeHits)) delta["EXTRA_" + k] = { chrome: 0, jsdom: v };
}

const out = {
  mi,
  bang: jTok?.startsWith?.("!"),
  hitList,
  chromeHits,
  delta,
  programHead: pack.program.slice(0, 40),
};
writeFileSync(S + "/host_probe_ab.json", JSON.stringify(out, null, 2));
console.log(JSON.stringify({ mi, hitList, delta }, null, 2));
