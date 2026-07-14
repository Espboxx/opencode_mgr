import puppeteer from "puppeteer";
import { CHROME_UA } from "../src/env.js";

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

const results = await page.evaluate(async () => {
  const html = document.documentElement.innerHTML;
  const start = html.indexOf("key: 'ds:4'");
  const chunk = html.slice(start, start + 250000);
  const dataPart = chunk.slice(chunk.indexOf("data:") + 5);
  const data = new Function("return (" + dataPart.slice(0, dataPart.indexOf(", sideChannel")) + ")")();
  const program = data[4][4];
  const bg = window.botguard;

  function mintOnce(delay) {
    return new Promise((resolve) => {
      const t = setTimeout(() => resolve({ delay, err: "timeout" }), 12000);
      let snap = null;
      bg.a(
        program,
        (asyncSnap) => {
          snap = asyncSnap;
        },
        true,
        document.body,
        () => {},
        [[], []]
      );
      setTimeout(() => {
        if (typeof snap !== "function") {
          clearTimeout(t);
          return resolve({ delay, err: "no snap" });
        }
        snap((tok) => {
          clearTimeout(t);
          resolve({
            delay,
            len: String(tok).length,
            bang: String(tok).startsWith("!"),
            head: String(tok).slice(0, 40),
          });
        }, [null, null, null, null]);
      }, delay);
    });
  }

  const r0 = await mintOnce(0);
  for (let i = 0; i < 30; i++) {
    document.body.dispatchEvent(
      new MouseEvent("mousemove", { clientX: i * 10, clientY: i * 5, bubbles: true })
    );
  }
  const r1 = await mintOnce(100);
  const r2 = await mintOnce(2000);
  return { r0, r1, r2 };
});
console.log(JSON.stringify(results, null, 2));
await browser.close();
