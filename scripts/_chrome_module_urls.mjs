/**
 * Capture real Chrome gstatic module script URLs during identifier load.
 */
import { writeFileSync } from "node:fs";
import puppeteer from "puppeteer";
import { CHROME_UA, OPENAUTH } from "../src/env.js";

const SCRATCH =
  "C:/Users/93715/AppData/Local/Temp/grok-goal-67a1457cd9bc/implementer";

const browser = await puppeteer.launch({
  headless: "new",
  args: [
    "--disable-blink-features=AutomationControlled",
    "--proxy-server=http://127.0.0.1:7897",
  ],
});
const page = await browser.newPage();
await page.setUserAgent(CHROME_UA);
const urls = [];
page.on("request", (req) => {
  const u = req.url();
  if (u.includes("gstatic.com") && (u.includes("/js/") || u.includes("boq-identity"))) {
    urls.push({ u: u.slice(0, 300), type: req.resourceType() });
  }
});
const authUrl = OPENAUTH.authorizeBase + "mu" + Math.random().toString(36).slice(2);
await page.goto(authUrl, { waitUntil: "networkidle2", timeout: 60000 });
const gl = await page.waitForSelector('a[href*="/google/authorize"]', { timeout: 10000 });
await Promise.all([
  page.waitForNavigation({ waitUntil: "networkidle2", timeout: 60000 }).catch(() => {}),
  gl.click(),
]);
await page.waitForSelector("#identifierId", { visible: true, timeout: 30000 });
await new Promise((r) => setTimeout(r, 3000));
const bg = await page.evaluate(() => ({
  hasBg: typeof window.botguard,
  hasA: typeof window.botguard?.a,
  keys: window.botguard ? Object.keys(window.botguard) : [],
  fJs: window._?.ia?._F_jsUrl || window._F_jsUrl || null,
  baseEl: document.getElementById("base-js")?.src || null,
}));
await browser.close();
const out = { bg, urls: urls.slice(0, 40), n: urls.length };
writeFileSync(SCRATCH + "/chrome_module_urls.json", JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
