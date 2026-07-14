/**
 * Proxy-trap ALL property gets on window/navigator/document/screen during Chrome mint.
 * Find every signal BotGuard actually reads.
 */
import puppeteer from "puppeteer";
import { writeFileSync } from "node:fs";
import { CHROME_UA, OPENAUTH } from "../src/env.js";

const SCRATCH =
  "C:/Users/93715/AppData/Local/Temp/grok-goal-67a1457cd9bc/implementer";

const browser = await puppeteer.launch({
  headless: "new",
  args: [
    "--disable-blink-features=AutomationControlled",
    "--proxy-server=http://127.0.0.1:7897",
  ],
});
const page = await browser.newPage();
await page.setUserAgent(CHROME_UA);

const authUrl = OPENAUTH.authorizeBase + "px" + Math.random().toString(36).slice(2);
await page.goto(authUrl, { waitUntil: "networkidle2", timeout: 60000 });
const gl = await page.waitForSelector('a[href*="/google/authorize"]', { timeout: 8000 });
await Promise.all([
  page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: 60000 }).catch(() => {}),
  gl.click(),
]);
await page.waitForSelector("#identifierId", { visible: true, timeout: 30000 });
await page.type("#identifierId", "tristanrajsomesthesia@rogurgaonkvs.in", { delay: 10 });
await new Promise((r) => setTimeout(r, 800));

const result = await page.evaluate(async () => {
  const counts = Object.create(null);
  const values = Object.create(null);
  const bump = (k, v) => {
    counts[k] = (counts[k] || 0) + 1;
    if (values[k] === undefined) {
      try {
        if (v == null || typeof v === "number" || typeof v === "boolean") values[k] = v;
        else if (typeof v === "string") values[k] = v.slice(0, 100);
        else if (typeof v === "function") values[k] = "fn:" + (v.name || "");
        else values[k] = typeof v;
      } catch {
        values[k] = "?";
      }
    }
  };

  // Hook key objects by redefining getters on prototypes where possible
  const hookProps = (obj, label, props) => {
    for (const p of props) {
      try {
        let proto = obj;
        let desc;
        while (proto && !desc) {
          desc = Object.getOwnPropertyDescriptor(proto, p);
          if (!desc) proto = Object.getPrototypeOf(proto);
        }
        if (!desc || !desc.get) continue;
        const og = desc.get;
        Object.defineProperty(obj, p, {
          configurable: true,
          enumerable: desc.enumerable,
          get() {
            const v = og.call(this);
            bump(label + "." + p, v);
            return v;
          },
        });
      } catch {
        /* skip */
      }
    }
  };

  hookProps(navigator, "nav", [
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
    "vendorSub",
    "productSub",
    "product",
    "appVersion",
    "appName",
    "appCodeName",
    "cookieEnabled",
    "doNotTrack",
    "pdfViewerEnabled",
    "onLine",
    "userAgentData",
    "connection",
    "permissions",
    "mediaDevices",
    "credentials",
    "clipboard",
    "storage",
    "locks",
    "wakeLock",
    "gpu",
    "keyboard",
    "hid",
    "usb",
    "serial",
    "bluetooth",
    "geolocation",
    "scheduling",
    "userActivation",
    "mediaCapabilities",
    "mediaSession",
    "ink",
    "webkitTemporaryStorage",
    "webkitPersistentStorage",
    "windowControlsOverlay",
    "javaEnabled",
    "sendBeacon",
    "vibrate",
    "getGamepads",
    "getBattery",
  ]);

  hookProps(screen, "screen", [
    "width",
    "height",
    "availWidth",
    "availHeight",
    "colorDepth",
    "pixelDepth",
    "orientation",
    "availLeft",
    "availTop",
  ]);

  hookProps(window, "win", [
    "innerWidth",
    "innerHeight",
    "outerWidth",
    "outerHeight",
    "devicePixelRatio",
    "screenX",
    "screenY",
    "scrollX",
    "scrollY",
    "pageXOffset",
    "pageYOffset",
    "chrome",
    "closed",
    "isSecureContext",
    "crossOriginIsolated",
    "origin",
    "location",
    "history",
    "localStorage",
    "sessionStorage",
    "indexedDB",
    "caches",
    "performance",
    "crypto",
    "speechSynthesis",
    "OfflineAudioContext",
    "AudioContext",
    "webkitOfflineAudioContext",
    "webkitAudioContext",
    "RTCPeerConnection",
    "Worker",
    "SharedWorker",
    "OffscreenCanvas",
    "SharedArrayBuffer",
    "Atomics",
    "WebAssembly",
    "Notification",
    "MatchMedia",
    "visualViewport",
    "styleMedia",
    "external",
    "clientInformation",
  ]);

  hookProps(document, "doc", [
    "hidden",
    "visibilityState",
    "hasFocus",
    "characterSet",
    "charset",
    "compatMode",
    "contentType",
    "documentElement",
    "body",
    "head",
    "URL",
    "documentURI",
    "domain",
    "referrer",
    "cookie",
    "readyState",
    "title",
    "lastModified",
  ]);

  // canvas
  const ogc = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (type, ...a) {
    bump("canvas.getContext", type);
    const ctx = ogc.call(this, type, ...a);
    if (ctx && /webgl/i.test(String(type))) {
      const oge = ctx.getExtension?.bind(ctx);
      const ogp = ctx.getParameter?.bind(ctx);
      if (oge)
        ctx.getExtension = function (n) {
          const r = oge(n);
          bump("gl.getExtension", n);
          return r;
        };
      if (ogp)
        ctx.getParameter = function (p) {
          const r = ogp(p);
          bump("gl.getParameter." + p, typeof r === "string" ? r.slice(0, 80) : r);
          return r;
        };
    }
    return ctx;
  };

  // performance.now
  const opn = performance.now.bind(performance);
  let nowN = 0;
  performance.now = function () {
    nowN++;
    return opn();
  };

  // crypto
  if (crypto?.getRandomValues) {
    const ogr = crypto.getRandomValues.bind(crypto);
    crypto.getRandomValues = function (a) {
      bump("crypto.getRandomValues", a?.length);
      return ogr(a);
    };
  }
  if (crypto?.subtle) {
    const methods = ["digest", "encrypt", "decrypt", "sign", "verify", "generateKey", "importKey", "exportKey"];
    for (const m of methods) {
      if (typeof crypto.subtle[m] === "function") {
        const o = crypto.subtle[m].bind(crypto.subtle);
        crypto.subtle[m] = function (...args) {
          bump("crypto.subtle." + m, 1);
          return o(...args);
        };
      }
    }
  }

  // Date
  const ODate = Date;
  const ODNow = Date.now;
  Date.now = function () {
    bump("Date.now", 1);
    return ODNow();
  };

  // Math.random
  const omr = Math.random;
  Math.random = function () {
    bump("Math.random", 1);
    return omr();
  };

  // Error
  const OE = Error;
  let errN = 0;
  // don't replace Error fully - just count stack access via prepareStackTrace
  Error.prepareStackTrace = function (err, frames) {
    errN++;
    bump("Error.stack", frames.length);
    return err.toString() + "\n" + frames.map((f) => "    at " + f.toString()).join("\n");
  };

  // Function toString
  const ots = Function.prototype.toString;
  Function.prototype.toString = function () {
    bump("Function.toString", this.name || "");
    return ots.call(this);
  };

  const html = document.documentElement.innerHTML;
  const start = html.indexOf("key: 'ds:4'");
  const chunk = html.slice(start, start + 250000);
  const dataPart = chunk.slice(chunk.indexOf("data:") + 5);
  const data = new Function(
    "return (" + dataPart.slice(0, dataPart.indexOf(", sideChannel")) + ")"
  )();
  const program = data[4][4];
  const bg = window.botguard;
  const emptyFns = [() => {}, () => {}, () => {}, () => {}];

  // reset counts after setup
  for (const k of Object.keys(counts)) delete counts[k];
  for (const k of Object.keys(values)) delete values[k];
  nowN = 0;
  errN = 0;

  const token = await new Promise((resolve) => {
    const t = setTimeout(() => resolve(null), 16000);
    let snap = null;
    bg.a(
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
          resolve(String(tok));
        }, [null, null, null, null]);
      } else {
        clearTimeout(t);
        resolve(null);
      }
    }, 3000);
  });

  return {
    tokenLen: token?.length,
    bang: token?.startsWith("!"),
    counts,
    values,
    nowN,
    errN,
  };
});

writeFileSync(SCRATCH + "/proxy_all_signals.json", JSON.stringify(result, null, 2));
console.log("bang", result.bang, result.tokenLen, "keys", Object.keys(result.counts).length);
console.log(JSON.stringify(result.counts, null, 2));
console.log("values", JSON.stringify(result.values, null, 2));
await browser.close();
