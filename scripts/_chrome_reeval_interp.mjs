/**
 * Mint inside a REAL Chrome page using ONLY the same interpreter string + env
 * surfaces that jsdom has — by replacing window.botguard with a fresh eval of
 * pack.interpreter AFTER stripping chrome's native botguard.
 *
 * If this still TL: residual is host V8/Blink beyond env surface.
 * If this becomes uicd: residual is how we install/eval interpreter in jsdom.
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
const authUrl = OPENAUTH.authorizeBase + "ri" + Math.random().toString(36).slice(2);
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

await page.click("#identifierId", { clickCount: 3 });
await page.keyboard.press("Backspace");
await page.type("#identifierId", acc.email, { delay: 12 });
await new Promise((r) => setTimeout(r, 800));

// A) natural chrome botguard mint (control)
const natural = await page.evaluate(async (program) => {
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
    }, 3000);
  });
  return {
    via: "natural",
    bang: !!(token && token.startsWith("!") && token.length > 800),
    len: token?.length,
    token,
    keys: Object.keys(window.botguard || {}),
  };
}, pack.program);

// B) wipe botguard, re-eval ONLY ds:4 interpreter string, remint
const reeval = await page.evaluate(async (interp, program) => {
  // wipe
  try { delete window.botguard; } catch { window.botguard = undefined; }
  // eval same interpreter string jsdom uses
  try {
    (0, eval)(interp);
  } catch (e) {
    return { via: "reeval", err: e.message };
  }
  if (!window.botguard?.a) {
    return { via: "reeval", err: "no botguard.a after reeval", keys: Object.keys(window).filter(k=>/bot|guard/i.test(k)) };
  }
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
    via: "reeval-interp",
    bang: !!(token && token.startsWith("!") && token.length > 800),
    len: token?.length,
    token,
    keys: Object.keys(window.botguard || {}),
  };
}, pack.interpreter, pack.program);

async function mi(token) {
  if (!token) return { TL: false, uicd: null };
  const miParams = buildMi613eParams({ email: acc.email, bgToken: token, wiz });
  const miUrl = batchUrl({
    rpcids: RPC.email, sourcePath: RPC.sourceIdentifier,
    fSid: wiz.fSid, bl: wiz.bl, dsh: wiz.dsh, hl: "zh-CN",
  });
  const miBody = batchBody(RPC.email, miParams, wiz.at);
  const miRes = await googleBatch(jar, {
    url: miUrl, dsh: wiz.dsh, body: miBody, referer: pageUrl,
  });
  return assertMiAcceptsToken(await miRes.text());
}

const out = {
  natural: { ...natural, token: undefined, mi: await mi(natural.token) },
  reeval: { ...reeval, token: undefined, mi: await mi(reeval.token) },
  interpLen: pack.interpreter.length,
  programLen: pack.program.length,
};
await browser.close();
writeFileSync(SCRATCH + "/chrome_reeval_interp.json", JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
process.exit(out.reeval?.mi?.TL ? 0 : 1);
