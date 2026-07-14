/**
 * Check if BotGuard uses Workers in Chrome; if so, jsdom missing Workers is critical.
 */
import puppeteer from "puppeteer";
import { CHROME_UA, OPENAUTH } from "../src/env.js";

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
  window.__W = { workers: 0, shared: 0, blobs: 0, urls: [] };
  const OW = window.Worker;
  window.Worker = function (...args) {
    window.__W.workers++;
    window.__W.urls.push(String(args[0]).slice(0, 120));
    return new OW(...args);
  };
  window.Worker.prototype = OW.prototype;
  if (window.SharedWorker) {
    const OS = window.SharedWorker;
    window.SharedWorker = function (...args) {
      window.__W.shared++;
      return new OS(...args);
    };
  }
  const OB = window.Blob;
  window.Blob = function (...args) {
    window.__W.blobs++;
    return new OB(...args);
  };
  window.Blob.prototype = OB.prototype;
});

const authUrl = OPENAUTH.authorizeBase + "wk" + Math.random().toString(36).slice(2);
await page.goto(authUrl, { waitUntil: "networkidle2", timeout: 60000 });
const gl = await page.waitForSelector('a[href*="/google/authorize"]', { timeout: 8000 });
await Promise.all([
  page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: 60000 }).catch(() => {}),
  gl.click(),
]);
await page.waitForSelector("#identifierId", { visible: true, timeout: 30000 });
await new Promise((r) => setTimeout(r, 2000));

const before = await page.evaluate(() => window.__W);

// mint
await page.evaluate(async () => {
  const html = document.documentElement.innerHTML;
  const start = html.indexOf("key: 'ds:4'");
  const chunk = html.slice(start, start + 250000);
  const dataPart = chunk.slice(chunk.indexOf("data:") + 5);
  const data = new Function("return (" + dataPart.slice(0, dataPart.indexOf(", sideChannel")) + ")")();
  const program = data[4][4];
  const bg = window.botguard;
  const emptyFns = [() => {}, () => {}, () => {}, () => {}];
  await new Promise((resolve) => {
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
      if (typeof snap === "function") snap(() => resolve(), [null, null, null, null]);
      else resolve();
    }, 2500);
  });
});

const after = await page.evaluate(() => window.__W);
console.log("before", before);
console.log("after mint", after);
await browser.close();
