/**
 * Capture Error stack at chrome JSON.stringify of layout [9,...]
 * to name the BG function that builds layout[5][3].
 */
import { readFileSync, writeFileSync } from "node:fs";
import puppeteer from "puppeteer";
import {
  CookieJar,
  resolveProxy,
  installProxy,
  jarFetch,
  absUrl,
} from "../src/httpJar.js";
import { extractBotguardPack } from "../src/botguardMint.js";
import { CHROME_UA, OPENAUTH } from "../src/env.js";
import { parseAccounts } from "../src/accountParser.js";

const S =
  "C:/Users/93715/AppData/Local/Temp/grok-goal-01f64fa3363a/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
installProxy(resolveProxy());

const jar = new CookieJar();
const authUrl =
  OPENAUTH.authorizeBase + "st" + Math.random().toString(36).slice(2);
let r = await jarFetch(jar, authUrl);
r = await jarFetch(jar, OPENAUTH.googleAuthorize, { referer: authUrl });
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
const pack = extractBotguardPack(html);

const browser = await puppeteer.launch({
  headless: "new",
  args: [
    "--disable-blink-features=AutomationControlled",
    "--proxy-server=http://127.0.0.1:7897",
  ],
});
const page = await browser.newPage();
await page.setUserAgent(CHROME_UA);
await page.setViewport({ width: 1525, height: 904, deviceScaleFactor: 1.5 });
const aurl =
  OPENAUTH.authorizeBase + "stc" + Math.random().toString(36).slice(2);
await page.goto(aurl, { waitUntil: "networkidle2", timeout: 90000 });
await page.waitForSelector('a[href*="/google/authorize"]', { timeout: 15000 });
await Promise.all([
  page
    .waitForNavigation({ waitUntil: "domcontentloaded", timeout: 90000 })
    .catch(() => {}),
  page.click('a[href*="/google/authorize"]'),
]);
await page.waitForSelector("#identifierId", { timeout: 60000 });
for (let i = 0; i < 50; i++) {
  if (await page.evaluate(() => !!(window.botguard && window.botguard.a)))
    break;
  await new Promise((r) => setTimeout(r, 300));
}

const out = await page.evaluate(
  async (interp, program, email) => {
    const stacks = [];
    const layouts = [];
    const ojs = JSON.stringify.bind(JSON);
    JSON.stringify = function (v, ...a) {
      const s = ojs(v, ...a);
      if (s.startsWith("[9,") && stacks.length < 4) {
        layouts.push(s.slice(0, 140));
        try {
          throw new Error("layout");
        } catch (e) {
          stacks.push(
            String(e.stack)
              .split("\n")
              .slice(0, 30)
              .map((x) => x.trim())
          );
        }
      }
      return s;
    };
    try {
      delete window.botguard;
    } catch {
      window.botguard = undefined;
    }
    eval(interp);
    const bg = window.botguard;
    const el = document.querySelector("#identifierId");
    if (el) {
      el.value = email;
      el.setAttribute("data-initial-value", email);
    }
    const emptyFns = [() => {}, () => {}, () => {}, () => {}];
    const tok = await new Promise((resolve) => {
      const t = setTimeout(() => resolve(null), 14000);
      let snap = null;
      bg.a(
        program,
        (s) => {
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
        if (typeof snap === "function") {
          snap((t2) => {
            clearTimeout(t);
            resolve(String(t2));
          }, [null, null, null, null]);
        } else {
          clearTimeout(t);
          resolve(null);
        }
      }, 5000);
    });
    let flag = null;
    for (const s of layouts) {
      const m = s.match(/\[1,1,null,(\d+)\]/);
      if (m) flag = Number(m[1]);
    }
    return {
      flag,
      layouts,
      stacks,
      bang: !!tok?.startsWith("!"),
      len: tok?.length,
    };
  },
  pack.interpreter,
  pack.program,
  acc.email
);
await browser.close();
writeFileSync(S + "/layout_flag_stack.json", JSON.stringify(out, null, 2));
console.log(
  JSON.stringify(
    {
      flag: out.flag,
      layouts: out.layouts,
      stack0: out.stacks?.[0],
      bang: out.bang,
    },
    null,
    2
  )
);
