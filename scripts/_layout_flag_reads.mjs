/**
 * Load gstatic, capture layout JSON + which host getters fire before it.
 * Identify layout[5][3] 0 vs 1 inputs.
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
process.env.OPENCODE_JSDOM_ALLOW_GSTATIC = "1";
process.env.OPENCODE_BSC_LOAD_MS = "140";

const jar = new CookieJar();
const auth =
  OPENAUTH.authorizeBase + "fr" + Math.random().toString(36).slice(2);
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
  /<script\b[^>]*src=[^>]*>\s*<\/script>/gi,
  (full) => {
    if (/base-js/i.test(full)) return full.replace(/\bsrc=/i, "data-src=");
    return "";
  }
);

const { window: w } = await createFingerprintEnv({
  url: pageUrl,
  html: shell,
  userAgent: CHROME_UA,
  allowGstaticScripts: true,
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

const hits = [];
const reads = [];
const pushRead = (k) => {
  if (reads.length < 120) reads.push(k);
};

for (const k of [
  "outerWidth",
  "outerHeight",
  "innerWidth",
  "innerHeight",
  "devicePixelRatio",
  "screenX",
  "screenY",
  "screenLeft",
  "screenTop",
  "isSecureContext",
]) {
  try {
    const d = Object.getOwnPropertyDescriptor(w, k);
    if (d?.get) {
      Object.defineProperty(w, k, {
        configurable: true,
        enumerable: true,
        get() {
          pushRead(k);
          return d.get.call(this);
        },
      });
    }
  } catch {
    /* ignore */
  }
}
for (const k of [
  "width",
  "height",
  "availWidth",
  "availHeight",
  "availLeft",
  "availTop",
  "colorDepth",
  "pixelDepth",
]) {
  try {
    const d =
      Object.getOwnPropertyDescriptor(w.screen, k) ||
      Object.getOwnPropertyDescriptor(Object.getPrototypeOf(w.screen), k);
    if (d?.get) {
      const tgt = Object.getOwnPropertyDescriptor(w.screen, k)
        ? w.screen
        : Object.getPrototypeOf(w.screen);
      Object.defineProperty(tgt, k, {
        configurable: true,
        enumerable: true,
        get() {
          pushRead("screen." + k);
          return d.get.call(this);
        },
      });
    }
  } catch {
    /* ignore */
  }
}
for (const bar of [
  "menubar",
  "toolbar",
  "locationbar",
  "personalbar",
  "scrollbars",
  "statusbar",
]) {
  try {
    const b = w[bar];
    if (b) {
      const d = Object.getOwnPropertyDescriptor(b, "visible");
      if (d?.get) {
        Object.defineProperty(b, "visible", {
          configurable: true,
          get() {
            pushRead(bar + ".visible");
            return d.get.call(this);
          },
        });
      }
    }
  } catch {
    /* ignore */
  }
}
try {
  const oh = w.document.hasFocus;
  if (typeof oh === "function") {
    w.document.hasFocus = function () {
      pushRead("hasFocus");
      return oh.call(this);
    };
  }
} catch {
  /* ignore */
}

const ojs = w.JSON.stringify.bind(w.JSON);
w.JSON.stringify = function (v, ...a) {
  const s = ojs(v, ...a);
  if (s.startsWith("[9,") && hits.length < 6) {
    hits.push({ s: s.slice(0, 110), reads: [...reads] });
    reads.length = 0;
  }
  return s;
};

w._F_jsUrl = gstaticUrl;
if (!w._) w._ = {};
if (!w._.ia) w._.ia = {};
w._.ia._F_jsUrl = gstaticUrl;

const onU = () => {};
process.on("uncaughtException", onU);
process.on("unhandledRejection", onU);
const res = await ufetch(gstaticUrl, {
  dispatcher: getGlobalDispatcher(),
  headers: {
    "user-agent": CHROME_UA,
    referer: pageUrl,
    cookie: jar.header(pageUrl) || "",
  },
});
const bundle = await res.text();
try {
  w.eval(
    "try{this._F_jsUrl=" +
      JSON.stringify(gstaticUrl) +
      ";}catch(e){}\n" +
      bundle
  );
} catch (e) {
  console.log("eval", e.message);
}
await new Promise((r) => setTimeout(r, 500));

// mint a bit to trigger layout if not already
try {
  w.eval(pack.interpreter);
  const bg = w.botguard;
  const el = w.document.querySelector("#identifierId");
  if (el) {
    el.value = acc.email;
    el.setAttribute("data-initial-value", acc.email);
  }
  if (bg?.a) {
    bg.a(
      pack.program,
      () => {},
      true,
      undefined,
      () => {},
      [[], []],
      "",
      false,
      [() => {}, () => {}, () => {}, () => {}]
    );
  }
} catch {
  /* ignore */
}
await new Promise((r) => setTimeout(r, 2500));
process.off("uncaughtException", onU);
process.off("unhandledRejection", onU);

const flag = hits[0]
  ? Number((hits[0].s.match(/null,(\d+)\]/) || [])[1])
  : null;
const out = {
  flag,
  hits,
  und: {
    has: !!w._,
    keys: w._ ? Object.keys(w._).slice(0, 25) : null,
    hasX: !!w._?.x,
    xKeys: w._?.x ? Object.keys(w._.x).slice(0, 30) : null,
  },
  outer: [w.outerWidth, w.outerHeight],
  bars: {
    menu: w.menubar?.visible,
    tool: w.toolbar?.visible,
    loc: w.locationbar?.visible,
  },
  hasFocus: w.document.hasFocus?.(),
};
writeFileSync(S + "/layout_flag_reads.json", JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
