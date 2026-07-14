/**
 * Capture chrome canvas2d fingerprint of classic BG draw, then test if
 * replaying that base64 via jsdom toDataURL override changes MI accept.
 * Also dump full WebGL getParameter map from chrome vs jsdom.
 */
import puppeteer from "puppeteer";
import { writeFileSync } from "node:fs";
import { createFingerprintEnv } from "../src/env.js";

const SCRATCH =
  "C:/Users/93715/AppData/Local/Temp/grok-goal-67a1457cd9bc/implementer";

const DRAW = `
(() => {
  const c = document.createElement("canvas");
  c.width = 220; c.height = 30;
  const x = c.getContext("2d");
  x.textBaseline = "top";
  x.font = "14px Arial";
  x.fillStyle = "#f60";
  x.fillRect(0,0,220,30);
  x.fillStyle = "#069";
  x.fillText("Cwm fjordbank glyphs vext quiz, 😃", 2, 2);
  x.fillStyle = "rgba(102, 204, 0, 0.7)";
  x.fillText("Cwm fjordbank glyphs vext quiz, 😃", 4, 4);
  return { data: c.toDataURL(), len: c.toDataURL().length, w: c.width, h: c.height };
})()
`;

const GL_PROBE = `
(() => {
  const c = document.createElement("canvas");
  c.width = 300; c.height = 150;
  const gl = c.getContext("webgl") || c.getContext("experimental-webgl");
  if (!gl) return { err: "no gl" };
  const out = { exts: gl.getSupportedExtensions(), params: {} };
  const names = Object.getOwnPropertyNames(Object.getPrototypeOf(gl)).filter(k => /^[A-Z_0-9]+$/.test(k));
  for (const n of names) {
    try {
      const p = gl[n];
      if (typeof p === "number") {
        let v = gl.getParameter(p);
        if (v && typeof v === "object" && v.length !== undefined) v = Array.from(v);
        out.params[n] = { p, v };
      }
    } catch (e) {}
  }
  const ext = gl.getExtension("WEBGL_debug_renderer_info");
  out.debug = ext ? {
    v: gl.getParameter(ext.UNMASKED_VENDOR_WEBGL),
    r: gl.getParameter(ext.UNMASKED_RENDERER_WEBGL),
  } : null;
  return out;
})()
`;

let chromeCanvas = null;
let chromeGl = null;
try {
  const browser = await puppeteer.launch({
    headless: true,
    args: ["--no-sandbox", "--disable-setuid-sandbox", "--proxy-server=127.0.0.1:7897"],
  });
  const page = await browser.newPage();
  await page.setUserAgent(
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
  );
  await page.goto("https://accounts.google.com/v3/signin/identifier", {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  chromeCanvas = await page.evaluate(DRAW);
  chromeGl = await page.evaluate(GL_PROBE);
  await browser.close();
} catch (e) {
  console.error("chrome capture failed", e.message);
}

const { window: w } = await createFingerprintEnv({});
const jsdomCanvas = w.eval(DRAW);
const jsdomGl = (() => {
  const c = w.document.createElement("canvas");
  c.width = 300;
  c.height = 150;
  const gl = c.getContext("webgl") || c.getContext("experimental-webgl");
  if (!gl) return { err: "no gl" };
  const out = { exts: gl.getSupportedExtensions(), params: {} };
  // sample key enums
  const keys = {
    VENDOR: 0x1f00,
    RENDERER: 0x1f01,
    VERSION: 0x1f02,
    SHADING_LANGUAGE_VERSION: 0x8b8c,
    DEPTH_BITS: 0x0d56,
    MAX_FRAGMENT_UNIFORM_VECTORS: 0x8dfb,
    MAX_TEXTURE_SIZE: 0x0d33,
    MAX_VERTEX_ATTRIBS: 0x8869,
    MAX_VARYING_VECTORS: 0x8b4d,
    MAX_TEXTURE_IMAGE_UNITS: 0x8872,
    MAX_COMBINED_TEXTURE_IMAGE_UNITS: 0x8b4a,
    MAX_VERTEX_UNIFORM_VECTORS: 0x8b4c,
    ALIASED_POINT_SIZE_RANGE: 0x846d,
    ALIASED_LINE_WIDTH_RANGE: 0x846e,
    MAX_VIEWPORT_DIMS: 0x0d3a,
    SUBPIXEL_BITS: 0x0d50,
    RED_BITS: 0x0d52,
    GREEN_BITS: 0x0d53,
    BLUE_BITS: 0x0d54,
    ALPHA_BITS: 0x0d55,
    STENCIL_BITS: 0x0d57,
  };
  for (const [n, p] of Object.entries(keys)) {
    try {
      let v = gl.getParameter(p);
      if (v && typeof v === "object" && v.length !== undefined) v = Array.from(v);
      out.params[n] = { p, v };
    } catch (e) {
      out.params[n] = { p, err: e.message };
    }
  }
  const ext = gl.getExtension("WEBGL_debug_renderer_info");
  out.debug = ext
    ? {
        v: gl.getParameter(ext.UNMASKED_VENDOR_WEBGL),
        r: gl.getParameter(ext.UNMASKED_RENDERER_WEBGL),
      }
    : null;
  out.extsN = out.exts?.length;
  return out;
})();

// compare chrome vs jsdom gl params if chrome available
const diffs = {};
if (chromeGl?.params && jsdomGl?.params) {
  for (const [n, cv] of Object.entries(chromeGl.params)) {
    const jv = jsdomGl.params[n];
    if (!jv) {
      diffs[n] = { chrome: cv.v, jsdom: "missing" };
      continue;
    }
    if (JSON.stringify(cv.v) !== JSON.stringify(jv.v)) {
      diffs[n] = { chrome: cv.v, jsdom: jv.v };
    }
  }
}

const out = {
  chromeCanvas,
  jsdomCanvas,
  chromeDebug: chromeGl?.debug,
  jsdomDebug: jsdomGl?.debug,
  chromeExtN: chromeGl?.exts?.length,
  jsdomExtN: jsdomGl?.extsN,
  glDiffs: diffs,
  glDiffN: Object.keys(diffs).length,
};
writeFileSync(SCRATCH + "/canvas_gl_live_diff.json", JSON.stringify(out, null, 2));
console.log(JSON.stringify({
  chromeCanvasLen: chromeCanvas?.len,
  jsdomCanvasLen: jsdomCanvas?.len,
  chromeHead: chromeCanvas?.data?.slice(0, 60),
  jsdomHead: jsdomCanvas?.data?.slice(0, 60),
  chromeDebug: chromeGl?.debug,
  jsdomDebug: jsdomGl?.debug,
  chromeExtN: chromeGl?.exts?.length,
  jsdomExtN: jsdomGl?.extsN,
  glDiffN: Object.keys(diffs).length,
  glDiffKeys: Object.keys(diffs).slice(0, 30),
}, null, 2));
if (chromeCanvas?.data) {
  writeFileSync(SCRATCH + "/chrome_canvas2d_fp.txt", chromeCanvas.data);
}
