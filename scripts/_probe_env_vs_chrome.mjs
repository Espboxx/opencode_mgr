import { createFingerprintEnv, CHROME_UA } from "../src/env.js";

const { window: w } = await createFingerprintEnv({
  url: "https://accounts.google.com/v3/signin/identifier",
  userAgent: CHROME_UA,
});
const out = {};
out.hw = w.navigator.hardwareConcurrency;
out.dpr = w.devicePixelRatio;
out.langs = [...w.navigator.languages];
out.plugins = w.navigator.plugins?.length;
out.outer = [w.outerWidth, w.outerHeight, w.innerWidth, w.innerHeight];
out.screen = [w.screen.width, w.screen.height, w.screen.availHeight, w.screen.colorDepth];
out.isSecure = w.isSecureContext;
out.webdriver = w.navigator.webdriver;
out.process = typeof w.process;
out.uaData = w.navigator.userAgentData
  ? { brands: w.navigator.userAgentData.brands, platform: w.navigator.userAgentData.platform }
  : null;
out.notif = typeof w.Notification !== "undefined" ? w.Notification.permission : "missing";
out.setTimeoutFts = Function.prototype.toString.call(w.setTimeout).slice(0, 80);
out.dateNowFts = Function.prototype.toString.call(w.Date.now).slice(0, 50);
out.perfNowFts = Function.prototype.toString.call(w.performance.now).slice(0, 50);
try {
  const c = w.document.createElement("canvas");
  const gl = c.getContext("webgl");
  out.glTag = Object.prototype.toString.call(gl);
  const dbg = gl.getExtension("WEBGL_debug_renderer_info");
  out.glVendor = gl.getParameter(dbg.UNMASKED_VENDOR_WEBGL);
  out.glRenderer = gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL);
} catch (e) {
  out.gl = String(e);
}
try {
  const ac = new w.OfflineAudioContext(1, 44100, 44100);
  const osc = ac.createOscillator();
  const comp = ac.createDynamicsCompressor();
  osc.connect(comp);
  comp.connect(ac.destination);
  osc.start(0);
  const buf = await ac.startRendering();
  const d = buf.getChannelData(0);
  let sum = 0;
  for (let i = 0; i < d.length; i += 100) sum += Math.abs(d[i]);
  out.audioEvery100 = sum;
  out.audio0 = d[0];
  out.audioMid = d[22050];
} catch (e) {
  out.audio = String(e);
}
try {
  const ac = new w.OfflineAudioContext(1, 5000, 44100);
  const osc = ac.createOscillator();
  osc.type = "triangle";
  osc.frequency.value = 10000;
  const comp = ac.createDynamicsCompressor();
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
  for (let i = 4500; i < 5000; i++) sum += Math.abs(d[i]);
  out.fpSum4500 = sum;
} catch (e) {
  out.fp = String(e);
}
try {
  const c = w.document.createElement("canvas");
  const ctx = c.getContext("2d");
  ctx.font = "72px monospace";
  out.monoW = ctx.measureText("mmmmmmmmmmlli").width;
  ctx.font = '72px "Arial Black"';
  out.arialBlackW = ctx.measureText("mmmmmmmmmmlli").width;
} catch (e) {
  out.font = String(e);
}
try {
  const f = w.document.createElement("iframe");
  f.style.display = "none";
  w.document.body.appendChild(f);
  out.iframeFn = f.contentWindow?.Function === w.Function;
  out.iframeDate = f.contentWindow?.Date === w.Date;
  out.hasIframeWin = !!f.contentWindow;
} catch (e) {
  out.iframe = String(e);
}
// Error stack format
try {
  out.stack = new w.Error("x").stack.split("\n").slice(0, 5);
} catch (e) {
  out.stack = String(e);
}
console.log(JSON.stringify(out, null, 2));
