/**
 * Early-wrap bg.a AND hook Array/string ops; also dump stack when program != ds4.
 * Goal: find function that produces submit program from ds4.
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
  window.__LOG = [];

  // Capture long strings assigned or returned that look like programs
  const pushProg = (src, s, stack) => {
    if (typeof s === "string" && s.length > 10000 && /^(uOa|pOa|EOa)/.test(s)) {
      window.__LOG.push({
        src,
        len: s.length,
        head: s.slice(0, 40),
        stack: (stack || new Error().stack || "").split("\n").slice(1, 12),
      });
    }
  };

  // Hook String methods that might build programs
  const origSlice = String.prototype.slice;
  // too noisy

  let store;
  Object.defineProperty(window, "botguard", {
    configurable: true,
    enumerable: true,
    get() {
      return store;
    },
    set(v) {
      if (v && !v.__w) {
        for (const name of ["a", "uOa_", "pOa_", "EOa_", "bg", "f"]) {
          if (typeof v[name] !== "function") continue;
          const orig = v[name].bind(v);
          v[name] = function (...args) {
            if (typeof args[0] === "string" && args[0].length > 5000) {
              pushProg("bg." + name + ".arg0", args[0], new Error().stack);
              window.__LAST_PROG = args[0];
              window.__LAST_NAME = name;
            }
            const ret = orig(...args);
            if (Array.isArray(ret)) {
              window.__LAST_RET = ret;
            }
            return ret;
          };
        }
        v.__w = true;
      }
      store = v;
    },
  });
});

const authUrl = OPENAUTH.authorizeBase + "tf" + Math.random().toString(36).slice(2);
await page.goto(authUrl, { waitUntil: "networkidle2", timeout: 60000 });
const gl = await page.waitForSelector('a[href*="/google/authorize"]', { timeout: 8000 });
await Promise.all([
  page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: 60000 }).catch(() => {}),
  gl.click(),
]);
await page.waitForSelector("#identifierId", { visible: true, timeout: 30000 });
await new Promise((r) => setTimeout(r, 2000));

// Get ds4 and also try to call page's own identity BG init if any
const pre = await page.evaluate(() => {
  const html = document.documentElement.innerHTML;
  const start = html.indexOf("key: 'ds:4'");
  const chunk = html.slice(start, start + 250000);
  const dataPart = chunk.slice(chunk.indexOf("data:") + 5);
  const data = new Function("return (" + dataPart.slice(0, dataPart.indexOf(", sideChannel")) + ")")();
  return {
    ds4: data[4][4],
    hash: data[4][3],
    view: data[3],
    packMeta: data[4][7],
    log: window.__LOG,
    bgKeys: Object.keys(window.botguard || {}),
  };
});
console.log("pre log", pre.log?.length, "ds4", pre.ds4.length, pre.ds4.slice(0, 20));
console.log("packMeta", pre.packMeta);
writeFileSync(SCRATCH + "/pre_ds4.txt", pre.ds4);

// Instrument: before typing, monkey-patch more
await page.evaluate((ds4) => {
  window.__DS4 = ds4;
  // Override Function constructor to catch dynamic code that might transform program
  // too heavy

  // Watch for property sets on objects containing long strings
  // Instead: after submit, compare and dump stack from __LOG
}, pre.ds4);

await page.type("#identifierId", EMAIL, { delay: 12 });
await page.keyboard.press("Enter");
await page.waitForSelector('input[type="password"]', { visible: true, timeout: 45000 });
await new Promise((r) => setTimeout(r, 500));

const post = await page.evaluate(() => {
  const last = window.__LAST_PROG;
  const ds4 = window.__DS4;
  return {
    log: window.__LOG,
    lastName: window.__LAST_NAME,
    lastLen: last?.length,
    lastHead: last?.slice(0, 40),
    eqDs4: last === ds4,
    // How was last derived? check if last is in any script text
    lastInScripts: (() => {
      const scripts = [...document.scripts].map((s) => s.textContent || "");
      return scripts.some((t) => t.includes(last?.slice(0, 60) || "___"));
    })(),
    // Check AF_initDataCallback all ds keys for this program
    dsKeysWithProg: (() => {
      const html = document.documentElement.innerHTML;
      const keys = [];
      for (const m of html.matchAll(/key: '(ds:\d+)'/g)) {
        const k = m[1];
        const start = html.indexOf("key: '" + k + "'");
        const chunk = html.slice(start, start + 10000);
        if (last && chunk.includes(last.slice(0, 40))) keys.push(k);
        if (ds4 && chunk.includes(ds4.slice(0, 40))) keys.push(k + ":ds4");
      }
      return keys;
    })(),
    fullLast: last,
  };
});

console.log(
  JSON.stringify(
    {
      log: post.log,
      lastName: post.lastName,
      lastLen: post.lastLen,
      lastHead: post.lastHead,
      eqDs4: post.eqDs4,
      lastInScripts: post.lastInScripts,
      dsKeysWithProg: post.dsKeysWithProg,
    },
    null,
    2
  )
);

if (post.fullLast) {
  writeFileSync(SCRATCH + "/post_submit_prog.txt", post.fullLast);
  // Now: mint in page with ds4 vs submit prog and compare token length
  const toks = await page.evaluate(async (progs) => {
    const bg = window.botguard;
    // unwrap if needed - use original via re-getting
    const results = [];
    for (const [label, prog] of progs) {
      if (!prog) continue;
      const tok = await new Promise((resolve) => {
        const t = setTimeout(() => resolve(null), 8000);
        let snap = null;
        try {
          // call through current a (wrapped)
          const raw = Object.getOwnPropertyDescriptor
            ? null
            : null;
          // Use bg.a as is
          const ret = bg.a(
            prog,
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
              snap((x) => {
                clearTimeout(t);
                resolve(String(x));
              }, [null, null, null, null]);
            } else if (Array.isArray(ret) && typeof ret[0] === "function") {
              try {
                const s = ret[0](() => {});
                clearTimeout(t);
                resolve(typeof s === "string" ? s : null);
              } catch {
                clearTimeout(t);
                resolve(null);
              }
            } else {
              clearTimeout(t);
              resolve(null);
            }
          }, 500);
        } catch (e) {
          clearTimeout(t);
          resolve("ERR:" + e.message);
        }
      });
      results.push({
        label,
        len: tok?.length,
        bang: tok?.startsWith("!"),
        head: tok?.slice(0, 40),
      });
    }
    return results;
  }, [
    ["ds4", pre.ds4],
    ["submit", post.fullLast],
  ]);
  console.log("mint compare", toks);
}

await browser.close();
