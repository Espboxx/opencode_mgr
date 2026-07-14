/**
 * Deep hook of everything BotGuard might touch during mint in Chrome.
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

const authUrl = OPENAUTH.authorizeBase + "dh" + Math.random().toString(36).slice(2);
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
    if (log.length < 5000) log.push({ ...o, t: performance.now() });
  };

  // createElement
  const oce = document.createElement.bind(document);
  document.createElement = function (tag, ...rest) {
    push({ k: "createElement", tag: String(tag) });
    return oce(tag, ...rest);
  };

  // querySelector
  const oqs = document.querySelector.bind(document);
  document.querySelector = function (sel) {
    push({ k: "querySelector", sel: String(sel).slice(0, 80) });
    return oqs(sel);
  };

  // canvas getContext full
  const ogc = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
    push({ k: "canvas.getContext", type: String(type), w: this.width, h: this.height });
    const ctx = ogc.call(this, type, ...rest);
    if (ctx && /webgl/i.test(String(type)) && !ctx.__dh) {
      ctx.__dh = true;
      const ogp = ctx.getParameter.bind(ctx);
      ctx.getParameter = function (p) {
        const r = ogp(p);
        push({
          k: "gl.getParameter",
          p,
          r: typeof r === "string" ? r.slice(0, 140) : r,
        });
        return r;
      };
      const oge = ctx.getExtension.bind(ctx);
      ctx.getExtension = function (n) {
        const r = oge(n);
        push({ k: "gl.getExtension", n, ok: !!r });
        return r;
      };
      const ogs = ctx.getSupportedExtensions?.bind(ctx);
      if (ogs) {
        ctx.getSupportedExtensions = function () {
          const r = ogs();
          push({ k: "gl.getSupportedExtensions", n: r?.length });
          return r;
        };
      }
      for (const meth of [
        "clear",
        "clearColor",
        "readPixels",
        "drawArrays",
        "drawElements",
        "useProgram",
        "createShader",
        "shaderSource",
        "compileShader",
        "createProgram",
        "linkProgram",
        "getShaderParameter",
        "getProgramParameter",
        "texImage2D",
        "bindTexture",
        "viewport",
      ]) {
        if (typeof ctx[meth] === "function") {
          const om = ctx[meth].bind(ctx);
          ctx[meth] = function (...a) {
            push({ k: "gl." + meth, n: a.length });
            return om(...a);
          };
        }
      }
    }
    if (ctx && String(type) === "2d" && !ctx.__dh) {
      ctx.__dh = true;
      for (const meth of ["fillText", "strokeText", "fillRect", "measureText", "getImageData", "putImageData"]) {
        if (typeof ctx[meth] === "function") {
          const om = ctx[meth].bind(ctx);
          ctx[meth] = function (...a) {
            push({
              k: "2d." + meth,
              a0: typeof a[0] === "string" ? a[0].slice(0, 60) : typeof a[0],
            });
            return om(...a);
          };
        }
      }
      const otd = this.toDataURL.bind(this);
      this.toDataURL = function (...a) {
        const r = otd(...a);
        push({ k: "toDataURL", len: r.length });
        return r;
      };
    }
    return ctx;
  };

  // navigator getters via defineProperty on key props
  const navProps = [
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
    "userAgentData",
    "connection",
    "cookieEnabled",
  ];
  for (const p of navProps) {
    try {
      const desc = Object.getOwnPropertyDescriptor(Navigator.prototype, p) ||
        Object.getOwnPropertyDescriptor(navigator, p);
      if (!desc) continue;
      Object.defineProperty(navigator, p, {
        configurable: true,
        enumerable: true,
        get() {
          const v = desc.get ? desc.get.call(this) : desc.value;
          push({ k: "nav." + p, v: v == null || typeof v === "string" || typeof v === "number" || typeof v === "boolean" ? v : typeof v });
          return v;
        },
      });
    } catch {}
  }

  // Date / performance
  const opnow = performance.now.bind(performance);
  performance.now = function () {
    const v = opnow();
    if (log.filter((x) => x.k === "perf.now").length < 20) push({ k: "perf.now", v });
    return v;
  };

  // crypto
  if (crypto?.subtle?.digest) {
    const od = crypto.subtle.digest.bind(crypto.subtle);
    crypto.subtle.digest = function (algo, data) {
      push({ k: "subtle.digest", algo: String(algo), n: data?.byteLength || data?.length });
      return od(algo, data);
    };
  }
  if (crypto?.getRandomValues) {
    const ogr = crypto.getRandomValues.bind(crypto);
    crypto.getRandomValues = function (arr) {
      push({ k: "getRandomValues", n: arr?.length });
      return ogr(arr);
    };
  }

  // iframe
  const oappend = Element.prototype.appendChild;
  Element.prototype.appendChild = function (child) {
    if (child && child.tagName === "IFRAME") push({ k: "appendChild.iframe" });
    return oappend.call(this, child);
  };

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

  const counts = {};
  for (const e of log) counts[e.k] = (counts[e.k] || 0) + 1;

  return {
    tokenLen: token?.length,
    bang: token?.startsWith("!"),
    counts,
    log: log.slice(0, 400),
    glParams: log.filter((e) => e.k === "gl.getParameter"),
    navAccess: log.filter((e) => e.k.startsWith("nav.")),
  };
});

writeFileSync(SCRATCH + "/deep_bg_hooks.json", JSON.stringify(result, null, 2));
console.log("token", result.tokenLen, result.bang);
console.log("counts", result.counts);
console.log("glParams", JSON.stringify(result.glParams, null, 2));
console.log("navAccess", JSON.stringify(result.navAccess?.slice(0, 50), null, 2));
await browser.close();
