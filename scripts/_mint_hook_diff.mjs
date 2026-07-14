/**
 * Compare chrome vs jsdom botguard.a call: capture ALL navigator/canvas/error
 * probes during mint and dump any value that differs.
 */
import { readFileSync, writeFileSync } from "node:fs";
import puppeteer from "puppeteer";
import {
  CookieJar, resolveProxy, installProxy, jarFetch, absUrl,
} from "../src/httpJar.js";
import { extractBotguardPack, extractWizContext } from "../src/botguardMint.js";
import { createFingerprintEnv, OPENAUTH, CHROME_UA } from "../src/env.js";
import { parseAccounts } from "../src/accountParser.js";

const SCRATCH =
  "C:/Users/93715/AppData/Local/Temp/grok-goal-67a1457cd9bc/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
installProxy(resolveProxy());

const HOOK = `
(() => {
  const log = [];
  const push = (k, v) => {
    try {
      let s = v;
      if (typeof v === "function") s = "fn:" + (v.name || "");
      else if (v && typeof v === "object") {
        if (ArrayBuffer.isView(v)) s = "ta:" + v.constructor.name + ":" + v.length;
        else if (Array.isArray(v)) s = "arr:" + v.length;
        else s = "obj:" + Object.keys(v).slice(0, 8).join(",");
      }
      log.push({ k, v: String(s).slice(0, 120) });
    } catch (e) {
      log.push({ k, v: "err" });
    }
  };
  // wrap key getters
  const wrapGet = (obj, prop, label) => {
    try {
      const d = Object.getOwnPropertyDescriptor(obj, prop) ||
        Object.getOwnPropertyDescriptor(Object.getPrototypeOf(obj), prop);
      if (!d || !d.get) return;
      Object.defineProperty(obj, prop, {
        configurable: true,
        enumerable: d.enumerable,
        get() {
          const v = d.get.call(this);
          push(label || prop, v);
          return v;
        },
      });
    } catch {}
  };
  wrapGet(navigator, "webdriver", "nav.webdriver");
  wrapGet(navigator, "hardwareConcurrency", "nav.hw");
  wrapGet(navigator, "deviceMemory", "nav.dm");
  wrapGet(navigator, "languages", "nav.langs");
  wrapGet(navigator, "userAgent", "nav.ua");
  wrapGet(navigator, "platform", "nav.plat");
  wrapGet(navigator, "maxTouchPoints", "nav.mtp");
  wrapGet(screen, "width", "scr.w");
  wrapGet(screen, "height", "scr.h");
  wrapGet(screen, "colorDepth", "scr.cd");
  // Error stack sample
  const OE = Error;
  // canvas getContext
  const og = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (t, ...r) {
    push("getContext", t);
    const ctx = og.call(this, t, ...r);
    if (ctx && String(t).includes("webgl")) {
      const gp = ctx.getParameter.bind(ctx);
      ctx.getParameter = function (p) {
        const v = gp(p);
        if (p === 0x9246 || p === 0x9245 || p === 0x1f00 || p === 0x1f01)
          push("gl.param." + p, v);
        return v;
      };
      const rp = ctx.readPixels.bind(ctx);
      ctx.readPixels = function (...a) {
        rp(...a);
        const pix = a[a.length - 1];
        if (pix && pix.length >= 4)
          push("readPixels", Array.from(pix).slice(0, 4).join(","));
      };
    }
    if (ctx && t === "2d") {
      const gi = ctx.getImageData.bind(ctx);
      ctx.getImageData = function (...a) {
        const img = gi(...a);
        let sum = 0;
        for (let i = 0; i < Math.min(img.data.length, 5000); i++) sum += img.data[i];
        push("getImageData.sum5k", sum);
        return img;
      };
      const td = this.toDataURL.bind(this);
      // can't easily wrap instance; skip
    }
    return ctx;
  };
  // Function.toString count of non-native
  let ftsN = 0, ftsBad = 0;
  const oft = Function.prototype.toString;
  Function.prototype.toString = function () {
    ftsN++;
    const s = oft.call(this);
    if (!s.includes("[native code]")) {
      ftsBad++;
      if (ftsBad <= 5) push("fts.nonNative", s.slice(0, 80));
    }
    return s;
  };
  window.__fpLog = log;
  window.__fpFts = () => ({ ftsN, ftsBad });
  return true;
})()
`;

// --- chrome ---
const browser = await puppeteer.launch({
  headless: "new",
  args: ["--disable-blink-features=AutomationControlled", "--proxy-server=http://127.0.0.1:7897"],
});
const page = await browser.newPage();
await page.setUserAgent(CHROME_UA);
const authUrl = OPENAUTH.authorizeBase + "dh" + Math.random().toString(36).slice(2);
await page.goto(authUrl, { waitUntil: "networkidle2", timeout: 60000 });
const gl = await page.waitForSelector('a[href*="/google/authorize"]', { timeout: 10000 });
await Promise.all([
  page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: 60000 }).catch(() => {}),
  gl.click(),
]);
await page.waitForSelector("#identifierId", { timeout: 30000 });
await page.waitForFunction(() => window.botguard?.a, { timeout: 30000 });
await page.evaluate(HOOK);
await page.click("#identifierId", { clickCount: 3 });
await page.keyboard.press("Backspace");
await page.type("#identifierId", acc.email, { delay: 12 });
await new Promise((r) => setTimeout(r, 800));
const chromeMint = await page.evaluate(async () => {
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
    const t = setTimeout(() => resolve(null), 15000);
    let snap = null;
    window.botguard.a(
      program,
      (s) => { snap = s; },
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
        snap((tok) => { clearTimeout(t); resolve(tok); }, [null, null, null, null]);
      } else {
        clearTimeout(t);
        resolve(null);
      }
    }, 3000);
  });
  return {
    tokenLen: token?.length,
    bang: !!(token && token.startsWith("!")),
    log: window.__fpLog.slice(0, 80),
    fts: window.__fpFts(),
    logN: window.__fpLog.length,
  };
});
await browser.close();

// --- jsdom ---
const jar = new CookieJar();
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
w.eval(HOOK);
w.eval(pack.interpreter);
let el = w.document.createElement("input");
el.id = "identifierId";
el.type = "text";
w.document.body.appendChild(el);
el.value = acc.email;
el.setAttribute("data-initial-value", acc.email);
const jsdomMint = await new Promise(async (resolve) => {
  const emptyFns = [() => {}, () => {}, () => {}, () => {}];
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
    emptyFns
  );
  await new Promise((r) => setTimeout(r, 4000));
  let token = null;
  if (typeof snap === "function") {
    token = await new Promise((res) => {
      const t = setTimeout(() => res(null), 8000);
      snap((tok) => { clearTimeout(t); res(tok); }, [null, null, null, null]);
    });
  }
  resolve({
    tokenLen: token?.length,
    bang: !!(token && String(token).startsWith("!")),
    log: w.__fpLog.slice(0, 80),
    fts: w.__fpFts(),
    logN: w.__fpLog.length,
  });
});

// diff keys
const cKeys = new Map(chromeMint.log.map((x) => [x.k + "=" + x.v, x]));
const jKeys = new Map(jsdomMint.log.map((x) => [x.k + "=" + x.v, x]));
const onlyC = [...cKeys.keys()].filter((k) => !jKeys.has(k)).slice(0, 40);
const onlyJ = [...jKeys.keys()].filter((k) => !cKeys.has(k)).slice(0, 40);
const countC = {};
const countJ = {};
for (const x of chromeMint.log) countC[x.k] = (countC[x.k] || 0) + 1;
for (const x of jsdomMint.log) countJ[x.k] = (countJ[x.k] || 0) + 1;

const out = {
  chrome: { tokenLen: chromeMint.tokenLen, bang: chromeMint.bang, fts: chromeMint.fts, logN: chromeMint.logN, counts: countC },
  jsdom: { tokenLen: jsdomMint.tokenLen, bang: jsdomMint.bang, fts: jsdomMint.fts, logN: jsdomMint.logN, counts: countJ },
  onlyChrome: onlyC,
  onlyJsdom: onlyJ,
  chromeSample: chromeMint.log.slice(0, 30),
  jsdomSample: jsdomMint.log.slice(0, 30),
};
writeFileSync(SCRATCH + "/mint_hook_diff.json", JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
