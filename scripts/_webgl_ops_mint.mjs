/**
 * Call-through WebGL op log during same-program mint (chrome TL vs jsdom).
 * Only wraps getContext/getParameter/readPixels/shaderSource — returns real results.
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
  "C:/Users/93715/AppData/Local/Temp/grok-goal-01f64fa3363a/implementer";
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
        at: i,
        prev: buf.readUInt32BE(i - 4),
        next: buf.readUInt32BE(i + 1),
        hasAAAA: tok.includes("AAAA"),
        len: tok.length,
        bodyHex: buf
          .subarray(i + 5, Math.min(i + 45, buf.length))
          .toString("hex"),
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

function installGlLog(win) {
  const log = { ops: [], params: [], shaders: [], readPixels: [] };
  try {
    const HP = win.HTMLCanvasElement?.prototype;
    if (!HP?.getContext) return log;
    const og = HP.getContext;
    HP.getContext = function (type, ...a) {
      const t = String(type || "");
      const ctx = og.call(this, type, ...a);
      if (ctx && /webgl/i.test(t) && !ctx.__fpGlLogged) {
        ctx.__fpGlLogged = true;
        log.ops.push({ k: "getContext", t, w: this.width, h: this.height });
        const wrap = (name, handler) => {
          if (typeof ctx[name] !== "function") return;
          const o = ctx[name].bind(ctx);
          ctx[name] = function (...args) {
            const r = o(...args);
            try {
              handler(args, r);
            } catch {}
            return r;
          };
        };
        wrap("getParameter", (args, r) => {
          if (log.params.length < 40)
            log.params.push({
              p: args[0],
              v:
                typeof r === "string"
                  ? r.slice(0, 100)
                  : r && r.length != null
                    ? "arr" + r.length
                    : String(r).slice(0, 40),
            });
        });
        wrap("getExtension", (args, r) => {
          if (log.ops.length < 80)
            log.ops.push({ k: "getExtension", name: String(args[0]), ok: !!r });
        });
        wrap("shaderSource", (args) => {
          if (log.shaders.length < 10)
            log.shaders.push({
              len: String(args[1] || "").length,
              head: String(args[1] || "").slice(0, 80),
            });
        });
        wrap("readPixels", (args) => {
          if (log.readPixels.length < 10)
            log.readPixels.push({
              a: args.slice(0, 6).map(String),
            });
        });
        wrap("getShaderPrecisionFormat", (args, r) => {
          if (log.ops.length < 100)
            log.ops.push({
              k: "getShaderPrecisionFormat",
              a: args.slice(0, 2),
              rangeMin: r?.rangeMin,
              rangeMax: r?.rangeMax,
              precision: r?.precision,
            });
        });
        wrap("getSupportedExtensions", (args, r) => {
          log.ops.push({
            k: "getSupportedExtensions",
            n: Array.isArray(r) ? r.length : -1,
          });
        });
      }
      return ctx;
    };
  } catch (e) {
    log.err = e.message;
  }
  return log;
}

const jar = new CookieJar();
const authUrl =
  OPENAUTH.authorizeBase + "gl" + Math.random().toString(36).slice(2);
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
Object.defineProperty(w, "outerHeight", {
  configurable: true,
  get: () => 2058,
});
Object.defineProperty(w, "outerWidth", {
  configurable: true,
  get: () => 1898,
});
const jLog = installGlLog(w);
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
  }, 6000);
});
const jR = r52(jTok);
const jMi = await mi(jar, jTok, wiz, pageUrl);

// chrome - NO Date wrap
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
    OPENAUTH.authorizeBase + "glc" + Math.random().toString(36).slice(2);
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
      const log = { ops: [], params: [], shaders: [], readPixels: [] };
      const og = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (type, ...a) {
        const t = String(type || "");
        const ctx = og.call(this, type, ...a);
        if (ctx && /webgl/i.test(t) && !ctx.__fpGlLogged) {
          ctx.__fpGlLogged = true;
          log.ops.push({ k: "getContext", t, w: this.width, h: this.height });
          const wrap = (name, handler) => {
            if (typeof ctx[name] !== "function") return;
            const o = ctx[name].bind(ctx);
            ctx[name] = function (...args) {
              const r = o(...args);
              try {
                handler(args, r);
              } catch {}
              return r;
            };
          };
          wrap("getParameter", (args, r) => {
            if (log.params.length < 40)
              log.params.push({
                p: args[0],
                v:
                  typeof r === "string"
                    ? r.slice(0, 100)
                    : r && r.length != null
                      ? "arr" + r.length
                      : String(r).slice(0, 40),
              });
          });
          wrap("getExtension", (args, r) => {
            if (log.ops.length < 80)
              log.ops.push({
                k: "getExtension",
                name: String(args[0]),
                ok: !!r,
              });
          });
          wrap("shaderSource", (args) => {
            if (log.shaders.length < 10)
              log.shaders.push({
                len: String(args[1] || "").length,
                head: String(args[1] || "").slice(0, 80),
              });
          });
          wrap("readPixels", (args) => {
            if (log.readPixels.length < 10)
              log.readPixels.push({ a: args.slice(0, 6).map(String) });
          });
          wrap("getShaderPrecisionFormat", (args, r) => {
            if (log.ops.length < 100)
              log.ops.push({
                k: "getShaderPrecisionFormat",
                a: args.slice(0, 2),
                rangeMin: r?.rangeMin,
                rangeMax: r?.rangeMax,
                precision: r?.precision,
              });
          });
          wrap("getSupportedExtensions", (args, r) => {
            log.ops.push({
              k: "getSupportedExtensions",
              n: Array.isArray(r) ? r.length : -1,
            });
          });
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
      if (!bg?.a) return { err: "no a", log };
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
        }, 6000);
      });
      return { tok, keys: Object.keys(bg), log };
    },
    pack.interpreter,
    pack.program,
    acc.email
  );
} finally {
  await browser.close().catch(() => {});
}

const cR = r52(cOut?.tok);
const cMi = await mi(jar, cOut?.tok, wiz, pageUrl);

const out = {
  programHead: pack.program.slice(0, 40),
  prefix: pack.program.slice(0, 4),
  jsdom: {
    bang: !!jTok?.startsWith("!"),
    r52: jR,
    mi: jMi,
    log: jLog,
  },
  chrome: {
    bang: !!cOut?.tok?.startsWith("!"),
    r52: cR,
    mi: cMi,
    log: cOut?.log,
    keys: cOut?.keys,
  },
  sharedMid: jR?.midHex && cR?.midHex ? jR.midHex === cR.midHex : null,
};
writeFileSync(S + "/webgl_ops_mint.json", JSON.stringify(out, null, 2));
console.log(
  JSON.stringify(
    {
      jTL: jMi?.TL,
      cTL: cMi?.TL,
      jBang: !!jTok?.startsWith("!"),
      cBang: !!cOut?.tok?.startsWith("!"),
      jNext: jR?.next,
      cNext: cR?.next,
      jOps: jLog.ops,
      cOps: cOut?.log?.ops,
      jParams: jLog.params,
      cParams: cOut?.log?.params,
      jShaders: jLog.shaders,
      cShaders: cOut?.log?.shaders,
      jRP: jLog.readPixels,
      cRP: cOut?.log?.readPixels,
    },
    null,
    2
  )
);
process.exit(jMi?.TL ? 0 : 3);
