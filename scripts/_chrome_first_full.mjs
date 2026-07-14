/**
 * Chrome first-snap: full nav + gl params + sync dims during asyncSnap.
 * Research only — establishes host values for env.js parity.
 */
import { readFileSync, writeFileSync } from "node:fs";
import puppeteer from "puppeteer";
import {
  CookieJar,
  resolveProxy,
  installProxy,
  jarFetch,
  absUrl,
} from "../src/httpJar.js";
import { extractBotguardPack } from "../src/botguardMint.js";
import { CHROME_UA, OPENAUTH } from "../src/env.js";
import { parseAccounts } from "../src/accountParser.js";

const S =
  process.env.OPENCODE_SCRATCH ||
  "C:/Users/93715/AppData/Local/Temp/grok-goal-449fced5b757/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
installProxy(resolveProxy());

const jar = new CookieJar();
const auth =
  OPENAUTH.authorizeBase + "nv" + Math.random().toString(36).slice(2);
let r = await jarFetch(jar, auth);
r = await jarFetch(jar, OPENAUTH.googleAuthorize, { referer: auth });
let loc = absUrl(OPENAUTH.googleAuthorize, r.headers.get("location"));
r = await jarFetch(jar, loc);
loc = absUrl(loc, r.headers.get("location"));
let pageUrl = loc;
while (loc && r.status >= 300 && r.status < 400) {
  pageUrl = loc;
  r = await jarFetch(jar, loc);
  const n = absUrl(loc, r.headers.get("location"));
  if (!n) break;
  loc = n;
}
const html = await r.text();
const pack = extractBotguardPack(html);

const browser = await puppeteer.launch({
  headless: "new",
  args: [
    "--disable-blink-features=AutomationControlled",
    "--proxy-server=http://127.0.0.1:7897",
  ],
});
const page = await browser.newPage();
await page.setUserAgent(CHROME_UA);
await page.setViewport({ width: 1525, height: 904, deviceScaleFactor: 1.5 });
const aurl =
  OPENAUTH.authorizeBase + "nvc" + Math.random().toString(36).slice(2);
await page.goto(aurl, { waitUntil: "networkidle2", timeout: 90000 });
await page.waitForSelector('a[href*="/google/authorize"]', { timeout: 15000 });
await Promise.all([
  page
    .waitForNavigation({ waitUntil: "domcontentloaded", timeout: 90000 })
    .catch(() => {}),
  page.click('a[href*="/google/authorize"]'),
]);
await page.waitForSelector("#identifierId", { timeout: 60000 });
for (let i = 0; i < 50; i++) {
  if (await page.evaluate(() => !!(window.botguard && window.botguard.a)))
    break;
  await new Promise((res) => setTimeout(res, 300));
}

const out = await page.evaluate(
  async (interp, program, email) => {
    const nav = {
      languages: [...(navigator.languages || [])],
      language: navigator.language,
      deviceMemory: navigator.deviceMemory,
      hardwareConcurrency: navigator.hardwareConcurrency,
      maxTouchPoints: navigator.maxTouchPoints,
      webdriver: navigator.webdriver,
      platform: navigator.platform,
      plugins: navigator.plugins?.length,
      mimeTypes: navigator.mimeTypes?.length,
      ua: navigator.userAgent.slice(0, 100),
    };
    const win = {
      dpr: devicePixelRatio,
      inner: [innerWidth, innerHeight],
      outer: [outerWidth, outerHeight],
      screenXY: [screenX, screenY],
      screen: [
        screen.width,
        screen.height,
        screen.colorDepth,
        screen.availWidth,
        screen.availLeft,
        screen.availTop,
      ],
      bars: [
        locationbar?.visible,
        menubar?.visible,
        personalbar?.visible,
        scrollbars?.visible,
        statusbar?.visible,
        toolbar?.visible,
      ],
    };

    const t0 = Date.now();
    const log = [];
    const push = (k, e) => {
      if (log.length < 200) log.push({ t: Date.now() - t0, k, ...(e || {}) });
    };

    const oce = document.createElement.bind(document);
    document.createElement = function (tag, ...a) {
      const el = oce(tag, ...a);
      const tn = String(tag).toLowerCase();
      push("create." + tn);
      if (["span", "a", "canvas", "audio", "video", "iframe"].includes(tn)) {
        const probe = () => {
          try {
            const rect = el.getBoundingClientRect();
            const cs = getComputedStyle(el);
            push("dim." + tn, {
              text: String(el.textContent || "").slice(0, 20),
              ow: el.offsetWidth,
              oh: el.offsetHeight,
              gbcr: [rect.width, rect.height],
              fontSize: cs.fontSize,
              fontFamily: (cs.fontFamily || "").slice(0, 50),
              display: cs.display,
              visibility: cs.visibility,
              w: el.width,
              h: el.height,
              videoW: el.videoWidth,
              videoH: el.videoHeight,
            });
          } catch (err) {
            push("dim.err", { tag: tn, err: String(err.message) });
          }
        };
        queueMicrotask(probe);
        setTimeout(probe, 0);
      }
      return el;
    };

    const og = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...a) {
      push("getContext." + type, { w: this.width, h: this.height });
      const ctx = og.call(this, type, ...a);
      if (ctx && String(type).includes("webgl") && !ctx.__fs) {
        ctx.__fs = true;
        const op = ctx.getParameter?.bind(ctx);
        if (op) {
          ctx.getParameter = function (p) {
            const v = op(p);
            push("gl.param", {
              p,
              v:
                v == null
                  ? null
                  : typeof v === "string"
                    ? v.slice(0, 100)
                    : typeof v === "number"
                      ? v
                      : String(v).slice(0, 40),
            });
            return v;
          };
        }
        const oe = ctx.getExtension?.bind(ctx);
        if (oe) {
          ctx.getExtension = function (n) {
            push("gl.ext", { n: String(n) });
            return oe(n);
          };
        }
      }
      if (ctx && type === "2d" && !ctx.__fs2) {
        ctx.__fs2 = true;
        for (const m of ["fillText", "measureText", "getImageData"]) {
          if (typeof ctx[m] === "function") {
            const om = ctx[m].bind(ctx);
            ctx[m] = function (...x) {
              push("2d." + m, {
                a0:
                  typeof x[0] === "string"
                    ? x[0].slice(0, 30)
                    : typeof x[0],
              });
              return om(...x);
            };
          }
        }
      }
      return ctx;
    };

    if (!window.botguard?.a) eval(interp);
    const bg = window.botguard;
    const el = document.querySelector("#identifierId");
    if (el) {
      el.value = email;
      el.setAttribute("data-initial-value", email);
    }
    try {
      bg.f(() => {});
      bg.f(() => {});
    } catch {
      /* ignore */
    }

    let asyncSnap = null;
    bg.a(
      program,
      (s) => {
        if (typeof s === "function") asyncSnap = s;
      },
      true,
      undefined,
      () => {},
      [[], []],
      "",
      false,
      [() => {}, () => {}, () => {}, () => {}]
    );

    await new Promise((res) => setTimeout(res, 140));
    let tok = null;
    if (typeof asyncSnap === "function") {
      await new Promise((resolve) => {
        const to = setTimeout(resolve, 300);
        try {
          asyncSnap((s) => {
            if (typeof s === "string" && s.startsWith("!")) tok = s;
            clearTimeout(to);
            resolve();
          }, [null, null, null, null]);
        } catch {
          clearTimeout(to);
          resolve();
        }
      });
    }

    let r52 = null;
    if (tok?.startsWith("!")) {
      let b = tok.slice(1).replace(/-/g, "+").replace(/_/g, "/");
      while (b.length % 4) b += "=";
      const raw = atob(b);
      const buf = new Uint8Array(raw.length);
      for (let i = 0; i < raw.length; i++) buf[i] = raw.charCodeAt(i);
      const dv = new DataView(buf.buffer);
      for (let i = 85; i < 140 && i < buf.length - 8; i++) {
        if (buf[i] !== 0x52) continue;
        const next = dv.getUint32(i + 1);
        if (next <= 0 || next > 4000) continue;
        const prev = dv.getUint32(i - 4);
        r52 = {
          prev,
          next,
          bodyLen: Math.max(0, next - 6),
          marker: [...buf.slice(i + 5, i + 11)]
            .map((x) => x.toString(16).padStart(2, "0"))
            .join(""),
          AAAA: tok.includes("AAAA"),
        };
        break;
      }
    }

    return {
      nav,
      win,
      r52,
      tokLen: tok?.length || 0,
      log: log.slice(0, 150),
      t: Date.now() - t0,
    };
  },
  pack.interpreter,
  pack.program,
  acc.email
);

await browser.close();
writeFileSync(S + "/chrome_first_full.json", JSON.stringify(out, null, 2));
const summary = {
  nav: out.nav,
  win: out.win,
  r52: out.r52,
  tokLen: out.tokLen,
  creates: out.log.filter((x) => String(x.k).startsWith("create")).map((x) => x.k),
  gl: out.log.filter(
    (x) =>
      String(x.k).startsWith("gl") ||
      String(x.k).startsWith("2d") ||
      String(x.k).startsWith("getContext")
  ),
  dims: out.log.filter((x) => String(x.k).startsWith("dim")),
};
console.log(JSON.stringify(summary, null, 2));
