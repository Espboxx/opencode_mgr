/**
 * In chrome cold, flip single host signals and see layout[5][3] change.
 * Prove which signal owns the flag bit.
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

async function openPack() {
  const jar = new CookieJar();
  const authUrl =
    OPENAUTH.authorizeBase + "cfa" + Math.random().toString(36).slice(2);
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
  pageUrl = loc || pageUrl;
  return { pack: extractBotguardPack(html), pageUrl };
}

const { pack } = await openPack();

const browser = await puppeteer.launch({
  headless: "new",
  args: [
    "--disable-blink-features=AutomationControlled",
    "--proxy-server=http://127.0.0.1:7897",
  ],
});

const variants = [
  { label: "baseline", poison: null },
  {
    label: "hasFocus_false",
    poison: `document.hasFocus = function(){ return false; };`,
  },
  {
    label: "bars_all_false",
    poison: `
      for (const k of ['menubar','toolbar','locationbar','personalbar','scrollbars','statusbar']) {
        try {
          Object.defineProperty(window[k], 'visible', { configurable:true, get:()=>false });
        } catch {
          try { window[k].visible = false; } catch {}
        }
      }
    `,
  },
  {
    label: "outerH_1058",
    poison: `
      Object.defineProperty(window, 'outerHeight', { configurable:true, get:()=>1058 });
      Object.defineProperty(window, 'outerWidth', { configurable:true, get:()=>1898 });
    `,
  },
  {
    label: "availH_1392",
    poison: `
      Object.defineProperty(screen, 'availHeight', { configurable:true, get:()=>1392 });
    `,
  },
  {
    label: "dpr_1",
    poison: `Object.defineProperty(window, 'devicePixelRatio', { configurable:true, get:()=>1 });`,
  },
  {
    label: "colorDepth_16",
    poison: `
      Object.defineProperty(screen, 'colorDepth', { configurable:true, get:()=>16 });
      Object.defineProperty(screen, 'pixelDepth', { configurable:true, get:()=>16 });
    `,
  },
  {
    label: "webdriver_true",
    poison: `Object.defineProperty(navigator, 'webdriver', { configurable:true, get:()=>true });`,
  },
];

const results = [];
try {
  for (const v of variants) {
    const page = await browser.newPage();
    await page.setUserAgent(CHROME_UA);
    await page.setViewport({
      width: 1525,
      height: 904,
      deviceScaleFactor: 1.5,
    });
    const aurl =
      OPENAUTH.authorizeBase +
      "cfa" +
      Math.random().toString(36).slice(2);
    await page.goto(aurl, { waitUntil: "networkidle2", timeout: 90000 });
    await page.waitForSelector('a[href*="/google/authorize"]', {
      timeout: 15000,
    });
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
      async (interp, program, email, poison) => {
        const layouts = [];
        const ojs = JSON.stringify.bind(JSON);
        JSON.stringify = function (v, ...a) {
          const s = ojs(v, ...a);
          if (s.startsWith("[9,") && layouts.length < 6)
            layouts.push(s.slice(0, 140));
          return s;
        };
        if (poison) {
          try {
            // eslint-disable-next-line no-eval
            eval(poison);
          } catch (e) {
            return { err: "poison:" + e.message };
          }
        }
        try {
          delete window.botguard;
        } catch {
          window.botguard = undefined;
        }
        eval(interp);
        const bg = window.botguard;
        if (!bg?.a) return { err: "no a", layouts };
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
          bang: !!tok?.startsWith("!"),
          len: tok?.length,
          flag,
          layouts,
          hasFocus: document.hasFocus(),
          outerH: outerHeight,
          availH: screen.availHeight,
          bars: [
            menubar?.visible,
            toolbar?.visible,
            locationbar?.visible,
            personalbar?.visible,
            scrollbars?.visible,
            statusbar?.visible,
          ],
        };
      },
      pack.interpreter,
      pack.program,
      acc.email,
      v.poison
    );
    results.push({ label: v.label, ...out });
    console.log(
      JSON.stringify({
        label: v.label,
        flag: out.flag,
        bang: out.bang,
        layouts: out.layouts,
        hasFocus: out.hasFocus,
        outerH: out.outerH,
        bars: out.bars,
      })
    );
    await page.close().catch(() => {});
  }
} finally {
  await browser.close().catch(() => {});
}

writeFileSync(S + "/chrome_flag_ab.json", JSON.stringify(results, null, 2));
const flipped = results.filter(
  (r) => r.flag === 0 && r.label !== "baseline"
);
console.log(
  JSON.stringify(
    {
      baseline: results.find((r) => r.label === "baseline"),
      flippedTo0: flipped.map((r) => r.label),
    },
    null,
    2
  )
);
process.exit(0);
