/**
 * Non-invasive: only log program strings passed to bg.a/pOa_ without altering callbacks.
 */
import puppeteer from "puppeteer";
import { writeFileSync, readFileSync } from "node:fs";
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

const authUrl = OPENAUTH.authorizeBase + "cp" + Math.random().toString(36).slice(2);
await page.goto(authUrl, { waitUntil: "networkidle2", timeout: 60000 });
const gl = await page.waitForSelector('a[href*="/google/authorize"]', { timeout: 8000 });
await Promise.all([
  page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: 60000 }).catch(() => {}),
  gl.click(),
]);
await page.waitForSelector("#identifierId", { visible: true, timeout: 30000 });
await new Promise((r) => setTimeout(r, 2000));

// log-only wrap
await page.evaluate(() => {
  window.__PROGS = [];
  window.__TOKS = [];
  const bg = window.botguard;
  for (const name of Object.keys(bg)) {
    if (typeof bg[name] !== "function") continue;
    const orig = bg[name].bind(bg);
    bg[name] = function (...args) {
      if (typeof args[0] === "string" && args[0].length > 1000) {
        window.__PROGS.push({
          name,
          len: args[0].length,
          head: args[0].slice(0, 50),
          prefix: args[0].slice(0, 3),
          prog: args[0],
          a2: args[2],
          a3: args[3] === undefined ? "u" : typeof args[3],
          a7: args[7],
        });
      }
      return orig(...args);
    };
  }
  // also hook JSON for token length only
  const ojs = JSON.stringify;
  JSON.stringify = function (v, ...a) {
    const s = ojs.call(this, v, ...a);
    if (typeof s === "string" && s.includes("identity-signin-identifier") && s.includes('"!')) {
      const m = s.match(/"(![^"]{100,})"/);
      if (m) window.__TOKS.push({ len: m[1].length, head: m[1].slice(0, 40) });
    }
    return s;
  };
});

await page.type("#identifierId", EMAIL, { delay: 12 });
await page.keyboard.press("Enter");
const pwd = await page.waitForSelector('input[type="password"]', { visible: true, timeout: 45000 });
console.log("pwd shown", !!pwd);
await new Promise((r) => setTimeout(r, 500));

const cap = await page.evaluate(() => ({
  progs: (window.__PROGS || []).map((p) => ({
    name: p.name,
    len: p.len,
    head: p.head,
    prefix: p.prefix,
    a2: p.a2,
    a3: p.a3,
    a7: p.a7,
  })),
  toks: window.__TOKS,
  full: (window.__PROGS || []).map((p) => p.prog),
}));
console.log("progs", cap.progs);
console.log("toks", cap.toks);

cap.full.forEach((p, i) => {
  writeFileSync(SCRATCH + `/nat_prog_${i}.txt`, p);
  console.log("wrote nat_prog_" + i, p.length, p.slice(0, 20));
});

// compare to ds4
const html = await page.content();
const start = html.indexOf("key: 'ds:4'");
const chunk = html.slice(start, start + 250000);
const dataPart = chunk.slice(chunk.indexOf("data:") + 5);
const data = await page.evaluate((dp) => {
  return new Function("return (" + dp + ")")();
}, dataPart.slice(0, dataPart.indexOf(", sideChannel")));
const ds4 = data[4][4];
console.log("ds4", ds4.length, ds4.slice(0, 20));
for (let i = 0; i < cap.full.length; i++) {
  const p = cap.full[i];
  console.log(
    "prog" + i,
    "eq ds4",
    p === ds4,
    "eq pOa+ds4[3:]",
    p === "pOa" + ds4.slice(3),
    "eq stripped",
    p === ds4.slice(3),
    "len diff",
    p.length - ds4.length
  );
}

await browser.close();
