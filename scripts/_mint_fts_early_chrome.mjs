/**
 * Install Function.toString hook BEFORE botguard loads in Chrome
 * (evaluateOnNewDocument) so ftsN counts are comparable to jsdom.
 */
import { readFileSync, writeFileSync } from "node:fs";
import puppeteer from "puppeteer";
import {
  CookieJar,
  resolveProxy,
  installProxy,
  batchUrl,
  batchBody,
  googleBatch,
} from "../src/httpJar.js";
import { extractBotguardPack, extractWizContext } from "../src/botguardMint.js";
import { buildMi613eParams, assertMiAcceptsToken } from "../src/protocolLoginZero.js";
import { CHROME_UA, OPENAUTH, RPC } from "../src/env.js";
import { parseAccounts } from "../src/accountParser.js";

const SCRATCH =
  "C:/Users/93715/AppData/Local/Temp/grok-goal-67a1457cd9bc/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
installProxy(resolveProxy());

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
  window.__fts = { n: 0, bad: 0, samples: [] };
  const oft = Function.prototype.toString;
  Function.prototype.toString = function () {
    window.__fts.n++;
    let s;
    try {
      s = oft.call(this);
    } catch (e) {
      s = "err";
    }
    if (typeof s === "string" && !s.includes("[native code]")) {
      window.__fts.bad++;
      if (window.__fts.samples.length < 12) {
        window.__fts.samples.push({
          name: this?.name || "",
          head: s.slice(0, 100),
          len: s.length,
        });
      }
    }
    return s;
  };
});

const authUrl = OPENAUTH.authorizeBase + "fe" + Math.random().toString(36).slice(2);
await page.goto(authUrl, { waitUntil: "networkidle2", timeout: 60000 });
const gl = await page.waitForSelector('a[href*="/google/authorize"]', { timeout: 10000 });
await Promise.all([
  page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: 60000 }).catch(() => {}),
  gl.click(),
]);
await page.waitForSelector("#identifierId", { timeout: 30000 });
await page.waitForFunction(() => window.botguard?.a, { timeout: 30000 });
const pre = await page.evaluate(() => ({ ...window.__fts, samples: window.__fts.samples.slice() }));
// reset counters for mint-only window
await page.evaluate(() => {
  window.__fts.n = 0;
  window.__fts.bad = 0;
  window.__fts.samples = [];
});
await page.click("#identifierId", { clickCount: 3 });
await page.keyboard.press("Backspace");
await page.type("#identifierId", acc.email, { delay: 12 });
await new Promise((r) => setTimeout(r, 500));

const mint = await page.evaluate(async () => {
  const html = document.documentElement.innerHTML;
  const start = html.indexOf("key: 'ds:4'");
  const chunk = html.slice(start, start + 250000);
  const dataPart = chunk.slice(chunk.indexOf("data:") + 5);
  const data = new Function(
    "return (" + dataPart.slice(0, dataPart.indexOf(", sideChannel")) + ")"
  )();
  const program = data[4][4];
  const emptyFns = [() => {}, () => {}, () => {}, () => {}];
  const token = await new Promise((resolve) => {
    const t = setTimeout(() => resolve(null), 15000);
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
    token,
    len: token?.length,
    bang: !!(token && token.startsWith("!") && token.length > 800),
    fts: { ...window.__fts, samples: window.__fts.samples.slice() },
  };
});
await browser.close();

const out = { preLoad: pre, mintPhase: mint.fts, bang: mint.bang, len: mint.len };
writeFileSync(SCRATCH + "/chrome_fts_early.json", JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
