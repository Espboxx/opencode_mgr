/**
 * Mid-mint hook: find which host calls produce the AAAA / zero-run attestation
 * region (byte ~91–110) that chrome TL tokens have and jsdom often lacks.
 * Research only — not success path.
 */
import { readFileSync, writeFileSync } from "node:fs";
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
import {
  extractBotguardPack,
  extractWizContext,
  mintBotguardToken,
} from "../src/botguardMint.js";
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

function decodeBang(tok) {
  if (!tok?.startsWith("!")) return null;
  let b = tok.slice(1).replace(/-/g, "+").replace(/_/g, "/");
  while (b.length % 4) b += "=";
  return Buffer.from(b, "base64");
}

function analyze(tok) {
  const buf = decodeBang(tok);
  if (!buf) return { err: "decode" };
  const zeros = [];
  for (let i = 0; i < buf.length - 1; i++) {
    if (buf[i] === 0 && buf[i + 1] === 0) {
      let j = i;
      while (j < buf.length && buf[j] === 0) j++;
      zeros.push({
        at: i,
        run: j - i,
        next: buf.subarray(i, Math.min(i + 16, buf.length)).toString("hex"),
      });
      i = j;
    }
  }
  return {
    len: tok.length,
    bytes: buf.length,
    hasAAAA: tok.includes("AAAA"),
    aaaaAt: tok.indexOf("AAAA"),
    aaaaCtx: tok.includes("AAAA")
      ? tok.slice(Math.max(0, tok.indexOf("AAAA") - 12), tok.indexOf("AAAA") + 28)
      : null,
    zeros: zeros.slice(0, 12),
    region85: buf.subarray(85, Math.min(140, buf.length)).toString("hex"),
    headHex: buf.subarray(0, 48).toString("hex"),
  };
}

// ---- jsdom instrumented mint ----
const jar = new CookieJar();
const authUrl = OPENAUTH.authorizeBase + "ah" + Math.random().toString(36).slice(2);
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
const shell = html.replace(
  /<script\b([^>]*)\bsrc\s*=\s*(["'])[^"']*\2([^>]*)>\s*<\/script>/gi,
  ""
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

const hits = [];
const bump = (k, extra) => {
  if (hits.length < 800) hits.push(extra ? { k, ...extra } : k);
};

// Hook canvas pixel path — AAAA region often encodes canvas/audio digests
try {
  const HP = w.HTMLCanvasElement?.prototype;
  if (HP) {
    const ogc = HP.getContext;
    HP.getContext = function (type, ...a) {
      bump("getContext", { type: String(type) });
      const ctx = ogc.call(this, type, ...a);
      if (ctx && /2d/i.test(String(type))) {
        const otd = this.toDataURL?.bind(this);
        if (otd) {
          this.toDataURL = function (...x) {
            const u = otd(...x);
            bump("toDataURL", {
              w: this.width,
              h: this.height,
              len: u?.length,
              sum: u ? [...u].reduce((s, c) => s + c.charCodeAt(0), 0) : 0,
            });
            return u;
          };
        }
        if (typeof ctx.getImageData === "function") {
          const ogi = ctx.getImageData.bind(ctx);
          ctx.getImageData = function (x, y, ww, hh) {
            const d = ogi(x, y, ww, hh);
            let sum = 0;
            for (let i = 0; i < Math.min(d.data.length, 4000); i++) sum += d.data[i];
            bump("getImageData", {
              w: ww,
              h: hh,
              sum,
              n: d.data.length,
            });
            return d;
          };
        }
      }
      if (ctx && /webgl/i.test(String(type))) {
        const ogp = ctx.getParameter?.bind(ctx);
        if (ogp) {
          ctx.getParameter = function (p) {
            const v = ogp(p);
            if (p === 0x9245 || p === 0x9246 || p === 0x1f00 || p === 0x1f01)
              bump("gl.getParameter", { p, v: String(v).slice(0, 80) });
            return v;
          };
        }
        const orp = ctx.readPixels?.bind(ctx);
        if (orp) {
          ctx.readPixels = function (...a) {
            bump("gl.readPixels", { args: a.slice(0, 6).map(String) });
            return orp(...a);
          };
        }
      }
      return ctx;
    };
  }
} catch (e) {
  bump("canvasHookErr", { m: e.message });
}

// OfflineAudio
try {
  const OAC = w.OfflineAudioContext;
  if (OAC) {
    w.OfflineAudioContext = function (...a) {
      bump("OfflineAudioContext", { a: a.slice(0, 3) });
      const ctx = new OAC(...a);
      const ostart = ctx.startRendering?.bind(ctx);
      if (ostart) {
        ctx.startRendering = function () {
          bump("audio.startRendering");
          return ostart().then((buf) => {
            try {
              const ch = buf.getChannelData(0);
              let s = 0;
              for (let i = 0; i < Math.min(ch.length, 5000); i++) s += Math.abs(ch[i]);
              bump("audio.buf", { len: ch.length, absSum: s });
            } catch {}
            return buf;
          });
        };
      }
      return ctx;
    };
    w.OfflineAudioContext.prototype = OAC.prototype;
  }
} catch {}

// Error / stack during mint
try {
  const OE = w.Error;
  w.Error = function (...a) {
    const e = new OE(...a);
    if (hits.filter((h) => h === "Error" || h?.k === "Error").length < 20)
      bump("Error", { msg: String(a[0] || "").slice(0, 40), st: String(e.stack || "").slice(0, 120) });
    return e;
  };
  w.Error.prototype = OE.prototype;
  w.Error.captureStackTrace = OE.captureStackTrace;
  w.Error.stackTraceLimit = OE.stackTraceLimit;
} catch {}

// fonts / measureText already in canvas; hook matchMedia
try {
  const om = w.matchMedia?.bind(w);
  if (om) {
    w.matchMedia = function (q) {
      bump("matchMedia", { q: String(q).slice(0, 60) });
      return om(q);
    };
  }
} catch {}

// Worker
try {
  if (w.Worker) {
    const OW = w.Worker;
    w.Worker = function (...a) {
      bump("Worker", { url: String(a[0]).slice(0, 80) });
      return new OW(...a);
    };
  }
} catch {}

const el =
  w.document.querySelector("#identifierId") ||
  w.document.createElement("input");
if (!el.id) {
  el.id = "identifierId";
  w.document.body.appendChild(el);
}
el.value = acc.email;
el.setAttribute("data-initial-value", acc.email);

try {
  w.eval(pack.interpreter);
} catch (e) {
  console.log("interp fail", e.message);
  process.exit(2);
}
const bg = w.botguard;
if (!bg?.a) {
  console.log("no bg.a", bg && Object.keys(bg));
  process.exit(2);
}

const emptyFns = [() => {}, () => {}, () => {}, () => {}];
const token = await new Promise((resolve) => {
  const t = setTimeout(() => resolve(null), 18000);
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
      snap((tok) => {
        clearTimeout(t);
        resolve(String(tok));
      }, [null, null, null, null]);
    } else {
      clearTimeout(t);
      resolve(null);
    }
  }, 4000);
});

const jStruct = analyze(token);
const counts = {};
for (const h of hits) {
  const k = typeof h === "string" ? h : h.k;
  counts[k] = (counts[k] || 0) + 1;
}

let mi = null;
if (token?.startsWith("!")) {
  const miParams = buildMi613eParams({
    email: acc.email,
    bgToken: token,
    wiz,
  });
  const miUrl = batchUrl({
    rpcids: RPC.email,
    sourcePath: RPC.sourceIdentifier,
    fSid: wiz.fSid,
    bl: wiz.bl,
    dsh: wiz.dsh,
    hl: "zh-CN",
  });
  const miBody = batchBody(RPC.email, miParams, wiz.at);
  const miRes = await googleBatch(jar, {
    url: miUrl,
    dsh: wiz.dsh,
    body: miBody,
    referer: pageUrl,
  });
  mi = assertMiAcceptsToken(await miRes.text());
}

// chrome saved TL token structure for side-by-side
let chromeStruct = null;
try {
  const stack = JSON.parse(readFileSync(S + "/mint_stack_ab.json", "utf8"));
  chromeStruct = analyze(stack.chrome.token);
} catch {}

const out = {
  programHead: pack.program.slice(0, 40),
  prefix: pack.program.slice(0, 3),
  jsdom: jStruct,
  chromeSaved: chromeStruct,
  mi,
  counts,
  sample: hits.slice(0, 40),
  canvas: hits.filter((h) => h?.k === "toDataURL" || h?.k === "getImageData").slice(0, 10),
  gl: hits.filter((h) => String(h?.k || h).startsWith("gl")).slice(0, 10),
  audio: hits.filter((h) => String(h?.k || h).startsWith("audio") || h?.k === "OfflineAudioContext"),
};
writeFileSync(S + "/aaaa_mid_hook.json", JSON.stringify(out, null, 2));
console.log(JSON.stringify({
  jsdom: jStruct,
  mi,
  counts,
  canvas: out.canvas,
  gl: out.gl,
  audio: out.audio,
  chromeHasAAAA: chromeStruct?.hasAAAA,
  chromeZeros: chromeStruct?.zeros?.slice(0, 3),
}, null, 2));
process.exit(mi?.TL ? 0 : 3);
