import { readFileSync, writeFileSync } from "node:fs";
import puppeteer from "puppeteer";
import {
  CookieJar, resolveProxy, installProxy, jarFetch, absUrl,
  batchUrl, batchBody, googleBatch,
} from "../src/httpJar.js";
import { extractBotguardPack, extractWizContext, mintBotguardToken } from "../src/botguardMint.js";
import { CHROME_UA, OPENAUTH, RPC } from "../src/env.js";
import { assertMiAcceptsToken, buildMi613eParams } from "../src/protocolLoginZero.js";
import { parseAccounts } from "../src/accountParser.js";

const S = "C:/Users/93715/AppData/Local/Temp/grok-goal-449fced5b757/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
installProxy(resolveProxy());
process.env.OPENCODE_BSC_BLANK_FAIL = "0";
process.env.BOTGUARD_COLLECT_MS = "6000";

function r52full(tok) {
  if (!tok?.startsWith("!")) return null;
  let b = tok.slice(1).replace(/-/g, "+").replace(/_/g, "/");
  while (b.length % 4) b += "=";
  const buf = Buffer.from(b, "base64");
  for (let i = 85; i < 140 && i < buf.length - 8; i++) {
    if (buf[i] === 0x52) {
      const next = buf.readUInt32BE(i + 1);
      if (next <= 0 || next > 4000) continue;
      const payload = buf.subarray(i + 5, Math.min(i + 5 + next, buf.length));
      return {
        at: i,
        prev: buf.readUInt32BE(i - 4),
        next,
        hasAAAA: tok.includes("AAAA"),
        len: tok.length,
        bytes: buf.length,
        marker: payload.subarray(0, 6).toString("hex"),
        body: payload.subarray(6).toString("hex"),
        bodyLen: Math.max(0, payload.length - 6),
        midHex: buf.subarray(5, 48).toString("hex"),
        preRHex: buf.subarray(Math.max(0, i - 24), i).toString("hex"),
      };
    }
  }
  return null;
}

async function mi(jar, tok, wiz, pageUrl) {
  if (!tok?.startsWith("!")) return { err: "no bang" };
  const p = buildMi613eParams({ email: acc.email, bgToken: tok, wiz });
  const url = batchUrl({
    rpcids: RPC.email, sourcePath: RPC.sourceIdentifier,
    fSid: wiz.fSid, bl: wiz.bl, dsh: wiz.dsh, hl: "zh-CN",
  });
  const body = batchBody(RPC.email, p, wiz.at);
  const res = await googleBatch(jar, { url, dsh: wiz.dsh, body, referer: pageUrl });
  return { status: res.status, ...assertMiAcceptsToken(await res.text()) };
}

const jar = new CookieJar();
const auth = OPENAUTH.authorizeBase + "fx" + Math.random().toString(36).slice(2);
let r = await jarFetch(jar, auth);
r = await jarFetch(jar, OPENAUTH.googleAuthorize, { referer: auth });
let loc = absUrl(OPENAUTH.googleAuthorize, r.headers.get("location"));
r = await jarFetch(jar, loc);
loc = absUrl(loc, r.headers.get("location"));
let pageUrl = loc;
while (loc && r.status >= 300 && r.status < 400) {
  pageUrl = loc; r = await jarFetch(jar, loc);
  const n = absUrl(loc, r.headers.get("location")); if (!n) break; loc = n;
}
const html = await r.text();
pageUrl = loc || pageUrl;
const pack = extractBotguardPack(html);
const wiz = extractWizContext(html, pageUrl);

// chrome cold on full accounts page
const browser = await puppeteer.launch({
  headless: "new",
  args: ["--disable-blink-features=AutomationControlled", "--proxy-server=http://127.0.0.1:7897"],
});
let chromeTok = null;
try {
  const page = await browser.newPage();
  await page.setUserAgent(CHROME_UA);
  await page.setViewport({ width: 1525, height: 904, deviceScaleFactor: 1.5 });
  const aurl = OPENAUTH.authorizeBase + "fxc" + Math.random().toString(36).slice(2);
  await page.goto(aurl, { waitUntil: "networkidle2", timeout: 90000 });
  await page.waitForSelector('a[href*="/google/authorize"]', { timeout: 15000 });
  await Promise.all([
    page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: 90000 }).catch(() => {}),
    page.click('a[href*="/google/authorize"]'),
  ]);
  await page.waitForSelector("#identifierId", { timeout: 60000 });
  for (let i = 0; i < 50; i++) {
    if (await page.evaluate(() => !!(window.botguard && window.botguard.a))) break;
    await new Promise((r) => setTimeout(r, 300));
  }
  chromeTok = await page.evaluate(
    async (interp, program, email) => {
      // use page's live botguard if present; re-eval program
      if (!window.botguard?.a) eval(interp);
      const bg = window.botguard;
      const el = document.querySelector("#identifierId");
      if (el) { el.value = email; el.setAttribute("data-initial-value", email); }
      const empty = [() => {}, () => {}, () => {}, () => {}];
      return await new Promise((resolve) => {
        const t = setTimeout(() => resolve(null), 16000);
        let snap = null;
        bg.a(program, (s) => { snap = s; }, true, undefined, () => {}, [[], []], "", false, empty);
        setTimeout(() => {
          if (typeof snap === "function") snap((t2) => { clearTimeout(t); resolve(String(t2)); }, [null, null, null, null]);
          else { clearTimeout(t); resolve(null); }
        }, 5500);
      });
    },
    pack.interpreter,
    pack.program,
    acc.email
  );
} finally {
  await browser.close().catch(() => {});
}

// jsdom shipped (+ optional gstatic)
const results = [];
for (const g of [false, true]) {
  process.env.OPENCODE_MINT_GSTATIC = g ? "1" : "0";
  const mint = await mintBotguardToken({
    ...pack, pageUrl, email: acc.email, html, cookie: jar.header(pageUrl),
  });
  const accept = await mi(jar, mint.token, wiz, pageUrl);
  results.push({
    mode: g ? "gstatic" : "interpreter",
    loadVia: mint.loadVia,
    r52: r52full(mint.token),
    mi: accept,
  });
  if (accept.TL) {
    writeFileSync(S + "/mint-accept.json", JSON.stringify({
      engine: "jsdom", TL: true, uicd: false, via: "same_prog_full_r52:" + (g ? "gstatic" : "interp"),
      r52: r52full(mint.token), ts: Date.now(),
    }, null, 2));
  }
}

const cMi = await mi(jar, chromeTok, wiz, pageUrl);
const out = {
  prefix: pack.program.slice(0, 4),
  chrome: { r52: r52full(chromeTok), mi: cMi },
  jsdom: results,
  sharedMid: results[0]?.r52?.midHex && results[0].r52.midHex === r52full(chromeTok)?.midHex,
};
writeFileSync(S + "/same_prog_full_r52.json", JSON.stringify(out, null, 2));
console.log(JSON.stringify({
  prefix: out.prefix,
  chrome: { mi: cMi, r52: out.chrome.r52 && { prev: out.chrome.r52.prev, next: out.chrome.r52.next, bodyLen: out.chrome.r52.bodyLen, marker: out.chrome.r52.marker, body: out.chrome.r52.body } },
  jsdom: results.map((x) => ({
    mode: x.mode, loadVia: x.loadVia, TL: x.mi?.TL, uicd: x.mi?.uicd,
    r52: x.r52 && { prev: x.r52.prev, next: x.r52.next, bodyLen: x.r52.bodyLen, marker: x.r52.marker, body: x.r52.body },
  })),
  sharedMid: out.sharedMid,
}, null, 2));
process.exit(results.some((r) => r.mi?.TL) ? 0 : 3);
