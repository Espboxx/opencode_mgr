/**
 * Late wrap (after page load) that PROXIES the snap function delivered to page.
 * Also wraps ret[0]. Must not break login.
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
});

const authUrl = OPENAUTH.authorizeBase + "hf" + Math.random().toString(36).slice(2);
await page.goto(authUrl, { waitUntil: "networkidle2", timeout: 60000 });
const gl = await page.waitForSelector('a[href*="/google/authorize"]', { timeout: 8000 });
await Promise.all([
  page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: 60000 }).catch(() => {}),
  gl.click(),
]);
await page.waitForSelector("#identifierId", { visible: true, timeout: 30000 });
await new Promise((r) => setTimeout(r, 2000));

await page.evaluate(() => {
  window.__L = [];
  const desc = (v, d = 0) => {
    if (v == null) return String(v);
    if (typeof v === "function") return "fn";
    if (typeof v === "string") return v.length > 80 ? `s${v.length}` : v;
    if (typeof v === "number" || typeof v === "boolean") return v;
    if (Array.isArray(v)) return d > 5 ? `a${v.length}` : v.map((x) => desc(x, d + 1));
    if (typeof v === "object") {
      if (v.nodeType) return v.nodeName;
      if (d > 3) return "o";
      const o = {};
      try {
        for (const k of Object.keys(v).slice(0, 20)) o[k] = desc(v[k], d + 1);
      } catch {}
      return o;
    }
    return typeof v;
  };

  const bg = window.botguard;
  for (const name of ["a", "uOa_", "pOa_", "EOa_"]) {
    if (typeof bg[name] !== "function") continue;
    const orig = bg[name].bind(bg);
    bg[name] = function (...args) {
      window.__L.push({
        kind: "call",
        name,
        progLen: typeof args[0] === "string" ? args[0].length : 0,
        progHead: typeof args[0] === "string" ? args[0].slice(0, 40) : null,
        a2: args[2],
        a3: args[3] === undefined ? "u" : args[3] === null ? "n" : typeof args[3],
        a5: desc(args[5]),
        a6: args[6],
        a7: args[7],
        a8: desc(args[8]),
      });
      if (typeof args[1] === "function") {
        const ocb = args[1];
        args[1] = function (snap, ...rest) {
          window.__L.push({
            kind: "vm",
            name,
            snapT: typeof snap,
            rest: rest.map(desc),
          });
          if (typeof snap === "function") {
            const proxy = new Proxy(snap, {
              apply(target, thisArg, list) {
                const [cb, conf] = list;
                let confJ;
                try {
                  confJ = JSON.parse(JSON.stringify(conf));
                } catch {
                  confJ = desc(conf);
                }
                window.__L.push({ kind: "snap", name, conf: confJ, confDesc: desc(conf), n: list.length });
                const wcb =
                  typeof cb === "function"
                    ? function (tok) {
                        window.__L.push({
                          kind: "tok",
                          name,
                          len: String(tok).length,
                          bang: String(tok).startsWith("!"),
                          head: String(tok).slice(0, 50),
                        });
                        return cb.apply(this, arguments);
                      }
                    : cb;
                return Reflect.apply(target, thisArg, [wcb, conf]);
              },
            });
            return ocb.call(this, proxy, ...rest);
          }
          return ocb.call(this, snap, ...rest);
        };
      }
      const ret = orig(...args);
      if (Array.isArray(ret)) {
        window.__L.push({ kind: "ret", name, types: ret.map((x) => typeof x) });
        for (let i = 0; i < ret.length; i++) {
          if (typeof ret[i] === "function") {
            const rf = ret[i];
            ret[i] = function (...ra) {
              window.__L.push({ kind: "retfn", name, i, n: ra.length, types: ra.map((x) => typeof x) });
              const rr = rf.apply(this, ra);
              if (typeof rr === "string") {
                window.__L.push({
                  kind: "retstr",
                  name,
                  i,
                  len: rr.length,
                  bang: rr.startsWith("!"),
                  head: rr.slice(0, 50),
                });
              }
              // if first arg is callback, also wrap
              return rr;
            };
          }
        }
      }
      return ret;
    };
  }
  window.__L.push({ kind: "wrapped", keys: Object.keys(bg) });
});

await page.type("#identifierId", EMAIL, { delay: 15 });
await page.keyboard.press("Enter");
const pwd = await page.waitForSelector('input[type="password"]', { visible: true, timeout: 45000 }).catch(() => null);
console.log("pwd", !!pwd);
await new Promise((r) => setTimeout(r, 1000));

const log = await page.evaluate(() => window.__L);
writeFileSync(SCRATCH + "/hook_snap_final.json", JSON.stringify(log, null, 2));
console.log("events", log.length);
for (const e of log) {
  console.log(JSON.stringify(e).slice(0, 450));
}
await browser.close();
