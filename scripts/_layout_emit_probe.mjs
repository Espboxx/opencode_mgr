/**
 * After gstatic eval: inventory layout emitters + JSON.stringify [9,...] hits.
 */
import { readFileSync, writeFileSync } from "node:fs";
import {
  CookieJar,
  resolveProxy,
  installProxy,
  jarFetch,
  absUrl,
} from "../src/httpJar.js";
import {
  extractBotguardPack,
  extractAccountsSignInUiScriptUrl,
} from "../src/botguardMint.js";
import {
  createFingerprintEnv,
  CHROME_UA,
  OPENAUTH,
} from "../src/env.js";
import { parseAccounts } from "../src/accountParser.js";
import { fetch as ufetch, getGlobalDispatcher } from "undici";

const S =
  process.env.OPENCODE_SCRATCH ||
  "C:/Users/93715/AppData/Local/Temp/grok-goal-449fced5b757/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
installProxy(resolveProxy());

const jar = new CookieJar();
const auth =
  OPENAUTH.authorizeBase + "lx" + Math.random().toString(36).slice(2);
let r = await jarFetch(jar, auth);
r = await jarFetch(jar, OPENAUTH.googleAuthorize, { referer: auth });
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
const gstaticUrl = extractAccountsSignInUiScriptUrl(html);

const shell = html.replace(
  /<script\b([^>]*)\bsrc\s*=\s*(["'])([^"']*)\2([^>]*)>\s*<\/script>/gi,
  (full, pre, q, src, post) => {
    const attrs = String(pre) + String(post);
    if (/\bid\s*=\s*["']base-js["']/i.test(attrs)) {
      return (
        "<script" +
        pre +
        ' id="base-js" data-src=' +
        q +
        src +
        q +
        post +
        "></script>"
      );
    }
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
    } catch {
      /* ignore */
    }
}

const layouts = [];
const ojs = w.JSON.stringify.bind(w.JSON);
w.JSON.stringify = function (v, ...a) {
  const s = ojs(v, ...a);
  if (
    s.startsWith("[9,") ||
    s.includes("2160") ||
    s.includes("browserinfo") ||
    s.includes("f.mt")
  ) {
    if (layouts.length < 20) layouts.push(s.slice(0, 140));
  }
  return s;
};

w._F_jsUrl = gstaticUrl;
if (!w._) w._ = {};
if (!w._.ia) w._.ia = {};
w._.ia._F_jsUrl = gstaticUrl;

const res = await ufetch(gstaticUrl, {
  dispatcher: getGlobalDispatcher(),
  headers: {
    "user-agent": CHROME_UA,
    referer: pageUrl,
    cookie: jar.header(pageUrl) || "",
  },
});
const bundle = await res.text();
let gErr = null;
const onU = () => {};
process.on("uncaughtException", onU);
process.on("unhandledRejection", onU);
try {
  w.eval(
    "try{this._F_jsUrl=" +
      JSON.stringify(gstaticUrl) +
      ";}catch(e){}\n" +
      bundle
  );
} catch (e) {
  gErr = String(e.message || e).slice(0, 120);
}
process.off("uncaughtException", onU);
process.off("unhandledRejection", onU);

// settle gstatic timers a bit
await new Promise((r) => setTimeout(r, 500));

const has = {
  underscore: typeof w._,
  x: typeof w._?.x,
  Fe: typeof w._?.x?.Fe,
  botguard: typeof w.botguard,
  layoutsAfterGstatic: layouts.length,
};
let xKeys = null;
try {
  if (w._?.x) xKeys = Object.keys(w._.x).slice(0, 50);
} catch {
  /* ignore */
}
let feOut = null;
try {
  if (typeof w._?.x?.Fe === "function") {
    feOut = { type: "fn", srcLen: String(w._.x.Fe).length };
    try {
      const r = w._.x.Fe();
      feOut.result = String(r).slice(0, 100);
    } catch (e) {
      feOut.callErr = String(e.message || e).slice(0, 100);
    }
  }
} catch (e) {
  feOut = { err: String(e.message || e).slice(0, 100) };
}

// also try common chrome layout builders
const tryKeys = ["Fe", "Ge", "He", "Ie", "Je", "layout", "bg", "streamz"];
const found = {};
try {
  if (w._?.x) {
    for (const k of Object.keys(w._.x)) {
      if (tryKeys.some((t) => k.includes(t)) || k.length <= 3) {
        found[k] = typeof w._.x[k];
      }
    }
  }
} catch {
  /* ignore */
}

w.eval(pack.interpreter);
const bg = w.botguard;
const el = w.document.querySelector("#identifierId");
if (el) {
  el.value = acc.email;
  el.setAttribute("data-initial-value", acc.email);
}
const empty = [() => {}, () => {}, () => {}, () => {}];
let fCalled = false;
const callF = () => {
  if (fCalled || typeof bg.f !== "function") return;
  try {
    bg.f(() => {});
    fCalled = true;
  } catch {
    /* ignore */
  }
};
const ap = w.Array.prototype.push;
w.Array.prototype.push = function (...args) {
  const r = ap.apply(this, args);
  if (args[0] === 15) {
    Promise.resolve().then(callF);
    setTimeout(callF, 0);
  }
  return r;
};
for (const ms of [40, 100, 200]) setTimeout(callF, ms);

const tok = await new Promise((resolve) => {
  const t = setTimeout(() => resolve(null), 14000);
  let snap = null;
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
    empty
  );
  setTimeout(() => {
    if (typeof snap === "function") {
      snap(
        (t2) => {
          clearTimeout(t);
          resolve(String(t2));
        },
        [null, null, null, null]
      );
    } else {
      clearTimeout(t);
      resolve(null);
    }
  }, 5500);
});

const out = {
  gErr,
  gstaticLen: bundle.length,
  has,
  xKeys,
  found,
  feOut,
  layouts,
  AAAA: !!tok?.includes("AAAA"),
  len: tok?.length,
  underscoreKeys: w._ ? Object.keys(w._).slice(0, 40) : null,
};
writeFileSync(S + "/layout_emit_probe.json", JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
