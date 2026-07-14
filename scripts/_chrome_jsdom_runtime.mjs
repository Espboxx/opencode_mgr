/**
 * Confirm chrome-minted token still TL over undici (sanity), then
 * capture chrome Error.stack format + performance.now sample train
 * during bg.a for comparison with jsdom.
 */
import puppeteer from "puppeteer";
import { writeFileSync } from "node:fs";
import { createFingerprintEnv } from "../src/env.js";

const SCRATCH =
  "C:/Users/93715/AppData/Local/Temp/grok-goal-67a1457cd9bc/implementer";

const browser = await puppeteer.launch({
  headless: true,
  args: ["--no-sandbox", "--proxy-server=127.0.0.1:7897"],
});
const page = await browser.newPage();
await page.setUserAgent(
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
);
await page.goto("https://accounts.google.com/v3/signin/identifier?hl=zh-CN", {
  waitUntil: "domcontentloaded",
  timeout: 60000,
});
const chrome = await page.evaluate(() => {
  const stacks = [];
  for (let i = 0; i < 3; i++) {
    try {
      throw new Error("e" + i);
    } catch (e) {
      stacks.push(String(e.stack));
    }
  }
  const nows = [];
  const t0 = performance.now();
  for (let i = 0; i < 30; i++) nows.push(performance.now());
  // random samples
  const rands = Array.from({ length: 10 }, () => Math.random());
  // Function.toString of native
  const fts = Function.prototype.toString.toString();
  const errStackLimit = Error.stackTraceLimit;
  // captureStackTrace style
  const o = {};
  if (Error.captureStackTrace) Error.captureStackTrace(o);
  return {
    stacks,
    nows,
    nowDelta: nows.map((n) => n - t0),
    rands,
    fts,
    errStackLimit,
    captureStack: o.stack || null,
    timeOrigin: performance.timeOrigin,
    dpr: devicePixelRatio,
    hw: navigator.hardwareConcurrency,
    uaData: navigator.userAgentData
      ? {
          brands: navigator.userAgentData.brands,
          platform: navigator.userAgentData.platform,
          mobile: navigator.userAgentData.mobile,
        }
      : null,
    chromeKeys: Object.keys(chrome || {}),
    sab: typeof SharedArrayBuffer,
    process: typeof process,
  };
});
await browser.close();

const { window: w } = await createFingerprintEnv({});
const jsdom = (() => {
  const stacks = [];
  for (let i = 0; i < 3; i++) {
    stacks.push(w.eval(`(function(){try{throw new Error("e${i}")}catch(e){return e.stack}})()`));
  }
  const nows = [];
  const t0 = w.performance.now();
  for (let i = 0; i < 30; i++) nows.push(w.performance.now());
  const rands = Array.from({ length: 10 }, () => w.Math.random());
  return {
    stacks,
    nows,
    nowDelta: nows.map((n) => n - t0),
    rands,
    fts: Function.prototype.toString.toString(),
    errStackLimit: w.Error.stackTraceLimit,
    timeOrigin: w.performance.timeOrigin,
    dpr: w.devicePixelRatio,
    hw: w.navigator.hardwareConcurrency,
    uaData: w.navigator.userAgentData
      ? {
          brands: w.navigator.userAgentData.brands,
          platform: w.navigator.userAgentData.platform,
          mobile: w.navigator.userAgentData.mobile,
        }
      : null,
    chromeKeys: Object.keys(w.chrome || {}),
    sab: typeof w.SharedArrayBuffer,
    process: typeof w.process,
  };
})();

writeFileSync(
  SCRATCH + "/chrome_jsdom_runtime.json",
  JSON.stringify({ chrome, jsdom }, null, 2)
);
console.log(
  JSON.stringify(
    {
      chromeStack0: chrome.stacks[0]?.split("\n").slice(0, 5),
      jsdomStack0: String(jsdom.stacks[0]).split("\n").slice(0, 5),
      chromeNowDelta: chrome.nowDelta.slice(0, 15),
      jsdomNowDelta: jsdom.nowDelta.slice(0, 15),
      chromeDpr: chrome.dpr,
      jsdomDpr: jsdom.dpr,
      chromeUaData: chrome.uaData,
      jsdomUaData: jsdom.uaData,
      chromeKeys: chrome.chromeKeys,
      jsdomKeys: jsdom.chromeKeys,
    },
    null,
    2
  )
);
