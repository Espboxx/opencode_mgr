/**
 * Hook ALL botguard methods + Function constructor to find how natural
 * submit produces ~2400 tokens vs manual a() ~1600.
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
  const push = (o) => {
    try {
      window.__LOG.push(o);
    } catch {}
  };

  // Hook Function.prototype.toString? no
  // Intercept property access on botguard after set
  let store;
  Object.defineProperty(window, "botguard", {
    configurable: true,
    enumerable: true,
    get() {
      return store;
    },
    set(v) {
      if (!v || v.__fullHook) {
        store = v;
        return;
      }
      // wrap every function property
      for (const k of Object.keys(v)) {
        if (typeof v[k] === "function") {
          const orig = v[k].bind(v);
          v[k] = function (...args) {
            push({
              kind: "bg." + k,
              n: args.length,
              types: args.map((a) => typeof a),
              a0head: typeof args[0] === "string" ? args[0].slice(0, 30) + " len" + args[0].length : undefined,
              stack: (new Error().stack || "").split("\n").slice(2, 8),
            });
            const ret = orig(...args);
            push({
              kind: "bg." + k + ".ret",
              retT: typeof ret,
              isArr: Array.isArray(ret),
              arrTypes: Array.isArray(ret) ? ret.map((x) => typeof x) : undefined,
            });
            // if ret is array of functions, wrap them
            if (Array.isArray(ret)) {
              for (let i = 0; i < ret.length; i++) {
                if (typeof ret[i] === "function") {
                  const rf = ret[i];
                  ret[i] = function (...ra) {
                    push({
                      kind: `bg.${k}.ret[${i}]`,
                      n: ra.length,
                      types: ra.map((a) => typeof a),
                    });
                    const rr = rf.apply(this, ra);
                    if (typeof rr === "string") {
                      push({
                        kind: `bg.${k}.ret[${i}].str`,
                        len: rr.length,
                        bang: rr.startsWith("!"),
                        head: rr.slice(0, 40),
                      });
                    }
                    return rr;
                  };
                }
              }
            }
            // wrap callback args that receive snap
            if (typeof args[1] === "function") {
              // already called with original - need wrap before call
            }
            return ret;
          };
        }
      }
      // specially wrap a with snap intercept
      if (typeof v.a === "function") {
        const oa = v.a;
        // already wrapped above; re-wrap for snap
      }
      v.__fullHook = true;
      store = v;
      push({ kind: "bg-set", keys: Object.keys(v) });
    },
  });

  // also watch for tokens in JSON.stringify
  const ojs = JSON.stringify;
  JSON.stringify = function (val, ...rest) {
    const s = ojs.call(this, val, ...rest);
    if (typeof s === "string" && s.includes('"!') && s.includes("identity-signin")) {
      const m = s.match(/"(![^"]{100,})"/);
      if (m) push({ kind: "json-tok", len: m[1].length, head: m[1].slice(0, 40) });
    }
    return s;
  };
});

const authUrl =
  "https://auth.opencode.ai/authorize?client_id=app&redirect_uri=" +
  encodeURIComponent("https://opencode.ai/auth/callback") +
  "&response_type=code&state=m" +
  Math.random().toString(36).slice(2);
await page.goto(authUrl, { waitUntil: "networkidle2", timeout: 60000 });
const gl = await page.waitForSelector('a[href*="/google/authorize"]', { timeout: 8000 });
await Promise.all([
  page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: 60000 }).catch(() => {}),
  gl.click(),
]);
await page.waitForSelector("#identifierId", { visible: true, timeout: 30000 });
await new Promise((r) => setTimeout(r, 3000));

const pre = await page.evaluate(() => window.__LOG.slice());
console.log("pre events", pre.length);
pre.forEach((e) => console.log(JSON.stringify(e).slice(0, 250)));

await page.type("#identifierId", EMAIL, { delay: 15 });
await page.keyboard.press("Enter");
await page.waitForSelector('input[type="password"]', { visible: true, timeout: 45000 });
await new Promise((r) => setTimeout(r, 1000));

const log = await page.evaluate(() => window.__LOG);
writeFileSync(SCRATCH + "/bg_methods.json", JSON.stringify(log, null, 2));
console.log("\npost events", log.length);
log.forEach((e) => console.log(JSON.stringify(e).slice(0, 350)));
await browser.close();
