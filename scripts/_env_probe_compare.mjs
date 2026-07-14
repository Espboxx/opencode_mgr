/**
 * Collect BotGuard-relevant env probes in Chrome vs jsdom for same page URL.
 */
import puppeteer from "puppeteer";
import { writeFileSync } from "node:fs";
import { CHROME_UA, OPENAUTH, createFingerprintEnv } from "../src/env.js";

const SCRATCH = "C:/Users/93715/AppData/Local/Temp/grok-goal-67a1457cd9bc/implementer";

const probeFn = () => {
  const out = {};
  const nav = navigator;
  out.ua = nav.userAgent;
  out.platform = nav.platform;
  out.languages = [...(nav.languages || [])];
  out.language = nav.language;
  out.webdriver = nav.webdriver;
  out.hw = nav.hardwareConcurrency;
  out.deviceMemory = nav.deviceMemory;
  out.maxTouch = nav.maxTouchPoints;
  out.plugins = nav.plugins?.length;
  out.pluginNames = [...(nav.plugins || [])].map((p) => p.name);
  out.mimeTypes = nav.mimeTypes?.length;
  out.vendor = nav.vendor;
  out.cookieEnabled = nav.cookieEnabled;
  out.pdfViewer = nav.pdfViewerEnabled;
  out.uaData = nav.userAgentData
    ? { brands: nav.userAgentData.brands, mobile: nav.userAgentData.mobile, platform: nav.userAgentData.platform }
    : null;
  out.chrome = typeof chrome !== "undefined" ? Object.keys(chrome) : null;
  out.outer = [outerWidth, outerHeight, innerWidth, innerHeight, devicePixelRatio];
  out.screen = {
    w: screen.width,
    h: screen.height,
    aw: screen.availWidth,
    ah: screen.availHeight,
    cd: screen.colorDepth,
  };
  out.tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  out.tzOffset = new Date().getTimezoneOffset();
  out.perfNow = performance.now();
  out.perfTimeOrigin = performance.timeOrigin;
  try {
    const ac = new (window.AudioContext || window.webkitAudioContext)();
    out.audio = { sampleRate: ac.sampleRate, state: ac.state, baseLatency: ac.baseLatency };
    ac.close?.();
  } catch (e) {
    out.audio = { err: e.message };
  }
  const c = document.createElement("canvas");
  c.width = 220;
  c.height = 30;
  const ctx = c.getContext("2d");
  ctx.textBaseline = "alphabetic";
  ctx.font = "14px Arial";
  ctx.fillStyle = "#f60";
  ctx.fillRect(0, 0, 220, 30);
  ctx.fillStyle = "#069";
  ctx.fillText("Cwm fjordbank glyphs vext quiz, 😃", 2, 15);
  out.canvas2d = { len: c.toDataURL().length, head: c.toDataURL().slice(22, 60) };
  const gl = c.getContext("webgl") || c.getContext("experimental-webgl");
  if (gl) {
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    out.webgl = {
      vendor: gl.getParameter(gl.VENDOR),
      renderer: gl.getParameter(gl.RENDERER),
      unmaskedV: ext ? gl.getParameter(ext.UNMASKED_VENDOR_WEBGL) : gl.getParameter(0x9245),
      unmaskedR: ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(0x9246),
      ext: !!ext,
      extsN: (gl.getSupportedExtensions() || []).length,
      exts: (gl.getSupportedExtensions() || []).slice(0, 40),
    };
  } else out.webgl = null;
  out.docHidden = document.hidden;
  out.visibility = document.visibilityState;
  out.location = location.href.slice(0, 80);
  try {
    out.errorStack = new Error("t").stack.split("\n").slice(0, 4);
  } catch {}
  try {
    out.funcToString = Function.prototype.toString.call(nav.permissions.query).slice(0, 60);
  } catch (e) {
    out.funcToString = e.message;
  }
  out.hasProcess = typeof process !== "undefined";
  out.hasBuffer = typeof Buffer !== "undefined";
  return out;
};

const browser = await puppeteer.launch({
  headless: "new",
  args: [
    "--disable-blink-features=AutomationControlled",
    "--proxy-server=http://127.0.0.1:7897",
  ],
});
const page = await browser.newPage();
await page.setUserAgent(CHROME_UA);
await page.evaluateOnNewDocument(() => {
  Object.defineProperty(navigator, "webdriver", { get: () => undefined });
});
const authUrl = OPENAUTH.authorizeBase + "ep" + Math.random().toString(36).slice(2);
await page.goto(authUrl, { waitUntil: "networkidle2", timeout: 60000 });
const gls = await page.waitForSelector('a[href*="/google/authorize"]', { timeout: 8000 });
await Promise.all([
  page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: 60000 }).catch(() => {}),
  gls.click(),
]);
await page.waitForSelector("#identifierId", { visible: true, timeout: 30000 });
const chromeEnv = await page.evaluate(probeFn);
const pageUrl = page.url();
await browser.close();

const { window } = await createFingerprintEnv({ url: pageUrl, userAgent: CHROME_UA });
// run probe in window
const jsdomEnv = window.eval(`(${probeFn.toString()})()`);

// diff
const diffs = {};
function walk(a, b, path) {
  if (JSON.stringify(a) === JSON.stringify(b)) return;
  if (typeof a !== "object" || a == null || typeof b !== "object" || b == null) {
    diffs[path] = { chrome: a, jsdom: b };
    return;
  }
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) diffs[path + ".len"] = { chrome: a.length, jsdom: b.length };
    // for short arrays compare all
    if (a.length <= 10 && b.length <= 10) {
      for (let i = 0; i < Math.max(a.length, b.length); i++) walk(a[i], b[i], path + "[" + i + "]");
    } else {
      diffs[path] = { chrome: a.slice?.(0, 5), jsdom: b.slice?.(0, 5) };
    }
    return;
  }
  const keys = new Set([...Object.keys(a || {}), ...Object.keys(b || {})]);
  for (const k of keys) walk(a?.[k], b?.[k], path + "." + k);
}
walk(chromeEnv, jsdomEnv, "root");

console.log("DIFF COUNT", Object.keys(diffs).length);
for (const [k, v] of Object.entries(diffs).slice(0, 40)) {
  console.log(k, JSON.stringify(v).slice(0, 200));
}
writeFileSync(
  SCRATCH + "/env_probe_compare.json",
  JSON.stringify({ chromeEnv, jsdomEnv, diffs }, null, 2)
);
