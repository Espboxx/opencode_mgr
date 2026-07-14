/**
 * Isolate failure: Chrome mint + cookies → undici MI vs in-page fetch MI.
 * Also: undici mint + chrome cookies.
 */
import puppeteer from "puppeteer";
import { writeFileSync, readFileSync } from "node:fs";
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
import { buildMi613eParams, parseWrbFr, extractTL } from "../src/protocolLoginZero.js";
import { OPENAUTH, RPC, CHROME_UA, buildGoogleXhrHeaders } from "../src/env.js";
import { parseAccounts } from "../src/accountParser.js";
import { fetch as ufetch } from "undici";

const SCRATCH = "C:/Users/93715/AppData/Local/Temp/grok-goal-67a1457cd9bc/implementer";
const UA = CHROME_UA;
const EMAIL = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0].email;

installProxy(resolveProxy());

const browser = await puppeteer.launch({
  headless: "new",
  args: [
    "--disable-blink-features=AutomationControlled",
    "--proxy-server=http://127.0.0.1:7897",
  ],
});
const page = await browser.newPage();
await page.setUserAgent(UA);
await page.evaluateOnNewDocument(() => {
  Object.defineProperty(navigator, "webdriver", { get: () => undefined });
});

const authUrl =
  "https://auth.opencode.ai/authorize?client_id=app&redirect_uri=" +
  encodeURIComponent("https://opencode.ai/auth/callback") +
  "&response_type=code&state=r" +
  Math.random().toString(36).slice(2);
await page.goto(authUrl, { waitUntil: "networkidle2", timeout: 60000 });
const gl = await page.waitForSelector('a[href*="/google/authorize"]', { timeout: 8000 });
await Promise.all([
  page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: 60000 }).catch(() => {}),
  gl.click(),
]);
await page.waitForSelector("#identifierId", { visible: true, timeout: 30000 });
await new Promise((r) => setTimeout(r, 2500));

const snap = await page.evaluate(async () => {
  const html = document.documentElement.innerHTML;
  const pageUrl = location.href;
  const start = html.indexOf("key: 'ds:4'");
  const chunk = html.slice(start, start + 250000);
  const dataPart = chunk.slice(chunk.indexOf("data:") + 5);
  const data = new Function("return (" + dataPart.slice(0, dataPart.indexOf(", sideChannel")) + ")")();
  const program = data[4][4];
  const bg = window.botguard;

  const token = await new Promise((resolve) => {
    const t = setTimeout(() => resolve(null), 10000);
    const ret = bg.a(
      program,
      (asyncSnap) => {
        if (typeof asyncSnap === "function") {
          asyncSnap((tok) => {
            clearTimeout(t);
            resolve(String(tok));
          }, [null, null, null, null]);
        }
      },
      true,
      document.body,
      () => {},
      [[], []]
    );
    if (Array.isArray(ret) && typeof ret[0] === "function") {
      try {
        ret[0]((tok) => {
          clearTimeout(t);
          resolve(String(tok));
        });
      } catch {}
    }
  });

  const wiz = {
    at: window.WIZ_global_data?.SNlM0e,
    fSid: String(window.WIZ_global_data?.FdrFJe ?? ""),
    bl: window.WIZ_global_data?.cfb2h,
    dsh: new URL(pageUrl).searchParams.get("dsh") || window.WIZ_global_data?.Qzxixc,
    rart: new URL(pageUrl).searchParams.get("rart"),
    continue: new URL(pageUrl).searchParams.get("continue"),
    client_id: new URL(pageUrl).searchParams.get("client_id"),
    nonce: new URL(pageUrl).searchParams.get("nonce"),
    state: new URL(pageUrl).searchParams.get("state"),
    redirect_uri: new URL(pageUrl).searchParams.get("redirect_uri"),
  };

  return {
    token,
    tokenBang: token?.startsWith("!"),
    tokenLen: token?.length,
    wiz,
    pageUrl,
    cookies: document.cookie,
    htmlLen: html.length,
    html, // heavy but needed for undici mint compare
  };
});

const cookies = await page.cookies();
const gaps = cookies.find((c) => c.name === "__Host-GAPS");
const otz = cookies.find((c) => c.name === "OTZ");
console.log("chrome mint", snap.tokenBang, snap.tokenLen, "GAPS", !!gaps, "OTZ", otz?.value);
console.log("wiz", {
  at: !!snap.wiz.at,
  fSid: snap.wiz.fSid,
  dsh: snap.wiz.dsh,
  rart: snap.wiz.rart?.slice(0, 20),
});

// Build MI params with chrome token
const miParams = buildMi613eParams({
  email: EMAIL,
  bgToken: snap.token,
  wiz: snap.wiz,
  checkConnection: "", // match chrome empty
});
// match chrome locale
miParams[21] = "CN";
miParams[23] = ["", "", 0];
// generate p37[4] as random EC-like (won't match) — leave fixture

const miUrl = batchUrl({
  rpcids: RPC.email,
  sourcePath: RPC.sourceIdentifier,
  fSid: snap.wiz.fSid,
  bl: snap.wiz.bl,
  dsh: snap.wiz.dsh,
});
const miBody = batchBody(RPC.email, miParams, snap.wiz.at);

// A) In-page fetch with chrome session
const inPage = await page.evaluate(
  async ({ url, body, dsh }) => {
    const res = await fetch(url, {
      method: "POST",
      credentials: "include",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8",
        "X-Same-Domain": "1",
        "x-goog-ext-278367001-jspb": '["GeneralOAuthFlow"]',
        "x-goog-ext-391502476-jspb": JSON.stringify([dsh, "lso"]),
      },
      body,
    });
    const text = await res.text();
    return { status: res.status, text: text.slice(0, 800), hasTL: text.includes('"TL"'), uicd: text.includes("gf.uicd") };
  },
  { url: miUrl, body: miBody, dsh: snap.wiz.dsh }
);
console.log("A in-page chrome-token+built-body", inPage);

// B) undici with chrome cookies + chrome token
const cookieStr = cookies
  .filter((c) => c.domain.includes("google") || !c.domain)
  .map((c) => c.name + "=" + c.value)
  .join("; ");
const hdr = buildGoogleXhrHeaders({
  dsh: snap.wiz.dsh,
  cookie: cookieStr,
  referer: "https://accounts.google.com/",
});
// force zh-CN like live
hdr["Accept-Language"] = "zh-CN,zh;q=0.9";
const undiciRes = await ufetch(miUrl, { method: "POST", headers: hdr, body: miBody });
const undiciText = await undiciRes.text();
console.log("B undici chrome-token+cookies", {
  status: undiciRes.status,
  hasTL: undiciText.includes('"TL"'),
  uicd: undiciText.includes("gf.uicd"),
  head: undiciText.replace(/\n/g, "|").slice(0, 250),
});

// C) undici mint from same html + chrome cookies
const pack = extractBotguardPack(snap.html);
pack.pageUrl = snap.pageUrl;
const nodeMint = await mintBotguardToken(pack);
console.log("C node mint", nodeMint.bang, nodeMint.token?.length);
const miParams2 = buildMi613eParams({
  email: EMAIL,
  bgToken: nodeMint.token,
  wiz: snap.wiz,
});
miParams2[21] = "CN";
miParams2[23] = ["", "", 0];
const miBody2 = batchBody(RPC.email, miParams2, snap.wiz.at);
const undiciRes2 = await ufetch(miUrl, { method: "POST", headers: hdr, body: miBody2 });
const undiciText2 = await undiciRes2.text();
console.log("C undici node-mint+chrome-cookies", {
  status: undiciRes2.status,
  hasTL: undiciText2.includes('"TL"'),
  uicd: undiciText2.includes("gf.uicd"),
  head: undiciText2.replace(/\n/g, "|").slice(0, 250),
});

// D) in-page with node mint token
const inPage2 = await page.evaluate(
  async ({ url, body, dsh }) => {
    const res = await fetch(url, {
      method: "POST",
      credentials: "include",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8",
        "X-Same-Domain": "1",
        "x-goog-ext-278367001-jspb": '["GeneralOAuthFlow"]',
        "x-goog-ext-391502476-jspb": JSON.stringify([dsh, "lso"]),
      },
      body,
    });
    const text = await res.text();
    return { status: res.status, hasTL: text.includes('"TL"'), uicd: text.includes("gf.uicd"), head: text.slice(0, 400) };
  },
  { url: miUrl, body: miBody2, dsh: snap.wiz.dsh }
);
console.log("D in-page node-mint", inPage2);

// E) natural chrome type+enter for comparison
await page.type("#identifierId", EMAIL, { delay: 10 });
await page.keyboard.press("Enter");
const pwd = await page.waitForSelector('input[type="password"]', { visible: true, timeout: 30000 }).catch(() => null);
console.log("E natural chrome password shown?", !!pwd);

writeFileSync(
  SCRATCH + "/replay_mi.json",
  JSON.stringify(
    {
      inPage,
      undici: { hasTL: undiciText.includes('"TL"'), uicd: undiciText.includes("gf.uicd"), head: undiciText.slice(0, 500) },
      nodeMint: { bang: nodeMint.bang, len: nodeMint.token?.length },
      undici2: { hasTL: undiciText2.includes('"TL"'), uicd: undiciText2.includes("gf.uicd") },
      inPage2,
      naturalPwd: !!pwd,
    },
    null,
    2
  )
);

await browser.close();
