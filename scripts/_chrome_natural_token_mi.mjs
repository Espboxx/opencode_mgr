/**
 * Get NATURAL submit token via CDP Fetch of MI body, then:
 * 1) undici exact replay (known works)
 * 2) undici with same token rebuilt via buildMi613eParams
 * Proves buildMi613eParams + natural token = TL.
 * Then try to mint that quality token in zero path by capturing
 * program from the MI request's own generation path.
 */
import puppeteer from "puppeteer";
import { writeFileSync, readFileSync } from "node:fs";
import { fetch as ufetch, ProxyAgent, setGlobalDispatcher } from "undici";
import { CHROME_UA, buildGoogleXhrHeaders, OPENAUTH, RPC } from "../src/env.js";
import {
  buildMi613eParams,
  parseWrbFr,
  extractTL,
  loginAccountZeroBrowser,
} from "../src/protocolLoginZero.js";
import { batchUrl, batchBody } from "../src/httpJar.js";
import { parseAccounts } from "../src/accountParser.js";
import {
  createFingerprintEnv,
} from "../src/env.js";
import { extractBotguardPack, extractWizContext, mintBotguardToken } from "../src/botguardMint.js";
import {
  CookieJar,
  resolveProxy,
  installProxy,
  jarFetch,
  absUrl,
  googleBatch,
} from "../src/httpJar.js";

setGlobalDispatcher(new ProxyAgent("http://127.0.0.1:7897"));
const SCRATCH = "C:/Users/93715/AppData/Local/Temp/grok-goal-67a1457cd9bc/implementer";
const EMAIL = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0].email;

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

const client = await page.createCDPSession();
await client.send("Fetch.enable", {
  patterns: [{ urlPattern: "*batchexecute*", requestStage: "Request" }],
});

let miCap = null;
client.on("Fetch.requestPaused", async (ev) => {
  const post = ev.request.postData || "";
  if (post.includes("MI613e") && !miCap) {
    miCap = {
      url: ev.request.url,
      post,
      headers: ev.request.headers,
    };
  }
  await client.send("Fetch.continueRequest", { requestId: ev.requestId });
});

const authUrl = OPENAUTH.authorizeBase + "nt" + Math.random().toString(36).slice(2);
await page.goto(authUrl, { waitUntil: "networkidle2", timeout: 60000 });
const gl = await page.waitForSelector('a[href*="/google/authorize"]', { timeout: 8000 });
await Promise.all([
  page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: 60000 }).catch(() => {}),
  gl.click(),
]);
await page.waitForSelector("#identifierId", { visible: true, timeout: 30000 });
await new Promise((r) => setTimeout(r, 2500));

// Save HTML for zero mint comparison
const html = await page.content();
const pageUrl = page.url();
writeFileSync(SCRATCH + "/nat_ident.html", html);

await page.type("#identifierId", EMAIL, { delay: 15 });
await page.keyboard.press("Enter");
await page.waitForSelector('input[type="password"]', { visible: true, timeout: 45000 });
await new Promise((r) => setTimeout(r, 500));

if (!miCap) {
  console.log("no MI capture");
  await browser.close();
  process.exit(2);
}

const inner = JSON.parse(JSON.parse(new URLSearchParams(miCap.post).get("f.req"))[0][0][1]);
const token = inner[37][2][0][1];
console.log("natural token", token.length, token.startsWith("!"), token.slice(0, 40));
writeFileSync(SCRATCH + "/nat_token.txt", token);
writeFileSync(SCRATCH + "/nat_mi_inner.json", JSON.stringify(inner));

const cookies = await page.cookies();
const cookieStr = cookies.map((c) => c.name + "=" + c.value).join("; ");
const dsh = inner[37][0];

// Rebuild with buildMi613eParams
const pairs = inner[37][3][1][6];
const map = Object.fromEntries(pairs);
const wiz = {
  dsh,
  rart: inner[37][3][0][0],
  continue: inner[37][3][0][4],
  client_id: inner[37][3][0][7],
  nonce: map.nonce,
  state: map.state,
  redirect_uri: map.redirect_uri,
  at: new URLSearchParams(miCap.post).get("at"),
  fSid: new URL(miCap.url).searchParams.get("f.sid"),
  bl: new URL(miCap.url).searchParams.get("bl"),
};

const built = buildMi613eParams({
  email: EMAIL,
  bgToken: token,
  wiz,
  deviceProof: inner[37][4],
  locale: inner[21],
});
console.log("built equal live", JSON.stringify(built) === JSON.stringify(inner));

const miBody = batchBody(RPC.email, built, wiz.at);
const hdr = buildGoogleXhrHeaders({ dsh, cookie: cookieStr });
hdr["Accept-Language"] = "zh-CN,zh;q=0.9";

const res = await ufetch(miCap.url, { method: "POST", headers: hdr, body: miBody });
const text = await res.text();
const TL = extractTL(parseWrbFr(text, RPC.email)?.data);
console.log("undici rebuild natural token", {
  TL: !!TL,
  TLVal: TL?.slice(0, 40),
  uicd: text.includes("gf.uicd"),
  pwd: text.includes("challenge/pwd") || text.includes("challenge\\/pwd"),
});

await browser.close();

// Now: zero mint from same HTML + same cookies, compare tokens
installProxy(resolveProxy());
const pack = extractBotguardPack(html);
pack.pageUrl = pageUrl;
const zeroMint = await mintBotguardToken(pack);
console.log("zero mint", zeroMint.bang, zeroMint.token?.length, zeroMint.token?.slice(0, 40));

// Token structure compare
function tokParts(t) {
  if (!t) return null;
  return {
    len: t.length,
    head40: t.slice(0, 40),
    hasAAA: t.includes("AgAAA"),
    aaaAt: t.indexOf("AgAAA"),
    gBB: t.indexOf("gBB34"),
  };
}
console.log("nat parts", tokParts(token));
console.log("zero parts", tokParts(zeroMint.token));

// Try MI with zero token + chrome cookies + chrome wiz (unfair but isolates token)
if (zeroMint.bang) {
  const built2 = buildMi613eParams({
    email: EMAIL,
    bgToken: zeroMint.token,
    wiz,
    deviceProof: inner[37][4],
    locale: "CN",
  });
  const body2 = batchBody(RPC.email, built2, wiz.at);
  const res2 = await ufetch(miCap.url, { method: "POST", headers: hdr, body: body2 });
  const text2 = await res2.text();
  console.log("undici zero-token chrome-session", {
    TL: !!extractTL(parseWrbFr(text2, RPC.email)?.data),
    uicd: text2.includes("gf.uicd"),
    pwd: text2.includes("challenge/pwd") || text2.includes("challenge\\/pwd"),
  });
}

writeFileSync(
  SCRATCH + "/natural_token_mi.json",
  JSON.stringify(
    {
      natLen: token.length,
      zeroLen: zeroMint.token?.length,
      rebuildTL: !!TL,
    },
    null,
    2
  )
);

process.exit(TL ? 0 : 3);
