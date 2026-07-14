/**
 * Wrap botguard.a before identity scripts: use CDP scriptNewWorld + early binding.
 * Capture asyncSnap conf by proxying the snap function when VM invokes it.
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

// Very early: redefine botguard setter
await page.evaluateOnNewDocument(() => {
  Object.defineProperty(navigator, "webdriver", { get: () => undefined });
  window.__LOG = [];
  const desc = (v, d = 0) => {
    if (v == null) return String(v);
    if (typeof v === "function") return "fn";
    if (typeof v === "string")
      return v.startsWith("!") ? `!tok(${v.length})` : v.length > 60 ? `s${v.length}` : v;
    if (typeof v === "number" || typeof v === "boolean") return v;
    if (Array.isArray(v)) return d > 3 ? `a${v.length}` : v.map((x) => desc(x, d + 1));
    if (typeof v === "object") {
      if (v.nodeType) return v.nodeName;
      if (d > 2) return "o";
      const o = {};
      try {
        for (const k of Object.keys(v).slice(0, 20)) o[k] = desc(v[k], d + 1);
      } catch {}
      return o;
    }
    return typeof v;
  };

  function wrapBg(bg) {
    if (!bg || bg.__h) return bg;
    for (const name of ["a", "uOa_", "EOa_"]) {
      if (typeof bg[name] !== "function") continue;
      const orig = bg[name].bind(bg);
      bg[name] = function (...args) {
        window.__LOG.push({ kind: name, n: args.length, args: args.map(desc) });
        if (typeof args[1] === "function") {
          const cb = args[1];
          args[1] = function (snap, a2, a3, a4) {
            window.__LOG.push({
              kind: name + "-vm",
              types: [snap, a2, a3, a4].map((x) => typeof x),
            });
            if (typeof snap === "function") {
              const proxy = new Proxy(snap, {
                apply(target, thisArg, argList) {
                  const [cb2, conf] = argList;
                  let confSer;
                  try {
                    confSer = JSON.parse(JSON.stringify(conf));
                  } catch {
                    confSer = desc(conf);
                  }
                  window.__LOG.push({
                    kind: "SNAP",
                    conf: confSer,
                    confRaw: desc(conf),
                    nArgs: argList.length,
                  });
                  const wrappedCb =
                    typeof cb2 === "function"
                      ? function (tok) {
                          window.__LOG.push({
                            kind: "TOK",
                            len: String(tok).length,
                            bang: String(tok).startsWith("!"),
                          });
                          return cb2.apply(this, arguments);
                        }
                      : cb2;
                  return Reflect.apply(target, thisArg, [wrappedCb, conf]);
                },
              });
              return cb.call(this, proxy, a2, a3, a4);
            }
            return cb.call(this, snap, a2, a3, a4);
          };
        }
        const ret = orig(...args);
        if (Array.isArray(ret)) {
          window.__LOG.push({ kind: name + "-ret", types: ret.map((x) => typeof x) });
          if (typeof ret[0] === "function") {
            const s0 = ret[0];
            ret[0] = function (cb) {
              const r = s0.call(this, function (tok) {
                window.__LOG.push({
                  kind: "SYNC-TOK",
                  len: String(tok).length,
                  bang: String(tok).startsWith("!"),
                });
                if (cb) return cb.apply(this, arguments);
              });
              if (typeof r === "string")
                window.__LOG.push({
                  kind: "SYNC-RET",
                  len: r.length,
                  bang: r.startsWith("!"),
                });
              return r;
            };
          }
        }
        return ret;
      };
    }
    bg.__h = true;
    window.__LOG.push({ kind: "wrapped-ok" });
    return bg;
  }

  let store = undefined;
  Object.defineProperty(window, "botguard", {
    configurable: true,
    enumerable: true,
    get() {
      return store;
    },
    set(v) {
      store = wrapBg(v);
    },
  });
});

const authUrl =
  "https://auth.opencode.ai/authorize?client_id=app&redirect_uri=" +
  encodeURIComponent("https://opencode.ai/auth/callback") +
  "&response_type=code&state=d" +
  Math.random().toString(36).slice(2);
await page.goto(authUrl, { waitUntil: "networkidle2", timeout: 60000 });
const gl = await page.waitForSelector('a[href*="/google/authorize"]', { timeout: 8000 });
await Promise.all([
  page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: 60000 }).catch(() => {}),
  gl.click(),
]);
await page.waitForSelector("#identifierId", { visible: true, timeout: 30000 });
await new Promise((r) => setTimeout(r, 2500));

// Pre-submit: call a like we do and log
const pre = await page.evaluate(async () => {
  const html = document.documentElement.innerHTML;
  const start = html.indexOf("key: 'ds:4'");
  const chunk = html.slice(start, start + 250000);
  const dataPart = chunk.slice(chunk.indexOf("data:") + 5);
  const data = new Function("return (" + dataPart.slice(0, dataPart.indexOf(", sideChannel")) + ")")();
  const program = data[4][4];
  const bg = window.botguard;
  const before = window.__LOG.length;
  await new Promise((resolve) => {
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
      [() => {}, () => {}, () => {}, () => {}]
    );
    setTimeout(() => {
      if (typeof snap === "function") {
        snap((tok) => {
          window.__LOG.push({ kind: "manual-tok", len: String(tok).length });
          resolve();
        }, [null, null, null, null]);
      } else resolve();
    }, 3000);
  });
  return window.__LOG.slice(before);
});
console.log("pre-manual", JSON.stringify(pre, null, 2));

await page.type("#identifierId", EMAIL, { delay: 20 });
await page.keyboard.press("Enter");
await page.waitForSelector('input[type="password"]', { visible: true, timeout: 45000 });
await new Promise((r) => setTimeout(r, 1000));

const log = await page.evaluate(() => window.__LOG);
writeFileSync(SCRATCH + "/snap_deep.json", JSON.stringify(log, null, 2));
console.log("total events", log.length);
log.filter((e) => ["a", "SNAP", "TOK", "SYNC-RET", "SYNC-TOK", "mi-json", "wrapped-ok", "manual-tok"].includes(e.kind) || e.kind?.includes("a")).forEach((e) =>
  console.log(JSON.stringify(e).slice(0, 500))
);
await browser.close();
