/**
 * Hook WebGL draw/readPixels/shader during Chrome BotGuard mint.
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

const authUrl = OPENAUTH.authorizeBase + "gd" + Math.random().toString(36).slice(2);
await page.goto(authUrl, { waitUntil: "networkidle2", timeout: 60000 });
const gls = await page.waitForSelector('a[href*="/google/authorize"]', { timeout: 8000 });
await Promise.all([
  page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: 60000 }).catch(() => {}),
  gls.click(),
]);
await page.waitForSelector("#identifierId", { visible: true, timeout: 30000 });
await page.type("#identifierId", "probe@example.com", { delay: 10 });
await new Promise((r) => setTimeout(r, 500));

const result = await page.evaluate(async () => {
  const log = [];
  const push = (o) => {
    if (log.length < 500) log.push(o);
  };

  const hookGl = (gl) => {
    if (!gl || gl.__h) return gl;
    gl.__h = true;
    for (const k of [
      "drawArrays",
      "drawElements",
      "readPixels",
      "shaderSource",
      "compileShader",
      "linkProgram",
      "useProgram",
      "getShaderParameter",
      "getProgramParameter",
      "bufferData",
      "texImage2D",
      "clear",
      "clearColor",
      "getParameter",
      "getExtension",
      "getSupportedExtensions",
      "createShader",
      "createProgram",
      "createBuffer",
      "bindBuffer",
      "vertexAttribPointer",
      "enableVertexAttribArray",
      "uniform1f",
      "uniform2f",
      "getUniformLocation",
    ]) {
      if (typeof gl[k] !== "function") continue;
      const orig = gl[k].bind(gl);
      gl[k] = function (...args) {
        const summary = args.map((a) => {
          if (typeof a === "string") return a.slice(0, 60);
          if (typeof a === "number" || typeof a === "boolean") return a;
          if (a && a.constructor) return a.constructor.name;
          return typeof a;
        });
        push({ api: k, args: summary });
        try {
          const r = orig(...args);
          if (k === "getParameter") push({ api: "getParameter.ret", p: args[0], r: typeof r === "string" ? r.slice(0, 80) : r });
          if (k === "readPixels") push({ api: "readPixels.done" });
          return r;
        } catch (e) {
          push({ api: k + ".err", m: e.message });
          throw e;
        }
      };
    }
    return gl;
  };

  const og = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
    push({ t: "getContext", type: String(type), w: this.width, h: this.height });
    const ctx = og.call(this, type, ...rest);
    if (ctx && /webgl/i.test(String(type))) return hookGl(ctx);
    if (ctx && type === "2d") {
      const methods = ["fillText", "fillRect", "strokeText", "measureText", "getImageData", "putImageData"];
      for (const m of methods) {
        if (typeof ctx[m] !== "function") continue;
        const o = ctx[m].bind(ctx);
        ctx[m] = function (...a) {
          push({ api: "2d." + m, a0: typeof a[0] === "string" ? a[0].slice(0, 40) : a[0] });
          return o(...a);
        };
      }
      const otd = this.toDataURL.bind(this);
      this.toDataURL = function (...a) {
        const r = otd(...a);
        push({ api: "toDataURL", len: r.length });
        return r;
      };
    }
    return ctx;
  };

  // OfflineAudio
  if (window.OfflineAudioContext) {
    const O = window.OfflineAudioContext;
    window.OfflineAudioContext = function (...a) {
      push({ t: "OAC", a });
      return new O(...a);
    };
    window.OfflineAudioContext.prototype = O.prototype;
  }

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
    }, 2800);
  });

  const counts = {};
  for (const row of log) {
    const k = row.api || row.t || "?";
    counts[k] = (counts[k] || 0) + 1;
  }
  return { tokenLen: token?.length, bang: token?.startsWith("!"), counts, log: log.slice(0, 200) };
});

writeFileSync(SCRATCH + "/hook_gl_draw.json", JSON.stringify(result, null, 2));
console.log(JSON.stringify(result.counts, null, 2));
console.log("bang", result.bang, result.tokenLen);
await browser.close();
