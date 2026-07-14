/**
 * Hook bg.a / async snap during natural Chrome Next click.
 * Capture program prefix, args, token that Google accepts (pwd challenge).
 */
import { readFileSync, writeFileSync } from "node:fs";
import puppeteer from "puppeteer";
import { CHROME_UA, OPENAUTH } from "../src/env.js";
import { parseAccounts } from "../src/accountParser.js";

const S =
  "C:/Users/93715/AppData/Local/Temp/grok-goal-449fced5b757/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];

const browser = await puppeteer.launch({
  headless: "new",
  args: [
    "--disable-blink-features=AutomationControlled",
    "--proxy-server=http://127.0.0.1:7897",
  ],
});

let out = {};
try {
  const page = await browser.newPage();
  await page.setUserAgent(CHROME_UA);
  await page.setViewport({ width: 1525, height: 904, deviceScaleFactor: 1.5 });
  await page.evaluateOnNewDocument(() => {
    Object.defineProperty(navigator, "webdriver", { get: () => undefined });
  });

  const authUrl =
    OPENAUTH.authorizeBase + "hn" + Math.random().toString(36).slice(2);
  await page.goto(authUrl, { waitUntil: "networkidle2", timeout: 90000 });
  await page.waitForSelector('a[href*="/google/authorize"]', { timeout: 15000 });
  await Promise.all([
    page
      .waitForNavigation({ waitUntil: "networkidle2", timeout: 90000 })
      .catch(() => {}),
    page.click('a[href*="/google/authorize"]'),
  ]);
  await page.waitForSelector("#identifierId", { visible: true, timeout: 60000 });

  for (let i = 0; i < 80; i++) {
    if (
      await page.evaluate(
        () => !!(window.botguard && typeof window.botguard.a === "function")
      )
    )
      break;
    await new Promise((r) => setTimeout(r, 250));
  }

  // Install hooks BEFORE typing/next
  await page.evaluate(() => {
    window.__bgCalls = [];
    window.__bgTokens = [];
    const wrap = (obj, name) => {
      if (!obj || typeof obj[name] !== "function" || obj[name].__hooked) return;
      const orig = obj[name].bind(obj);
      obj[name] = function (...args) {
        const entry = {
          name,
          n: args.length,
          types: args.map((a) =>
            a == null
              ? String(a)
              : typeof a === "function"
                ? "fn"
                : typeof a === "string"
                  ? "str:" + a.length + ":" + a.slice(0, 8)
                  : typeof a === "boolean"
                    ? "bool:" + a
                    : Array.isArray(a)
                      ? "arr:" + a.length
                      : typeof a
          ),
          progPrefix:
            typeof args[0] === "string" ? args[0].slice(0, 8) : null,
          progLen: typeof args[0] === "string" ? args[0].length : null,
          t: Date.now(),
        };
        window.__bgCalls.push(entry);
        const ret = orig(...args);
        // if ret[0] is snap producer
        try {
          if (Array.isArray(ret) && typeof ret[0] === "function") {
            const o0 = ret[0];
            ret[0] = function (...a2) {
              const r2 = o0(...a2);
              if (typeof r2 === "string" && r2.startsWith("!")) {
                window.__bgTokens.push({
                  via: name + ".ret0",
                  len: r2.length,
                  AAAA: r2.includes("AAAA"),
                  head: r2.slice(0, 40),
                });
              }
              return r2;
            };
          }
        } catch {
          /* ignore */
        }
        // async callback path: args[1] is often snap registrar
        try {
          if (typeof args[1] === "function") {
            const oc = args[1];
            args[1] = function (snap) {
              if (typeof snap === "function") {
                const os = snap;
                const wrapped = function (cb, ...rest) {
                  return os(function (tok) {
                    if (typeof tok === "string" && tok.startsWith("!")) {
                      window.__bgTokens.push({
                        via: name + ".async",
                        len: tok.length,
                        AAAA: tok.includes("AAAA"),
                        head: tok.slice(0, 40),
                      });
                    }
                    return cb(tok);
                  }, ...rest);
                };
                return oc(wrapped);
              }
              return oc(snap);
            };
          }
        } catch {
          /* ignore */
        }
        return ret;
      };
      obj[name].__hooked = true;
    };

    const bg = window.botguard;
    if (bg) {
      for (const k of Object.keys(bg)) {
        if (typeof bg[k] === "function") wrap(bg, k);
      }
    }
    // also observe new keys
    const obs = new MutationObserver(() => {});
    // poll for new methods
    window.__bgHookPoll = setInterval(() => {
      const b = window.botguard;
      if (!b) return;
      for (const k of Object.keys(b)) {
        if (typeof b[k] === "function") wrap(b, k);
      }
    }, 200);
  });

  await page.click("#identifierId", { clickCount: 3 });
  await page.keyboard.press("Backspace");
  await page.type("#identifierId", acc.email, { delay: 20 });
  await new Promise((r) => setTimeout(r, 2000));

  // Click Next
  const next = (await page.$("#identifierNext")) || (await page.$("#identifierNext button"));
  if (next) {
    await Promise.all([
      page
        .waitForNavigation({ waitUntil: "networkidle2", timeout: 45000 })
        .catch(() => {}),
      next.click(),
    ]);
  } else {
    await page.keyboard.press("Enter");
    await page
      .waitForNavigation({ waitUntil: "networkidle2", timeout: 45000 })
      .catch(() => {});
  }
  await new Promise((r) => setTimeout(r, 2500));

  const snap = await page.evaluate(() => {
    clearInterval(window.__bgHookPoll);
    const url = location.href;
    const text = document.body?.innerText?.slice(0, 500) || "";
    return {
      url,
      hasPwd:
        !!document.querySelector('input[type="password"]') ||
        /challenge\/pwd/i.test(url),
      calls: window.__bgCalls || [],
      tokens: window.__bgTokens || [],
      textHead: text.slice(0, 200),
    };
  });

  out = { method: "chrome-hook-natural-submit", email: acc.email, ...snap };
} finally {
  await browser.close().catch(() => {});
}

writeFileSync(S + "/chrome_hook_natural_submit.json", JSON.stringify(out, null, 2));
console.log(
  JSON.stringify(
    {
      hasPwd: out.hasPwd,
      url: out.url?.slice(0, 120),
      callsN: out.calls?.length,
      tokens: out.tokens,
      calls: out.calls?.slice(0, 15),
    },
    null,
    2
  )
);
