import { createFingerprintEnv, CHROME_UA } from "../src/env.js";
import puppeteer from "puppeteer";

const CODE = `async () => {
  const o = {};
  o.Worker = typeof Worker;
  o.SharedWorker = typeof SharedWorker;
  o.OffscreenCanvas = typeof OffscreenCanvas;
  o.createImageBitmap = typeof createImageBitmap;
  o.AudioContext = typeof AudioContext;
  o.OfflineAudioContext = typeof OfflineAudioContext;
  o.webkitOfflineAudioContext = typeof webkitOfflineAudioContext;
  o.SharedArrayBuffer = typeof SharedArrayBuffer;
  o.Atomics = typeof Atomics;
  o.WebAssembly = typeof WebAssembly;
  o.crossOriginIsolated = self.crossOriginIsolated;
  o.isSecureContext = self.isSecureContext;
  try {
    const ac = new OfflineAudioContext(1, 44100, 44100);
    const osc = ac.createOscillator();
    const comp = ac.createDynamicsCompressor();
    osc.type = "triangle";
    osc.frequency.value = 10000;
    comp.threshold.value = -50;
    comp.knee.value = 40;
    comp.ratio.value = 12;
    comp.attack.value = 0;
    comp.release.value = 0.25;
    osc.connect(comp);
    comp.connect(ac.destination);
    osc.start(0);
    const buf = await ac.startRendering();
    const data = buf.getChannelData(0);
    let sum = 0, nz = 0;
    for (let i = 0; i < data.length; i += 100) {
      sum += Math.abs(data[i]);
      if (data[i] !== 0) nz++;
    }
    o.audioSum = sum;
    o.audioNz = nz;
    o.audioLen = data.length;
    o.audioHead = Array.from(data.slice(0, 8));
  } catch (e) {
    o.audioErr = e.message;
  }
  try {
    const c = document.createElement("canvas");
    c.width = 16; c.height = 16;
    const g = c.getContext("webgl");
    if (g) {
      const px = new Uint8Array(4);
      g.clearColor(0.2, 0.4, 0.6, 1);
      g.clear(g.COLOR_BUFFER_BIT);
      g.readPixels(0, 0, 1, 1, g.RGBA, g.UNSIGNED_BYTE, px);
      o.readPx = Array.from(px);
      o.glVendor = g.getParameter(g.VENDOR);
      o.glRenderer = g.getParameter(g.RENDERER);
      const e = g.getExtension("WEBGL_debug_renderer_info");
      o.unmasked = e ? g.getParameter(0x9246) : null;
    }
  } catch (e) {
    o.glErr = e.message;
  }
  return o;
}`;

const { window: w } = await createFingerprintEnv({});
const jsFn = w.eval(`(${CODE})`);
const js = await jsFn();
console.log("JSDOM", JSON.stringify(js, null, 2));

const b = await puppeteer.launch({
  headless: "new",
  args: ["--disable-blink-features=AutomationControlled"],
});
const p = await b.newPage();
await p.setUserAgent(CHROME_UA);
const ch = await p.evaluate(new Function(`return (${CODE})()`));
console.log("CHROME", JSON.stringify(ch, null, 2));
await b.close();
