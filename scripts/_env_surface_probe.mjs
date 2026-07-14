import { createFingerprintEnv } from "../src/env.js";

const { window: w } = await createFingerprintEnv({});
const code = `
(() => {
  const o = {};
  try {
    o.Error = String(Error);
    o.errStack = (new Error("x")).stack;
    o.fnToString = Function.prototype.toString.call(Function.prototype.toString);
    o.webdriver = navigator.webdriver;
    o.process = typeof process;
    o.Buffer = typeof Buffer;
    o.require = typeof require;
    o.chrome = Object.keys(chrome || {});
    o.pluginsLen = navigator.plugins.length;
    o.mimeLen = navigator.mimeTypes.length;
    o.languages = [...navigator.languages];
    o.hw = navigator.hardwareConcurrency;
    o.deviceMemory = navigator.deviceMemory;
    o.conn = navigator.connection && navigator.connection.effectiveType;
    o.uaData = navigator.userAgentData && navigator.userAgentData.brands;
    o.perm = typeof navigator.permissions;
    o.gpu = typeof navigator.gpu;
    o.storage = typeof navigator.storage;
    o.locks = typeof navigator.locks;
    o.scheduling = typeof navigator.scheduling;
    o.hid = typeof navigator.hid;
    o.serial = typeof navigator.serial;
    o.usb = typeof navigator.usb;
    o.xr = typeof navigator.xr;
    o.wakeLock = typeof navigator.wakeLock;
    o.mediaDevices = typeof navigator.mediaDevices;
    o.getBattery = typeof navigator.getBattery;
    o.pdfViewer = navigator.pdfViewerEnabled;
    o.ctorNav = navigator.constructor.name;
    o.isSecure = window.isSecureContext;
    o.crossOriginIsolated = window.crossOriginIsolated;
    o.origin = location.origin;
    o.SharedArrayBuffer = typeof SharedArrayBuffer;
    o.WebAssembly = typeof WebAssembly;
    o.Worker = typeof Worker;
    o.OffscreenCanvas = typeof OffscreenCanvas;
    o.createImageBitmap = typeof createImageBitmap;
    o.CSS = typeof CSS;
    o.getComputedStyle = typeof getComputedStyle;
    o.matchMedia = matchMedia("(prefers-color-scheme: light)").matches;
    o.Notification = typeof Notification;
    o.indexedDB = typeof indexedDB;
    o.localStorage = typeof localStorage;
    o.crypto = typeof crypto;
    o.subtle = typeof crypto.subtle;
    o.perfMem = performance.memory && performance.memory.jsHeapSizeLimit;
    o.timeOrigin = performance.timeOrigin;
    o.now = performance.now();
    o.canvas2d = !!document.createElement("canvas").getContext("2d");
    const g = document.createElement("canvas").getContext("webgl");
    o.webgl = !!g;
    if (g) {
      const e = g.getExtension("WEBGL_debug_renderer_info");
      o.unmasked = e ? g.getParameter(0x9246) : null;
      const px = new Uint8Array(4);
      g.clearColor(0.2, 0.4, 0.6, 1);
      g.clear(g.COLOR_BUFFER_BIT);
      g.readPixels(0, 0, 1, 1, g.RGBA, g.UNSIGNED_BYTE, px);
      o.readPx = Array.from(px);
    }
    o.AudioContext = typeof AudioContext;
    o.OfflineAudioContext = typeof OfflineAudioContext;
    o.speech = typeof speechSynthesis;
    o.RTCPeerConnection = typeof RTCPeerConnection;
    o.timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    // classic canvas
    const c = document.createElement("canvas");
    c.width = 220;
    c.height = 30;
    const x = c.getContext("2d");
    x.fillStyle = "#f60";
    x.fillRect(125, 1, 62, 20);
    x.fillStyle = "#069";
    x.fillText("Cwm fjordbank glyphs vext quiz, \\uD83D\\uDE03", 2, 15);
    const img = x.getImageData(0, 0, 220, 30);
    let sum = 0;
    for (let i = 0; i < img.data.length; i++) sum = (sum + img.data[i]) >>> 0;
    o.imgSum = sum;
    o.dataUrlLen = c.toDataURL().length;
    // leaks
    o.hasNodeGlobals = !!(globalThis.process || globalThis.Buffer || globalThis.require);
    o.windowProcess = "process" in window;
    o.ownWindowKeys = Object.getOwnPropertyNames(window)
      .filter((k) => /node|process|buffer|module|global|__dirname|__filename/i.test(k));
  } catch (e) {
    o.err = e.message;
    o.stack = e.stack;
  }
  return o;
})()
`;
console.log(JSON.stringify(w.eval(code), null, 2));
