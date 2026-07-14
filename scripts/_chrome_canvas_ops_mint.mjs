/**
 * In Chrome: log canvas ops + UA reads during natural botguard mint.
 * Compare to jsdom (only 2 webgl getContext).
 */
import { writeFileSync, readFileSync } from "node:fs";
import puppeteer from "puppeteer";
import { CHROME_UA, OPENAUTH } from "../src/env.js";
import { parseAccounts } from "../src/accountParser.js";

const SCRATCH =
  "C:/Users/93715/AppData/Local/Temp/grok-goal-67a1457cd9bc/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];

const browser = await puppeteer.launch({
  headless: "new",
  args: ["--disable-blink-features=AutomationControlled", "--proxy-server=http://127.0.0.1:7897"],
});
const page = await browser.newPage();
await page.setUserAgent(CHROME_UA);
const authUrl = OPENAUTH.authorizeBase + "cc" + Math.random().toString(36).slice(2);
await page.goto(authUrl, { waitUntil: "networkidle2", timeout: 60000 });
const gl = await page.waitForSelector('a[href*="/google/authorize"]', { timeout: 10000 });
await Promise.all([
  page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: 60000 }).catch(() => {}),
  gl.click(),
]);
await page.waitForSelector("#identifierId", { timeout: 30000 });
await page.waitForFunction(() => window.botguard?.a, { timeout: 30000 });

await page.evaluate(() => {
  window.__clog = [];
  const push = (o) => window.__clog.push(o);
  const og = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (t, ...r) {
    push({ k: "getContext", t: String(t), w: this.width, h: this.height });
    const ctx = og.call(this, t, ...r);
    if (ctx && String(t).includes("webgl")) {
      const gp = ctx.getParameter.bind(ctx);
      ctx.getParameter = function (p) {
        const v = gp(p);
        if (p === 37445 || p === 37446 || p === 7936 || p === 7937)
          push({ k: "gl.param", p, v: String(v).slice(0, 100) });
        return v;
      };
      const rp = ctx.readPixels.bind(ctx);
      ctx.readPixels = function (...a) {
        rp(...a);
        const pix = a[a.length - 1];
        push({
          k: "readPixels",
          x: a[0],
          y: a[1],
          w: a[2],
          h: a[3],
          sample: pix && pix.length ? Array.from(pix).slice(0, 4) : null,
        });
      };
    }
    if (ctx && t === "2d") {
      const gi = ctx.getImageData.bind(ctx);
      ctx.getImageData = function (sx, sy, sw, sh, ...r) {
        push({ k: "getImageData", sx, sy, sw, sh, cw: this.canvas.width, ch: this.canvas.height });
        return gi(sx, sy, sw, sh, ...r);
      };
    }
    return ctx;
  };
  const otd = HTMLCanvasElement.prototype.toDataURL;
  HTMLCanvasElement.prototype.toDataURL = function (type, ...r) {
    const out = otd.call(this, type, ...r);
    push({ k: "toDataURL", type: type || "png", w: this.width, h: this.height, len: out.length });
    return out;
  };
  // UA counter
  let uaN = 0;
  const d = Object.getOwnPropertyDescriptor(Navigator.prototype, "userAgent");
  if (d?.get) {
    Object.defineProperty(Navigator.prototype, "userAgent", {
      configurable: true,
      enumerable: true,
      get() {
        uaN++;
        return d.get.call(this);
      },
    });
  }
  window.__uaN = () => uaN;
});

await page.click("#identifierId", { clickCount: 3 });
await page.keyboard.press("Backspace");
await page.type("#identifierId", acc.email, { delay: 14 });
await new Promise((r) => setTimeout(r, 1000));

const result = await page.evaluate(async () => {
  const html = document.documentElement.innerHTML;
  const start = html.indexOf("key: 'ds:4'");
  const chunk = html.slice(start, start + 250000);
  const dataPart = chunk.slice(chunk.indexOf("data:") + 5);
  const data = new Function(
    "return (" + dataPart.slice(0, dataPart.indexOf(", sideChannel")) + ")"
  )();
  const program = data[4][4];
  window.__clog = []; // reset for mint window only
  const emptyFns = [() => {}, () => {}, () => {}, () => {}];
  const token = await new Promise((resolve) => {
    const t = setTimeout(() => resolve(null), 16000);
    let snap = null;
    window.botguard.a(
      program,
      (s) => { snap = s; },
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
        snap((tok) => { clearTimeout(t); resolve(tok); }, [null, null, null, null]);
      } else {
        clearTimeout(t);
        resolve(null);
      }
    }, 3000);
  });
  return {
    log: window.__clog,
    logN: window.__clog.length,
    uaN: window.__uaN(),
    tokenLen: token?.length,
    bang: !!(token && token.startsWith("!")),
  };
});
await browser.close();
writeFileSync(SCRATCH + "/chrome_canvas_ops_mint.json", JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));
