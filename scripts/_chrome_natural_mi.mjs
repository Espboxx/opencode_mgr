import puppeteer from "puppeteer-core";
import { writeFileSync, readFileSync } from "node:fs";
import { decodeBangToken } from "../src/bgTokenCodec.js";
import { OPENAUTH, CHROME_UA } from "../src/env.js";
import { parseAccounts } from "../src/accountParser.js";
import { assertMiAcceptsToken } from "../src/protocolLoginZero.js";

const S = process.env.OPENCODE_SCRATCH ||
  "C:/Users/93715/AppData/Local/Temp/grok-goal-ffe91a76823c/implementer";
const CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: "new",
  args: [
    "--disable-blink-features=AutomationControlled",
    "--proxy-server=http://127.0.0.1:7897",
    "--no-sandbox",
    "--window-size=1529,963",
  ],
});
const page = await browser.newPage();
await page.setUserAgent(CHROME_UA);
await page.setViewport({ width: 1529, height: 963, deviceScaleFactor: 1.5 });
await page.evaluateOnNewDocument(() => {
  Object.defineProperty(navigator, "webdriver", { get: () => undefined });
});

const mis = [];
const client = await page.createCDPSession();
await client.send("Network.enable");
await client.send("Fetch.enable", {
  patterns: [
    { urlPattern: "*batchexecute*", requestStage: "Request" },
    { urlPattern: "*batchexecute*", requestStage: "Response" },
  ],
});
const pending = new Map();

function extractTok(post) {
  if (!post) return null;
  // urlencoded f.req may contain bang token
  let s = post;
  try {
    s = decodeURIComponent(post);
  } catch {}
  const m = s.match(/(![A-Za-z0-9_-]{400,})/);
  return m ? m[1] : null;
}

client.on("Fetch.requestPaused", async (ev) => {
  const url = ev.request?.url || "";
  const post = ev.request?.postData || "";
  try {
    if (ev.responseStatusCode != null) {
      const meta = pending.get(ev.requestId) || {};
      try {
        const body = await client.send("Fetch.getResponseBody", {
          requestId: ev.requestId,
        });
        const text = body.base64Encoded
          ? Buffer.from(body.body, "base64").toString("utf8")
          : body.body;
        if (meta.isMi || /MI613e/.test(text) || /FIRST_AUTH|TL|uicd|gf\.uicd/.test(text)) {
          const accept = assertMiAcceptsToken(text);
          const tok = meta.token;
          const d = tok ? decodeBangToken(tok) : null;
          const row = {
            TL: !!accept.TL,
            uicd: !!accept.uicd,
            tlValue: accept.tlValue || null,
            mid8: d?.mid5_48?.slice(0, 16),
            midFull: d?.mid5_48,
            fs: d?.fieldStart,
            prev: d?.r52?.prev,
            body: d?.r52?.bodyLen,
            next: d?.r52?.next,
            layout: !!d?.chromeFieldLayout,
            midEq: !!d?.midEqChromePrefix,
            overshoot: d?.overshoot,
            bodyHead: d?.r52?.bodyHead,
            marker: d?.r52?.marker,
            afterR52: d?.afterR52Bytes,
            r52at: d?.r52?.at,
            tokLen: tok?.length,
            token: tok,
            head: text.slice(0, 200).replace(/\s+/g, " "),
          };
          mis.push(row);
          console.log(JSON.stringify({
            stage: "resp", TL: row.TL, uicd: row.uicd, mid8: row.mid8,
            fs: row.fs, prev: row.prev, body: row.body, layout: row.layout,
          }));
          if (row.TL && tok) {
            writeFileSync(S + "/chrome_natural_tl.json", JSON.stringify(row, null, 2));
          }
        }
      } catch {}
      await client.send("Fetch.continueRequest", { requestId: ev.requestId });
      return;
    }
    const isMi = /rpcids=MI613e|MI613e/.test(url + post) || post.includes("MI613e");
    const token = extractTok(post);
    pending.set(ev.requestId, { isMi, token });
    if (token) {
      const d = decodeBangToken(token);
      console.log(JSON.stringify({
        stage: "req", isMi, mid8: d?.mid5_48?.slice(0, 16),
        fs: d?.fieldStart, prev: d?.r52?.prev, body: d?.r52?.bodyLen,
        layout: d?.chromeFieldLayout, midEq: d?.midEqChromePrefix, tokLen: token.length,
      }));
    }
    await client.send("Fetch.continueRequest", { requestId: ev.requestId });
  } catch {
    try { await client.send("Fetch.continueRequest", { requestId: ev.requestId }); } catch {}
  }
});

const authUrl = OPENAUTH.authorizeBase + "n2" + Math.random().toString(36).slice(2);
await page.goto(authUrl, { waitUntil: "networkidle2", timeout: 90000 });
const gl = await page.waitForSelector('a[href*="/google/authorize"]', { timeout: 15000 });
await Promise.all([
  page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: 90000 }).catch(() => {}),
  gl.click(),
]);
await page.waitForSelector("#identifierId", { visible: true, timeout: 45000 });
await new Promise((r) => setTimeout(r, 1500));
await page.click("#identifierId");
await page.keyboard.type(acc.email, { delay: 15 });
await new Promise((r) => setTimeout(r, 400));
const next = await page.$("#identifierNext");
if (next) await next.click();
else await page.keyboard.press("Enter");
await new Promise((r) => setTimeout(r, 15000));
await browser.close();

writeFileSync(S + "/chrome_natural_mi.json", JSON.stringify({
  anyTL: mis.some((m) => m.TL),
  mis: mis.map(({ token, ...r }) => r),
}, null, 2));
console.log("DONE", JSON.stringify({
  n: mis.length,
  anyTL: mis.some((m) => m.TL),
  best: mis.find((m) => m.TL) || mis[0] || null,
}));
