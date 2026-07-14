import puppeteer from "puppeteer";
import { createFingerprintEnv } from "../src/env.js";
import { writeFileSync } from "node:fs";

const KEYS = ["VERTEX_SHADER", "FRAGMENT_SHADER"];
const PRECS = ["LOW_FLOAT", "MEDIUM_FLOAT", "HIGH_FLOAT", "LOW_INT", "MEDIUM_INT", "HIGH_INT"];

function probe(gl, label) {
  const out = { label };
  for (const sk of KEYS) {
    for (const pk of PRECS) {
      try {
        const s = gl[sk];
        const p = gl[pk];
        const r = gl.getShaderPrecisionFormat(s, p);
        out[sk + "." + pk] = r
          ? { rangeMin: r.rangeMin, rangeMax: r.rangeMax, precision: r.precision }
          : null;
      } catch (e) {
        out[sk + "." + pk] = "err:" + e.message;
      }
    }
  }
  // a few more probes
  try {
    out.getContextAttributes = gl.getContextAttributes?.();
  } catch {}
  try {
    out.drawingBuffer = [gl.drawingBufferWidth, gl.drawingBufferHeight];
  } catch {}
  return out;
}

const browser = await puppeteer.launch({
  headless: true,
  args: ["--no-sandbox", "--proxy-server=127.0.0.1:7897"],
});
const page = await browser.newPage();
const chrome = await page.evaluate(() => {
  const c = document.createElement("canvas");
  c.width = 300;
  c.height = 150;
  const gl = c.getContext("webgl", { preserveDrawingBuffer: true });
  const KEYS = ["VERTEX_SHADER", "FRAGMENT_SHADER"];
  const PRECS = ["LOW_FLOAT", "MEDIUM_FLOAT", "HIGH_FLOAT", "LOW_INT", "MEDIUM_INT", "HIGH_INT"];
  const out = {};
  for (const sk of KEYS) {
    for (const pk of PRECS) {
      const r = gl.getShaderPrecisionFormat(gl[sk], gl[pk]);
      out[sk + "." + pk] = r
        ? { rangeMin: r.rangeMin, rangeMax: r.rangeMax, precision: r.precision }
        : null;
    }
  }
  out.getContextAttributes = gl.getContextAttributes();
  out.drawingBuffer = [gl.drawingBufferWidth, gl.drawingBufferHeight];
  // readPixels of clear
  gl.clearColor(0.1, 0.2, 0.3, 1);
  gl.clear(gl.COLOR_BUFFER_BIT);
  const px = new Uint8Array(4);
  gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
  out.readPixels = Array.from(px);
  return out;
});
await browser.close();

const { window: w } = await createFingerprintEnv({});
const c = w.document.createElement("canvas");
c.width = 300;
c.height = 150;
const gl = c.getContext("webgl", { preserveDrawingBuffer: true });
const jsdom = probe(gl, "jsdom");
try {
  gl.clearColor(0.1, 0.2, 0.3, 1);
  gl.clear(gl.COLOR_BUFFER_BIT);
  const px = new Uint8Array(4);
  gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
  jsdom.readPixels = Array.from(px);
} catch (e) {
  jsdom.readPixels = e.message;
}
try {
  jsdom.getContextAttributes = gl.getContextAttributes?.();
  jsdom.drawingBuffer = [gl.drawingBufferWidth, gl.drawingBufferHeight];
} catch {}

const diffs = {};
for (const k of Object.keys(chrome)) {
  if (JSON.stringify(chrome[k]) !== JSON.stringify(jsdom[k])) {
    diffs[k] = { chrome: chrome[k], jsdom: jsdom[k] };
  }
}
writeFileSync(
  "C:/Users/93715/AppData/Local/Temp/grok-goal-67a1457cd9bc/implementer/gl_shader_diff.json",
  JSON.stringify({ chrome, jsdom, diffs }, null, 2)
);
console.log(JSON.stringify({ diffs, chromeRP: chrome.readPixels, jsdomRP: jsdom.readPixels }, null, 2));
