import { CookieJar, resolveProxy, installProxy, jarFetch, absUrl } from "../src/httpJar.js";
import { extractAccountsSignInUiScriptUrl, extractBotguardPack } from "../src/botguardMint.js";
import { OPENAUTH, CHROME_UA } from "../src/env.js";
import { fetch as ufetch, getGlobalDispatcher } from "undici";
import { writeFileSync } from "node:fs";
import puppeteer from "puppeteer";

installProxy(resolveProxy());
const jar = new CookieJar();
const authUrl = OPENAUTH.authorizeBase + "bs" + Math.random().toString(36).slice(2);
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
const gstaticUrl = extractAccountsSignInUiScriptUrl(html);

// In chrome: after load, dump where botguard came from
const browser = await puppeteer.launch({
  headless: "new",
  args: ["--disable-blink-features=AutomationControlled", "--proxy-server=http://127.0.0.1:7897"],
});
const page = await browser.newPage();
await page.setUserAgent(CHROME_UA);
const scriptUrls = [];
page.on("response", async (res) => {
  const u = res.url();
  if (u.includes("gstatic") && res.request().resourceType() === "script") {
    scriptUrls.push(u);
  }
});
await page.goto(authUrl, { waitUntil: "networkidle2", timeout: 60000 });
const gl = await page.waitForSelector('a[href*="/google/authorize"]', { timeout: 10000 });
await Promise.all([
  page.waitForNavigation({ waitUntil: "networkidle2", timeout: 60000 }).catch(() => {}),
  gl.click(),
]);
await page.waitForSelector("#identifierId", { timeout: 30000 });
await page.waitForFunction(() => window.botguard && typeof window.botguard.a === "function", {
  timeout: 30000,
});
const info = await page.evaluate(() => {
  const bg = window.botguard;
  let aSrc = "";
  try {
    aSrc = Function.prototype.toString.call(bg.a).slice(0, 200);
  } catch (e) {
    aSrc = String(e.message);
  }
  // find script that defines botguard by scanning
  const scripts = [...document.scripts].map((s) => ({
    src: s.src?.slice(0, 120) || "",
    id: s.id,
    len: (s.textContent || "").length,
    hasBg: (s.textContent || "").includes("botguard"),
  }));
  return {
    keys: Object.keys(bg),
    aSrc,
    scripts: scripts.filter((s) => s.hasBg || s.src.includes("gstatic")).slice(0, 20),
    allScriptsN: scripts.length,
  };
});
// Fetch each chrome module and search for botguard string
const found = [];
for (const u of scriptUrls.slice(0, 15)) {
  try {
    const res = await ufetch(u, {
      headers: { "User-Agent": CHROME_UA, Referer: page.url() },
      dispatcher: getGlobalDispatcher(),
    });
    const t = await res.text();
    if (/botguard|bg\.a\s*=|window\[.botguard/i.test(t)) {
      found.push({ u: u.slice(0, 150), len: t.length, idx: t.toLowerCase().indexOf("botguard") });
    }
  } catch (e) {
    found.push({ u: u.slice(0, 80), err: e.message });
  }
}
await browser.close();
const out = {
  packGlobal: pack.globalName,
  interpHead: pack.interpreter.slice(0, 80),
  info,
  scriptUrls: scriptUrls.map((u) => u.slice(0, 160)),
  found,
};
writeFileSync(
  "C:/Users/93715/AppData/Local/Temp/grok-goal-67a1457cd9bc/implementer/botguard_source.json",
  JSON.stringify(out, null, 2)
);
console.log(JSON.stringify(out, null, 2));
