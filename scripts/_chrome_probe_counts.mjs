/**
 * Proxy-trap EVERY property get on navigator/window/screen/document during chrome mint.
 * Find host-only probes jsdom never sees.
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
const authUrl = OPENAUTH.authorizeBase + "px" + Math.random().toString(36).slice(2);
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
  const counts = Object.create(null);
  const samples = Object.create(null);
  const bump = (k, v) => {
    counts[k] = (counts[k] || 0) + 1;
    if (samples[k] === undefined) {
      try {
        samples[k] = v === null || v === undefined
          ? String(v)
          : typeof v === "function"
            ? "fn:" + (v.name || "")
            : typeof v === "object"
              ? "obj"
              : String(v).slice(0, 100);
      } catch {
        samples[k] = "?";
      }
    }
  };

  // Instrument Navigator.prototype getters commonly used
  const navProto = Navigator.prototype;
  for (const key of Object.getOwnPropertyNames(navProto)) {
    try {
      const d = Object.getOwnPropertyDescriptor(navProto, key);
      if (!d || !d.get) continue;
      Object.defineProperty(navProto, key, {
        configurable: true,
        enumerable: d.enumerable,
        get() {
          const v = d.get.call(this);
          bump("nav." + key, v);
          return v;
        },
      });
    } catch {}
  }
  // Screen
  const scrProto = Screen.prototype;
  for (const key of Object.getOwnPropertyNames(scrProto)) {
    try {
      const d = Object.getOwnPropertyDescriptor(scrProto, key);
      if (!d || !d.get) continue;
      Object.defineProperty(scrProto, key, {
        configurable: true,
        enumerable: d.enumerable,
        get() {
          const v = d.get.call(this);
          bump("scr." + key, v);
          return v;
        },
      });
    } catch {}
  }
  // performance
  try {
    const pn = performance.now.bind(performance);
    performance.now = function () {
      bump("perf.now", 1);
      return pn();
    };
  } catch {}
  // canvas
  const og = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (t, ...r) {
    bump("canvas.getContext", t);
    return og.call(this, t, ...r);
  };
  // Date
  const OD = Date.now;
  Date.now = function () {
    bump("Date.now", 1);
    return OD();
  };
  // crypto
  try {
    const ogr = crypto.getRandomValues.bind(crypto);
    crypto.getRandomValues = function (a) {
      bump("crypto.getRandomValues", a?.length);
      return ogr(a);
    };
  } catch {}
  // speechSynthesis
  try {
    if (speechSynthesis) {
      const ogv = Object.getOwnPropertyDescriptor(SpeechSynthesis.prototype, "getVoices") ||
        { value: speechSynthesis.getVoices.bind(speechSynthesis) };
      if (ogv.value) {
        speechSynthesis.getVoices = function () {
          bump("speech.getVoices", 1);
          return ogv.value.call(this);
        };
      }
    }
  } catch {}
  // fonts
  try {
    if (document.fonts?.check) {
      const oc = document.fonts.check.bind(document.fonts);
      document.fonts.check = function (...a) {
        bump("fonts.check", a[0]);
        return oc(...a);
      };
    }
  } catch {}
  // matchMedia
  try {
    const om = window.matchMedia.bind(window);
    window.matchMedia = function (q) {
      bump("matchMedia", q);
      return om(q);
    };
  } catch {}
  // Intl
  try {
    const or = Intl.DateTimeFormat.prototype.resolvedOptions;
    Intl.DateTimeFormat.prototype.resolvedOptions = function () {
      const v = or.call(this);
      bump("Intl.resolvedOptions", v.timeZone);
      return v;
    };
  } catch {}

  const html = document.documentElement.innerHTML;
  const start = html.indexOf("key: 'ds:4'");
  const chunk = html.slice(start, start + 250000);
  const dataPart = chunk.slice(chunk.indexOf("data:") + 5);
  const data = new Function(
    "return (" + dataPart.slice(0, dataPart.indexOf(", sideChannel")) + ")"
  )();
  const program = data[4][4];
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

  // sort counts
  const sorted = Object.entries(counts).sort((a, b) => b[1] - a[1]);
  return {
    tokenLen: token?.length,
    bang: !!(token && token.startsWith("!")),
    counts: Object.fromEntries(sorted),
    samples: samples,
    top: sorted.slice(0, 40),
  };
});

await browser.close();
writeFileSync(SCRATCH + "/chrome_probe_counts.json", JSON.stringify(result, null, 2));
console.log(JSON.stringify({ top: result.top, bang: result.bang, tokenLen: result.tokenLen }, null, 2));
