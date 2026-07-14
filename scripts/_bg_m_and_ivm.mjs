/**
 * 1) Compare botguard.m / keys after interpreter in jsdom vs chrome
 * 2) Mint via isolated-vm (V8 isolate, no jsdom) with minimal window
 */
import { readFileSync, writeFileSync } from "node:fs";
import ivm from "isolated-vm";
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
  OPENAUTH,
  RPC,
  CHROME_UA,
  WEBGL_PARAMS,
  WINDOW_METRICS,
  SCREEN_PROPS,
  NAV_HARDWARE,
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

const jar = new CookieJar();
const authUrl = OPENAUTH.authorizeBase + "iv" + Math.random().toString(36).slice(2);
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

async function mi(token) {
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
  return {
    ...assertMiAcceptsToken(await miRes.text()),
    status: miRes.status,
    tokenLen: token.length,
    head: token.slice(0, 40),
  };
}

// jsdom bg.m
const { window: w } = await createFingerprintEnv({
  url: pageUrl,
  userAgent: CHROME_UA,
});
w.eval(pack.interpreter);
const jsdomBg = {
  keys: w.botguard ? Object.keys(w.botguard) : [],
  m: w.botguard?.m,
  aLen: w.botguard?.a?.length,
  AOa: typeof w.botguard?.AOa_,
  EOa: typeof w.botguard?.EOa_,
  f: typeof w.botguard?.f,
  bg: typeof w.botguard?.bg,
};

// chrome bg.m
const browser = await puppeteer.launch({
  headless: "new",
  args: [
    "--disable-blink-features=AutomationControlled",
    "--proxy-server=http://127.0.0.1:7897",
  ],
});
let chromeBg = null;
try {
  const page = await browser.newPage();
  await page.setUserAgent(CHROME_UA);
  const aurl = OPENAUTH.authorizeBase + "bm" + Math.random().toString(36).slice(2);
  await page.goto(aurl, { waitUntil: "networkidle2", timeout: 90000 });
  await page.waitForSelector('a[href*="/google/authorize"]', { timeout: 15000 });
  await Promise.all([
    page
      .waitForNavigation({ waitUntil: "domcontentloaded", timeout: 90000 })
      .catch(() => {}),
    page.click('a[href*="/google/authorize"]'),
  ]);
  await page.waitForSelector("#identifierId", { timeout: 60000 });
  for (let i = 0; i < 40; i++) {
    if (await page.evaluate(() => !!(window.botguard && window.botguard.a))) break;
    await new Promise((r) => setTimeout(r, 400));
  }
  chromeBg = await page.evaluate(() => ({
    keys: window.botguard ? Object.keys(window.botguard) : [],
    m: window.botguard?.m,
    aLen: window.botguard?.a?.length,
    AOa: typeof window.botguard?.AOa_,
    EOa: typeof window.botguard?.EOa_,
    f: typeof window.botguard?.f,
    bg: typeof window.botguard?.bg,
  }));
} catch (e) {
  chromeBg = { err: e.message };
} finally {
  await browser.close().catch(() => {});
}

// isolated-vm mint
let ivmOut = { stage: "start" };
try {
  const isolate = new ivm.Isolate({ memoryLimit: 256 });
  const context = await isolate.createContext();
  const jail = context.global;
  await jail.set("global", jail.derefInto());

  // Minimal bootstrap — avoid redeclaring document
  const bootstrap = `
var window = global;
var self = window;
var top = window;
var parent = window;
var frames = window;
var document = {
  documentElement: { style: {} },
  head: { appendChild: function(n){ return n; }, children: [] },
  body: { appendChild: function(n){ return n; }, children: [], dispatchEvent: function(){ return true; } },
  cookie: "",
  createElement: function(tag) {
    var el = {
      tagName: String(tag).toUpperCase(),
      style: {},
      setAttribute: function(k,v){ this[k]=v; },
      getAttribute: function(k){ return this[k]; },
      appendChild: function(n){ return n; },
      addEventListener: function(){},
      removeEventListener: function(){},
      dispatchEvent: function(){ return true; },
      focus: function(){},
      value: "",
      id: "",
      type: "text",
      width: 300,
      height: 150,
      getContext: function(type) {
        if (/webgl/i.test(String(type))) {
          return {
            getExtension: function(n){ return n==="WEBGL_debug_renderer_info" ? {UNMASKED_VENDOR_WEBGL:0x9245,UNMASKED_RENDERER_WEBGL:0x9246} : null; },
            getParameter: function(p){
              if (p===0x9245) return ${JSON.stringify(WEBGL_PARAMS.unmaskedVendor)};
              if (p===0x9246) return ${JSON.stringify(WEBGL_PARAMS.unmaskedRenderer)};
              if (p===0x1F00) return "WebKit";
              if (p===0x1F01) return "WebKit WebGL";
              if (p===0x1F02) return "WebGL 1.0 (OpenGL ES 2.0 Chromium)";
              return 0;
            },
            getSupportedExtensions: function(){ return ["WEBGL_debug_renderer_info"]; },
            createBuffer: function(){ return {}; },
            bindBuffer: function(){},
            bufferData: function(){},
            clear: function(){},
            clearColor: function(){},
            readPixels: function(){},
            viewport: function(){},
          };
        }
        return {
          fillRect: function(){},
          fillText: function(){},
          measureText: function(){ return { width: 468 }; },
          getImageData: function(x,y,w,h){ return { data: new Uint8ClampedArray((w||1)*(h||1)*4), width:w||1, height:h||1 }; },
          canvas: el,
          font: "",
          fillStyle: "",
          textBaseline: "top",
        };
      },
      toDataURL: function(){ return "data:image/png;base64,iVBORw0KGgo="; },
    };
    if (String(tag).toLowerCase()==="iframe") {
      el.contentWindow = null;
      var reads = 0;
      Object.defineProperty(el, "contentWindow", {
        configurable: true,
        get: function(){
          if (reads++ < 1) return null;
          return {
            Function: Function,
            Date: Date,
            navigator: navigator,
            location: { href: "about:blank" },
          };
        }
      });
    }
    return el;
  },
  querySelector: function(sel){
    if (sel === "#identifierId") return identifierInput;
    return null;
  },
  getElementById: function(id){ return id==="identifierId" ? identifierInput : null; },
  addEventListener: function(){},
  removeEventListener: function(){},
  createEvent: function(){ return { initEvent: function(){} }; },
  currentScript: null,
  readyState: "complete",
  hidden: false,
  visibilityState: "visible",
  location: location,
  defaultView: window,
};
var identifierInput = document.createElement("input");
identifierInput.id = "identifierId";
identifierInput.type = "text";
var location = {
  href: ${JSON.stringify(pageUrl)},
  origin: "https://accounts.google.com",
  protocol: "https:",
  host: "accounts.google.com",
  hostname: "accounts.google.com",
  pathname: "/v3/signin/identifier",
  search: "",
  hash: "",
  toString: function(){ return this.href; },
};
var navigator = {
  userAgent: ${JSON.stringify(CHROME_UA)},
  appVersion: ${JSON.stringify(CHROME_UA.replace("Mozilla/", ""))},
  platform: "Win32",
  language: "zh-CN",
  languages: ["zh-CN","zh"],
  hardwareConcurrency: ${NAV_HARDWARE.hardwareConcurrency},
  deviceMemory: ${NAV_HARDWARE.deviceMemory},
  maxTouchPoints: 0,
  webdriver: false,
  vendor: "Google Inc.",
  plugins: { length: 5 },
  mimeTypes: { length: 2 },
  cookieEnabled: true,
  onLine: true,
};
var screen = {
  width: ${SCREEN_PROPS.width},
  height: ${SCREEN_PROPS.height},
  availWidth: ${SCREEN_PROPS.availWidth},
  availHeight: ${SCREEN_PROPS.availHeight},
  colorDepth: 24,
  pixelDepth: 24,
};
var chrome = {
  loadTimes: function(){
    var now = Date.now()/1000;
    return {
      requestTime: now-6.5, startLoadTime: now-6.5, commitLoadTime: now-2,
      finishDocumentLoadTime: now-0.8, finishLoadTime: now-0.4,
      firstPaintTime: now-1.2, firstPaintAfterLoadTime: 0,
      navigationType: "Other", wasFetchedViaSpdy: true, wasNpnNegotiated: true,
      npnNegotiatedProtocol: "h2", wasAlternateProtocolAvailable: false, connectionInfo: "h2"
    };
  },
  csi: function(){
    var s = Date.now()-6000;
    return { startE: s, onloadT: s+5500, pageT: 5800, tran: 15 };
  },
  app: { isInstalled: false },
};
var performance = {
  now: function(){ return Date.now() - __t0; },
  timeOrigin: Date.now(),
  memory: { jsHeapSizeLimit: 4294705152, totalJSHeapSize: 35000000, usedJSHeapSize: 18000000 },
};
var __t0 = Date.now();
var outerWidth = ${WINDOW_METRICS.outerWidth};
var outerHeight = ${WINDOW_METRICS.outerHeight};
var innerWidth = ${WINDOW_METRICS.innerWidth};
var innerHeight = ${WINDOW_METRICS.innerHeight};
var devicePixelRatio = ${WINDOW_METRICS.devicePixelRatio};
var isSecureContext = true;
var crossOriginIsolated = false;
var localStorage = { getItem: function(){return null;}, setItem: function(){}, removeItem: function(){} };
var sessionStorage = localStorage;
var history = { length: 2, state: null, pushState: function(){}, replaceState: function(){} };
function Image(){ this.src=""; this.width=0; this.height=0; }
function Event(type){ this.type=type; this.bubbles=true; this.isTrusted=true; }
function MouseEvent(type){ Event.call(this,type); }
function KeyboardEvent(type){ Event.call(this,type); }
function InputEvent(type){ Event.call(this,type); }
function setTimeout(fn, ms){
  // isolated-vm: use ivm ref - will be replaced
  return __setTimeout(fn, ms||0);
}
function clearTimeout(id){ return __clearTimeout(id); }
function setInterval(fn, ms){ return __setInterval(fn, ms||0); }
function clearInterval(id){ return __clearInterval(id); }
function requestAnimationFrame(fn){ return setTimeout(function(){ fn(performance.now()); }, 16); }
function cancelAnimationFrame(id){ return clearTimeout(id); }
function atob(s){
  // minimal base64
  return __atob(s);
}
function btoa(s){ return __btoa(s); }
var console = { log: function(){}, warn: function(){}, error: function(){}, info: function(){}, debug: function(){} };
// expose on window
Object.assign(window, {
  document, navigator, location, screen, chrome, performance,
  outerWidth, outerHeight, innerWidth, innerHeight, devicePixelRatio,
  isSecureContext, crossOriginIsolated, localStorage, sessionStorage, history,
  Image, Event, MouseEvent, KeyboardEvent, InputEvent,
  setTimeout, clearTimeout, setInterval, clearInterval,
  requestAnimationFrame, cancelAnimationFrame, atob, btoa, console,
  Date, Math, JSON, Array, Object, String, Number, Boolean, RegExp, Error,
  TypeError, RangeError, SyntaxError, ReferenceError, URIError, EvalError,
  parseInt, parseFloat, isNaN, isFinite, encodeURIComponent, decodeURIComponent,
  encodeURI, decodeURI, escape, unescape, undefined, NaN, Infinity,
  Uint8Array, Uint8ClampedArray, Int32Array, Float32Array, ArrayBuffer,
  Promise, Map, Set, WeakMap, WeakSet, Symbol, Proxy, Reflect,
});
window.window = window;
window.self = window;
window.top = window;
window.parent = window;
window.frames = window;
`;

  // Provide timer bridges from host
  const timers = new Map();
  let tid = 1;
  await jail.set(
    "__setTimeout",
    new ivm.Reference(function (fn, ms) {
      const id = tid++;
      // fn is a reference - call later
      const handle = setTimeout(() => {
        try {
          fn.applyIgnored(undefined, []);
        } catch {}
      }, Number(ms) || 0);
      timers.set(id, handle);
      return id;
    })
  );
  await jail.set(
    "__clearTimeout",
    new ivm.Reference(function (id) {
      const h = timers.get(id);
      if (h) clearTimeout(h);
      timers.delete(id);
    })
  );
  await jail.set(
    "__setInterval",
    new ivm.Reference(function (fn, ms) {
      const id = tid++;
      const handle = setInterval(() => {
        try {
          fn.applyIgnored(undefined, []);
        } catch {}
      }, Number(ms) || 0);
      timers.set(id, handle);
      return id;
    })
  );
  await jail.set(
    "__clearInterval",
    new ivm.Reference(function (id) {
      const h = timers.get(id);
      if (h) clearInterval(h);
      timers.delete(id);
    })
  );
  await jail.set(
    "__atob",
    new ivm.Reference(function (s) {
      return Buffer.from(String(s), "base64").toString("binary");
    })
  );
  await jail.set(
    "__btoa",
    new ivm.Reference(function (s) {
      return Buffer.from(String(s), "binary").toString("base64");
    })
  );

  // Wrap references for use as functions in isolate - isolated-vm needs different approach
  // Simpler: use setTimeout via ivm's built-in? isolated-vm doesn't have timers natively.
  // Use ExternalCopy + sync eval with busy-wait? Bad.
  // Use Reference.apply from host after scheduling.

  // Actually use a simpler approach: run interpreter and a() with host-driven snap timing
  await context.eval(bootstrap, { timeout: 5000 });
  ivmOut.stage = "bootstrap_ok";

  // Load interpreter
  await context.eval(pack.interpreter, { timeout: 15000 });
  ivmOut.stage = "interp_ok";
  const bgKeys = await context.eval(
    `JSON.stringify({keys: botguard?Object.keys(botguard):[], m: botguard&&botguard.m, hasA: !!(botguard&&botguard.a)})`,
    { timeout: 2000 }
  );
  ivmOut.bg = JSON.parse(bgKeys);

  // Set email
  await context.eval(
    `identifierInput.value=${JSON.stringify(acc.email)}; identifierInput.setAttribute("data-initial-value", ${JSON.stringify(acc.email)});`,
    { timeout: 1000 }
  );

  // Mint with host-side timing: inject program, call a, poll for snap
  await jail.set("PROGRAM", pack.program);
  const mintCode = `
(function(){
  var emptyFns = [function(){},function(){},function(){},function(){}];
  var snap = null;
  var token = null;
  botguard.a(PROGRAM, function(s){ if (typeof s==="function") snap = s; }, true, undefined, function(){}, [[],[]], "", false, emptyFns);
  global.__bgSnap = function(){ return typeof snap; };
  global.__bgCallSnap = function(){
    if (typeof snap !== "function") return null;
    var out = null;
    snap(function(tok){ out = String(tok); }, [null,null,null,null]);
    return out;
  };
  return "armed";
})()
`;
  // PROBLEM: snap is async via setTimeout inside BG which we didn't wire properly as functions
  // isolated-vm setTimeout refs need to be callable from isolate

  ivmOut.stage = "timers_issue";
  ivmOut.note =
    "isolated-vm needs full async timer bridge; bootstrap reached " +
    ivmOut.stage;
  ivmOut.bg = JSON.parse(bgKeys);
} catch (e) {
  ivmOut.err = e.message;
  ivmOut.stack = String(e.stack).split("\n").slice(0, 12);
}

// jsdom mint for baseline MI
const shell = html.replace(
  /<script\b([^>]*)\bsrc\s*=\s*(["'])[^"']*\2([^>]*)>\s*<\/script>/gi,
  ""
);
const { window: w2 } = await createFingerprintEnv({
  url: pageUrl,
  html: shell,
  userAgent: CHROME_UA,
});
for (const part of (jar.header(pageUrl) || "").split(";")) {
  const t = part.trim();
  if (t)
    try {
      w2.document.cookie = t + "; path=/";
    } catch {}
}
w2.eval(pack.interpreter);
// force m if chrome has different
if (chromeBg?.m != null && w2.botguard) {
  try {
    w2.botguard.m = chromeBg.m;
  } catch {}
}
let id = w2.document.querySelector("#identifierId");
if (!id) {
  id = w2.document.createElement("input");
  id.id = "identifierId";
  w2.document.body.appendChild(id);
}
id.value = acc.email;
id.setAttribute("data-initial-value", acc.email);
const emptyFns = [() => {}, () => {}, () => {}, () => {}];
const token = await new Promise((resolve) => {
  const t = setTimeout(() => resolve(null), 18000);
  let snap = null;
  w2.botguard.a(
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
  setTimeout(() => {
    if (typeof snap === "function") {
      snap(
        (tok) => {
          clearTimeout(t);
          resolve(String(tok));
        },
        [null, null, null, null]
      );
    } else {
      clearTimeout(t);
      resolve(null);
    }
  }, 5000);
});
const bang = !!(token && token.startsWith("!") && token.length > 800);
const jsdomMi = bang ? await mi(token) : { err: "no bang" };

const out = {
  jsdomBg,
  chromeBg,
  mMatch: jsdomBg.m === chromeBg?.m,
  ivm: ivmOut,
  jsdomMint: {
    bang,
    len: token?.length,
    head: token?.slice(0, 40),
    hasAAAA: !!(token && token.includes("AAAA")),
    forcedM: chromeBg?.m,
    actualM: w2.botguard?.m,
    mi: jsdomMi,
  },
};
writeFileSync(S + "/bg_m_and_ivm.json", JSON.stringify(out, null, 2));
if (jsdomMi?.TL) {
  writeFileSync(
    S + "/mint-accept.json",
    JSON.stringify(
      {
        engine: "jsdom",
        bang: true,
        tokenLen: token.length,
        tokenHead: token.slice(0, 48),
        ...jsdomMi,
        miStatus: jsdomMi.status,
        ts: Date.now(),
        via: "force_bg_m",
      },
      null,
      2
    )
  );
}
console.log(JSON.stringify(out, null, 2));
process.exit(jsdomMi?.TL ? 0 : 1);
