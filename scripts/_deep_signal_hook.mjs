/**
 * Deep-hook Chrome BotGuard mint: log property gets on navigator/window/screen/document
 * and canvas/webgl/audio ops during a() snapshot.
 */
import puppeteer from "puppeteer";
import { writeFileSync } from "node:fs";
import { CHROME_UA, OPENAUTH } from "../src/env.js";

const SCRATCH =
  "C:/Users/93715/AppData/Local/Temp/grok-goal-67a1457cd9bc/implementer";

const browser = await puppeteer.launch({
  headless: "new",
  args: [
    "--disable-blink-features=AutomationControlled",
    "--proxy-server=http://127.0.0.1:7897",
  ],
});
const page = await browser.newPage();
await page.setUserAgent(CHROME_UA);
await page.evaluateOnNewDocument(() => {
  Object.defineProperty(navigator, "webdriver", { get: () => undefined });
});

const authUrl = OPENAUTH.authorizeBase + "ds" + Math.random().toString(36).slice(2);
await page.goto(authUrl, { waitUntil: "networkidle2", timeout: 60000 });
const gl = await page.waitForSelector('a[href*="/google/authorize"]', { timeout: 8000 });
await Promise.all([
  page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: 60000 }).catch(() => {}),
  gl.click(),
]);
await page.waitForSelector("#identifierId", { visible: true, timeout: 30000 });
await page.type("#identifierId", "tristanrajsomesthesia@rogurgaonkvs.in", { delay: 15 });
await new Promise((r) => setTimeout(r, 1000));

const result = await page.evaluate(async () => {
  const log = [];
  const push = (o) => {
    if (log.length < 2000) log.push(o);
  };

  const hookGet = (obj, label, keys) => {
    for (const k of keys) {
      try {
        const desc = Object.getOwnPropertyDescriptor(obj, k) ||
          Object.getOwnPropertyDescriptor(Object.getPrototypeOf(obj), k);
        if (!desc) continue;
        if (desc.get) {
          const og = desc.get;
          Object.defineProperty(obj, k, {
            configurable: true,
            enumerable: desc.enumerable,
            get() {
              const v = og.call(this);
              push({ t: "get", o: label, k, v: typeof v === "string" ? v.slice(0, 80) : typeof v === "number" || typeof v === "boolean" ? v : typeof v });
              return v;
            },
          });
        }
      } catch {
        /* ignore */
      }
    }
  };

  hookGet(navigator, "nav", [
    "userAgent",
    "platform",
    "language",
    "languages",
    "hardwareConcurrency",
    "deviceMemory",
    "maxTouchPoints",
    "webdriver",
    "plugins",
    "mimeTypes",
    "vendor",
    "cookieEnabled",
    "doNotTrack",
    "pdfViewerEnabled",
    "userAgentData",
  ]);
  hookGet(screen, "screen", ["width", "height", "availWidth", "availHeight", "colorDepth", "pixelDepth"]);
  hookGet(window, "win", [
    "innerWidth",
    "innerHeight",
    "outerWidth",
    "outerHeight",
    "devicePixelRatio",
    "chrome",
    "OfflineAudioContext",
    "AudioContext",
    "RTCPeerConnection",
    "Worker",
    "SharedWorker",
    "OffscreenCanvas",
  ]);

  // Hook canvas
  const cproto = HTMLCanvasElement.prototype;
  const ogc = cproto.getContext;
  cproto.getContext = function (type, ...rest) {
    push({ t: "getContext", type: String(type), w: this.width, h: this.height });
    const ctx = ogc.call(this, type, ...rest);
    if (ctx && (type === "webgl" || type === "experimental-webgl")) {
      const oge = ctx.getExtension?.bind(ctx);
      if (oge) {
        ctx.getExtension = function (n) {
          const r = oge(n);
          push({ t: "gl.ext", n, ok: !!r });
          return r;
        };
      }
      const ogp = ctx.getParameter?.bind(ctx);
      if (ogp) {
        ctx.getParameter = function (p) {
          const r = ogp(p);
          push({
            t: "gl.param",
            p,
            r: typeof r === "string" ? r.slice(0, 100) : r,
          });
          return r;
        };
      }
    }
    if (ctx && type === "2d") {
      const otd = this.toDataURL?.bind(this);
      if (otd && !this.__hookedTd) {
        this.__hookedTd = true;
        this.toDataURL = function (...a) {
          const r = otd(...a);
          push({ t: "toDataURL", len: r?.length, head: r?.slice(0, 40) });
          return r;
        };
      }
    }
    return ctx;
  };

  // OfflineAudio
  if (window.OfflineAudioContext) {
    const Orig = window.OfflineAudioContext;
    window.OfflineAudioContext = function (...args) {
      push({ t: "OfflineAudioContext", args });
      const ctx = new Orig(...args);
      const osr = ctx.startRendering?.bind(ctx);
      if (osr) {
        ctx.startRendering = function () {
          push({ t: "audio.startRendering" });
          return osr().then((buf) => {
            try {
              const d = buf.getChannelData(0);
              let s = 0;
              for (let i = 0; i < Math.min(d.length, 1000); i++) s += Math.abs(d[i]);
              push({ t: "audio.sum", s, len: d.length, rate: buf.sampleRate });
            } catch (e) {
              push({ t: "audio.err", m: e.message });
            }
            return buf;
          });
        };
      }
      return ctx;
    };
    window.OfflineAudioContext.prototype = Orig.prototype;
  }

  // performance.now precision sample
  const times = [];
  for (let i = 0; i < 20; i++) times.push(performance.now());
  push({ t: "perf.sample", times: times.map((x) => x % 1) });

  const html = document.documentElement.innerHTML;
  const start = html.indexOf("key: 'ds:4'");
  const chunk = html.slice(start, start + 250000);
  const dataPart = chunk.slice(chunk.indexOf("data:") + 5);
  const data = new Function(
    "return (" + dataPart.slice(0, dataPart.indexOf(", sideChannel")) + ")"
  )();
  const program = data[4][4];
  const bg = window.botguard;
  const emptyFns = [() => {}, () => {}, () => {}, () => {}];

  const token = await new Promise((resolve) => {
    const t = setTimeout(() => resolve(null), 18000);
    let snap = null;
    bg.a(
      program,
      (s) => {
        snap = s;
      },
      true,
      undefined,
      () => {},
      [[], []],
      "",
      false,
      emptyFns
    );
    setTimeout(() => {
      if (typeof snap === "function") {
        snap((tok) => {
          clearTimeout(t);
          resolve(String(tok));
        }, [null, null, null, null]);
      } else {
        clearTimeout(t);
        resolve(null);
      }
    }, 3000);
  });

  // Aggregate counts
  const counts = {};
  for (const row of log) {
    const k = row.t + (row.k ? "." + row.k : row.n ? "." + row.n : row.type ? "." + row.type : "");
    counts[k] = (counts[k] || 0) + 1;
  }

  return {
    tokenLen: token?.length,
    bang: token?.startsWith("!"),
    head: token?.slice(0, 48),
    counts,
    log: log.slice(0, 400),
  };
});

writeFileSync(SCRATCH + "/deep_signal_hook.json", JSON.stringify(result, null, 2));
console.log(
  "token",
  result.bang,
  result.tokenLen,
  "log",
  result.log?.length,
  "counts",
  JSON.stringify(result.counts, null, 2)
);
await browser.close();
