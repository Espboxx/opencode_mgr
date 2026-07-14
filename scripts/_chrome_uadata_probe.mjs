import puppeteer from "puppeteer";
import { writeFileSync } from "node:fs";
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
const authUrl = OPENAUTH.authorizeBase + "ua" + Math.random().toString(36).slice(2);
await page.goto(authUrl, { waitUntil: "networkidle2", timeout: 60000 });
const gl = await page.waitForSelector('a[href*="/google/authorize"]', { timeout: 8000 });
await Promise.all([
  page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: 60000 }).catch(() => {}),
  gl.click(),
]);
await page.waitForSelector("#identifierId", { visible: true, timeout: 30000 });
const d = await page.evaluate(async () => {
  let high = null;
  try {
    high = await navigator.userAgentData?.getHighEntropyValues?.([
      "architecture",
      "bitness",
      "model",
      "platformVersion",
      "uaFullVersion",
      "fullVersionList",
      "wow64",
    ]);
  } catch (e) {
    high = { err: e.message };
  }
  return {
    uaDataNull: navigator.userAgentData == null,
    brands: navigator.userAgentData?.brands,
    mobile: navigator.userAgentData?.mobile,
    platform: navigator.userAgentData?.platform,
    high,
    secure: window.isSecureContext,
    crossOrigin: window.crossOriginIsolated,
    sab: typeof SharedArrayBuffer,
    chrome: Object.keys(window.chrome || {}),
    webdriver: navigator.webdriver,
    plugins: navigator.plugins?.constructor?.name,
    deviceMemory: navigator.deviceMemory,
    connection: navigator.connection && {
      rtt: navigator.connection.rtt,
      et: navigator.connection.effectiveType,
      down: navigator.connection.downlink,
    },
    keyboard: !!navigator.keyboard,
    mediaDevices: !!navigator.mediaDevices,
    permissions: await navigator.permissions
      ?.query({ name: "notifications" })
      .then((p) => p.state)
      .catch((e) => e.message),
  };
});
console.log(JSON.stringify(d, null, 2));
writeFileSync(SCRATCH + "/chrome_uadata_live.json", JSON.stringify(d, null, 2));
await browser.close();
