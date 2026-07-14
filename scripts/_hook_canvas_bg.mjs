/**
 * During Chrome BotGuard mint, log all canvas 2d/webgl ops + final toDataURL lengths.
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
  window.__CV = [];
  const push = (o) => {
    if (window.__CV.length < 500) window.__CV.push(o);
  };

  const hookProto = (proto, name) => {
    if (!proto) return;
    for (const key of Object.getOwnPropertyNames(proto)) {
      try {
        const desc = Object.getOwnPropertyDescriptor(proto, key);
        if (!desc || typeof desc.value !== "function") continue;
        if (key === "constructor") continue;
        const orig = desc.value;
        proto[key] = function (...args) {
          if (
            /fill|stroke|fillText|strokeText|drawImage|getImageData|putImageData|toDataURL|toBlob|measureText|arc|rect|bezier|quadratic|transform|setTransform|fillRect|clearRect/.test(
              key
            )
          ) {
            push({
              api: name + "." + key,
              args: args.map((a) => {
                if (typeof a === "string") return a.slice(0, 80);
                if (typeof a === "number" || typeof a === "boolean") return a;
                if (a && a.tagName) return a.tagName;
                return typeof a;
              }),
            });
          }
          const r = orig.apply(this, args);
          if (key === "toDataURL" && typeof r === "string") {
            push({ api: name + ".toDataURL.result", len: r.length, head: r.slice(0, 60) });
          }
          if (key === "measureText" && r) {
            push({ api: name + ".measureText.result", width: r.width });
          }
          return r;
        };
      } catch {}
    }
  };

  // Delay hook until document ready
  document.addEventListener("DOMContentLoaded", () => {
    try {
      hookProto(CanvasRenderingContext2D.prototype, "2d");
      hookProto(HTMLCanvasElement.prototype, "canvas");
      if (window.WebGLRenderingContext) hookProto(WebGLRenderingContext.prototype, "webgl");
    } catch (e) {
      push({ err: e.message });
    }
  });
});

const authUrl = OPENAUTH.authorizeBase + "cv" + Math.random().toString(36).slice(2);
await page.goto(authUrl, { waitUntil: "networkidle2", timeout: 60000 });
const gl = await page.waitForSelector('a[href*="/google/authorize"]', { timeout: 8000 });
await Promise.all([
  page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: 60000 }).catch(() => {}),
  gl.click(),
]);
await page.waitForSelector("#identifierId", { visible: true, timeout: 30000 });
await new Promise((r) => setTimeout(r, 1500));

// Ensure hooks (DOMContentLoaded may have passed)
await page.evaluate(() => {
  if (!window.__CV) window.__CV = [];
  const push = (o) => {
    if (window.__CV.length < 800) window.__CV.push(o);
  };
  const hookProto = (proto, name) => {
    if (!proto || proto.__cvHooked) return;
    proto.__cvHooked = true;
    for (const key of Object.getOwnPropertyNames(proto)) {
      try {
        const desc = Object.getOwnPropertyDescriptor(proto, key);
        if (!desc || typeof desc.value !== "function" || key === "constructor") continue;
        const orig = desc.value;
        proto[key] = function (...args) {
          if (
            /fillText|strokeText|toDataURL|getImageData|measureText|fillRect|drawImage|getParameter|getExtension|readPixels/.test(
              key
            )
          ) {
            push({
              api: name + "." + key,
              args: args.slice(0, 6).map((a) => {
                if (typeof a === "string") return a.slice(0, 100);
                if (typeof a === "number" || typeof a === "boolean") return a;
                return typeof a;
              }),
            });
          }
          const r = orig.apply(this, args);
          if (key === "toDataURL" && typeof r === "string") {
            push({ api: "toDataURL.len", len: r.length, head: r.slice(0, 50) });
          }
          if (key === "getParameter") {
            push({ api: "webgl.getParameter", pname: args[0], result: r });
          }
          return r;
        };
      } catch {}
    }
  };
  hookProto(CanvasRenderingContext2D.prototype, "2d");
  hookProto(HTMLCanvasElement.prototype, "canvas");
  if (window.WebGLRenderingContext) hookProto(WebGLRenderingContext.prototype, "webgl");
});

// mint
const mint = await page.evaluate(async () => {
  window.__CV = [];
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
    }, 2500);
  });
  return { tokenLen: token?.length, bang: token?.startsWith("!"), ops: window.__CV };
});

writeFileSync(SCRATCH + "/canvas_bg_ops.json", JSON.stringify(mint, null, 2));
console.log("token", mint.tokenLen, mint.bang, "ops", mint.ops?.length);
const counts = {};
for (const o of mint.ops || []) {
  const k = o.api || "other";
  counts[k] = (counts[k] || 0) + 1;
}
console.log("api counts", counts);
// show unique fillText strings
const texts = (mint.ops || []).filter((o) => o.api === "2d.fillText").map((o) => o.args);
console.log("fillText", JSON.stringify(texts.slice(0, 30)));
console.log(
  "toDataURL lens",
  (mint.ops || []).filter((o) => o.api === "toDataURL.len").map((o) => o.len)
);
console.log(
  "getParameter sample",
  (mint.ops || []).filter((o) => o.api === "webgl.getParameter").slice(0, 20)
);

await browser.close();
