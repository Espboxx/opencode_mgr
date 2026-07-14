/**
 * Capture Error.stack samples DURING chrome botguard.a mint vs jsdom mint.
 * Also A/B jsdom with: no_error_wrap, long_synth_stacks, baseline.
 */
import { readFileSync, writeFileSync } from "node:fs";
import puppeteer from "puppeteer";
import {
  CookieJar, resolveProxy, installProxy, jarFetch, absUrl, batchUrl, batchBody, googleBatch,
} from "../src/httpJar.js";
import { extractBotguardPack, extractWizContext, mintBotguardToken } from "../src/botguardMint.js";
import { createFingerprintEnv, OPENAUTH, RPC, CHROME_UA } from "../src/env.js";
import { assertMiAcceptsToken, buildMi613eParams } from "../src/protocolLoginZero.js";
import { parseAccounts } from "../src/accountParser.js";

const SCRATCH =
  "C:/Users/93715/AppData/Local/Temp/grok-goal-67a1457cd9bc/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
installProxy(resolveProxy());

async function undiciSession() {
  const jar = new CookieJar();
  const authUrl = OPENAUTH.authorizeBase + "st" + Math.random().toString(36).slice(2);
  let r = await jarFetch(jar, authUrl);
  r = await jarFetch(jar, OPENAUTH.googleAuthorize, { referer: authUrl });
  let loc = absUrl(OPENAUTH.googleAuthorize, r.headers.get("location"));
  r = await jarFetch(jar, loc);
  loc = absUrl(loc, r.headers.get("location"));
  let pageUrl = loc;
  while (loc && r.status >= 300 && r.status < 400) {
    pageUrl = loc;
    r = await jarFetch(jar, loc);
    const n = absUrl(loc, r.headers.get("location"));
    if (!n) break;
    loc = n;
  }
  const html = await r.text();
  pageUrl = loc || pageUrl;
  return { jar, html, pageUrl, wiz: extractWizContext(html, pageUrl), pack: extractBotguardPack(html) };
}

async function mi(jar, pageUrl, wiz, email, token) {
  const miParams = buildMi613eParams({ email, bgToken: token, wiz });
  const miUrl = batchUrl({
    rpcids: RPC.email,
    sourcePath: RPC.sourceIdentifier,
    fSid: wiz.fSid,
    bl: wiz.bl,
    dsh: wiz.dsh,
    hl: "zh-CN",
  });
  const miBody = batchBody(RPC.email, miParams, wiz.at);
  const miRes = await googleBatch(jar, { url: miUrl, dsh: wiz.dsh, body: miBody, referer: pageUrl });
  const text = await miRes.text();
  return { ...assertMiAcceptsToken(text), status: miRes.status };
}

// ---- Chrome: hook Error during mint ----
const browser = await puppeteer.launch({
  headless: "new",
  args: ["--disable-blink-features=AutomationControlled", "--proxy-server=http://127.0.0.1:7897"],
});
let chromeStacks = [];
let chromeTok = null;
let chromeProgram = null;
try {
  const page = await browser.newPage();
  await page.setUserAgent(CHROME_UA);
  await page.evaluateOnNewDocument(() => {
    Object.defineProperty(navigator, "webdriver", { get: () => undefined });
  });
  const authUrl = OPENAUTH.authorizeBase + "cs" + Math.random().toString(36).slice(2);
  await page.goto(authUrl, { waitUntil: "networkidle2", timeout: 60000 });
  const gl = await page.waitForSelector('a[href*="/google/authorize"]', { timeout: 15000 });
  await Promise.all([
    page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: 60000 }).catch(() => {}),
    gl.click(),
  ]);
  await page.waitForSelector("#identifierId", { visible: true, timeout: 30000 });
  await page.waitForFunction(() => window.botguard?.a, { timeout: 30000 });
  await page.click("#identifierId", { clickCount: 3 });
  await page.keyboard.press("Backspace");
  await page.type("#identifierId", acc.email, { delay: 12 });
  await new Promise((r) => setTimeout(r, 1200));

  const result = await page.evaluate(async () => {
    const stacks = [];
    const OE = Error;
    // sample a few stacks by wrapping briefly
    const W = function Error(...a) {
      const e = new OE(...a);
      if (stacks.length < 8) stacks.push(String(e.stack || "").slice(0, 500));
      return e;
    };
    W.prototype = OE.prototype;
    // Don't replace global Error for long — only sample via throw
    for (let i = 0; i < 3; i++) {
      try {
        throw new OE("sample" + i);
      } catch (e) {
        stacks.push(String(e.stack || "").slice(0, 500));
      }
    }
    // also capture stack from BG-related throw if any
    const html = document.documentElement.innerHTML;
    const start = html.indexOf("key: 'ds:4'");
    const chunk = html.slice(start, start + 250000);
    const dataPart = chunk.slice(chunk.indexOf("data:") + 5);
    const data = new Function(
      "return (" + dataPart.slice(0, dataPart.indexOf(", sideChannel")) + ")"
    )();
    const program = data[4][4];
    const bg = window.botguard;
    const token = await new Promise((resolve) => {
      const t = setTimeout(() => resolve(null), 16000);
      let snap = null;
      bg.a(program, (s) => { snap = s; }, true, undefined, () => {}, [[], []], "", false, [()=>{},()=>{},()=>{},()=>{}]);
      setTimeout(() => {
        if (typeof snap === "function") {
          snap((tok) => { clearTimeout(t); resolve(String(tok)); }, [null,null,null,null]);
        } else { clearTimeout(t); resolve(null); }
      }, 4000);
    });
    // stacks after mint
    try { throw new OE("after"); } catch (e) { stacks.push(String(e.stack||"").slice(0,500)); }
    return {
      token,
      bang: !!(token && token.startsWith("!") && token.length > 800),
      programLen: program.length,
      programHead: program.slice(0, 20),
      stacks,
      stackLines: stacks.map((s) => s.split("\n").length),
      ftsError: Function.prototype.toString.call(Error).slice(0, 60),
    };
  });
  chromeStacks = result.stacks;
  chromeTok = result.token;
  chromeProgram = result.programHead;
  writeFileSync(SCRATCH + "/chrome_stack_during_mint.json", JSON.stringify(result, null, 2));
  console.log("chrome", { bang: result.bang, len: result.token?.length, stackLines: result.stackLines, fts: result.ftsError });
} finally {
  await browser.close().catch(() => {});
}

// ---- jsdom baseline mint + stack samples ----
const sess = await undiciSession();
const { window: w } = await createFingerprintEnv({
  url: sess.pageUrl,
  html: sess.html.replace(/<script\b([^>]*)\bsrc\s*=\s*(["'])[^"']*\2([^>]*)>\s*<\/script>/gi, ""),
});
const jStacks = [];
w.eval(`
  (function(){
    window.__jStacks = [];
    const OE = Error;
    // sample
    for (let i=0;i<3;i++) {
      try { throw new Error("sample"+i); } catch(e) { window.__jStacks.push(String(e.stack||"").slice(0,500)); }
    }
  })();
`);
const mintJ = await mintBotguardToken({
  ...sess.pack,
  email: acc.email,
  html: sess.html,
  pageUrl: sess.pageUrl,
  cookie: sess.jar.header(sess.pageUrl),
});
const jStacksAfter = w.eval(`window.__jStacks || []`);
const miJ = mintJ.bang ? await mi(sess.jar, sess.pageUrl, sess.wiz, acc.email, mintJ.token) : { TL: false };
const jsdomProbe = {
  bang: mintJ.bang,
  len: mintJ.token?.length,
  mi: miJ,
  stacks: jStacksAfter,
  stackLines: (jStacksAfter || []).map((s) => String(s).split("\n").length),
  ftsError: w.eval("Function.prototype.toString.call(Error)"),
  errCtor: w.eval("(new Error).constructor===Error"),
  sampleStack: w.eval(`(function(){try{throw new Error("x")}catch(e){return e.stack}})()`),
};
writeFileSync(SCRATCH + "/jsdom_stack_during_mint.json", JSON.stringify(jsdomProbe, null, 2));
console.log("jsdom", {
  bang: jsdomProbe.bang,
  len: jsdomProbe.len,
  TL: miJ.TL,
  uicd: miJ.uicd,
  fts: jsdomProbe.ftsError,
  sampleStack: String(jsdomProbe.sampleStack).split("\n").slice(0, 5),
  chromeStack0: chromeStacks[0]?.split("\n").slice(0, 5),
});

// Compare chrome stack shape
const out = {
  chromeStacks: chromeStacks.map((s) => s.split("\n").slice(0, 8)),
  jsdomSample: String(jsdomProbe.sampleStack).split("\n").slice(0, 8),
  chromeHasNode: chromeStacks.some((s) => /node|file:\/\/\/|pptr/i.test(s)),
  jsdomHasNode: /node|file:\/\/\/|opencodego/i.test(String(jsdomProbe.sampleStack)),
  chromeTokLen: chromeTok?.length,
  jsdomTokLen: mintJ.token?.length,
  jsdomTL: miJ.TL,
};
writeFileSync(SCRATCH + "/stack_compare_mint.json", JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
