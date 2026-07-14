/**
 * Compare WebGL getParameter table + mint-time getParameter calls: chrome vs jsdom.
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
  WEBGL_PARAMS,
} from "../src/env.js";
import { parseAccounts } from "../src/accountParser.js";

const S =
  process.env.OPENCODE_SCRATCH ||
  "C:/Users/93715/AppData/Local/Temp/grok-goal-449fced5b757/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
process.env.OPENCODE_BSC_BLANK_FAIL = "0";
installProxy(resolveProxy());

const ENUMS = [
  0x1f00, 0x1f01, 0x1f02, 0x1f03, 0x0d33, 0x0d3a, 0x846e, 0x84e8, 0x8b4c,
  0x8b4d, 0x8dfb, 0x8dfc, 0x8dfa, 0x8dfd, 0x8869, 0x8b49, 0x8b4a, 0x8b4b,
  0x0d50, 0x0d52, 0x0d53, 0x0d54, 0x0d55, 0x0d56, 0x0d57, 0x851c, 0x86a2,
  0x8b8d, 0x8b8c, 0x9245, 0x9246, 0x0b44, 0x0be2, 0x0bd0, 0x0c02, 0x0c33,
  0x0cf5, 0x0d05, 0x0d3d, 0x8074, 0x80a9, 0x80aa, 0x80ab, 0x80c8, 0x80c9,
  0x8868, 0x8b8a, 0x8b8b, 0x8ca6, 0x8cdf, 0x8df0, 0x8df1, 0x8df2, 0x8df3,
];

const jar = new CookieJar();
const auth =
  OPENAUTH.authorizeBase + "gl" + Math.random().toString(36).slice(2);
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

async function chromeMint() {
  const browser = await puppeteer.launch({
    headless: "new",
    args: [
      "--disable-blink-features=AutomationControlled",
      "--proxy-server=http://127.0.0.1:7897",
    ],
  });
  try {
    const page = await browser.newPage();
    await page.setUserAgent(CHROME_UA);
    await page.setViewport({
      width: 1525,
      height: 904,
      deviceScaleFactor: 1.5,
    });
    const a =
      OPENAUTH.authorizeBase + "glc" + Math.random().toString(36).slice(2);
    await page.goto(a, { waitUntil: "networkidle2", timeout: 90000 });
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
      await new Promise((rr) => setTimeout(rr, 300));
    }
    return await page.evaluate(
      async (interp, program, email, enums) => {
        const calls = [];
        try {
          const og = HTMLCanvasElement.prototype.getContext;
          HTMLCanvasElement.prototype.getContext = function (type, ...a) {
            const ctx = og.call(this, type, ...a);
            if (ctx && /webgl/i.test(String(type)) && !ctx.__hook) {
              ctx.__hook = true;
              const op = ctx.getParameter.bind(ctx);
              ctx.getParameter = function (p) {
                const v = op(p);
                calls.push({
                  p,
                  v: v && v.buffer ? Array.from(v) : v,
                });
                return v;
              };
            }
            return ctx;
          };
        } catch {
          /* ignore */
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
            empty
          );
          setTimeout(() => {
            if (typeof snap === "function") {
              snap(
                (t2) => {
                  clearTimeout(t);
                  resolve(String(t2));
                },
                [null, null, null, null]
              );
            } else {
              clearTimeout(t);
              resolve(null);
            }
          }, 5500);
        });
        const c = document.createElement("canvas");
        const gl =
          c.getContext("webgl") || c.getContext("experimental-webgl");
        const sample = {};
        if (gl) {
          for (const e of enums) {
            try {
              const v = gl.getParameter(e);
              sample[e] = v && v.buffer ? Array.from(v) : v;
            } catch {
              sample[e] = "err";
            }
          }
        }
        return {
          tokLen: tok?.length,
          AAAA: !!tok?.includes("AAAA"),
          bang: !!tok?.startsWith("!"),
          calls: calls.slice(0, 60),
          sample,
          exts: gl?.getSupportedExtensions?.()?.length,
          unmasked: {
            v: gl?.getParameter?.(0x9245),
            r: gl?.getParameter?.(0x9246),
          },
        };
      },
      pack.interpreter,
      pack.program,
      acc.email,
      ENUMS
    );
  } finally {
    await browser.close().catch(() => {});
  }
}

async function jsdomMint() {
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
  Object.defineProperty(w, "outerWidth", {
    configurable: true,
    get: () => 1898,
  });
  Object.defineProperty(w, "outerHeight", {
    configurable: true,
    get: () => 2058,
  });
  const calls = [];
  try {
    const og = w.HTMLCanvasElement.prototype.getContext;
    w.HTMLCanvasElement.prototype.getContext = function (type, ...a) {
      const ctx = og.call(this, type, ...a);
      if (ctx && /webgl/i.test(String(type)) && !ctx.__hook) {
        ctx.__hook = true;
        const op = ctx.getParameter?.bind(ctx);
        if (op)
          ctx.getParameter = function (p) {
            const v = op(p);
            calls.push({
              p,
              v: v && v.buffer ? Array.from(v) : v,
            });
            return v;
          };
      }
      return ctx;
    };
  } catch {
    /* ignore */
  }
  w.eval(pack.interpreter);
  const bg = w.botguard;
  const el = w.document.querySelector("#identifierId");
  if (el) {
    el.value = acc.email;
    el.setAttribute("data-initial-value", acc.email);
  }
  const empty = [() => {}, () => {}, () => {}, () => {}];
  const tok = await new Promise((resolve) => {
    const t = setTimeout(() => resolve(null), 16000);
    let snap = null;
    bg.a(
      pack.program,
      (s) => {
        snap = s;
      },
      true,
      undefined,
      () => {},
      [[], []],
      "",
      false,
      empty
    );
    setTimeout(() => {
      if (typeof snap === "function") {
        snap(
          (t2) => {
            clearTimeout(t);
            resolve(String(t2));
          },
          [null, null, null, null]
        );
      } else {
        clearTimeout(t);
        resolve(null);
      }
    }, 5500);
  });
  const c = w.document.createElement("canvas");
  const gl = c.getContext("webgl") || c.getContext("experimental-webgl");
  const sample = {};
  if (gl) {
    for (const e of ENUMS) {
      try {
        const v = gl.getParameter(e);
        sample[e] = v && v.buffer ? Array.from(v) : v;
      } catch {
        sample[e] = "err";
      }
    }
  }
  return {
    tokLen: tok?.length,
    AAAA: !!tok?.includes("AAAA"),
    bang: !!tok?.startsWith("!"),
    calls: calls.slice(0, 60),
    sample,
    exts: gl?.getSupportedExtensions?.()?.length,
    unmasked: {
      v: WEBGL_PARAMS.unmaskedVendor,
      r: WEBGL_PARAMS.unmaskedRenderer,
    },
  };
}

const chrome = await chromeMint();
const jsdom = await jsdomMint();
const diffs = [];
for (const e of ENUMS) {
  const a = JSON.stringify(chrome.sample?.[e]);
  const b = JSON.stringify(jsdom.sample?.[e]);
  if (a !== b)
    diffs.push({
      e,
      hex: "0x" + e.toString(16),
      c: chrome.sample?.[e],
      j: jsdom.sample?.[e],
    });
}
const callPs = {
  c: (chrome.calls || []).map((x) => x.p),
  j: (jsdom.calls || []).map((x) => x.p),
};
const out = {
  chrome: {
    tokLen: chrome.tokLen,
    AAAA: chrome.AAAA,
    bang: chrome.bang,
    calls: chrome.calls,
    exts: chrome.exts,
    unmasked: chrome.unmasked,
  },
  jsdom: {
    tokLen: jsdom.tokLen,
    AAAA: jsdom.AAAA,
    bang: jsdom.bang,
    calls: jsdom.calls,
    exts: jsdom.exts,
    unmasked: jsdom.unmasked,
  },
  diffs,
  callPs,
};
writeFileSync(S + "/gl_param_diff.json", JSON.stringify(out, null, 2));
console.log(
  JSON.stringify(
    {
      cTok: chrome.tokLen,
      cAAAA: chrome.AAAA,
      jTok: jsdom.tokLen,
      jAAAA: jsdom.AAAA,
      cCalls: chrome.calls?.length,
      jCalls: jsdom.calls?.length,
      cExts: chrome.exts,
      jExts: jsdom.exts,
      diffN: diffs.length,
      diffs: diffs.slice(0, 25),
      callPs,
    },
    null,
    2
  )
);
