/**
 * Same undici program: instrument chrome cold + jsdom mint for host ops that
 * feed the 0x52 body (midHex shared, body diverges). Research only.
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
  "C:/Users/93715/AppData/Local/Temp/grok-goal-449fced5b757/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
installProxy(resolveProxy());

function decodeBang(tok) {
  if (!tok?.startsWith("!")) return null;
  let b = tok.slice(1).replace(/-/g, "+").replace(/_/g, "/");
  while (b.length % 4) b += "=";
  return Buffer.from(b, "base64");
}
function r52(tok) {
  const buf = decodeBang(tok);
  if (!buf) return null;
  for (let i = 85; i < 130 && i < buf.length - 12; i++) {
    if (buf[i] === 0x52) {
      const prev = buf.readUInt32BE(i - 4);
      const next = buf.readUInt32BE(i + 1);
      const payloadStart = i + 5;
      const bodyStart =
        buf.subarray(payloadStart, payloadStart + 3).toString("hex") ===
        "680107"
          ? payloadStart + 6
          : payloadStart;
      return {
        at: i,
        prev,
        next,
        hasAAAA: tok.includes("AAAA"),
        len: tok.length,
        bytes: buf.length,
        bodyHex: buf.subarray(bodyStart, bodyStart + 48).toString("hex"),
        midHex: buf.subarray(5, 48).toString("hex"),
        headHex: buf.subarray(0, 16).toString("hex"),
      };
    }
  }
  return { hasAAAA: tok?.includes("AAAA"), len: tok?.length };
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

/** Install deep writers on a window (chrome page.evaluate or jsdom). */
function writersHookSource() {
  // Returns a function expression: function(win){...return log}
  return `
  function installWriters(win) {
    const log = {
      dateNow: 0,
      perfNow: 0,
      grv: 0,
      grvBytes: 0,
      digest: [],
      encrypt: 0,
      sign: 0,
      importKey: 0,
      generateKey: 0,
      randomUUID: 0,
      te: [],
      btoa: [],
      json: [],
      canvas: [],
      gl: [],
      audio: [],
      matchMedia: [],
      fonts: 0,
      speech: 0,
      plugins: 0,
      webdriver: null,
      getComputedStyle: 0,
      offset: 0,
      clientRects: 0,
      createElement: {},
      iframe: 0,
      worker: 0,
      wasm: 0,
      navHits: {},
      winHits: {},
    };
    const bumpNav = (k) => { log.navHits[k] = (log.navHits[k] || 0) + 1; };
    const bumpWin = (k) => { log.winHits[k] = (log.winHits[k] || 0) + 1; };

    try {
      const OD = win.Date.now.bind(win.Date);
      win.Date.now = function now() { log.dateNow++; return OD(); };
    } catch {}
    try {
      const op = win.performance.now.bind(win.performance);
      win.performance.now = function now() { log.perfNow++; return op(); };
    } catch {}

    try {
      const c = win.crypto;
      if (c?.getRandomValues) {
        const og = c.getRandomValues.bind(c);
        c.getRandomValues = function (arr) {
          log.grv++;
          log.grvBytes += arr?.byteLength || arr?.length || 0;
          return og(arr);
        };
      }
      if (c?.randomUUID) {
        const ou = c.randomUUID.bind(c);
        c.randomUUID = function () { log.randomUUID++; return ou(); };
      }
      if (c?.subtle) {
        const od = c.subtle.digest?.bind(c.subtle);
        if (od) {
          c.subtle.digest = async function (algo, data) {
            const out = await od(algo, data);
            let inSum = 0, inLen = data?.byteLength ?? data?.length ?? -1;
            try {
              const src = data instanceof ArrayBuffer
                ? new Uint8Array(data)
                : data?.buffer
                  ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength)
                  : null;
              if (src) for (let i = 0; i < Math.min(src.length, 4000); i++) inSum += src[i];
            } catch {}
            let outSum = 0;
            try {
              const o = new Uint8Array(out);
              for (let i = 0; i < o.length; i++) outSum += o[i];
            } catch {}
            if (log.digest.length < 40)
              log.digest.push({
                algo: String(algo?.name || algo),
                inLen, inSum, outLen: out?.byteLength, outSum,
              });
            return out;
          };
        }
        for (const m of ["encrypt","sign","importKey","generateKey","deriveBits","exportKey"]) {
          if (typeof c.subtle[m] === "function") {
            const om = c.subtle[m].bind(c.subtle);
            c.subtle[m] = async function (...a) {
              log[m] = (log[m] || 0) + 1;
              return om(...a);
            };
          }
        }
      }
    } catch (e) { log.cryptoErr = e.message; }

    try {
      const TE = win.TextEncoder;
      if (TE) {
        const oe = TE.prototype.encode;
        TE.prototype.encode = function (s) {
          const str = String(s ?? "");
          if (str.length > 20 && log.te.length < 30)
            log.te.push({ len: str.length, head: str.slice(0, 60) });
          return oe.call(this, s);
        };
      }
    } catch {}
    try {
      const ob = win.btoa?.bind(win);
      if (ob) win.btoa = function (s) {
        const str = String(s);
        if (log.btoa.length < 20) log.btoa.push({ len: str.length, head: str.slice(0, 40) });
        return ob(str);
      };
    } catch {}
    try {
      const ojs = win.JSON.stringify.bind(win.JSON);
      win.JSON.stringify = function (v, ...a) {
        const s = ojs(v, ...a);
        if (s.length > 40 && log.json.length < 20)
          log.json.push({ len: s.length, head: s.slice(0, 100) });
        return s;
      };
    } catch {}

    try {
      const HP = win.HTMLCanvasElement?.prototype;
      if (HP) {
        const ogc = HP.getContext;
        HP.getContext = function (type, ...a) {
          const t = String(type || "");
          const ctx = ogc.call(this, type, ...a);
          if (ctx && /2d/i.test(t)) {
            const otd = this.toDataURL?.bind(this);
            if (otd) this.toDataURL = function (...x) {
              const u = otd(...x);
              log.canvas.push({
                op: "toDataURL", w: this.width, h: this.height,
                len: u.length,
                sum: [...u].reduce((s, c) => s + c.charCodeAt(0), 0),
              });
              return u;
            };
            if (ctx.getImageData) {
              const ogi = ctx.getImageData.bind(ctx);
              ctx.getImageData = function (x, y, ww, hh) {
                const d = ogi(x, y, ww, hh);
                let sum = 0;
                for (let i = 0; i < d.data.length; i++) sum += d.data[i];
                log.canvas.push({ op: "getImageData", w: ww, h: hh, n: d.data.length, sum });
                return d;
              };
            }
          }
          if (ctx && /webgl/i.test(t)) {
            const ogp = ctx.getParameter?.bind(ctx);
            if (ogp) ctx.getParameter = function (p) {
              const v = ogp(p);
              if (p === 0x9245 || p === 0x9246 || p === 0x1f00 || p === 0x1f01)
                log.gl.push({ p, v: String(v).slice(0, 90) });
              return v;
            };
            const orp = ctx.readPixels?.bind(ctx);
            if (orp) ctx.readPixels = function (...a) {
              log.gl.push({ op: "readPixels", a: a.slice(0, 6).map(String) });
              return orp(...a);
            };
          }
          return ctx;
        };
      }
    } catch {}

    try {
      const OAC = win.OfflineAudioContext;
      if (OAC) {
        win.OfflineAudioContext = function (...a) {
          log.audio.push({ op: "ctor", a: a.slice(0, 3) });
          const ctx = new OAC(...a);
          const os = ctx.startRendering?.bind(ctx);
          if (os) ctx.startRendering = function () {
            return os().then((buf) => {
              const ch = buf.getChannelData(0);
              let s = 0, nz = 0;
              for (let i = 0; i < Math.min(ch.length, 8000); i++) {
                s += Math.abs(ch[i]);
                if (ch[i] !== 0) nz++;
              }
              log.audio.push({ op: "render", len: ch.length, absSum: s, nonzero: nz });
              return buf;
            });
          };
          return ctx;
        };
        win.OfflineAudioContext.prototype = OAC.prototype;
      }
    } catch {}

    try {
      const om = win.matchMedia?.bind(win);
      if (om) win.matchMedia = function (q) {
        if (log.matchMedia.length < 40) log.matchMedia.push(String(q).slice(0, 80));
        return om(q);
      };
    } catch {}

    try {
      const nav = win.navigator;
      for (const k of ["userAgent","webdriver","hardwareConcurrency","deviceMemory","maxTouchPoints","languages","plugins","mimeTypes","connection","mediaDevices","platform","vendor","userAgentData"]) {
        try {
          const proto = Object.getPrototypeOf(nav);
          const d = Object.getOwnPropertyDescriptor(proto, k) || Object.getOwnPropertyDescriptor(nav, k);
          if (d?.get) {
            Object.defineProperty(proto, k, {
              configurable: true, enumerable: true,
              get() { bumpNav(k); return d.get.call(this); },
            });
          }
        } catch {}
      }
      log.webdriver = nav.webdriver;
      if (nav.plugins) log.plugins = nav.plugins.length;
    } catch {}

    for (const k of ["devicePixelRatio","outerWidth","outerHeight","innerWidth","innerHeight","isSecureContext","chrome","performance"]) {
      try {
        const d = Object.getOwnPropertyDescriptor(win, k);
        if (d?.get) {
          Object.defineProperty(win, k, {
            configurable: true, enumerable: true,
            get() { bumpWin(k); return d.get.call(this); },
          });
        }
      } catch {}
    }

    try {
      const ogcs = win.getComputedStyle?.bind(win);
      if (ogcs) win.getComputedStyle = function (...a) {
        log.getComputedStyle++;
        return ogcs(...a);
      };
    } catch {}

    try {
      const oc = win.document.createElement.bind(win.document);
      win.document.createElement = function (tag, ...r) {
        const t = String(tag).toLowerCase();
        log.createElement[t] = (log.createElement[t] || 0) + 1;
        if (t === "iframe") log.iframe++;
        return oc(tag, ...r);
      };
    } catch {}

    try {
      if (win.Worker) {
        const OW = win.Worker;
        win.Worker = function (...a) {
          log.worker++;
          return new OW(...a);
        };
      }
    } catch {}
    try {
      if (win.WebAssembly?.instantiate) {
        const oi = win.WebAssembly.instantiate.bind(win.WebAssembly);
        win.WebAssembly.instantiate = function (...a) {
          log.wasm++;
          return oi(...a);
        };
      }
    } catch {}

    return log;
  }
  `;
}

// ---- session ----
const jar = new CookieJar();
const authUrl =
  OPENAUTH.authorizeBase + "bw" + Math.random().toString(36).slice(2);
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

// ---- jsdom instrumented ----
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

const installWriters = new Function(
  writersHookSource() + "; return installWriters;"
)();
const jLog = installWriters(w);

const el =
  w.document.querySelector("#identifierId") ||
  w.document.createElement("input");
if (!el.id) {
  el.id = "identifierId";
  w.document.body.appendChild(el);
}
el.value = acc.email;
el.setAttribute("data-initial-value", acc.email);
w.eval(pack.interpreter);
const bg = w.botguard;
const emptyFns = [() => {}, () => {}, () => {}, () => {}];
if (typeof bg?.f === "function") {
  try {
    bg.f(() => {});
  } catch {}
}
const jTok = await new Promise((resolve) => {
  const t = setTimeout(() => resolve(null), 18000);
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
    emptyFns
  );
  try {
    if (typeof bg.f === "function") bg.f(() => {});
  } catch {}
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
  }, 4500);
});
const jMi = await mi(jar, jTok, wiz, pageUrl);
const jR = r52(jTok);

// ---- chrome cold same program ----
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
    OPENAUTH.authorizeBase + "bwc" + Math.random().toString(36).slice(2);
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
    async (interp, program, email, hookSrc) => {
      try {
        delete window.botguard;
      } catch {
        window.botguard = undefined;
      }
      const installWriters = new Function(hookSrc + "; return installWriters;")();
      const log = installWriters(window);
      eval(interp);
      const bg = window.botguard;
      if (!bg?.a) return { err: "no a", keys: bg && Object.keys(bg), log };
      const el = document.querySelector("#identifierId");
      if (el) {
        el.value = email;
        el.setAttribute("data-initial-value", email);
      }
      if (typeof bg.f === "function") {
        try {
          bg.f(() => {});
        } catch {}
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
        try {
          if (typeof bg.f === "function") bg.f(() => {});
        } catch {}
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
        }, 4500);
      });
      return {
        tok,
        log,
        keys: Object.keys(bg),
        outer: [outerWidth, outerHeight, innerWidth, innerHeight],
        dpr: devicePixelRatio,
      };
    },
    pack.interpreter,
    pack.program,
    acc.email,
    writersHookSource()
  );
} finally {
  await browser.close().catch(() => {});
}

const cTok = cOut?.tok;
const cMi = await mi(jar, cTok, wiz, pageUrl);
const cR = r52(cTok);

function slimLog(L) {
  if (!L) return L;
  return {
    dateNow: L.dateNow,
    perfNow: L.perfNow,
    grv: L.grv,
    grvBytes: L.grvBytes,
    digestN: L.digest?.length,
    digest: L.digest?.slice(0, 15),
    encrypt: L.encrypt,
    sign: L.sign,
    importKey: L.importKey,
    generateKey: L.generateKey,
    randomUUID: L.randomUUID,
    teN: L.te?.length,
    teBig: L.te?.slice().sort((a, b) => b.len - a.len).slice(0, 5),
    btoaN: L.btoa?.length,
    jsonN: L.json?.length,
    json: L.json?.slice(0, 6),
    canvas: L.canvas?.slice(0, 8),
    gl: L.gl?.slice(0, 10),
    audio: L.audio,
    matchMediaN: L.matchMedia?.length,
    matchMedia: L.matchMedia?.slice(0, 12),
    createElement: L.createElement,
    iframe: L.iframe,
    worker: L.worker,
    wasm: L.wasm,
    getComputedStyle: L.getComputedStyle,
    navHits: L.navHits,
    winHits: L.winHits,
    plugins: L.plugins,
    webdriver: L.webdriver,
    cryptoErr: L.cryptoErr,
  };
}

const out = {
  programHead: pack.program.slice(0, 40),
  prefix: pack.program.slice(0, 4),
  programLen: pack.program.length,
  jsdom: {
    r52: jR,
    mi: jMi,
    keys: bg ? Object.keys(bg) : null,
    log: slimLog(jLog),
  },
  chrome: {
    r52: cR,
    mi: cMi,
    keys: cOut?.keys,
    outer: cOut?.outer,
    dpr: cOut?.dpr,
    log: slimLog(cOut?.log),
  },
  sharedMid: jR?.midHex && cR?.midHex ? jR.midHex === cR.midHex : null,
  bodyEqual: jR?.bodyHex && cR?.bodyHex ? jR.bodyHex === cR.bodyHex : null,
};
writeFileSync(S + "/r52_body_writers.json", JSON.stringify(out, null, 2));

// mint-accept from jsdom
writeFileSync(
  S + "/mint-accept.json",
  JSON.stringify(
    {
      engine: "jsdom",
      bang: !!jTok?.startsWith("!"),
      tokenLen: jTok?.length,
      hasAAAA: String(jTok || "").includes("AAAA"),
      r52: jR && { prev: jR.prev, next: jR.next, hasAAAA: jR.hasAAAA },
      ...jMi,
      miStatus: jMi?.status,
      via: "r52_body_writers",
      programPrefix: pack.program.slice(0, 4),
      ts: Date.now(),
    },
    null,
    2
  )
);
console.log(JSON.stringify(out, null, 2));
process.exit(jMi?.TL ? 0 : 3);
