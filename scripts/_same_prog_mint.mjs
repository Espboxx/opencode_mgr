/**
 * Same chrome program in jsdom — use real CookieJar populated from chrome cookies.
 */
import { readFileSync, writeFileSync } from "node:fs";
import puppeteer from "puppeteer";
import {
  CookieJar, resolveProxy, installProxy, jarFetch, absUrl, batchUrl, batchBody, googleBatch,
} from "../src/httpJar.js";
import {
  extractBotguardPack, extractWizContext, mintBotguardToken,
} from "../src/botguardMint.js";
import { assertMiAcceptsToken, buildMi613eParams } from "../src/protocolLoginZero.js";
import { OPENAUTH, RPC, CHROME_UA } from "../src/env.js";
import { parseAccounts } from "../src/accountParser.js";

const SCRATCH =
  "C:/Users/93715/AppData/Local/Temp/grok-goal-67a1457cd9bc/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
installProxy(resolveProxy());

async function mi(jar, pageUrl, wiz, email, token, label) {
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
  const miRes = await googleBatch(jar, {
    url: miUrl,
    dsh: wiz.dsh,
    body: miBody,
    referer: pageUrl,
  });
  const text = await miRes.text();
  return { label, ...assertMiAcceptsToken(text), status: miRes.status };
}

function tokInfo(tok) {
  const t = String(tok || "");
  const i = t.indexOf("AAAA");
  return {
    len: t.length,
    head32: t.slice(0, 32),
    marker: i >= 0 ? t.slice(i, i + 28) : null,
    mid: t.slice(48, 88),
  };
}

const browser = await puppeteer.launch({
  headless: "new",
  args: [
    "--disable-blink-features=AutomationControlled",
    "--proxy-server=http://127.0.0.1:7897",
  ],
});
let chrome = {};
let pageUrlC = "";
let htmlC = "";
const jar = new CookieJar();
try {
  const page = await browser.newPage();
  await page.setUserAgent(CHROME_UA);
  await page.evaluateOnNewDocument(() => {
    Object.defineProperty(navigator, "webdriver", { get: () => undefined });
  });
  const authUrl = OPENAUTH.authorizeBase + "sp" + Math.random().toString(36).slice(2);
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
  await page.type("#identifierId", acc.email, { delay: 14 });
  await new Promise((r) => setTimeout(r, 1500));

  chrome = await page.evaluate(async () => {
    const html = document.documentElement.innerHTML;
    const start = html.indexOf("key: 'ds:4'");
    const chunk = html.slice(start, start + 250000);
    const dataPart = chunk.slice(chunk.indexOf("data:") + 5);
    const data = new Function(
      "return (" + dataPart.slice(0, dataPart.indexOf(", sideChannel")) + ")"
    )();
    const pack = data[4];
    const program = pack[4];
    const bg = window.botguard;
    const token = await new Promise((resolve) => {
      const t = setTimeout(() => resolve(null), 16000);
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
        [() => {}, () => {}, () => {}, () => {}]
      );
      setTimeout(() => {
        if (typeof snap === "function") {
          snap((tok) => {
            clearTimeout(t);
            resolve(String(tok));
          }, [null, null, null, null]);
        } else {
          clearTimeout(t);
          resolve(null);
        }
      }, 4000);
    });
    return {
      token,
      bang: !!(token && token.startsWith("!") && token.length > 800),
      program,
      programLen: program?.length,
      programHead: program?.slice(0, 40),
    };
  });
  pageUrlC = page.url();
  htmlC = await page.content();
  const cookies = await page.cookies();
  // Populate jar using document-cookie style sets
  for (const c of cookies) {
    try {
      // CookieJar API: use set if available
      if (typeof jar.set === "function") {
        jar.set(c.name + "=" + c.value, "https://" + (c.domain || "accounts.google.com").replace(/^\./, "") + (c.path || "/"));
      } else if (typeof jar.setCookie === "function") {
        await jar.setCookie(
          c.name + "=" + c.value + "; Domain=" + c.domain + "; Path=" + (c.path || "/"),
          "https://accounts.google.com/"
        );
      }
    } catch (e) {
      /* try raw store */
    }
  }
  // Fallback: if jar has no cookies, use undici session instead
} finally {
  await browser.close().catch(() => {});
}

// Also build fresh undici jar for reliability
const jarU = new CookieJar();
const authUrl = OPENAUTH.authorizeBase + "su" + Math.random().toString(36).slice(2);
let r = await jarFetch(jarU, authUrl);
r = await jarFetch(jarU, OPENAUTH.googleAuthorize, { referer: authUrl });
let loc = absUrl(OPENAUTH.googleAuthorize, r.headers.get("location"));
r = await jarFetch(jarU, loc);
loc = absUrl(loc, r.headers.get("location"));
let pageUrlU = loc;
while (loc && r.status >= 300 && r.status < 400) {
  pageUrlU = loc;
  r = await jarFetch(jarU, loc);
  const n = absUrl(loc, r.headers.get("location"));
  if (!n) break;
  loc = n;
}
const htmlU = await r.text();
pageUrlU = loc || pageUrlU;
const wizU = extractWizContext(htmlU, pageUrlU);
const packU = extractBotguardPack(htmlU);

// jsdom mint with CHROME program into undici session
const mintJ = await mintBotguardToken({
  interpreter: packU.interpreter,
  program: chrome.program || packU.program,
  email: acc.email,
  html: htmlU,
  pageUrl: pageUrlU,
  cookie: jarU.header(pageUrlU),
});

// jsdom mint with undici session's own program
const mintJ2 = await mintBotguardToken({
  ...packU,
  email: acc.email,
  html: htmlU,
  pageUrl: pageUrlU,
  cookie: jarU.header(pageUrlU),
});

// chrome token over undici session
const miChrome = chrome.bang
  ? await mi(jarU, pageUrlU, wizU, acc.email, chrome.token, "chrome-tok-undici")
  : { TL: false };
const miJ = mintJ.bang
  ? await mi(jarU, pageUrlU, wizU, acc.email, mintJ.token, "jsdom-chrome-prog")
  : { TL: false };
const miJ2 = mintJ2.bang
  ? await mi(jarU, pageUrlU, wizU, acc.email, mintJ2.token, "jsdom-own-prog")
  : { TL: false };

const out = {
  chrome: { ...tokInfo(chrome.token), bang: chrome.bang, progLen: chrome.programLen },
  jsdomChromeProg: { ...tokInfo(mintJ.token), bang: mintJ.bang },
  jsdomOwnProg: { ...tokInfo(mintJ2.token), bang: mintJ2.bang },
  programLens: { chrome: chrome.programLen, undici: packU.program?.length },
  programHeadSame: chrome.programHead === packU.program?.slice(0, 40),
  mi: { miChrome, miJ, miJ2 },
  conclusion:
    miChrome.TL && !miJ.TL
      ? "host residual confirmed with chrome program in jsdom"
      : JSON.stringify({ miChrome, miJ, miJ2 }),
};
writeFileSync(SCRATCH + "/same_prog_mint.json", JSON.stringify(out, null, 2));
writeFileSync(
  SCRATCH + "/mint-accept.json",
  JSON.stringify(
    {
      engine: "jsdom",
      bang: mintJ.bang,
      tokenLen: mintJ.token?.length,
      tokenHead: mintJ.token?.slice(0, 48),
      TL: !!miJ.TL,
      uicd: !!miJ.uicd,
      chromeTL: !!miChrome.TL,
      ownProgTL: !!miJ2.TL,
      ts: Date.now(),
    },
    null,
    2
  )
);
console.log(JSON.stringify(out, null, 2));
process.exit(miJ.TL ? 0 : 1);
