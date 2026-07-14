import puppeteer from "puppeteer";
import { writeFileSync } from "node:fs";
import { createFingerprintEnv } from "../src/env.js";

const KEYS = {
  VENDOR: 0x1f00,
  RENDERER: 0x1f01,
  VERSION: 0x1f02,
  SHADING_LANGUAGE_VERSION: 0x8b8c,
  DEPTH_BITS: 0x0d56,
  STENCIL_BITS: 0x0d57,
  MAX_TEXTURE_SIZE: 0x0d33,
  MAX_CUBE_MAP_TEXTURE_SIZE: 0x851c,
  MAX_RENDERBUFFER_SIZE: 0x84e8,
  MAX_VIEWPORT_DIMS: 0x0d3a,
  MAX_VERTEX_ATTRIBS: 0x8869,
  MAX_VERTEX_UNIFORM_VECTORS: 0x8b4c,
  MAX_VARYING_VECTORS: 0x8b4d,
  MAX_FRAGMENT_UNIFORM_VECTORS: 0x8dfb,
  MAX_TEXTURE_IMAGE_UNITS: 0x8872,
  MAX_VERTEX_TEXTURE_IMAGE_UNITS: 0x8b4b,
  MAX_COMBINED_TEXTURE_IMAGE_UNITS: 0x8b4a,
  MAX_FRAGMENT_UNIFORM_COMPONENTS: 0x8dfd,
  ALIASED_POINT_SIZE_RANGE: 0x846d,
  ALIASED_LINE_WIDTH_RANGE: 0x846e,
  SUBPIXEL_BITS: 0x0d50,
  RED_BITS: 0x0d52,
  GREEN_BITS: 0x0d53,
  BLUE_BITS: 0x0d54,
  ALPHA_BITS: 0x0d55,
  SAMPLES: 0x80a9,
  SAMPLE_BUFFERS: 0x80a8,
  MAX_DRAW_BUFFERS_WEBGL: 0x8824,
  MAX_COLOR_ATTACHMENTS_WEBGL: 0x8cdf,
};

function probe(gl) {
  const out = {};
  for (const [n, p] of Object.entries(KEYS)) {
    try {
      let v = gl.getParameter(p);
      if (v && typeof v === "object" && typeof v.length === "number") v = Array.from(v);
      out[n] = v;
    } catch (e) {
      out[n] = "err:" + e.message;
    }
  }
  const ext = gl.getExtension("WEBGL_debug_renderer_info");
  out._debug = ext
    ? {
        v: gl.getParameter(0x9245),
        r: gl.getParameter(0x9246),
      }
    : null;
  out._extN = gl.getSupportedExtensions()?.length;
  return out;
}

const browser = await puppeteer.launch({
  headless: true,
  args: ["--no-sandbox", "--proxy-server=127.0.0.1:7897"],
});
const page = await browser.newPage();
await page.setUserAgent(
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
);
await page.goto("about:blank");
const chrome = await page.evaluate((KEYS) => {
  const c = document.createElement("canvas");
  c.width = 300;
  c.height = 150;
  const gl = c.getContext("webgl", { preserveDrawingBuffer: true });
  const out = {};
  for (const [n, p] of Object.entries(KEYS)) {
    try {
      let v = gl.getParameter(p);
      if (v && typeof v === "object" && typeof v.length === "number") v = Array.from(v);
      out[n] = v;
    } catch (e) {
      out[n] = "err";
    }
  }
  const ext = gl.getExtension("WEBGL_debug_renderer_info");
  out._debug = ext
    ? { v: gl.getParameter(0x9245), r: gl.getParameter(0x9246) }
    : null;
  out._extN = gl.getSupportedExtensions().length;
  out._exts = gl.getSupportedExtensions();
  // classic canvas fp
  const c2 = document.createElement("canvas");
  c2.width = 220;
  c2.height = 30;
  const x = c2.getContext("2d");
  x.textBaseline = "top";
  x.font = "14px 'Arial'";
  x.fillStyle = "#f60";
  x.fillRect(125, 1, 62, 20);
  x.fillStyle = "#069";
  x.fillText("Cwm fjordbank glyphs vext quiz, 😃", 2, 15);
  x.fillStyle = "rgba(102, 204, 0, 0.7)";
  x.fillText("Cwm fjordbank glyphs vext quiz, 😃", 4, 17);
  out._canvas = { data: c2.toDataURL(), len: c2.toDataURL().length };
  return out;
}, KEYS);
await browser.close();

const { window: w } = await createFingerprintEnv({});
const c = w.document.createElement("canvas");
c.width = 300;
c.height = 150;
const gl = c.getContext("webgl");
const jsdom = probe(gl);
const c2 = w.document.createElement("canvas");
c2.width = 220;
c2.height = 30;
const x = c2.getContext("2d");
x.textBaseline = "top";
x.font = "14px 'Arial'";
x.fillStyle = "#f60";
x.fillRect(125, 1, 62, 20);
x.fillStyle = "#069";
x.fillText("Cwm fjordbank glyphs vext quiz, 😃", 2, 15);
x.fillStyle = "rgba(102, 204, 0, 0.7)";
x.fillText("Cwm fjordbank glyphs vext quiz, 😃", 4, 17);
jsdom._canvas = { data: c2.toDataURL(), len: c2.toDataURL().length };

const diffs = {};
for (const k of Object.keys(KEYS)) {
  if (JSON.stringify(chrome[k]) !== JSON.stringify(jsdom[k])) {
    diffs[k] = { chrome: chrome[k], jsdom: jsdom[k] };
  }
}
const out = {
  chrome,
  jsdom: { ...jsdom, _canvas: { len: jsdom._canvas.len, head: jsdom._canvas.data.slice(0, 80) } },
  diffs,
  canvasLens: { chrome: chrome._canvas.len, jsdom: jsdom._canvas.len },
};
writeFileSync(
  "C:/Users/93715/AppData/Local/Temp/grok-goal-67a1457cd9bc/implementer/gl_limits_live.json",
  JSON.stringify(out, null, 2)
);
writeFileSync(
  "C:/Users/93715/AppData/Local/Temp/grok-goal-67a1457cd9bc/implementer/chrome_canvas2d_fp.txt",
  chrome._canvas.data
);
console.log(JSON.stringify({ diffs, canvasLens: out.canvasLens, chromeDebug: chrome._debug, jsdomDebug: jsdom._debug, extN: [chrome._extN, jsdom._extN] }, null, 2));
