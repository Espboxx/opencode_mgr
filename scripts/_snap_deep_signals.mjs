/**
 * During first asyncSnap only: log every host signal with values + call counts.
 * Focus on plugins/UA/canvas/audio/random/date/stack that snap_value_hook missed.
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
import {
  extractBotguardPack,
  extractWizContext,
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
  process.env.OPENCODE_SCRATCH ||
  "C:/Users/93715/AppData/Local/Temp/grok-goal-449fced5b757/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
installProxy(resolveProxy());
process.env.OPENCODE_BSC_LOAD_MS = "140";
process.env.OPENCODE_BLOCK_MID_IFRAME = "1";
process.env.OPENCODE_MINT_LAYOUT_EMIT = "0";
process.env.OPENCODE_MINT_HOST_PAD = "0";
process.env.OPENCODE_MINT_TIMER_PAD = "0";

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
      body: buf.subarray(i + 11, i + 11 + Math.min(40, next - 6)).toString("hex"),
      marker: buf.subarray(i + 5, i + 11).toString("hex"),
      AAAA: tok.includes("AAAA"),
      beforeR: buf.subarray(i - 16, i).toString("hex"),
      len: tok.length,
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

const HOOK = `
function installDeep(win) {
  const hits = [];
  let on = false;
  const log = (k, extra) => {
    if (!on || hits.length > 300) return;
    hits.push({ t: Date.now(), k, ...(extra || {}) });
  };
  // plugins enumeration
  try {
    const nav = win.navigator;
    const pd = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(nav), "plugins")
      || Object.getOwnPropertyDescriptor(nav, "plugins");
    if (pd?.get) {
      const g = pd.get;
      Object.defineProperty(nav, "plugins", {
        configurable: true, enumerable: true,
        get() {
          const v = g.call(this);
          if (on) {
            const names = [];
            try { for (let i=0;i<(v?.length||0);i++) names.push(v[i]?.name||""); } catch {}
            log("nav.plugins", { len: v?.length, names, toString: String(v) });
          }
          return v;
        }
      });
    }
  } catch {}
  try {
    const nav = win.navigator;
    const pd = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(nav), "mimeTypes")
      || Object.getOwnPropertyDescriptor(nav, "mimeTypes");
    if (pd?.get) {
      const g = pd.get;
      Object.defineProperty(nav, "mimeTypes", {
        configurable: true, enumerable: true,
        get() {
          const v = g.call(this);
          if (on) log("nav.mimeTypes", { len: v?.length, toString: String(v) });
          return v;
        }
      });
    }
  } catch {}
  // userAgent
  try {
    const nav = win.navigator;
    let p = nav, d = Object.getOwnPropertyDescriptor(p, "userAgent");
    while (!d && p) { p = Object.getPrototypeOf(p); d = p && Object.getOwnPropertyDescriptor(p, "userAgent"); }
    if (d?.get) {
      const g = d.get;
      Object.defineProperty(nav, "userAgent", {
        configurable: true, enumerable: true,
        get() {
          const v = g.call(this);
          if (on) log("nav.userAgent", { v: String(v).slice(0, 100) });
          return v;
        }
      });
    }
  } catch {}
  // Math.random / Date.now
  try {
    const om = win.Math.random;
    win.Math.random = function() {
      const v = om.call(this);
      if (on) log("Math.random", { v });
      return v;
    };
  } catch {}
  try {
    const od = win.Date.now;
    win.Date.now = function() {
      const v = od.call(this);
      if (on) log("Date.now", { v });
      return v;
    };
  } catch {}
  // Error stack / Function toString of natives
  try {
    const oes = win.Error.captureStackTrace;
  } catch {}
  try {
    const oft = win.Function.prototype.toString;
    win.Function.prototype.toString = function() {
      const s = oft.call(this);
      if (on && hits.length < 300) {
        log("Function.toString", { head: String(s).slice(0, 60), name: this?.name });
      }
      return s;
    };
  } catch {}
  // canvas
  try {
    const otd = win.HTMLCanvasElement.prototype.toDataURL;
    win.HTMLCanvasElement.prototype.toDataURL = function(...a) {
      const s = otd.apply(this, a);
      if (on) log("toDataURL", { len: s?.length, head: (s||"").slice(0, 48), w: this.width, h: this.height });
      return s;
    };
  } catch {}
  try {
    const og = win.HTMLCanvasElement.prototype.getContext;
    win.HTMLCanvasElement.prototype.getContext = function(type, ...a) {
      const ctx = og.call(this, type, ...a);
      if (on) log("getContext", { type: String(type), w: this.width, h: this.height });
      if (ctx && String(type).includes("webgl") && !ctx.__d) {
        ctx.__d = true;
        const op = ctx.getParameter?.bind(ctx);
        if (op) ctx.getParameter = function(p) {
          const v = op(p);
          if (on) log("gl.param", { p, v: v==null?null: typeof v==="string"?v.slice(0,70): typeof v==="number"?v: String(v).slice(0,30) });
          return v;
        };
        const orp = ctx.readPixels?.bind(ctx);
        if (orp) ctx.readPixels = function(...args) {
          const r = orp(...args);
          if (on) {
            try {
              const px = args[6];
              if (px?.length) log("readPixels", { n: px.length, head: Array.from(px).slice(0, 12) });
            } catch {}
          }
          return r;
        };
      }
      if (ctx && type === "2d" && !ctx.__d2) {
        ctx.__d2 = true;
        for (const m of ["fillText", "measureText", "getImageData", "fillRect", "fill"]) {
          if (typeof ctx[m] === "function") {
            const om = ctx[m].bind(ctx);
            ctx[m] = function(...x) {
              if (on) log("2d."+m, { a0: typeof x[0]==="string"?x[0].slice(0,30):typeof x[0] });
              return om(...x);
            };
          }
        }
      }
      return ctx;
    };
  } catch {}
  // audio
  try {
    const AC = win.AudioContext || win.webkitAudioContext;
    if (AC) {
      const o = AC.prototype.createOscillator;
      if (o) AC.prototype.createOscillator = function(...a) {
        if (on) log("audio.createOscillator", {});
        return o.apply(this, a);
      };
    }
  } catch {}
  // gBCR already known - still log counts
  try {
    const og = win.Element.prototype.getBoundingClientRect;
    win.Element.prototype.getBoundingClientRect = function() {
      const r = og.call(this);
      if (on) log("gBCR", {
        tag: String(this.tagName||"").toLowerCase(),
        text: String(this.textContent||"").slice(0,12),
        code: (this.textContent||"").codePointAt?.(0),
        w: r.width, h: r.height, connected: this.isConnected
      });
      return r;
    };
  } catch {}
  // createElement during snap
  try {
    const oce = win.document.createElement.bind(win.document);
    win.document.createElement = function(tag, ...a) {
      const el = oce(tag, ...a);
      if (on) log("create", { tag: String(tag).toLowerCase() });
      return el;
    };
  } catch {}
  return {
    setOn(v) { on = !!v; },
    hits,
  };
}
`;

const jar = new CookieJar();
const auth =
  OPENAUTH.authorizeBase + "ds" + Math.random().toString(36).slice(2);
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
const wiz = extractWizContext(html, pageUrl);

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
    OPENAUTH.authorizeBase + "dsc" + Math.random().toString(36).slice(2);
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
    async (interp, program, email, hookSrc) => {
      eval(hookSrc);
      const h = installDeep(window);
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
            h.setOn(true);
            asyncSnap((s) => {
              if (typeof s === "string" && s.startsWith("!")) tok = s;
              h.setOn(false);
              clearTimeout(to);
              resolve();
            }, [null, null, null, null]);
          } catch {
            h.setOn(false);
            clearTimeout(to);
            resolve();
          }
        });
      }
      const counts = {};
      for (const x of h.hits) counts[x.k] = (counts[x.k] || 0) + 1;
      return { tok, counts, hits: h.hits.slice(0, 200) };
    },
    pack.interpreter,
    pack.program,
    acc.email,
    HOOK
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
for (const part of (jar.header(pageUrl) || "").split(";")) {
  const t = part.trim();
  if (t)
    try {
      window.document.cookie = t + "; path=/";
    } catch {
      /* ignore */
    }
}

// install hooks in jsdom (HOOK defines installDeep)
const h = new Function(HOOK + "\nreturn installDeep;")()(window);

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
      h.setOn(true);
      asyncSnap((s) => {
        if (typeof s === "string" && s.startsWith("!")) jTok = s;
        h.setOn(false);
        clearTimeout(to);
        resolve();
      }, [null, null, null, null]);
    } catch {
      h.setOn(false);
      clearTimeout(to);
      resolve();
    }
  });
}

const jCounts = {};
for (const x of h.hits) jCounts[x.k] = (jCounts[x.k] || 0) + 1;

const cTok = chromeOut?.tok;
const out = {
  programHead: pack.program.slice(0, 40),
  chrome: {
    mi: cTok ? await mi(jar, cTok, wiz, pageUrl) : null,
    r52: r52(cTok),
    counts: chromeOut?.counts,
    hits: chromeOut?.hits,
  },
  jsdom: {
    mi: jTok ? await mi(jar, jTok, wiz, pageUrl) : null,
    r52: r52(jTok),
    counts: jCounts,
    hits: h.hits.slice(0, 200),
    fCalls,
  },
};

// delta counts
const allKeys = new Set([
  ...Object.keys(out.chrome.counts || {}),
  ...Object.keys(out.jsdom.counts || {}),
]);
const delta = {};
for (const k of allKeys) {
  const c = out.chrome.counts?.[k] || 0;
  const j = out.jsdom.counts?.[k] || 0;
  if (c !== j) delta[k] = { chrome: c, jsdom: j, d: j - c };
}

out.delta = delta;
writeFileSync(S + "/snap_deep_signals.json", JSON.stringify(out, null, 2));
console.log(
  JSON.stringify(
    {
      chrome: {
        TL: out.chrome.mi?.TL,
        r52: out.chrome.r52,
        counts: out.chrome.counts,
      },
      jsdom: {
        TL: out.jsdom.mi?.TL,
        r52: out.jsdom.r52,
        counts: out.jsdom.counts,
      },
      delta,
      chromeSample: (out.chrome.hits || []).slice(0, 30),
      jsdomSample: (out.jsdom.hits || []).slice(0, 30),
    },
    null,
    2
  )
);
