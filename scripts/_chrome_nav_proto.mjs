import puppeteer from "puppeteer";
import { CHROME_UA } from "../src/env.js";
const browser = await puppeteer.launch({ headless: true, args: ["--no-sandbox"] });
const page = await browser.newPage();
await page.setUserAgent(CHROME_UA);
await page.goto("about:blank");
const r = await page.evaluate(() => {
  const keys = ["userAgent","webdriver","hardwareConcurrency","languages","deviceMemory","maxTouchPoints","mediaDevices","keyboard","userActivation","platform","vendor"];
  const out = {};
  for (const k of keys) {
    const own = Object.getOwnPropertyDescriptor(navigator, k);
    const proto = Object.getOwnPropertyDescriptor(Navigator.prototype, k);
    out[k] = {
      own: own ? { get: !!own.get, value: "value" in own, cfg: own.configurable } : null,
      proto: proto ? { get: !!proto.get, value: "value" in proto, cfg: proto.configurable } : null,
      val: (() => { try { const v = navigator[k]; return typeof v === "object" && v ? Object.keys(v).slice(0,6) : String(v).slice(0,60); } catch(e){ return "err"; } })(),
    };
  }
  // Date.now location
  out.DateNow = Function.prototype.toString.call(Date.now).slice(0, 50);
  out.scrOrientation = {
    own: !!Object.getOwnPropertyDescriptor(screen, "orientation"),
    proto: !!Object.getOwnPropertyDescriptor(Screen.prototype, "orientation"),
    type: screen.orientation?.type,
  };
  return out;
});
await browser.close();
console.log(JSON.stringify(r, null, 2));
