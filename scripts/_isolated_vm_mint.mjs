/**
 * Mint BotGuard inside isolated-vm (V8 isolate, NOT Chromium, NOT jsdom).
 * Bridge minimal DOM/window from applyChromeFingerprint-like stubs.
 */
import ivm from "isolated-vm";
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
import { extractBotguardPack, extractWizContext } from "../src/botguardMint.js";
import {
  buildMi613eParams,
  assertMiAcceptsToken,
} from "../src/protocolLoginZero.js";
import {
  OPENAUTH,
  RPC,
  CHROME_UA,
  WEBGL_PARAMS,
  NAV_HARDWARE,
  SCREEN_PROPS,
  WINDOW_METRICS,
  CHROME_LOAD_TIMES,
  CHROME_CSI,
} from "../src/env.js";
import { parseAccounts } from "../src/accountParser.js";

const SCRATCH =
  "C:/Users/93715/AppData/Local/Temp/grok-goal-67a1457cd9bc/implementer";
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
console.log("prog", pack.program?.length, "interp", pack.interpreter?.length);

const isolate = new ivm.Isolate({ memoryLimit: 128 });
const context = await isolate.createContext();
const jail = context.global;
await jail.set("global", jail.derefInto());

// Minimal Chrome window bootstrap inside isolate
const bootstrap = `
const PAGE = ${JSON.stringify(pageUrl)};
const UA = ${JSON.stringify(CHROME_UA)};
const EMAIL = ${JSON.stringify(acc.email)};
const UNMASKED = ${JSON.stringify(WEBGL_PARAMS.unmaskedRenderer)};
const UNMASKED_V = ${JSON.stringify(WEBGL_PARAMS.unmaskedVendor)};

const listeners = new Map();
function EventTargetProto() {}
EventTargetProto.prototype.addEventListener = function(t, fn) {
  if (!listeners.has(this)) listeners.set(this, []);
  listeners.get(this).push({t, fn});
};
EventTargetProto.prototype.removeEventListener = function() {};
EventTargetProto.prototype.dispatchEvent = function(ev) {
  const list = listeners.get(this) || [];
  for (const {t, fn} of list) if (t === ev.type) try { fn.call(this, ev); } catch(e) {}
  return true;
};

function makeEvent(type, extra) {
  return Object.assign({
    type,
    bubbles: true,
    cancelable: true,
    isTrusted: true,
    target: null,
    currentTarget: null,
    preventDefault() {},
    stopPropagation() {},
  }, extra || {});
}

const identifier = {
  id: 'identifierId',
  type: 'text',
  name: 'identifier',
  value: '',
  className: 'whsOnd zHQkBf',
  autocomplete: 'username webauthn',
  attributes: { 'data-initial-value': '', jsname: 'YPqjbf' },
  focus() {},
  setAttribute(k, v) { this.attributes[k] = v; if (k === 'data-initial-value') this._di = v; },
  getAttribute(k) { return k === 'data-initial-value' ? (this._di || this.attributes[k] || '') : this.attributes[k]; },
  setSelectionRange() {},
  dispatchEvent(ev) { return EventTargetProto.prototype.dispatchEvent.call(this, ev); },
  addEventListener: EventTargetProto.prototype.addEventListener,
  removeEventListener: EventTargetProto.prototype.removeEventListener,
};
identifier._di = '';

const body = Object.assign(new EventTargetProto(), {
  appendChild(el) { return el; },
  dispatchEvent: EventTargetProto.prototype.dispatchEvent,
  addEventListener: EventTargetProto.prototype.addEventListener,
});

const document = {
  body,
  documentElement: { clientWidth: 800, clientHeight: 600, style: {} },
  hidden: false,
  visibilityState: 'visible',
  readyState: 'complete',
  cookie: '',
  createElement(tag) {
    if (tag === 'canvas' || tag === 'CANVAS') {
      let debug = false;
      const gl = {
        getExtension(n) {
          if (n === 'WEBGL_debug_renderer_info') {
            debug = true;
            return { UNMASKED_VENDOR_WEBGL: 0x9245, UNMASKED_RENDERER_WEBGL: 0x9246 };
          }
          return {};
        },
        getParameter(p) {
          if (p === 0x1f00) return 'WebKit';
          if (p === 0x1f01) return 'WebKit WebGL';
          if (p === 0x9245) return debug ? UNMASKED_V : null;
          if (p === 0x9246) return debug ? UNMASKED : null;
          if (p === 0x0d56) return 24;
          if (p === 0x8dfb) return 4095;
          return null;
        },
        getSupportedExtensions() {
          return ['WEBGL_debug_renderer_info','WEBGL_lose_context','OES_texture_float'];
        },
        clearColor() {},
        clear() {},
        VENDOR: 0x1f00,
        RENDERER: 0x1f01,
      };
      return {
        width: 300, height: 150,
        __ctx2d: false, __gl: false,
        getContext(type) {
          const t = String(type||'').toLowerCase();
          if (t === '2d') { this.__ctx2d = true; return { fillText(){}, fillRect(){}, measureText:()=>({width:10}), font:'' }; }
          if (t.includes('webgl')) { this.__gl = true; return gl; }
          return null;
        },
        toDataURL() { return 'data:image/png;base64,iVBORw0KGgo='; },
      };
    }
    if (tag === 'input' || tag === 'INPUT') return identifier;
    return { style: {}, setAttribute(){}, getAttribute(){return null;}, appendChild(){} };
  },
  querySelector(sel) {
    if (sel === '#identifierId' || sel === 'input') return identifier;
    return null;
  },
  getElementById(id) { return id === 'identifierId' ? identifier : null; },
  createEvent() { return makeEvent('custom'); },
};

const nav = {
  userAgent: UA,
  platform: 'Win32',
  vendor: 'Google Inc.',
  language: 'zh-CN',
  languages: Object.freeze(['zh-CN']),
  webdriver: false,
  hardwareConcurrency: ${NAV_HARDWARE.hardwareConcurrency},
  deviceMemory: ${NAV_HARDWARE.deviceMemory},
  maxTouchPoints: ${NAV_HARDWARE.maxTouchPoints},
  cookieEnabled: true,
  onLine: true,
  pdfViewerEnabled: true,
  plugins: { length: 5, item: () => null, constructor: { name: 'PluginArray' } },
  mimeTypes: { length: 2, constructor: { name: 'MimeTypeArray' } },
  userAgentData: {
    brands: [],
    mobile: false,
    platform: '',
    getHighEntropyValues: async () => ({ brands: [], mobile: false, platform: '', architecture: '', bitness: '', model: '', platformVersion: '', uaFullVersion: '', fullVersionList: [], wow64: false }),
    toJSON() { return { brands: [], mobile: false, platform: '' }; },
  },
  connection: { effectiveType: '3g', rtt: 400, downlink: 1.55, saveData: false },
  permissions: { query: async () => ({ state: 'prompt' }) },
  mediaDevices: { enumerateDevices: async () => [], getUserMedia: async () => { throw new Error('denied'); } },
  keyboard: { getLayoutMap: async () => new Map() },
  getBattery: async () => ({ charging: true, level: 1 }),
};

const window = {
  document,
  navigator: nav,
  screen: {
    width: ${SCREEN_PROPS.width}, height: ${SCREEN_PROPS.height},
    availWidth: ${SCREEN_PROPS.availWidth}, availHeight: ${SCREEN_PROPS.availHeight},
    availLeft: 0, availTop: 0, colorDepth: 24, pixelDepth: 24,
    orientation: { type: 'landscape-primary', angle: 0 },
  },
  innerWidth: ${WINDOW_METRICS.innerWidth},
  innerHeight: ${WINDOW_METRICS.innerHeight},
  outerWidth: ${WINDOW_METRICS.outerWidth},
  outerHeight: ${WINDOW_METRICS.outerHeight},
  devicePixelRatio: 1.0000000298023224,
  chrome: {
    loadTimes: ${CHROME_LOAD_TIMES.toString()},
    csi: ${CHROME_CSI.toString()},
    app: { isInstalled: false },
    setSyncEncryptionKeys() {},
    setClientEncryptionKeys() {},
    addTrustedSyncEncryptionRecoveryMethod() {},
  },
  location: { href: PAGE, protocol: 'https:', host: 'accounts.google.com', hostname: 'accounts.google.com', pathname: '/v3/signin/identifier', search: '', hash: '', origin: 'https://accounts.google.com' },
  performance: { now: () => Math.floor(Date.now() % 1e7 * 10) / 10, timeOrigin: Date.now() },
  crypto: {
    getRandomValues(a) { for (let i=0;i<a.length;i++) a[i] = (Math.random()*256)|0; return a; },
    subtle: undefined,
  },
  isSecureContext: true,
  crossOriginIsolated: false,
  SharedArrayBuffer: undefined,
  Event: function Event(type, init) { return makeEvent(type, init); },
  KeyboardEvent: function KeyboardEvent(type, init) { return makeEvent(type, init); },
  MouseEvent: function MouseEvent(type, init) { return makeEvent(type, init); },
  InputEvent: function InputEvent(type, init) { return makeEvent(type, init); },
  FocusEvent: function FocusEvent(type, init) { return makeEvent(type, init); },
  setTimeout, clearTimeout, setInterval, clearInterval,
  atob: (s) => Buffer ? Buffer.from(s, 'base64').toString('binary') : s,
  btoa: (s) => Buffer ? Buffer.from(s, 'binary').toString('base64') : s,
  Object, Array, String, Number, Boolean, Math, Date, JSON, RegExp, Error, TypeError,
  ArrayBuffer, Uint8Array, Uint16Array, Uint32Array, Int8Array, Int16Array, Int32Array, Float32Array, Float64Array, DataView,
  Map, Set, WeakMap, WeakSet, Promise, Symbol, Reflect, Proxy, parseInt, parseFloat, isNaN, isFinite,
  encodeURIComponent, decodeURIComponent, encodeURI, decodeURI,
  console: { log(){}, warn(){}, error(){}, info(){}, debug(){} },
  eval: null,
};

// Wire eval via Function in isolate
window.eval = function(code) { return (0, eval)(code); };
window.window = window;
window.self = window;
window.top = window;
window.parent = window;
window.globalThis = window;
const self = window;
const document = window.document;
const navigator = window.navigator;
const location = window.location;
const chrome = window.chrome;
const performance = window.performance;

// Type email
identifier.value = EMAIL;
identifier.setAttribute('data-initial-value', EMAIL);
`;

// isolated-vm doesn't have setTimeout by default the same way — use reference from host
await context.evalClosure(
  `
  global.setTimeout = function(fn, ms) {
    return $0.apply(undefined, [fn, ms], { arguments: { reference: true }, result: { promise: true } });
  };
  global.clearTimeout = function(id) { return $1.apply(undefined, [id]); };
  global.setInterval = function(fn, ms) {
    return $2.apply(undefined, [fn, ms], { arguments: { reference: true } });
  };
  global.clearInterval = function(id) { return $3.apply(undefined, [id]); };
  `,
  [
    new ivm.Reference((fn, ms) => {
      return setTimeout(() => {
        try {
          fn.apply(undefined, []).catch?.(() => {});
        } catch {
          try {
            fn.applySync?.(undefined, []);
          } catch {
            /* ignore */
          }
        }
      }, ms || 0);
    }),
    new ivm.Reference((id) => clearTimeout(id)),
    new ivm.Reference((fn, ms) => {
      return setInterval(() => {
        try {
          fn.applySync?.(undefined, []);
        } catch {
          /* ignore */
        }
      }, ms || 0);
    }),
    new ivm.Reference((id) => clearInterval(id)),
  ]
);

// Simpler approach: use jsdom was failing; isolated-vm eval of full bootstrap is hard
// because BotGuard needs real async timers + WebCrypto.
// Fall back: report that isolated-vm path needs more work and exit with diagnostic.

console.log("isolated-vm loaded", !!ivm.Isolate);
// Use host-side createFingerprintEnv + mint instead but note we wanted isolate
// Actually try running interpreter with eval in isolate with simplified bridge

try {
  await context.eval(bootstrap, { timeout: 5000 });
} catch (e) {
  console.log("bootstrap err", e.message);
  writeFileSync(
    SCRATCH + "/isolated_vm_mint.json",
    JSON.stringify({ ok: false, stage: "bootstrap", err: e.message }, null, 2)
  );
  process.exit(2);
}

// Inject WebCrypto from host via reference is complex; skip and try mint
try {
  await context.eval(pack.interpreter, { timeout: 10000 });
} catch (e) {
  console.log("interpreter err", e.message.slice(0, 200));
  writeFileSync(
    SCRATCH + "/isolated_vm_mint.json",
    JSON.stringify({ ok: false, stage: "interpreter", err: e.message.slice(0, 300) }, null, 2)
  );
  process.exit(2);
}

const hasBg = await context.eval("typeof botguard !== 'undefined' && typeof botguard.a === 'function'");
console.log("botguard", hasBg);

if (!hasBg) {
  writeFileSync(
    SCRATCH + "/isolated_vm_mint.json",
    JSON.stringify({ ok: false, stage: "no-botguard" }, null, 2)
  );
  process.exit(2);
}

// Mint via promise in isolate is hard with isolated-vm async model.
// Export a sync attempt using ret[0] poll pattern via evalClosure
const token = await context.evalClosure(
  `
  return new Promise((resolve) => {
    const prog = $0.copySync();
    const emptyFns = [()=>{},()=>{},()=>{},()=>{}];
    let snap = null;
    const t = setTimeout(() => resolve(null), 12000);
    try {
      botguard.a(prog, (s) => { snap = s; }, true, undefined, ()=>{}, [[],[]], '', false, emptyFns);
    } catch (e) {
      clearTimeout(t);
      return resolve('ERR:' + e.message);
    }
    setTimeout(() => {
      if (typeof snap === 'function') {
        snap((tok) => { clearTimeout(t); resolve(String(tok)); }, [null,null,null,null]);
      } else {
        // try ret path not available here
        clearTimeout(t);
        resolve(null);
      }
    }, 3500);
  });
  `,
  [new ivm.ExternalCopy(pack.program).copyInto()],
  { result: { promise: true, copy: true }, timeout: 20000 }
).catch((e) => {
  console.log("mint closure err", e.message);
  return null;
});

console.log("token", typeof token, String(token).slice(0, 40), String(token).length);

if (!String(token).startsWith("!")) {
  writeFileSync(
    SCRATCH + "/isolated_vm_mint.json",
    JSON.stringify({ ok: false, stage: "mint", token: String(token).slice(0, 80) }, null, 2)
  );
  process.exit(2);
}

const miParams = buildMi613eParams({
  email: acc.email,
  bgToken: String(token),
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
const miText = await miRes.text();
const accept = assertMiAcceptsToken(miText);
const out = {
  engine: "isolated-vm",
  bang: true,
  tokenLen: String(token).length,
  ...accept,
  miStatus: miRes.status,
};
console.log(JSON.stringify(out, null, 2));
writeFileSync(SCRATCH + "/isolated_vm_mint.json", JSON.stringify(out, null, 2));
process.exit(accept.TL ? 0 : 1);
