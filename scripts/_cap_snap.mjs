/**
 * Capture how Google Accounts page actually invokes BotGuard snapshot
 * when producing a real ! token (for replication in zero-browser env).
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

  const wrapFn = (label, fn) => {
    if (typeof fn !== "function" || fn.__wrapped) return fn;
    const wrapped = function (...args) {
      const rec = {
        t: Date.now(),
        label,
        argN: args.length,
        argTypes: args.map((a) => {
          if (a == null) return String(a);
          if (typeof a === "string")
            return "str:" + a.length + ":" + a.slice(0, 40) + (a.startsWith("!") ? ":BANG" : "");
          if (typeof a === "function") return "fn:" + (a.name || "anonymous");
          if (Array.isArray(a)) {
            try {
              return "arr:" + JSON.stringify(a).slice(0, 200);
            } catch {
              return "arr:len" + a.length;
            }
          }
          if (typeof a === "object") return "obj:" + Object.keys(a).slice(0, 8).join(",");
          return typeof a;
        }),
      };
      // deep log array args
      args.forEach((a, i) => {
        if (Array.isArray(a)) {
          rec["arg" + i] = a;
        }
      });
      try {
        const ret = fn.apply(this, args);
        if (typeof ret === "string") {
          rec.ret = "str:" + ret.length + ":" + ret.slice(0, 50) + (ret.startsWith("!") ? ":BANG" : "");
          if (ret.startsWith("!")) {
            window.__SNAPLOG.push({ ...rec, BANG: ret });
          }
        } else if (Array.isArray(ret)) {
          rec.ret = "arr:" + ret.map((x) => typeof x).join(",");
          // wrap returned sync functions
          const out = ret.map((x, i) => {
            if (typeof x === "function") return wrapFn(label + ".ret[" + i + "]", x);
            return x;
          });
          window.__SNAPLOG.push(rec);
          return out;
        } else {
          rec.ret = typeof ret;
        }
        window.__SNAPLOG.push(rec);
        // wrap callback args that receive tokens
        for (let i = 0; i < args.length; i++) {
          if (typeof args[i] === "function" && label.includes("snap")) {
            // already wrapped call
          }
        }
        return ret;
      } catch (e) {
        rec.err = e.message;
        window.__SNAPLOG.push(rec);
        throw e;
      }
    };
    wrapped.__wrapped = true;
    return wrapped;
  };

  // Trap botguard assignment
  let _bg;
  Object.defineProperty(window, "botguard", {
    configurable: true,
    enumerable: true,
    get() {
      return _bg;
    },
    set(v) {
      if (!v || typeof v !== "object") {
        _bg = v;
        return;
      }
      const target = { ...v };
      for (const k of Object.keys(v)) {
        if (typeof v[k] === "function") {
          const orig = v[k];
          target[k] = function (...args) {
            // wrap program load callback
            for (let i = 0; i < args.length; i++) {
              if (typeof args[i] === "function") {
                const cb = args[i];
                args[i] = function (...ca) {
                  // capture asyncSnap etc
                  ca.forEach((c, j) => {
                    if (typeof c === "function") {
                      ca[j] = wrapFn("bg." + k + ".vmcb[" + j + "]", c);
                    }
                  });
                  window.__SNAPLOG.push({
                    t: Date.now(),
                    label: "bg." + k + ".vmcb",
                    types: ca.map((x) => typeof x),
                  });
                  return cb.apply(this, ca);
                };
              }
              if (typeof args[i] === "string" && args[i].length > 100) {
                window.__SNAPLOG.push({
                  t: Date.now(),
                  label: "bg." + k + ".prog",
                  len: args[i].length,
                  head: args[i].slice(0, 40),
                });
              }
            }
            const ret = orig.apply(this, args);
            if (Array.isArray(ret)) {
              return ret.map((x, i) =>
                typeof x === "function" ? wrapFn("bg." + k + ".ret[" + i + "]", x) : x
              );
            }
            return ret;
          };
        } else {
          target[k] = v[k];
        }
      }
      _bg = target;
      window.__SNAPLOG.push({ t: Date.now(), label: "botguard-set", keys: Object.keys(v) });
    },
  });

  // Also hook JSON.stringify for ! tokens
  const ojs = JSON.stringify;
  JSON.stringify = function (v, ...a) {
    try {
      const s = ojs.call(this, v, ...a);
      if (typeof s === "string" && s.includes("identity-signin") && s.includes('!"')) {
        const m = s.match(/"!([^"]{20,})"/);
        if (m) {
          window.__SNAPLOG.push({
            t: Date.now(),
            label: "JSON.stringify-BANG",
            tokenHead: "!" + m[1].slice(0, 40),
            tokenLen: m[1].length + 1,
            stack: new Error().stack.split("\n").slice(0, 15),
          });
        }
      }
    } catch {}
    return ojs.call(this, v, ...a);
  };
});

const authUrl =
  "https://auth.opencode.ai/authorize?client_id=app&redirect_uri=" +
  encodeURIComponent("https://opencode.ai/auth/callback") +
  "&response_type=code&state=cap" +
  Math.random().toString(36).slice(2);

await page.goto(authUrl, { waitUntil: "networkidle2", timeout: 60000 });
const gl = await page.waitForSelector('a[href*="/google/authorize"]', { timeout: 8000 });
await Promise.all([
  page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: 60000 }).catch(() => {}),
  gl.click(),
]);
await page.waitForSelector("#identifierId", { visible: true, timeout: 30000 });
await new Promise((r) => setTimeout(r, 3000));

// dump pre-submit log
let log = await page.evaluate(() => window.__SNAPLOG || []);
writeFileSync(SCRATCH + "/snaplog_pre.json", JSON.stringify(log, null, 2));
console.log("pre log entries", log.length);

await page.type("#identifierId", EMAIL, { delay: 12 });
await page.click("#identifierNext");
await page.waitForSelector("input[type=password]", { visible: true, timeout: 45000 });
await new Promise((r) => setTimeout(r, 1500));

log = await page.evaluate(() => window.__SNAPLOG || []);
writeFileSync(SCRATCH + "/snaplog_post_email.json", JSON.stringify(log, null, 2));
console.log("post email log", log.length);

// find BANG entries
const bangs = log.filter((x) => x.BANG || (x.tokenHead && x.tokenHead.startsWith("!")) || (x.ret && String(x.ret).includes("BANG")));
console.log("bang entries", bangs.length);
for (const b of bangs.slice(0, 5)) {
  console.log(JSON.stringify(b).slice(0, 300));
}

// dump all ret with str
const rets = log.filter((x) => x.ret && String(x.ret).includes("str:"));
console.log("string rets", rets.slice(0, 20));

// dump interesting labels
const labels = [...new Set(log.map((x) => x.label))];
console.log("labels", labels);

await browser.close();
console.log("done");
