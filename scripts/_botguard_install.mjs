import { CookieJar, resolveProxy, installProxy, jarFetch, absUrl } from "../src/httpJar.js";
import { extractBotguardPack } from "../src/botguardMint.js";
import { OPENAUTH, CHROME_UA } from "../src/env.js";
import { writeFileSync } from "node:fs";
import puppeteer from "puppeteer";

installProxy(resolveProxy());
const jar = new CookieJar();
const authUrl = OPENAUTH.authorizeBase + "bi" + Math.random().toString(36).slice(2);
let r = await jarFetch(jar, authUrl);
r = await jarFetch(jar, OPENAUTH.googleAuthorize, { referer: authUrl });
let loc = absUrl(OPENAUTH.googleAuthorize, r.headers.get("location"));
r = await jarFetch(jar, loc);
loc = absUrl(loc, r.headers.get("location"));
while (loc && r.status >= 300 && r.status < 400) {
  r = await jarFetch(jar, loc);
  const n = absUrl(loc, r.headers.get("location"));
  if (!n) break;
  loc = n;
}
const html = await r.text();
const pack = extractBotguardPack(html);

// Extract inline script that contains botguard from HTML
const scriptRe = /<script(\s[^>]*)?>([\s\S]*?)<\/script>/gi;
const inlineBg = [];
let m;
while ((m = scriptRe.exec(html))) {
  if (/\bsrc\s*=/i.test(m[1] || "")) continue;
  const code = m[2] || "";
  if (code.includes("botguard") || code.includes("bfkj")) {
    inlineBg.push({
      len: code.length,
      head: code.slice(0, 120),
      hasInterp: code.includes(pack.interpreter.slice(20, 60)),
      hasProgram: pack.program && code.includes(pack.program.slice(0, 40)),
      idxBot: code.indexOf("botguard"),
      snip: code.slice(Math.max(0, code.indexOf("botguard") - 40), code.indexOf("botguard") + 100),
    });
  }
}

// ds:4 chunk
const ds4 = html.indexOf("key: 'ds:4'");
const ds4snip = ds4 >= 0 ? html.slice(ds4, ds4 + 200) : null;

// Chrome: capture how botguard is installed - hook defineProperty
const browser = await puppeteer.launch({
  headless: "new",
  args: ["--disable-blink-features=AutomationControlled", "--proxy-server=http://127.0.0.1:7897"],
});
const page = await browser.newPage();
await page.setUserAgent(CHROME_UA);
await page.evaluateOnNewDocument(() => {
  window.__bgInstall = [];
  const desc = Object.getOwnPropertyDescriptor(window, "botguard");
  let _bg;
  Object.defineProperty(window, "botguard", {
    configurable: true,
    enumerable: true,
    get() {
      return _bg;
    },
    set(v) {
      const st = new Error().stack;
      window.__bgInstall.push({
        via: "set",
        keys: v && typeof v === "object" ? Object.keys(v) : [],
        stack: String(st).split("\n").slice(0, 8),
      });
      _bg = v;
    },
  });
});
await page.goto(authUrl, { waitUntil: "networkidle2", timeout: 60000 });
const gl = await page.waitForSelector('a[href*="/google/authorize"]', { timeout: 10000 });
await Promise.all([
  page.waitForNavigation({ waitUntil: "networkidle2", timeout: 60000 }).catch(() => {}),
  gl.click(),
]);
await page.waitForFunction(() => window.botguard && typeof window.botguard?.a === "function", {
  timeout: 30000,
});
const install = await page.evaluate(() => window.__bgInstall);
// also compare interpreter length vs chrome botguard
const cmp = await page.evaluate((interpLen) => {
  const a = window.botguard.a;
  return {
    aLen: Function.prototype.toString.call(a).length,
    interpLen,
    keys: Object.keys(window.botguard),
  };
}, pack.interpreter.length);
await browser.close();

const out = {
  inlineBg,
  ds4snip,
  install,
  cmp,
  interpLen: pack.interpreter.length,
  programLen: pack.program.length,
};
writeFileSync(
  "C:/Users/93715/AppData/Local/Temp/grok-goal-67a1457cd9bc/implementer/botguard_install.json",
  JSON.stringify(out, null, 2)
);
console.log(JSON.stringify(out, null, 2));
