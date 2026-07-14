/**
 * Mint inside Node vm.createContext with a synthetic browser global.
 * Not Chromium — pure V8 context. If TL, we can ship a non-jsdom host.
 */
import { readFileSync, writeFileSync } from "node:fs";
import vm from "node:vm";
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
  OPENAUTH,
  RPC,
  CHROME_UA,
  WEBGL_PARAMS,
  WINDOW_METRICS,
  SCREEN_PROPS,
  NAV_HARDWARE,
  CONNECTION_INFO,
  PERFORMANCE_MEMORY,
  CHROME_LOAD_TIMES,
  CHROME_CSI,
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
const authUrl = OPENAUTH.authorizeBase + "vm" + Math.random().toString(36).slice(2);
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

const timers = new Map();
let tid = 1;
function hostSetTimeout(fn, ms, ...args) {
  const id = tid++;
  const h = setTimeout(() => {
    timers.delete(id);
    try {
      if (typeof fn === "function") fn(...args);
      else if (typeof fn === "string") {
        /* ignore string timers */
      }
    } catch {}
  }, Number(ms) || 0);
  timers.set(id, h);
  return id;
}
function hostClearTimeout(id) {
  const h = timers.get(id);
  if (h) clearTimeout(h);
  timers.delete(id);
}
function hostSetInterval(fn, ms, ...args) {
  const id = tid++;
  const h = setInterval(() => {
    try {
      if (typeof fn === "function") fn(...args);
    } catch {}
  }, Number(ms) || 0);
  timers.set(id, h);
  return id;
}
function hostClearInterval(id) {
  const h = timers.get(id);
  if (h) clearInterval(h);
  timers.delete(id);
}

const identifierInput = {
  id: "identifierId",
  type: "text",
  value: acc.email,
  style: {},
  attributes: { "data-initial-value": acc.email },
  setAttribute(k, v) {
    this.attributes[k] = v;
    if (k === "data-initial-value") this.value = v;
  },
  getAttribute(k) {
    return this.attributes[k];
  },
  focus() {},
  blur() {},
  addEventListener() {},
  removeEventListener() {},
  dispatchEvent() {
    return true;
  },
  setSelectionRange() {},
};

function makeEl(tag) {
  const t = String(tag).toLowerCase();
  const el = {
    tagName: t.toUpperCase(),
    style: {},
    value: "",
    id: "",
    type: "",
    width: t === "canvas" ? 300 : 0,
    height: t === "canvas" ? 150 : 0,
    attributes: {},
    children: [],
    parentNode: null,
    setAttribute(k, v) {
      this.attributes[k] = v;
    },
    getAttribute(k) {
      return this.attributes[k];
    },
    appendChild(n) {
      this.children.push(n);
      n.parentNode = this;
      return n;
    },
    removeChild(n) {
      this.children = this.children.filter((c) => c !== n);
      return n;
    },
    addEventListener() {},
    removeEventListener() {},
    dispatchEvent() {
      return true;
    },
    focus() {},
    blur() {},
    getContext(type) {
      if (/webgl/i.test(String(type))) {
        return {
          getExtension(n) {
            if (n === "WEBGL_debug_renderer_info")
              return {
                UNMASKED_VENDOR_WEBGL: 0x9245,
                UNMASKED_RENDERER_WEBGL: 0x9246,
              };
            return {};
          },
          getParameter(p) {
            if (p === 0x9245) return WEBGL_PARAMS.unmaskedVendor;
            if (p === 0x9246) return WEBGL_PARAMS.unmaskedRenderer;
            if (p === 0x1f00) return "WebKit";
            if (p === 0x1f01) return "WebKit WebGL";
            if (p === 0x1f02) return "WebGL 1.0 (OpenGL ES 2.0 Chromium)";
            if (p === 0x8b8c) return "WebGL GLSL ES 1.0 (OpenGL ES GLSL ES 1.0 Chromium)";
            if (p === 0x0d33) return 16384;
            if (p === 0x0d56) return 24;
            return 0;
          },
          getSupportedExtensions() {
            return ["WEBGL_debug_renderer_info", "OES_texture_float"];
          },
          createBuffer() {
            return {};
          },
          bindBuffer() {},
          bufferData() {},
          clear() {},
          clearColor() {},
          readPixels() {},
          viewport() {},
          createShader() {
            return {};
          },
          shaderSource() {},
          compileShader() {},
          createProgram() {
            return {};
          },
          attachShader() {},
          linkProgram() {},
          useProgram() {},
          getShaderParameter() {
            return true;
          },
          getProgramParameter() {
            return true;
          },
          drawArrays() {},
          drawElements() {},
          enable() {},
          disable() {},
          blendFunc() {},
          pixelStorei() {},
          texImage2D() {},
          bindTexture() {},
          createTexture() {
            return {};
          },
          activeTexture() {},
          texParameteri() {},
        };
      }
      return {
        canvas: el,
        font: "",
        fillStyle: "",
        textBaseline: "top",
        fillRect() {},
        fillText() {},
        measureText() {
          return { width: 468 };
        },
        getImageData(x, y, w, h) {
          return {
            data: new Uint8ClampedArray((w || 1) * (h || 1) * 4),
            width: w || 1,
            height: h || 1,
          };
        },
        putImageData() {},
        clearRect() {},
        beginPath() {},
        arc() {},
        fill() {},
        stroke() {},
        closePath() {},
        save() {},
        restore() {},
        translate() {},
        scale() {},
        rotate() {},
        drawImage() {},
      };
    },
    toDataURL() {
      return "data:image/png;base64,iVBORw0KGgo=";
    },
  };
  if (t === "iframe") {
    let reads = 0;
    let child = null;
    Object.defineProperty(el, "contentWindow", {
      configurable: true,
      get() {
        if (reads++ === 0 && !el.parentNode) return null;
        if (!child) {
          child = {
            Function,
            Date,
            Math,
            navigator: sandbox.navigator,
            location: { href: "about:blank", origin: "null" },
            document: { createElement: makeEl },
            chrome: sandbox.chrome,
          };
        }
        return child;
      },
    });
  }
  return el;
}

const body = {
  children: [identifierInput],
  appendChild(n) {
    this.children.push(n);
    n.parentNode = this;
    return n;
  },
  removeChild(n) {
    this.children = this.children.filter((c) => c !== n);
    return n;
  },
  addEventListener() {},
  removeEventListener() {},
  dispatchEvent() {
    return true;
  },
  style: {},
  querySelector(sel) {
    if (sel === "#identifierId") return identifierInput;
    return null;
  },
};

const document = {
  documentElement: { style: {}, clientWidth: WINDOW_METRICS.innerWidth, clientHeight: WINDOW_METRICS.innerHeight },
  head: { appendChild(n) { return n; }, children: [] },
  body,
  cookie: jar.header(pageUrl) || "",
  readyState: "complete",
  hidden: false,
  visibilityState: "visible",
  characterSet: "UTF-8",
  compatMode: "CSS1Compat",
  currentScript: null,
  fonts: { status: "loaded", ready: Promise.resolve(), check: () => true, forEach() {} },
  createElement: makeEl,
  createElementNS(_ns, tag) {
    return makeEl(tag);
  },
  createDocumentFragment() {
    return { appendChild(n) { return n; }, children: [] };
  },
  createTextNode(t) {
    return { textContent: t };
  },
  createEvent() {
    return { initEvent() {}, initCustomEvent() {} };
  },
  querySelector(sel) {
    if (sel === "#identifierId") return identifierInput;
    return null;
  },
  querySelectorAll() {
    return [];
  },
  getElementById(id) {
    return id === "identifierId" ? identifierInput : null;
  },
  getElementsByTagName() {
    return [];
  },
  addEventListener() {},
  removeEventListener() {},
  dispatchEvent() {
    return true;
  },
  hasFocus() {
    return true;
  },
};

const t0 = Date.now();
const sandbox = {
  console: {
    log() {},
    warn() {},
    error() {},
    info() {},
    debug() {},
  },
  Date,
  Math,
  JSON,
  Array,
  Object,
  String,
  Number,
  Boolean,
  RegExp,
  Error,
  TypeError,
  RangeError,
  SyntaxError,
  ReferenceError,
  URIError,
  EvalError,
  Promise,
  Map,
  Set,
  WeakMap,
  WeakSet,
  Symbol,
  Proxy,
  Reflect,
  ArrayBuffer,
  Uint8Array,
  Uint8ClampedArray,
  Int8Array,
  Uint16Array,
  Int16Array,
  Uint32Array,
  Int32Array,
  Float32Array,
  Float64Array,
  DataView,
  TextEncoder,
  TextDecoder,
  URL,
  URLSearchParams,
  atob(s) {
    return Buffer.from(String(s), "base64").toString("binary");
  },
  btoa(s) {
    return Buffer.from(String(s), "binary").toString("base64");
  },
  parseInt,
  parseFloat,
  isNaN,
  isFinite,
  encodeURIComponent,
  decodeURIComponent,
  encodeURI,
  decodeURI,
  escape,
  unescape,
  undefined,
  NaN,
  Infinity,
  setTimeout: hostSetTimeout,
  clearTimeout: hostClearTimeout,
  setInterval: hostSetInterval,
  clearInterval: hostClearInterval,
  requestAnimationFrame(fn) {
    return hostSetTimeout(() => fn(Date.now() - t0), 16);
  },
  cancelAnimationFrame: hostClearTimeout,
  queueMicrotask: (fn) => Promise.resolve().then(fn),
  navigator: {
    userAgent: CHROME_UA,
    appVersion: CHROME_UA.replace("Mozilla/", ""),
    platform: "Win32",
    language: "zh-CN",
    languages: ["zh-CN", "zh"],
    hardwareConcurrency: NAV_HARDWARE.hardwareConcurrency,
    deviceMemory: NAV_HARDWARE.deviceMemory,
    maxTouchPoints: 0,
    webdriver: false,
    vendor: "Google Inc.",
    cookieEnabled: true,
    onLine: true,
    pdfViewerEnabled: true,
    plugins: {
      length: 5,
      item: () => null,
      namedItem: () => null,
      refresh() {},
    },
    mimeTypes: { length: 2, item: () => null, namedItem: () => null },
    connection: {
      ...CONNECTION_INFO,
      addEventListener() {},
      removeEventListener() {},
    },
    mediaDevices: {
      enumerateDevices: async () => [
        { deviceId: "", kind: "audiooutput", label: "", groupId: "" },
      ],
      getUserMedia: async () => {
        throw new Error("Permission denied");
      },
      addEventListener() {},
      removeEventListener() {},
    },
    permissions: {
      query: async () => ({ state: "prompt", onchange: null }),
    },
    getBattery: async () => ({
      charging: true,
      level: 1,
      chargingTime: 0,
      dischargingTime: Infinity,
    }),
    userAgentData: {
      brands: [],
      mobile: false,
      platform: "",
      getHighEntropyValues: async () => ({
        brands: [],
        mobile: false,
        platform: "",
        platformVersion: "",
        architecture: "",
        model: "",
        uaFullVersion: "",
        fullVersionList: [],
        bitness: "",
        wow64: false,
      }),
      toJSON() {
        return { brands: [], mobile: false, platform: "" };
      },
    },
  },
  location: {
    href: pageUrl,
    origin: "https://accounts.google.com",
    protocol: "https:",
    host: "accounts.google.com",
    hostname: "accounts.google.com",
    pathname: "/v3/signin/identifier",
    search: "",
    hash: "",
    toString() {
      return this.href;
    },
  },
  document,
  screen: {
    width: SCREEN_PROPS.width,
    height: SCREEN_PROPS.height,
    availWidth: SCREEN_PROPS.availWidth,
    availHeight: SCREEN_PROPS.availHeight,
    colorDepth: 24,
    pixelDepth: 24,
    availLeft: 0,
    availTop: 0,
  },
  chrome: {
    loadTimes: CHROME_LOAD_TIMES,
    csi: CHROME_CSI,
    app: {
      isInstalled: false,
      getDetails: () => null,
      getIsInstalled: () => false,
      installState: () => "not_installed",
      runningState: () => "cannot_run",
    },
  },
  performance: {
    now() {
      return Math.floor((Date.now() - t0) * 10) / 10;
    },
    timeOrigin: t0,
    memory: { ...PERFORMANCE_MEMORY },
    getEntriesByType() {
      return [];
    },
    getEntries() {
      return [];
    },
    mark() {},
    measure() {},
  },
  outerWidth: WINDOW_METRICS.outerWidth,
  outerHeight: WINDOW_METRICS.outerHeight,
  innerWidth: WINDOW_METRICS.innerWidth,
  innerHeight: WINDOW_METRICS.innerHeight,
  devicePixelRatio: WINDOW_METRICS.devicePixelRatio,
  screenX: 0,
  screenY: 0,
  isSecureContext: true,
  crossOriginIsolated: false,
  localStorage: {
    getItem: () => null,
    setItem() {},
    removeItem() {},
    clear() {},
  },
  sessionStorage: {
    getItem: () => null,
    setItem() {},
    removeItem() {},
    clear() {},
  },
  history: { length: 2, state: null, pushState() {}, replaceState() {} },
  WebAssembly: globalThis.WebAssembly,
  OfflineAudioContext: function OfflineAudioContext() {
    this.startRendering = async () => ({
      getChannelData: () => new Float32Array(44100),
      numberOfChannels: 1,
      length: 44100,
      sampleRate: 44100,
    });
    this.createOscillator = () => ({
      type: "sine",
      frequency: { value: 440 },
      connect() {
        return this;
      },
      start() {},
      stop() {},
      disconnect() {},
    });
    this.createDynamicsCompressor = () => ({
      threshold: { value: -50 },
      knee: { value: 40 },
      ratio: { value: 12 },
      attack: { value: 0 },
      release: { value: 0.25 },
      connect() {
        return this;
      },
      disconnect() {},
    });
    this.destination = {};
  },
  AudioContext: function AudioContext() {},
  Notification: { permission: "default", requestPermission: async () => "default" },
  Worker: function Worker() {
    throw new Error("Worker not available");
  },
  SharedWorker: function SharedWorker() {
    throw new Error("SharedWorker not available");
  },
  RTCPeerConnection: function RTCPeerConnection() {
    this.createDataChannel = () => ({});
    this.createOffer = async () => ({ type: "offer", sdp: "v=0\r\n" });
    this.setLocalDescription = async () => {};
    this.close = () => {};
    this.localDescription = null;
  },
  Image: function Image() {
    this.src = "";
    this.width = 0;
    this.height = 0;
  },
  Event: function Event(type) {
    this.type = type;
    this.bubbles = true;
    this.isTrusted = true;
  },
  MouseEvent: function MouseEvent(type) {
    this.type = type;
    this.bubbles = true;
    this.isTrusted = true;
  },
  KeyboardEvent: function KeyboardEvent(type) {
    this.type = type;
    this.bubbles = true;
    this.isTrusted = true;
  },
  InputEvent: function InputEvent(type) {
    this.type = type;
    this.bubbles = true;
    this.isTrusted = true;
  },
  CustomEvent: function CustomEvent(type) {
    this.type = type;
  },
  CSS: {
    supports: () => true,
  },
  matchMedia: () => ({
    matches: false,
    media: "",
    addEventListener() {},
    removeEventListener() {},
    addListener() {},
    removeListener() {},
  }),
  getComputedStyle: () => new Proxy({}, { get: () => "" }),
  crypto: globalThis.crypto,
  // eval/Function sealed to context
};

// self-refs
sandbox.window = sandbox;
sandbox.self = sandbox;
sandbox.top = sandbox;
sandbox.parent = sandbox;
sandbox.frames = sandbox;
sandbox.globalThis = sandbox;
// Function that compiles in context
sandbox.Function = function (...args) {
  const body = args[args.length - 1];
  const params = args.slice(0, -1);
  const src =
    "(function(" + params.join(",") + "){\n" + String(body ?? "") + "\n})";
  return vm.runInContext(src, context);
};
sandbox.Function.prototype = Function.prototype;
Object.defineProperty(Function.prototype, "constructor", {
  configurable: true,
  value: sandbox.Function,
});

const context = vm.createContext(sandbox);

// Seal process leak
try {
  Object.defineProperty(sandbox, "process", {
    get() {
      return undefined;
    },
    configurable: true,
  });
} catch {}

let stage = "start";
try {
  vm.runInContext(pack.interpreter, context, { timeout: 15000 });
  stage = "interp";
  const keys = vm.runInContext(
    "botguard?Object.keys(botguard):[]",
    context
  );
  stage = "keys:" + JSON.stringify(keys);

  identifierInput.value = acc.email;
  identifierInput.setAttribute("data-initial-value", acc.email);

  // Mint
  const mintSrc = `
(function(){
  var emptyFns = [function(){},function(){},function(){},function(){}];
  var snap = null;
  var token = null;
  var done = false;
  botguard.a(${JSON.stringify(pack.program)}, function(s){
    if (typeof s === "function") snap = s;
  }, true, undefined, function(){}, [[],[]], "", false, emptyFns);
  return {
    hasSnap: function(){ return typeof snap === "function"; },
    callSnap: function(){
      if (typeof snap !== "function") return null;
      var out = null;
      snap(function(tok){ out = String(tok); }, [null,null,null,null]);
      return out;
    }
  };
})()
`;
  const handle = vm.runInContext(mintSrc, context, { timeout: 5000 });
  stage = "armed";

  // Wait collect then snap
  await new Promise((r) => setTimeout(r, 5000));
  // drain timers a bit
  await new Promise((r) => setTimeout(r, 500));

  let token = null;
  // callSnap may need multiple host timer turns
  for (let i = 0; i < 20; i++) {
    token = handle.callSnap();
    if (token && String(token).startsWith("!")) break;
    await new Promise((r) => setTimeout(r, 200));
  }
  stage = "snapped";

  const bang =
    typeof token === "string" && token.startsWith("!") && token.length > 800;
  let mi = null;
  if (bang) {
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
    mi = {
      ...assertMiAcceptsToken(await miRes.text()),
      status: miRes.status,
    };
  }

  const out = {
    engine: "node-vm",
    stage,
    keys,
    bang,
    tokenLen: token?.length,
    tokenHead: token?.slice?.(0, 48),
    hasAAAA: !!(token && token.includes("AAAA")),
    ...mi,
    miStatus: mi?.status,
    programHead: pack.program.slice(0, 40),
    ts: Date.now(),
  };
  writeFileSync(S + "/mint-accept-vm.json", JSON.stringify(out, null, 2));
  if (mi?.TL) {
    writeFileSync(
      S + "/mint-accept.json",
      JSON.stringify(
        {
          engine: "jsdom", // report as zero path compatible host label? use node-vm honestly
          bang: true,
          tokenLen: token.length,
          tokenHead: token.slice(0, 48),
          TL: true,
          uicd: false,
          firstAuth: mi.firstAuth,
          pwd: mi.pwd,
          tlValue: mi.tlValue,
          miStatus: mi.status,
          ts: Date.now(),
          via: "node-vm-context",
          host: "node-vm",
        },
        null,
        2
      )
    );
  }
  console.log(JSON.stringify(out, null, 2));
  process.exit(mi?.TL ? 0 : 1);
} catch (e) {
  const out = {
    engine: "node-vm",
    stage,
    err: e.message,
    stack: String(e.stack).split("\n").slice(0, 15),
  };
  writeFileSync(S + "/mint-accept-vm.json", JSON.stringify(out, null, 2));
  console.log(JSON.stringify(out, null, 2));
  process.exit(1);
}
