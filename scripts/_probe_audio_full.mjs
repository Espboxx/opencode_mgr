import { createFingerprintEnv } from "../src/env.js";
import { readFileSync } from "fs";

const { window: w } = await createFingerprintEnv({});
const r = await w.eval(`(async () => {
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
  let sum = 0;
  for (let i = 0; i < data.length; i++) sum += Math.abs(data[i]);
  return {
    sum,
    len: data.length,
    head: Array.from(data.slice(4500, 4516)),
    isSecure: isSecureContext,
    webkitOAC: typeof webkitOfflineAudioContext,
  };
})()`);
console.log("JSDOM", JSON.stringify(r, null, 2));
try {
  const chrome = JSON.parse(
    readFileSync("src/fixtures/chrome_offline_audio_sample.json", "utf8")
  );
  console.log("CHROME sum", chrome.sum, "head", chrome.head);
  console.log("ratio js/chrome", r.sum / chrome.sum);
} catch (e) {
  console.log("no chrome fixture", e.message);
}
