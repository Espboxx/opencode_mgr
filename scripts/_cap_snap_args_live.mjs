/**
 * Hook botguard snapshot callbacks to capture exact args for the ~2400-char token.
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

await page.evaluateOnNewDocument(() => {
  Object.defineProperty(navigator, "webdriver", { get: () => undefined });
  window.__SNAPLOG = [];

  const describe = (v, depth = 0) => {
    if (v == null) return v;
    if (typeof v === "function") return "fn:" + (v.name || "anonymous");
    if (typeof v === "string") return { t: "str", len: v.length, head: v.slice(0, 40) };
    if (typeof v === "number" || typeof v === "boolean") return v;
    if (Array.isArray(v)) {
      if (depth > 2) return "arr" + v.length;
      return v.map((x) => describe(x, depth + 1));
    }
    if (typeof v === "object") {
      if (v instanceof Element) return "Element:" + v.tagName;
      if (depth > 1) return "obj";
      const o = {};
      try {
        for (const k of Object.keys(v).slice(0, 30)) o[k] = describe(v[k], depth + 1);
      } catch {}
      return o;
    }
    return typeof v;
  };

  // Wait for botguard then wrap a()
  const wrap = () => {
    const bg = window.botguard;
    if (!bg || bg.__wrapped) return !!bg;
    if (typeof bg.a !== "function") return false;
    const origA = bg.a.bind(bg);
    bg.a = function (...args) {
      window.__SNAPLOG.push({
        kind: "a-call",
        argTypes: args.map((x) => typeof x),
        arg1isFn: typeof args[1] === "function",
        arg2: args[2],
        arg3: describe(args[3]),
        arg5: describe(args[5]),
        progHead: typeof args[0] === "string" ? args[0].slice(0, 20) : typeof args[0],
        progLen: typeof args[0] === "string" ? args[0].length : 0,
      });
      // wrap virtual machine callback (args[1])
      if (typeof args[1] === "function") {
        const origCb = args[1];
        args[1] = function (asyncSnap, ...rest) {
          window.__SNAPLOG.push({
            kind: "vm-cb",
            asyncSnapType: typeof asyncSnap,
            rest: rest.map(describe),
          });
          if (typeof asyncSnap === "function") {
            const origSnap = asyncSnap;
            const wrappedSnap = function (cb, conf) {
              window.__SNAPLOG.push({
                kind: "asyncSnap-call",
                conf: describe(conf),
                confJson: (() => {
                  try {
                    return JSON.stringify(conf);
                  } catch {
                    return "unserializable";
                  }
                })(),
                stack: (new Error().stack || "").split("\n").slice(1, 8),
              });
              return origSnap.call(this, function (tok) {
                window.__SNAPLOG.push({
                  kind: "asyncSnap-result",
                  len: String(tok).length,
                  bang: String(tok).startsWith("!"),
                  head: String(tok).slice(0, 50),
                });
                return cb(tok);
              }, conf);
            };
            return origCb.call(this, wrappedSnap, ...rest);
          }
          return origCb.call(this, asyncSnap, ...rest);
        };
      }
      const ret = origA(...args);
      if (Array.isArray(ret)) {
        window.__SNAPLOG.push({
          kind: "a-ret",
          types: ret.map((x) => typeof x),
        });
        // wrap sync snapshot ret[0]
        if (typeof ret[0] === "function") {
          const os = ret[0];
          ret[0] = function (cb) {
            window.__SNAPLOG.push({ kind: "syncSnap-call" });
            const r = os.call(this, function (tok) {
              window.__SNAPLOG.push({
                kind: "syncSnap-result",
                len: String(tok).length,
                bang: String(tok).startsWith("!"),
                head: String(tok).slice(0, 50),
              });
              if (cb) return cb(tok);
            });
            if (typeof r === "string") {
              window.__SNAPLOG.push({
                kind: "syncSnap-return",
                len: r.length,
                bang: r.startsWith("!"),
                head: r.slice(0, 50),
              });
            }
            return r;
          };
        }
      }
      return ret;
    };
    bg.__wrapped = true;
    return true;
  };

  // poll for botguard
  const iv = setInterval(() => {
    if (wrap()) clearInterval(iv);
  }, 50);
  // also try at DOMContentLoaded
  document.addEventListener("DOMContentLoaded", wrap);
});

const authUrl =
  "https://auth.opencode.ai/authorize?client_id=app&redirect_uri=" +
  encodeURIComponent("https://opencode.ai/auth/callback") +
  "&response_type=code&state=s" +
  Math.random().toString(36).slice(2);
await page.goto(authUrl, { waitUntil: "networkidle2", timeout: 60000 });
const gl = await page.waitForSelector('a[href*="/google/authorize"]', { timeout: 8000 });
await Promise.all([
  page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: 60000 }).catch(() => {}),
  gl.click(),
]);
await page.waitForSelector("#identifierId", { visible: true, timeout: 30000 });
await new Promise((r) => setTimeout(r, 3000));

// ensure wrap
await page.evaluate(() => {
  /* botguard may already be wrapped */
});

await page.type("#identifierId", EMAIL, { delay: 12 });
await page.keyboard.press("Enter");
await page.waitForSelector('input[type="password"]', { visible: true, timeout: 45000 });
await new Promise((r) => setTimeout(r, 1000));

const log = await page.evaluate(() => window.__SNAPLOG);
writeFileSync(SCRATCH + "/snap_args_live.json", JSON.stringify(log, null, 2));
console.log("events", log.length);
for (const e of log) {
  if (e.kind === "asyncSnap-call" || e.kind === "asyncSnap-result" || e.kind === "syncSnap-result" || e.kind === "syncSnap-return" || e.kind === "a-call") {
    console.log(JSON.stringify(e));
  }
}
await browser.close();
