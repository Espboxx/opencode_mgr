/**
 * Chrome mint: trap Worker, OffscreenCanvas, WebAssembly, SharedArrayBuffer, crypto.subtle.
 * Find host primitives beyond surface getters.
 */
import { writeFileSync, readFileSync } from "node:fs";
import puppeteer from "puppeteer";
import { CHROME_UA, OPENAUTH } from "../src/env.js";
import { parseAccounts } from "../src/accountParser.js";

const SCRATCH =
  "C:/Users/93715/AppData/Local/Temp/grok-goal-67a1457cd9bc/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];

const browser = await puppeteer.launch({
  headless: "new",
  args: ["--disable-blink-features=AutomationControlled", "--proxy-server=http://127.0.0.1:7897"],
});
const page = await browser.newPage();
await page.setUserAgent(CHROME_UA);
const authUrl = OPENAUTH.authorizeBase + "hp" + Math.random().toString(36).slice(2);
await page.goto(authUrl, { waitUntil: "networkidle2", timeout: 60000 });
const gl = await page.waitForSelector('a[href*="/google/authorize"]', { timeout: 10000 });
await Promise.all([
  page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: 60000 }).catch(() => {}),
  gl.click(),
]);
await page.waitForSelector("#identifierId", { timeout: 30000 });
await page.waitForFunction(() => window.botguard?.a, { timeout: 30000 });
await page.click("#identifierId", { clickCount: 3 });
await page.keyboard.press("Backspace");
await page.type("#identifierId", acc.email, { delay: 12 });
await new Promise((r) => setTimeout(r, 800));

const result = await page.evaluate(async () => {
  const counts = {};
  const bump = (k, v) => {
    counts[k] = (counts[k] || 0) + 1;
    if (!counts["_" + k] && v !== undefined) counts["_" + k] = String(v).slice(0, 80);
  };

  // Worker
  const OW = window.Worker;
  window.Worker = function (...a) {
    bump("Worker", a[0]);
    return new OW(...a);
  };
  window.Worker.prototype = OW.prototype;

  // OffscreenCanvas
  if (window.OffscreenCanvas) {
    const OO = window.OffscreenCanvas;
    window.OffscreenCanvas = function (...a) {
      bump("OffscreenCanvas", a.join("x"));
      return new OO(...a);
    };
    window.OffscreenCanvas.prototype = OO.prototype;
  }

  // WebAssembly
  if (WebAssembly?.instantiate) {
    const oi = WebAssembly.instantiate.bind(WebAssembly);
    WebAssembly.instantiate = function (...a) {
      bump("Wasm.instantiate", a[0]?.byteLength || typeof a[0]);
      return oi(...a);
    };
  }
  if (WebAssembly?.compile) {
    const oc = WebAssembly.compile.bind(WebAssembly);
    WebAssembly.compile = function (...a) {
      bump("Wasm.compile", a[0]?.byteLength);
      return oc(...a);
    };
  }

  // crypto.subtle
  if (crypto?.subtle) {
    for (const m of ["digest", "encrypt", "decrypt", "sign", "verify", "generateKey", "importKey", "exportKey"]) {
      if (typeof crypto.subtle[m] === "function") {
        const orig = crypto.subtle[m].bind(crypto.subtle);
        crypto.subtle[m] = function (...a) {
          bump("subtle." + m, a[0]);
          return orig(...a);
        };
      }
    }
  }
  if (crypto?.getRandomValues) {
    const ogr = crypto.getRandomValues.bind(crypto);
    crypto.getRandomValues = function (a) {
      bump("getRandomValues", a?.length);
      return ogr(a);
    };
  }

  // Audio
  const OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  if (OAC) {
    window.OfflineAudioContext = function (...a) {
      bump("OfflineAudioContext", a.join(","));
      return new OAC(...a);
    };
  }

  // RTCPeerConnection
  if (window.RTCPeerConnection) {
    const OR = window.RTCPeerConnection;
    window.RTCPeerConnection = function (...a) {
      bump("RTCPeerConnection", 1);
      return new OR(...a);
    };
  }

  // createElement canvas count already known
  const og = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (t, ...r) {
    bump("getContext", t);
    return og.call(this, t, ...r);
  };

  // Error stack
  let errStacks = 0;
  const OE = Error;
  // don't wrap Error fully - just count stack reads via prepareStackTrace if any
  if (Error.prepareStackTrace) {
    const op = Error.prepareStackTrace;
    Error.prepareStackTrace = function (...a) {
      bump("prepareStackTrace", 1);
      return op.apply(this, a);
    };
  }

  const html = document.documentElement.innerHTML;
  const start = html.indexOf("key: 'ds:4'");
  const chunk = html.slice(start, start + 250000);
  const dataPart = chunk.slice(chunk.indexOf("data:") + 5);
  const data = new Function(
    "return (" + dataPart.slice(0, dataPart.indexOf(", sideChannel")) + ")"
  )();
  const program = data[4][4];
  const emptyFns = [() => {}, () => {}, () => {}, () => {}];
  // reset
  for (const k of Object.keys(counts)) delete counts[k];

  const token = await new Promise((resolve) => {
    const t = setTimeout(() => resolve(null), 16000);
    let snap = null;
    window.botguard.a(
      program,
      (s) => { snap = s; },
      true, undefined, () => {}, [[], []], "", false, emptyFns
    );
    setTimeout(() => {
      if (typeof snap === "function") {
        snap((tok) => { clearTimeout(t); resolve(tok); }, [null, null, null, null]);
      } else { clearTimeout(t); resolve(null); }
    }, 3000);
  });

  return {
    counts,
    tokenLen: token?.length,
    bang: !!(token && token.startsWith("!")),
    bgKeys: Object.keys(window.botguard || {}),
  };
});
await browser.close();
writeFileSync(SCRATCH + "/chrome_host_prims.json", JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));
