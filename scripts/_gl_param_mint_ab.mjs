/**
 * Full WebGL getParameter dump during same-program mint (chrome cold vs jsdom).
 * Call-through only. path_c body residual after bscframe/size parity.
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

// Common GL enums BG / fingerprinters read
const PNAMES = [
  0x1f00, 0x1f01, 0x1f02, // VENDOR RENDERER VERSION
  0x8b8c, // SHADING_LANGUAGE_VERSION
  0x9245, 0x9246, // UNMASKED_VENDOR / RENDERER
  0x0d33, // MAX_TEXTURE_SIZE
  0x851c, // MAX_CUBE_MAP_TEXTURE_SIZE
  0x8869, // MAX_VERTEX_ATTRIBS
  0x8dfb, // MAX_VERTEX_UNIFORM_VECTORS
  0x8dfd, // MAX_VARYING_VECTORS
  0x8dfc, // MAX_FRAGMENT_UNIFORM_VECTORS
  0x8b4d, // MAX_VERTEX_TEXTURE_IMAGE_UNITS
  0x8872, // MAX_TEXTURE_IMAGE_UNITS
  0x8b4c, // MAX_COMBINED_TEXTURE_IMAGE_UNITS
  0x0d3a, // MAX_RENDERBUFFER_SIZE
  0x846e, // ALIASED_LINE_WIDTH_RANGE
  0x846d, // ALIASED_POINT_SIZE_RANGE
  0x0b44, // CULL_FACE
  0x0b71, // DEPTH_TEST
  0x0c11, // SCISSOR_TEST
  0x0be2, // BLEND
  0x0b90, // STENCIL_TEST
  0x0ba2, // VIEWPORT
  0x0c10, // SCISSOR_BOX
  0x0d05, // MAX_VIEWPORT_DIMS
  0x8463, // RED_BITS ... often read as group
  0x8464,
  0x8465,
  0x8466,
  0x0d56, // DEPTH_BITS
  0x0d57, // STENCIL_BITS
];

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

function installGlDump(win, log) {
  try {
    const HP = win.HTMLCanvasElement?.prototype;
    if (!HP?.getContext) return;
    const og = HP.getContext;
    HP.getContext = function (type, ...a) {
      const ctx = og.call(this, type, ...a);
      if (ctx && /webgl/i.test(String(type || "")) && !ctx.__glDump) {
        ctx.__glDump = true;
        log.contexts.push({ t: String(type), w: this.width, h: this.height });
        const op = ctx.getParameter?.bind(ctx);
        if (op) {
          ctx.getParameter = function (p) {
            const v = op(p);
            if (log.params.length < 80) {
              let vs;
              if (v && typeof v === "object" && v.length != null) {
                vs = Array.from(v).slice(0, 8);
              } else {
                vs = v;
              }
              log.params.push({ p, v: vs });
            }
            return v;
          };
        }
        // after getContext, actively sample common params once (BG may only read 0x9246)
        try {
          const ext = ctx.getExtension?.("WEBGL_debug_renderer_info");
          log.extDebug = !!ext;
          for (const p of PNAMES) {
            try {
              const v = ctx.getParameter(p);
              let vs;
              if (v && typeof v === "object" && v.length != null)
                vs = Array.from(v).slice(0, 8);
              else vs = v;
              log.sample[String(p)] = vs;
            } catch (e) {
              log.sample[String(p)] = "err:" + e.message;
            }
          }
        } catch (e) {
          log.sampleErr = e.message;
        }
      }
      return ctx;
    };
  } catch (e) {
    log.err = e.message;
  }
}

const jar = new CookieJar();
const authUrl =
  OPENAUTH.authorizeBase + "gp" + Math.random().toString(36).slice(2);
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

// chrome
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
    OPENAUTH.authorizeBase + "gpc" + Math.random().toString(36).slice(2);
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
    async (interp, program, email, pnames) => {
      const log = { contexts: [], params: [], sample: {}, extDebug: null };
      const og = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (type, ...a) {
        const ctx = og.call(this, type, ...a);
        if (ctx && /webgl/i.test(String(type || "")) && !ctx.__glDump) {
          ctx.__glDump = true;
          log.contexts.push({ t: String(type), w: this.width, h: this.height });
          const op = ctx.getParameter?.bind(ctx);
          if (op) {
            ctx.getParameter = function (p) {
              const v = op(p);
              if (log.params.length < 80) {
                let vs;
                if (v && typeof v === "object" && v.length != null)
                  vs = Array.from(v).slice(0, 8);
                else vs = v;
                log.params.push({ p, v: vs });
              }
              return v;
            };
          }
          try {
            const ext = ctx.getExtension?.("WEBGL_debug_renderer_info");
            log.extDebug = !!ext;
            for (const p of pnames) {
              try {
                const v = ctx.getParameter(p);
                let vs;
                if (v && typeof v === "object" && v.length != null)
                  vs = Array.from(v).slice(0, 8);
                else vs = v;
                log.sample[String(p)] = vs;
              } catch (e) {
                log.sample[String(p)] = "err:" + e.message;
              }
            }
          } catch (e) {
            log.sampleErr = e.message;
          }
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
        }, 5500);
      });
      return { tok, keys: Object.keys(bg), log, outer: [outerWidth, outerHeight] };
    },
    pack.interpreter,
    pack.program,
    acc.email,
    PNAMES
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
const jLog = { contexts: [], params: [], sample: {}, extDebug: null };
installGlDump(w, jLog);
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

// diff samples
const cSample = cOut?.log?.sample || {};
const jSample = jLog.sample || {};
const diffs = [];
for (const k of new Set([...Object.keys(cSample), ...Object.keys(jSample)])) {
  const a = JSON.stringify(cSample[k]);
  const b = JSON.stringify(jSample[k]);
  if (a !== b) diffs.push({ p: k, chrome: cSample[k], jsdom: jSample[k] });
}

const out = {
  programHead: pack.program.slice(0, 40),
  prefix: pack.program.slice(0, 4),
  chrome: {
    bang: !!cOut?.tok?.startsWith("!"),
    r52: cR,
    mi: cMi,
    log: cOut?.log,
    outer: cOut?.outer,
  },
  jsdom: {
    bang: !!jTok?.startsWith("!"),
    r52: jR,
    mi: jMi,
    log: jLog,
  },
  paramDiffs: diffs,
  sharedMid: cR?.midHex && jR?.midHex ? cR.midHex === jR.midHex : null,
};
writeFileSync(S + "/gl_param_mint_ab.json", JSON.stringify(out, null, 2));
console.log(
  JSON.stringify(
    {
      chromeTL: cMi?.TL,
      jsdomTL: jMi?.TL,
      cNext: cR?.next,
      jNext: jR?.next,
      cParamsLive: cOut?.log?.params,
      jParamsLive: jLog.params,
      diffN: diffs.length,
      diffs: diffs.slice(0, 30),
      sharedMid: out.sharedMid,
    },
    null,
    2
  )
);
process.exit(jMi?.TL ? 0 : 3);
