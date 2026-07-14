/**
 * A/B: Chrome mint token → undici MI (same session cookies) vs jsdom mint → same MI path.
 * Proves whether residual is token content vs HTTP session.
 */
import puppeteer from "puppeteer";
import { readFileSync, writeFileSync } from "node:fs";
import {
  CookieJar,
  resolveProxy,
  installProxy,
  jarFetch,
  absUrl,
  batchUrl,
  batchBody,
  googleBatch,
} from "../src/httpJar.js";
import {
  extractBotguardPack,
  extractWizContext,
  mintBotguardToken,
} from "../src/botguardMint.js";
import {
  buildMi613eParams,
  parseWrbFr,
  extractTL,
  extractTLFromText,
} from "../src/protocolLoginZero.js";
import { OPENAUTH, RPC, CHROME_UA } from "../src/env.js";
import { parseAccounts } from "../src/accountParser.js";

const SCRATCH =
  "C:/Users/93715/AppData/Local/Temp/grok-goal-67a1457cd9bc/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];

installProxy(resolveProxy());

async function openChromeIdentifier() {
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
  const authUrl = OPENAUTH.authorizeBase + "ab" + Math.random().toString(36).slice(2);
  await page.goto(authUrl, { waitUntil: "networkidle2", timeout: 60000 });
  const gl = await page.waitForSelector('a[href*="/google/authorize"]', {
    timeout: 8000,
  });
  await Promise.all([
    page
      .waitForNavigation({ waitUntil: "domcontentloaded", timeout: 60000 })
      .catch(() => {}),
    gl.click(),
  ]);
  await page.waitForSelector("#identifierId", { visible: true, timeout: 30000 });
  await new Promise((r) => setTimeout(r, 2500));
  return { browser, page };
}

async function mintInChrome(page, email) {
  // type full email like interaction_mint winner
  await page.click("#identifierId", { clickCount: 3 });
  await page.keyboard.press("Backspace");
  await page.type("#identifierId", email, { delay: 18 });
  await new Promise((r) => setTimeout(r, 800));
  return page.evaluate(async () => {
    const html = document.documentElement.innerHTML;
    const start = html.indexOf("key: 'ds:4'");
    const chunk = html.slice(start, start + 250000);
    const dataPart = chunk.slice(chunk.indexOf("data:") + 5);
    const data = new Function(
      "return (" + dataPart.slice(0, dataPart.indexOf(", sideChannel")) + ")"
    )();
    const program = data[4][4];
    const bg = window.botguard;
    const emptyFns = [() => {}, () => {}, () => {}, () => {}];
    const el = document.querySelector("#identifierId");
    return await new Promise((resolve) => {
      const t = setTimeout(() => resolve(null), 18000);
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
        if (typeof snap === "function") {
          snap((tok) => {
            clearTimeout(t);
            resolve({
              token: String(tok),
              value: el?.value || "",
              dataInitial: el?.getAttribute("data-initial-value") || "",
              programLen: program.length,
            });
          }, [null, null, null, null]);
        } else {
          clearTimeout(t);
          resolve(null);
        }
      }, 2800);
    });
  });
}

async function wizOf(page) {
  return page.evaluate(() => {
    const u = new URL(location.href);
    return {
      at: window.WIZ_global_data?.SNlM0e,
      fSid: String(window.WIZ_global_data?.FdrFJe ?? ""),
      bl: window.WIZ_global_data?.cfb2h,
      dsh: u.searchParams.get("dsh") || window.WIZ_global_data?.Qzxixc,
      rart: u.searchParams.get("rart"),
      continue: u.searchParams.get("continue"),
      client_id: u.searchParams.get("client_id"),
      nonce: u.searchParams.get("nonce"),
      state: u.searchParams.get("state"),
      redirect_uri: u.searchParams.get("redirect_uri"),
      pageUrl: location.href,
    };
  });
}

async function cookiesToJar(page, jar) {
  const cookies = await page.cookies(
    "https://accounts.google.com",
    "https://www.google.com"
  );
  for (const c of cookies) {
    jar.setRaw(
      `${c.name}=${c.value}; Domain=${c.domain}; Path=${c.path || "/"}`,
      c.domain.replace(/^\./, "")
    );
  }
}

async function postMi(jar, wiz, email, token, label) {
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
    referer: wiz.pageUrl || "https://accounts.google.com/",
  });
  const miText = await miRes.text();
  const TL =
    extractTL(parseWrbFr(miText, RPC.email)?.data) || extractTLFromText(miText);
  return {
    label,
    TL: !!TL,
    uicd: miText.includes("gf.uicd"),
    firstAuth: miText.includes("firstAuth"),
    pwd: miText.includes("/challenge/pwd") || miText.includes("challenge/pwd"),
    tokenLen: token.length,
    head: miText.slice(0, 160).replace(/\n/g, "|"),
  };
}

// --- Path A: Chrome mint + undici MI with chrome cookies ---
const { browser, page } = await openChromeIdentifier();
const chromeMint = await mintInChrome(page, acc.email);
const wizChrome = await wizOf(page);
const jarChrome = new CookieJar();
await cookiesToJar(page, jarChrome);
console.log(
  "chrome mint",
  chromeMint?.token?.slice(0, 36),
  chromeMint?.token?.length,
  "value",
  chromeMint?.value?.slice(0, 20)
);

const rChrome =
  chromeMint?.token?.startsWith("!") &&
  (await postMi(
    jarChrome,
    wizChrome,
    acc.email,
    chromeMint.token,
    "chrome-token+chrome-cookies"
  ));
console.log("A", rChrome);

// grab html/program for jsdom path from same page
const html = await page.content();
const pageUrl = page.url();
await browser.close();

// --- Path B: jsdom mint with same program, undici session from scratch ---
const jarJ = new CookieJar();
const authUrl = OPENAUTH.authorizeBase + "js" + Math.random().toString(36).slice(2);
let r = await jarFetch(jarJ, authUrl);
r = await jarFetch(jarJ, OPENAUTH.googleAuthorize, { referer: authUrl });
let loc = absUrl(OPENAUTH.googleAuthorize, r.headers.get("location"));
r = await jarFetch(jarJ, loc);
loc = absUrl(loc, r.headers.get("location"));
let pUrl = loc;
while (loc && r.status >= 300 && r.status < 400) {
  pUrl = loc;
  r = await jarFetch(jarJ, loc);
  const n = absUrl(loc, r.headers.get("location"));
  if (!n) break;
  loc = n;
}
const htmlJ = await r.text();
pUrl = loc || pUrl;
const pack = extractBotguardPack(htmlJ);
pack.pageUrl = pUrl;
pack.email = acc.email;
const wizJ = extractWizContext(htmlJ, pUrl);
const mintJ = await mintBotguardToken(pack);
console.log("jsdom mint", mintJ.bang, mintJ.token?.length);

const rJsdom =
  mintJ.bang &&
  (await postMi(jarJ, wizJ, acc.email, mintJ.token, "jsdom-token+jsdom-cookies"));
console.log("B", rJsdom);

// --- Path C: Chrome token into jsdom jar (session mismatch expected?) ---
// Use chrome token with chrome jar again as control (already A)
// Path D: chrome token + jsdom jar (wrong session)
const rCross =
  chromeMint?.token?.startsWith("!") &&
  mintJ.bang &&
  (await postMi(
    jarJ,
    wizJ,
    acc.email,
    chromeMint.token,
    "chrome-token+jsdom-session"
  ));
console.log("C", rCross);

// Path E: jsdom token + chrome cookies/wiz (if still have wizChrome)
const rCross2 =
  mintJ.bang &&
  chromeMint?.token &&
  (await postMi(
    jarChrome,
    wizChrome,
    acc.email,
    mintJ.token,
    "jsdom-token+chrome-session"
  ));
console.log("D", rCross2);

const out = {
  A: rChrome,
  B: rJsdom,
  C: rCross,
  D: rCross2,
  chromeLen: chromeMint?.token?.length,
  jsdomLen: mintJ.token?.length,
  chromeHead: chromeMint?.token?.slice(0, 48),
  jsdomHead: mintJ.token?.slice(0, 48),
};
writeFileSync(SCRATCH + "/chrome_jsdom_ab_mi.json", JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
process.exit(rChrome?.TL && rJsdom?.TL ? 0 : rChrome?.TL ? 2 : 1);
