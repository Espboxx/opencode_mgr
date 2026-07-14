/**
 * Navigate to accounts.google.com identifier (real origin), then wipe ALL scripts'
 * botguard and re-eval only pack.interpreter — already proven TL via reeval.
 * New: mint in chrome page BUT force navigator/canvas to match jsdom values
 * (if still TL: host residual confirmed; if uicd: value residual).
 */
import { readFileSync, writeFileSync } from "node:fs";
import puppeteer from "puppeteer";
import {
  CookieJar, resolveProxy, installProxy, batchUrl, batchBody, googleBatch,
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
  args: ["--disable-blink-features=AutomationControlled", "--proxy-server=http://127.0.0.1:7897"],
});
const page = await browser.newPage();
await page.setUserAgent(CHROME_UA);
const authUrl = OPENAUTH.authorizeBase + "jv" + Math.random().toString(36).slice(2);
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
const pack = extractBotguardPack(html);
const jar = new CookieJar();
for (const c of await page.cookies()) {
  jar.setRaw(
    `${c.name}=${c.value}; Domain=${c.domain}; Path=${c.path || "/"}`,
    (c.domain || "accounts.google.com").replace(/^\./, "")
  );
}

// Force jsdom-like timing: performance.now = Date-based quantize, no Date.now variety
await page.evaluate(() => {
  const t0 = Date.now();
  performance.now = () => Math.floor((Date.now() - t0) * 10) / 10;
});

await page.click("#identifierId", { clickCount: 3 });
await page.keyboard.press("Backspace");
await page.type("#identifierId", acc.email, { delay: 12 });
await new Promise((r) => setTimeout(r, 800));

// reeval interpreter after wipe (same as proven TL path) but with perf poisoned
const mint = await page.evaluate(async (interp, program) => {
  try { delete window.botguard; } catch { window.botguard = undefined; }
  (0, eval)(interp);
  const emptyFns = [() => {}, () => {}, () => {}, () => {}];
  const token = await new Promise((resolve) => {
    const t = setTimeout(() => resolve(null), 15000);
    let snap = null;
    window.botguard.a(
      program, (s) => { snap = s; },
      true, undefined, () => {}, [[], []], "", false, emptyFns
    );
    setTimeout(() => {
      if (typeof snap === "function") {
        snap((tok) => { clearTimeout(t); resolve(tok); }, [null, null, null, null]);
      } else { clearTimeout(t); resolve(null); }
    }, 3500);
  });
  return {
    bang: !!(token && token.startsWith("!") && token.length > 800),
    len: token?.length,
    token,
  };
}, pack.interpreter, pack.program);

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
await browser.close();

const out = {
  bang: mint.bang,
  len: mint.len,
  accept,
  note: "reeval interp + jsdom-like performance.now on Blink host",
};
writeFileSync(SCRATCH + "/chrome_jsdom_perf_poison.json", JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
process.exit(accept.TL ? 0 : 1);
