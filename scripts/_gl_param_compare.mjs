/**
 * Compare WebGL getParameter dump: Chrome vs jsdom fingerprint env.
 */
import puppeteer from "puppeteer";
import { writeFileSync } from "node:fs";
import { CHROME_UA, OPENAUTH, createFingerprintEnv } from "../src/env.js";

const SCRATCH =
  "C:/Users/93715/AppData/Local/Temp/grok-goal-67a1457cd9bc/implementer";

const PARAMS = [
  0x1f00, 0x1f01, 0x1f02, 0x8b8c, // VENDOR RENDERER VERSION SHADING
  0x9245, 0x9246, // unmasked
  0x0d33, // MAX_TEXTURE_SIZE
  0x8869, // MAX_VERTEX_ATTRIBS
  0x8b4c, // MAX_VERTEX_UNIFORM_VECTORS
  0x8dfb, // MAX_FRAGMENT_UNIFORM_VECTORS
  0x8b4d, // MAX_VARYING_VECTORS
  0x8b4a, // MAX_COMBINED_TEXTURE_IMAGE_UNITS
  0x8872, // MAX_TEXTURE_IMAGE_UNITS
  0x8b4b, // MAX_VERTEX_TEXTURE_IMAGE_UNITS
  0x0d3a, // MAX_RENDERBUFFER_SIZE
  0x851c, // MAX_CUBE_MAP_TEXTURE_SIZE
  0x0b44, // CULL_FACE
  0x0b71, // DEPTH_TEST
  0x0be2, // BLEND
  0x0c11, // SCISSOR_TEST
  0x0b21, // LINE_WIDTH
  0x846e, // ALIASED_LINE_WIDTH_RANGE
  0x846d, // ALIASED_POINT_SIZE_RANGE
  0x0d3d, // SUBPIXEL_BITS
  0x0d52, // RED_BITS
  0x0d53, // GREEN_BITS
  0x0d54, // BLUE_BITS
  0x0d55, // ALPHA_BITS
  0x0d56, // DEPTH_BITS
  0x0d57, // STENCIL_BITS
  0x84e8, // MAX_VIEWPORT_DIMS
  0x0b70, // DEPTH_WRITEMASK
  0x0b73, // DEPTH_FUNC
  0x0c02, // VIEWPORT
  0x0c10, // SCISSOR_BOX
  0x0ba2, // VIEWPORT (alt)
  0x8b8a, // SHADING_LANGUAGE_VERSION alt
];

function dumpGl(gl) {
  if (!gl) return null;
  const out = {};
  for (const p of PARAMS) {
    try {
      const v = gl.getParameter(p);
      if (v && typeof v === "object" && typeof v.length === "number") {
        out[p] = Array.from(v);
      } else {
        out[p] = v;
      }
    } catch (e) {
      out[p] = "ERR:" + e.message;
    }
  }
  try {
    out.exts = (gl.getSupportedExtensions?.() || []).slice().sort();
  } catch {
    out.exts = [];
  }
  return out;
}

// Chrome
const browser = await puppeteer.launch({
  headless: "new",
  args: [
    "--disable-blink-features=AutomationControlled",
    "--proxy-server=http://127.0.0.1:7897",
  ],
});
const page = await browser.newPage();
await page.setUserAgent(CHROME_UA);
const chrome = await page.evaluate((params) => {
  const c = document.createElement("canvas");
  c.width = 300;
  c.height = 150;
  const gl = c.getContext("webgl") || c.getContext("experimental-webgl");
  if (!gl) return null;
  const out = {};
  for (const p of params) {
    try {
      const v = gl.getParameter(p);
      if (v && typeof v === "object" && typeof v.length === "number") {
        out[p] = Array.from(v);
      } else out[p] = v;
    } catch (e) {
      out[p] = "ERR:" + e.message;
    }
  }
  out.exts = (gl.getSupportedExtensions() || []).slice().sort();
  // also 2d canvas
  const c2 = document.createElement("canvas");
  c2.width = 220;
  c2.height = 30;
  const ctx = c2.getContext("2d");
  ctx.textBaseline = "top";
  ctx.font = "14px Arial";
  ctx.fillStyle = "#f60";
  ctx.fillRect(125, 1, 62, 20);
  ctx.fillStyle = "#069";
  ctx.fillText("Cwm fjordbank glyphs vext quiz, 😃", 2, 15);
  out.canvas2dLen = c2.toDataURL().length;
  out.canvas2dHead = c2.toDataURL().slice(0, 60);
  // perf
  const times = [];
  for (let i = 0; i < 10; i++) times.push(performance.now());
  out.perfFrac = times.map((t) => t % 1);
  return out;
}, PARAMS);
await browser.close();

// jsdom
const { window } = await createFingerprintEnv();
const c = window.document.createElement("canvas");
c.width = 300;
c.height = 150;
const gl = c.getContext("webgl") || c.getContext("experimental-webgl");
const jsdom = dumpGl(gl);
{
  const c2 = window.document.createElement("canvas");
  c2.width = 220;
  c2.height = 30;
  const ctx = c2.getContext("2d");
  if (ctx) {
    ctx.textBaseline = "top";
    ctx.font = "14px Arial";
    ctx.fillStyle = "#f60";
    ctx.fillRect(125, 1, 62, 20);
    ctx.fillStyle = "#069";
    ctx.fillText("Cwm fjordbank glyphs vext quiz, 😃", 2, 15);
    jsdom.canvas2dLen = c2.toDataURL().length;
    jsdom.canvas2dHead = c2.toDataURL().slice(0, 60);
  }
  const times = [];
  for (let i = 0; i < 10; i++) times.push(window.performance.now());
  jsdom.perfFrac = times.map((t) => t % 1);
}

const diffs = {};
for (const k of new Set([...Object.keys(chrome || {}), ...Object.keys(jsdom || {})])) {
  const a = JSON.stringify(chrome?.[k]);
  const b = JSON.stringify(jsdom?.[k]);
  if (a !== b) diffs[k] = { chrome: chrome?.[k], jsdom: jsdom?.[k] };
}

const out = {
  chromeUnmasked: chrome?.[0x9246],
  jsdomUnmasked: jsdom?.[0x9246],
  chromeExtN: chrome?.exts?.length,
  jsdomExtN: jsdom?.exts?.length,
  canvas: { chrome: chrome?.canvas2dLen, jsdom: jsdom?.canvas2dLen },
  diffKeys: Object.keys(diffs),
  diffs,
};
writeFileSync(SCRATCH + "/gl_param_compare.json", JSON.stringify(out, null, 2));
console.log(
  "diffKeys",
  out.diffKeys.length,
  "canvas",
  out.canvas,
  "unmasked equal",
  out.chromeUnmasked === out.jsdomUnmasked
);
console.log(
  "sample diffs",
  Object.fromEntries(Object.entries(diffs).slice(0, 15))
);
process.exit(0);
