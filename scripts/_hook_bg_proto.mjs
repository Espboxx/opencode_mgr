/**
 * botguard may be sealed before our setter. Use Object.defineProperty on
 * existing instance after page load + Proxy on window for late binding.
 * Also instrument via CDP Runtime.addBinding / fetch interception of bg js.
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
});

const authUrl =
  "https://auth.opencode.ai/authorize?client_id=app&redirect_uri=" +
  encodeURIComponent("https://opencode.ai/auth/callback") +
  "&response_type=code&state=p" +
  Math.random().toString(36).slice(2);
await page.goto(authUrl, { waitUntil: "networkidle2", timeout: 60000 });
const gl = await page.waitForSelector('a[href*="/google/authorize"]', { timeout: 8000 });
await Promise.all([
  page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: 60000 }).catch(() => {}),
  gl.click(),
]);
await page.waitForSelector("#identifierId", { visible: true, timeout: 30000 });
await new Promise((r) => setTimeout(r, 2000));

// Now wrap live botguard object in page
const wrapInfo = await page.evaluate(() => {
  window.__LOG = [];
  const bg = window.botguard;
  if (!bg) return { err: "no bg" };
  const keys = Object.keys(bg);
  const descs = {};
  for (const k of keys) {
    try {
      descs[k] = typeof bg[k];
    } catch (e) {
      descs[k] = "err";
    }
  }

  // wrap each function
  for (const k of keys) {
    if (typeof bg[k] !== "function") continue;
    const orig = bg[k].bind(bg);
    bg[k] = function (...args) {
      window.__LOG.push({
        kind: "call." + k,
        n: args.length,
        types: args.map((a) => (a == null ? String(a) : typeof a)),
        a0: typeof args[0] === "string" ? args[0].slice(0, 40) + "/" + args[0].length : undefined,
        a2: args[2],
        a3: args[3] === undefined ? "undefined" : args[3] === null ? "null" : typeof args[3],
        a7: args[7],
        stack: (new Error().stack || "").split("\n").slice(1, 10),
      });
      // wrap async callback
      if (typeof args[1] === "function") {
        const ocb = args[1];
        args[1] = function (snap, ...rest) {
          window.__LOG.push({
            kind: "vm." + k,
            snap: typeof snap,
            restN: rest.length,
            restT: rest.map((x) => typeof x),
          });
          if (typeof snap === "function") {
            const os = snap;
            const ws = function (cb, conf) {
              let confJ;
              try {
                confJ = JSON.stringify(conf);
              } catch {
                confJ = String(conf);
              }
              window.__LOG.push({ kind: "snap." + k, conf: confJ, confT: typeof conf });
              return os.call(
                this,
                function (tok) {
                  window.__LOG.push({
                    kind: "tok." + k,
                    len: String(tok).length,
                    bang: String(tok).startsWith("!"),
                    head: String(tok).slice(0, 50),
                  });
                  return cb.apply(this, arguments);
                },
                conf
              );
            };
            return ocb.call(this, ws, ...rest);
          }
          return ocb.apply(this, arguments);
        };
      }
      const ret = orig(...args);
      if (Array.isArray(ret)) {
        window.__LOG.push({ kind: "ret." + k, types: ret.map((x) => typeof x) });
        for (let i = 0; i < ret.length; i++) {
          if (typeof ret[i] === "function") {
            const rf = ret[i];
            ret[i] = function (...ra) {
              const rr = rf.apply(this, ra);
              if (typeof rr === "string") {
                window.__LOG.push({
                  kind: `retfn.${k}[${i}]`,
                  len: rr.length,
                  bang: rr.startsWith("!"),
                  head: rr.slice(0, 40),
                });
              } else {
                window.__LOG.push({ kind: `retfn.${k}[${i}]`, t: typeof rr });
              }
              return rr;
            };
          }
        }
      }
      return ret;
    };
  }

  // also hook bg.bg if nested
  if (bg.bg && typeof bg.bg === "object") {
    window.__LOG.push({ kind: "nested-bg", keys: Object.keys(bg.bg) });
  }

  return { keys, descs, wrapped: true };
});
console.log("wrap", wrapInfo);

await page.type("#identifierId", EMAIL, { delay: 18 });
await page.keyboard.press("Enter");
await page.waitForSelector('input[type="password"]', { visible: true, timeout: 45000 });
await new Promise((r) => setTimeout(r, 1200));

const log = await page.evaluate(() => window.__LOG);
writeFileSync(SCRATCH + "/bg_proto.json", JSON.stringify(log, null, 2));
console.log("events", log.length);
log.forEach((e) => console.log(JSON.stringify(e).slice(0, 500)));
await browser.close();
