/**
 * Chrome mint with WebGL unmasked poisoned to null → MI.
 * Tests whether GPU unmasked string is required for TL.
 */
import puppeteer from "puppeteer";
import { readFileSync, writeFileSync } from "node:fs";
import {
  CookieJar,
  resolveProxy,
  installProxy,
  batchUrl,
  batchBody,
  googleBatch,
} from "../src/httpJar.js";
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

const browser = await puppeteer.launch({
  headless: "new",
  args: [
    "--disable-blink-features=AutomationControlled",
    "--proxy-server=http://127.0.0.1:7897",
  ],
});
const page = await browser.newPage();
await page.setUserAgent(CHROME_UA);
const authUrl = OPENAUTH.authorizeBase + "sp" + Math.random().toString(36).slice(2);
await page.goto(authUrl, { waitUntil: "networkidle2", timeout: 60000 });
const glSel = await page.waitForSelector('a[href*="/google/authorize"]', {
  timeout: 8000,
});
await Promise.all([
  page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: 60000 }).catch(() => {}),
  glSel.click(),
]);
await page.waitForSelector("#identifierId", { visible: true, timeout: 30000 });
await page.type("#identifierId", acc.email, { delay: 12 });
await new Promise((r) => setTimeout(r, 800));

const token = await page.evaluate(async () => {
  const HTMLCanvas = HTMLCanvasElement.prototype;
  const og = HTMLCanvas.getContext;
  HTMLCanvas.getContext = function (type, ...a) {
    const ctx = og.call(this, type, ...a);
    if (ctx && /webgl/i.test(String(type))) {
      const op = ctx.getParameter.bind(ctx);
      ctx.getParameter = (p) => {
        if (p === 0x9245 || p === 0x9246) return null;
        return op(p);
      };
    }
    return ctx;
  };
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
  return await new Promise((resolve) => {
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
});
console.log("token", token?.slice(0, 40), token?.length);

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
    pageUrl: location.href,
  };
});
const jar = new CookieJar();
for (const c of await page.cookies("https://accounts.google.com")) {
  jar.setRaw(
    c.name + "=" + c.value + "; Domain=" + c.domain + "; Path=" + (c.path || "/"),
    c.domain.replace(/^\./, "")
  );
}
await browser.close();

if (!token?.startsWith("!")) {
  console.log("no token");
  process.exit(2);
}
const miParams = buildMi613eParams({ email: acc.email, bgToken: token, wiz });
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
  referer: wiz.pageUrl,
});
const miText = await miRes.text();
const TL = extractTL(parseWrbFr(miText, RPC.email)?.data) || extractTLFromText(miText);
const out = {
  label: "chrome-null-unmasked",
  TL: !!TL,
  uicd: miText.includes("gf.uicd"),
  firstAuth: miText.includes("firstAuth"),
  len: token.length,
};
console.log(JSON.stringify(out));
writeFileSync(SCRATCH + "/chrome_webgl_poison_mi.json", JSON.stringify(out, null, 2));
process.exit(TL ? 0 : 1);
