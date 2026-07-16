/**
 * Same-program chrome TL vs jsdom: deep host API read log during mint.
 * Goal: find which host signals enter 0x52 body after shared midHex.
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import puppeteer from "puppeteer-core";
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
  process.env.OPENCODE_SCRATCH ||
  "C:/Users/93715/AppData/Local/Temp/grok-goal-449fced5b757/implementer";
const CHROME =
  process.env.CHROME_PATH ||
  "C:/Program Files/Google/Chrome/Application/chrome.exe";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
process.env.OPENCODE_BSC_BLANK_FAIL = "0";
installProxy(resolveProxy());

function analyze(tok) {
  if (!tok?.startsWith("!")) return { err: "no bang" };
  let b = tok.slice(1).replace(/-/g, "+").replace(/_/g, "/");
  while (b.length % 4) b += "=";
  const buf = Buffer.from(b, "base64");
  for (let i = 85; i < 130 && i < buf.length - 8; i++) {
    if (buf[i] === 0x52) {
      return {
        len: tok.length,
        bytes: buf.length,
        hasAAAA: tok.includes("AAAA"),
        r52: {
          at: i,
          prev: buf.readUInt32BE(i - 4),
          next: buf.readUInt32BE(i + 1),
          bodyHex: buf.subarray(i + 5, Math.min(i + 80, buf.length)).toString("hex"),
          midHex: buf.subarray(5, 48).toString("hex"),
          fullBody: buf.subarray(i + 5).toString("hex"),
        },
      };
    }
  }
  return { len: tok.length, hasAAAA: tok?.includes("AAAA") };
}

async function mi(jar, tok, wiz, pageUrl) {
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

const instrumentSrc = `
async function mintDeep(interp, program, email) {
  const counts = Object.create(null);
  const bump = (k) => { counts[k] = (counts[k]||0)+1; };
  const wrapGet = (obj, key, label) => {
    try {
      const d = Object.getOwnPropertyDescriptor(obj, key);
      if (!d?.get) return false;
      const g = d.get;
      Object.defineProperty(obj, key, {
        configurable: true, enumerable: d.enumerable,
        get: function(){ bump(label||key); return g.call(this); }
      });
      return true;
    } catch { return false; }
  };
  const wrapFn = (obj, key, label) => {
    try {
      const o = obj[key];
      if (typeof o !== 'function' || o.__fpB) return false;
      const w = function(...a){ bump(label||key); return o.apply(this,a); };
      w.__fpB = true;
      obj[key] = w;
      return true;
    } catch { return false; }
  };

  // Window dims
  for (const k of ['devicePixelRatio','innerWidth','innerHeight','outerWidth','outerHeight','screenX','screenY']) {
    wrapGet(window, k, 'win.'+k);
    try { wrapGet(Window.prototype, k, 'win.'+k); } catch {}
  }
  if (typeof Screen !== 'undefined') {
    for (const k of ['width','height','availWidth','availHeight','colorDepth','pixelDepth','availLeft','availTop']) {
      wrapGet(Screen.prototype, k, 'screen.'+k);
      try {
        const d = Object.getOwnPropertyDescriptor(screen, k);
        if (d?.get) {
          const g = d.get.bind(screen);
          Object.defineProperty(screen, k, { configurable:true, enumerable:true, get(){ bump('screen.'+k); return g(); }});
        }
      } catch {}
    }
  }
  try {
    if (visualViewport) {
      const p = Object.getPrototypeOf(visualViewport);
      for (const k of ['scale','width','height','offsetLeft','offsetTop','pageLeft','pageTop']) {
        wrapGet(p, k, 'vv.'+k);
        wrapGet(visualViewport, k, 'vv.'+k);
      }
    }
  } catch {}

  const OD = Date.now.bind(Date);
  Date.now = function now(){ bump('Date.now'); return OD(); };
  const MR = Math.random.bind(Math);
  Math.random = function random(){ bump('Math.random'); return MR(); };
  try {
    const OP = performance.now.bind(performance);
    performance.now = function now(){ bump('performance.now'); return OP(); };
  } catch {}
  try {
    const OGE = performance.getEntriesByType?.bind(performance);
    if (OGE) performance.getEntriesByType = function(t){ bump('getEntriesByType.'+t); return OGE(t); };
  } catch {}
  try {
    const OGE2 = performance.getEntries?.bind(performance);
    if (OGE2) performance.getEntries = function(){ bump('getEntries'); return OGE2(); };
  } catch {}

  // Error stack reads
  try {
    const desc = Object.getOwnPropertyDescriptor(Error.prototype, 'stack') ||
      Object.getOwnPropertyDescriptor(Object.getPrototypeOf(new Error()), 'stack');
    // sample via throwing
  } catch {}

  // canvas / gl / audio
  try {
    const og = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function(type, ...a) {
      bump('getContext.'+String(type));
      const ctx = og.call(this, type, ...a);
      if (ctx && /webgl/i.test(String(type)) && !ctx.__fpB) {
        ctx.__fpB = true;
        if (ctx.getParameter) {
          const op = ctx.getParameter.bind(ctx);
          ctx.getParameter = function(p){ bump('gl.getParameter'); return op(p); };
        }
        if (ctx.getExtension) {
          const oe = ctx.getExtension.bind(ctx);
          ctx.getExtension = function(n){ bump('gl.getExtension.'+n); return oe(n); };
        }
        if (ctx.getSupportedExtensions) {
          const os = ctx.getSupportedExtensions.bind(ctx);
          ctx.getSupportedExtensions = function(){ bump('gl.getSupportedExtensions'); return os(); };
        }
        if (ctx.getShaderPrecisionFormat) {
          const os = ctx.getShaderPrecisionFormat.bind(ctx);
          ctx.getShaderPrecisionFormat = function(...x){ bump('gl.getShaderPrecisionFormat'); return os(...x); };
        }
      }
      if (ctx && /2d/i.test(String(type)) && !ctx.__fp2) {
        ctx.__fp2 = true;
        for (const m of ['getImageData','measureText','fillText','toDataURL']) {
          if (typeof ctx[m] === 'function') {
            const o = ctx[m].bind(ctx);
            ctx[m] = function(...x){ bump('2d.'+m); return o(...x); };
          }
        }
      }
      return ctx;
    };
  } catch {}
  try {
    const ot = HTMLCanvasElement.prototype.toDataURL;
    HTMLCanvasElement.prototype.toDataURL = function(...a){ bump('canvas.toDataURL'); return ot.apply(this,a); };
  } catch {}

  // navigator surfaces
  try {
    for (const k of ['userAgent','platform','language','languages','hardwareConcurrency','deviceMemory','maxTouchPoints','webdriver','plugins','mimeTypes','cookieEnabled','doNotTrack','vendor','appVersion']) {
      wrapGet(navigator, k, 'nav.'+k);
      try { wrapGet(Navigator.prototype, k, 'nav.'+k); } catch {}
    }
  } catch {}
  try {
    wrapFn(navigator, 'getBattery', 'nav.getBattery');
    wrapFn(navigator, 'getGamepads', 'nav.getGamepads');
  } catch {}

  // document
  try {
    wrapFn(document, 'hasFocus', 'doc.hasFocus');
    wrapGet(document, 'hidden', 'doc.hidden');
    wrapGet(document, 'visibilityState', 'doc.visibilityState');
    wrapGet(document, 'readyState', 'doc.readyState');
    wrapFn(document, 'getElementsByTagName', 'doc.getElementsByTagName');
    wrapFn(document, 'querySelector', 'doc.querySelector');
    wrapFn(document, 'querySelectorAll', 'doc.querySelectorAll');
  } catch {}

  // crypto
  try {
    if (crypto?.getRandomValues) {
      const o = crypto.getRandomValues.bind(crypto);
      crypto.getRandomValues = function(a){ bump('crypto.getRandomValues'); return o(a); };
    }
  } catch {}

  // workers
  try {
    const OW = window.Worker;
    if (OW) window.Worker = function(...a){ bump('Worker'); return new OW(...a); };
  } catch {}
  try {
    const OS = window.SharedWorker;
    if (OS) window.SharedWorker = function(...a){ bump('SharedWorker'); return new OS(...a); };
  } catch {}

  // iframe contentWindow access
  try {
    const d = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, 'contentWindow');
    if (d?.get) {
      const g = d.get;
      Object.defineProperty(HTMLIFrameElement.prototype, 'contentWindow', {
        configurable: true, enumerable: true,
        get: function(){ bump('iframe.contentWindow'); return g.call(this); }
      });
    }
  } catch {}

  // createElement tags
  const tags = {};
  const oce = document.createElement.bind(document);
  document.createElement = function(tag, ...rest) {
    const t = String(tag).toLowerCase();
    tags[t] = (tags[t]||0)+1;
    bump('createElement.'+t);
    return oce(tag, ...rest);
  };

  // timers
  const stVals = [];
  try {
    const oST = setTimeout.bind(window);
    window.setTimeout = function(cb, ms, ...r) {
      if (stVals.length < 15) stVals.push(ms);
      bump('setTimeout.'+String(ms));
      return oST(cb, ms, ...r);
    };
  } catch {}
  try {
    const oRAF = requestAnimationFrame.bind(window);
    window.requestAnimationFrame = function(cb){ bump('rAF'); return oRAF(cb); };
  } catch {}
  try {
    if (typeof requestIdleCallback === 'function') {
      const o = requestIdleCallback.bind(window);
      window.requestIdleCallback = function(cb, opts){ bump('rIC'); return o(cb, opts); };
    }
  } catch {}

  // OfflineAudio
  try {
    if (window.OfflineAudioContext) {
      const R = window.OfflineAudioContext;
      window.OfflineAudioContext = function(...a){ bump('OfflineAudioContext'); return new R(...a); };
      window.OfflineAudioContext.prototype = R.prototype;
    }
  } catch {}

  // Function toString / Error stack sampling via BG
  try {
    const OF = Function.prototype.toString;
    Function.prototype.toString = function(){
      bump('Function.toString');
      return OF.call(this);
    };
  } catch {}

  // clear pre-mint
  for (const k of Object.keys(counts)) delete counts[k];
  for (const k of Object.keys(tags)) delete tags[k];
  stVals.length = 0;

  eval(interp);
  const bg = window.botguard;
  if (!bg?.a) return { err: 'no a', counts };
  const el = document.querySelector('#identifierId');
  if (el) { el.value = email; el.setAttribute('data-initial-value', email); }

  for (const k of Object.keys(counts)) delete counts[k];
  for (const k of Object.keys(tags)) delete tags[k];
  stVals.length = 0;

  const emptyFns = [()=>{},()=>{},()=>{},()=>{}];
  const tok = await new Promise((resolve) => {
    const t = setTimeout(() => resolve(null), 16000);
    let snap = null;
    bg.a(program, (s)=>{ snap=s; }, true, undefined, ()=>{}, [[],[]], '', false, emptyFns);
    setTimeout(() => {
      if (typeof snap === 'function') {
        snap((t2)=>{ clearTimeout(t); resolve(String(t2)); }, [null,null,null,null]);
      } else { clearTimeout(t); resolve(null); }
    }, 5500);
  });

  return {
    tok,
    counts,
    tags,
    stVals,
    outer: [outerWidth, outerHeight, innerWidth, innerHeight],
    dpr: devicePixelRatio,
    keys: Object.keys(bg||{}),
  };
}
`;

const jar = new CookieJar();
const authUrl =
  OPENAUTH.authorizeBase + "bhr" + Math.random().toString(36).slice(2);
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
  executablePath: CHROME,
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
    OPENAUTH.authorizeBase + "bhrc" + Math.random().toString(36).slice(2);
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
    await new Promise((rr) => setTimeout(rr, 300));
  }
  cOut = await page.evaluate(
    new Function(
      "interp",
      "program",
      "email",
      instrumentSrc + "\nreturn mintDeep(interp, program, email);"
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
const co = cOut?.outer || [1898, 2058, 1525, 904];
Object.defineProperty(w, "outerWidth", {
  configurable: true,
  get: () => co[0],
});
Object.defineProperty(w, "outerHeight", {
  configurable: true,
  get: () => co[1],
});
Object.defineProperty(w, "innerWidth", {
  configurable: true,
  get: () => co[2] ?? 1525,
});
Object.defineProperty(w, "innerHeight", {
  configurable: true,
  get: () => co[3] ?? 904,
});

const mintFn = new w.Function(
  "interp",
  "program",
  "email",
  instrumentSrc + "\nreturn mintDeep(interp, program, email);"
);
const jOut = await mintFn(pack.interpreter, pack.program, acc.email);

const cA = analyze(cOut?.tok);
const jA = analyze(jOut?.tok);
const cMi = await mi(jar, cOut?.tok, wiz, pageUrl);
const jMi = await mi(jar, jOut?.tok, wiz, pageUrl);

const allKeys = new Set([
  ...Object.keys(cOut?.counts || {}),
  ...Object.keys(jOut?.counts || {}),
]);
const delta = {};
for (const k of [...allKeys].sort()) {
  const c = cOut?.counts?.[k] || 0;
  const j = jOut?.counts?.[k] || 0;
  if (c !== j) delta[k] = { c, j };
}

mkdirSync(S, { recursive: true });

const out = {
  programHead: pack.program.slice(0, 40),
  chrome: {
    mi: cMi,
    tok: cA,
    counts: cOut?.counts,
    tags: cOut?.tags,
    stVals: cOut?.stVals,
    keys: cOut?.keys,
  },
  jsdom: {
    mi: jMi,
    tok: jA,
    counts: jOut?.counts,
    tags: jOut?.tags,
    stVals: jOut?.stVals,
    keys: jOut?.keys,
  },
  delta,
  sharedMid: cA?.r52?.midHex && cA.r52.midHex === jA?.r52?.midHex,
  bodyEqual: cA?.r52?.bodyHex && cA.r52.bodyHex === jA?.r52?.bodyHex,
};
writeFileSync(S + "/body_host_reads.json", JSON.stringify(out, null, 2));
console.log(
  JSON.stringify(
    {
      chrome: {
        TL: cMi.TL,
        AAAA: cA.hasAAAA,
        prev: cA.r52?.prev,
        tags: cOut?.tags,
        st: cOut?.stVals,
      },
      jsdom: {
        TL: jMi.TL,
        AAAA: jA.hasAAAA,
        prev: jA.r52?.prev,
        tags: jOut?.tags,
        st: jOut?.stVals,
      },
      delta,
      sharedMid: out.sharedMid,
      bodyEqual: out.bodyEqual,
    },
    null,
    2
  )
);
