/**
 * Canvas 2d ops during same-program mint: chrome cold vs jsdom.
 * Call-through getImageData/toDataURL/fillText — log sums only.
 */
import { readFileSync, writeFileSync } from "node:fs";
import puppeteer from "puppeteer";
import {
  CookieJar,
  resolveProxy,
  installProxy,
  jarFetch,
  absUrl,
  batchUrl,
  batchBody,
  googleBatch,
} from "../src/httpJar.js";
import { extractBotguardPack, extractWizContext } from "../src/botguardMint.js";
import {
  createFingerprintEnv,
  CHROME_UA,
  OPENAUTH,
  RPC,
} from "../src/env.js";
import {
  assertMiAcceptsToken,
  buildMi613eParams,
} from "../src/protocolLoginZero.js";
import { parseAccounts } from "../src/accountParser.js";

const S =
  "C:/Users/93715/AppData/Local/Temp/grok-goal-9fa9d0f211cd/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
installProxy(resolveProxy());

function r52(tok) {
  if (!tok?.startsWith("!")) return null;
  let b = tok.slice(1).replace(/-/g, "+").replace(/_/g, "/");
  while (b.length % 4) b += "=";
  const buf = Buffer.from(b, "base64");
  for (let i = 85; i < 130 && i < buf.length - 8; i++) {
    if (buf[i] === 0x52)
      return {
        next: buf.readUInt32BE(i + 1),
        prev: buf.readUInt32BE(i - 4),
        hasAAAA: tok.includes("AAAA"),
        len: tok.length,
        bodyHex: buf.subarray(i + 5, i + 37).toString("hex"),
        midHex: buf.subarray(5, 48).toString("hex"),
      };
  }
  return null;
}

async function mi(jar, tok, wiz, pageUrl) {
  if (!tok?.startsWith("!")) return { err: "no bang" };
  const p = buildMi613eParams({ email: acc.email, bgToken: tok, wiz });
  const url = batchUrl({
    rpcids: RPC.email,
    sourcePath: RPC.sourceIdentifier,
    fSid: wiz.fSid,
    bl: wiz.bl,
    dsh: wiz.dsh,
    hl: "zh-CN",
  });
  const body = batchBody(RPC.email, p, wiz.at);
  const res = await googleBatch(jar, {
    url,
    dsh: wiz.dsh,
    body,
    referer: pageUrl,
  });
  return { status: res.status, ...assertMiAcceptsToken(await res.text()) };
}

const jar = new CookieJar();
const authUrl =
  OPENAUTH.authorizeBase + "c2" + Math.random().toString(36).slice(2);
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
const pack = extractBotguardPack(html);
const wiz = extractWizContext(html, pageUrl);

const browser = await puppeteer.launch({
  headless: "new",
  args: [
    "--disable-blink-features=AutomationControlled",
    "--proxy-server=http://127.0.0.1:7897",
  ],
});
let cOut = null;
try {
  const page = await browser.newPage();
  await page.setUserAgent(CHROME_UA);
  await page.setViewport({ width: 1525, height: 904, deviceScaleFactor: 1.5 });
  const aurl =
    OPENAUTH.authorizeBase + "c2c" + Math.random().toString(36).slice(2);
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
  cOut = await page.evaluate(
    async (interp, program, email) => {
      const ops = [];
      const og = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (type, ...a) {
        const t = String(type || "");
        const ctx = og.call(this, type, ...a);
        if (ctx && /2d/i.test(t) && !ctx.__ops) {
          ctx.__ops = true;
          ops.push({ k: "getContext2d", w: this.width, h: this.height });
          for (const m of [
            "fillText",
            "strokeText",
            "fillRect",
            "strokeRect",
            "drawImage",
            "getImageData",
            "putImageData",
            "measureText",
            "toDataURL",
          ]) {
            if (m === "toDataURL") continue;
            if (typeof ctx[m] === "function") {
              const o = ctx[m].bind(ctx);
              ctx[m] = function (...args) {
                const r = o(...args);
                if (m === "getImageData") {
                  let sum = 0;
                  for (let i = 0; i < r.data.length; i++) sum += r.data[i];
                  ops.push({
                    k: m,
                    w: args[2],
                    h: args[3],
                    n: r.data.length,
                    sum,
                  });
                } else if (m === "measureText") {
                  ops.push({ k: m, text: String(args[0]).slice(0, 40), width: r.width });
                } else if (m === "fillText" || m === "strokeText") {
                  ops.push({
                    k: m,
                    text: String(args[0]).slice(0, 40),
                    x: args[1],
                    y: args[2],
                  });
                } else {
                  ops.push({ k: m, a: args.slice(0, 4).map(String) });
                }
                return r;
              };
            }
          }
          const otd = this.toDataURL?.bind(this);
          if (otd) {
            this.toDataURL = function (...x) {
              const u = otd(...x);
              ops.push({ k: "toDataURL", len: u.length, head: u.slice(0, 40) });
              return u;
            };
          }
        }
        if (ctx && /webgl/i.test(t) && !ctx.__gl) {
          ctx.__gl = true;
          ops.push({ k: "getContextWebgl", w: this.width, h: this.height });
        }
        return ctx;
      };
      try {
        delete window.botguard;
      } catch {
        window.botguard = undefined;
      }
      eval(interp);
      const bg = window.botguard;
      if (!bg?.a) return { err: "no a", ops };
      const el = document.querySelector("#identifierId");
      if (el) {
        el.value = email;
        el.setAttribute("data-initial-value", email);
      }
      const emptyFns = [() => {}, () => {}, () => {}, () => {}];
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
        }, 5500);
      });
      return { tok, keys: Object.keys(bg), ops, outer: [outerWidth, outerHeight] };
    },
    pack.interpreter,
    pack.program,
    acc.email
  );
} finally {
  await browser.close().catch(() => {});
}

// jsdom
const shell = html.replace(
  /<script\b([^>]*)\bsrc\s*=\s*(["'])([^"']*)\2([^>]*)>\s*<\/script>/gi,
  (full, pre, q, src, post) => {
    const attrs = String(pre) + String(post);
    if (/\bid\s*=\s*["']base-js["']/i.test(attrs)) return full;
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
    } catch {}
}
Object.defineProperty(w, "outerWidth", {
  configurable: true,
  get: () => 1898,
});
Object.defineProperty(w, "outerHeight", {
  configurable: true,
  get: () => 1058,
});

const jOps = [];
try {
  const HP = w.HTMLCanvasElement.prototype;
  const og = HP.getContext;
  HP.getContext = function (type, ...a) {
    const t = String(type || "");
    const ctx = og.call(this, type, ...a);
    if (ctx && /2d/i.test(t) && !ctx.__ops) {
      ctx.__ops = true;
      jOps.push({ k: "getContext2d", w: this.width, h: this.height });
      if (ctx.getImageData) {
        const o = ctx.getImageData.bind(ctx);
        ctx.getImageData = function (x, y, ww, hh, ...r) {
          const d = o(x, y, ww, hh, ...r);
          let sum = 0;
          for (let i = 0; i < d.data.length; i++) sum += d.data[i];
          jOps.push({ k: "getImageData", w: ww, h: hh, n: d.data.length, sum });
          return d;
        };
      }
      if (ctx.fillText) {
        const o = ctx.fillText.bind(ctx);
        ctx.fillText = function (text, x, y, ...r) {
          jOps.push({ k: "fillText", text: String(text).slice(0, 40), x, y });
          return o(text, x, y, ...r);
        };
      }
      if (ctx.measureText) {
        const o = ctx.measureText.bind(ctx);
        ctx.measureText = function (text) {
          const m = o(text);
          jOps.push({
            k: "measureText",
            text: String(text).slice(0, 40),
            width: m.width,
          });
          return m;
        };
      }
      const otd = this.toDataURL?.bind(this);
      if (otd) {
        this.toDataURL = function (...x) {
          const u = otd(...x);
          jOps.push({ k: "toDataURL", len: u.length, head: u.slice(0, 40) });
          return u;
        };
      }
    }
    if (ctx && /webgl/i.test(t))
      jOps.push({ k: "getContextWebgl", w: this.width, h: this.height });
    return ctx;
  };
} catch {}

w.eval(pack.interpreter);
const bg = w.botguard;
let el = w.document.querySelector("#identifierId");
if (!el) {
  el = w.document.createElement("input");
  el.id = "identifierId";
  el.type = "text";
  w.document.body.appendChild(el);
}
el.value = acc.email;
el.setAttribute("data-initial-value", acc.email);
const emptyFns = [() => {}, () => {}, () => {}, () => {}];
const jTok = await new Promise((resolve) => {
  const t = setTimeout(() => resolve(null), 16000);
  let snap = null;
  try {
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
      emptyFns
    );
  } catch (e) {
    clearTimeout(t);
    return resolve("ERR:" + e.message);
  }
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
  }, 5500);
});

const cR = r52(cOut?.tok);
const jR = r52(jTok);
const cMi = await mi(jar, cOut?.tok, wiz, pageUrl);
const jMi = await mi(jar, jTok, wiz, pageUrl);

const out = {
  programHead: pack.program.slice(0, 40),
  prefix: pack.program.slice(0, 4),
  chrome: {
    bang: !!cOut?.tok?.startsWith("!"),
    r52: cR,
    mi: cMi,
    ops: cOut?.ops,
    outer: cOut?.outer,
  },
  jsdom: {
    bang: !!jTok?.startsWith("!"),
    r52: jR,
    mi: jMi,
    ops: jOps,
  },
  sharedMid: cR?.midHex && jR?.midHex ? cR.midHex === jR.midHex : null,
};
writeFileSync(S + "/canvas2d_mint_ab.json", JSON.stringify(out, null, 2));
console.log(
  JSON.stringify(
    {
      chromeTL: cMi?.TL,
      jsdomTL: jMi?.TL,
      cNext: cR?.next,
      jNext: jR?.next,
      cOps: cOut?.ops,
      jOps,
      sharedMid: out.sharedMid,
    },
    null,
    2
  )
);
process.exit(jMi?.TL ? 0 : 3);
