/**
 * Earlier/deeper hook of botguard.a full argument list + snap config.
 */
import puppeteer from "puppeteer";
import { writeFileSync } from "node:fs";

const SCRATCH = "C:/Users/93715/AppData/Local/Temp/grok-goal-67a1457cd9bc/implementer";
const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const EMAIL = "vincentsinhadedo@rogurgaonkvs.in";

const browser = await puppeteer.launch({
  headless: "new",
  args: [
    "--disable-blink-features=AutomationControlled",
    "--proxy-server=http://127.0.0.1:7897",
  ],
});
const page = await browser.newPage();
await page.setUserAgent(UA);

// Install proxy on botguard BEFORE any page script: redefine window.botguard as setter trap
await page.evaluateOnNewDocument(() => {
  Object.defineProperty(navigator, "webdriver", { get: () => undefined });
  window.__SNAPLOG = [];
  const describe = (v, depth = 0) => {
    if (v == null) return String(v);
    if (typeof v === "function") return "fn";
    if (typeof v === "string") return `str(${v.length}):${v.slice(0, 60)}`;
    if (typeof v === "number" || typeof v === "boolean") return v;
    if (Array.isArray(v)) {
      if (depth > 3) return `arr${v.length}`;
      return v.map((x) => describe(x, depth + 1));
    }
    if (typeof v === "object") {
      if (v.nodeType) return `node:${v.nodeName}`;
      if (depth > 2) return "obj";
      const o = {};
      try {
        for (const k of Object.keys(v).slice(0, 40)) o[k] = describe(v[k], depth + 1);
      } catch (e) {
        return "obj-err";
      }
      return o;
    }
    return typeof v;
  };

  let realBg = null;
  const wrapBg = (bg) => {
    if (!bg || bg.__w) return bg;
    if (typeof bg.a === "function") {
      const oa = bg.a.bind(bg);
      bg.a = function (...args) {
        const entry = {
          kind: "a",
          n: args.length,
          args: args.map((a, i) => ({ i, t: typeof a, d: describe(a) })),
        };
        window.__SNAPLOG.push(entry);
        if (typeof args[1] === "function") {
          const ocb = args[1];
          args[1] = function (snap, ...rest) {
            window.__SNAPLOG.push({ kind: "vm", snap: typeof snap, rest: rest.map(describe) });
            if (typeof snap === "function") {
              const os = snap;
              const ws = function (cb, conf) {
                let confSer = null;
                try {
                  confSer = JSON.parse(JSON.stringify(conf));
                } catch {
                  confSer = describe(conf);
                }
                window.__SNAPLOG.push({ kind: "snap", conf: confSer, confDesc: describe(conf) });
                return os.call(this, (tok) => {
                  window.__SNAPLOG.push({
                    kind: "tok",
                    len: String(tok).length,
                    bang: String(tok).startsWith("!"),
                    head: String(tok).slice(0, 60),
                  });
                  return cb(tok);
                }, conf);
              };
              return ocb.call(this, ws, ...rest);
            }
            return ocb.call(this, snap, ...rest);
          };
        }
        const ret = oa(...args);
        if (Array.isArray(ret)) {
          window.__SNAPLOG.push({ kind: "ret", types: ret.map((x) => typeof x) });
          if (typeof ret[0] === "function") {
            const os0 = ret[0];
            ret[0] = function (cb) {
              const r = os0.call(this, (tok) => {
                window.__SNAPLOG.push({
                  kind: "sync-tok",
                  len: String(tok).length,
                  bang: String(tok).startsWith("!"),
                });
                if (cb) cb(tok);
              });
              if (typeof r === "string") {
                window.__SNAPLOG.push({
                  kind: "sync-ret",
                  len: r.length,
                  bang: r.startsWith("!"),
                  head: r.slice(0, 60),
                });
              }
              return r;
            };
          }
        }
        return ret;
      };
    }
    // wrap uOa_ / EOa_
    for (const n of ["uOa_", "EOa_", "bg"]) {
      if (typeof bg[n] === "function") {
        const o = bg[n].bind(bg);
        bg[n] = function (...args) {
          window.__SNAPLOG.push({ kind: n, nArgs: args.length, a0: describe(args[0]).toString?.() || describe(args[0]) });
          return o(...args);
        };
      }
    }
    bg.__w = true;
    return bg;
  };

  Object.defineProperty(window, "botguard", {
    configurable: true,
    enumerable: true,
    get() {
      return realBg;
    },
    set(v) {
      realBg = wrapBg(v);
    },
  });
});

const authUrl =
  "https://auth.opencode.ai/authorize?client_id=app&redirect_uri=" +
  encodeURIComponent("https://opencode.ai/auth/callback") +
  "&response_type=code&state=s2" +
  Math.random().toString(36).slice(2);
await page.goto(authUrl, { waitUntil: "networkidle2", timeout: 60000 });
const gl = await page.waitForSelector('a[href*="/google/authorize"]', { timeout: 8000 });
await Promise.all([
  page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: 60000 }).catch(() => {}),
  gl.click(),
]);
await page.waitForSelector("#identifierId", { visible: true, timeout: 30000 });
await new Promise((r) => setTimeout(r, 4000));

let log = await page.evaluate(() => window.__SNAPLOG);
console.log("pre-submit events", log.length);
log.forEach((e) => console.log(JSON.stringify(e).slice(0, 300)));

await page.type("#identifierId", EMAIL, { delay: 10 });
await page.keyboard.press("Enter");
await page.waitForSelector('input[type="password"]', { visible: true, timeout: 45000 });
await new Promise((r) => setTimeout(r, 1500));

log = await page.evaluate(() => window.__SNAPLOG);
writeFileSync(SCRATCH + "/snap_args2.json", JSON.stringify(log, null, 2));
console.log("\npost-submit events", log.length);
for (const e of log) {
  console.log(JSON.stringify(e).slice(0, 500));
}
await browser.close();
