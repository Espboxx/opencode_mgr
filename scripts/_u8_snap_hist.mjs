/**
 * Uint8Array construction sizes during first asyncSnap — chrome vs jsdom.
 * Body bloat may show as larger intermediate buffers.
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
process.env.OPENCODE_BSC_LOAD_MS = "140";
process.env.OPENCODE_BLOCK_MID_IFRAME = "1";
process.env.OPENCODE_MINT_LAYOUT_EMIT = "0";
process.env.OPENCODE_MINT_HOST_PAD = "0";

function r52(tok) {
  if (!tok?.startsWith("!")) return null;
  let b = tok.slice(1).replace(/-/g, "+").replace(/_/g, "/");
  while (b.length % 4) b += "=";
  const buf = Buffer.from(b, "base64");
  for (let i = 85; i < 140 && i < buf.length - 8; i++) {
    if (buf[i] !== 0x52) continue;
    const next = buf.readUInt32BE(i + 1);
    if (next <= 0 || next > 4000) continue;
    return {
      prev: buf.readUInt32BE(i - 4),
      next,
      bodyLen: Math.max(0, next - 6),
      AAAA: tok.includes("AAAA"),
    };
  }
  return null;
}

const jar = new CookieJar();
const auth =
  OPENAUTH.authorizeBase + "u8" + Math.random().toString(36).slice(2);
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
let chromeOut = null;
try {
  const page = await browser.newPage();
  await page.setUserAgent(CHROME_UA);
  await page.setViewport({ width: 1525, height: 904, deviceScaleFactor: 1.5 });
  const aurl =
    OPENAUTH.authorizeBase + "u8c" + Math.random().toString(36).slice(2);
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
    await new Promise((res) => setTimeout(res, 300));
  }

  chromeOut = await page.evaluate(
    async (interp, program, email) => {
      const lens = [];
      let on = false;
      const Orig = Uint8Array;
      // intercept via Proxy on constructor is hard; hook set on prototype
      const oset = Orig.prototype.set;
      Orig.prototype.set = function (arr, off) {
        if (on && arr && arr.length >= 8 && arr.length <= 800) {
          lens.push({
            via: "set",
            len: arr.length,
            off: off || 0,
            dest: this.length,
            head: Array.from(arr).slice(0, 12),
          });
        }
        return oset.call(this, arr, off);
      };
      // also new Uint8Array(n)
      const wrap = function (...args) {
        const u =
          args.length === 1 && typeof args[0] === "number"
            ? new Orig(args[0])
            : new Orig(...args);
        if (on && u.length >= 8 && u.length <= 800) {
          lens.push({
            via: "new",
            len: u.length,
            head: Array.from(u).slice(0, 12),
          });
        }
        return u;
      };
      wrap.prototype = Orig.prototype;
      Object.setPrototypeOf(wrap, Orig);
      // don't replace global fully - just use for eval? BG uses global Uint8Array
      const g = globalThis;
      const prev = g.Uint8Array;
      g.Uint8Array = wrap;

      if (!window.botguard?.a) eval(interp);
      const bg = window.botguard;
      const el = document.querySelector("#identifierId");
      if (el) {
        el.value = email;
        el.setAttribute("data-initial-value", email);
      }
      try {
        bg.f(() => {});
        bg.f(() => {});
      } catch {}
      let asyncSnap = null;
      bg.a(
        program,
        (s) => {
          if (typeof s === "function") asyncSnap = s;
        },
        true,
        undefined,
        () => {},
        [[], []],
        "",
        false,
        [() => {}, () => {}, () => {}, () => {}]
      );
      await new Promise((res) => setTimeout(res, 140));
      let tok = null;
      if (typeof asyncSnap === "function") {
        await new Promise((resolve) => {
          const to = setTimeout(resolve, 500);
          try {
            on = true;
            asyncSnap((s) => {
              if (typeof s === "string" && s.startsWith("!")) tok = s;
              on = false;
              clearTimeout(to);
              resolve();
            }, [null, null, null, null]);
          } catch {
            on = false;
            clearTimeout(to);
            resolve();
          }
        });
      }
      g.Uint8Array = prev;
      return { tok, lens, n: lens.length };
    },
    pack.interpreter,
    pack.program,
    acc.email
  );
} finally {
  await browser.close().catch(() => {});
}

// jsdom
let htmlOpt = html.replace(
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
const { window } = await createFingerprintEnv({
  url: pageUrl,
  userAgent: CHROME_UA,
  html: htmlOpt,
});

const lens = [];
let on = false;
const Orig = window.Uint8Array;
const oset = Orig.prototype.set;
Orig.prototype.set = function (arr, off) {
  if (on && arr && arr.length >= 8 && arr.length <= 800) {
    lens.push({
      via: "set",
      len: arr.length,
      off: off || 0,
      dest: this.length,
      head: Array.from(arr).slice(0, 12),
    });
  }
  return oset.call(this, arr, off);
};

window.eval(pack.interpreter);
const bg = window.botguard;
let id = window.document.querySelector("#identifierId");
if (!id) {
  id = window.document.createElement("input");
  id.id = "identifierId";
  id.type = "text";
  window.document.body.appendChild(id);
}
id.value = acc.email;
id.setAttribute("data-initial-value", acc.email);

let fCalls = 0;
const callF = () => {
  if (fCalls >= 2 || typeof bg.f !== "function") return;
  try {
    bg.f(() => {});
    fCalls++;
  } catch {
    /* ignore */
  }
};
let polls = 0;
const pollF = () => {
  polls++;
  if (typeof bg.f === "function") {
    callF();
    setTimeout(callF, 1);
    return;
  }
  if (polls < 50) setTimeout(pollF, 0);
};
Promise.resolve().then(pollF);

let asyncSnap = null;
bg.a(
  pack.program,
  (s) => {
    if (typeof s === "function") asyncSnap = s;
  },
  true,
  undefined,
  () => {},
  [[], []],
  "",
  false,
  [() => {}, () => {}, () => {}, () => {}]
);

await new Promise((res) => setTimeout(res, 200));
let jTok = null;
if (typeof asyncSnap === "function") {
  await new Promise((resolve) => {
    const to = setTimeout(resolve, 800);
    try {
      on = true;
      asyncSnap((s) => {
        if (typeof s === "string" && s.startsWith("!")) jTok = s;
        on = false;
        clearTimeout(to);
        resolve();
      }, [null, null, null, null]);
    } catch {
      on = false;
      clearTimeout(to);
      resolve();
    }
  });
}

const out = {
  chrome: {
    r52: r52(chromeOut?.tok),
    n: chromeOut?.n,
    lens: chromeOut?.lens,
  },
  jsdom: {
    r52: r52(jTok),
    n: lens.length,
    lens,
    fCalls,
  },
};

writeFileSync(S + "/u8_snap_hist.json", JSON.stringify(out, null, 2));
console.log(
  JSON.stringify(
    {
      chrome: {
        r52: out.chrome.r52,
        n: out.chrome.n,
        lens: (out.chrome.lens || []).map((x) => x.len),
        sample: (out.chrome.lens || []).slice(0, 12),
      },
      jsdom: {
        r52: out.jsdom.r52,
        n: out.jsdom.n,
        lens: lens.map((x) => x.len),
        sample: lens.slice(0, 12),
      },
    },
    null,
    2
  )
);
