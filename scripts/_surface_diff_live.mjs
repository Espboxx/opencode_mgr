import { createFingerprintEnv } from "../src/env.js";
import { readFileSync, writeFileSync } from "fs";

const S = "C:/Users/93715/AppData/Local/Temp/grok-goal-01f64fa3363a/implementer";
const chrome = JSON.parse(readFileSync(S + "/chrome_live_surface.json", "utf8"));
const { window: w } = await createFingerprintEnv({});

const js = await w.eval(`(async () => {
  const o = {};
  o.webdriver = navigator.webdriver;
  o.hw = navigator.hardwareConcurrency;
  o.langs = [...navigator.languages];
  o.plugins = navigator.plugins.length;
  o.uaData = navigator.userAgentData
    ? { brands: navigator.userAgentData.brands, platform: navigator.userAgentData.platform }
    : null;
  o.chrome = Object.keys(chrome || {});
  o.outer = [outerWidth, outerHeight, innerWidth, innerHeight, devicePixelRatio];
  o.screen = [screen.width, screen.height, screen.availHeight, screen.colorDepth];
  o.isSecure = isSecureContext;
  o.process = typeof process;
  o.monoW = (() => {
    const c = document.createElement("canvas");
    const x = c.getContext("2d");
    x.font = "72px monospace";
    return x.measureText("mmmmmmmmmmlli").width;
  })();
  o.arialBlackW = (() => {
    const c = document.createElement("canvas");
    const x = c.getContext("2d");
    x.font = "72px 'Arial Black', monospace";
    return x.measureText("mmmmmmmmmmlli").width;
  })();
  o.fontsStatus = document.fonts && document.fonts.status;
  o.setTimeoutSrc = Function.prototype.toString.call(setTimeout).slice(0, 60);
  o.glTag = (() => {
    const g = document.createElement("canvas").getContext("webgl");
    return g ? Object.prototype.toString.call(g) : null;
  })();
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
    const d = buf.getChannelData(0);
    let sum = 0;
    for (let i = 0; i < d.length; i++) sum += Math.abs(d[i]);
    o.audioSum = sum;
  } catch (e) {
    o.audioErr = e.message;
  }
  return o;
})()`);

const diffs = {};
const keys = [
  "hw",
  "langs",
  "plugins",
  "uaData",
  "chrome",
  "outer",
  "screen",
  "isSecure",
  "process",
  "monoW",
  "arialBlackW",
  "fontsStatus",
  "glTag",
  "audioSum",
  "setTimeoutSrc",
];
for (const k of keys) {
  const a = JSON.stringify(chrome[k]);
  const b = JSON.stringify(js[k]);
  if (a !== b) diffs[k] = { chrome: chrome[k], jsdom: js[k] };
}

writeFileSync(
  S + "/surface_diff.json",
  JSON.stringify({ diffs, js, chromeKeys: keys.map((k) => [k, chrome[k]]) }, null, 2)
);
console.log(JSON.stringify(diffs, null, 2));
