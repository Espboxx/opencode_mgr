/**
 * Capture chrome getBoundingClientRect font-probe widths during path_c mint.
 * Also run jsdom side for comparison.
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
import {
  createFingerprintEnv,
  CHROME_UA,
  OPENAUTH,
} from "../src/env.js";
import { parseAccounts } from "../src/accountParser.js";

const S =
  process.env.OPENCODE_SCRATCH ||
  "C:/Users/93715/AppData/Local/Temp/grok-goal-449fced5b757/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
installProxy(resolveProxy());

const instrumentSrc = `
async function mintGbcr(interp, program, email) {
  const hits = [];
  const screenHits = [];
  const hostNow = Date.now.bind(Date);
  const t0 = hostNow();
  const push = (o) => {
    if (hits.length < 120) hits.push({ t: hostNow() - t0, ...o });
  };

  const EP = Element.prototype;
  const oRect = EP.getBoundingClientRect;
  EP.getBoundingClientRect = function () {
    const r = oRect.call(this);
    const tag = String(this.tagName || "").toLowerCase();
    if (tag === "span" || tag === "div" || tag === "i") {
      push({
        api: "gBCR",
        tag,
        w: r.width,
        h: r.height,
        text: String(this.textContent || "").slice(0, 40),
        font: String(this.style?.font || "").slice(0, 80),
        fontSize: String(this.style?.fontSize || ""),
        fontFamily: String(this.style?.fontFamily || "").slice(0, 40),
        pos: String(this.style?.position || ""),
      });
    }
    return r;
  };

  try {
    const d = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "offsetWidth");
    if (d?.get) {
      const g = d.get;
      Object.defineProperty(HTMLElement.prototype, "offsetWidth", {
        configurable: true,
        enumerable: true,
        get: function () {
          const v = g.call(this);
          const tag = String(this.tagName || "").toLowerCase();
          if (tag === "span" || tag === "div") {
            push({
              api: "offsetWidth",
              tag,
              v,
              text: String(this.textContent || "").slice(0, 40),
              font: String(this.style?.font || "").slice(0, 80),
            });
          }
          return v;
        },
      });
    }
  } catch (e) {}

  for (const k of ["width", "height", "availWidth", "availHeight"]) {
    try {
      const d = Object.getOwnPropertyDescriptor(screen, k);
      if (d?.get) {
        Object.defineProperty(screen, k, {
          configurable: true,
          enumerable: true,
          get: function () {
            screenHits.push(k);
            return d.get.call(this);
          },
        });
      }
    } catch (e) {}
  }

  eval(interp);
  const bg = window.botguard;
  const el = document.querySelector("#identifierId");
  if (el) {
    el.value = email;
    el.setAttribute("data-initial-value", email);
  }
  const empty = [() => {}, () => {}, () => {}, () => {}];
  const tok = await new Promise((resolve) => {
    const t = setTimeout(() => resolve(null), 16000);
    let snap = null;
    bg.a(program, (s) => { snap = s; }, true, undefined, () => {}, [[], []], "", false, empty);
    setTimeout(() => {
      if (typeof snap === "function") {
        snap((t2) => { clearTimeout(t); resolve(String(t2)); }, [null, null, null, null]);
      } else {
        clearTimeout(t);
        resolve(null);
      }
    }, 5500);
  });
  return {
    hits,
    screenN: screenHits.length,
    screenUnique: [...new Set(screenHits)],
    bang: !!(tok && tok.startsWith("!")),
    AAAA: !!(tok && tok.includes("AAAA")),
    len: tok && tok.length,
    dpr: devicePixelRatio,
    outer: [outerWidth, outerHeight, innerWidth, innerHeight],
    screen: [screen.width, screen.height, screen.availWidth, screen.availHeight],
  };
}
`;

const jar = new CookieJar();
const auth =
  OPENAUTH.authorizeBase + "cg" + Math.random().toString(36).slice(2);
let r = await jarFetch(jar, auth);
r = await jarFetch(jar, OPENAUTH.googleAuthorize, { referer: auth });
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

const browser = await puppeteer.launch({
  headless: "new",
  args: [
    "--disable-blink-features=AutomationControlled",
    "--proxy-server=http://127.0.0.1:7897",
  ],
});
let chrome = null;
try {
  const page = await browser.newPage();
  await page.setUserAgent(CHROME_UA);
  await page.setViewport({ width: 1525, height: 904, deviceScaleFactor: 1.5 });
  const aurl =
    OPENAUTH.authorizeBase + "cgc" + Math.random().toString(36).slice(2);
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
  chrome = await page.evaluate(
    new Function(
      "interp",
      "program",
      "email",
      instrumentSrc + "\nreturn mintGbcr(interp, program, email);"
    ),
    pack.interpreter,
    pack.program,
    acc.email
  );
} finally {
  await browser.close().catch(() => {});
}

const shell = html.replace(
  /<script\b([^>]*)\bsrc\s*=\s*(["'])([^"']*)\2([^>]*)>\s*<\/script>/gi,
  (full, pre, q, src, post) => {
    const attrs = String(pre) + String(post);
    if (/\bid\s*=\s*["']base-js["']/i.test(attrs)) {
      return (
        "<script" +
        pre +
        ' id="base-js" data-src=' +
        q +
        src +
        q +
        post +
        "></script>"
      );
    }
    return "";
  }
);
const { window: w } = await createFingerprintEnv({
  url: pageUrl,
  html: shell,
  userAgent: CHROME_UA,
});
for (const part of (jar.header(pageUrl) || "").split(";")) {
  const t = part.trim();
  if (t)
    try {
      w.document.cookie = t + "; path=/";
    } catch {
      /* ignore */
    }
}
const mintFn = new w.Function(
  "interp",
  "program",
  "email",
  instrumentSrc + "\nreturn mintGbcr(interp, program, email);"
);
const jsdom = await mintFn(pack.interpreter, pack.program, acc.email);

const out = {
  prefix: pack.program.slice(0, 4),
  chrome: {
    AAAA: chrome?.AAAA,
    len: chrome?.len,
    screenN: chrome?.screenN,
    hitsN: chrome?.hits?.length,
    hits: chrome?.hits?.slice(0, 40),
    outer: chrome?.outer,
    screen: chrome?.screen,
  },
  jsdom: {
    AAAA: jsdom?.AAAA,
    len: jsdom?.len,
    screenN: jsdom?.screenN,
    hitsN: jsdom?.hits?.length,
    hits: jsdom?.hits?.slice(0, 40),
  },
};
writeFileSync(S + "/cap_gbcr_font.json", JSON.stringify(out, null, 2));
console.log(
  JSON.stringify(
    {
      prefix: out.prefix,
      chrome: {
        AAAA: out.chrome.AAAA,
        screenN: out.chrome.screenN,
        hitsN: out.chrome.hitsN,
        sample: out.chrome.hits?.slice(0, 12),
      },
      jsdom: {
        AAAA: out.jsdom.AAAA,
        screenN: out.jsdom.screenN,
        hitsN: out.jsdom.hitsN,
        sample: out.jsdom.hits?.slice(0, 12),
      },
    },
    null,
    2
  )
);
