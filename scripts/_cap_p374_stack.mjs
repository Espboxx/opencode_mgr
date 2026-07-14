/**
 * Find call stack that produces p37[4] via btoa of 66-byte buffer.
 */
import puppeteer from "puppeteer";
import { writeFileSync } from "node:fs";

const SCRATCH = "C:/Users/93715/AppData/Local/Temp/grok-goal-67a1457cd9bc/implementer";
const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const EMAIL = "vincentsinhadedo@rogurgaonkvs.in";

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
  window.__STACKS = [];

  const ob = btoa.bind(window);
  window.btoa = (x) => {
    const r = ob(x);
    if (r.length === 88 && r.startsWith("B")) {
      const bytes = [];
      for (let i = 0; i < Math.min(x.length, 70); i++) bytes.push(x.charCodeAt(i));
      let stack = "";
      try {
        throw new Error("btoa88");
      } catch (e) {
        stack = e.stack || "";
      }
      window.__STACKS.push({
        r,
        xinLen: x.length,
        bytes,
        hex: bytes.map((b) => b.toString(16).padStart(2, "0")).join(""),
        stack: stack.split("\n").slice(0, 25),
      });
    }
    return r;
  };
});

const client = await page.createCDPSession();
await client.send("Fetch.enable", {
  patterns: [{ urlPattern: "*batchexecute*", requestStage: "Request" }],
});
let miOk = false;
client.on("Fetch.requestPaused", async (ev) => {
  const post = ev.request.postData || "";
  if (post.includes("MI613e")) miOk = true;
  await client.send("Fetch.continueRequest", { requestId: ev.requestId });
});

const authUrl =
  "https://auth.opencode.ai/authorize?client_id=app&redirect_uri=" +
  encodeURIComponent("https://opencode.ai/auth/callback") +
  "&response_type=code&state=t" +
  Math.random().toString(36).slice(2);
await page.goto(authUrl, { waitUntil: "networkidle2", timeout: 60000 });
const gl = await page.waitForSelector('a[href*="/google/authorize"]', { timeout: 8000 });
await Promise.all([
  page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: 60000 }).catch(() => {}),
  gl.click(),
]);
await page.waitForSelector("#identifierId", { visible: true, timeout: 30000 });
await new Promise((r) => setTimeout(r, 1500));
await page.type("#identifierId", EMAIL, { delay: 12 });
await page.keyboard.press("Enter");
await page.waitForSelector('input[type="password"]', { visible: true, timeout: 45000 });
await new Promise((r) => setTimeout(r, 800));

const stacks = await page.evaluate(() => window.__STACKS);
writeFileSync(SCRATCH + "/p374_stacks.json", JSON.stringify({ miOk, stacks }, null, 2));
console.log("miOk", miOk, "stacks", stacks.length);
for (const s of stacks) {
  console.log("--- hex", s.hex.slice(0, 40), "bytes0", s.bytes[0], "len", s.xinLen);
  console.log(s.stack.slice(0, 12).join("\n"));
}
await browser.close();
