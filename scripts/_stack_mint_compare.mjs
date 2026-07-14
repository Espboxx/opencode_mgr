/**
 * During mint, capture Error().stack samples from INSIDE botguard callbacks
 * (chrome vs jsdom) — stack shape is a common host signal.
 */
import { readFileSync, writeFileSync } from "node:fs";
import puppeteer from "puppeteer";
import {
  CookieJar, resolveProxy, installProxy, jarFetch, absUrl, batchUrl, batchBody, googleBatch,
} from "../src/httpJar.js";
import { extractBotguardPack, extractWizContext, mintBotguardToken } from "../src/botguardMint.js";
import { createFingerprintEnv, OPENAUTH, RPC, CHROME_UA } from "../src/env.js";
import { assertMiAcceptsToken, buildMi613eParams } from "../src/protocolLoginZero.js";
import { parseAccounts } from "../src/accountParser.js";

const SCRATCH =
  "C:/Users/93715/AppData/Local/Temp/grok-goal-67a1457cd9bc/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
installProxy(resolveProxy());

// --- chrome ---
const browser = await puppeteer.launch({
  headless: "new",
  args: ["--disable-blink-features=AutomationControlled", "--proxy-server=http://127.0.0.1:7897"],
});
const page = await browser.newPage();
await page.setUserAgent(CHROME_UA);
const authUrl = OPENAUTH.authorizeBase + "st" + Math.random().toString(36).slice(2);
await page.goto(authUrl, { waitUntil: "networkidle2", timeout: 60000 });
const gl = await page.waitForSelector('a[href*="/google/authorize"]', { timeout: 10000 });
await Promise.all([
  page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: 60000 }).catch(() => {}),
  gl.click(),
]);
await page.waitForSelector("#identifierId", { timeout: 30000 });
await page.waitForFunction(() => window.botguard?.a, { timeout: 30000 });
await page.type("#identifierId", acc.email, { delay: 12 });
await new Promise((r) => setTimeout(r, 800));

const chrome = await page.evaluate(async () => {
  const stacks = [];
  // sample stacks during mint via Error constructor wrap
  const OE = Error;
  let n = 0;
  // Don't replace Error (breaks things) — sample from asyncSnap and timers
  const sample = (tag) => {
    try {
      const e = new Error(tag);
      stacks.push({ tag, stack: String(e.stack).split("\n").slice(0, 6) });
    } catch {}
  };
  sample("before");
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
    const t = setTimeout(() => resolve(null), 15000);
    let snap = null;
    window.botguard.a(
      program,
      (s) => {
        sample("asyncSnap-reg");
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
      sample("pre-snap");
      if (typeof snap === "function") {
        snap((tok) => {
          sample("in-snap-cb");
          clearTimeout(t);
          resolve(tok);
        }, [null, null, null, null]);
      } else {
        clearTimeout(t);
        resolve(null);
      }
    }, 3000);
  });
  sample("after");
  // also Error.stackTraceLimit and captureStackTrace
  return {
    stacks,
    stackTraceLimit: Error.stackTraceLimit,
    hasCaptureStackTrace: typeof Error.captureStackTrace === "function",
    errCtor: Function.prototype.toString.call(Error).slice(0, 50),
    tokenLen: token?.length,
    bang: !!(token && token.startsWith("!")),
  };
});
await browser.close();

// --- jsdom ---
const jar = new CookieJar();
let r = await jarFetch(jar, authUrl);
// fresh session
const authUrl2 = OPENAUTH.authorizeBase + "sj" + Math.random().toString(36).slice(2);
r = await jarFetch(jar, authUrl2);
r = await jarFetch(jar, OPENAUTH.googleAuthorize, { referer: authUrl2 });
let loc = absUrl(OPENAUTH.googleAuthorize, r.headers.get("location"));
r = await jarFetch(jar, loc);
loc = absUrl(loc, r.headers.get("location"));
let pageUrl = loc;
while (loc && r.status >= 300 && r.status < 400) {
  pageUrl = loc;
  r = await jarFetch(jar, loc);
  const n = absUrl(loc, r.headers.get("location"));
  if (!n) break;
  loc = n;
}
const html = await r.text();
pageUrl = loc || pageUrl;
const pack = extractBotguardPack(html);
const { window: w } = await createFingerprintEnv({ url: pageUrl });

const jsdomStacks = [];
const sampleJ = (tag) => {
  try {
    const e = new w.Error(tag);
    jsdomStacks.push({ tag, stack: String(e.stack).split("\n").slice(0, 6) });
  } catch {}
};
sampleJ("before");
w.eval(pack.interpreter);
const el = w.document.createElement("input");
el.id = "identifierId";
el.type = "text";
w.document.body.appendChild(el);
el.value = acc.email;
el.setAttribute("data-initial-value", acc.email);

const token = await new Promise((resolve) => {
  const t = setTimeout(() => resolve(null), 16000);
  let snap = null;
  w.botguard.a(
    pack.program,
    (s) => {
      sampleJ("asyncSnap-reg");
      if (typeof s === "function") snap = s;
    },
    true,
    undefined,
    () => {},
    [[], []],
    "",
    false,
    [() => {}, () => {}, () => {}, () => {}]
  );
  setTimeout(() => {
    sampleJ("pre-snap");
    if (typeof snap === "function") {
      snap((tok) => {
        sampleJ("in-snap-cb");
        clearTimeout(t);
        resolve(tok);
      }, [null, null, null, null]);
    } else {
      clearTimeout(t);
      resolve(null);
    }
  }, 4000);
});
sampleJ("after");

const out = {
  chrome,
  jsdom: {
    stacks: jsdomStacks,
    stackTraceLimit: w.Error.stackTraceLimit,
    hasCaptureStackTrace: typeof w.Error.captureStackTrace === "function",
    errCtor: Function.prototype.toString.call(w.Error).slice(0, 50),
    tokenLen: token?.length,
    bang: !!(token && String(token).startsWith("!")),
  },
};
writeFileSync(SCRATCH + "/stack_mint_compare.json", JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
