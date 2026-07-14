/**
 * During jsdom mint, log every canvas/audio/webgl signal BotGuard actually touches.
 */
import { readFileSync, writeFileSync } from "node:fs";
import {
  CookieJar, resolveProxy, installProxy, jarFetch, absUrl,
} from "../src/httpJar.js";
import { extractBotguardPack, extractWizContext, mintBotguardToken } from "../src/botguardMint.js";
import { createFingerprintEnv, OPENAUTH } from "../src/env.js";
import { parseAccounts } from "../src/accountParser.js";

const SCRATCH =
  "C:/Users/93715/AppData/Local/Temp/grok-goal-67a1457cd9bc/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
installProxy(resolveProxy());
const jar = new CookieJar();
const authUrl = OPENAUTH.authorizeBase + "ma" + Math.random().toString(36).slice(2);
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
pack.pageUrl = pageUrl;
pack.email = acc.email;
pack.html = html;
pack.cookie = jar.header(pageUrl);

// Monkeypatch createFingerprintEnv path by patching after env is built inside mint —
// instead reimplement minimal mint with hooks.
const { window: w } = await createFingerprintEnv({
  url: pageUrl,
  html: html.replace(/<script\b([^>]*)\bsrc\s*=\s*(["'])[^"']*\2([^>]*)>\s*<\/script>/gi, ""),
});
const log = [];
const push = (o) => {
  if (log.length < 400) log.push(o);
};

// Hook canvas
const HC = w.HTMLCanvasElement.prototype;
const ogc = HC.getContext;
HC.getContext = function (type, ...a) {
  const ctx = ogc.call(this, type, ...a);
  push({ t: "getContext", type: String(type), w: this.width, h: this.height, ok: !!ctx });
  if (ctx && String(type).includes("2d") && !ctx.__hooked) {
    ctx.__hooked = true;
    const otd = this.toDataURL?.bind(this);
    const origTD = HC.toDataURL;
    // per-instance already on prototype
    for (const m of ["fillText", "strokeText", "fillRect", "getImageData", "measureText", "putImageData"]) {
      if (typeof ctx[m] === "function") {
        const om = ctx[m].bind(ctx);
        ctx[m] = function (...args) {
          const r = om(...args);
          push({
            t: "2d." + m,
            a0: typeof args[0] === "string" ? args[0].slice(0, 40) : args[0],
            ret:
              m === "measureText"
                ? { width: r?.width }
                : m === "getImageData"
                  ? { w: r?.width, h: r?.height, data0: r?.data?.[0], data1: r?.data?.[1], len: r?.data?.length }
                  : undefined,
          });
          return r;
        };
      }
    }
  }
  if (ctx && /webgl/i.test(String(type)) && !ctx.__hookedGl) {
    ctx.__hookedGl = true;
    const oge = ctx.getExtension?.bind(ctx);
    if (oge) {
      ctx.getExtension = function (n) {
        const r = oge(n);
        push({ t: "gl.getExtension", n, ok: !!r });
        return r;
      };
    }
    const ogp = ctx.getParameter?.bind(ctx);
    if (ogp) {
      ctx.getParameter = function (p) {
        const r = ogp(p);
        push({
          t: "gl.getParameter",
          p,
          r: r && r.length !== undefined ? Array.from(r).slice(0, 4) : r,
        });
        return r;
      };
    }
    for (const m of ["readPixels", "drawArrays", "drawElements", "clear", "shaderSource", "getShaderPrecisionFormat"]) {
      if (typeof ctx[m] === "function") {
        const om = ctx[m].bind(ctx);
        ctx[m] = function (...args) {
          push({ t: "gl." + m, n: args[0] });
          return om(...args);
        };
      }
    }
  }
  return ctx;
};
const otd = HC.toDataURL;
HC.toDataURL = function (...a) {
  const r = otd.apply(this, a);
  push({ t: "toDataURL", w: this.width, h: this.height, len: r?.length, head: r?.slice(0, 40) });
  return r;
};

// Audio
if (w.OfflineAudioContext) {
  const O = w.OfflineAudioContext;
  w.OfflineAudioContext = function (...args) {
    push({ t: "OfflineAudioContext", args });
    const ac = new O(...args);
    const osr = ac.startRendering?.bind(ac);
    if (osr) {
      ac.startRendering = async function () {
        push({ t: "audio.startRendering" });
        const buf = await osr();
        try {
          const ch = buf.getChannelData(0);
          let s = 0;
          for (let i = 0; i < Math.min(ch.length, 1000); i++) s += Math.abs(ch[i]);
          push({ t: "audio.sum", s, len: ch.length });
        } catch (e) {
          push({ t: "audio.err", e: e.message });
        }
        return buf;
      };
    }
    return ac;
  };
}

// fonts / measure via document
const of = w.document.fonts;
push({ t: "fonts", has: !!of, status: of?.status });

// eval interpreter and mint like botguardMint
if (pack.cookie) {
  for (const part of pack.cookie.split(";")) {
    const t = part.trim();
    if (t) try { w.document.cookie = t + "; path=/"; } catch {}
  }
}
let id = w.document.querySelector("#identifierId");
if (!id) {
  id = w.document.createElement("input");
  id.id = "identifierId";
  id.type = "text";
  w.document.body.appendChild(id);
}
id.value = acc.email;
id.setAttribute("data-initial-value", acc.email);
w.eval(pack.interpreter);
const bg = w.botguard;
const prog = pack.program;
const COLLECT_MS = 4000;
const token = await new Promise((resolve) => {
  let done = false;
  const t = setTimeout(() => { if (!done) resolve(null); }, 20000);
  try {
    let asyncSnap = null;
    const ret = bg.a(prog, (s) => { if (typeof s === "function") asyncSnap = s; }, true, undefined, () => {}, [[], []], "", false, [()=>{},()=>{},()=>{},()=>{}]);
    setTimeout(() => {
      if (typeof asyncSnap === "function") {
        asyncSnap((tok) => { if (!done) { done = true; clearTimeout(t); resolve(String(tok)); } }, [null,null,null,null]);
      }
      if (Array.isArray(ret) && typeof ret[0] === "function") {
        try {
          const s = ret[0](() => {});
          if (typeof s === "string" && s.startsWith("!") && !done) { done = true; clearTimeout(t); resolve(s); }
        } catch {}
      }
    }, COLLECT_MS);
  } catch (e) {
    push({ t: "err", e: e.message });
    resolve(null);
  }
});

const counts = {};
for (const e of log) counts[e.t] = (counts[e.t] || 0) + 1;
const out = {
  tokenLen: token?.length,
  bang: !!token?.startsWith("!"),
  head: token?.slice(0, 48),
  counts,
  sample: log.filter(e => /2d\.|toDataURL|audio|readPixels|draw|getImageData|measure/.test(e.t)).slice(0, 80),
  logN: log.length,
};
writeFileSync(SCRATCH + "/mint_signal_trace.json", JSON.stringify(out, null, 2));
console.log(JSON.stringify({ tokenLen: out.tokenLen, bang: out.bang, counts: out.counts, sampleN: out.sample.length }, null, 2));
