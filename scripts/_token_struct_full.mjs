/**
 * Full binary structure compare: chrome cold mint token vs jsdom mint token.
 * Saves hex dumps of zero-run regions.
 */
import { readFileSync, writeFileSync } from "node:fs";
import puppeteer from "puppeteer";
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
  assertMiAcceptsToken,
  buildMi613eParams,
} from "../src/protocolLoginZero.js";
import { CHROME_UA, OPENAUTH, RPC } from "../src/env.js";
import { parseAccounts } from "../src/accountParser.js";

const S =
  "C:/Users/93715/AppData/Local/Temp/grok-goal-01f64fa3363a/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
installProxy(resolveProxy());

function decodeBang(tok) {
  if (!tok || tok[0] !== "!") return null;
  let b = tok.slice(1).replace(/-/g, "+").replace(/_/g, "/");
  while (b.length % 4) b += "=";
  return Buffer.from(b, "base64");
}

function analyze(tok, label) {
  const buf = decodeBang(tok);
  if (!buf) return { label, err: "decode" };
  const zeros = [];
  for (let i = 0; i < buf.length - 2; i++) {
    if (buf[i] === 0 && buf[i + 1] === 0) {
      let j = i;
      while (j < buf.length && buf[j] === 0) j++;
      zeros.push({ at: i, run: j - i, next: buf.subarray(i, Math.min(i + 12, buf.length)).toString("hex") });
      i = j;
    }
  }
  return {
    label,
    len: tok.length,
    bytes: buf.length,
    hasAAAA: tok.includes("AAAA"),
    head: tok.slice(0, 56),
    headHex: buf.subarray(0, 48).toString("hex"),
    midHex: buf.subarray(Math.floor(buf.length / 2) - 16, Math.floor(buf.length / 2) + 16).toString("hex"),
    zeros: zeros.slice(0, 15),
    // find gBB34 region
    gBB: tok.includes("gBB34") ? tok.indexOf("gBB34") : -1,
  };
}

// Chrome mint
const browser = await puppeteer.launch({
  headless: "new",
  args: [
    "--disable-blink-features=AutomationControlled",
    "--proxy-server=http://127.0.0.1:7897",
  ],
});
const page = await browser.newPage();
await page.setUserAgent(CHROME_UA);
const authUrl = OPENAUTH.authorizeBase + "ts" + Math.random().toString(36).slice(2);
await page.goto(authUrl, { waitUntil: "networkidle2", timeout: 60000 });
const gl = await page.waitForSelector('a[href*="/google/authorize"]', { timeout: 10000 });
await Promise.all([
  page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: 60000 }).catch(() => {}),
  gl.click(),
]);
await page.waitForSelector("#identifierId", { timeout: 30000 });
await page.waitForFunction(() => window.botguard?.a, { timeout: 30000 });
const chromePageUrl = page.url();
const chromeHtml = await page.content();
const chromePack = extractBotguardPack(chromeHtml);
const chromeWiz = extractWizContext(chromeHtml, chromePageUrl);

const chromeMint = await page.evaluate(async (program, email) => {
  const el = document.querySelector("#identifierId");
  if (el) {
    el.value = email;
    el.setAttribute("data-initial-value", email);
  }
  const emptyFns = [() => {}, () => {}, () => {}, () => {}];
  return await new Promise((resolve) => {
    const t = setTimeout(() => resolve(null), 16000);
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
}, chromePack.program, acc.email);

// undici session + jsdom mint (same program if possible - use undici pack)
const jar = new CookieJar();
const a2 = OPENAUTH.authorizeBase + "tj" + Math.random().toString(36).slice(2);
let r = await jarFetch(jar, a2);
r = await jarFetch(jar, OPENAUTH.googleAuthorize, { referer: a2 });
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
const pack = extractBotguardPack(html);
const wiz = extractWizContext(html, pageUrl);
const mint = await mintBotguardToken({
  interpreter: pack.interpreter,
  program: pack.program,
  email: acc.email,
  html,
  pageUrl,
  cookie: jar.header(pageUrl),
});

// Also mint jsdom with chrome program
const mint2 = await mintBotguardToken({
  interpreter: pack.interpreter,
  program: chromePack.program,
  email: acc.email,
  html,
  pageUrl,
  cookie: jar.header(pageUrl),
});

async function mi(token, j, w, purl) {
  if (!token?.startsWith("!")) return null;
  const miParams = buildMi613eParams({ email: acc.email, bgToken: token, wiz: w });
  const miUrl = batchUrl({
    rpcids: RPC.email,
    sourcePath: RPC.sourceIdentifier,
    fSid: w.fSid,
    bl: w.bl,
    dsh: w.dsh,
    hl: "zh-CN",
  });
  const miBody = batchBody(RPC.email, miParams, w.at);
  const miRes = await googleBatch(j, {
    url: miUrl,
    dsh: w.dsh,
    body: miBody,
    referer: purl,
  });
  return { ...assertMiAcceptsToken(await miRes.text()), status: miRes.status };
}

// chrome cookies jar
const cjar = new CookieJar();
for (const c of await page.cookies()) {
  cjar.setRaw(
    `${c.name}=${c.value}; Domain=${c.domain}; Path=${c.path || "/"}`,
    (c.domain || "accounts.google.com").replace(/^\./, "")
  );
}

const out = {
  chrome: chromeMint ? analyze(chromeMint, "chrome") : null,
  jsdomLocal: mint.token ? analyze(mint.token, "jsdom_local_prog") : null,
  jsdomChromeProg: mint2.token ? analyze(mint2.token, "jsdom_chrome_prog") : null,
  chromeProgHead: chromePack.program.slice(0, 40),
  jsdomProgHead: pack.program.slice(0, 40),
  mi: {
    chrome_chromeJar: chromeMint ? await mi(chromeMint, cjar, chromeWiz, chromePageUrl) : null,
    chrome_undici: chromeMint ? await mi(chromeMint, jar, wiz, pageUrl) : null,
    jsdomLocal: mint.token ? await mi(mint.token, jar, wiz, pageUrl) : null,
    jsdomChromeProg: mint2.token ? await mi(mint2.token, jar, wiz, pageUrl) : null,
  },
};

// binary shared prefix chrome vs jsdom
if (chromeMint && mint.token) {
  const a = decodeBang(chromeMint);
  const b = decodeBang(mint.token);
  let i = 0;
  const n = Math.min(a.length, b.length);
  while (i < n && a[i] === b[i]) i++;
  out.binaryLocal = {
    divergeAt: i,
    chromeBytes: a.length,
    jsdomBytes: b.length,
    chromeAtDiv: a.subarray(Math.max(0, i - 4), i + 16).toString("hex"),
    jsdomAtDiv: b.subarray(Math.max(0, i - 4), i + 16).toString("hex"),
  };
}
if (chromeMint && mint2.token) {
  const a = decodeBang(chromeMint);
  const b = decodeBang(mint2.token);
  let i = 0;
  const n = Math.min(a.length, b.length);
  while (i < n && a[i] === b[i]) i++;
  out.binaryChromeProg = {
    divergeAt: i,
    chromeBytes: a.length,
    jsdomBytes: b.length,
    chromeAtDiv: a.subarray(Math.max(0, i - 4), i + 16).toString("hex"),
    jsdomAtDiv: b.subarray(Math.max(0, i - 4), i + 16).toString("hex"),
  };
}

await browser.close();
writeFileSync(S + "/token_struct_full.json", JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
process.exit(out.mi?.jsdomLocal?.TL || out.mi?.jsdomChromeProg?.TL ? 0 : 1);
