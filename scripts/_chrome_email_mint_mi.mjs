/**
 * Chrome: set identifier value (no type), mint, MI — confirm email gate for TL.
 * Then: same with jsdom via mintBotguardToken(pack.email=...).
 */
import puppeteer from "puppeteer";
import { readFileSync, writeFileSync } from "node:fs";
import { fetch as ufetch, ProxyAgent, setGlobalDispatcher } from "undici";
import { CHROME_UA, buildGoogleXhrHeaders, OPENAUTH, RPC } from "../src/env.js";
import {
  buildMi613eParams,
  parseWrbFr,
  extractTL,
  extractTLFromText,
} from "../src/protocolLoginZero.js";
import { batchUrl, batchBody } from "../src/httpJar.js";
import { parseAccounts } from "../src/accountParser.js";
import {
  CookieJar,
  resolveProxy,
  installProxy,
  jarFetch,
  absUrl,
  googleBatch,
} from "../src/httpJar.js";
import {
  extractBotguardPack,
  extractWizContext,
  mintBotguardToken,
} from "../src/botguardMint.js";

setGlobalDispatcher(new ProxyAgent("http://127.0.0.1:7897"));
const SCRATCH = "C:/Users/93715/AppData/Local/Temp/grok-goal-67a1457cd9bc/implementer";
const EMAIL = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0].email;

// --- Chrome path ---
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
const authUrl = OPENAUTH.authorizeBase + "ce" + Math.random().toString(36).slice(2);
await page.goto(authUrl, { waitUntil: "networkidle2", timeout: 60000 });
const gl = await page.waitForSelector('a[href*="/google/authorize"]', { timeout: 8000 });
await Promise.all([
  page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: 60000 }).catch(() => {}),
  gl.click(),
]);
await page.waitForSelector("#identifierId", { visible: true, timeout: 30000 });
await new Promise((r) => setTimeout(r, 2000));

// set value only
await page.evaluate((email) => {
  document.querySelector("#identifierId").value = email;
}, EMAIL);

const chromeMint = await page.evaluate(async () => {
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
  const emailVal = document.querySelector("#identifierId")?.value;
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
      if (typeof snap === "function") {
        snap((tok) => {
          clearTimeout(t);
          resolve(String(tok));
        }, [null, null, null, null]);
      } else {
        clearTimeout(t);
        resolve(null);
      }
    }, 2500);
  });
  return { token, emailVal, progLen: program.length };
});

const wiz = await page.evaluate(() => {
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
  };
});
const cookies = await page.cookies();
const cookieStr = cookies.map((c) => c.name + "=" + c.value).join("; ");
const html = await page.content();
const pageUrl = page.url();
await browser.close();

console.log("chrome mint", chromeMint.token?.length, "email", chromeMint.emailVal);

async function tryMi(label, token, wiz, cookieStr) {
  const miParams = buildMi613eParams({ email: EMAIL, bgToken: token, wiz });
  const miUrl = batchUrl({
    rpcids: RPC.email,
    sourcePath: RPC.sourceIdentifier,
    fSid: wiz.fSid,
    bl: wiz.bl,
    dsh: wiz.dsh,
    hl: "zh-CN",
  });
  const miBody = batchBody(RPC.email, miParams, wiz.at);
  const hdr = buildGoogleXhrHeaders({ dsh: wiz.dsh, cookie: cookieStr });
  hdr["Accept-Language"] = "zh-CN,zh;q=0.9";
  const res = await ufetch(miUrl, { method: "POST", headers: hdr, body: miBody });
  const text = await res.text();
  const TL = extractTL(parseWrbFr(text, RPC.email)?.data) || extractTLFromText(text);
  const out = {
    label,
    len: token?.length,
    TL: !!TL,
    uicd: text.includes("gf.uicd"),
    firstAuth: text.includes("FIRST_AUTH_FACTOR"),
  };
  console.log(JSON.stringify(out));
  return out;
}

const r1 = await tryMi("chrome-setvalue-mint", chromeMint.token, wiz, cookieStr);

// jsdom with same session cookies? cookies are chrome-only host - use fresh zero path
installProxy(resolveProxy());
const jar = new CookieJar();
const authUrl2 = OPENAUTH.authorizeBase + "jz" + Math.random().toString(36).slice(2);
let r = await jarFetch(jar, authUrl2);
r = await jarFetch(jar, OPENAUTH.googleAuthorize, { referer: authUrl2 });
let loc = absUrl(OPENAUTH.googleAuthorize, r.headers.get("location"));
r = await jarFetch(jar, loc);
loc = absUrl(loc, r.headers.get("location"));
let pageUrl2 = loc;
while (loc && r.status >= 300 && r.status < 400) {
  pageUrl2 = loc;
  r = await jarFetch(jar, loc);
  const n = absUrl(loc, r.headers.get("location"));
  if (!n) break;
  loc = n;
}
const html2 = await r.text();
pageUrl2 = loc || pageUrl2;
const pack = extractBotguardPack(html2);
pack.pageUrl = pageUrl2;
pack.email = EMAIL;
const wiz2 = extractWizContext(html2, pageUrl2);
const mint = await mintBotguardToken(pack);
console.log("jsdom mint", mint.bang, mint.token?.length);

const miParams = buildMi613eParams({ email: EMAIL, bgToken: mint.token, wiz: wiz2 });
const miUrl = batchUrl({
  rpcids: RPC.email,
  sourcePath: RPC.sourceIdentifier,
  fSid: wiz2.fSid,
  bl: wiz2.bl,
  dsh: wiz2.dsh,
  hl: "zh-CN",
});
const miBody = batchBody(RPC.email, miParams, wiz2.at);
const miRes = await googleBatch(jar, {
  url: miUrl,
  dsh: wiz2.dsh,
  body: miBody,
  referer: pageUrl2,
});
const miText = await miRes.text();
const TL = extractTL(parseWrbFr(miText, RPC.email)?.data) || extractTLFromText(miText);
const r2 = {
  label: "jsdom-email-mint",
  len: mint.token?.length,
  TL: !!TL,
  uicd: miText.includes("gf.uicd"),
  firstAuth: miText.includes("FIRST_AUTH_FACTOR"),
};
console.log(JSON.stringify(r2));

// Hybrid: chrome cookies + jsdom token from SAME session not possible easily
// Hybrid: use chrome token with undici already tested

writeFileSync(
  SCRATCH + "/chrome_email_mint_mi.json",
  JSON.stringify({ r1, r2 }, null, 2)
);
process.exit(r1.TL || r2.TL ? 0 : 3);
