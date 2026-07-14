import puppeteer from "puppeteer";
import { writeFileSync, mkdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const FIX = join(dirname(fileURLToPath(import.meta.url)), "..", "src", "fixtures");
mkdirSync(FIX, { recursive: true });
const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const EMAIL = "vincentsinhadedo@rogurgaonkvs.in";
const PASS = "mail4mmo@";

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
const client = await page.createCDPSession();
await client.send("Fetch.enable", {
  patterns: [{ urlPattern: "*batchexecute*", requestStage: "Request" }],
});
const cap = {};
client.on("Fetch.requestPaused", async (ev) => {
  const { requestId, request } = ev;
  const post = request.postData || "";
  if (post.includes("MI613e") && !cap.mi) {
    cap.mi = post;
    writeFileSync(join(FIX, "mi613e_template.post.txt"), post);
    console.log("MI", post.length);
  }
  if (post.includes("B4hajb") && !cap.b4) {
    cap.b4 = post;
    writeFileSync(join(FIX, "b4hajb_template.post.txt"), post);
    console.log("B4", post.length);
  }
  await client.send("Fetch.continueRequest", { requestId });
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
await page.type("#identifierId", EMAIL, { delay: 8 });
await page.keyboard.press("Enter");
await page.waitForSelector('input[type="password"]', { visible: true, timeout: 45000 });
await new Promise((r) => setTimeout(r, 500));
await page.type('input[type="password"]', PASS, { delay: 8 });
await page.keyboard.press("Enter");
await new Promise((r) => setTimeout(r, 10000));
console.log("done", !!cap.mi, !!cap.b4);
await browser.close();
