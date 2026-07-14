import { createFingerprintEnv } from "../src/env.js";
import { writeFileSync } from "fs";

const S = "C:/Users/93715/AppData/Local/Temp/grok-goal-01f64fa3363a/implementer";
const { window: w } = await createFingerprintEnv({
  url: "https://accounts.google.com/v3/signin/identifier",
});

const probes = await w.eval(`(async () => {
  const probes = {};
  probes.sab = typeof SharedArrayBuffer;
  probes.coi = self.crossOriginIsolated;
  probes.isSecure = self.isSecureContext;
  probes.tz = Intl.DateTimeFormat().resolvedOptions();
  probes.tzOffset = new Date().getTimezoneOffset();
  probes.wasm = typeof WebAssembly;
  try {
    probes.wasmValidate = WebAssembly.validate(new Uint8Array([0,97,115,109,1,0,0,0]));
  } catch (e) { probes.wasmErr = e.message; }
  probes.perfMem = performance.memory ? {
    jsHeapSizeLimit: performance.memory.jsHeapSizeLimit,
    totalJSHeapSize: performance.memory.totalJSHeapSize,
    usedJSHeapSize: performance.memory.usedJSHeapSize,
  } : null;
  try { probes.notif = Notification.permission; } catch (e) { probes.notif = e.message; }
  try {
    const p = await navigator.permissions.query({ name: "notifications" });
    probes.permNotif = p.state;
  } catch (e) { probes.permNotif = e.message; }
  try {
    if (navigator.gpu) {
      const a = await navigator.gpu.requestAdapter();
      probes.gpu = a ? "adapter" : null;
    } else probes.gpu = "no-gpu";
  } catch (e) { probes.gpu = e.message; }
  probes.featurePolicy = typeof document.featurePolicy;
  probes.permissionsPolicy = typeof document.permissionsPolicy;
  probes.cssSupports = typeof CSS !== "undefined" && CSS.supports
    ? CSS.supports("display", "grid")
    : null;
  try {
    const voices = speechSynthesis.getVoices();
    probes.voicesN = voices.length;
    probes.voice0 = voices[0] ? { lang: voices[0].lang, name: voices[0].name } : null;
  } catch (e) { probes.voices = e.message; }
  try {
    const pc = new RTCPeerConnection({ iceServers: [{ urls: "stun:stun.l.google.com:19302" }] });
    const cands = [];
    pc.onicecandidate = (e) => { if (e.candidate) cands.push(e.candidate.candidate.slice(0, 80)); };
    pc.createDataChannel("x");
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    await new Promise((r) => setTimeout(r, 800));
    probes.ice = cands.slice(0, 5);
    probes.sdpHead = (pc.localDescription && pc.localDescription.sdp || "").split("\\n").slice(0, 8);
    pc.close();
  } catch (e) { probes.iceErr = e.message; }
  probes.fnInst = (function(){}).constructor === Function;
  probes.fnName = Function.name;
  probes.stackTraceLimit = Error.stackTraceLimit;
  probes.chromeKeys = Object.keys(chrome || {});
  probes.origin = location.origin;
  return probes;
})()`);

writeFileSync(S + "/jsdom_deep_host.json", JSON.stringify(probes, null, 2));
console.log(JSON.stringify(probes, null, 2));
