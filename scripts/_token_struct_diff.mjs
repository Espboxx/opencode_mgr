/**
 * Diff bang-token binary structure: Chrome natural MI token vs jsdom mint.
 */
import puppeteer from "puppeteer";
import { writeFileSync, readFileSync } from "node:fs";
import { CHROME_UA, OPENAUTH } from "../src/env.js";
import { parseAccounts } from "../src/accountParser.js";
import {
  CookieJar,
  resolveProxy,
  installProxy,
  jarFetch,
  absUrl,
} from "../src/httpJar.js";
import {
  extractBotguardPack,
  mintBotguardToken,
  decodeR52,
} from "../src/botguardMint.js";

const EMAIL = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0].email;
installProxy(resolveProxy());
const OUT = "research/zero_probe/token_struct_diff.json";

function decodeAll(tok) {
  if (!tok?.startsWith("!")) return null;
  let b = tok.slice(1).replace(/-/g, "+").replace(/_/g, "/");
  while (b.length % 4) b += "=";
  const buf = Buffer.from(b, "base64");
  const tags = [];
  for (let i = 0; i < buf.length - 5; i++) {
    const t = buf[i];
    if (t !== 0x52 && t !== 0x0a && t !== 0x12 && t !== 0x22 && t !== 0x2a)
      continue;
    const len = buf.readUInt32BE(i + 1);
    if (len <= 0 || len > 4000 || i + 5 + Math.min(len, 64) > buf.length)
      continue;
    tags.push({
      at: i,
      tag: "0x" + t.toString(16),
      len,
      head: buf
        .subarray(i + 5, Math.min(i + 5 + 12, buf.length))
        .toString("hex"),
    });
    if (tags.length > 30) break;
  }
  const hex = buf.toString("hex");
  return {
    len: tok.length,
    bytes: buf.length,
    head16: buf.subarray(0, 16).toString("hex"),
    tail16: buf.subarray(-16).toString("hex"),
    r52: decodeR52(tok),
    markerAt: (() => {
      const m = hex.indexOf("6801077e004b");
      return m >= 0 ? m / 2 : -1;
    })(),
    aaaaAt: tok.indexOf("AAAA"),
    tags,
  };
}

// --- jsdom ---
const jar = new CookieJar();
const auth =
  OPENAUTH.authorizeBase + "ld" + Math.random().toString(36).slice(2);
let r = await jarFetch(jar, auth);
r = await jarFetch(jar, OPENAUTH.googleAuthorize, { referer: auth });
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
const mint = await mintBotguardToken({
  html,
  pageUrl,
  email: EMAIL,
  jar,
  program: pack.program,
  interpreter: pack.interpreter,
});
const jTok = mint.token;
const jDec = decodeAll(jTok);
console.log(
  "jsdom",
  JSON.stringify(
    {
      prog: pack.program?.slice(0, 8),
      len: jDec?.len,
      bytes: jDec?.bytes,
      r52: jDec?.r52,
      tagsN: jDec?.tags?.length,
      tagLens: jDec?.tags?.map((t) => t.tag + ":" + t.len),
    },
    null,
    2
  )
);

// --- chrome natural ---
const browser = await puppeteer.launch({
  headless: "new",
  args: [
    "--disable-blink-features=AutomationControlled",
    "--proxy-server=http://127.0.0.1:7897",
  ],
});
const page = await browser.newPage();
await page.setUserAgent(CHROME_UA);
await page.setViewport({ width: 1529, height: 963, deviceScaleFactor: 1.5 });
await page.evaluateOnNewDocument(() => {
  Object.defineProperty(navigator, "webdriver", { get: () => undefined });
});
const client = await page.createCDPSession();
await client.send("Fetch.enable", {
  patterns: [{ urlPattern: "*batchexecute*", requestStage: "Request" }],
});
let cTok = null;
client.on("Fetch.requestPaused", async (ev) => {
  try {
    const post = ev.request?.postData || "";
    if (post.includes("MI613e") && !cTok) {
      const fr = JSON.parse(new URLSearchParams(post).get("f.req"));
      const inner = JSON.parse(fr[0][0][1]);
      cTok = inner?.[37]?.[2]?.[0]?.[1];
    }
    await client.send("Fetch.continueRequest", { requestId: ev.requestId });
  } catch {
    try {
      await client.send("Fetch.continueRequest", { requestId: ev.requestId });
    } catch {
      /* ignore */
    }
  }
});
try {
  const authUrl =
    OPENAUTH.authorizeBase + "ldc" + Math.random().toString(36).slice(2);
  await page.goto(authUrl, { waitUntil: "networkidle2", timeout: 90000 });
  const gl = await page.waitForSelector('a[href*="/google/authorize"]', {
    timeout: 15000,
  });
  await Promise.all([
    page
      .waitForNavigation({ waitUntil: "domcontentloaded", timeout: 90000 })
      .catch(() => {}),
    gl.click(),
  ]);
  await page.waitForSelector("#identifierId", {
    visible: true,
    timeout: 60000,
  });
  for (let i = 0; i < 40; i++) {
    if (
      await page.evaluate(
        () => !!(window.botguard && typeof window.botguard.a === "function")
      )
    )
      break;
    await new Promise((x) => setTimeout(x, 250));
  }
  await page.type("#identifierId", EMAIL, { delay: 18 });
  await new Promise((x) => setTimeout(x, 1200));
  const next =
    (await page.$("#identifierNext button")) ||
    (await page.$("#identifierNext"));
  if (next) {
    await Promise.all([
      page
        .waitForNavigation({ waitUntil: "networkidle2", timeout: 45000 })
        .catch(() => {}),
      next.click(),
    ]);
  } else {
    await page.keyboard.press("Enter");
    await page
      .waitForNavigation({ waitUntil: "networkidle2", timeout: 45000 })
      .catch(() => {});
  }
  await new Promise((x) => setTimeout(x, 2000));
} finally {
  await browser.close().catch(() => {});
}

const cDec = decodeAll(cTok);
console.log(
  "chrome",
  JSON.stringify(
    {
      len: cDec?.len,
      bytes: cDec?.bytes,
      r52: cDec?.r52,
      tagsN: cDec?.tags?.length,
      tagLens: cDec?.tags?.map((t) => t.tag + ":" + t.len),
    },
    null,
    2
  )
);

const out = {
  email: EMAIL,
  prog: pack.program?.slice(0, 8),
  jsdom: jDec,
  chrome: cDec,
  jHead: jTok?.slice(0, 80),
  cHead: cTok?.slice(0, 80),
  deltaBytes: (cDec?.bytes || 0) - (jDec?.bytes || 0),
};
writeFileSync(OUT, JSON.stringify(out, null, 2));
console.log("deltaBytes", out.deltaBytes, "wrote", OUT);
