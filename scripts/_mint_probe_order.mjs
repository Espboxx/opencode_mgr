/**
 * During mint, record FIRST 50 distinct property gets on window/navigator
 * that BotGuard touches — chrome vs jsdom — find earliest divergence.
 */
import { readFileSync, writeFileSync } from "node:fs";
import puppeteer from "puppeteer";
import {
  CookieJar, resolveProxy, installProxy, jarFetch, absUrl,
} from "../src/httpJar.js";
import { extractBotguardPack } from "../src/botguardMint.js";
import { createFingerprintEnv, OPENAUTH, CHROME_UA } from "../src/env.js";
import { parseAccounts } from "../src/accountParser.js";

const SCRATCH =
  "C:/Users/93715/AppData/Local/Temp/grok-goal-67a1457cd9bc/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
installProxy(resolveProxy());

// ===== CHROME =====
const browser = await puppeteer.launch({
  headless: "new",
  args: ["--disable-blink-features=AutomationControlled", "--proxy-server=http://127.0.0.1:7897"],
});
const page = await browser.newPage();
await page.setUserAgent(CHROME_UA);
const authUrl = OPENAUTH.authorizeBase + "dv" + Math.random().toString(36).slice(2);
await page.goto(authUrl, { waitUntil: "networkidle2", timeout: 60000 });
const gl = await page.waitForSelector('a[href*="/google/authorize"]', { timeout: 10000 });
await Promise.all([
  page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: 60000 }).catch(() => {}),
  gl.click(),
]);
await page.waitForSelector("#identifierId", { timeout: 30000 });
await page.waitForFunction(() => window.botguard?.a, { timeout: 30000 });
await page.type("#identifierId", acc.email, { delay: 10 });
await new Promise((r) => setTimeout(r, 600));

const chrome = await page.evaluate(async () => {
  const log = [];
  const seen = new Set();
  const push = (k) => {
    if (seen.has(k)) return;
    if (log.length >= 80) return;
    seen.add(k);
    log.push(k);
  };

  // Instrument critical getters ONCE
  const wrap = (obj, prop, label) => {
    try {
      let o = obj;
      let d = null;
      while (o && !d) {
        d = Object.getOwnPropertyDescriptor(o, prop);
        if (!d) o = Object.getPrototypeOf(o);
      }
      if (!d?.get) return;
      const g = d.get;
      Object.defineProperty(o === obj ? obj : o, prop, {
        configurable: true,
        enumerable: d.enumerable,
        get() {
          push(label || prop);
          return g.call(this);
        },
      });
    } catch {}
  };

  wrap(navigator, "userAgent", "nav.userAgent");
  wrap(navigator, "webdriver", "nav.webdriver");
  wrap(navigator, "hardwareConcurrency", "nav.hw");
  wrap(navigator, "languages", "nav.languages");
  wrap(navigator, "plugins", "nav.plugins");
  wrap(navigator, "mimeTypes", "nav.mimeTypes");
  wrap(navigator, "platform", "nav.platform");
  wrap(navigator, "vendor", "nav.vendor");
  wrap(navigator, "maxTouchPoints", "nav.mtp");
  wrap(navigator, "deviceMemory", "nav.dm");
  wrap(navigator, "connection", "nav.connection");
  wrap(navigator, "mediaDevices", "nav.mediaDevices");
  wrap(navigator, "userAgentData", "nav.uad");
  wrap(screen, "width", "scr.width");
  wrap(screen, "height", "scr.height");
  wrap(screen, "colorDepth", "scr.cd");
  wrap(window, "devicePixelRatio", "win.dpr");
  wrap(window, "outerWidth", "win.ow");
  wrap(window, "innerWidth", "win.iw");
  wrap(window, "chrome", "win.chrome");
  wrap(document, "hidden", "doc.hidden");
  wrap(document, "visibilityState", "doc.vis");

  const ogc = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (t, ...r) {
    push("canvas.getContext:" + t);
    return ogc.call(this, t, ...r);
  };

  const otd = HTMLCanvasElement.prototype.toDataURL;
  HTMLCanvasElement.prototype.toDataURL = function (...a) {
    push("canvas.toDataURL");
    return otd.apply(this, a);
  };

  let ftsN = 0;
  const oft = Function.prototype.toString;
  Function.prototype.toString = function () {
    ftsN++;
    if (ftsN <= 15) {
      try {
        const s = oft.call(this);
        push("fts:" + (this.name || "?") + ":" + (s.includes("[native code]") ? "native" : "src"));
      } catch {
        push("fts:err");
      }
    }
    return oft.call(this);
  };

  const html = document.documentElement.innerHTML;
  const start = html.indexOf("key: 'ds:4'");
  const chunk = html.slice(start, start + 250000);
  const dataPart = chunk.slice(chunk.indexOf("data:") + 5);
  const data = new Function(
    "return (" + dataPart.slice(0, dataPart.indexOf(", sideChannel")) + ")"
  )();
  const program = data[4][4];
  const emptyFns = [() => {}, () => {}, () => {}, () => {}];
  const token = await new Promise((resolve) => {
    const t = setTimeout(() => resolve(null), 14000);
    let snap = null;
    window.botguard.a(
      program,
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
    setTimeout(() => {
      if (typeof snap === "function") {
        snap((tok) => {
          clearTimeout(t);
          resolve(tok);
        }, [null, null, null, null]);
      } else {
        clearTimeout(t);
        resolve(null);
      }
    }, 2800);
  });

  return {
    log,
    ftsN,
    tokenLen: token?.length,
    bang: !!(token && token.startsWith("!")),
  };
});
await browser.close();

// ===== JSDOM =====
const jar = new CookieJar();
const authUrl2 = OPENAUTH.authorizeBase + "dj" + Math.random().toString(36).slice(2);
let r = await jarFetch(jar, authUrl2);
r = await jarFetch(jar, OPENAUTH.googleAuthorize, { referer: authUrl2 });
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

const jlog = [];
const jseen = new Set();
const jpush = (k) => {
  if (jseen.has(k) || jlog.length >= 80) return;
  jseen.add(k);
  jlog.push(k);
};

const wrapJ = (obj, prop, label) => {
  try {
    let o = obj;
    let d = null;
    while (o && !d) {
      d = Object.getOwnPropertyDescriptor(o, prop);
      if (!d) o = Object.getPrototypeOf(o);
    }
    if (!d?.get) return;
    const g = d.get;
    Object.defineProperty(o === obj ? obj : o, prop, {
      configurable: true,
      enumerable: d.enumerable,
      get() {
        jpush(label || prop);
        return g.call(this);
      },
    });
  } catch {}
};

wrapJ(w.navigator, "userAgent", "nav.userAgent");
wrapJ(w.navigator, "webdriver", "nav.webdriver");
wrapJ(w.navigator, "hardwareConcurrency", "nav.hw");
wrapJ(w.navigator, "languages", "nav.languages");
wrapJ(w.navigator, "plugins", "nav.plugins");
wrapJ(w.navigator, "mimeTypes", "nav.mimeTypes");
wrapJ(w.navigator, "platform", "nav.platform");
wrapJ(w.navigator, "vendor", "nav.vendor");
wrapJ(w.navigator, "maxTouchPoints", "nav.mtp");
wrapJ(w.navigator, "deviceMemory", "nav.dm");
wrapJ(w.navigator, "connection", "nav.connection");
wrapJ(w.navigator, "mediaDevices", "nav.mediaDevices");
wrapJ(w.navigator, "userAgentData", "nav.uad");
wrapJ(w.screen, "width", "scr.width");
wrapJ(w.screen, "height", "scr.height");
wrapJ(w.screen, "colorDepth", "scr.cd");
wrapJ(w, "devicePixelRatio", "win.dpr");
wrapJ(w, "outerWidth", "win.ow");
wrapJ(w, "innerWidth", "win.iw");
wrapJ(w.document, "hidden", "doc.hidden");
wrapJ(w.document, "visibilityState", "doc.vis");

const ogc = w.HTMLCanvasElement.prototype.getContext;
w.HTMLCanvasElement.prototype.getContext = function (t, ...r) {
  jpush("canvas.getContext:" + t);
  return ogc.call(this, t, ...r);
};
const otd = w.HTMLCanvasElement.prototype.toDataURL;
w.HTMLCanvasElement.prototype.toDataURL = function (...a) {
  jpush("canvas.toDataURL");
  return otd.apply(this, a);
};

let jftsN = 0;
const oft = w.Function.prototype.toString;
w.Function.prototype.toString = function () {
  jftsN++;
  if (jftsN <= 15) {
    try {
      const s = oft.call(this);
      jpush("fts:" + (this.name || "?") + ":" + (s.includes("[native code]") ? "native" : "src"));
    } catch {
      jpush("fts:err");
    }
  }
  return oft.call(this);
};
// also host Function if different
try {
  const hoft = Function.prototype.toString;
  Function.prototype.toString = function () {
    jftsN++;
    if (jftsN <= 15) {
      try {
        const s = hoft.call(this);
        jpush("hfts:" + (this.name || "?") + ":" + (s.includes("[native code]") ? "native" : "src"));
      } catch {}
    }
    return hoft.call(this);
  };
} catch {}

w.eval(pack.interpreter);
const el = w.document.createElement("input");
el.id = "identifierId";
el.type = "text";
w.document.body.appendChild(el);
el.value = acc.email;
el.setAttribute("data-initial-value", acc.email);

// clear log after setup - only mint window
jlog.length = 0;
jseen.clear();
jftsN = 0;

const token = await new Promise((resolve) => {
  const t = setTimeout(() => resolve(null), 16000);
  let snap = null;
  w.botguard.a(
    pack.program,
    (s) => {
      if (typeof s === "function") snap = s;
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
    if (typeof snap === "function") {
      snap((tok) => {
        clearTimeout(t);
        resolve(tok);
      }, [null, null, null, null]);
    } else {
      clearTimeout(t);
      resolve(null);
    }
  }, 4000);
});

const out = {
  chrome: chrome,
  jsdom: {
    log: jlog,
    ftsN: jftsN,
    tokenLen: token?.length,
    bang: !!(token && String(token).startsWith("!")),
  },
  onlyChrome: chrome.log.filter((k) => !jlog.includes(k)),
  onlyJsdom: jlog.filter((k) => !chrome.log.includes(k)),
  firstChrome: chrome.log.slice(0, 25),
  firstJsdom: jlog.slice(0, 25),
};
writeFileSync(SCRATCH + "/mint_probe_order.json", JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
