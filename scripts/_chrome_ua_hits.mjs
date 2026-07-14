/**
 * Chrome: after botguard.a, does it read userAgent via Navigator.prototype getter?
 * Also check if Date.now is called.
 */
import { writeFileSync, readFileSync } from "node:fs";
import puppeteer from "puppeteer";
import { CHROME_UA, OPENAUTH } from "../src/env.js";
import { parseAccounts } from "../src/accountParser.js";

const SCRATCH =
  "C:/Users/93715/AppData/Local/Temp/grok-goal-67a1457cd9bc/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];

const browser = await puppeteer.launch({
  headless: "new",
  args: ["--disable-blink-features=AutomationControlled", "--proxy-server=http://127.0.0.1:7897"],
});
const page = await browser.newPage();
await page.setUserAgent(CHROME_UA);
const authUrl = OPENAUTH.authorizeBase + "u4" + Math.random().toString(36).slice(2);
await page.goto(authUrl, { waitUntil: "networkidle2", timeout: 60000 });
const gl = await page.waitForSelector('a[href*="/google/authorize"]', { timeout: 10000 });
await Promise.all([
  page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: 60000 }).catch(() => {}),
  gl.click(),
]);
await page.waitForSelector("#identifierId", { timeout: 30000 });
await page.waitForFunction(() => window.botguard?.a, { timeout: 30000 });
await page.click("#identifierId", { clickCount: 3 });
await page.keyboard.press("Backspace");
await page.type("#identifierId", acc.email, { delay: 12 });
await new Promise((r) => setTimeout(r, 800));

const result = await page.evaluate(async () => {
  let uaHits = 0;
  let dateHits = 0;
  let perfHits = 0;
  const d = Object.getOwnPropertyDescriptor(Navigator.prototype, "userAgent");
  Object.defineProperty(Navigator.prototype, "userAgent", {
    configurable: true,
    enumerable: true,
    get() {
      uaHits++;
      return d.get.call(this);
    },
  });
  const OD = Date.now;
  Date.now = function () {
    dateHits++;
    return OD();
  };
  const pn = performance.now.bind(performance);
  performance.now = function () {
    perfHits++;
    return pn();
  };

  const html = document.documentElement.innerHTML;
  const start = html.indexOf("key: 'ds:4'");
  const chunk = html.slice(start, start + 250000);
  const dataPart = chunk.slice(chunk.indexOf("data:") + 5);
  const data = new Function(
    "return (" + dataPart.slice(0, dataPart.indexOf(", sideChannel")) + ")"
  )();
  const program = data[4][4];
  // reset counters after setup
  uaHits = 0;
  dateHits = 0;
  perfHits = 0;
  const emptyFns = [() => {}, () => {}, () => {}, () => {}];
  const token = await new Promise((resolve) => {
    const t = setTimeout(() => resolve(null), 16000);
    let snap = null;
    window.botguard.a(
      program,
      (s) => { snap = s; },
      true,
      undefined,
      () => {},
      [[], []],
      "",
      false,
      emptyFns
    );
    setTimeout(() => {
      if (typeof snap === "function") {
        snap((tok) => { clearTimeout(t); resolve(tok); }, [null, null, null, null]);
      } else {
        clearTimeout(t);
        resolve(null);
      }
    }, 3000);
  });
  return {
    uaHits,
    dateHits,
    perfHits,
    tokenLen: token?.length,
    bang: !!(token && token.startsWith("!")),
  };
});
await browser.close();
writeFileSync(SCRATCH + "/chrome_ua_hits.json", JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));
