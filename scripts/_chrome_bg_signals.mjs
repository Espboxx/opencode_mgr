/**
 * During Chrome BotGuard mint, capture every fingerprint signal BotGuard touches.
 */
import puppeteer from "puppeteer";
import { writeFileSync } from "node:fs";
import { CHROME_UA, OPENAUTH } from "../src/env.js";

const SCRATCH = "C:/Users/93715/AppData/Local/Temp/grok-goal-67a1457cd9bc/implementer";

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

const authUrl = OPENAUTH.authorizeBase + "sg" + Math.random().toString(36).slice(2);
await page.goto(authUrl, { waitUntil: "networkidle2", timeout: 60000 });
const gl = await page.waitForSelector('a[href*="/google/authorize"]', { timeout: 8000 });
await Promise.all([
  page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: 60000 }).catch(() => {}),
  gl.click(),
]);
await page.waitForSelector("#identifierId", { visible: true, timeout: 30000 });
await new Promise((r) => setTimeout(r, 2000));

const result = await page.evaluate(async () => {
  const log = [];
  const push = (o) => {
    if (log.length < 2000) log.push(o);
  };

  // Hook canvas
  const cproto = HTMLCanvasElement.prototype;
  const origGC = cproto.getContext;
  cproto.getContext = function (type, ...rest) {
    push({ t: "getContext", type: String(type), w: this.width, h: this.height });
    const ctx = origGC.call(this, type, ...rest);
    if (ctx && String(type).includes("2d") && !ctx.__h) {
      ctx.__h = true;
      for (const k of ["fillText", "strokeText", "fillRect", "toDataURL", "measureText", "getImageData"]) {
        if (typeof ctx[k] !== "function" && k !== "toDataURL") continue;
      }
      const otd = this.toDataURL?.bind(this);
      if (otd && !this.__td) {
        this.__td = true;
        this.toDataURL = function (...a) {
          const r = otd(...a);
          push({ t: "toDataURL", len: r.length, head: r.slice(0, 50), w: this.width, h: this.height });
          return r;
        };
      }
      const oft = ctx.fillText?.bind(ctx);
      if (oft) {
        ctx.fillText = function (text, ...a) {
          push({ t: "fillText", text: String(text).slice(0, 80), font: ctx.font });
          return oft(text, ...a);
        };
      }
    }
    if (ctx && String(type).includes("webgl") && !ctx.__h) {
      ctx.__h = true;
      const ogp = ctx.getParameter?.bind(ctx);
      if (ogp) {
        ctx.getParameter = function (p) {
          const r = ogp(p);
          push({ t: "gl.getParameter", p, r: typeof r === "string" ? r.slice(0, 120) : r });
          return r;
        };
      }
      const oge = ctx.getExtension?.bind(ctx);
      if (oge) {
        ctx.getExtension = function (n) {
          const r = oge(n);
          push({ t: "gl.getExtension", n, ok: !!r });
          return r;
        };
      }
    }
    return ctx;
  };

  // Hook OfflineAudioContext
  const OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  if (OAC) {
    const Orig = OAC;
    window.OfflineAudioContext = function (...args) {
      push({ t: "OfflineAudioContext", args });
      const ctx = new Orig(...args);
      const osr = ctx.startRendering?.bind(ctx);
      if (osr) {
        ctx.startRendering = function () {
          push({ t: "startRendering" });
          return osr().then((buf) => {
            try {
              const d = buf.getChannelData(0);
              let s = 0;
              for (let i = 0; i < Math.min(d.length, 1000); i++) s += Math.abs(d[i]);
              push({ t: "audioBuf", len: d.length, sum: s });
            } catch (e) {
              push({ t: "audioBufErr", e: e.message });
            }
            return buf;
          });
        };
      }
      return ctx;
    };
    window.OfflineAudioContext.prototype = Orig.prototype;
  }

  // Hook crypto.subtle.digest
  if (crypto?.subtle?.digest) {
    const od = crypto.subtle.digest.bind(crypto.subtle);
    crypto.subtle.digest = function (algo, data) {
      push({ t: "subtle.digest", algo: String(algo), dataLen: data?.byteLength || data?.length });
      return od(algo, data);
    };
  }

  const html = document.documentElement.innerHTML;
  const start = html.indexOf("key: 'ds:4'");
  const chunk = html.slice(start, start + 250000);
  const dataPart = chunk.slice(chunk.indexOf("data:") + 5);
  const data = new Function("return (" + dataPart.slice(0, dataPart.indexOf(", sideChannel")) + ")")();
  const program = data[4][4];
  const bg = window.botguard;
  const emptyFns = [() => {}, () => {}, () => {}, () => {}];

  const token = await new Promise((resolve) => {
    const t = setTimeout(() => resolve(null), 15000);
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

  return {
    tokenLen: token?.length,
    bang: token?.startsWith("!"),
    head: token?.slice(0, 50),
    log,
  };
});

writeFileSync(SCRATCH + "/chrome_bg_signals.json", JSON.stringify(result, null, 2));
console.log("token", result.tokenLen, result.bang);
const counts = {};
for (const e of result.log || []) counts[e.t] = (counts[e.t] || 0) + 1;
console.log("counts", counts);
console.log(
  "sample",
  JSON.stringify(
    (result.log || []).filter((e) =>
      ["toDataURL", "fillText", "gl.getParameter", "OfflineAudioContext", "audioBuf", "subtle.digest"].includes(e.t)
    ).slice(0, 40),
    null,
    2
  )
);
await browser.close();
