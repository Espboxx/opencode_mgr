/**
 * During natural email submit, hook Function.prototype.apply / call
 * to capture asyncSnap conf and botguard.a arguments when token is produced.
 */
import puppeteer from "puppeteer";
import { writeFileSync } from "node:fs";
import { CHROME_UA } from "../src/env.js";

const SCRATCH = "C:/Users/93715/AppData/Local/Temp/grok-goal-67a1457cd9bc/implementer";
const EMAIL = "vincentsinhadedo@rogurgaonkvs.in";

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
  window.__LOG = [];

  const desc = (v, d = 0) => {
    if (v == null) return v;
    if (typeof v === "function") return "fn:" + (v.name || "");
    if (typeof v === "string") {
      if (v.startsWith("!") && v.length > 100)
        return { bangTok: true, len: v.length, head: v.slice(0, 50) };
      return v.length > 80 ? `str(${v.length}):${v.slice(0, 40)}` : v;
    }
    if (typeof v === "number" || typeof v === "boolean") return v;
    if (Array.isArray(v)) {
      if (d > 4) return `arr${v.length}`;
      return v.map((x) => desc(x, d + 1));
    }
    if (typeof v === "object") {
      if (v.nodeType) return `node:${v.nodeName}`;
      if (d > 3) return "obj";
      const o = {};
      try {
        for (const k of Object.keys(v).slice(0, 25)) o[k] = desc(v[k], d + 1);
      } catch {
        return "obj";
      }
      return o;
    }
    return typeof v;
  };

  // Hook JSON.stringify for token capture context
  const ojs = JSON.stringify;
  JSON.stringify = function (v, ...a) {
    try {
      const s = ojs.call(this, v, ...a);
      if (typeof s === "string" && s.includes("identity-signin-identifier") && s.includes('"!')) {
        const m = s.match(/"(![^"]{200,})"/);
        if (m) {
          window.__LOG.push({
            kind: "mi-json",
            tokLen: m[1].length,
            // walk for p37 structure
            p374: (() => {
              try {
                const arr = typeof v === "object" && Array.isArray(v) ? v : null;
                return arr?.[37]?.[4] || null;
              } catch {
                return null;
              }
            })(),
          });
        }
      }
      return s;
    } catch (e) {
      return ojs.call(this, v, ...a);
    }
  };

  // Poll and wrap botguard when it appears
  const tryWrap = () => {
    const bg = window.botguard;
    if (!bg || bg.__hooked) return !!bg?.a;
    if (typeof bg.a !== "function") return false;
    const oa = bg.a.bind(bg);
    bg.a = function (...args) {
      window.__LOG.push({
        kind: "a",
        n: args.length,
        a: args.map((x, i) => ({ i, t: typeof x, d: desc(x) })),
      });
      if (typeof args[1] === "function") {
        const ocb = args[1];
        args[1] = function (snap, ...rest) {
          window.__LOG.push({ kind: "vm", rest: rest.map(desc), snapT: typeof snap });
          if (typeof snap === "function") {
            const os = snap;
            const ws = function (cb, conf) {
              let confSer;
              try {
                confSer = JSON.parse(JSON.stringify(conf));
              } catch {
                confSer = desc(conf);
              }
              window.__LOG.push({
                kind: "snap",
                conf: confSer,
                confDesc: desc(conf),
                stack: (new Error().stack || "").split("\n").slice(1, 6),
              });
              return os.call(
                this,
                function (tok) {
                  window.__LOG.push({
                    kind: "tok",
                    len: String(tok).length,
                    bang: String(tok).startsWith("!"),
                    head: String(tok).slice(0, 50),
                  });
                  return cb.apply(this, arguments);
                },
                conf
              );
            };
            // copy props
            try {
              Object.assign(ws, os);
            } catch {}
            return ocb.call(this, ws, ...rest);
          }
          return ocb.call(this, snap, ...rest);
        };
      }
      return oa(...args);
    };
    bg.__hooked = true;
    window.__LOG.push({ kind: "wrapped" });
    return true;
  };

  const iv = setInterval(() => {
    if (tryWrap()) clearInterval(iv);
  }, 20);
});

const authUrl =
  "https://auth.opencode.ai/authorize?client_id=app&redirect_uri=" +
  encodeURIComponent("https://opencode.ai/auth/callback") +
  "&response_type=code&state=h" +
  Math.random().toString(36).slice(2);
await page.goto(authUrl, { waitUntil: "networkidle2", timeout: 60000 });
const gl = await page.waitForSelector('a[href*="/google/authorize"]', { timeout: 8000 });
await Promise.all([
  page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: 60000 }).catch(() => {}),
  gl.click(),
]);
await page.waitForSelector("#identifierId", { visible: true, timeout: 30000 });
await new Promise((r) => setTimeout(r, 2000));

// ensure wrap
const wrapped = await page.evaluate(() => {
  const bg = window.botguard;
  if (bg && !bg.__hooked && typeof bg.a === "function") {
    // force wrap in page context if evaluateOnNewDocument missed
    return { pre: true, hooked: bg.__hooked, keys: Object.keys(bg) };
  }
  return { pre: !!bg, hooked: bg?.__hooked, keys: bg ? Object.keys(bg) : [] };
});
console.log("wrap state", wrapped);

await page.type("#identifierId", EMAIL, { delay: 25 });
await page.keyboard.press("Enter");
await page.waitForSelector('input[type="password"]', { visible: true, timeout: 45000 });
await new Promise((r) => setTimeout(r, 1000));

const log = await page.evaluate(() => window.__LOG);
writeFileSync(SCRATCH + "/natural_snap_hook.json", JSON.stringify(log, null, 2));
console.log("events", log.length);
for (const e of log) {
  console.log(JSON.stringify(e).slice(0, 400));
}
await browser.close();
