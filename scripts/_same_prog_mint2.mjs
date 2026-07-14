import { readFileSync, writeFileSync } from "node:fs";
import puppeteer from "puppeteer";
import {
  CookieJar, resolveProxy, installProxy, jarFetch, absUrl, batchUrl, batchBody, googleBatch,
} from "../src/httpJar.js";
import { extractBotguardPack, extractWizContext, mintBotguardToken } from "../src/botguardMint.js";
import { assertMiAcceptsToken, buildMi613eParams } from "../src/protocolLoginZero.js";
import { OPENAUTH, RPC, CHROME_UA } from "../src/env.js";
import { parseAccounts } from "../src/accountParser.js";

const SCRATCH = "C:/Users/93715/AppData/Local/Temp/grok-goal-67a1457cd9bc/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
installProxy(resolveProxy());

const browser = await puppeteer.launch({
  headless: "new",
  args: ["--disable-blink-features=AutomationControlled", "--proxy-server=http://127.0.0.1:7897"],
});
let chromeProg = null;
let chromeTok = null;
try {
  const page = await browser.newPage();
  await page.setUserAgent(CHROME_UA);
  const authUrl = OPENAUTH.authorizeBase + "x" + Math.random().toString(36).slice(2);
  await page.goto(authUrl, { waitUntil: "networkidle2", timeout: 60000 });
  const gl = await page.waitForSelector('a[href*="/google/authorize"]', { timeout: 15000 });
  await Promise.all([
    page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: 60000 }).catch(() => {}),
    gl.click(),
  ]);
  await page.waitForSelector("#identifierId", { visible: true, timeout: 30000 });
  await page.waitForFunction(() => window.botguard?.a, { timeout: 30000 });
  await page.type("#identifierId", acc.email, { delay: 10 });
  await new Promise((r) => setTimeout(r, 1000));
  const r = await page.evaluate(async () => {
    const html = document.documentElement.innerHTML;
    const start = html.indexOf("key: 'ds:4'");
    const chunk = html.slice(start, start + 250000);
    const dataPart = chunk.slice(chunk.indexOf("data:") + 5);
    const data = new Function("return (" + dataPart.slice(0, dataPart.indexOf(", sideChannel")) + ")")();
    const program = data[4][4];
    const interpreter = data[4][1][5];
    const bg = window.botguard;
    const token = await new Promise((resolve) => {
      const t = setTimeout(() => resolve(null), 14000);
      let snap = null;
      bg.a(program, (s) => { snap = s; }, true, undefined, () => {}, [[], []], "", false, [()=>{},()=>{},()=>{},()=>{}]);
      setTimeout(() => {
        if (typeof snap === "function") snap((tok) => { clearTimeout(t); resolve(String(tok)); }, [null,null,null,null]);
        else { clearTimeout(t); resolve(null); }
      }, 3500);
    });
    return { program, interpreter, token, progLen: program.length, interpLen: interpreter.length };
  });
  chromeProg = r.program;
  chromeTok = r.token;
  writeFileSync(SCRATCH + "/chrome_prog_live.txt", r.program);
  writeFileSync(SCRATCH + "/chrome_interp_len.txt", String(r.interpLen));
  console.log("chrome mint", r.token?.length, r.progLen, r.interpLen, r.token?.slice(0, 40));
} finally {
  await browser.close().catch(() => {});
}

// undici session
const jar = new CookieJar();
const authUrl = OPENAUTH.authorizeBase + "y" + Math.random().toString(36).slice(2);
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
const wiz = extractWizContext(html, pageUrl);
const pack = extractBotguardPack(html);

// mint with chrome program + local interpreter
const m1 = await mintBotguardToken({
  interpreter: pack.interpreter,
  program: chromeProg,
  email: acc.email,
  html,
  pageUrl,
  cookie: jar.header(pageUrl),
});
console.log("jsdom+chromeProg", {
  bang: m1.bang,
  len: m1.token?.length,
  attempts: m1.attempts?.slice?.(0, 5) || m1.diagnostic || m1.attempts,
  loadVia: m1.loadVia,
});

// mint baseline
const m2 = await mintBotguardToken({
  ...pack,
  email: acc.email,
  html,
  pageUrl,
  cookie: jar.header(pageUrl),
});
console.log("jsdom+ownProg", { bang: m2.bang, len: m2.token?.length });

async function mi(token, label) {
  if (!token?.startsWith("!")) return { label, skip: true };
  const miParams = buildMi613eParams({ email: acc.email, bgToken: token, wiz });
  const miUrl = batchUrl({ rpcids: RPC.email, sourcePath: RPC.sourceIdentifier, fSid: wiz.fSid, bl: wiz.bl, dsh: wiz.dsh, hl: "zh-CN" });
  const miBody = batchBody(RPC.email, miParams, wiz.at);
  const miRes = await googleBatch(jar, { url: miUrl, dsh: wiz.dsh, body: miBody, referer: pageUrl });
  const text = await miRes.text();
  const a = assertMiAcceptsToken(text);
  console.log(label, a);
  return { label, ...a };
}

const miC = await mi(chromeTok, "chromeTok");
const mi1 = await mi(m1.token, "jsdomChromeProg");
const mi2 = await mi(m2.token, "jsdomOwn");

const out = { miC, mi1, mi2, m1bang: m1.bang, m2bang: m2.bang, chromeLen: chromeTok?.length };
writeFileSync(SCRATCH + "/same_prog_mint2.json", JSON.stringify(out, null, 2));
writeFileSync(SCRATCH + "/mint-accept.json", JSON.stringify({
  engine: "jsdom",
  bang: m2.bang,
  tokenLen: m2.token?.length,
  tokenHead: m2.token?.slice(0, 48),
  TL: !!mi2.TL,
  uicd: !!mi2.uicd,
  chromeTL: !!miC.TL,
  jsdomChromeProgTL: !!mi1.TL,
  ts: Date.now(),
}, null, 2));
process.exit(mi2.TL || mi1.TL ? 0 : 1);
