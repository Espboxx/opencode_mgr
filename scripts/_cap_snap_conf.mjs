/**
 * Log-only: capture asyncSnap conf and token length for page-init a() and submit a().
 * Do not replace snap — wrap with Proxy apply that logs then forwards.
 */
import puppeteer from "puppeteer";
import { writeFileSync } from "node:fs";
import { CHROME_UA, OPENAUTH } from "../src/env.js";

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
  window.__L = [];
  const desc = (v, d = 0) => {
    if (v == null) return v;
    if (typeof v === "function") return "fn";
    if (typeof v === "string") return v.length > 60 ? `s${v.length}:${v.slice(0, 30)}` : v;
    if (typeof v === "number" || typeof v === "boolean") return v;
    if (Array.isArray(v)) return d > 4 ? `a${v.length}` : v.map((x) => desc(x, d + 1));
    if (typeof v === "object") {
      if (v.nodeType) return v.nodeName;
      if (d > 2) return "o";
      const o = {};
      try {
        for (const k of Object.keys(v).slice(0, 15)) o[k] = desc(v[k], d + 1);
      } catch {}
      return o;
    }
    return typeof v;
  };

  const hookBg = (bg) => {
    if (!bg || bg.__L) return bg;
    for (const name of ["a", "uOa_", "pOa_", "EOa_"]) {
      if (typeof bg[name] !== "function") continue;
      const orig = bg[name].bind(bg);
      bg[name] = function (...args) {
        const rec = {
          t: Date.now(),
          name,
          progLen: typeof args[0] === "string" ? args[0].length : 0,
          progHead: typeof args[0] === "string" ? args[0].slice(0, 30) : null,
          a2: args[2],
          a3: args[3] === undefined ? "u" : args[3] === null ? "n" : typeof args[3],
          a7: args[7],
        };
        window.__L.push(rec);
        if (typeof args[1] === "function") {
          const ocb = args[1];
          args[1] = function (snap, ...rest) {
            if (typeof snap === "function") {
              const proxied = new Proxy(snap, {
                apply(target, thisArg, argList) {
                  const [cb, conf] = argList;
                  let confJ;
                  try {
                    confJ = JSON.parse(JSON.stringify(conf));
                  } catch {
                    confJ = desc(conf);
                  }
                  window.__L.push({
                    t: Date.now(),
                    kind: "snap",
                    name,
                    conf: confJ,
                    confDesc: desc(conf),
                    nArgs: argList.length,
                  });
                  const wcb =
                    typeof cb === "function"
                      ? function (tok) {
                          window.__L.push({
                            t: Date.now(),
                            kind: "tok",
                            name,
                            len: String(tok).length,
                            bang: String(tok).startsWith("!"),
                            head: String(tok).slice(0, 40),
                          });
                          return cb.apply(this, arguments);
                        }
                      : cb;
                  return Reflect.apply(target, thisArg, [wcb, conf]);
                },
              });
              return ocb.call(this, proxied, ...rest);
            }
            return ocb.call(this, snap, ...rest);
          };
        }
        const ret = orig(...args);
        if (Array.isArray(ret) && typeof ret[0] === "function") {
          const r0 = ret[0];
          ret[0] = function (cb) {
            const s = r0.call(this, function (tok) {
              window.__L.push({
                t: Date.now(),
                kind: "ret0-cb",
                len: String(tok).length,
                bang: String(tok).startsWith("!"),
              });
              if (cb) return cb.apply(this, arguments);
            });
            if (typeof s === "string") {
              window.__L.push({
                t: Date.now(),
                kind: "ret0-str",
                len: s.length,
                bang: s.startsWith("!"),
                head: s.slice(0, 40),
              });
            }
            return s;
          };
        }
        return ret;
      };
    }
    bg.__L = true;
    return bg;
  };

  let store;
  Object.defineProperty(window, "botguard", {
    configurable: true,
    enumerable: true,
    get() {
      return store;
    },
    set(v) {
      store = hookBg(v);
    },
  });
});

const authUrl = OPENAUTH.authorizeBase + "sc" + Math.random().toString(36).slice(2);
await page.goto(authUrl, { waitUntil: "networkidle2", timeout: 60000 });
const gl = await page.waitForSelector('a[href*="/google/authorize"]', { timeout: 8000 });
await Promise.all([
  page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: 60000 }).catch(() => {}),
  gl.click(),
]);
await page.waitForSelector("#identifierId", { visible: true, timeout: 30000 });
await new Promise((r) => setTimeout(r, 3000));

let log = await page.evaluate(() => window.__L);
console.log("pre-submit events", log.length);
log.forEach((e) => console.log(JSON.stringify(e).slice(0, 300)));

// If setter missed, wrap now
await page.evaluate(() => {
  const bg = window.botguard;
  if (bg && !bg.__L) {
    // late wrap - same as above simplified
    window.__L.push({ kind: "late-wrap-needed", keys: Object.keys(bg) });
  } else {
    window.__L.push({ kind: "wrap-ok", hold: !!bg?.__L });
  }
});

await page.type("#identifierId", EMAIL, { delay: 15 });
await page.keyboard.press("Enter");
const ok = await page.waitForSelector('input[type="password"]', { visible: true, timeout: 45000 }).catch(() => null);
console.log("pwd", !!ok);
await new Promise((r) => setTimeout(r, 800));

log = await page.evaluate(() => window.__L);
writeFileSync(SCRATCH + "/snap_conf_log.json", JSON.stringify(log, null, 2));
console.log("\nall events", log.length);
log.forEach((e) => console.log(JSON.stringify(e).slice(0, 400)));
await browser.close();
