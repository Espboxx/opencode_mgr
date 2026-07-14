/**
 * Proxy-trap navigator/screen/document property access during BotGuard mint
 * in Chrome vs jsdom — find which probes differ.
 */
import puppeteer from "puppeteer";
import { writeFileSync } from "node:fs";
import { CHROME_UA, OPENAUTH, createFingerprintEnv } from "../src/env.js";
import { extractBotguardPack } from "../src/botguardMint.js";

const SCRATCH = "C:/Users/93715/AppData/Local/Temp/grok-goal-67a1457cd9bc/implementer";

function installAccessLog(win, label) {
  const log = [];
  const push = (path, val) => {
    let v;
    try {
      if (val == null || typeof val === "string" || typeof val === "number" || typeof val === "boolean")
        v = val;
      else if (typeof val === "function") v = "fn:" + (val.name || "");
      else if (Array.isArray(val)) v = "arr" + val.length;
      else v = typeof val;
    } catch {
      v = "err";
    }
    log.push({ path, v: String(v).slice(0, 120) });
  };

  const wrap = (obj, path, depth) => {
    if (!obj || typeof obj !== "object" || depth > 2) return obj;
    try {
      return new Proxy(obj, {
        get(t, p, r) {
          if (typeof p === "symbol") return Reflect.get(t, p, r);
          const val = Reflect.get(t, p, r);
          push(path + "." + String(p), val);
          if (val && typeof val === "object" && depth < 2 && !ArrayBuffer.isView(val)) {
            try {
              return wrap(val, path + "." + String(p), depth + 1);
            } catch {
              return val;
            }
          }
          if (typeof val === "function") {
            return function (...args) {
              push(path + "." + String(p) + "()", args.map((a) => typeof a).join(","));
              try {
                return val.apply(this === r ? t : this, args);
              } catch (e) {
                push(path + "." + String(p) + ".throw", e.message);
                throw e;
              }
            };
          }
          return val;
        },
      });
    } catch {
      return obj;
    }
  };

  try {
    const nav = win.navigator;
    Object.defineProperty(win, "navigator", {
      configurable: true,
      get: () => wrap(nav, "navigator", 0),
    });
  } catch {}
  try {
    const scr = win.screen;
    Object.defineProperty(win, "screen", {
      configurable: true,
      get: () => wrap(scr, "screen", 0),
    });
  } catch {}

  return log;
}

// --- Chrome ---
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

const authUrl = OPENAUTH.authorizeBase + "na" + Math.random().toString(36).slice(2);
await page.goto(authUrl, { waitUntil: "networkidle2", timeout: 60000 });
const gl = await page.waitForSelector('a[href*="/google/authorize"]', { timeout: 8000 });
await Promise.all([
  page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: 60000 }).catch(() => {}),
  gl.click(),
]);
await page.waitForSelector("#identifierId", { visible: true, timeout: 30000 });
await new Promise((r) => setTimeout(r, 2000));

const chrome = await page.evaluate(async () => {
  const log = [];
  const push = (path, val) => {
    let v;
    try {
      if (val == null || typeof val === "string" || typeof val === "number" || typeof val === "boolean")
        v = val;
      else if (typeof val === "function") v = "fn";
      else v = typeof val;
    } catch {
      v = "err";
    }
    log.push({ path, v: String(v).slice(0, 100) });
  };
  const wrap = (obj, path, depth) => {
    if (!obj || typeof obj !== "object" || depth > 2) return obj;
    return new Proxy(obj, {
      get(t, p) {
        if (typeof p === "symbol") return t[p];
        let val;
        try {
          val = t[p];
        } catch (e) {
          push(path + "." + String(p), "throw:" + e.message);
          throw e;
        }
        push(path + "." + String(p), val);
        if (typeof val === "function") {
          return function (...args) {
            push(path + "." + String(p) + "()", args.length);
            return val.apply(this === window ? t : this, args);
          };
        }
        if (val && typeof val === "object" && depth < 1) {
          try {
            return wrap(val, path + "." + String(p), depth + 1);
          } catch {
            return val;
          }
        }
        return val;
      },
    });
  };
  // Replace navigator temporarily via defineProperty on window - may not work for all
  const realNav = navigator;
  try {
    Object.defineProperty(window, "navigator", {
      configurable: true,
      get: () => wrap(realNav, "nav", 0),
    });
  } catch {}

  const html = document.documentElement.innerHTML;
  const start = html.indexOf("key: 'ds:4'");
  const chunk = html.slice(start, start + 250000);
  const dataPart = chunk.slice(chunk.indexOf("data:") + 5);
  const data = new Function("return (" + dataPart.slice(0, dataPart.indexOf(", sideChannel")) + ")")();
  const program = data[4][4];
  const bg = window.botguard;
  const emptyFns = [() => {}, () => {}, () => {}, () => {}];
  const token = await new Promise((resolve) => {
    const t = setTimeout(() => resolve(null), 15000);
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
      emptyFns
    );
    setTimeout(() => {
      if (typeof snap === "function")
        snap((tok) => {
          clearTimeout(t);
          resolve(String(tok));
        }, [null, null, null, null]);
      else {
        clearTimeout(t);
        resolve(null);
      }
    }, 2500);
  });
  return { tokenLen: token?.length, bang: token?.startsWith("!"), log: log.slice(0, 300), program };
});

const html = await page.content();
const pageUrl = page.url();
await browser.close();

// --- jsdom ---
const pack = extractBotguardPack(html);
const { window } = await createFingerprintEnv({ url: pageUrl, userAgent: CHROME_UA });
const jslog = installAccessLog(window, "jsdom");
window.eval(pack.interpreter);
const bg = window.botguard;
const emptyFns = [() => {}, () => {}, () => {}, () => {}];
const jsTok = await new Promise((resolve) => {
  const t = setTimeout(() => resolve(null), 15000);
  let snap = null;
  bg.a(
    chrome.program,
    (s) => {
      snap = s;
    },
    true,
    undefined,
    () => {},
    [[], []],
    "",
    false,
    emptyFns
  );
  setTimeout(() => {
    if (typeof snap === "function")
      snap((tok) => {
        clearTimeout(t);
        resolve(String(tok));
      }, [null, null, null, null]);
    else {
      clearTimeout(t);
      resolve(null);
    }
  }, 2500);
});

// summarize paths
const countPaths = (log) => {
  const m = {};
  for (const e of log) m[e.path] = (m[e.path] || 0) + 1;
  return m;
};
const cPaths = countPaths(chrome.log || []);
const jPaths = countPaths(jslog || []);
const all = new Set([...Object.keys(cPaths), ...Object.keys(jPaths)]);
const onlyChrome = [...all].filter((p) => cPaths[p] && !jPaths[p]);
const onlyJsdom = [...all].filter((p) => jPaths[p] && !cPaths[p]);
const both = [...all].filter((p) => cPaths[p] && jPaths[p]);

console.log("chrome token", chrome.tokenLen, "jsdom", jsTok?.length, jsTok?.startsWith("!"));
console.log("chrome paths", Object.keys(cPaths).length, "jsdom", Object.keys(jPaths).length);
console.log("onlyChrome", onlyChrome.slice(0, 40));
console.log("onlyJsdom", onlyJsdom.slice(0, 40));
console.log("chrome top", Object.entries(cPaths).sort((a, b) => b[1] - a[1]).slice(0, 25));
console.log("jsdom top", Object.entries(jPaths).sort((a, b) => b[1] - a[1]).slice(0, 25));

writeFileSync(
  SCRATCH + "/nav_access_diff.json",
  JSON.stringify(
    {
      chromeToken: chrome.tokenLen,
      jsdomToken: jsTok?.length,
      onlyChrome,
      onlyJsdom,
      cPaths,
      jPaths,
      chromeLog: chrome.log?.slice(0, 100),
      jsdomLog: jslog?.slice(0, 100),
    },
    null,
    2
  )
);
