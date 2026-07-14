/**
 * Capture natural Chrome MI body, then:
 * A) undici exact replay (known works for TL)
 * B) undici with only token replaced by delayed jsdom mint from same HTML
 * C) undici with only p37[4] randomized
 * D) undici with only state UUID wrong
 */
import puppeteer from "puppeteer";
import { writeFileSync, readFileSync } from "node:fs";
import { fetch as ufetch, ProxyAgent, setGlobalDispatcher } from "undici";
import { buildGoogleXhrHeaders, CHROME_UA } from "../src/env.js";
import { mintBotguardToken, extractBotguardPack } from "../src/botguardMint.js";
import { parseWrbFr, extractTL } from "../src/protocolLoginZero.js";

setGlobalDispatcher(new ProxyAgent("http://127.0.0.1:7897"));
const SCRATCH = "C:/Users/93715/AppData/Local/Temp/grok-goal-67a1457cd9bc/implementer";
const EMAIL = "vincentsinhadedo@rogurgaonkvs.in";
process.env.BOTGUARD_COLLECT_MS = "5000";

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

let captured = null;
client.on("Fetch.requestPaused", async (ev) => {
  const post = ev.request.postData || "";
  if (post.includes("MI613e") && !captured) {
    captured = {
      url: ev.request.url,
      post,
      headers: ev.request.headers,
    };
  }
  await client.send("Fetch.continueRequest", { requestId: ev.requestId });
});

const authUrl =
  "https://auth.opencode.ai/authorize?client_id=app&redirect_uri=" +
  encodeURIComponent("https://opencode.ai/auth/callback") +
  "&response_type=code&state=n" +
  Math.random().toString(36).slice(2);
await page.goto(authUrl, { waitUntil: "networkidle2", timeout: 60000 });
const gl = await page.waitForSelector('a[href*="/google/authorize"]', { timeout: 8000 });
await Promise.all([
  page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: 60000 }).catch(() => {}),
  gl.click(),
]);
await page.waitForSelector("#identifierId", { visible: true, timeout: 30000 });
await new Promise((r) => setTimeout(r, 3000));

// grab HTML for node mint before submit
const html = await page.content();
const pageUrl = page.url();
const pack = extractBotguardPack(html);
pack.pageUrl = pageUrl;

await page.type("#identifierId", EMAIL, { delay: 20 });
await page.keyboard.press("Enter");
await page.waitForSelector('input[type="password"]', { visible: true, timeout: 45000 });
await new Promise((r) => setTimeout(r, 800));

if (!captured) {
  console.log("no capture");
  await browser.close();
  process.exit(2);
}

const liveInner = JSON.parse(JSON.parse(new URLSearchParams(captured.post).get("f.req"))[0][0][1]);
const liveTok = liveInner[37][2][0][1];
console.log("live token len", liveTok.length, "p374", liveInner[37][4]?.slice(0, 20));

const cookies = await page.cookies();
const cookieStr = cookies.map((c) => c.name + "=" + c.value).join("; ");
const dsh = liveInner[37][0];

async function send(label, post) {
  const hdr = buildGoogleXhrHeaders({ dsh, cookie: cookieStr });
  hdr["Accept-Language"] = "zh-CN,zh;q=0.9";
  const res = await ufetch(captured.url, { method: "POST", headers: hdr, body: post });
  const text = await res.text();
  const TL = extractTL(parseWrbFr(text, "MI613e")?.data);
  const out = {
    label,
    TL: !!TL,
    uicd: text.includes("gf.uicd"),
    pwd: text.includes("challenge/pwd") || text.includes("challenge\\/pwd"),
    head: text.replace(/\n/g, "|").slice(0, 180),
  };
  console.log(JSON.stringify(out));
  return out;
}

function rebuildPost(inner) {
  const freq = JSON.stringify([[["MI613e", JSON.stringify(inner), null, "generic"]]]);
  // keep same `at` from original post
  const at = new URLSearchParams(captured.post).get("at");
  return new URLSearchParams({ "f.req": freq, at }).toString();
}

// A exact
await send("A-exact", captured.post);

// B replace token with node mint
const nodeMint = await mintBotguardToken(pack);
console.log("node mint", nodeMint.bang, nodeMint.token?.length);
const innerB = JSON.parse(JSON.stringify(liveInner));
innerB[37][2][0][1] = nodeMint.token;
await send("B-node-token", rebuildPost(innerB));

// C random p374 keep live token
const innerC = JSON.parse(JSON.stringify(liveInner));
const buf = Buffer.alloc(65);
buf[0] = 4;
for (let i = 1; i < 65; i++) buf[i] = (Math.random() * 256) | 0;
innerC[37][4] = buf.toString("base64");
await send("C-rand-p374", rebuildPost(innerC));

// D wrong state keep live token
const innerD = JSON.parse(JSON.stringify(liveInner));
innerD[37][3][5][14] = "00000000-0000-0000-0000-000000000000";
await send("D-wrong-state", rebuildPost(innerD));

// E short chrome-like token: truncate? no — use first 1600 of live? invalid
// E2: null token
const innerE = JSON.parse(JSON.stringify(liveInner));
innerE[37][2][0][1] = "!SHORT";
await send("E-short-fake", rebuildPost(innerE));

// F: live token but empty cookies (only OTZ)
const hdrF = buildGoogleXhrHeaders({ dsh, cookie: "OTZ=8693500_24_24__24_" });
const resF = await ufetch(captured.url, { method: "POST", headers: hdrF, body: captured.post });
const textF = await resF.text();
console.log(
  JSON.stringify({
    label: "F-no-GAPS",
    TL: !!extractTL(parseWrbFr(textF, "MI613e")?.data),
    uicd: textF.includes("gf.uicd"),
    head: textF.replace(/\n/g, "|").slice(0, 180),
  })
);

writeFileSync(SCRATCH + "/natural_vs_manual.json", JSON.stringify({ liveTokLen: liveTok.length, nodeLen: nodeMint.token?.length }, null, 2));
await browser.close();
