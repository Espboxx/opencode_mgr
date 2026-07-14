/**
 * Chrome: poison Date.now to throw / return fixed — does mint still TL?
 * And poison performance.now to be high-res — still TL?
 * Isolates whether Date vs perf is decisive.
 */
import { writeFileSync, readFileSync } from "node:fs";
import puppeteer from "puppeteer";
import {
  CookieJar, resolveProxy, installProxy, batchUrl, batchBody, googleBatch,
} from "../src/httpJar.js";
import { extractWizContext } from "../src/botguardMint.js";
import { buildMi613eParams, assertMiAcceptsToken } from "../src/protocolLoginZero.js";
import { CHROME_UA, OPENAUTH, RPC } from "../src/env.js";
import { parseAccounts } from "../src/accountParser.js";

const SCRATCH =
  "C:/Users/93715/AppData/Local/Temp/grok-goal-67a1457cd9bc/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
installProxy(resolveProxy());

const browser = await puppeteer.launch({
  headless: "new",
  args: ["--disable-blink-features=AutomationControlled", "--proxy-server=http://127.0.0.1:7897"],
});
const page = await browser.newPage();
await page.setUserAgent(CHROME_UA);
const authUrl = OPENAUTH.authorizeBase + "pd" + Math.random().toString(36).slice(2);
await page.goto(authUrl, { waitUntil: "networkidle2", timeout: 60000 });
const gl = await page.waitForSelector('a[href*="/google/authorize"]', { timeout: 10000 });
await Promise.all([
  page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: 60000 }).catch(() => {}),
  gl.click(),
]);
await page.waitForSelector("#identifierId", { timeout: 30000 });
await page.waitForFunction(() => window.botguard?.a, { timeout: 30000 });
const pageUrl = page.url();
const html = await page.content();
const wiz = extractWizContext(html, pageUrl);
const jar = new CookieJar();
const cookies = await page.cookies();
for (const c of cookies) {
  jar.setRaw(
    `${c.name}=${c.value}; Domain=${c.domain}; Path=${c.path || "/"}`,
    (c.domain || "accounts.google.com").replace(/^\./, "")
  );
}

async function mintWithPoison(name, poisonFn) {
  if (poisonFn) await page.evaluate(poisonFn);
  await page.click("#identifierId", { clickCount: 3 });
  await page.keyboard.press("Backspace");
  await page.type("#identifierId", acc.email, { delay: 10 });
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
      const t = setTimeout(() => resolve(null), 14000);
      let snap = null;
      window.botguard.a(
        program,
        (s) => { snap = s; },
        true, undefined, () => {}, [[], []], "", false, emptyFns
      );
      setTimeout(() => {
        if (typeof snap === "function") {
          snap((tok) => { clearTimeout(t); resolve(tok); }, [null, null, null, null]);
        } else { clearTimeout(t); resolve(null); }
      }, 2500);
    });
    return {
      bang: !!(token && String(token).startsWith("!") && token.length > 800),
      len: token?.length || 0,
      token: token || null,
    };
  });
  let accept = { TL: false, uicd: null };
  if (mint.bang) {
    const miParams = buildMi613eParams({ email: acc.email, bgToken: mint.token, wiz });
    const miUrl = batchUrl({
      rpcids: RPC.email, sourcePath: RPC.sourceIdentifier,
      fSid: wiz.fSid, bl: wiz.bl, dsh: wiz.dsh, hl: "zh-CN",
    });
    const miBody = batchBody(RPC.email, miParams, wiz.at);
    const miRes = await googleBatch(jar, {
      url: miUrl, dsh: wiz.dsh, body: miBody, referer: pageUrl,
    });
    accept = assertMiAcceptsToken(await miRes.text());
  }
  return { name, bang: mint.bang, len: mint.len, ...accept };
}

const results = [];
// baseline
results.push(await mintWithPoison("none", null));
// Date.now returns constant
results.push(await mintWithPoison("date_fixed", () => {
  Date.now = () => 1700000000000;
}));
// Date.now is performance.now style high res via fake
results.push(await mintWithPoison("date_as_perf", () => {
  const t0 = performance.now();
  const base = 1700000000000;
  Date.now = () => base + performance.now() - t0;
}));
// Replace performance.now with Date-based quantize (our jsdom style)
results.push(await mintWithPoison("perf_as_date", () => {
  const t0 = Date.now();
  performance.now = () => Math.floor((Date.now() - t0) * 10) / 10;
}));
// Kill userAgent getter to return empty
results.push(await mintWithPoison("ua_empty", () => {
  Object.defineProperty(Navigator.prototype, "userAgent", {
    configurable: true,
    get() { return ""; },
  });
}));

await browser.close();
writeFileSync(SCRATCH + "/chrome_date_poison.json", JSON.stringify(results, null, 2));
console.log(JSON.stringify(results, null, 2));
