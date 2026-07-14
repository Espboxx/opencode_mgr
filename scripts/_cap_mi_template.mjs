/**
 * Capture a real successful MI613e post body as template for zero-browser patching.
 * Uses Chromium only for capture (not the shipped zero path).
 */
import puppeteer from "puppeteer";
import { writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const SCRATCH = "C:/Users/93715/AppData/Local/Temp/grok-goal-67a1457cd9bc/implementer";
mkdirSync(SCRATCH, { recursive: true });
const FIXTURES = join(dirname(fileURLToPath(import.meta.url)), "..", "src", "fixtures");
mkdirSync(FIXTURES, { recursive: true });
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
});

const client = await page.createCDPSession();
await client.send("Fetch.enable", {
  patterns: [{ urlPattern: "*batchexecute*", requestStage: "Request" }],
});

let captured = null;
client.on("Fetch.requestPaused", async (ev) => {
  const { requestId, request } = ev;
  const post = request.postData || "";
  if (post.includes("MI613e") && !captured) {
    captured = {
      url: request.url,
      post,
      headers: request.headers,
    };
    writeFileSync(SCRATCH + "/mi_template_post.txt", post);
    writeFileSync(SCRATCH + "/mi_template_url.txt", request.url);
    writeFileSync(SCRATCH + "/mi_template_headers.json", JSON.stringify(request.headers, null, 2));
    // also save to src fixtures
    writeFileSync(join(FIXTURES, "mi613e_template.post.txt"), post);
    console.log("CAPTURED MI post", post.length, "url", request.url.slice(0, 100));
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
await new Promise((r) => setTimeout(r, 2000));
await page.type("#identifierId", EMAIL, { delay: 10 });
await page.keyboard.press("Enter");
await page.waitForSelector('input[type="password"]', { visible: true, timeout: 45000 });
await new Promise((r) => setTimeout(r, 1000));
console.log("captured?", !!captured, captured?.post?.length);
await browser.close();
