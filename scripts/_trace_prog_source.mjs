/**
 * Trace where natural submit's BotGuard program comes from:
 * network responses, local transforms of ds:4, etc.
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

const netHits = [];
page.on("response", async (res) => {
  try {
    const url = res.url();
    if (!/google|gstatic|botguard|bg/i.test(url)) return;
    const ct = res.headers()["content-type"] || "";
    if (ct.includes("html") || ct.includes("javascript") || ct.includes("json") || ct.includes("text")) {
      const text = await res.text().catch(() => "");
      if (text.includes("uOa") && text.length > 5000) {
        const m = text.match(/uOa[A-Za-z0-9+/_-]{50,}/);
        netHits.push({
          url: url.slice(0, 120),
          status: res.status(),
          len: text.length,
          uOaAt: text.indexOf("uOa"),
          head: m ? m[0].slice(0, 40) : null,
          uOaLen: m ? m[0].length : 0,
        });
      }
    }
  } catch {}
});

const authUrl = OPENAUTH.authorizeBase + "tr" + Math.random().toString(36).slice(2);
await page.goto(authUrl, { waitUntil: "networkidle2", timeout: 60000 });
const gl = await page.waitForSelector('a[href*="/google/authorize"]', { timeout: 8000 });
await Promise.all([
  page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: 60000 }).catch(() => {}),
  gl.click(),
]);
await page.waitForSelector("#identifierId", { visible: true, timeout: 30000 });
await new Promise((r) => setTimeout(r, 2000));

// Extract ds4 program
const ds4 = await page.evaluate(() => {
  const html = document.documentElement.innerHTML;
  const start = html.indexOf("key: 'ds:4'");
  const chunk = html.slice(start, start + 250000);
  const dataPart = chunk.slice(chunk.indexOf("data:") + 5);
  const data = new Function("return (" + dataPart.slice(0, dataPart.indexOf(", sideChannel")) + ")")();
  return { prog: data[4][4], hash: data[4][3], view: data[3] };
});
console.log("ds4", ds4.prog.length, ds4.prog.slice(0, 30), "hash", ds4.hash);

// Wrap a log-only
await page.evaluate((ds4Prog) => {
  window.__CMP = { ds4Len: ds4Prog.length, ds4Head: ds4Prog.slice(0, 40), progs: [] };
  const bg = window.botguard;
  const oa = bg.a.bind(bg);
  bg.a = function (...args) {
    if (typeof args[0] === "string") {
      const p = args[0];
      window.__CMP.progs.push({
        len: p.length,
        head: p.slice(0, 40),
        eqDs4: p === ds4Prog,
        startsWithDs4: p.startsWith(ds4Prog.slice(0, 20)),
        ds4InProg: p.includes(ds4Prog.slice(10, 50)),
        progInDs4: ds4Prog.includes(p.slice(10, 50)),
        prefix: p.slice(0, 3),
        // LCS-ish: common prefix length
        commonPrefix: (() => {
          let i = 0;
          while (i < p.length && i < ds4Prog.length && p[i] === ds4Prog[i]) i++;
          return i;
        })(),
      });
      // save full for offline
      window.__CMP.lastProg = p;
    }
    return oa(...args);
  };
}, ds4.prog);

// Also listen for more network during submit
const netBefore = netHits.length;
await page.type("#identifierId", EMAIL, { delay: 12 });
await page.keyboard.press("Enter");
await page.waitForSelector('input[type="password"]', { visible: true, timeout: 45000 });
await new Promise((r) => setTimeout(r, 500));

const cmp = await page.evaluate(() => ({
  ...window.__CMP,
  lastProg: window.__CMP?.lastProg,
}));
console.log("cmp progs", cmp.progs);
console.log("net hits", netHits);
console.log("new net during submit", netHits.length - netBefore);

if (cmp.lastProg) {
  writeFileSync(SCRATCH + "/trace_nat_prog.txt", cmp.lastProg);
  writeFileSync(SCRATCH + "/trace_ds4_prog.txt", ds4.prog);
  // byte-level: is nat a compression/subset?
  const nat = cmp.lastProg;
  const d = ds4.prog;
  // check if nat body (no prefix) appears as continuous substring
  console.log("nat[3:] in ds4?", d.includes(nat.slice(3, 100)));
  console.log("ds4[3:] in nat?", nat.includes(d.slice(3, 100)));
  // hash of lengths
  console.log("ratio", (nat.length / d.length).toFixed(3));
}

writeFileSync(
  SCRATCH + "/trace_prog.json",
  JSON.stringify({ cmp: cmp.progs, netHits, ds4Len: ds4.prog.length }, null, 2)
);
await browser.close();
