import { createFingerprintEnv } from "../src/env.js";
import { writeFileSync } from "node:fs";

const SCRATCH =
  "C:/Users/93715/AppData/Local/Temp/grok-goal-67a1457cd9bc/implementer";

const { window: w } = await createFingerprintEnv({
  url: "https://accounts.google.com/v3/signin/identifier",
});

const hits = [];
function trap(obj, label, keys) {
  for (const k of keys) {
    try {
      const v = obj[k];
      hits.push({
        label,
        k,
        t: typeof v,
        s:
          v == null
            ? String(v)
            : typeof v === "object"
              ? Object.prototype.toString.call(v)
              : String(v).slice(0, 100),
      });
    } catch (e) {
      hits.push({ label, k, err: e.message });
    }
  }
}

trap(w.navigator, "nav", [
  "userAgent",
  "platform",
  "languages",
  "language",
  "hardwareConcurrency",
  "deviceMemory",
  "maxTouchPoints",
  "webdriver",
  "plugins",
  "mimeTypes",
  "userAgentData",
  "connection",
  "vendor",
  "cookieEnabled",
  "pdfViewerEnabled",
]);
trap(w, "win", [
  "devicePixelRatio",
  "innerWidth",
  "innerHeight",
  "outerWidth",
  "outerHeight",
  "chrome",
  "SharedArrayBuffer",
  "crossOriginIsolated",
  "isSecureContext",
  "process",
  "Buffer",
]);
trap(w.screen, "scr", [
  "width",
  "height",
  "availWidth",
  "availHeight",
  "colorDepth",
  "pixelDepth",
]);

try {
  throw new w.Error("x");
} catch (e) {
  hits.push({ label: "err", stack: e.stack.split("\n").slice(0, 4) });
}

hits.push({
  label: "tostring",
  now: Function.prototype.toString.call(w.performance.now),
  plugins: Function.prototype.toString.call(
    Object.getOwnPropertyDescriptor(w.navigator, "plugins").get
  ),
  createElement: Function.prototype.toString.call(w.document.createElement),
  random: Function.prototype.toString.call(w.Math.random),
});

const c = w.document.createElement("canvas");
c.width = 220;
c.height = 30;
const ctx = c.getContext("2d");
ctx.font = "14px Arial";
ctx.fillText("Cwm fjordbank glyphs vext quiz", 2, 2);
const url = c.toDataURL();
hits.push({ label: "canvas", len: url.length, head: url.slice(0, 50) });

const c2 = w.document.createElement("canvas");
const gl = c2.getContext("webgl");
const beforeU = gl.getParameter(0x9245);
const beforeR = gl.getParameter(0x9246);
const ext = gl.getExtension("WEBGL_debug_renderer_info");
hits.push({
  label: "webgl",
  before: [beforeU, beforeR],
  afterExt: !!ext,
  unmasked: gl.getParameter(0x9246),
  exts: gl.getSupportedExtensions().length,
  depth: gl.getParameter(0x0d56),
  frag: gl.getParameter(0x8dfb),
});

// chrome keys
hits.push({ label: "chromeKeys", keys: Object.keys(w.chrome || {}) });
hits.push({
  label: "uaData",
  brands: w.navigator.userAgentData?.brands,
  platform: w.navigator.userAgentData?.platform,
});

writeFileSync(SCRATCH + "/fp_selfcheck.json", JSON.stringify(hits, null, 2));
console.log(JSON.stringify(hits, null, 2));
