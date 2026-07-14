/**
 * What CallSite methods does BotGuard actually invoke during mint on Chrome?
 * And does Error.prepareStackTrace get a function assigned?
 */
import { writeFileSync, readFileSync } from "node:fs";
import puppeteer from "puppeteer";
import { CHROME_UA, OPENAUTH } from "../src/env.js";
import { extractBotguardPack } from "../src/botguardMint.js";
import { parseAccounts } from "../src/accountParser.js";

const S =
  "C:/Users/93715/AppData/Local/Temp/grok-goal-01f64fa3363a/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];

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
  window.__cs = { gets: 0, sets: 0, methods: {}, stacks: 0, pstType: [] };
  const desc = Object.getOwnPropertyDescriptor(Error, "prepareStackTrace");
  let userPst = undefined;
  Object.defineProperty(Error, "prepareStackTrace", {
    configurable: true,
    enumerable: false,
    get() {
      window.__cs.gets++;
      window.__cs.pstType.push(typeof userPst);
      return userPst;
    },
    set(fn) {
      window.__cs.sets++;
      userPst = fn;
      if (typeof fn === "function") {
        const wrapped = function (err, sites) {
          window.__cs.stacks++;
          if (Array.isArray(sites) && sites[0]) {
            const s = sites[0];
            const proto = Object.getPrototypeOf(s) || s;
            const names = Object.getOwnPropertyNames(proto);
            for (const n of names) {
              if (typeof s[n] === "function") {
                try {
                  s[n]();
                  window.__cs.methods[n] = (window.__cs.methods[n] || 0) + 1;
                } catch {
                  window.__cs.methods[n] = (window.__cs.methods[n] || 0) + 1;
                }
              }
            }
            // also try common
            for (const n of [
              "getFileName",
              "getLineNumber",
              "getColumnNumber",
              "getFunctionName",
              "getTypeName",
              "isNative",
              "isEval",
              "isConstructor",
              "isToplevel",
              "getScriptHash",
              "isAsync",
              "getPromiseIndex",
              "getEnclosingColumnNumber",
              "getEnclosingLineNumber",
              "getScriptNameOrSourceURL",
              "toString",
            ]) {
              try {
                if (typeof s[n] === "function") {
                  s[n]();
                  window.__cs.methods["try_" + n] =
                    (window.__cs.methods["try_" + n] || 0) + 1;
                }
              } catch {}
            }
          }
          return typeof fn === "function" ? fn(err, sites) : String(err);
        };
        userPst = wrapped;
      }
    },
  });
});

const authUrl = OPENAUTH.authorizeBase + "cs" + Math.random().toString(36).slice(2);
await page.goto(authUrl, { waitUntil: "networkidle2", timeout: 60000 });
const gl = await page.waitForSelector('a[href*="/google/authorize"]', {
  timeout: 10000,
});
await Promise.all([
  page
    .waitForNavigation({ waitUntil: "domcontentloaded", timeout: 60000 })
    .catch(() => {}),
  gl.click(),
]);
await page.waitForSelector("#identifierId", { timeout: 30000 });
await page.waitForFunction(() => window.botguard?.a, { timeout: 30000 });
const html = await page.content();
const pack = extractBotguardPack(html);

const out = await page.evaluate(async (program, email) => {
  const el = document.querySelector("#identifierId");
  if (el) {
    el.value = email;
    el.setAttribute("data-initial-value", email);
  }
  // reset counters for mint only
  window.__cs.gets = 0;
  window.__cs.sets = 0;
  window.__cs.methods = {};
  window.__cs.stacks = 0;
  window.__cs.pstType = [];
  const emptyFns = [() => {}, () => {}, () => {}, () => {}];
  const token = await new Promise((resolve) => {
    const t = setTimeout(() => resolve(null), 16000);
    let snap = null;
    window.botguard.a(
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
      if (typeof snap === "function") {
        snap(
          (tok) => {
            clearTimeout(t);
            resolve(String(tok));
          },
          [null, null, null, null]
        );
      } else {
        clearTimeout(t);
        resolve(null);
      }
    }, 4000);
  });
  return {
    bang: !!(token && token[0] === "!"),
    len: token?.length,
    hasAAAA: !!(token && token.includes("AAAA")),
    cs: window.__cs,
  };
}, pack.program, acc.email);

await browser.close();
writeFileSync(S + "/chrome_callsite_probe.json", JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
