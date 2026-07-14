/**
 * Capture the pre-MI batchexecute that returns the live BotGuard program (uOa...).
 */
import puppeteer from "puppeteer";
import { writeFileSync } from "node:fs";
import { CHROME_UA, OPENAUTH } from "../src/env.js";

const SCRATCH = "C:/Users/93715/AppData/Local/Temp/grok-goal-67a1457cd9bc/implementer";
const EMAIL = "vincentsinhadedo@rogurgaonkvs.in";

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
  patterns: [
    { urlPattern: "*batchexecute*", requestStage: "Request" },
    { urlPattern: "*batchexecute*", requestStage: "Response" },
  ],
});

const events = [];
client.on("Fetch.requestPaused", async (ev) => {
  const { requestId, request, responseStatusCode } = ev;
  const url = request.url || "";
  const post = request.postData || "";
  if (responseStatusCode == null) {
    // request
    const entry = {
      stage: "req",
      url,
      postLen: post.length,
      postHead: post.slice(0, 300),
      rpcids: new URL(url).searchParams.get("rpcids"),
      hasUoa: post.includes("uOa"),
      headers: request.headers,
    };
    // parse f.req for rpc names
    try {
      const freq = new URLSearchParams(post).get("f.req");
      if (freq) {
        const arr = JSON.parse(freq);
        entry.rpcs = arr[0]?.map?.((x) => x[0]) || arr.map?.((x) => x?.[0]);
        entry.innerHeads = arr[0]?.map?.((x) => String(x[1] || "").slice(0, 80));
      }
    } catch {}
    events.push(entry);
    writeFileSync(
      SCRATCH + `/bg_rpc_req_${events.length}.txt`,
      JSON.stringify({ url, post, headers: request.headers }, null, 2)
    );
    await client.send("Fetch.continueRequest", { requestId });
  } else {
    try {
      const body = await client.send("Fetch.getResponseBody", { requestId });
      const text = body.base64Encoded
        ? Buffer.from(body.body, "base64").toString("utf8")
        : body.body;
      const uOa = text.match(/uOa[A-Za-z0-9+/_-]{100,}/);
      const entry = {
        stage: "res",
        status: responseStatusCode,
        len: text.length,
        hasUoa: !!uOa,
        uoaLen: uOa ? uOa[0].length : 0,
        uoaHead: uOa ? uOa[0].slice(0, 40) : null,
        head: text.slice(0, 400).replace(/\n/g, "|"),
      };
      events.push(entry);
      writeFileSync(SCRATCH + `/bg_rpc_res_${events.filter((e) => e.stage === "res").length}.txt`, text);
      if (uOa) {
        writeFileSync(SCRATCH + "/bg_rpc_program.txt", uOa[0]);
        console.log("PROGRAM from RPC", uOa[0].length, uOa[0].slice(0, 40));
      }
    } catch (e) {
      events.push({ stage: "res-err", err: e.message });
    }
    await client.send("Fetch.continueRequest", { requestId });
  }
});

const authUrl = OPENAUTH.authorizeBase + "rpc" + Math.random().toString(36).slice(2);
await page.goto(authUrl, { waitUntil: "networkidle2", timeout: 60000 });
const gl = await page.waitForSelector('a[href*="/google/authorize"]', { timeout: 8000 });
await Promise.all([
  page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: 60000 }).catch(() => {}),
  gl.click(),
]);
await page.waitForSelector("#identifierId", { visible: true, timeout: 30000 });
await new Promise((r) => setTimeout(r, 2000));
await page.type("#identifierId", EMAIL, { delay: 12 });
await page.keyboard.press("Enter");
await page.waitForSelector('input[type="password"]', { visible: true, timeout: 45000 });
await new Promise((r) => setTimeout(r, 1000));

writeFileSync(SCRATCH + "/bg_rpc_events.json", JSON.stringify(events, null, 2));
console.log(
  "events",
  events.map((e) =>
    e.stage === "req"
      ? { stage: e.stage, rpcids: e.rpcids, rpcs: e.rpcs, postLen: e.postLen }
      : { stage: e.stage, status: e.status, hasUoa: e.hasUoa, uoaLen: e.uoaLen }
  )
);
await browser.close();
