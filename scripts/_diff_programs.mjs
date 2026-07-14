/**
 * Compare ds:4 program vs natural submit program from same session.
 */
import puppeteer from "puppeteer";
import { writeFileSync } from "node:fs";
import { CHROME_UA, OPENAUTH } from "../src/env.js";

const SCRATCH = "C:/Users/93715/AppData/Local/Temp/grok-goal-67a1457cd9bc/implementer";
const EMAIL = "vincentsinhadedo@rogurgaonkvs.in";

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

const authUrl = OPENAUTH.authorizeBase + "dp" + Math.random().toString(36).slice(2);
await page.goto(authUrl, { waitUntil: "networkidle2", timeout: 60000 });
const gl = await page.waitForSelector('a[href*="/google/authorize"]', { timeout: 8000 });
await Promise.all([
  page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: 60000 }).catch(() => {}),
  gl.click(),
]);
await page.waitForSelector("#identifierId", { visible: true, timeout: 30000 });
await new Promise((r) => setTimeout(r, 1500));

// late wrap log-only
await page.evaluate(() => {
  window.__P = [];
  const bg = window.botguard;
  const oa = bg.a.bind(bg);
  bg.a = function (...args) {
    if (typeof args[0] === "string") {
      window.__P.push(args[0]);
    }
    return oa(...args);
  };
});

const ds4 = await page.evaluate(() => {
  const html = document.documentElement.innerHTML;
  const start = html.indexOf("key: 'ds:4'");
  const chunk = html.slice(start, start + 250000);
  const dataPart = chunk.slice(chunk.indexOf("data:") + 5);
  const data = new Function("return (" + dataPart.slice(0, dataPart.indexOf(", sideChannel")) + ")")();
  return data[4][4];
});

await page.type("#identifierId", EMAIL, { delay: 10 });
await page.keyboard.press("Enter");
await page.waitForSelector('input[type="password"]', { visible: true, timeout: 45000 });

const nat = await page.evaluate(() => window.__P[0]);
console.log("ds4", ds4.length, ds4.slice(0, 20));
console.log("nat", nat?.length, nat?.slice(0, 20));
writeFileSync(SCRATCH + "/diff_ds4.txt", ds4);
writeFileSync(SCRATCH + "/diff_nat.txt", nat || "");

if (!nat) {
  await browser.close();
  process.exit(2);
}

// Analysis
const a = Buffer.from(ds4);
const b = Buffer.from(nat);
console.log("same prefix3", ds4.slice(0, 3), nat.slice(0, 3));
console.log("eq", ds4 === nat);

// find longest common substring of length 40 samples
function findAlign(hay, needle, step = 50) {
  const hits = [];
  for (let i = 0; i < needle.length - 40; i += step) {
    const frag = needle.slice(i, i + 40);
    const j = hay.indexOf(frag);
    if (j >= 0) hits.push({ needleAt: i, hayAt: j, delta: j - i });
  }
  return hits.slice(0, 20);
}
const hits = findAlign(ds4, nat, 100);
console.log("frag hits sample", hits.slice(0, 10));
const hits2 = findAlign(nat, ds4, 100);
console.log("reverse hits", hits2.slice(0, 10));

// char frequency
function freq(s) {
  const m = {};
  for (const c of s) m[c] = (m[c] || 0) + 1;
  return m;
}
const fa = freq(ds4);
const fb = freq(nat);
const keys = new Set([...Object.keys(fa), ...Object.keys(fb)]);
let bigDiff = [];
for (const k of keys) {
  const d = (fa[k] || 0) - (fb[k] || 0);
  if (Math.abs(d) > 50) bigDiff.push([k, d, fa[k] || 0, fb[k] || 0]);
}
console.log("char freq big diffs", bigDiff.slice(0, 15));

// Is nat a subsequence of ds4?
let i = 0,
  j = 0;
while (i < ds4.length && j < nat.length) {
  if (ds4[i] === nat[j]) j++;
  i++;
}
console.log("nat is subsequence of ds4?", j === nat.length, "matched", j, "/", nat.length);

// Is nat = ds4 with deletions every N?
// Try: remove all chars where index % k == r
for (const k of [8, 10, 12, 16, 20, 32]) {
  for (let r = 0; r < Math.min(k, 4); r++) {
    let out = "";
    for (let i = 0; i < ds4.length; i++) if (i % k !== r) out += ds4[i];
    if (out === nat) console.log("MATCH delete every", k, "offset", r);
    if (out.slice(0, 100) === nat.slice(0, 100)) console.log("prefix match delete", k, r, "len", out.length);
  }
}

// Try base64 decode both
function tryB64(s) {
  try {
    // strip prefix
    const body = s.startsWith("uOa") || s.startsWith("pOa") || s.startsWith("EOa") ? s.slice(3) : s;
    // urlsafe
    const pad = body + "=".repeat((4 - (body.length % 4)) % 4);
    const buf = Buffer.from(pad.replace(/-/g, "+").replace(/_/g, "/"), "base64");
    return buf;
  } catch {
    return null;
  }
}
const ba = tryB64(ds4);
const bb = tryB64(nat);
console.log("b64 lens", ba?.length, bb?.length);
if (ba && bb) {
  // xor first 32
  const x = [];
  for (let i = 0; i < Math.min(32, ba.length, bb.length); i++) x.push((ba[i] ^ bb[i]).toString(16));
  console.log("xor head", x.join(" "));
  // common bytes ratio
  let same = 0;
  for (let i = 0; i < Math.min(ba.length, bb.length); i++) if (ba[i] === bb[i]) same++;
  console.log("same byte ratio", (same / Math.min(ba.length, bb.length)).toFixed(3));
}

await browser.close();
