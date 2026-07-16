/**
 * Chrome 150 (Windows 10 x64) fingerprint environment for Node BotGuard.
 * Loaded before Google identity BotGuard interpreter runs.
 * OBJECTIVE env.js — large real Chrome surface, not a stub.
 */
import { createRequire } from "node:module";
import { readFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const __envDir = dirname(fileURLToPath(import.meta.url));

export const CHROME_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/150.0.0.0 Safari/537.36";
export const CHROME_VERSION = "150.0.0.0";
export const PLATFORM = "Win32";
export const DEFAULT_URL = "https://accounts.google.com/v3/signin/identifier";
export const FINGERPRINT_SEED = 0x6f7a3131;

// Natural Chrome sessions on this host expose OTZ in document.cookie and on
// MI613e requests. Keep it configurable because Google can rotate the value.
export const CHROME_OTZ_DEFAULT = "8685782_24_24__24_";
export function chromeOtzValue() {
  return process.env.OPENCODE_OTZ || CHROME_OTZ_DEFAULT;
}

export const UA_DATA_BRANDS = [
  { brand: "Chromium", version: "150" },
  { brand: "Google Chrome", version: "150" },
  { brand: "Not_A Brand", version: "24" },
];

export const UA_DATA_FULL_VERSION_LIST = [
  { brand: "Chromium", version: "150.0.7871.115" },
  { brand: "Google Chrome", version: "150.0.7871.115" },
  { brand: "Not_A Brand", version: "10.0.0.24" },
];

// Matched to live chrome-devtools / path_c cold mint on this host.
// path_c_dim_values: chrome cold screen = [2560,1440,2560,1440] (headless
// reports availHeight==height; headed often 1392). Prefer path_c TL host.
export const SCREEN_PROPS = {
  width: 2560,
  height: 1440,
  availWidth: 2560,
  availHeight: 1392,
  availLeft: 0,
  availTop: 0,
  colorDepth: 24,
  pixelDepth: 24,
  orientation: { type: "landscape-primary", angle: 0 },
};

// Fresh js-reverse headed Chrome page (2026-07-15): inner=1529×963,
// outer=1544×1057, and screenX/Y=697/107. Match the complete window vector;
// partial headless values create a different layout branch.
export const WINDOW_METRICS = {
  innerWidth: 1529,
  innerHeight: 963,
  outerWidth: 1544,
  outerHeight: 1057,
  devicePixelRatio: 1.5,
  screenX: 697,
  screenY: 107,
  screenLeft: 697,
  screenTop: 107,
  scrollX: 0,
  scrollY: 0,
};

// js-reverse oracle (2026-07-14): current headed Chrome 150 reports
// deviceMemory=32, hardwareConcurrency=16, and maxTouchPoints=10.
export const NAV_HARDWARE = {
  hardwareConcurrency: 16,
  deviceMemory: 32,
  maxTouchPoints: 10,
};

// Captured from live Chrome on this host during BotGuard mint (getParameter 0x9246).
export const WEBGL_PARAMS = {
  vendor: "WebKit",
  renderer: "WebKit WebGL",
  unmaskedVendor: "Google Inc. (NVIDIA)",
  unmaskedRenderer:
    process.env.OPENCODE_WEBGL_RENDERER ||
    "ANGLE (NVIDIA, NVIDIA GeForce RTX 3080 (0x00002206) Direct3D11 vs_5_0 ps_5_0, D3D11)",
  version: "WebGL 1.0 (OpenGL ES 2.0 Chromium)",
  shadingLanguageVersion: "WebGL GLSL ES 1.0 (OpenGL ES GLSL ES 1.0 Chromium)",
  extensions: [
    "ANGLE_instanced_arrays",
    "EXT_blend_minmax",
    "EXT_color_buffer_half_float",
    "EXT_disjoint_timer_query",
    "EXT_float_blend",
    "EXT_frag_depth",
    "EXT_shader_texture_lod",
    "EXT_texture_compression_bptc",
    "EXT_texture_compression_rgtc",
    "EXT_texture_filter_anisotropic",
    "EXT_sRGB",
    "KHR_parallel_shader_compile",
    "OES_element_index_uint",
    "OES_fbo_render_mipmap",
    "OES_standard_derivatives",
    "OES_texture_float",
    "OES_texture_float_linear",
    "OES_texture_half_float",
    "OES_texture_half_float_linear",
    "OES_vertex_array_object",
    "WEBGL_color_buffer_float",
    "WEBGL_compressed_texture_s3tc",
    "WEBGL_compressed_texture_s3tc_srgb",
    "WEBGL_debug_renderer_info",
    "WEBGL_debug_shaders",
    "WEBGL_depth_texture",
    "WEBGL_draw_buffers",
    "WEBGL_lose_context",
    "WEBGL_multi_draw",
  ],
};

export const PLUGIN_TABLE = [
  { name: "PDF Viewer", filename: "internal-pdf-viewer", description: "Portable Document Format", mimes: ["application/pdf", "text/pdf"] },
  { name: "Chrome PDF Viewer", filename: "internal-pdf-viewer", description: "Portable Document Format", mimes: ["application/pdf", "text/pdf"] },
  { name: "Chromium PDF Viewer", filename: "internal-pdf-viewer", description: "Portable Document Format", mimes: ["application/pdf", "text/pdf"] },
  { name: "Microsoft Edge PDF Viewer", filename: "internal-pdf-viewer", description: "Portable Document Format", mimes: ["application/pdf", "text/pdf"] },
  { name: "WebKit built-in PDF", filename: "internal-pdf-viewer", description: "Portable Document Format", mimes: ["application/pdf", "text/pdf"] },
];

export const PERMISSIONS_DEFAULT = {
  "geolocation": "prompt",
  "notifications": "prompt",
  "push": "prompt",
  "midi": "prompt",
  "camera": "prompt",
  "microphone": "prompt",
  "background-sync": "granted",
  "persistent-storage": "prompt",
  "ambient-light-sensor": "denied",
  "accelerometer": "granted",
  "gyroscope": "granted",
  "magnetometer": "granted",
  "clipboard": "prompt",
  "clipboard-read": "prompt",
  "clipboard-write": "granted",
  "payment": "prompt"
};
export const SYSTEM_FONTS = ["Arial","Arial Black","Calibri","Cambria","Cambria Math","Comic Sans MS","Consolas","Courier","Courier New","Georgia","Helvetica","Impact","Lucida Console","Lucida Sans Unicode","Microsoft Sans Serif","Palatino Linotype","Segoe UI","Segoe UI Emoji","Segoe UI Symbol","Tahoma","Times","Times New Roman","Trebuchet MS","Verdana","Wingdings","Marlett","MS Gothic","MS PGothic","MS Sans Serif","MS Serif","Symbol","Webdings","Gabriola","Ink Free","Javanese Text","Leelawadee UI","Malgun Gothic","Microsoft Himalaya","Microsoft JhengHei","Microsoft New Tai Lue","Microsoft PhagsPa","Microsoft Tai Le","Microsoft YaHei","Microsoft Yi Baiti","MingLiU-ExtB","Mongolian Baiti","Myanmar Text","Nirmala UI","Sitka","Sylfaen","Yu Gothic","HoloLens MDL2 Assets","Cascadia Code","Cascadia Mono","Bahnschrift","Candara","Constantia","Corbel","Ebrima","Franklin Gothic Medium","Gadugi","MV Boli","Sans Serif Collection"];
export const MEDIA_QUERIES = ["(prefers-color-scheme: light)","(prefers-color-scheme: dark)","(prefers-reduced-motion: reduce)","(hover: hover)","(pointer: fine)","(any-pointer: fine)","(any-hover: hover)","(min-width: 0px)","(max-width: 10000px)","(orientation: landscape)","(orientation: portrait)","(display-mode: browser)","(color-gamut: srgb)","(color-gamut: p3)","(forced-colors: none)","(inverted-colors: none)","(prefers-contrast: no-preference)","(dynamic-range: standard)","(video-dynamic-range: standard)","(update: fast)","(overflow-block: scroll)","(prefers-reduced-transparency: no-preference)","(scripting: enabled)","(grid: 0)"];
export const PERMISSIONS_POLICY = [
  {
    "feature": "accelerometer",
    "allowlist": [
      "'self'"
    ]
  },
  {
    "feature": "ambient-light-sensor",
    "allowlist": [
      "'self'"
    ]
  },
  {
    "feature": "autoplay",
    "allowlist": [
      "'self'"
    ]
  },
  {
    "feature": "battery",
    "allowlist": [
      "'self'"
    ]
  },
  {
    "feature": "camera",
    "allowlist": [
      "'self'"
    ]
  },
  {
    "feature": "display-capture",
    "allowlist": [
      "'self'"
    ]
  },
  {
    "feature": "document-domain",
    "allowlist": [
      "'self'"
    ]
  },
  {
    "feature": "encrypted-media",
    "allowlist": [
      "'self'"
    ]
  },
  {
    "feature": "execution-while-not-rendered",
    "allowlist": [
      "'self'"
    ]
  },
  {
    "feature": "execution-while-out-of-viewport",
    "allowlist": [
      "'self'"
    ]
  },
  {
    "feature": "fullscreen",
    "allowlist": [
      "'self'"
    ]
  },
  {
    "feature": "geolocation",
    "allowlist": [
      "'self'"
    ]
  },
  {
    "feature": "gyroscope",
    "allowlist": [
      "'self'"
    ]
  },
  {
    "feature": "hid",
    "allowlist": [
      "'self'"
    ]
  },
  {
    "feature": "identity-credentials-get",
    "allowlist": [
      "'self'"
    ]
  },
  {
    "feature": "idle-detection",
    "allowlist": [
      "'self'"
    ]
  },
  {
    "feature": "local-fonts",
    "allowlist": [
      "'self'"
    ]
  },
  {
    "feature": "magnetometer",
    "allowlist": [
      "'self'"
    ]
  },
  {
    "feature": "microphone",
    "allowlist": [
      "'self'"
    ]
  },
  {
    "feature": "midi",
    "allowlist": [
      "'self'"
    ]
  },
  {
    "feature": "otp-credentials",
    "allowlist": [
      "'self'"
    ]
  },
  {
    "feature": "payment",
    "allowlist": [
      "'self'"
    ]
  },
  {
    "feature": "picture-in-picture",
    "allowlist": [
      "'self'"
    ]
  },
  {
    "feature": "publickey-credentials-get",
    "allowlist": [
      "'self'"
    ]
  },
  {
    "feature": "screen-wake-lock",
    "allowlist": [
      "'self'"
    ]
  },
  {
    "feature": "serial",
    "allowlist": [
      "'self'"
    ]
  },
  {
    "feature": "storage-access",
    "allowlist": [
      "'self'"
    ]
  },
  {
    "feature": "usb",
    "allowlist": [
      "'self'"
    ]
  },
  {
    "feature": "web-share",
    "allowlist": [
      "'self'"
    ]
  },
  {
    "feature": "window-management",
    "allowlist": [
      "'self'"
    ]
  },
  {
    "feature": "xr-spatial-tracking",
    "allowlist": [
      "'self'"
    ]
  }
];

export const MEDIA_DEVICES = [
  { deviceId: "default", kind: "audioinput", label: "", groupId: "g1" },
  { deviceId: "default", kind: "audiooutput", label: "", groupId: "g2" },
  { deviceId: "communications", kind: "audioinput", label: "", groupId: "g1" },
];

// js-reverse oracle (2026-07-14): current headed Chrome 150 reports rtt=250
// and downlink=1.6 on the active proxy connection.
export const CONNECTION_INFO = {
  effectiveType: "4g",
  rtt: 250,
  downlink: 1.6,
  saveData: false,
  // omit type — live probe often has type undefined on some Chrome builds
};
export const BATTERY_INFO = { charging: true, chargingTime: 0, dischargingTime: Infinity, level: 1 };
export const STORAGE_ESTIMATE = { quota: 274877906944, usage: 128849018, usageDetails: { indexedDB: 1048576, caches: 2097152 } };
// Live chrome-devtools: jsHeapSizeLimit ~4395630592 on this host
export const PERFORMANCE_MEMORY = {
  jsHeapSizeLimit: 4395630592,
  totalJSHeapSize: 35000000,
  usedJSHeapSize: 18000000,
};

/**
 * jsdom Performance is a stub (memory/now/timeOrigin only). Chrome exposes
 * timing, navigation, getEntries*, mark/measure. BotGuard probes these;
 * missing methods caused ~2200× win.performance hits vs ~3× on Blink.
 *
 * chrome-devtools + jsdom_perf_nav_probe (mint reverse):
 * BG calls getEntriesByType('navigation') exactly once during cold mint.
 * Prior stub used duration=1100 / transferSize=45k — live identifier page is
 * ~18s / transferSize≈177k / decodedBodySize≈1.25MB (h2). Align to that shape.
 *
 * @param {object} win
 * @param {number} origin wall-clock timeOrigin (ms)
 */
function makeNamedPerformanceGetter(win, key, getter) {
  const fn = {
    ["get " + key]: function () {
      return getter.call(this);
    },
  }["get " + key];
  try {
    Object.defineProperty(fn, "name", {
      value: "get " + key,
      configurable: true,
    });
  } catch {
    /* ignore */
  }
  try {
    win.__fpPerfGetters = win.__fpPerfGetters || [];
    win.__fpPerfGetters.push(fn);
  } catch {
    /* ignore */
  }
  return fn;
}

function makePerformancePrototypeObject(win, ctorName, tag, getters = {}, methods = {}) {
  const Ctor = { [ctorName]: function () {} }[ctorName];
  const proto = Ctor.prototype;
  try {
    Object.defineProperty(proto, Symbol.toStringTag, {
      value: tag,
      configurable: true,
    });
  } catch {
    /* ignore */
  }
  for (const [key, getter] of Object.entries(getters)) {
    Object.defineProperty(proto, key, {
      configurable: true,
      enumerable: true,
      get: makeNamedPerformanceGetter(win, key, getter),
    });
  }
  for (const [key, method] of Object.entries(methods)) {
    Object.defineProperty(proto, key, {
      configurable: true,
      enumerable: true,
      writable: true,
      value: method,
    });
    try {
      win.__fpPerfFns = win.__fpPerfFns || [];
      win.__fpPerfFns.push(method);
    } catch {
      /* ignore */
    }
  }
  try {
    win.__fpPerfCtors = win.__fpPerfCtors || [];
    win.__fpPerfCtors.push(Ctor);
  } catch {
    /* ignore */
  }
  return Object.create(proto);
}

function makePerformanceMemoryInfo(win, values = PERFORMANCE_MEMORY) {
  const proto = {};
  for (const [key, value] of Object.entries(values)) {
    Object.defineProperty(proto, key, {
      configurable: true,
      enumerable: true,
      get: makeNamedPerformanceGetter(win, key, () => value),
    });
  }
  try {
    Object.defineProperty(proto, Symbol.toStringTag, {
      value: "MemoryInfo",
      configurable: true,
    });
  } catch {
    /* ignore */
  }
  return Object.create(proto);
}

function makePerformanceEventCounts(win) {
  const names = [
    "pointerdown", "touchend", "input", "keydown", "mouseleave", "mouseenter",
    "drop", "beforeinput", "pointerenter", "dragend", "pointercancel",
    "compositionupdate", "mousedown", "dragleave", "dragover", "mouseup",
    "pointerover", "lostpointercapture", "mouseover", "gotpointercapture",
    "dblclick", "keyup", "keypress", "pointerup", "compositionstart", "auxclick",
    "dragstart", "touchstart", "compositionend", "pointerout", "dragenter",
    "touchcancel", "click", "contextmenu", "mouseout", "pointerleave",
  ];
  const counts = new Map(names.map((name) => [name, 0]));
  const eventCounts = makePerformancePrototypeObject(
    win,
    "EventCounts",
    "EventCounts",
    { size: () => counts.size },
    {
      entries: function entries() { return counts.entries(); },
      forEach: function forEach(callback, thisArg) {
        counts.forEach((value, key) => callback.call(thisArg, value, key, eventCounts));
      },
      get: function get(type) { return counts.get(String(type)); },
      has: function has(type) { return counts.has(String(type)); },
      keys: function keys() { return counts.keys(); },
      values: function values() { return counts.values(); },
    }
  );
  return eventCounts;
}

function reorderPerformancePrototype(perfProto) {
  const order = [
    "timeOrigin",
    "onresourcetimingbufferfull",
    "clearMarks",
    "clearMeasures",
    "clearResourceTimings",
    "getEntries",
    "getEntriesByName",
    "getEntriesByType",
    "mark",
    "measure",
    "setResourceTimingBufferSize",
    "toJSON",
    "now",
    "constructor",
    "timing",
    "navigation",
    "memory",
    "eventCounts",
    "interactionCount",
  ];
  for (const key of order) {
    try {
      const desc = Object.getOwnPropertyDescriptor(perfProto, key);
      if (!desc || !desc.configurable) continue;
      delete perfProto[key];
      Object.defineProperty(perfProto, key, desc);
    } catch {
      /* ignore */
    }
  }
}

function makePerformanceEntryObject(win, values, kind) {
  const makeCtor = (name) => {
    const Ctor = { [name]: function () {} }[name];
    try {
      win.__fpPerfCtors = win.__fpPerfCtors || [];
      win.__fpPerfCtors.push(Ctor);
    } catch {
      /* ignore */
    }
    return Ctor;
  };
  const defineTag = (proto, tag) => {
    try {
      Object.defineProperty(proto, Symbol.toStringTag, {
        value: tag,
        configurable: true,
      });
    } catch {
      /* ignore */
    }
  };
  const defineGetters = (proto, keys) => {
    for (const key of keys) {
      Object.defineProperty(proto, key, {
        configurable: true,
        enumerable: true,
        get: makeNamedPerformanceGetter(win, key, () => values[key]),
      });
    }
  };
  const defineMethod = (proto, name, fn) => {
    Object.defineProperty(proto, name, {
      configurable: true,
      enumerable: true,
      writable: true,
      value: fn,
    });
    try {
      win.__fpPerfFns = win.__fpPerfFns || [];
      win.__fpPerfFns.push(fn);
    } catch {
      /* ignore */
    }
  };
  const reorder = (proto, keys) => {
    for (const key of keys) {
      const desc = Object.getOwnPropertyDescriptor(proto, key);
      if (!desc?.configurable) continue;
      delete proto[key];
      Object.defineProperty(proto, key, desc);
    }
  };

  const entryCtor = makeCtor("PerformanceEntry");
  const entryProto = entryCtor.prototype;
  defineTag(entryProto, "PerformanceEntry");
  defineGetters(entryProto, ["name", "entryType", "startTime", "duration"]);
  defineMethod(entryProto, "toJSON", function toJSON() {
    return {
      name: values.name,
      entryType: values.entryType,
      startTime: values.startTime,
      duration: values.duration,
    };
  });
  reorder(entryProto, ["name", "entryType", "startTime", "duration", "toJSON", "constructor"]);

  const resourceCtor = makeCtor("PerformanceResourceTiming");
  const resourceProto = resourceCtor.prototype;
  Object.setPrototypeOf(resourceProto, entryProto);
  defineTag(resourceProto, "PerformanceResourceTiming");
  const resourceKeys = [
    "initiatorType", "nextHopProtocol", "deliveryType", "workerStart", "redirectStart",
    "redirectEnd", "fetchStart", "domainLookupStart", "domainLookupEnd", "connectStart",
    "connectEnd", "secureConnectionStart", "requestStart", "responseStart", "responseEnd",
    "transferSize", "encodedBodySize", "decodedBodySize", "serverTiming", "responseStatus",
    "finalResponseHeadersStart", "firstInterimResponseStart",
  ];
  defineGetters(resourceProto, resourceKeys);
  defineMethod(resourceProto, "toJSON", function toJSON() {
    return { ...values };
  });
  for (const key of [
    "workerRouterEvaluationStart", "workerCacheLookupStart", "workerMatchedSourceType",
    "workerFinalSourceType", "renderBlockingStatus", "contentType", "contentEncoding",
  ]) {
    Object.defineProperty(resourceProto, key, {
      configurable: true,
      enumerable: true,
      get: makeNamedPerformanceGetter(win, key, () => values[key]),
    });
  }
  reorder(resourceProto, [
    ...resourceKeys,
    "toJSON",
    "workerRouterEvaluationStart", "workerCacheLookupStart", "workerMatchedSourceType",
    "workerFinalSourceType", "renderBlockingStatus", "contentType", "contentEncoding",
    "constructor",
  ]);

  if (kind === "PerformanceResourceTiming") return Object.create(resourceProto);

  const navigationCtor = makeCtor("PerformanceNavigationTiming");
  const navigationProto = navigationCtor.prototype;
  Object.setPrototypeOf(navigationProto, resourceProto);
  defineTag(navigationProto, "PerformanceNavigationTiming");
  const navigationKeys = [
    "unloadEventStart", "unloadEventEnd", "domInteractive", "domContentLoadedEventStart",
    "domContentLoadedEventEnd", "domComplete", "loadEventStart", "loadEventEnd", "type",
    "redirectCount", "criticalCHRestart", "activationStart",
  ];
  defineGetters(navigationProto, navigationKeys);
  defineMethod(navigationProto, "toJSON", function toJSON() {
    return { ...values };
  });
  for (const key of ["confidence", "notRestoredReasons"]) {
    Object.defineProperty(navigationProto, key, {
      configurable: true,
      enumerable: true,
      get: makeNamedPerformanceGetter(win, key, () => values[key]),
    });
  }
  reorder(navigationProto, [
    ...navigationKeys,
    "toJSON",
    "confidence",
    "constructor",
    "notRestoredReasons",
  ]);
  return Object.create(navigationProto);
}

function installChromePerformanceTimeline(win, origin) {
  const perf = win.performance;
  if (!perf) return;
  const perfProto = Object.getPrototypeOf(perf) || perf;
  const definePerf = (key, descriptor) => {
    Object.defineProperty(perfProto, key, descriptor);
    try {
      const own = Object.getOwnPropertyDescriptor(perf, key);
      if (own?.configurable) delete perf[key];
    } catch {
      /* ignore */
    }
  };
  // Live chrome-devtools PerformanceNavigationTiming on accounts identifier
  // (ms relative to timeOrigin). Cold path_c uses type "navigate".
  // Blink exposes a fractional timeOrigin but keeps timing.navigationStart
  // on the wall-clock millisecond boundary.
  const navStart = Math.floor(origin);
  const fetchStartRel = 1.3;
  const connectStartRel = 2.1;
  const connectEndRel = 1702.6;
  const requestStartRel = 1702.7;
  const responseStartRel = 2055.7;
  const responseEndRel = 3228.3;
  const unloadEventRel = 2074.8;
  const domInteractiveRel = 3234.1;
  const domContentLoadedRel = 13204.4;
  const domCompleteRel = 18406.9;
  const loadEventStartRel = 18407.3;
  const loadEventEndRel = 18407.5;
  const transferSize = 177321;
  const encodedBodySize = 177021;
  const decodedBodySize = 1252071;

  if (!perf.timing) {
    try {
      const timingValues = {
        navigationStart: navStart,
        unloadEventStart: navStart + unloadEventRel,
        unloadEventEnd: navStart + unloadEventRel,
        redirectStart: 0,
        redirectEnd: 0,
        fetchStart: navStart + fetchStartRel,
        domainLookupStart: navStart + fetchStartRel,
        domainLookupEnd: navStart + fetchStartRel,
        connectStart: navStart + connectStartRel,
        connectEnd: navStart + connectEndRel,
        secureConnectionStart: navStart + connectStartRel,
        requestStart: navStart + requestStartRel,
        responseStart: navStart + responseStartRel,
        responseEnd: navStart + responseEndRel,
        domLoading: navStart + responseEndRel + 5,
        domInteractive: navStart + domInteractiveRel,
        domContentLoadedEventStart: navStart + domContentLoadedRel,
        domContentLoadedEventEnd: navStart + domContentLoadedRel,
        domComplete: navStart + domCompleteRel,
        loadEventStart: navStart + loadEventStartRel,
        loadEventEnd: navStart + loadEventEndRel,
      };
      const timingObj = makePerformancePrototypeObject(
        win,
        "PerformanceTiming",
        "PerformanceTiming",
        Object.fromEntries(Object.entries(timingValues).map(([key, value]) => [key, () => value])),
        {
          toJSON: function toJSON() { return { ...timingValues }; },
        }
      );
      definePerf("timing", {
        configurable: true,
        enumerable: true,
        get: () => timingObj,
      });
    } catch {
      /* ignore */
    }
  }

  if (!perf.navigation) {
    try {
      const navValues = { type: 0, redirectCount: 0 };
      const navObj = makePerformancePrototypeObject(
        win,
        "PerformanceNavigation",
        "PerformanceNavigation",
        {
          type: () => navValues.type,
          redirectCount: () => navValues.redirectCount,
        },
        {
          toJSON: function toJSON() { return { ...navValues }; },
        }
      );
      for (const [key, value] of Object.entries({
        TYPE_NAVIGATE: 0,
        TYPE_RELOAD: 1,
        TYPE_BACK_FORWARD: 2,
        TYPE_RESERVED: 255,
      })) {
        Object.defineProperty(Object.getPrototypeOf(navObj), key, {
          configurable: false,
          enumerable: true,
          writable: false,
          value,
        });
      }
      definePerf("navigation", {
        configurable: true,
        enumerable: true,
        get: () => navObj,
      });
    } catch {
      /* ignore */
    }
  }

  if (!Object.getOwnPropertyDescriptor(perfProto, "onresourcetimingbufferfull")) {
    let onResourceTimingBufferFull = null;
    try {
      Object.defineProperty(perfProto, "onresourcetimingbufferfull", {
        configurable: true,
        enumerable: true,
        get: makeNamedPerformanceGetter(
          win,
          "onresourcetimingbufferfull",
          () => onResourceTimingBufferFull
        ),
        set(value) {
          onResourceTimingBufferFull = typeof value === "function" ? value : null;
        },
      });
    } catch {
      /* ignore */
    }
  }
  if (!Object.getOwnPropertyDescriptor(perfProto, "eventCounts")) {
    const eventCounts = makePerformanceEventCounts(win);
    definePerf("eventCounts", {
      configurable: true,
      enumerable: true,
      get: makeNamedPerformanceGetter(win, "eventCounts", () => eventCounts),
    });
  }
  if (!Object.getOwnPropertyDescriptor(perfProto, "interactionCount")) {
    definePerf("interactionCount", {
      configurable: true,
      enumerable: true,
      get: makeNamedPerformanceGetter(win, "interactionCount", () => 0),
    });
  }

  const entries = [];
  // Brand PerformanceEntry subclasses: chrome Object.prototype.toString is
  // [object PerformanceNavigationTiming] / [object PerformanceResourceTiming].
  // Plain {} was [object Object] (snap residual / body digest host brand leak).
  const brandEntry = (obj, tag) => {
    if (tag === "PerformanceNavigationTiming" || tag === "PerformanceResourceTiming") {
      return makePerformanceEntryObject(win, obj, tag);
    }
    try {
      Object.defineProperty(obj, Symbol.toStringTag, {
        value: tag,
        configurable: true,
      });
    } catch {
      /* ignore */
    }
    return obj;
  };
  // PerformanceNavigationTiming — live chrome-devtools reverse shape
  entries.push(
    brandEntry(
      {
        name: win.location?.href || "https://accounts.google.com/",
        entryType: "navigation",
        startTime: 0,
        duration: loadEventEndRel,
        initiatorType: "navigation",
        nextHopProtocol: "h2",
        workerStart: 0,
        redirectStart: 0,
        redirectEnd: 0,
        fetchStart: fetchStartRel,
        domainLookupStart: fetchStartRel,
        domainLookupEnd: fetchStartRel,
        connectStart: connectStartRel,
        connectEnd: connectEndRel,
        secureConnectionStart: connectStartRel,
        requestStart: requestStartRel,
        responseStart: responseStartRel,
        responseEnd: responseEndRel,
        transferSize,
        encodedBodySize,
        decodedBodySize,
        serverTiming: [],
        unloadEventStart: unloadEventRel,
        unloadEventEnd: unloadEventRel,
        domInteractive: domInteractiveRel,
        domContentLoadedEventStart: domContentLoadedRel,
        domContentLoadedEventEnd: domContentLoadedRel,
        domComplete: domCompleteRel,
        loadEventStart: loadEventStartRel,
        loadEventEnd: loadEventEndRel,
        type: "navigate",
        redirectCount: 0,
        activationStart: 0,
        toJSON() {
          return { ...this };
        },
      },
      "PerformanceNavigationTiming"
    )
  );
  // Resource entries shaped like live boq-identity + fonts (chrome resourceCount≈65;
  // seed enough variety that BG sampling does not see a 2-entry desert).
  for (const [name, t0, dur, kind, xfer] of [
    [
      "https://www.gstatic.com/_/mss/boq-identity/_/js/k=boq-identity.AccountsSignInUi.en.1.O.js",
      200,
      10052.5,
      "script",
      420000,
    ],
    [
      "https://fonts.gstatic.com/s/googlesans/v62/4UaRrENHsxJlGDuGo1OIlJfC6l_24rlCK1Yo_.woff2",
      300,
      4509.1,
      "css",
      28000,
    ],
    [
      "https://www.gstatic.com/_/mss/boq-identity/_/js/k=boq-identity.AccountsSignInUi.en.2.O.js",
      400,
      978,
      "script",
      85000,
    ],
    [
      "https://www.gstatic.com/_/mss/boq-identity/_/js/k=boq-identity.AccountsSignInUi.en.3.O.js",
      500,
      4113.8,
      "script",
      210000,
    ],
    [
      "https://www.gstatic.com/_/mss/boq-identity/_/js/k=boq-identity.AccountsSignInUi.en.4.O.js",
      600,
      4111.6,
      "script",
      190000,
    ],
    [
      "https://accounts.google.com/v3/signin/_/AccountsSignInUi/browserinfo",
      800,
      40,
      "xmlhttprequest",
      1200,
    ],
    [
      "https://www.gstatic.com/images/branding/googlelogo/2x/googlelogo_color_74x24dp.png",
      900,
      120,
      "img",
      3500,
    ],
  ]) {
    entries.push(
      brandEntry(
        {
          name,
          entryType: "resource",
          startTime: t0,
          duration: dur,
          initiatorType: kind,
          nextHopProtocol: "h2",
          workerStart: 0,
          redirectStart: 0,
          redirectEnd: 0,
          fetchStart: t0,
          domainLookupStart: t0,
          domainLookupEnd: t0,
          connectStart: t0,
          connectEnd: t0,
          secureConnectionStart: t0,
          requestStart: t0 + 1,
          responseStart: t0 + 10,
          responseEnd: t0 + dur,
          transferSize: xfer,
          encodedBodySize: Math.floor(xfer * 0.95),
          decodedBodySize: Math.floor(xfer * 0.95),
          serverTiming: [],
          toJSON() {
            return { ...this };
          },
        },
        "PerformanceResourceTiming"
      )
    );
  }

  const ensureFn = (name, fn) => {
    if (typeof perfProto[name] === "function") return;
    try {
      Object.defineProperty(perfProto, name, {
        configurable: true,
        enumerable: true,
        writable: true,
        value: fn,
      });
      try {
        const own = Object.getOwnPropertyDescriptor(perf, name);
        if (own?.configurable) delete perf[name];
      } catch {
        /* ignore */
      }
      win.__fpPerfFns = win.__fpPerfFns || [];
      win.__fpPerfFns.push(fn);
    } catch {
      try {
        Object.defineProperty(perfProto, name, {
          configurable: true,
          enumerable: true,
          writable: true,
          value: fn,
        });
      } catch {
        /* ignore */
      }
    }
  };

  ensureFn("getEntries", function getEntries() {
    return entries.slice();
  });
  ensureFn("getEntriesByType", function getEntriesByType(type) {
    const t = String(type || "");
    return entries.filter((e) => e.entryType === t);
  });
  ensureFn("getEntriesByName", function getEntriesByName(name, type) {
    const n = String(name || "");
    return entries.filter(
      (e) => e.name === n && (!type || e.entryType === String(type))
    );
  });
  ensureFn("clearResourceTimings", function clearResourceTimings() {
    for (let i = entries.length - 1; i >= 0; i--) {
      if (entries[i].entryType === "resource") entries.splice(i, 1);
    }
  });
  ensureFn("setResourceTimingBufferSize", function setResourceTimingBufferSize() {});
  ensureFn("mark", function mark(name) {
    entries.push(
      brandEntry(
        {
          name: String(name || ""),
          entryType: "mark",
          startTime: typeof perf.now === "function" ? perf.now() : 0,
          duration: 0,
          toJSON() {
            return { ...this };
          },
        },
        "PerformanceMark"
      )
    );
  });
  ensureFn("measure", function measure(name, startMark, endMark) {
    entries.push(
      brandEntry(
        {
          name: String(name || ""),
          entryType: "measure",
          startTime: 0,
          duration: 1,
          detail: null,
          toJSON() {
            return { ...this };
          },
        },
        "PerformanceMeasure"
      )
    );
  });
  ensureFn("clearMarks", function clearMarks() {
    for (let i = entries.length - 1; i >= 0; i--) {
      if (entries[i].entryType === "mark") entries.splice(i, 1);
    }
  });
  ensureFn("clearMeasures", function clearMeasures() {
    for (let i = entries.length - 1; i >= 0; i--) {
      if (entries[i].entryType === "measure") entries.splice(i, 1);
    }
  });
  ensureFn("toJSON", function toJSON() {
    return {
      timeOrigin: origin,
      timing: perf.timing,
      navigation: perf.navigation,
    };
  });
  reorderPerformancePrototype(perfProto);
}

// BotGuard runs its VM in /_/bscframe and calls this clock thousands of times.
// Blink reduces both values to 100us; jsdom exposes higher-resolution hrtime.
function installBscframePerformanceClock(win) {
  const perf = win?.performance;
  const proto = perf && Object.getPrototypeOf(perf);
  if (!perf || !proto || typeof win.Proxy !== "function") return;

  const quantize = (value) => Math.floor(Number(value) * 10) / 10;
  try {
    const desc = Object.getOwnPropertyDescriptor(proto, "now");
    if (desc?.configurable && typeof desc.value === "function") {
      const proxy = new win.Proxy(desc.value, {
        apply(target, thisArg, args) {
          return quantize(Reflect.apply(target, thisArg, args));
        },
      });
      Object.defineProperty(proto, "now", { ...desc, value: proxy });
    }
  } catch {
    /* ignore */
  }
  try {
    const desc = Object.getOwnPropertyDescriptor(proto, "timeOrigin");
    if (desc?.configurable && typeof desc.get === "function") {
      const proxy = new win.Proxy(desc.get, {
        apply(target, thisArg, args) {
          return quantize(Reflect.apply(target, thisArg, args));
        },
      });
      Object.defineProperty(proto, "timeOrigin", { ...desc, get: proxy });
    }
  } catch {
    /* ignore */
  }
}

export const SPEECH_VOICES = [
  { name: "Microsoft David - English (United States)", lang: "en-US", localService: true, default: true, voiceURI: "Microsoft David - English (United States)" },
  { name: "Microsoft Zira - English (United States)", lang: "en-US", localService: true, default: false, voiceURI: "Microsoft Zira - English (United States)" },
  { name: "Google US English", lang: "en-US", localService: false, default: false, voiceURI: "Google US English" },
  { name: "Google UK English Female", lang: "en-GB", localService: false, default: false, voiceURI: "Google UK English Female" },
  { name: "Google UK English Male", lang: "en-GB", localService: false, default: false, voiceURI: "Google UK English Male" },
];

export const OPENAUTH = {
  authorizeBase:
    "https://auth.opencode.ai/authorize?client_id=app&redirect_uri=" +
    encodeURIComponent("https://opencode.ai/auth/callback") +
    "&response_type=code&state=",
  googleAuthorize: "https://auth.opencode.ai/google/authorize",
  googleCallback: "https://auth.opencode.ai/google/callback",
  googleClientId: "131418603332-hnkfdj4oosqk62h0q7ruk7hvabs9r4uv.apps.googleusercontent.com",
};

export const RPC = {
  email: "MI613e",
  password: "B4hajb",
  batchPath: "/v3/signin/_/AccountsSignInUi/data/batchexecute",
  browserInfoPath: "/v3/signin/_/AccountsSignInUi/browserinfo",
  sourceIdentifier: "/v3/signin/identifier",
  sourcePassword: "/v3/signin/challenge/pwd",
};

export const GOOGLE_BATCH_HEADERS = {
  Accept: "*/*",
  "Accept-Language": "en-US,en;q=0.9",
  "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8",
  Origin: "https://accounts.google.com",
  "X-Same-Domain": "1",
  "x-goog-ext-278367001-jspb": '["GeneralOAuthFlow"]',
};

export const SEC_CH_HEADERS = {
  "sec-ch-ua": '"Not;A=Brand";v="8", "Chromium";v="150", "Google Chrome";v="150"',
  "sec-ch-ua-mobile": "?0",
  "sec-ch-ua-platform": '"Windows"',
  "sec-ch-ua-platform-version": '"19.0.0"',
  "sec-ch-ua-arch": '"x86"',
  "sec-ch-ua-bitness": '"64"',
  "sec-ch-ua-form-factors": '"Desktop"',
  "sec-ch-ua-full-version": '"150.0.7871.115"',
  "sec-ch-ua-full-version-list":
    '"Not;A=Brand";v="8.0.0.0", "Chromium";v="150.0.7871.115", "Google Chrome";v="150.0.7871.115"',
  "sec-ch-ua-model": '""',
  "sec-ch-ua-wow64": "?0",
};

export function mulberry32(a) {
  return function () {
    let t = (a += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function googExtDshHeader(dsh, service = "lso") {
  return JSON.stringify([dsh, service]);
}

let _deviceId;
export function chromeIdConsistencyHeader() {
  if (!_deviceId) {
    _deviceId = "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
      const r = (Math.random() * 16) | 0;
      const v = c === "x" ? r : (r & 0x3) | 0x8;
      return v.toString(16);
    });
  }
  return (
    "version=1,client_id=77185425430.apps.googleusercontent.com,device_id=" +
    _deviceId +
    ",signin_mode=all_accounts,signout_mode=show_confirmation"
  );
}

/**
 * Build Google accounts XHR headers.
 * Match live Chrome: minimal set (no sec-ch flood), Referer origin root,
 * ensure OTZ cookie if missing (timezone offset cookie Chrome sets).
 */
export function buildGoogleXhrHeaders({ dsh, cookie, referer, extra = {} } = {}) {
  let cookieStr = cookie || "";
  // OTZ is present on successful browser MI requests; synthesize if absent.
  // Live Chrome on this host: OTZ=8685782_24_24__24_ (timezone window cookie).
  if (!/(?:^|;\s*)OTZ=/.test(cookieStr)) {
    const otz = chromeOtzValue();
    cookieStr = cookieStr ? `${cookieStr}; OTZ=${otz}` : `OTZ=${otz}`;
  }
  return {
    Accept: "*/*",
    "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8",
    Origin: "https://accounts.google.com",
    Referer: "https://accounts.google.com/",
    "User-Agent": CHROME_UA,
    Cookie: cookieStr,
    "X-Same-Domain": "1",
    "X-Chrome-ID-Consistency-Request": chromeIdConsistencyHeader(),
    "x-goog-ext-278367001-jspb": '["GeneralOAuthFlow"]',
    "x-goog-ext-391502476-jspb": googExtDshHeader(dsh || ""),
    ...SEC_CH_HEADERS,
    ...extra,
  };
}

// js-reverse oracle (2026-07-14) on the current Chrome 150 identifier page:
// csi.tran=16, onloadT-startE≈400ms, and loadTimes spans <1s on h2.
//
// host_probe_ab / chrome-devtools reverse: BG calls chrome.csi once during mint.
// Prior CHROME_CSI/LOAD_TIMES burned Math.random on every call → inflated
// Math.random mint counts vs Blink native csi (no JS PRNG). Keep deterministic
// offsets from Date.now / performance.now only — no Math.random.
export const CHROME_CSI = () => {
  // Keep the process/page clock dynamic; Chrome reports pageT near its
  // performance clock rather than a fixed wall-clock constant.
  const now = Date.now();
  let pageT = 16830.1;
  try {
    if (typeof performance !== "undefined" && typeof performance.now === "function") {
      // Prefer live perf clock when available (Blink csi.pageT tracks process time).
      const n = performance.now();
      if (Number.isFinite(n) && n > 1000) pageT = n;
    }
  } catch {
    /* keep default */
  }
  const startE = now - Math.floor(pageT);
  const onloadT = startE + 400;
  return {
    startE,
    onloadT,
    pageT,
    tran: 16,
  };
};

export const CHROME_LOAD_TIMES = () => {
  // Seconds since epoch (Chrome loadTimes uses double seconds).
  // Current Chrome oracle: request→finish is roughly 0.75s on h2.
  // No Math.random — host_probe_ab residual was PRNG burn inside csi/loadTimes.
  const finish = Date.now() / 1000;
  const requestTime = finish - 0.75;
  const startLoadTime = requestTime;
  const commitLoadTime = requestTime + 0.17;
  const firstPaintTime = commitLoadTime + 0.13;
  const finishDocumentLoadTime = requestTime + 0.4;
  const finishLoadTime = requestTime + 0.75;
  return {
    requestTime,
    startLoadTime,
    commitLoadTime,
    finishDocumentLoadTime,
    finishLoadTime,
    firstPaintTime,
    firstPaintAfterLoadTime: 0,
    navigationType: "Other",
    wasFetchedViaSpdy: true,
    wasNpnNegotiated: true,
    npnNegotiatedProtocol: "h2",
    wasAlternateProtocolAvailable: false,
    connectionInfo: "h2",
  };
};

function define(obj, key, getter) {
  try {
    Object.defineProperty(obj, key, {
      configurable: true,
      enumerable: true,
      get: getter,
    });
  } catch {
    try {
      obj[key] = getter();
    } catch {
      /* ignore */
    }
  }
}

/**
 * Chrome puts navigator/screen getters on the prototype (Navigator.prototype),
 * NOT as own properties. BotGuard probes Object.getOwnPropertyDescriptor(
 * Navigator.prototype, 'userAgent') and own-only defines leave proto as jsdom
 * defaults. Own properties also shadow proto and change enumeration.
 * Layout must match Chrome: getter on prototype only, delete own if present.
 */
function defineNav(win, key, getter) {
  const nav = win.navigator;
  if (!nav) return;
  // Chrome: Function.prototype.toString(getter) → "function get userAgent() { [native code] }"
  // with .name === "get userAgent". Anonymous / arrow getters → name "" (snap_all_ops residual).
  let getFn = getter;
  try {
    if (typeof getter === "function" && getter.name !== "get " + key) {
      // Named function expression: name is "get userAgent" style after defineProperty
      const named = {
        ["get " + key]: function () {
          return getter.call(this);
        },
      }["get " + key];
      try {
        Object.defineProperty(named, "name", {
          value: "get " + key,
          configurable: true,
        });
      } catch {
        /* ignore */
      }
      getFn = named;
      try {
        win.__fpMarkNative?.(named, "get " + key);
      } catch {
        /* ignore */
      }
    }
  } catch {
    getFn = getter;
  }
  let onProto = false;
  try {
    const Ctor = win.Navigator || nav.constructor;
    const proto = Ctor && Ctor.prototype;
    if (proto) {
      Object.defineProperty(proto, key, {
        configurable: true,
        enumerable: true,
        get: getFn,
      });
      onProto = true;
    }
  } catch {
    /* fall through */
  }
  // Remove own so descriptor layout matches Chrome (own: null, proto: getter)
  try {
    if (Object.prototype.hasOwnProperty.call(nav, key)) {
      delete nav[key];
    }
  } catch {
    /* ignore */
  }
  if (!onProto) define(nav, key, getFn);
}

function defineScreen(win, key, getter) {
  const scr = win.screen;
  if (!scr) return;
  let onProto = false;
  try {
    const Ctor = win.Screen || scr.constructor;
    const proto = Ctor && Ctor.prototype;
    if (proto) {
      Object.defineProperty(proto, key, {
        configurable: true,
        enumerable: true,
        get: getter,
      });
      onProto = true;
    }
  } catch {
    /* fall through */
  }
  try {
    if (Object.prototype.hasOwnProperty.call(scr, key)) {
      delete scr[key];
    }
  } catch {
    /* ignore */
  }
  if (!onProto) define(scr, key, getter);
}

let _headlessGl;
function createHeadlessGl() {
  if (_headlessGl !== undefined) return _headlessGl;
  try {
    _headlessGl = require("gl");
  } catch {
    _headlessGl = null;
  }
  return _headlessGl;
}

// Live Chrome WebGL limits from chrome_gl_full.json (this host, ANGLE RTX 3080).
// WebGL1 enums (verified against capture p-values):
//   MAX_VIEWPORT_DIMS=0x0D3A(3386) → Int32Array[32767,32767]  (was wrongly scalar 16384)
//   MAX_RENDERBUFFER_SIZE=0x84E8(34024) → 16384
//   MAX_VERTEX_UNIFORM_VECTORS=0x8DFB(36347) → 4095
//   MAX_VARYING_VECTORS=0x8DFC(36348) → 30
//   MAX_FRAGMENT_UNIFORM_VECTORS=0x8DFD(36349) → 1024  (NOT 4095)
//   MAX_VERTEX_TEXTURE_IMAGE_UNITS=0x8B4C(35660) → 16
//   MAX_COMBINED_TEXTURE_IMAGE_UNITS=0x8B4D(35661) → 32
// headless-gl also wrong on DEPTH_BITS (32 vs 24) and SAMPLES (0 vs 4).
const WEBGL_PARAM_OVERRIDES = {
  0x0d56: 24, // DEPTH_BITS
  0x0d57: 0, // STENCIL_BITS
  0x0d33: 16384, // MAX_TEXTURE_SIZE
  0x851c: 16384, // MAX_CUBE_MAP_TEXTURE_SIZE
  0x84e8: 16384, // MAX_RENDERBUFFER_SIZE
  0x8869: 16, // MAX_VERTEX_ATTRIBS
  0x8dfb: 4095, // MAX_VERTEX_UNIFORM_VECTORS
  0x8dfc: 30, // MAX_VARYING_VECTORS
  0x8dfd: 1024, // MAX_FRAGMENT_UNIFORM_VECTORS
  0x8872: 16, // MAX_TEXTURE_IMAGE_UNITS
  0x8b4c: 16, // MAX_VERTEX_TEXTURE_IMAGE_UNITS
  0x8b4d: 32, // MAX_COMBINED_TEXTURE_IMAGE_UNITS
  0x0d52: 8, // RED_BITS
  0x0d53: 8, // GREEN_BITS
  0x0d54: 8, // BLUE_BITS
  0x0d55: 8, // ALPHA_BITS
  0x0d50: 4, // SUBPIXEL_BITS
  0x80a9: 4, // SAMPLES
  0x80a8: 1, // SAMPLE_BUFFERS
};

// Multi-value getParameter results — must be typed arrays like Chrome, not scalars/Arrays.
const WEBGL_PARAM_ARRAY_OVERRIDES = {
  0x0d3a: () => new Int32Array([32767, 32767]), // MAX_VIEWPORT_DIMS
  0x846d: () => new Float32Array([1, 1024]), // ALIASED_POINT_SIZE_RANGE
  0x846e: () => new Float32Array([1, 1]), // ALIASED_LINE_WIDTH_RANGE
};

// Live Chrome extension list (35 entries) from chrome_gl_full.json
export const CHROME_WEBGL_EXTENSIONS = [
  "ANGLE_instanced_arrays",
  "EXT_blend_minmax",
  "EXT_clip_control",
  "EXT_color_buffer_half_float",
  "EXT_depth_clamp",
  "EXT_disjoint_timer_query",
  "EXT_float_blend",
  "EXT_frag_depth",
  "EXT_polygon_offset_clamp",
  "EXT_sRGB",
  "EXT_shader_texture_lod",
  "EXT_texture_compression_bptc",
  "EXT_texture_compression_rgtc",
  "EXT_texture_filter_anisotropic",
  "EXT_texture_mirror_clamp_to_edge",
  "KHR_parallel_shader_compile",
  "OES_element_index_uint",
  "OES_fbo_render_mipmap",
  "OES_standard_derivatives",
  "OES_texture_float",
  "OES_texture_float_linear",
  "OES_texture_half_float",
  "OES_texture_half_float_linear",
  "OES_vertex_array_object",
  "WEBGL_blend_func_extended",
  "WEBGL_color_buffer_float",
  "WEBGL_compressed_texture_s3tc",
  "WEBGL_compressed_texture_s3tc_srgb",
  "WEBGL_debug_renderer_info",
  "WEBGL_debug_shaders",
  "WEBGL_depth_texture",
  "WEBGL_draw_buffers",
  "WEBGL_lose_context",
  "WEBGL_multi_draw",
  "WEBGL_polygon_mode",
];

/**
 * headless-gl is native and only accepts Node-realm ArrayBuffers / TypedArrays.
 * jsdom has its own realm (window.Uint8Array ≠ global Uint8Array), so
 * gl.readPixels / bufferData with jsdom typed arrays silently fail (INVALID_VALUE 1281)
 * and leave zeros — classic BotGuard WebGL fingerprint kill.
 */
function toNodeTypedArray(value) {
  if (value == null || typeof value !== "object") return value;
  if (value instanceof ArrayBuffer) return value;
  if (ArrayBuffer.isView(value)) {
    const name = value.constructor?.name || "Uint8Array";
    const Ctor = globalThis[name] || Uint8Array;
    // Same-realm fast path
    if (value instanceof Ctor && value.buffer instanceof ArrayBuffer) return value;
    const copy = new Ctor(value.length);
    copy.set(value);
    return copy;
  }
  return value;
}

function copyIntoTypedArray(dst, src) {
  if (!dst || !src) return;
  const n = Math.min(dst.length, src.length);
  for (let i = 0; i < n; i++) dst[i] = src[i];
}

/**
 * Functions installed after spoofNativeToString (getContext, GL bridges, getImageData)
 * must still report [native code]. win.__fpMarkNative is set by spoofNativeToString.
 */
function markNativeLater(win, fn, name) {
  if (!win || typeof fn !== "function") return;
  try {
    if (typeof win.__fpMarkNative === "function") win.__fpMarkNative(fn, name);
  } catch {
    /* ignore */
  }
}

/**
 * Match live Chrome BotGuard WebGL probes on this host:
 * - getExtension('WEBGL_debug_renderer_info') → present
 * - getParameter(0x9246) → full ANGLE NVIDIA string (RTX 3080 captured live)
 * - VENDOR/RENDERER stay WebKit-labeled
 * - strip STACKGL_* private extensions from headless-gl
 * - numeric limits match Chrome ANGLE (DEPTH_BITS 24, frag uniforms 4095)
 * - supported extension list matches live Chrome 35 entries
 * - bridge jsdom↔Node typed arrays for readPixels / bufferData / texImage2d
 */
/**
 * headless-gl returns a plain object (toString → [object Object],
 * constructor.name → "bound WebGLRenderingContext"). Chrome returns a real
 * WebGLRenderingContext instance: toString → [object WebGLRenderingContext].
 * BotGuard fingerprints that — wrap as a proper class instance.
 */
function chromeWrapGlContext(win, gl) {
  if (!gl || gl.__fpGlWrapped) return gl;
  try {
    // Ensure WebGLRenderingContext constructor exists on window
    if (typeof win.WebGLRenderingContext !== "function") {
      function WebGLRenderingContext() {
        throw new TypeError("Illegal constructor");
      }
      Object.defineProperty(WebGLRenderingContext, "name", {
        value: "WebGLRenderingContext",
        configurable: true,
      });
      win.WebGLRenderingContext = WebGLRenderingContext;
    }
    const Ctor = win.WebGLRenderingContext;
    // Instance that passes instanceof + toStringTag
    const inst = Object.create(Ctor.prototype);
    // Copy all enumerable + own props (methods, constants) onto instance
    const seen = new Set();
    let cur = gl;
    while (cur && cur !== Object.prototype) {
      for (const k of Reflect.ownKeys(cur)) {
        if (seen.has(k)) continue;
        seen.add(k);
        try {
          const d = Object.getOwnPropertyDescriptor(cur, k);
          if (!d) continue;
          if (typeof d.value === "function") {
            // bind so `this` stays the raw gl for native headless-gl methods
            const fn = d.value.bind(gl);
            Object.defineProperty(inst, k, {
              configurable: true,
              enumerable: true,
              writable: true,
              value: fn,
            });
          } else if (d.get || d.set) {
            Object.defineProperty(inst, k, {
              configurable: true,
              enumerable: d.enumerable,
              get: d.get ? d.get.bind(gl) : undefined,
              set: d.set ? d.set.bind(gl) : undefined,
            });
          } else {
            Object.defineProperty(inst, k, {
              configurable: true,
              enumerable: d.enumerable !== false,
              writable: true,
              value: d.value,
            });
          }
        } catch {
          /* ignore */
        }
      }
      cur = Object.getPrototypeOf(cur);
    }
    try {
      Object.defineProperty(inst, Symbol.toStringTag, {
        configurable: true,
        value: "WebGLRenderingContext",
      });
    } catch {
      /* ignore */
    }
    try {
      Object.defineProperty(inst, "constructor", {
        configurable: true,
        enumerable: false,
        writable: true,
        value: Ctor,
      });
    } catch {
      /* ignore */
    }
    inst.__fpGlWrapped = true;
    inst.__fpRawGl = gl;
    return inst;
  } catch {
    return gl;
  }
}

function patchWebGLContext(gl) {
  if (!gl || gl.__fpWebgl) return gl;
  gl.__fpWebgl = true;
  // Chrome: getParameter(0x9245/0x9246) returns null until WEBGL_debug_renderer_info
  // is obtained via getExtension. Returning unmasked strings without that step
  // is a detectable jsdom leak (gl_param_compare: chrome null, jsdom always string).
  let debugEnabled = false;
  const debugExt = {
    UNMASKED_VENDOR_WEBGL: 0x9245,
    UNMASKED_RENDERER_WEBGL: 0x9246,
  };

  // Cross-realm TypedArray bridge — must wrap before any BotGuard draw/read.
  try {
    const origReadPixels = gl.readPixels?.bind(gl);
    if (origReadPixels) {
      gl.readPixels = function (x, y, w, h, format, type, pixels, ...rest) {
        const nodePixels = toNodeTypedArray(pixels);
        const r = origReadPixels(x, y, w, h, format, type, nodePixels, ...rest);
        if (nodePixels !== pixels && pixels && typeof pixels.length === "number") {
          copyIntoTypedArray(pixels, nodePixels);
        }
        return r;
      };
    }
    const origBufferData = gl.bufferData?.bind(gl);
    if (origBufferData) {
      gl.bufferData = function (target, dataOrSize, usage, ...rest) {
        return origBufferData(target, toNodeTypedArray(dataOrSize), usage, ...rest);
      };
    }
    const origBufferSubData = gl.bufferSubData?.bind(gl);
    if (origBufferSubData) {
      gl.bufferSubData = function (target, offset, data, ...rest) {
        return origBufferSubData(target, offset, toNodeTypedArray(data), ...rest);
      };
    }
    for (const name of [
      "texImage2D",
      "texSubImage2D",
      "compressedTexImage2D",
      "compressedTexSubImage2D",
      "readBuffer",
    ]) {
      const orig = gl[name]?.bind(gl);
      if (!orig) continue;
      gl[name] = function (...args) {
        const mapped = args.map((a) =>
          a && typeof a === "object" && ArrayBuffer.isView(a) ? toNodeTypedArray(a) : a
        );
        return orig(...mapped);
      };
    }
  } catch {
    /* ignore */
  }

  const origGetParameter = gl.getParameter?.bind(gl);
  if (origGetParameter) {
    gl.getParameter = function (pname) {
      if (pname === 0x1f00 || pname === gl.VENDOR) return WEBGL_PARAMS.vendor;
      if (pname === 0x1f01 || pname === gl.RENDERER) return WEBGL_PARAMS.renderer;
      if (pname === 0x1f02 || pname === gl.VERSION) return WEBGL_PARAMS.version;
      if (pname === 0x8b8c || pname === gl.SHADING_LANGUAGE_VERSION)
        return WEBGL_PARAMS.shadingLanguageVersion;
      // Unmasked only after extension enable (Chrome semantics)
      if (pname === 0x9245 || pname === debugExt.UNMASKED_VENDOR_WEBGL) {
        return debugEnabled ? WEBGL_PARAMS.unmaskedVendor : null;
      }
      if (pname === 0x9246 || pname === debugExt.UNMASKED_RENDERER_WEBGL) {
        return debugEnabled ? WEBGL_PARAMS.unmaskedRenderer : null;
      }
      if (Object.prototype.hasOwnProperty.call(WEBGL_PARAM_ARRAY_OVERRIDES, pname)) {
        return WEBGL_PARAM_ARRAY_OVERRIDES[pname]();
      }
      if (Object.prototype.hasOwnProperty.call(WEBGL_PARAM_OVERRIDES, pname)) {
        return WEBGL_PARAM_OVERRIDES[pname];
      }
      // Named constants may differ across headless-gl / jsdom — prefer numeric map
      try {
        if (pname === gl.DEPTH_BITS) return 24;
        if (pname === gl.MAX_FRAGMENT_UNIFORM_VECTORS) return 1024;
        if (pname === gl.MAX_VERTEX_UNIFORM_VECTORS) return 4095;
        if (pname === gl.MAX_VARYING_VECTORS) return 30;
        if (pname === gl.MAX_TEXTURE_SIZE) return 16384;
        if (pname === gl.MAX_VIEWPORT_DIMS) return new Int32Array([32767, 32767]);
        if (pname === gl.SAMPLES) return 4;
        if (pname === gl.SAMPLE_BUFFERS) return 1;
      } catch {
        /* ignore */
      }
      try {
        return origGetParameter(pname);
      } catch {
        return null;
      }
    };
  }
  const origGetExtension = gl.getExtension?.bind(gl);
  if (origGetExtension) {
    gl.getExtension = function (name) {
      if (name === "WEBGL_debug_renderer_info") {
        debugEnabled = true;
        return debugExt;
      }
      try {
        const r = origGetExtension(name);
        if (r && String(name).startsWith("STACKGL_")) return null;
        // Missing Chrome-only extensions: return non-null empty object
        // only for feature presence checks BotGuard does after getSupportedExtensions
        if (!r && CHROME_WEBGL_EXTENSIONS.includes(name)) {
          return { __stub: true };
        }
        return r;
      } catch {
        if (CHROME_WEBGL_EXTENSIONS.includes(name)) return { __stub: true };
        return null;
      }
    };
  }
  const origGetSupported = gl.getSupportedExtensions?.bind(gl);
  if (origGetSupported) {
    gl.getSupportedExtensions = function () {
      return CHROME_WEBGL_EXTENSIONS.slice();
    };
  }
  // headless-gl omits Chrome attrs (antialias/desync/powerPreference/xrCompatible)
  // and exposes preferLowPowerToHighPerformance which Chrome dropped.
  const chromeAttrs = {
    alpha: true,
    antialias: true,
    depth: true,
    desynchronized: false,
    failIfMajorPerformanceCaveat: false,
    powerPreference: "default",
    premultipliedAlpha: true,
    preserveDrawingBuffer: true,
    stencil: false,
    xrCompatible: false,
  };
  try {
    gl.getContextAttributes = function () {
      return { ...chromeAttrs };
    };
  } catch {
    /* ignore */
  }
  // Shader precision format: match ANGLE Chrome (all HIGH_* full range).
  // headless-gl often returns different precision — BotGuard may hash this.
  try {
    const origPrec = gl.getShaderPrecisionFormat?.bind(gl);
    if (origPrec) {
      gl.getShaderPrecisionFormat = function (shaderType, precisionType) {
        // Chrome ANGLE on this host: HIGH_FLOAT/INT = range 127/31 precision 23/0
        // MEDIUM/LOW same as HIGH for float on D3D11 ANGLE.
        const HIGH = { rangeMin: 127, rangeMax: 127, precision: 23 };
        const HIGH_INT = { rangeMin: 31, rangeMax: 30, precision: 0 };
        // Use numeric WebGL enums
        const HIGH_FLOAT = 0x8df2;
        const MEDIUM_FLOAT = 0x8df1;
        const LOW_FLOAT = 0x8df0;
        const HIGH_INT_E = 0x8df5;
        const MEDIUM_INT = 0x8df4;
        const LOW_INT = 0x8df3;
        if (
          precisionType === HIGH_FLOAT ||
          precisionType === MEDIUM_FLOAT ||
          precisionType === LOW_FLOAT
        ) {
          return { ...HIGH };
        }
        if (
          precisionType === HIGH_INT_E ||
          precisionType === MEDIUM_INT ||
          precisionType === LOW_INT
        ) {
          return { ...HIGH_INT };
        }
        try {
          return origPrec(shaderType, precisionType);
        } catch {
          return { rangeMin: 127, rangeMax: 127, precision: 23 };
        }
      };
    }
  } catch {
    /* ignore */
  }
  return gl;
}

function patchWebGLPrototype(proto) {
  if (!proto || proto.__fpWebglProto) return;
  proto.__fpWebglProto = true;
  const debugExt = { UNMASKED_VENDOR_WEBGL: 0x9245, UNMASKED_RENDERER_WEBGL: 0x9246 };
  const origGetParameter = proto.getParameter;
  if (origGetParameter) {
    proto.getParameter = function (pname) {
      if (pname === 0x1f00) return WEBGL_PARAMS.vendor;
      if (pname === 0x1f01) return WEBGL_PARAMS.renderer;
      if (pname === 0x1f02) return WEBGL_PARAMS.version;
      if (pname === 0x8b8c) return WEBGL_PARAMS.shadingLanguageVersion;
      // Prefer per-context patchWebGLContext; prototype path still gates unmasked
      if (pname === 0x9245 || pname === 0x9246) {
        if (this && this.__fpDebugEnabled) {
          return pname === 0x9245
            ? WEBGL_PARAMS.unmaskedVendor
            : WEBGL_PARAMS.unmaskedRenderer;
        }
        return null;
      }
      if (Object.prototype.hasOwnProperty.call(WEBGL_PARAM_ARRAY_OVERRIDES, pname)) {
        return WEBGL_PARAM_ARRAY_OVERRIDES[pname]();
      }
      if (Object.prototype.hasOwnProperty.call(WEBGL_PARAM_OVERRIDES, pname)) {
        return WEBGL_PARAM_OVERRIDES[pname];
      }
      try {
        return origGetParameter.call(this, pname);
      } catch {
        return null;
      }
    };
  }
  const origGetExtension = proto.getExtension;
  if (origGetExtension) {
    proto.getExtension = function (name) {
      if (name === "WEBGL_debug_renderer_info") {
        try {
          this.__fpDebugEnabled = true;
        } catch {
          /* ignore */
        }
        return debugExt;
      }
      if (String(name).startsWith("STACKGL_")) return null;
      try {
        const r = origGetExtension.call(this, name);
        if (!r && CHROME_WEBGL_EXTENSIONS.includes(name)) return { __stub: true };
        return r;
      } catch {
        if (CHROME_WEBGL_EXTENSIONS.includes(name)) return { __stub: true };
        return null;
      }
    };
  }
  const origGetSupported = proto.getSupportedExtensions;
  if (origGetSupported) {
    proto.getSupportedExtensions = function () {
      return CHROME_WEBGL_EXTENSIONS.slice();
    };
  }
}

/**
 * Apply Chrome fingerprint onto a window-like object (jsdom window).
 */
export function applyChromeFingerprint(win, opts = {}) {
  if (!win || typeof win !== "object") throw new TypeError("applyChromeFingerprint: win required");
  // Idempotent: re-applying reinstalls Function.prototype.toString with empty map
  // and loses native marks (Error wrappers show source → BotGuard reject).
  if (win.__FINGERPRINT_APPLIED__) return win;
  const ua = opts.userAgent || CHROME_UA;
  const rand = mulberry32(FINGERPRINT_SEED);

  const nav = win.navigator;
  if (!nav) throw new Error('window.navigator missing');
  // Chrome: these live on Navigator.prototype (not own). Use defineNav.
  defineNav(win, "userAgent", () => ua);
  defineNav(win, "appVersion", () => "5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/150.0.0.0 Safari/537.36");
  defineNav(win, "platform", () => PLATFORM);
  defineNav(win, "vendor", () => "Google Inc.");
  defineNav(win, "language", () => "zh-CN");
  defineNav(win, "languages", () => Object.freeze(["zh-CN", "zh"]));
  defineNav(win, "webdriver", () => false);
  defineNav(win, "hardwareConcurrency", () => NAV_HARDWARE.hardwareConcurrency);
  defineNav(win, "deviceMemory", () => NAV_HARDWARE.deviceMemory);
  defineNav(win, "maxTouchPoints", () => NAV_HARDWARE.maxTouchPoints);
  defineNav(win, "cookieEnabled", () => true);
  defineNav(win, "onLine", () => true);
  defineNav(win, "pdfViewerEnabled", () => true);
  defineNav(win, "productSub", () => "20030107");
  defineNav(win, "product", () => "Gecko");
  defineNav(win, "appCodeName", () => "Mozilla");
  defineNav(win, "appName", () => "Netscape");
  defineNav(win, "vendorSub", () => "");
  defineNav(win, "doNotTrack", () => null);

  try {
    // Live Chrome: PluginArray / MimeTypeArray host objects (not plain Array).
    // BotGuard can check constructor.name === 'PluginArray'.
    function PluginArray() {}
    function MimeTypeArray() {}
    function Plugin() {}
    function MimeType() {}
    const plugins = new PluginArray();
    const mimeTypes = new MimeTypeArray();
    const seenMime = new Set();
    let pIdx = 0;
    let mIdx = 0;
    for (const p of PLUGIN_TABLE) {
      const plugin = new Plugin();
      plugin.name = p.name;
      plugin.filename = p.filename;
      plugin.description = p.description;
      plugin.length = p.mimes.length;
      p.mimes.forEach((m, i) => {
        const mt = new MimeType();
        mt.type = m;
        mt.suffixes = "pdf";
        mt.description = "Portable Document Format";
        mt.enabledPlugin = plugin;
        if (!seenMime.has(m)) {
          seenMime.add(m);
          mimeTypes[mIdx++] = mt;
        }
        plugin[i] = mt;
      });
      plugins[pIdx++] = plugin;
    }
    for (let i = 0; i < PLUGIN_TABLE.length; i++) {
      const p = PLUGIN_TABLE[i];
      const plugin = plugins[i];
      if (plugin) {
        Object.defineProperty(plugins, p.name, {
          configurable: true,
          enumerable: true,
          value: plugin,
          writable: false,
        });
      }
    }
    for (let i = 0; i < mIdx; i++) {
      const mt = mimeTypes[i];
      if (mt?.type) {
        Object.defineProperty(mimeTypes, mt.type, {
          configurable: true,
          enumerable: true,
          value: mt,
          writable: false,
        });
      }
    }
    Object.defineProperty(PluginArray.prototype, "length", {
      get() {
        return pIdx;
      },
      enumerable: true,
      configurable: true,
    });
    PluginArray.prototype.item = function item(i) {
      return this[i] || null;
    };
    PluginArray.prototype.namedItem = function namedItem(n) {
      return this[n] || null;
    };
    PluginArray.prototype.refresh = function refresh() {};
    PluginArray.prototype[Symbol.iterator] = function values() {
      return Array.prototype[Symbol.iterator].call(
        Array.from({ length: this.length }, (_, i) => this[i])
      );
    };
    Object.defineProperty(MimeTypeArray.prototype, "length", {
      get() {
        return mIdx;
      },
      enumerable: true,
      configurable: true,
    });
    MimeTypeArray.prototype.item = function item(i) {
      return this[i] || null;
    };
    MimeTypeArray.prototype.namedItem = function namedItem(n) {
      return this[n] || null;
    };
    MimeTypeArray.prototype[Symbol.iterator] = function values() {
      return Array.prototype[Symbol.iterator].call(
        Array.from({ length: this.length }, (_, i) => this[i])
      );
    };
    // Make Array.isArray false
    Object.setPrototypeOf(plugins, PluginArray.prototype);
    Object.setPrototypeOf(mimeTypes, MimeTypeArray.prototype);
    // Chrome: Object.prototype.toString.call(plugins) → "[object PluginArray]"
    // (not "[object Object]"). body_writers residual: plugins×3 on chrome vs
    // ×1 on jsdom when brand fails early and skips namedItem/item probes.
    try {
      Object.defineProperty(PluginArray.prototype, Symbol.toStringTag, {
        value: "PluginArray",
        configurable: true,
      });
      Object.defineProperty(MimeTypeArray.prototype, Symbol.toStringTag, {
        value: "MimeTypeArray",
        configurable: true,
      });
      Object.defineProperty(Plugin.prototype, Symbol.toStringTag, {
        value: "Plugin",
        configurable: true,
      });
      Object.defineProperty(MimeType.prototype, Symbol.toStringTag, {
        value: "MimeType",
        configurable: true,
      });
    } catch {
      /* ignore */
    }
    // Named getters so Function.prototype.toString → "function get plugins() { [native code] }"
    // (BotGuard calls toString on the plugins getter — arrow fns leak.)
    //
    // probe_host_leaks_mint residual: jsdom leaves Navigator.prototype.plugins
    // brand-check getters. BG calling .get.call(wrongThis) throws:
    //   TypeError: 'get plugins' called on an object that is not a valid
    //   instance of Navigator.  at .../node_modules/jsdom/.../Navigator.js
    // That node_modules path enters Error.stack samples → host digest poison.
    // Override PROTOTYPE getters (not only own nav props) and never throw.
    function get_plugins() {
      return plugins;
    }
    function get_mimeTypes() {
      return mimeTypes;
    }
    // Rename for native-looking toString after spoofNativeToString marks them
    Object.defineProperty(get_plugins, "name", { value: "get plugins" });
    Object.defineProperty(get_mimeTypes, "name", { value: "get mimeTypes" });

    // Install on Navigator.prototype (Chrome layout) AND own nav
    const installPluginGetters = (target) => {
      try {
        Object.defineProperty(target, "plugins", {
          configurable: true,
          enumerable: true,
          get: get_plugins,
        });
        Object.defineProperty(target, "mimeTypes", {
          configurable: true,
          enumerable: true,
          get: get_mimeTypes,
        });
      } catch {
        /* ignore */
      }
    };
    try {
      const Ctor = win.Navigator || nav.constructor;
      if (Ctor?.prototype) installPluginGetters(Ctor.prototype);
    } catch {
      /* ignore */
    }
    installPluginGetters(nav);
    // Chrome exposes these getters on Navigator.prototype only. Remove the
    // jsdom instance shadow so own-property probes match the live realm.
    for (const key of ["plugins", "mimeTypes"]) {
      try {
        const own = Object.getOwnPropertyDescriptor(nav, key);
        if (own?.configurable) delete nav[key];
      } catch {
        /* ignore */
      }
    }

    // stash for spoofNativeToString
    nav.__fpPluginGetters = { get_plugins, get_mimeTypes };
    nav.__fpPlugins = plugins;
    nav.__fpMimeTypes = mimeTypes;
    // expose constructors on window like Chrome
    try {
      win.PluginArray = PluginArray;
      win.MimeTypeArray = MimeTypeArray;
      win.Plugin = Plugin;
      win.MimeType = MimeType;
    } catch {
      /* ignore */
    }
  } catch {
    /* ignore */
  }

  // Live headless Chrome extras on navigator
  if (!nav.scheduling) {
    nav.scheduling = {
      isInputPending: () => false,
      isFramePending: () => false,
    };
  }
  // Chrome: userActivation is a prototype getter → object with isActive/hasBeenActive
  defineNav(win, "userActivation", () => ({
    hasBeenActive: true,
    isActive: true,
  }));
  if (!nav.mediaCapabilities) {
    nav.mediaCapabilities = {
      decodingInfo: async () => ({
        supported: true,
        smooth: true,
        powerEfficient: true,
      }),
      encodingInfo: async () => ({
        supported: true,
        smooth: true,
        powerEfficient: true,
      }),
    };
  }
  if (!nav.mediaSession) {
    nav.mediaSession = {
      metadata: null,
      playbackState: "none",
      setActionHandler() {},
      setPositionState() {},
    };
  }
  if (!nav.ink) {
    nav.ink = { requestPresenter: async () => ({ update() {}, expectedImprovement: 0 }) };
  }
  if (!nav.webkitTemporaryStorage) {
    nav.webkitTemporaryStorage = {
      queryUsageAndQuota: (ok) => ok?.(0, STORAGE_ESTIMATE.quota),
      requestQuota: (_n, ok) => ok?.(STORAGE_ESTIMATE.quota),
    };
    nav.webkitPersistentStorage = nav.webkitTemporaryStorage;
  }
  if (!nav.windowControlsOverlay) {
    nav.windowControlsOverlay = {
      visible: false,
      getTitlebarAreaRect: () => ({ x: 0, y: 0, width: 0, height: 0 }),
      addEventListener() {},
      removeEventListener() {},
    };
  }

  // js-reverse oracle (2026-07-14): current headed Chrome 150 exposes the
  // complete low/high-entropy User-Agent Client Hints surface.
  const uaBrands = Object.freeze([
    { brand: "Not;A=Brand", version: "8" },
    { brand: "Chromium", version: "150" },
    { brand: "Google Chrome", version: "150" },
  ]);
  function NavigatorUAData() {}
  try {
    Object.defineProperty(NavigatorUAData.prototype, Symbol.toStringTag, {
      configurable: true,
      value: "NavigatorUAData",
    });
  } catch {
    /* ignore */
  }

  const uaGetter = (key, value) => {
    const getter = {
      ["get " + key]: function () {
        return value;
      },
    }["get " + key];
    try {
      Object.defineProperty(getter, "name", { value: "get " + key, configurable: true });
    } catch {
      /* ignore */
    }
    return getter;
  };
  for (const [key, value] of [
    ["brands", uaBrands],
    ["mobile", false],
    ["platform", "Windows"],
  ]) {
    try {
      Object.defineProperty(NavigatorUAData.prototype, key, {
        configurable: true,
        enumerable: true,
        get: uaGetter(key, value),
      });
    } catch {
      /* ignore */
    }
  }
  async function getHighEntropyValues(hints = []) {
    const out = {
      brands: this.brands,
      mobile: false,
      platform: "Windows",
      platformVersion: "19.0.0",
      architecture: "x86",
      bitness: "64",
      formFactors: ["Desktop"],
      model: "",
      uaFullVersion: "150.0.7871.115",
      fullVersionList: [
        { brand: "Not;A=Brand", version: "8.0.0.0" },
        { brand: "Chromium", version: "150.0.7871.115" },
        { brand: "Google Chrome", version: "150.0.7871.115" },
      ],
      wow64: false,
    };
    const filtered = { brands: out.brands, mobile: out.mobile, platform: out.platform };
    for (const h of hints) if (h in out) filtered[h] = out[h];
    return filtered;
  }
  function toJSON() {
    return { brands: this.brands, mobile: this.mobile, platform: this.platform };
  }
  Object.defineProperty(NavigatorUAData.prototype, "getHighEntropyValues", {
    configurable: true,
    enumerable: true,
    writable: true,
    value: getHighEntropyValues,
  });
  Object.defineProperty(NavigatorUAData.prototype, "toJSON", {
    configurable: true,
    enumerable: true,
    writable: true,
    value: toJSON,
  });
  const uaData = new NavigatorUAData();
  try {
    win.NavigatorUAData = NavigatorUAData;
  } catch {
    /* ignore */
  }
  defineNav(win, "userAgentData", () => uaData);

  // snap_all_ops (2026-07-14): chrome String(connection) →
  // "[object NetworkInformation]"; plain {} was "[object Object]" and
  // poisoned host digest / body length. Use branded host object.
  function NetworkInformation() {}
  try {
    Object.defineProperty(NetworkInformation.prototype, Symbol.toStringTag, {
      value: "NetworkInformation",
      configurable: true,
    });
  } catch {
    /* ignore */
  }
  const conn = Object.assign(new NetworkInformation(), {
    ...CONNECTION_INFO,
    addEventListener() {},
    removeEventListener() {},
    dispatchEvent() {
      return true;
    },
  });
  try {
    Object.setPrototypeOf(conn, NetworkInformation.prototype);
  } catch {
    /* ignore */
  }
  try {
    win.NetworkInformation = NetworkInformation;
  } catch {
    /* ignore */
  }
  defineNav(win, "connection", () => conn);

  // Named function declarations so toString can be spoofed as [native code]
  async function permissionsQuery({ name }) {
    return {
      state: PERMISSIONS_DEFAULT[name] || "prompt",
      onchange: null,
      addEventListener() {},
      removeEventListener() {},
    };
  }
  if (!nav.permissions) {
    nav.permissions = { query: permissionsQuery };
  }

  async function enumerateDevices() {
    // Live chrome-devtools on accounts (no mic permission): single audiooutput
    // with empty deviceId/label/groupId — not full default/communications set.
    if (process.env.OPENCODE_FULL_MEDIA_DEVICES === "1") {
      return MEDIA_DEVICES.map((d) => ({ ...d }));
    }
    return [{ deviceId: "", kind: "audiooutput", label: "", groupId: "" }];
  }
  async function getUserMedia() {
    throw Object.assign(new Error("Permission denied"), { name: "NotAllowedError" });
  }
  async function getDisplayMedia() {
    throw Object.assign(new Error("Permission denied"), { name: "NotAllowedError" });
  }
  {
    const mediaDevices = {
      enumerateDevices,
      getUserMedia,
      getDisplayMedia,
      addEventListener() {},
      removeEventListener() {},
    };
    defineNav(win, "mediaDevices", () => mediaDevices);
  }

  async function getBattery() {
    return {
      ...BATTERY_INFO,
      addEventListener() {},
      removeEventListener() {},
    };
  }
  nav.getBattery = getBattery;

  if (!nav.clipboard) {
    nav.clipboard = {
      readText: async () => "",
      writeText: async () => {},
      read: async () => [],
      write: async () => {},
    };
  }

  if (!nav.credentials) {
    nav.credentials = {
      get: async () => null,
      store: async () => {},
      create: async () => null,
      preventSilentAccess: async () => {},
    };
  }

  if (!nav.storage) {
    nav.storage = {
      estimate: async () => ({ ...STORAGE_ESTIMATE }),
      persist: async () => false,
      persisted: async () => false,
    };
  }

  if (!nav.locks) {
    nav.locks = {
      request: async (_n, cb) => cb({}),
      query: async () => ({ held: [], pending: [] }),
    };
  }
  if (!nav.wakeLock) {
    nav.wakeLock = {
      request: async () => ({
        released: false,
        release: async () => {},
        addEventListener() {},
        removeEventListener() {},
      }),
    };
  }
  if (!nav.gpu) nav.gpu = { requestAdapter: async () => null };
  // Live headless: navigator.keyboard is present (chrome_uadata_live)
  {
    const keyboard = {
      getLayoutMap: async () => new Map(),
      lock: async () => {},
      unlock: () => {},
    };
    defineNav(win, "keyboard", () => keyboard);
  }

  const deny = async () => {
    throw Object.assign(new Error("Not allowed"), { name: "NotAllowedError" });
  };
  if (!nav.hid) nav.hid = { getDevices: async () => [], requestDevice: deny, addEventListener() {}, removeEventListener() {} };
  if (!nav.usb) nav.usb = { getDevices: async () => [], requestDevice: deny, addEventListener() {}, removeEventListener() {} };
  if (!nav.serial) nav.serial = { getPorts: async () => [], requestPort: deny, addEventListener() {}, removeEventListener() {} };
  if (!nav.bluetooth) nav.bluetooth = { getAvailability: async () => false, requestDevice: deny };

  // navigator patched in place

  const scr = win.screen || {};
  for (const [k, v] of Object.entries(SCREEN_PROPS)) {
    if (k === "orientation") continue;
    defineScreen(win, k, () => v);
  }
  const orientation = {
    type: "landscape-primary",
    angle: 0,
    addEventListener() {},
    removeEventListener() {},
    unlock() {},
  };
  defineScreen(win, "orientation", () => orientation);
  // ensure availLeft/Top even if screen object ignored define
  try {
    defineScreen(win, "availLeft", () => 0);
    defineScreen(win, "availTop", () => 0);
  } catch {
    scr.availLeft = 0;
    scr.availTop = 0;
  }
  try {
    Object.defineProperty(win, "screen", {
      configurable: true,
      enumerable: true,
      get: () => scr,
    });
  } catch {
    win.screen = scr;
  }

  // Live headed chrome-devtools on accounts.google.com: isSecureContext=true.
  // Headless-only false was from older puppeteer probes; prefer live headed.
  try {
    const secure = process.env.OPENCODE_SECURE_CONTEXT !== "0";
    define(win, "isSecureContext", () => secure);
  } catch {
    win.isSecureContext = process.env.OPENCODE_SECURE_CONTEXT !== "0";
  }

  for (const [k, v] of Object.entries(WINDOW_METRICS)) {
    try {
      define(win, k, () => v);
    } catch {
      win[k] = v;
    }
  }
  // Live chrome-devtools DPR = 1.5 on this host
  try {
    define(win, "devicePixelRatio", () => WINDOW_METRICS.devicePixelRatio);
  } catch {
    win.devicePixelRatio = WINDOW_METRICS.devicePixelRatio;
  }

  // fe_flag_reverse: chrome _.x.Fe layout emit reads BarProp.*.visible=true for
  // menubar/toolbar/locationbar/personalbar/scrollbars/statusbar, plus
  // screenLeft/Top (alias of screenX/Y), closed=false, opener=null,
  // frameElement=null, length=1 (iframe count). Missing bars → layout flag 0
  // on gstatic path and incomplete host digest on interpreter mint.
  try {
    const BarProp = function BarProp() {};
    try {
      Object.defineProperty(BarProp.prototype, "visible", {
        configurable: true,
        enumerable: true,
        get() {
          return true;
        },
      });
    } catch {
      BarProp.prototype.visible = true;
    }
    try {
      win.BarProp = BarProp;
    } catch {
      /* ignore */
    }
    const mkBar = () => {
      try {
        return new BarProp();
      } catch {
        return { visible: true };
      }
    };
    for (const name of [
      "menubar",
      "toolbar",
      "locationbar",
      "personalbar",
      "scrollbars",
      "statusbar",
    ]) {
      try {
        define(win, name, () => mkBar());
      } catch {
        try {
          win[name] = mkBar();
        } catch {
          /* ignore */
        }
      }
    }
  } catch {
    /* ignore */
  }
  try {
    define(win, "closed", () => false);
  } catch {
    win.closed = false;
  }
  try {
    define(win, "opener", () => null);
  } catch {
    win.opener = null;
  }
  try {
    define(win, "frameElement", () => null);
  } catch {
    win.frameElement = null;
  }
  // chrome cold mint: window.length = 1 (bscframe present). Prefer 1 once
  // any iframe exists; start at 0 then seal path may bump — default 1 matches
  // fe_flag_reverse snap at layout emit.
  try {
    define(win, "length", () => {
      try {
        const n = win.frames?.length;
        if (typeof n === "number" && n >= 0) return n || 1;
      } catch {
        /* ignore */
      }
      return 1;
    });
  } catch {
    /* ignore */
  }

  // Live puppeteer headless Chrome on this host (path_c_oracle chromeEnv):
  // loadTimes, csi, app, setSyncEncryptionKeys, setClientEncryptionKeys,
  // addTrustedSyncEncryptionRecoveryMethod — BotGuard may enumerate chrome keys.
  win.chrome = {};
  win.chrome.loadTimes = CHROME_LOAD_TIMES;
  win.chrome.csi = CHROME_CSI;
  win.chrome.app = {
    isInstalled: false,
    getDetails: function getDetails() {
      return null;
    },
    getIsInstalled: function getIsInstalled() {
      return false;
    },
    installState: function installState() {
      return "not_installed";
    },
    runningState: function runningState() {
      return "cannot_run";
    },
    InstallState: {
      DISABLED: "disabled",
      INSTALLED: "installed",
      NOT_INSTALLED: "not_installed",
    },
    RunningState: {
      CANNOT_RUN: "cannot_run",
      READY_TO_RUN: "ready_to_run",
      RUNNING: "running",
    },
  };
  win.chrome.setSyncEncryptionKeys = function setSyncEncryptionKeys() {};
  win.chrome.setClientEncryptionKeys = function setClientEncryptionKeys() {};
  win.chrome.addTrustedSyncEncryptionRecoveryMethod =
    function addTrustedSyncEncryptionRecoveryMethod() {};
  // Keep chrome extensible: env.test + live BG probe by assigning
  // __botguardRuntimeProbe. Do NOT Object.freeze — that fails isExtensible
  // and blocks probe writes. Thrash mitigation is elsewhere (no enumerate
  // pad; filterWindowOwnKeys; avoid getOwnPropertyNames(win.chrome) in pad).
  try {
    Object.defineProperty(win, "chrome", {
      configurable: false,
      enumerable: true,
      writable: true,
      value: win.chrome,
    });
  } catch {
    /* ignore */
  }

  // Live chrome-devtools on first load: speechSynthesis.getVoices() => []
  // (voices populate async). Returning 5 OS voices immediately is a diverge.
  const voices = [];
  win.speechSynthesis = win.speechSynthesis || {
    speaking: false,
    pending: false,
    paused: false,
    getVoices: () => voices.slice(),
    speak() {},
    cancel() {},
    pause() {},
    resume() {},
    addEventListener() {},
    removeEventListener() {},
  };
  // Optionally populate after delay like Chrome (empty at mint start is fine)
  try {
    setTimeout(() => {
      for (const v of SPEECH_VOICES) voices.push({ ...v });
    }, 100);
  } catch {
    /* ignore */
  }

  // Date.now path is installed AFTER spoofNativeToString (see end of applyChromeFingerprint).
  // Installing before spoof made mark(win.Date) + FTS wrappers drop zero-arg construct
  // counting (date_wrap_verify: new Date hits 0). streamz_date_ab needs bare new Date
  // to call Date.now so r52 shrinks (next≈27, hasAAAA).

  if (win.performance) {
    const perf = win.performance;
    const perfProto = Object.getPrototypeOf(perf) || perf;
    const definePerf = (key, descriptor) => {
      try {
        Object.defineProperty(perfProto, key, descriptor);
        const own = Object.getOwnPropertyDescriptor(perf, key);
        if (own?.configurable) delete perf[key];
        return true;
      } catch {
        return false;
      }
    };
    try {
      const mem = makePerformanceMemoryInfo(win, PERFORMANCE_MEMORY);
      if (!definePerf("memory", {
        configurable: true,
        enumerable: true,
        get: () => mem,
      })) {
        define(perf, "memory", () => mem);
      }
    } catch {
      try {
        perf.memory = { ...PERFORMANCE_MEMORY };
      } catch {
        /* ignore */
      }
    }
    try {
      definePerf(Symbol.toStringTag, {
        value: "Performance",
        configurable: true,
      });
    } catch {
      /* ignore */
    }
    // Chrome cold mint (streamz_date_ab / chrome_streamz_capture): Date.now×11–24
    // and performance.now×0. Earlier we redirected perf.now → Date.now so BG's
    // Date hooks fire, but that inflated host Date.now to ~500 without shrinking
    // the 0x52 block. Bare `new Date()` → Date.now (installChromeDateNowPath) is
    // the real branch fix (forceDate: r52 next≈27 hasAAAA). Keep performance.now
    // on an independent host clock so counters match Blink (Date high, perf ~0).
    try {
      // Chrome's monotonic origin is quantized to 100us and commonly lands
      // one 0.1ms tick after the wall-clock millisecond on this host.
      const origin = Date.now() + 0.3;
      // Capture hrtime baseline once; do NOT call Date.now on every now() tick.
      const t0hr =
        typeof process.hrtime?.bigint === "function"
          ? process.hrtime.bigint()
          : null;
      const t0ms = origin;
      function now() {
        if (t0hr != null) {
          const deltaNs = process.hrtime.bigint() - t0hr;
          const ms = Number(deltaNs) / 1e6;
          // 100µs quantize like non-isolated Chrome
          return Math.floor(ms * 10) / 10;
        }
        // fallback: wall clock delta without going through win.Date.now
        return Math.floor((Date.now() - t0ms) * 10) / 10;
      }
      if (!definePerf("now", {
        configurable: true,
        enumerable: true,
        writable: true,
        value: now,
      })) {
        perf.now = now;
      }
      win.__fpPerfNow = now;
      try {
        if (!definePerf("timeOrigin", {
          configurable: true,
          enumerable: true,
          get: makeNamedPerformanceGetter(win, "timeOrigin", () => origin),
        })) {
          Object.defineProperty(perf, "timeOrigin", {
            configurable: true,
            enumerable: true,
            get: makeNamedPerformanceGetter(win, "timeOrigin", () => origin),
          });
        }
      } catch {
        /* ignore */
      }
      // jsdom Performance is bare (only memory/now/timeOrigin). Chrome exposes
      // timing/navigation/getEntries* — passive_host_counts: jsdom hit
      // win.performance ~2200× vs chrome ~3× during mint (missing API thrash).
      installChromePerformanceTimeline(win, origin);
    } catch {
      if (!perf.now) {
        const fallbackNow = function now() {
          return Math.floor(Date.now() % 1e7);
        };
        if (!definePerf("now", {
          configurable: true,
          enumerable: true,
          writable: true,
          value: fallbackNow,
        })) {
          perf.now = fallbackNow;
        }
      }
    }
  }

  const doc = win.document;
  if (doc) {
    try {
      define(doc, "hidden", () => false);
      define(doc, "visibilityState", () => "visible");
      define(doc, "characterSet", () => "UTF-8");
      define(doc, "compatMode", () => "CSS1Compat");
    } catch {
      /* ignore */
    }
    // Live chrome-devtools during mint: hasFocus() true.
    // Do NOT force readyState=complete here — that regression produced FNL~ on all
    // a() snaps (mint_host_hits still mints bang under interactive). hasFocus only.
    try {
      // Named function; re-marked after spoofNativeToString via markNativeLater
      function hasFocus() {
        return true;
      }
      doc.hasFocus = hasFocus;
      win.__fpHasFocus = hasFocus;
    } catch {
      try {
        doc.hasFocus = function hasFocus() {
          return true;
        };
        win.__fpHasFocus = doc.hasFocus;
      } catch {
        /* ignore */
      }
    }
    if (doc.documentElement) {
      try {
        define(doc.documentElement, "clientWidth", () => WINDOW_METRICS.innerWidth);
        define(doc.documentElement, "clientHeight", () => WINDOW_METRICS.innerHeight);
      } catch {
        /* ignore */
      }
    }
  }

  // Canvas 2d (node-canvas) + WebGL (headless-gl).
  // Live BotGuard mint: fresh canvas → getContext('webgl') → getParameter(0x9246)
  // UNMASKED_RENDERER. Must NOT return null for fresh canvases.
  // Chrome: canvas with 2d bound cannot also provide webgl (return null).
  try {
    const HTMLCanvas = win.HTMLCanvasElement;
    if (HTMLCanvas?.prototype) {
      const origGetContext = HTMLCanvas.prototype.getContext;
      HTMLCanvas.prototype.getContext = function (type, attrs, ...rest) {
        const t = String(type || "").toLowerCase();
        // Match Chrome: a canvas that already has 2d cannot also provide webgl
        if ((t === "webgl" || t === "experimental-webgl" || t === "webgl2") && this.__ctx2dBound) {
          return null;
        }
        if (t === "webgl" || t === "experimental-webgl" || t === "webgl2") {
          if (this.__glCtx) return this.__glCtx;
          // already bound to webgl? don't allow 2d later either
          try {
            const createContext = createHeadlessGl();
            if (createContext) {
              const w = this.width || 300;
              const h = this.height || 150;
              const gl = createContext(w, h, {
                preserveDrawingBuffer: true,
                ...(attrs && typeof attrs === "object" ? attrs : {}),
              });
              if (gl) {
                patchWebGLContext(gl);
                // Promote plain headless-gl object → real WebGLRenderingContext
                // instance so Object.prototype.toString / constructor match Chrome.
                const wrapped = chromeWrapGlContext(win, gl);
                // GL method bridges install after spoofNativeToString — re-mark
                try {
                  for (const mn of [
                    "getParameter",
                    "getExtension",
                    "getSupportedExtensions",
                    "getContextAttributes",
                    "getShaderPrecisionFormat",
                    "readPixels",
                    "bufferData",
                    "bufferSubData",
                    "texImage2D",
                    "texSubImage2D",
                  ]) {
                    if (typeof wrapped[mn] === "function")
                      markNativeLater(win, wrapped[mn], mn);
                  }
                } catch {
                  /* ignore */
                }
                this.__glCtx = wrapped;
                this.__glBound = true;
                return wrapped;
              }
            }
          } catch {
            /* fall through */
          }
          return null;
        }
        if (t === "2d" && this.__glBound) {
          return null;
        }
        const ctx = origGetContext.call(this, type, attrs, ...rest);
        if (ctx && t === "2d") {
          this.__ctx2dBound = true;
          // node-canvas / jsdom: toString → [object CanvasRenderingContext2d]
          // (lowercase final d). Chrome → [object CanvasRenderingContext2D].
          try {
            Object.defineProperty(ctx, Symbol.toStringTag, {
              configurable: true,
              value: "CanvasRenderingContext2D",
            });
          } catch {
            /* ignore */
          }
          // Ensure window.CanvasRenderingContext2D exists + constructor points at it
          try {
            if (typeof win.CanvasRenderingContext2D !== "function") {
              function CanvasRenderingContext2D() {
                throw new TypeError("Illegal constructor");
              }
              Object.defineProperty(CanvasRenderingContext2D, "name", {
                value: "CanvasRenderingContext2D",
                configurable: true,
              });
              win.CanvasRenderingContext2D = CanvasRenderingContext2D;
            }
            Object.defineProperty(ctx, "constructor", {
              configurable: true,
              enumerable: false,
              writable: true,
              value: win.CanvasRenderingContext2D,
            });
            // Do NOT Object.setPrototypeOf(ctx, empty.prototype) — that strips
            // node-canvas method bindings (getImageData becomes empty stub).
          } catch {
            /* ignore */
          }
          // jsdom often has no CanvasRenderingContext2D global — patch per-context.
          if (!ctx.__fpImageData) {
            ctx.__fpImageData = true;
            const chromeRgba = loadChromeCanvas2dRgba();
            const origGetImageData = ctx.getImageData?.bind(ctx);
            if (typeof origGetImageData === "function" && chromeRgba) {
              const canvasEl = this;
              ctx.getImageData = function getImageData(sx, sy, sw, sh, ...rest) {
                try {
                  if (
                    isClassicFpCanvas(canvasEl) &&
                    (canvasEl.width | 0) === 220 &&
                    (canvasEl.height | 0) === 30 &&
                    (sx | 0) === 0 &&
                    (sy | 0) === 0 &&
                    (sw | 0) === 220 &&
                    (sh | 0) === 30
                  ) {
                    const data = new Uint8ClampedArray(chromeRgba);
                    const ImageDataCtor = win.ImageData || globalThis.ImageData;
                    if (typeof ImageDataCtor === "function") {
                      try {
                        return new ImageDataCtor(data, 220, 30);
                      } catch {
                        /* fall through to plain object */
                      }
                    }
                    return { data, width: 220, height: 30, colorSpace: "srgb" };
                  }
                } catch {
                  /* fall through */
                }
                return origGetImageData(sx, sy, sw, sh, ...rest);
              };
              markNativeLater(win, ctx.getImageData, "getImageData");
            }
            // Per-context measureText: node-canvas contexts do NOT share
            // win.CanvasRenderingContext2D.prototype — must patch instance.
            const om = ctx.measureText?.bind(ctx);
            const fontW = loadChromeFontWidths();
            if (typeof om === "function" && fontW) {
              ctx.measureText = function measureText(text) {
                const m = om(text);
                try {
                  if (text !== "mmmmmmmmmmlli") return m;
                  return applyChromeFontWidth(this, m, fontW);
                } catch {
                  return m;
                }
              };
              markNativeLater(win, ctx.measureText, "measureText");
            }
          }
        }
        return ctx;
      };
      markNativeLater(win, HTMLCanvas.prototype.getContext, "getContext");
    }
  } catch {
    /* ignore */
  }

  try {
    const proto = win.WebGLRenderingContext && win.WebGLRenderingContext.prototype;
    if (proto) patchWebGLPrototype(proto);
  } catch {
    /* ignore */
  }
  try {
    // headless-gl contexts may not use WebGLRenderingContext prototype
    if (win.WebGLRenderingContext) patchWebGLPrototype(win.WebGLRenderingContext.prototype);
  } catch {
    /* ignore */
  }

  if (!win.matchMedia) {
    win.matchMedia = (q) => ({
      matches: String(q).includes("prefers-color-scheme: dark")
        ? false
        : String(q).includes("max-width")
          ? false
          : true,
      media: q,
      onchange: null,
      addListener() {},
      removeListener() {},
      addEventListener() {},
      removeEventListener() {},
      dispatchEvent() {
        return true;
      },
    });
  }

  if (!win.trustedTypes) {
    win.trustedTypes = {
      createPolicy: (name, rules = {}) => ({
        name,
        createHTML: rules.createHTML || ((s) => s),
        createScript: rules.createScript || ((s) => s),
        createScriptURL: rules.createScriptURL || ((s) => s),
      }),
      defaultPolicy: null,
      isHTML: () => false,
      isScript: () => false,
      isScriptURL: () => false,
      getAttributeType: () => null,
      getPropertyType: () => null,
      emptyHTML: "",
      emptyScript: "",
    };
  }

  // path_c_host_hits: chrome cold mint reads devicePixelRatio×3, inner×3.
  // Live chrome-devtools visualViewport.scale tracks DPR (1.5 on this host),
  // not 1. Expose getters so BG dimension probes match Blink read counts.
  try {
    const vv = {
      get width() {
        return WINDOW_METRICS.innerWidth;
      },
      get height() {
        return WINDOW_METRICS.innerHeight;
      },
      offsetLeft: 0,
      offsetTop: 0,
      pageLeft: 0,
      pageTop: 0,
      get scale() {
        return WINDOW_METRICS.devicePixelRatio;
      },
      addEventListener() {},
      removeEventListener() {},
    };
    try {
      Object.defineProperty(win, "visualViewport", {
        configurable: true,
        enumerable: true,
        get: () => vv,
      });
    } catch {
      win.visualViewport = vv;
    }
  } catch {
    if (!win.visualViewport) {
      win.visualViewport = {
        width: WINDOW_METRICS.innerWidth,
        height: WINDOW_METRICS.innerHeight,
        offsetLeft: 0,
        offsetTop: 0,
        pageLeft: 0,
        pageTop: 0,
        scale: WINDOW_METRICS.devicePixelRatio,
        addEventListener() {},
        removeEventListener() {},
      };
    }
  }

  if (win.Notification) {
    try {
      define(win.Notification, "permission", () => "default");
    } catch {
      /* ignore */
    }
  }

  
  // Real OfflineAudioContext when node-web-audio-api is available (BotGuard audio FP).
  // Fall back to structured fakes that still expose sampleRate / compressor graph.
  try {
    let RealOAC = null;
    let RealAC = null;
    try {
      const nwa = require("node-web-audio-api");
      RealOAC = nwa.OfflineAudioContext || nwa.default?.OfflineAudioContext;
      RealAC = nwa.AudioContext || nwa.default?.AudioContext;
    } catch {
      /* optional dep */
    }
    if (RealOAC) {
      // Wrap OfflineAudioContext so classic BotGuard triangle+compressor
      // fingerprint (1ch/44100/44100) returns live Chrome Float32 fixture.
      // node-web-audio-api sum ~6214 vs Chrome ~10748 — detectable diverge.
      const ChromeAudio = loadChromeOfflineAudioF32();
      function OfflineAudioContextWrapped(channels, length, sampleRate) {
        const inst = new RealOAC(channels, length, sampleRate);
        if (
          ChromeAudio &&
          (channels | 0) === 1 &&
          (length | 0) === 44100 &&
          (sampleRate | 0) === 44100
        ) {
          const origStart = inst.startRendering.bind(inst);
          inst.startRendering = async function startRendering() {
            // Still run native graph (timing side effects) then swap channel data
            try {
              await origStart();
            } catch {
              /* ignore native fail */
            }
            return {
              numberOfChannels: 1,
              length: 44100,
              sampleRate: 44100,
              duration: 1,
              getChannelData(ch) {
                if ((ch | 0) !== 0) throw new Error("channel");
                return new Float32Array(ChromeAudio);
              },
              copyFromChannel() {},
              copyToChannel() {},
            };
          };
        }
        return inst;
      }
      Object.defineProperty(OfflineAudioContextWrapped, "name", {
        value: "OfflineAudioContext",
        configurable: true,
      });
      OfflineAudioContextWrapped.prototype = RealOAC.prototype;
      win.OfflineAudioContext = OfflineAudioContextWrapped;
      // Chrome headless probe: webkitOfflineAudioContext is undefined
      try {
        delete win.webkitOfflineAudioContext;
      } catch {
        win.webkitOfflineAudioContext = undefined;
      }
    }
    if (RealAC) {
      win.AudioContext = RealAC;
      win.webkitAudioContext = RealAC;
      try {
        const audioProto = RealAC.prototype;
        for (const [key, value] of [
          ["baseLatency", 0.01],
          ["outputLatency", 0],
        ]) {
          const desc = Object.getOwnPropertyDescriptor(audioProto, key);
          if (!desc || desc.configurable) {
            Object.defineProperty(audioProto, key, {
              configurable: true,
              enumerable: true,
              get: () => value,
            });
          }
        }
      } catch {
        /* optional audio surface */
      }
    } else {
      const FakeAC = function AudioContext() {
        this.sampleRate = 48000;
        this.state = "running";
        this.baseLatency = 0.01;
        this.outputLatency = 0.02;
        this.destination = {
          channelCount: 2,
          maxChannelCount: 2,
          numberOfInputs: 1,
          numberOfOutputs: 0,
        };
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
        this.createAnalyser = () => ({
          fftSize: 2048,
          frequencyBinCount: 1024,
          connect() {
            return this;
          },
          disconnect() {},
          getFloatFrequencyData(a) {
            if (a) a.fill(-100);
          },
        });
        this.close = async () => {
          this.state = "closed";
        };
        this.resume = async () => {
          this.state = "running";
        };
      };
      if (!win.AudioContext) win.AudioContext = FakeAC;
      if (!win.webkitAudioContext) win.webkitAudioContext = FakeAC;
    }
    if (!win.OfflineAudioContext) {
      win.OfflineAudioContext = function (c, len, rate) {
        this.sampleRate = rate || 48000;
        this.length = len || 44100;
        this.numberOfChannels = c || 1;
        this.startRendering = async () => ({
          numberOfChannels: this.numberOfChannels,
          length: this.length,
          sampleRate: this.sampleRate,
          getChannelData: () => {
            // non-zero noise so fingerprint is not all zeros
            const a = new Float32Array(this.length);
            for (let i = 0; i < a.length; i++) a[i] = ((i * 1103515245 + FINGERPRINT_SEED) & 0xffff) / 0x1ffff - 0.25;
            return a;
          },
        });
      };
    }
  } catch {}

  // Element layout metrics — path_c_dim_values residual:
  // chrome font-detect path: createElement(span)×9 + dpr×3, NO screen.avail*
  // reads during mint. jsdom default offsetWidth=0 → BG falls back to screen
  // width/height/avail* (+ visualViewport.scale) → body host digest diverges.
  // Install Chrome-like offset/client/scroll widths for text spans so the
  // font branch runs without touching screen.
  try {
    installChromeLayoutMetrics(win);
  } catch {
    /* ignore */
  }

  // iframe contentWindow: Chrome uses a SEPARATE realm (iframeFn/iframeDate false).
  // jsdom already provides distinct Function/Date per frame after append.
  // Do NOT force contentWindow===parent (detectable) and do NOT over-null
  // contentWindow (causes BotGuard FNLnull).
  //
  // body_host_reads residual (2026-07-14): early seal on createElement (before
  // src/load) caused contentWindow reads ×13 vs chrome ×3 and doc.getElementsByTagName
  // ×6 vs 0 — seal mutates child realm while BG still probes → extra host noise.
  // Seal ONLY from installBscframeIframeLoads success path (after real bscframe
  // load). Child UA still sealed there so jsdom UA does not leak into R() path.
  // createElement no longer hooks appendChild / microtask seal.

  // 2026-07-15 residual: jsdom BG calls document.getElementsByTagName ×6–8 while
  // chrome cold mint is ×0 (body_host_reads / jsdom_env_vector_live). Inflates
  // prev (same-prog chrome prev=34 vs jsdom 86 mid-swallow). Cap installs for
  // CAP=0 (hard empty) and CAP=1 (one thrash hit then empty). See install*
  // for OPENCODE_TAGNAME_CAP semantics.
  try {
    installGetElementsByTagNameCap(win);
  } catch {
    /* ignore */
  }

  // BotGuard mint probes /generate_204 via Image. jsdom ResourceLoader often
  // never fires load → bloated 0x52 attestation block + missing streamz path
  // (chrome cold mint emits client_streamz/bg JSON; pure jsdom often does not).
  // Synthesize load for google 204/pixel beacons so BG sees success like Blink.
  try {
    installGoogleBeaconLoads(win);
  } catch {
    /* ignore */
  }

  // chrome-devtools / path_c: BotGuard sets iframe.src = "/_/bscframe".
  // Chrome navigates to accounts.google.com/_/bscframe with readyState=complete
  // empty body + separate realm (Date/Function !== parent). jsdom often leaves
  // readyState=loading and never fires load → r52 next bloated / body diverge.
  // Force complete + load for bscframe (and same-origin empty frames BG creates).
  try {
    installBscframeIframeLoads(win);
  } catch {
    /* ignore */
  }

  // Math.random: path_c_grv_outer — chrome cold mint grv=0 (BG uses native
  // Math.random PRNG, NOT getRandomValues). Prior env routed Math.random →
  // crypto.getRandomValues (grv×7–11) which diverges from Blink V8 xorshift
  // stream and likely poisons 0x52 body digest. Match Chrome: xorshift128+.
  try {
    installChromeMathRandom(win);
  } catch {
    /* leave host Math.random */
  }

  installWebCrypto(win);
  forceTrustedEvents(win);
  installMissingChromeApis(win);
  installDocumentFonts(win);
  try {
    installChromeMediaCanPlay(win);
  } catch {
    /* ignore */
  }
  // hideNodeLeaks includes sealFunctionRealm — must run BEFORE spoofNativeToString
  // so WindowFunction gets marked as [native code].
  hideNodeLeaks(win);
  // Timers: clear* → [native code]; setTimeout/setInterval/raf → Google
  // Closure-shaped OPEN source (live accounts page is non-native).
  patchTimerNatives(win);
  sanitizeErrorStacks(win);
  spoofNativeToString(win);
  // Re-mark only native-looking timers — never re-native googleish setTimeout
  for (const tn of [
    "clearTimeout",
    "clearInterval",
    "cancelAnimationFrame",
    "queueMicrotask",
    "requestIdleCallback",
    "cancelIdleCallback",
  ]) {
    try {
      if (typeof win[tn] === "function" && !win[tn].__fpGoogleTimer)
        markNativeLater(win, win[tn], tn);
    } catch {
      /* ignore */
    }
  }
  // Do not re-mark googleish timers; their real source is already Closure-shaped.
  try {
    if (typeof win.URL?.createObjectURL === "function")
      markNativeLater(win, win.URL.createObjectURL, "createObjectURL");
    if (typeof win.URL?.revokeObjectURL === "function")
      markNativeLater(win, win.URL.revokeObjectURL, "revokeObjectURL");
  } catch {
    /* ignore */
  }
  hardenCanvasFingerprint(win, rand);
  // Re-mark late patches installed before spoofNativeToString finished its map
  try {
    if (typeof win.__fpHasFocus === "function")
      markNativeLater(win, win.__fpHasFocus, "hasFocus");
    if (typeof win.__fpSendBeacon === "function")
      markNativeLater(win, win.__fpSendBeacon, "sendBeacon");
    if (typeof win.Image === "function") markNativeLater(win, win.Image, "Image");
    if (win.HTMLCanvasElement?.prototype) {
      markNativeLater(win, win.HTMLCanvasElement.prototype.getContext, "getContext");
      markNativeLater(win, win.HTMLCanvasElement.prototype.toDataURL, "toDataURL");
    }
    if (win.CanvasRenderingContext2D?.prototype?.getImageData) {
      markNativeLater(
        win,
        win.CanvasRenderingContext2D.prototype.getImageData,
        "getImageData"
      );
    }
  } catch {
    /* ignore */
  }

  // Date.now path AFTER native spoof + mark map is live. Mark Date/now as native
  // without replacing the function body (markNativeLater only maps toString).
  try {
    installChromeDateNowPath(win);
    if (typeof win.__fpDateNow === "function")
      markNativeLater(win, win.__fpDateNow, "now");
    if (typeof win.__fpDate === "function")
      markNativeLater(win, win.__fpDate, "Date");
  } catch {
    /* ignore */
  }

  win.__FINGERPRINT_APPLIED__ = true;
  win.__FINGERPRINT_META__ = {
    ua,
    chrome: CHROME_VERSION,
    seed: FINGERPRINT_SEED,
    appliedAt: Date.now(),
    fonts: SYSTEM_FONTS.length,
    mediaQueries: MEDIA_QUERIES.length,
  };
  return win;
}

/**
 * path_c / screen_branch_trace residual:
 * chrome font probe uses offsetWidth on absolute spans; default body font
 * is 16px (not 72). jsdom getComputedStyle often returns keyword garbage
 * ("medium", "depends on user agent") so prior layout used 72px → "X"
 * offsetWidth ~56 vs chrome ~9, poisoning the host digest.
 *
 * Provide Chrome-captured font widths (fixtures/chrome_font_widths.json)
 * scaled to real font-size, plus getComputedStyle keyword fix.
 */
function installChromeLayoutMetrics(win) {
  if (!win?.Element?.prototype) return;
  if (win.Element.prototype.__fpLayoutMetrics) return;

  const fontW = loadChromeFontWidths();
  const defaultW = WINDOW_METRICS.innerWidth || 1525;
  const defaultH = WINDOW_METRICS.innerHeight || 904;
  // Chrome default body font on accounts.google identifier (cap_default_span):
  // fontSize 16px, family "Noto Sans SC" / system UI; "X" → offsetWidth 9, height 23.
  const DEFAULT_FONT_PX = 16;
  const DEFAULT_FONT_FAMILY = "Arial";

  const parsePx = (s) => {
    if (s == null || s === "") return NaN;
    const str = String(s).trim().toLowerCase();
    // reject CSS keywords jsdom leaks
    if (
      /^(medium|small|large|x-small|xx-small|x-large|xx-large|smaller|larger|inherit|initial|unset|normal)$/.test(
        str
      )
    ) {
      return NaN;
    }
    if (str === "depends on user agent") return NaN;
    const n = parseFloat(str);
    return Number.isFinite(n) ? n : NaN;
  };

  const parseInlineStyleAttr = (el) => {
    const out = { fontSize: NaN, fontFamily: "", position: "", display: "" };
    try {
      const raw = String(el?.getAttribute?.("style") || el?.style?.cssText || "");
      if (!raw) return out;
      // font: 72px Arial  OR  font-size:16px  OR  font-family:monospace
      const fontShorthand = raw.match(
        /(?:^|;)\s*font\s*:\s*([^;!]+)/i
      );
      if (fontShorthand) {
        const part = fontShorthand[1].trim();
        const sizeM = part.match(/(\d+(?:\.\d+)?)\s*px/i);
        if (sizeM) out.fontSize = parseFloat(sizeM[1]);
        const fam = part
          .replace(/(\d+(?:\.\d+)?)\s*px/i, "")
          .replace(/\b(normal|italic|oblique|bold|bolder|lighter|\d{3})\b/gi, "")
          .trim();
        if (fam) out.fontFamily = fam.replace(/^['"]|['"]$/g, "");
      }
      const sizeOnly = raw.match(/(?:^|;)\s*font-size\s*:\s*([^;!]+)/i);
      if (sizeOnly) {
        const n = parsePx(sizeOnly[1]);
        if (Number.isFinite(n)) out.fontSize = n;
      }
      const famOnly = raw.match(/(?:^|;)\s*font-family\s*:\s*([^;!]+)/i);
      if (famOnly) {
        out.fontFamily = famOnly[1]
          .trim()
          .split(",")[0]
          .trim()
          .replace(/^['"]|['"]$/g, "");
      }
      const pos = raw.match(/(?:^|;)\s*position\s*:\s*([^;!]+)/i);
      if (pos) out.position = pos[1].trim().toLowerCase();
      const disp = raw.match(/(?:^|;)\s*display\s*:\s*([^;!]+)/i);
      if (disp) out.display = disp[1].trim().toLowerCase();
    } catch {
      /* ignore */
    }
    return out;
  };

  // path_c residual: chrome font probe uses offsetWidth only (gcs×0).
  // Calling getComputedStyle from our offsetWidth getter produced gcs×28
  // instrument noise AND can push BG into screen.availHeight fallback.
  // Resolve fonts from inline style / style object only — never gcs here.
  const textContentOf = (el) => {
    try {
      return String(el.textContent ?? el.innerText ?? "");
    } catch {
      return "";
    }
  };

  const resolveFontFamily = (el) => {
    const inline = parseInlineStyleAttr(el);
    if (inline.fontFamily) return inline.fontFamily;
    try {
      // Prefer explicit fontFamily; fall back to CSS font shorthand on style.
      let raw = String(el?.style?.fontFamily || "");
      if (!raw && el?.style?.font) {
        raw = String(el.style.font)
          .replace(/(\d+(?:\.\d+)?)\s*px/i, "")
          .replace(
            /\b(normal|italic|oblique|bold|bolder|lighter|\d{3})\b/gi,
            ""
          )
          .trim();
      }
      if (
        raw &&
        !/depends on user agent/i.test(raw) &&
        raw !== "initial" &&
        raw !== "inherit"
      ) {
        const first = raw.split(",")[0].trim().replace(/^['"]|['"]$/g, "");
        if (first) return first;
      }
    } catch {
      /* ignore */
    }
    return DEFAULT_FONT_FAMILY;
  };

  const resolveFontSize = (el) => {
    const inline = parseInlineStyleAttr(el);
    if (Number.isFinite(inline.fontSize)) return inline.fontSize;
    try {
      let n = parsePx(el?.style?.fontSize);
      if (Number.isFinite(n)) return n;
      // BG often sets style.font = "1200px \"Lucida Sans\"" without fontSize.
      const sh = String(el?.style?.font || "");
      const m = sh.match(/(\d+(?:\.\d+)?)\s*px/i);
      if (m) {
        n = parseFloat(m[1]);
        if (Number.isFinite(n)) return n;
      }
    } catch {
      /* ignore */
    }
    // Chrome default content font (cap_default_span), NOT 72
    return DEFAULT_FONT_PX;
  };

  // cap_gbcr_font (path_c chrome TL host): BG font probe uses
  // getBoundingClientRect on fixed spans, NOT offsetWidth.
  // Probe text "getBoundingClientRect" @1200px:
  //   missing font (fallback) → w≈12974.40625 h≈1737.333
  //   MT Extra (present)     → w≈14444.40625 h≈2067.333
  // Then monospace glyph probes at 1200px with per-glyph widths.
  // Keep subpixel floats — chrome does; integer-round poisoned digest.
  const GBCR_PROBE = "getBoundingClientRect";
  // Missing-font fallback width factor for that probe string (em units).
  const GBCR_MISSING_W_EM = 12974.40625 / (GBCR_PROBE.length * 1200);
  const GBCR_MISSING_H_EM = 1737.3333740234375 / 1200;
  // Fonts that measured wider than fallback on this host (installed).
  const GBCR_PRESENT = {
    "mt extra": {
      wEm: 14444.40625 / (GBCR_PROBE.length * 1200),
      hEm: 2067.33349609375 / 1200,
    },
  };
  // monospace single-glyph probes @1200px (chrome cold mint)
  // codepoints: U+20B9 ₹, U+A73D ꜽ, U+2B06 ⬆, U+007F DEL, U+0D02 ം, U+20B8 ₸, U+FBEE  Complementary
  const GBCR_GLYPH_W_EM = {
    "\u20B9": 655.0833740234375 / 1200,
    "\uA73D": 741.8021240234375 / 1200,
    "\u2B06": 1,
    "\u007F": 0.5,
    "\u0D02": 1452.541748046875 / 1200,
    "\u20B8": 655.0833740234375 / 1200,
    "\uFBEE": 720.125 / 1200,
  };
  const GBCR_GLYPH_H_EM = {
    "\u20B9": 1454 / 1200,
    "\uA73D": 1400 / 1200,
    "\u2B06": 1737.3333740234375 / 1200,
    "\u007F": 1368.666748046875 / 1200,
    "\u0D02": 1596 / 1200,
    "\u20B8": 1454 / 1200,
    "\uFBEE": 1476 / 1200,
  };

  const famKey = (family) =>
    String(family || "")
      .replace(/^["']|["']$/g, "")
      .trim()
      .toLowerCase();

  const measureSpanWidth = (el) => {
    const text = textContentOf(el);
    const size = resolveFontSize(el);
    const family = resolveFontFamily(el);
    const inline = parseInlineStyleAttr(el);
    let pos = inline.position;
    if (!pos) {
      try {
        pos = String(el?.style?.position || "").toLowerCase();
      } catch {
        pos = "";
      }
    }
    pos = String(pos || "")
      .toLowerCase()
      .replace(/\s*!important\s*/i, "");

    // Empty fixed/absolute probe boxes: chrome ow=0
    if (!text && (pos === "absolute" || pos === "fixed")) return 0;
    if (!text) return 0;

    // BotGuard gBCR font probe (cap_gbcr_font) — exact chrome widths.
    if (text === GBCR_PROBE) {
      const present = GBCR_PRESENT[famKey(family)];
      const wEm = present?.wEm ?? GBCR_MISSING_W_EM;
      return text.length * size * wEm;
    }
    // canvas_fp_ab: first-snap span text U+FBEE with default body font is
    // chrome ow=0 (PUA glyph missing). Glyph table only applies to the
    // monospace @~1200px font-probe path (cap_gbcr_font), not bare creates.
    if (
      text.length === 1 &&
      GBCR_GLYPH_W_EM[text] != null &&
      size >= 72 &&
      /mono/i.test(String(family || ""))
    ) {
      return size * GBCR_GLYPH_W_EM[text];
    }
    // PUA / rare single glyphs without probe font → chrome width 0
    if (
      text.length === 1 &&
      GBCR_GLYPH_W_EM[text] != null &&
      size < 72
    ) {
      return 0;
    }

    // Prefer chrome fixture widths for classic probe string.
    if (fontW) {
      const sizeKey = Math.round(size) + "|" + family;
      const probe = "mmmmmmmmmmlli";
      if (fontW.sizes && fontW.sizes[sizeKey] != null) {
        if (text === probe) return fontW.sizes[sizeKey];
        // per-char scale from probe (chrome default "X" @16px Arial ≈ 11)
        return (fontW.sizes[sizeKey] / probe.length) * text.length;
      }
      // try Arial / sans-serif fallbacks at this size
      for (const fam of [family, "Arial", "sans-serif", "monospace"]) {
        const k = Math.round(size) + "|" + fam;
        if (fontW.sizes && fontW.sizes[k] != null) {
          if (text === probe) return fontW.sizes[k];
          return (fontW.sizes[k] / probe.length) * text.length;
        }
      }
      const plain =
        fontW.plain?.[family] ??
        fontW.plain?.Arial ??
        fontW.plain?.["sans-serif"];
      if (plain != null) {
        const base = size === 72 ? plain : plain * (size / 72);
        if (text === probe) return base;
        return (base / probe.length) * text.length;
      }
    }
    // Missing-font fallback scaled like chrome gBCR probe (≈0.515em avg).
    return Math.max(1, text.length * size * GBCR_MISSING_W_EM);
  };

  const measureSpanHeight = (el) => {
    const size = resolveFontSize(el);
    const text = textContentOf(el);
    const family = resolveFontFamily(el);
    const inline = parseInlineStyleAttr(el);
    let pos = inline.position;
    if (!pos) {
      try {
        pos = String(el?.style?.position || "").toLowerCase();
      } catch {
        pos = "";
      }
    }
    pos = String(pos || "")
      .toLowerCase()
      .replace(/\s*!important\s*/i, "");
    if (!text && (pos === "absolute" || pos === "fixed")) return 0;
    if (!text) return 0;

    if (text === GBCR_PROBE) {
      const present = GBCR_PRESENT[famKey(family)];
      const hEm = present?.hEm ?? GBCR_MISSING_H_EM;
      return size * hEm;
    }
    if (
      text.length === 1 &&
      GBCR_GLYPH_H_EM[text] != null &&
      size >= 72 &&
      /mono/i.test(String(family || ""))
    ) {
      return size * GBCR_GLYPH_H_EM[text];
    }
    if (
      text.length === 1 &&
      GBCR_GLYPH_H_EM[text] != null &&
      size < 72
    ) {
      return 0;
    }
    // chrome default "X" @16px → oh 18–23 (line box ~1.2–1.4em)
    // large font probes use ~1.45em line box (cap_gbcr_font)
    if (size >= 72) return size * GBCR_MISSING_H_EM;
    return Math.max(1, Math.round(size * 1.2));
  };

  const boxFor = (el) => {
    const tag = String(el?.tagName || "").toLowerCase();
    // canvas_fp_ab (2026-07-14): chrome first-snap measures U+FBEE span as
    // ow/oh/gBCR=0 while jsdom returned glyph-table 720.125×1476. Chrome
    // offsetWidth of disconnected nodes is 0; our measureSpan* was firing
    // on create microtask before appendChild → body digest bloat (244 vs 29).
    try {
      if (el && el.isConnected === false) {
        return { w: 0, h: 0 };
      }
      // jsdom sometimes lacks isConnected; parentNode null is equivalent
      if (el && el.isConnected == null && !el.parentNode) {
        return { w: 0, h: 0 };
      }
    } catch {
      /* ignore */
    }
    // chrome_snap_dims: display:none → offset/gBCR all 0 (bscframe, mid iframe)
    try {
      const inline = parseInlineStyleAttr(el);
      let disp = inline.display;
      if (!disp) {
        try {
          disp = String(el?.style?.display || "").toLowerCase();
        } catch {
          disp = "";
        }
      }
      if (String(disp).replace(/\s*!important\s*/i, "") === "none") {
        return { w: 0, h: 0 };
      }
    } catch {
      /* ignore */
    }
    try {
      if (tag === "canvas") {
        const w = Number(el.width) || 300;
        const h = Number(el.height) || 150;
        return { w, h };
      }
    } catch {
      /* ignore */
    }
    // chrome_snap_dims defaults (appended to body, no styles):
    //   a empty → 0×0; audio → 0×0; video → 300×150 (attrs width/height still 0)
    //   iframe → 304×154; span empty → 0×0
    if (tag === "a") {
      const text = textContentOf(el);
      let href = "";
      try {
        href = String(el.getAttribute?.("href") || el.href || "");
      } catch {
        href = "";
      }
      if (!text && !href) return { w: 0, h: 0 };
      // with content: chrome still often 0 until layout — keep text measure if any
      if (text) return { w: measureSpanWidth(el), h: measureSpanHeight(el) };
      return { w: 0, h: 0 };
    }
    if (tag === "audio") {
      return { w: 0, h: 0 };
    }
    if (tag === "video") {
      // chrome default replaced size 300×150 even when .width/.height attrs are 0
      return { w: 300, h: 150 };
    }
    if (tag === "iframe") {
      // chrome default iframe box ~304×154; display:none already returned 0 above
      try {
        const aw = el.getAttribute?.("width");
        const ah = el.getAttribute?.("height");
        if (aw != null || ah != null) {
          return {
            w: Number(aw) || 300,
            h: Number(ah) || 150,
          };
        }
      } catch {
        /* ignore */
      }
      return { w: 304, h: 154 };
    }
    if (
      tag === "span" ||
      tag === "div" ||
      tag === "i" ||
      tag === "b" ||
      tag === "font"
    ) {
      return { w: measureSpanWidth(el), h: measureSpanHeight(el) };
    }
    if (tag === "body" || tag === "html") {
      return { w: defaultW, h: defaultH };
    }
    // generic: chrome empty replaced elements often 0; avoid blanket 300×150
    return { w: 0, h: 0 };
  };

  const defineDim = (proto, name, pick) => {
    try {
      Object.defineProperty(proto, name, {
        configurable: true,
        enumerable: true,
        get: function () {
          try {
            return pick(boxFor(this));
          } catch {
            return 0;
          }
        },
      });
    } catch {
      /* ignore */
    }
  };

  // jsdom: offset* live on HTMLElement.prototype (shadows Element).
  const protos = [win.Element.prototype];
  if (win.HTMLElement?.prototype) protos.push(win.HTMLElement.prototype);
  if (win.HTMLSpanElement?.prototype) protos.push(win.HTMLSpanElement.prototype);
  if (win.HTMLDivElement?.prototype) protos.push(win.HTMLDivElement.prototype);

  for (const proto of protos) {
    defineDim(proto, "offsetWidth", (b) => b.w);
    defineDim(proto, "offsetHeight", (b) => b.h);
    defineDim(proto, "clientWidth", (b) => b.w);
    defineDim(proto, "clientHeight", (b) => b.h);
    defineDim(proto, "scrollWidth", (b) => b.w);
    defineDim(proto, "scrollHeight", (b) => b.h);
  }

  try {
    const rectProto = win.Element.prototype;
    rectProto.getBoundingClientRect = function getBoundingClientRect() {
      const b = boxFor(this);
      return {
        x: 0,
        y: 0,
        width: b.w,
        height: b.h,
        top: 0,
        left: 0,
        bottom: b.h,
        right: b.w,
        toJSON() {
          return this;
        },
      };
    };
    rectProto.getClientRects = function getClientRects() {
      return [this.getBoundingClientRect()];
    };
  } catch {
    /* ignore */
  }

  // Fix getComputedStyle keyword garbage that BG reads before offsetWidth.
  // screen_branch_trace: fontSize "medium", fontFamily "depends on user agent".
  try {
    installChromeComputedStyle(win, {
      defaultFontPx: DEFAULT_FONT_PX,
      defaultFontFamily: DEFAULT_FONT_FAMILY,
      parseInlineStyleAttr,
      parsePx,
    });
  } catch {
    /* ignore */
  }

  win.Element.prototype.__fpLayoutMetrics = true;
}

/**
 * Wrap window.getComputedStyle so fontSize/fontFamily never leak jsdom keywords.
 * Chrome returns real px + family (cap_default_span: 16px / "Noto Sans SC").
 */
function installChromeComputedStyle(win, opts = {}) {
  if (!win || typeof win.getComputedStyle !== "function") return;
  if (win.getComputedStyle.__fpChromeComputed) return;
  const defaultFontPx = opts.defaultFontPx || 16;
  const defaultFontFamily = opts.defaultFontFamily || "Arial";
  const parseInline =
    opts.parseInlineStyleAttr ||
    (() => ({ fontSize: NaN, fontFamily: "" }));
  const parsePx =
    opts.parsePx ||
    ((s) => {
      const n = parseFloat(String(s));
      return Number.isFinite(n) ? n : NaN;
    });

  const orig = win.getComputedStyle.bind(win);
  function getComputedStyle(el, pseudo) {
    const cs = orig(el, pseudo);
    if (!cs || !el) return cs;
    try {
      const inline = parseInline(el);
      let fontSize = String(cs.fontSize || "");
      let fontFamily = String(cs.fontFamily || "");
      const badSize =
        !fontSize ||
        /medium|small|large|inherit|initial|unset|normal|depends/i.test(
          fontSize
        );
      const badFam =
        !fontFamily ||
        /depends on user agent|inherit|initial|unset/i.test(fontFamily);
      if (!badSize && !badFam) return cs;

      const sizePx = Number.isFinite(inline.fontSize)
        ? inline.fontSize
        : badSize
          ? defaultFontPx
          : parsePx(fontSize) || defaultFontPx;
      const fam = inline.fontFamily
        ? inline.fontFamily
        : badFam
          ? defaultFontFamily
          : fontFamily.split(",")[0].trim().replace(/^['"]|['"]$/g, "") ||
            defaultFontFamily;
      const sizeStr = sizePx + "px";

      // Proxy so property reads return chrome-like values without mutating
      // the live CSSStyleDeclaration (some hosts seal it).
      return new Proxy(cs, {
        get(target, prop, receiver) {
          if (prop === "fontSize") return sizeStr;
          if (prop === "fontFamily") return fam;
          if (prop === "font") return sizeStr + " " + fam;
          if (prop === "getPropertyValue") {
            return function getPropertyValue(name) {
              const n = String(name || "").toLowerCase();
              if (n === "font-size") return sizeStr;
              if (n === "font-family") return fam;
              if (n === "font") return sizeStr + " " + fam;
              return target.getPropertyValue(name);
            };
          }
          const v = Reflect.get(target, prop, receiver);
          return typeof v === "function" ? v.bind(target) : v;
        },
      });
    } catch {
      return cs;
    }
  }
  try {
    Object.defineProperty(getComputedStyle, "name", {
      value: "getComputedStyle",
    });
  } catch {
    /* ignore */
  }
  getComputedStyle.__fpChromeComputed = true;
  win.getComputedStyle = getComputedStyle;
  try {
    markNativeLater(win, getComputedStyle, "getComputedStyle");
  } catch {
    /* ignore */
  }
}

/**
 * Route bare Date() / new Date() through Date.now like Blink BotGuard expects.
 * streamz_date_ab: baseline Date.now×2 + Date()×10 → r52 next≈260 no AAAA;
 * forceDate Date.now×12 + Date()×10 → r52 next≈27 hasAAAA (chrome-like size).
 *
 * jsdom bare `new Date()` does NOT call Date.now (date_wrap_verify).
 * Must install a constructor that always hits now() on zero-arg construct.
 * Use a function+Reflect.construct pattern (not class extends) so spoofNative
 * marking and jsdom realm stay stable.
 */
function installChromeDateNowPath(win) {
  if (!win || typeof win.Date !== "function") return;
  if (win.Date.__fpDateNowPath) return;

  // Always construct via host Date + DateWrapped.now so:
  // 1) bare new Date() / Date() hit the same now path as Date.now (Blink-like)
  // 2) later reassignment of Date.now (or BG patches) still affects construct
  //
  // path_c_dim_values: chrome Date.now×9 during mint; jsdom×6 when Date.now
  // was closed over hostNow — BG reassigns Date.now for counting/attestation
  // and construct must call the LIVE DateWrapped.now property, not a stale
  // closed-over hostNow. Default now() still falls back to host clock.
  const WinDate = win.Date;
  const HostDate = Date;
  const hostParse = HostDate.parse.bind(HostDate);
  const hostUTC = HostDate.UTC.bind(HostDate);
  const hostNow = HostDate.now.bind(HostDate);

  // forceDate: bare new Date() / Date() ticks Date.now (Blink-like).
  // OPENCODE_DATE_FORCE_NEW=0 disables construct→now (reduces Date.now thrash
  // that inflates prev / mid-swallows fieldStart; chrome cold ~10 Date.now).
  // Default ON (historical AAAA / r52 next shrink). Opt-out for fieldStart hunt.
  const forceNew =
    process.env.OPENCODE_DATE_FORCE_NEW !== "0" &&
    process.env.OPENCODE_DATE_FORCE_NEW !== "false";
  // Soft-cap Date.now host digests toward chrome cold (~10). After cap, keep
  // returning real wall time (freeze was tried and worsened fieldStart).
  // Cap is diagnostic + optional throttle via OPENCODE_DATE_NOW_THROTTLE_MS.
  const dateNowCap = Math.max(
    0,
    Number(
      process.env.OPENCODE_DATE_NOW_CAP != null
        ? process.env.OPENCODE_DATE_NOW_CAP
        : 0
    ) || 0
  );
  const dateNowThrottleMs = Math.max(
    0,
    Number(process.env.OPENCODE_DATE_NOW_THROTTLE_MS || 0) || 0
  );
  let dateNowN = 0;
  let dateNowLast = 0;
  let dateNowLastRet = 0;

  function DateWrapped(...args) {
    // Always resolve now via DateWrapped.now so BG reassignment is visible.
    // streamz_date_ab: forceDate (new Date → Date.now) shrinks r52 next and
    // produces hasAAAA more often. path_c chrome also shows Date.now×8 during
    // mint; bare construct without now under-counts (dateN 2 vs 8) and still
    // uicd — keep forceDate for attestation shape (unless DATE_FORCE_NEW=0).
    const tick = () => {
      try {
        if (typeof DateWrapped.now === "function") return DateWrapped.now();
      } catch {
        /* fall through */
      }
      return hostNow();
    };
    if (!new.target) {
      // browser: Date() without new returns string; still ticks now when forced
      if (forceNew) tick();
      return HostDate();
    }
    if (args.length === 0) {
      if (forceNew) {
        return Reflect.construct(HostDate, [tick()], new.target);
      }
      return Reflect.construct(HostDate, [], new.target);
    }
    return Reflect.construct(HostDate, args, new.target);
  }

  function now() {
    dateNowN++;
    try {
      win.__fpDateNowN = dateNowN;
    } catch {
      /* ignore */
    }
    const t = hostNow();
    // Optional throttle toward chrome cold Date.now×~10.
    // After CAP: coalesce thrash into dateNowLastRet.
    // OPENCODE_DATE_NOW_THROTTLE_MS:
    //   >0  — coalesce only when wall delta < throttle (sub-ms thrash)
    //   =0  — after CAP always return last ret (strong coalesce; still
    //         advances on first post-cap call so clock is not frozen from t0)
    // Freeze-from-start was tried and worsened fieldStart — do not reintroduce.
    if (dateNowCap > 0 && dateNowN > dateNowCap && dateNowLastRet) {
      if (dateNowThrottleMs <= 0) {
        return dateNowLastRet;
      }
      if (t - dateNowLast < dateNowThrottleMs) {
        return dateNowLastRet;
      }
    }
    dateNowLast = t;
    dateNowLastRet = t;
    return t;
  }

  // Keep instanceof win.Date working when possible
  try {
    DateWrapped.prototype = WinDate.prototype || HostDate.prototype;
  } catch {
    DateWrapped.prototype = HostDate.prototype;
  }
  DateWrapped.now = now;
  DateWrapped.parse = hostParse;
  DateWrapped.UTC = hostUTC;
  DateWrapped.__fpDateNowPath = true;
  try {
    Object.defineProperty(DateWrapped, "name", { value: "Date" });
  } catch {
    /* ignore */
  }
  try {
    Object.setPrototypeOf(DateWrapped, WinDate);
  } catch {
    try {
      Object.setPrototypeOf(DateWrapped, HostDate);
    } catch {
      /* ignore */
    }
  }

  win.Date = DateWrapped;
  win.__fpDate = DateWrapped;
  win.__fpDateNow = now;
}

/**
 * Complete /_/bscframe (and blank) iframes BotGuard creates during mint.
 * chrome-devtools reverse: src=/_/bscframe → load → href absolute bscframe,
 * readyState=complete, empty body, separate Date/Function realm.
 * iframe_realm_ab: chrome TL with 2 bscframe iframes; jsdom stuck loading.
 */

/**
 * Chrome V8 Math.random is xorshift128+ (not crypto.getRandomValues).
 * path_c_grv_outer: chrome mint grv=0; jsdom grv=7–11 via old Math.random hook.
 */
function installChromeMathRandom(win) {
  if (!win?.Math) return;
  // path_c_grv_outer: chrome cold mint grv=0 — BG uses native Math.random only.
  // Do NOT route through getRandomValues. Prefer host V8 Math.random as-is
  // (xorshift custom stream still diverged body vs Blink). Mark as native later.
  try {
    if (typeof win.Math.random === "function") {
      win.__fpMathRandom = win.Math.random.bind(win.Math);
    }
  } catch {
    /* ignore */
  }
}

/**
 * Seal iframe child realm to Chrome-like parent fingerprint surfaces.
 * bscframe_surface: chrome child UA matches parent; jsdom leaked jsdom UA.
 * Keep Date/Function/Performance as SEPARATE objects (sameDate/sameFn false).
 */
function sealIframeChildRealm(parentWin, cw) {
  // Idempotent: skip if already sealed (avoid re-reading contentWindow).
  if (!cw || !parentWin || cw === parentWin || cw.__fpIframeSealed) return !!cw?.__fpIframeSealed;
  cw.__fpIframeSealed = true;
  try {
    if (cw.document) {
      try {
        Object.defineProperty(cw.document, "readyState", {
          configurable: true,
          get: () => "complete",
        });
      } catch {
        /* ignore */
      }
      try {
        const parentOrigin = new URL(parentWin.location.href).origin + "/";
        Object.defineProperty(cw.document, "referrer", {
          configurable: true,
          get: () => parentOrigin,
        });
      } catch {
        /* ignore */
      }
    }
  } catch {
    /* ignore */
  }
  // Mirror parent navigator surfaces (own getters override jsdom defaults)
  const parentUa = (() => {
    try {
      return parentWin.navigator?.userAgent || CHROME_UA;
    } catch {
      return CHROME_UA;
    }
  })();
  const navKeys = [
    ["userAgent", () => parentUa],
    [
      "appVersion",
      () =>
        "5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/150.0.0.0 Safari/537.36",
    ],
    ["platform", () => PLATFORM],
    ["vendor", () => "Google Inc."],
    ["language", () => "zh-CN"],
    ["languages", () => Object.freeze(["zh-CN", "zh"])],
    ["webdriver", () => false],
    ["hardwareConcurrency", () => NAV_HARDWARE.hardwareConcurrency],
    ["deviceMemory", () => NAV_HARDWARE.deviceMemory],
    ["maxTouchPoints", () => NAV_HARDWARE.maxTouchPoints],
    ["cookieEnabled", () => true],
    ["onLine", () => true],
    ["pdfViewerEnabled", () => true],
    ["productSub", () => "20030107"],
    ["product", () => "Gecko"],
    ["appCodeName", () => "Mozilla"],
    ["appName", () => "Netscape"],
    ["userAgentData", () => parentWin.navigator?.userAgentData || null],
  ];
  const childNavProto = (() => {
    try {
      const Ctor = cw.Navigator || cw.navigator?.constructor;
      return Ctor?.prototype || Object.getPrototypeOf(cw.navigator);
    } catch {
      return null;
    }
  })();
  for (const [k, g] of navKeys) {
    try {
      Object.defineProperty(childNavProto || cw.navigator, k, {
        configurable: true,
        enumerable: true,
        get: g,
      });
      if (childNavProto && Object.prototype.hasOwnProperty.call(cw.navigator, k)) {
        const own = Object.getOwnPropertyDescriptor(cw.navigator, k);
        if (own?.configurable) delete cw.navigator[k];
      }
    } catch {
      try {
        cw.navigator[k] = g();
      } catch {
        /* ignore */
      }
    }
  }
  try {
    if (typeof parentWin.chrome === "object") {
      // Child chrome is a thin clone (csi/loadTimes only) — env.test asserts
      // child.chrome !== parent.chrome and only those two own names.
      const childChrome =
        typeof cw.Object === "function" ? new cw.Object() : {};
      childChrome.loadTimes = parentWin.chrome.loadTimes;
      childChrome.csi = parentWin.chrome.csi;
      cw.chrome = childChrome;
    }
  } catch {
    /* ignore */
  }
  // child_realm_probe residual (2026-07-14): jsdom bscframe child defaults
  // devicePixelRatio=1 while parent is 1.5 — chrome child matches parent dpr.
  // The real hidden /_/bscframe has a 0×0 viewport while outer window and
  // screen metrics still match Chrome. Keep the child frame identity intact:
  // BotGuard executes its VM in this realm and can observe frameElement.
  try {
    const dpr = (() => {
      try {
        return parentWin.devicePixelRatio || WINDOW_METRICS.devicePixelRatio;
      } catch {
        return WINDOW_METRICS.devicePixelRatio;
      }
    })();
    const dimKeys = [
      ["devicePixelRatio", () => dpr],
      ["innerWidth", () => 0],
      ["innerHeight", () => 0],
      ["outerWidth", () => WINDOW_METRICS.outerWidth],
      ["outerHeight", () => WINDOW_METRICS.outerHeight],
      // Match parent chrome screen offset (fe_flag_reverse: 15, not 0)
      ["screenX", () => WINDOW_METRICS.screenX ?? 15],
      ["screenY", () => WINDOW_METRICS.screenY ?? 15],
      ["screenLeft", () => WINDOW_METRICS.screenLeft ?? 15],
      ["screenTop", () => WINDOW_METRICS.screenTop ?? 15],
    ];
    for (const [k, g] of dimKeys) {
      try {
        Object.defineProperty(cw, k, {
          configurable: true,
          enumerable: true,
          get: g,
        });
      } catch {
        try {
          cw[k] = g();
        } catch {
          /* ignore */
        }
      }
    }
    // Mirror chrome chrome bars / frame identity on child realm (R/q probes)
    try {
      const bar =
        parentWin.menubar ||
        (parentWin.BarProp ? new parentWin.BarProp() : { visible: true });
      for (const name of [
        "menubar",
        "toolbar",
        "locationbar",
        "personalbar",
        "scrollbars",
        "statusbar",
      ]) {
        try {
          Object.defineProperty(cw, name, {
            configurable: true,
            enumerable: true,
            get: () => bar,
          });
        } catch {
          try {
            cw[name] = bar;
          } catch {
            /* ignore */
          }
        }
      }
      for (const [k, g] of [
        ["closed", () => false],
        ["opener", () => null],
      ]) {
        try {
          Object.defineProperty(cw, k, {
            configurable: true,
            enumerable: true,
            get: g,
          });
        } catch {
          /* ignore */
        }
      }
    } catch {
      /* ignore */
    }
  } catch {
    /* ignore */
  }
  // path_c residual: do NOT read parentWin.screen[k] during seal — that
  // counts as host screen.* hits (chrome cold mint: screen.* = 0). Use
  // SCREEN_PROPS constants so child matches parent without touching getters.
  try {
    if (cw.screen) {
      const screenVals = {
        width: SCREEN_PROPS.width,
        height: SCREEN_PROPS.height,
        availWidth: SCREEN_PROPS.availWidth,
        availHeight: SCREEN_PROPS.availHeight,
        colorDepth: SCREEN_PROPS.colorDepth,
        pixelDepth: SCREEN_PROPS.pixelDepth,
        availLeft: SCREEN_PROPS.availLeft ?? 0,
        availTop: SCREEN_PROPS.availTop ?? 0,
      };
      for (const [k, v] of Object.entries(screenVals)) {
        try {
          Object.defineProperty(cw.screen, k, {
            configurable: true,
            enumerable: true,
            get: () => v,
          });
        } catch {
          /* ignore */
        }
      }
    }
  } catch {
    /* ignore */
  }
  // Child navigator.plugins must match parent (chrome cold: same PluginArray
  // length). jsdom child defaults to empty + brand-check throws with
  // node_modules paths (probe_host_leaks_mint).
  try {
    const pNav = parentWin.navigator;
    const cNav = cw.navigator;
    if (pNav && cNav) {
      const plugins = pNav.__fpPlugins || pNav.plugins;
      const mimeTypes = pNav.__fpMimeTypes || pNav.mimeTypes;
      if (plugins) {
        const get_plugins = function get_plugins() {
          return plugins;
        };
        const Ctor = cw.Navigator || cNav.constructor;
        const target = Ctor?.prototype || cNav;
        Object.defineProperty(target, "plugins", {
          configurable: true,
          enumerable: true,
          get: get_plugins,
        });
        try {
          const own = Object.getOwnPropertyDescriptor(cNav, "plugins");
          if (own?.configurable) delete cNav.plugins;
        } catch {
          /* ignore */
        }
      }
      if (mimeTypes) {
        const get_mimeTypes = function get_mimeTypes() {
          return mimeTypes;
        };
        const Ctor = cw.Navigator || cNav.constructor;
        const target = Ctor?.prototype || cNav;
        Object.defineProperty(target, "mimeTypes", {
          configurable: true,
          enumerable: true,
          get: get_mimeTypes,
        });
        try {
          const own = Object.getOwnPropertyDescriptor(cNav, "mimeTypes");
          if (own?.configurable) delete cNav.mimeTypes;
        } catch {
          /* ignore */
        }
      }
    }
  } catch {
    /* ignore */
  }
  // streamz_date_ab: bare new Date() in child must hit Date.now like parent
  try {
    installChromeDateNowPath(cw);
  } catch {
    /* ignore */
  }
  // Chrome keeps the bscframe Performance surface on its own realm's
  // prototype as well. jsdom creates a separate Performance prototype for
  // the iframe, so install the passive timeline and memory getter there.
  try {
    const cperf = cw.performance;
    const cproto = cperf && (Object.getPrototypeOf(cperf) || cperf);
    if (cperf && cproto) {
      const corigin = Number(cperf.timeOrigin) || Date.now();
      const cmem = makePerformanceMemoryInfo(cw, PERFORMANCE_MEMORY);
      Object.defineProperty(cproto, "memory", {
        configurable: true,
        enumerable: true,
        get: () => cmem,
      });
      Object.defineProperty(cproto, Symbol.toStringTag, {
        value: "Performance",
        configurable: true,
      });
      installChromePerformanceTimeline(cw, corigin);
    }
  } catch {
    /* ignore */
  }
  try {
    installBscframePerformanceClock(cw);
  } catch {
    /* ignore */
  }
  // settimeout0_residual: BG outer idle ternary binds B.requestIdleCallback on
  // the realm that runs the shell. Parent gets rIC via patchTimerNatives; jsdom
  // bsc child does not — falls through to setTimeout(fn,0) → env_vector residual
  // setTimeout.0×1 @ ~t=172 after first cw. Install a *local* child rIC (not
  // parent.bind — cross-realm bind breaks jsdom window.close). Chrome cold has
  // rIC on both realms; delay always ≥1 so probe never books setTimeout.0.
  try {
    if (typeof cw.requestIdleCallback !== "function") {
      const rawST =
        typeof parentWin.__fpRawSetTimeout === "function"
          ? parentWin.__fpRawSetTimeout.bind(parentWin)
          : typeof setTimeout === "function"
            ? setTimeout
            : parentWin.setTimeout.bind(parentWin);
      const rawCT =
        typeof clearTimeout === "function"
          ? clearTimeout
          : parentWin.clearTimeout?.bind(parentWin);
      const ids = new Map();
      let seq = 1;
      const requestIdleCallback = function requestIdleCallback(cb, opts) {
        const id = seq++;
        const cap =
          opts && Number.isFinite(Number(opts.timeout))
            ? Math.max(1, Math.min(4, Number(opts.timeout)))
            : 1;
        const handle = rawST(() => {
          ids.delete(id);
          try {
            cb({
              didTimeout: false,
              timeRemaining: () => 0,
            });
          } catch {
            /* ignore */
          }
        }, cap);
        ids.set(id, handle);
        return id;
      };
      const cancelIdleCallback = function cancelIdleCallback(id) {
        const h = ids.get(id);
        if (h != null) {
          ids.delete(id);
          try {
            rawCT(h);
          } catch {
            /* ignore */
          }
        }
      };
      try {
        Object.defineProperty(cw, "requestIdleCallback", {
          configurable: true,
          enumerable: true,
          writable: true,
          value: requestIdleCallback,
        });
        Object.defineProperty(cw, "cancelIdleCallback", {
          configurable: true,
          enumerable: true,
          writable: true,
          value: cancelIdleCallback,
        });
      } catch {
        try {
          cw.requestIdleCallback = requestIdleCallback;
          cw.cancelIdleCallback = cancelIdleCallback;
        } catch {
          /* ignore */
        }
      }
    }
  } catch {
    /* ignore */
  }
  return true;
}

/**
 * Cap document.getElementsByTagName during BotGuard mint.
 * body_host_reads: chrome cold ×0, jsdom ×6–8 — extra iframe/frame/base list
 * walks bloat prev (mid prefix merged into field).
 *
 * OPENCODE_TAGNAME_CAP:
 *   unset / "0" — hard empty for ALL tags (chrome ×0). Default. Installs wrapper
 *                 (does NOT early-return — old bug left CAP=0 uncapped).
 *   "1"         — one real hit per thrash tag (iframe/frame/base), then empty;
 *                 other tags soft-cap after 1 global real hit.
 *   N>1         — soft-cap after N global hits; thrash tags still hard-empty after 1.
 *
 * Evidence: jsdom_env_vector_live.json tagName=8 (iframe×3 frame×3 base×2).
 */
function installGetElementsByTagNameCap(win) {
  if (!win?.document) return;
  if (win.document.__fpTagNameCap) return;
  win.document.__fpTagNameCap = true;
  const raw =
    process.env.OPENCODE_TAGNAME_CAP != null
      ? process.env.OPENCODE_TAGNAME_CAP
      : "0";
  const max = Math.max(0, Number(raw));
  // Per-tag thrash: chrome never lists these during mint.
  // CAP=0 → 0 real; CAP=1 → 1 real then empty; CAP>1 → still 1 real (hard).
  const thrashAllow = max === 0 ? 0 : 1;
  const thrashHits = Object.create(null);
  let n = 0; // global real returns (non-empty path)
  try {
    const proto = win.Document?.prototype;
    const orig = proto?.getElementsByTagName;
    if (typeof orig !== "function") return;
    const empty = (() => {
      try {
        return orig.call(win.document, "__fp_empty_tag_cap__");
      } catch {
        return [];
      }
    })();
    const isThrash = (tag) =>
      tag === "iframe" || tag === "frame" || tag === "base";
    // CAP=0 hard-empty must win over later wrappers (envVector probe installs
    // INNER then OUTER mid-block; re-apply after probe via installTagNameCapHard).
    const wrap = function getElementsByTagName(name) {
      const tag = String(name || "").toLowerCase();
      // CAP=0: chrome ×0 — every tag returns empty immediately.
      if (max === 0) {
        try {
          return empty;
        } catch {
          return orig.call(this, name);
        }
      }
      // Thrash tags (iframe/frame/base): at most thrashAllow real hits each.
      if (isThrash(tag)) {
        const hits = thrashHits[tag] || 0;
        if (hits >= thrashAllow) {
          try {
            return empty;
          } catch {
            /* fall through to orig */
          }
        }
        thrashHits[tag] = hits + 1;
        n++;
        return orig.call(this, name);
      }
      // Non-thrash: soft-cap after `max` global real returns.
      if (n >= max) {
        try {
          return empty;
        } catch {
          return orig.call(this, name);
        }
      }
      n++;
      return orig.call(this, name);
    };
    wrap.__fpTagNameCapFn = true;
    proto.getElementsByTagName = wrap;
    // Also own-property on document instance (some BG paths bind document methods).
    try {
      win.document.getElementsByTagName = wrap.bind(win.document);
    } catch {
      /* ignore */
    }
    // Cap querySelectorAll iframe/frame thrash only (chrome ×0 tagName lists).
    // Do NOT empty getElementsByClassName globally — that can break layout/BG.
    if (max === 0) {
      try {
        const om = proto.querySelectorAll;
        if (typeof om === "function" && !om.__fpTagNameCapFn) {
          const w = function querySelectorAll(sel, ...rest) {
            try {
              const q = String(sel || "").toLowerCase();
              if (q.includes("iframe") || q.includes("frame")) {
                return empty;
              }
            } catch {
              /* fall through */
            }
            return om.call(this, sel, ...rest);
          };
          w.__fpTagNameCapFn = true;
          proto.querySelectorAll = w;
        }
      } catch {
        /* ignore */
      }
    }
    try {
      markNativeLater(win, proto.getElementsByTagName, "getElementsByTagName");
    } catch {
      /* ignore */
    }
  } catch {
    /* ignore */
  }
}

function installBscframeIframeLoads(win) {
  if (!win?.document) return;
  // chrome-devtools reverse: atob("L18vYnNjZnJhbWU") => "/_/bscframe" only.
  // Do NOT treat empty/about:blank as bsc — that scheduled phantom completes and
  // iframe_src_timeline showed jsdom load×2 + mid-mint extra iframe vs chrome×2.
  const isBsc = (s) =>
    typeof s === "string" &&
    (/\/_\/bscframe|bscframe/i.test(s) ||
      /accounts\.google\.com\/_\/bscframe/i.test(s));

  // mid_iframe_detail residual: load listener order is BG bubble then our
  // capture seal — R() runs on unsealed child (dpr=1). Lazy-seal on first
  // contentWindow get so R() and post-success q=contentWindow see chrome child.
  //
  // contentWindow thrash (soft-count only — NEVER skip real BG R() gets):
  //   chrome ×3, jsdom residual ×6–8 when mid blank iframes stay in tree.
  //   Primary fix is installBlockMidIframe (fewer live frames → fewer gets).
  //   This getter only seals bsc children once; __fpCwReadN is diagnostic.
  //   Do NOT short-circuit or cache-return without origGet — R() needs live cw.
  try {
    const proto = win.HTMLIFrameElement?.prototype;
    if (proto && !proto.__fpLazySealCw) {
      const desc = Object.getOwnPropertyDescriptor(proto, "contentWindow");
      if (desc?.get) {
        const origGet = desc.get;
        let cwN = 0;
        Object.defineProperty(proto, "contentWindow", {
          configurable: true,
          enumerable: desc.enumerable !== false,
          get: function () {
            // Soft-count only (env residual diagnostics). Always call origGet.
            cwN++;
            try {
              win.__fpCwReadN = cwN;
            } catch {
              /* ignore */
            }
            // Skip seal work for mid-blocked blanks — still return real cw so
            // any accidental get does not throw; seal only real bsc frames.
            const cw = origGet.call(this);
            if (this.__fpMidBlocked) return cw;
            try {
              const src = String(this.src || this.getAttribute?.("src") || "");
              if (
                cw &&
                !cw.__fpIframeSealed &&
                isBsc(src) &&
                !this.__fpForceBlankFail
              ) {
                sealIframeChildRealm(win, cw);
              }
            } catch {
              /* ignore */
            }
            return cw;
          },
        });
        proto.__fpLazySealCw = true;
      }
    }
  } catch {
    /* ignore */
  }

  // chrome-devtools / hook_bg_timeout_m residual (critical):
  // BG F()/l() creates iframe, sets src=bscframe, on load runs R():
  //   contentWindow.location.href.match(/^h/) ? null (SUCCESS) : false (FAIL→retry)
  // Chrome cold re-eval: first iframe load often about:blank (src "") → R FAIL
  //   → O() remove + l(W+1) retry → iframe×2. Second succeeds.
  //
  // path_c / bsc_load_timeline residual (2026-07-14):
  // Chrome cold: first iframe load often about:blank → R() false → n.push(29)
  // + l() retry → second iframe R() null → n.push(15). jsdom first load is
  // already https://…/bscframe → only n.push(15) → body digest diverge.
  //
  // Strategy (default OFF): path_c chrome TL is iframe×2 first-success (n.push
  // 15 only). blank-on n.push(29)+15 helps AAAA sometimes but iframe×4 and
  // still uicd. Opt-in OPENCODE_BSC_BLANK_FAIL=1 for R-fail research.
  // When on: rewrite FIRST bsc src to about:blank; swallow load×2 on fail iframe.
  // Default OFF: blank-on inflates prev (fieldStart drifts into mid; prev~75+).
  // path_c chrome TL is often first-success iframe×2. Opt-in =1 for R-fail research.
  const blankFailEnabled = process.env.OPENCODE_BSC_BLANK_FAIL === "1";

  const schedule = (iframe) => {
    if (!iframe || iframe.__fpBscScheduled) return;
    iframe.__fpBscScheduled = true;
    iframe.__fpBscLoadCount = 0;
    try {
      iframe.addEventListener(
        "load",
        (ev) => {
          iframe.__fpBscLoadCount = (iframe.__fpBscLoadCount || 0) + 1;

          // Fail iframe (about:blank): no seal; swallow ResourceLoader double-load
          // so BG load handler only sees one R-fail (avoids iframe×4).
          if (iframe.__fpForceBlankFail) {
            if (iframe.__fpBscLoadCount > 1) {
              try {
                ev.stopImmediatePropagation();
              } catch {
                /* ignore */
              }
              try {
                ev.stopPropagation();
              } catch {
                /* ignore */
              }
              try {
                if (typeof ev.preventDefault === "function") ev.preventDefault();
              } catch {
                /* ignore */
              }
            }
            return;
          }

          // The lazy contentWindow getter performs the single child-realm seal
          // when BotGuard first observes the frame. Avoid reading contentWindow
          // again from the load listener, which adds a host-only access.
          if (iframe.__fpBscLoadCount > 1) {
            try {
              ev.stopImmediatePropagation();
            } catch {
              /* ignore */
            }
            try {
              ev.stopPropagation();
            } catch {
              /* ignore */
            }
            try {
              if (typeof ev.preventDefault === "function") ev.preventDefault();
            } catch {
              /* ignore */
            }
          }
        },
        true
      );
    } catch {
      /* ignore */
    }
    // Do NOT microtask-seal before load: body_host_reads / tagname_cw_stack
    // showed sealChild → contentWindow ×2 before BG R(), inflating cw reads
    // (jsdom ×7 vs chrome ×3). Seal only on load success path above.
  };

  /** First bscframe src → about:blank so R() fails once (chrome cold). */
  const rewriteFirstBscSrc = (iframe, s) => {
    if (!isBsc(s)) return s;
    if (!blankFailEnabled) return s;
    if (!win.__fpBscBlankFailDone) {
      win.__fpBscBlankFailDone = true;
      iframe.__fpForceBlankFail = true;
      return "about:blank";
    }
    return s;
  };

  const hookIframeSrc = (proto) => {
    if (!proto) return;
    const desc = Object.getOwnPropertyDescriptor(proto, "src");
    if (!desc || typeof desc.set !== "function" || desc.set.__fpBscframe) return;
    const origSet = desc.set;
    const origGet = desc.get;
    const set = function (v) {
      const raw = String(v ?? "");
      const s = rewriteFirstBscSrc(this, raw);
      const r = origSet.call(this, s);
      if (isBsc(raw) || this.__fpForceBlankFail) schedule(this);
      return r;
    };
    set.__fpBscframe = true;
    try {
      Object.defineProperty(proto, "src", {
        configurable: true,
        enumerable: true,
        get: origGet,
        set,
      });
    } catch {
      /* ignore */
    }
  };

  try {
    hookIframeSrc(win.HTMLIFrameElement?.prototype);
  } catch {
    /* ignore */
  }

  // also setAttribute('src', ...) — chrome sometimes uses this path
  try {
    const proto = win.Element?.prototype;
    if (proto && typeof proto.setAttribute === "function" && !proto.setAttribute.__fpBscframe) {
      const osa = proto.setAttribute;
      proto.setAttribute = function setAttribute(name, value) {
        let val = value;
        try {
          if (
            String(this.tagName || "").toLowerCase() === "iframe" &&
            String(name).toLowerCase() === "src"
          ) {
            const raw = String(value ?? "");
            const val2 = rewriteFirstBscSrc(this, raw);
            const r = osa.call(this, name, val2);
            if (isBsc(raw) || this.__fpForceBlankFail) schedule(this);
            return r;
          }
        } catch {
          /* fall through */
        }
        return osa.call(this, name, val);
      };
      proto.setAttribute.__fpBscframe = true;
    }
  } catch {
    /* ignore */
  }
}

/**
 * Fire load events for Google BotGuard / connectivity pixel beacons.
 * Live chrome mint path hits /generate_204 and streamz; jsdom often leaves
 * Image complete=false forever, which shows up as a larger 0x52 block in bang
 * tokens and MI gf.uicd under undici jar while chrome cold same-program TL.
 */
function installGoogleBeaconLoads(win) {
  if (!win?.document) return;
  const isBeacon = (s) =>
    typeof s === "string" &&
    (/generate_204|\/gen_204|client_streamz|\/bg\/|botguard|google\.com\/.*\.(gif|png)|csi\?/i.test(
      s
    ) ||
      (s.startsWith("/") && /204|streamz|gen_/i.test(s)));

  const fireLoad = (img) => {
    try {
      // chrome-devtools: generate_204 succeeds as 1×1 pixel complete image
      try {
        Object.defineProperty(img, "complete", {
          configurable: true,
          get: () => true,
        });
      } catch {
        try {
          img.complete = true;
        } catch {
          /* ignore */
        }
      }
      for (const [k, v] of [
        ["naturalWidth", 1],
        ["naturalHeight", 1],
        ["width", 1],
        ["height", 1],
      ]) {
        try {
          Object.defineProperty(img, k, {
            configurable: true,
            get: () => v,
          });
        } catch {
          try {
            img[k] = v;
          } catch {
            /* ignore */
          }
        }
      }
      try {
        if (!img.getAttribute("width")) img.setAttribute("width", "1");
        if (!img.getAttribute("height")) img.setAttribute("height", "1");
      } catch {
        /* ignore */
      }
      const Ev = win.Event || globalThis.Event;
      if (typeof Ev === "function") {
        img.dispatchEvent(new Ev("load"));
      }
      if (typeof img.onload === "function") {
        try {
          img.onload(typeof Ev === "function" ? new Ev("load") : undefined);
        } catch {
          /* ignore */
        }
      }
    } catch {
      /* ignore */
    }
  };

  const hookSrc = (proto) => {
    if (!proto) return;
    const desc = Object.getOwnPropertyDescriptor(proto, "src");
    if (!desc || typeof desc.set !== "function" || desc.set.__fpBeacon) return;
    const origSet = desc.set;
    const origGet = desc.get;
    const set = function (v) {
      const s = String(v ?? "");
      const r = origSet.call(this, v);
      if (isBeacon(s)) {
        // path_c_dim_values: prefer microtask over setTimeout(0) so BG timer
        // surface matches chrome cold mint (no extra 0-delay timer).
        try {
          queueMicrotask(() => fireLoad(this));
        } catch {
          try {
            // delay≥1 — never book setTimeout.0 on googleish timer surface
            // (body_host_reads chrome stVals has no trailing 0).
            const rawST =
              typeof win.__fpRawSetTimeout === "function"
                ? win.__fpRawSetTimeout
                : setTimeout;
            rawST(() => fireLoad(this), 1);
          } catch {
            fireLoad(this);
          }
        }
      }
      return r;
    };
    set.__fpBeacon = true;
    try {
      Object.defineProperty(proto, "src", {
        configurable: true,
        enumerable: true,
        get: origGet,
        set,
      });
    } catch {
      /* ignore */
    }
  };

  try {
    hookSrc(win.HTMLImageElement?.prototype);
  } catch {
    /* ignore */
  }
  // BG may setAttribute('src', '/generate_204?...') instead of img.src=
  // (jsdom_img_beacon_mint: setAttribute left complete=false nw=0; .src path OK)
  try {
    const proto = win.Element?.prototype || win.HTMLElement?.prototype;
    if (
      proto &&
      typeof proto.setAttribute === "function" &&
      !proto.setAttribute.__fpBeaconImg
    ) {
      const osa = proto.setAttribute;
      proto.setAttribute = function setAttribute(name, value) {
        const r = osa.call(this, name, value);
        try {
          if (
            String(this.tagName || "").toLowerCase() === "img" &&
            String(name).toLowerCase() === "src" &&
            isBeacon(String(value ?? ""))
          ) {
            try {
              queueMicrotask(() => fireLoad(this));
            } catch {
              try {
                const rawST =
                  typeof win.__fpRawSetTimeout === "function"
                    ? win.__fpRawSetTimeout
                    : setTimeout;
                rawST(() => fireLoad(this), 1);
              } catch {
                fireLoad(this);
              }
            }
          }
        } catch {
          /* ignore */
        }
        return r;
      };
      proto.setAttribute.__fpBeaconImg = true;
    }
  } catch {
    /* ignore */
  }
  try {
    // Blink: `new Image()` constructs HTMLImageElement WITHOUT calling
    // document.createElement('img'). jsdom's Image routes through
    // document.createElement — mint_timeline_ab / chrome-devtools reverse:
    // chrome hits new Image + Image.src=/generate_204 only; jsdom also
    // emitted createElement(img) which BG's createElement probe sees.
    // Build via a side document so main document.createElement is never hit.
    const OI = win.Image;
    if (typeof OI === "function" && !OI.__fpChromeImage) {
      const Wrapped = function Image(w0, h0) {
        let img = null;
        try {
          const side = win.document.implementation.createHTMLDocument("");
          img = side.createElement("img");
          try {
            // adopt into page document so ownerDocument matches page realm
            if (typeof win.document.adoptNode === "function") {
              img = win.document.adoptNode(img);
            }
          } catch {
            /* keep side-owned node; still usable for src/beacon */
          }
        } catch {
          /* fall through */
        }
        if (!img) {
          // last resort: call original Image but temporarily swap createElement
          // to a silent side path so BG-wrapped createElement is not observed
          const doc = win.document;
          const ce = doc.createElement;
          try {
            const side = doc.implementation.createHTMLDocument("");
            doc.createElement = function createElement(tag, ...rest) {
              return side.createElement(tag, ...rest);
            };
            img = typeof OI === "function" ? new OI(w0, h0) : side.createElement("img");
          } catch {
            img = ce.call(doc, "img");
          } finally {
            try {
              doc.createElement = ce;
            } catch {
              /* ignore */
            }
          }
        }
        if (w0) {
          try {
            img.width = w0;
          } catch {
            /* ignore */
          }
        }
        if (h0) {
          try {
            img.height = h0;
          } catch {
            /* ignore */
          }
        }
        return img;
      };
      try {
        Wrapped.prototype = OI.prototype;
      } catch {
        try {
          Wrapped.prototype = win.HTMLImageElement?.prototype;
        } catch {
          /* ignore */
        }
      }
      Wrapped.__fpChromeImage = true;
      Wrapped.__fpBeacon = true;
      try {
        Object.defineProperty(Wrapped, "name", { value: "Image" });
      } catch {
        /* ignore */
      }
      try {
        Object.setPrototypeOf(Wrapped, OI);
      } catch {
        /* ignore */
      }
      win.Image = Wrapped;
    }
  } catch {
    /* ignore */
  }

  // sendBeacon for streamz POSTs — always succeed like Chrome connectivity
  try {
    const nav = win.navigator;
    if (nav && typeof nav.sendBeacon === "function") {
      const orig = nav.sendBeacon.bind(nav);
      function sendBeacon(url, data) {
        try {
          return orig(url, data);
        } catch {
          return true;
        }
      }
      try {
        Object.defineProperty(nav, "sendBeacon", {
          configurable: true,
          enumerable: true,
          writable: true,
          value: sendBeacon,
        });
      } catch {
        nav.sendBeacon = sendBeacon;
      }
      win.__fpSendBeacon = sendBeacon;
    } else if (nav) {
      function sendBeacon() {
        return true;
      }
      try {
        Object.defineProperty(nav, "sendBeacon", {
          configurable: true,
          enumerable: true,
          value: sendBeacon,
        });
      } catch {
        nav.sendBeacon = sendBeacon;
      }
      win.__fpSendBeacon = sendBeacon;
    }
  } catch {
    /* ignore */
  }
}

/**
 * APIs present in live Chrome that jsdom omits and BotGuard may probe.
 * Stubs return safe empty/denied values — never throw "not defined".
 */
function installMissingChromeApis(win) {
  // OffscreenCanvas — BotGuard may create off-DOM canvas for WebGL
  if (typeof win.OffscreenCanvas === "undefined") {
    try {
      win.OffscreenCanvas = function OffscreenCanvas(w, h) {
        const c = win.document.createElement("canvas");
        c.width = w || 300;
        c.height = h || 150;
        this.width = c.width;
        this.height = c.height;
        this.getContext = (type, attrs) => c.getContext(type, attrs);
        this.convertToBlob = async () => new Blob([]);
        this.transferToImageBitmap = () => null;
      };
    } catch {
      /* ignore */
    }
  }

  if (typeof win.createImageBitmap === "undefined") {
    win.createImageBitmap = async () => ({
      width: 1,
      height: 1,
      close() {},
    });
  }

  // RTCPeerConnection: live chrome-devtools gathers mDNS ICE + real SDP.
  // Empty SDP / no candidates is a hard host diverge for BotGuard WebRTC probes.
  if (typeof win.RTCPeerConnection === "undefined") {
    const mkSdp = () => {
      const sess = String(Math.floor(Math.random() * 9e18));
      return [
        "v=0",
        "o=- " + sess + " 2 IN IP4 127.0.0.1",
        "s=-",
        "t=0 0",
        "a=group:BUNDLE 0",
        "a=extmap-allow-mixed",
        "a=msid-semantic: WMS",
        "m=application 9 UDP/DTLS/SCTP webrtc-datachannel",
        "c=IN IP4 0.0.0.0",
        "a=ice-ufrag:xxxx",
        "a=ice-pwd:yyyyyyyyyyyyyyyyyyyyyy",
        "a=ice-options:trickle",
        "a=fingerprint:sha-256 https://example.com/user/alpha:https://example.org/u/victor:https://example.net/profile/quebec:https://example.com/user/alpha",
        "a=setup:actpass",
        "a=mid:0",
        "a=sctp-port:5000",
        "a=max-message-size:262144",
        "",
      ].join("\r\n");
    };
    const mkUuid = () =>
      "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
        const r = (Math.random() * 16) | 0;
        return (c === "x" ? r : (r & 0x3) | 0x8).toString(16);
      });
    win.RTCPeerConnection = function RTCPeerConnection() {
      this.localDescription = null;
      this.remoteDescription = null;
      this.connectionState = "new";
      this.iceConnectionState = "new";
      this.iceGatheringState = "new";
      this.signalingState = "stable";
      this.onicecandidate = null;
      this.onconnectionstatechange = null;
      this.onicegatheringstatechange = null;
      this.createDataChannel = (label) => ({
        label: label || "",
        readyState: "connecting",
        send() {},
        close() {},
        addEventListener() {},
        removeEventListener() {},
      });
      this.createOffer = async () => ({ type: "offer", sdp: mkSdp() });
      this.createAnswer = async () => ({ type: "answer", sdp: mkSdp() });
      this.setLocalDescription = async (d) => {
        this.localDescription = d;
        this.iceGatheringState = "gathering";
        // Fire two mDNS host candidates like live Chrome (chrome_deep_host.json)
        const fire = (cand) => {
          const ev = {
            candidate: cand
              ? {
                  candidate: cand,
                  sdpMid: "0",
                  sdpMLineIndex: 0,
                }
              : null,
          };
          try {
            if (typeof this.onicecandidate === "function") this.onicecandidate(ev);
          } catch {
            /* ignore */
          }
        };
        setTimeout(() => {
          const u1 = mkUuid();
          const u2 = mkUuid();
          fire(
            "candidate:2449010739 1 udp 2113937151 " +
              u1 +
              ".local 54321 typ host generation 0 ufrag xxxx network-cost 999"
          );
          fire(
            "candidate:3496671335 1 udp 2113942271 " +
              u2 +
              ".local 54322 typ host generation 0 ufrag xxxx network-cost 999"
          );
          this.iceGatheringState = "complete";
          fire(null);
        }, 10);
      };
      this.setRemoteDescription = async (d) => {
        this.remoteDescription = d;
      };
      this.addIceCandidate = async () => {};
      this.close = () => {
        this.connectionState = "closed";
      };
      this.getStats = async () => new Map();
      this.addEventListener = () => {};
      this.removeEventListener = () => {};
    };
    win.webkitRTCPeerConnection = win.RTCPeerConnection;
  }

  if (typeof win.RTCSessionDescription === "undefined") {
    win.RTCSessionDescription = function (init) {
      this.type = init?.type;
      this.sdp = init?.sdp || "";
    };
  }

  if (typeof win.Notification === "undefined") {
    win.Notification = function Notification() {};
    // Live chrome-devtools: Notification.permission === "default"
    win.Notification.permission = "default";
    win.Notification.requestPermission = async () => "default";
  }

  // CSS.supports — chrome true for display:grid; jsdom often missing CSS global
  if (typeof win.CSS === "undefined" || typeof win.CSS?.supports !== "function") {
    win.CSS = win.CSS || {};
    win.CSS.supports = function supports(prop, value) {
      if (arguments.length === 1 && typeof prop === "string") {
        return /display\\s*:\\s*grid|display\\s*:\\s*flex/i.test(prop);
      }
      if (String(prop) === "display" && /grid|flex/i.test(String(value))) return true;
      return true;
    };
  }

  // document.featurePolicy — live chrome: typeof === "object"
  try {
    if (win.document && typeof win.document.featurePolicy === "undefined") {
      win.document.featurePolicy = {
        allowsFeature: () => true,
        features: () => [],
        allowedFeatures: () => [],
        getAllowlistForFeature: () => ["*"],
      };
    }
  } catch {
    /* ignore */
  }

  // navigator.gpu — live chrome-devtools has WebGPU adapter on this host
  try {
    const adapter = {
      features: new Set(),
      limits: {},
      isFallbackAdapter: false,
      requestDevice: async () => ({ destroy() {} }),
      requestAdapterInfo: async () => ({
        vendor: "nvidia",
        architecture: "ampere",
        device: "",
        description: "NVIDIA GeForce RTX 3080",
      }),
    };
    const gpu = {
      requestAdapter: async () => adapter,
      getPreferredCanvasFormat: () => "bgra8unorm",
    };
    try {
      defineNav(win, "gpu", () => gpu);
    } catch {
      try {
        Object.defineProperty(win.navigator, "gpu", {
          configurable: true,
          enumerable: true,
          get: () => gpu,
        });
      } catch {
        win.navigator.gpu = gpu;
      }
    }
  } catch {
    /* ignore */
  }

  // IndexedDB minimal surface
  if (typeof win.indexedDB === "undefined") {
    win.indexedDB = {
      open() {
        const req = {
          result: null,
          error: null,
          onsuccess: null,
          onerror: null,
          onupgradeneeded: null,
        };
        setTimeout(() => {
          req.result = {
            name: "",
            version: 1,
            objectStoreNames: { length: 0, contains: () => false },
            createObjectStore() {
              return {};
            },
            transaction() {
              return {
                objectStore() {
                  return {
                    get: () => ({ onsuccess: null, onerror: null }),
                    put: () => ({ onsuccess: null, onerror: null }),
                  };
                },
                oncomplete: null,
              };
            },
            close() {},
          };
          if (typeof req.onsuccess === "function") req.onsuccess({ target: req });
        }, 0);
        return req;
      },
      deleteDatabase() {
        return { onsuccess: null, onerror: null };
      },
      cmp: (a, b) => (a < b ? -1 : a > b ? 1 : 0),
    };
  }

  if (typeof win.caches === "undefined") {
    win.caches = {
      open: async () => ({
        match: async () => undefined,
        put: async () => {},
        delete: async () => false,
        keys: async () => [],
      }),
      has: async () => false,
      keys: async () => [],
      delete: async () => false,
      match: async () => undefined,
    };
  }

  // URL.createObjectURL / revokeObjectURL — Chrome always has these; jsdom may not.
  // BotGuard/blob worker probes call createObjectURL; missing => host residual.
  try {
    const blobUrls = new Map();
    let blobSeq = 0;
    if (typeof win.URL?.createObjectURL !== "function") {
      if (!win.URL) win.URL = globalThis.URL;
      win.URL.createObjectURL = function createObjectURL(obj) {
        const id = "blob:https://accounts.google.com/" + (++blobSeq) + "-" + Math.random().toString(16).slice(2);
        try {
          blobUrls.set(id, obj);
        } catch {
          /* ignore */
        }
        return id;
      };
      win.URL.revokeObjectURL = function revokeObjectURL(u) {
        try {
          blobUrls.delete(u);
        } catch {
          /* ignore */
        }
      };
      markNativeLater(win, win.URL.createObjectURL, "createObjectURL");
      markNativeLater(win, win.URL.revokeObjectURL, "revokeObjectURL");
    }
  } catch {
    /* ignore */
  }

  // Worker stub — BotGuard may probe Worker existence
  if (typeof win.Worker === "undefined") {
    win.Worker = function Worker() {
      this.onmessage = null;
      this.onerror = null;
      this.postMessage = () => {};
      this.terminate = () => {};
      this.addEventListener = () => {};
      this.removeEventListener = () => {};
    };
  }

  if (typeof win.SharedWorker === "undefined") {
    win.SharedWorker = function SharedWorker() {
      this.port = {
        postMessage() {},
        start() {},
        close() {},
        addEventListener() {},
        removeEventListener() {},
      };
    };
  }

  // Headless Chrome without COOP/COEP: SharedArrayBuffer is undefined.
  // Node/jsdom exposes it — BotGuard can detect that as non-browser.
  try {
    Object.defineProperty(win, "SharedArrayBuffer", {
      configurable: true,
      enumerable: false,
      get() {
        return undefined;
      },
      set() {},
    });
  } catch {
    try {
      win.SharedArrayBuffer = undefined;
    } catch {
      /* ignore */
    }
  }
  // crossOriginIsolated false matches non-isolated Chrome pages
  try {
    define(win, "crossOriginIsolated", () => false);
  } catch {
    win.crossOriginIsolated = false;
  }

  // navigator.userAgentData is null on some headless Chrome builds we probed;
  // keep brands when present but also support OPENCODE_NO_UADATA=1
  if (process.env.OPENCODE_NO_UADATA === "1") {
    try {
      define(win.navigator, "userAgentData", () => null);
    } catch {
      /* ignore */
    }
  }

  // Object.prototype.toString on document: Chrome → [object HTMLDocument]
  // jsdom → [object Document]. Patch Symbol.toStringTag.
  try {
    const doc = win.document;
    if (doc && Object.prototype.toString.call(doc) !== "[object HTMLDocument]") {
      Object.defineProperty(doc, Symbol.toStringTag, {
        configurable: true,
        get() {
          return "HTMLDocument";
        },
      });
    }
  } catch {
    /* ignore */
  }

  // Notification.permission: live chrome-devtools headed = "default"
  // (older headless probe said "denied" — prefer headed live).
  if (win.Notification) {
    try {
      define(win.Notification, "permission", () => "default");
    } catch {
      try {
        win.Notification.permission = "default";
      } catch {
        /* ignore */
      }
    }
  }

  // notifications permission query: live chrome-devtools = "prompt"
  try {
    if (win.navigator?.permissions?.query) {
      const oq = win.navigator.permissions.query.bind(win.navigator.permissions);
      win.navigator.permissions.query = async function (desc) {
        if (desc && desc.name === "notifications") {
          return {
            state: "prompt",
            onchange: null,
            addEventListener() {},
            removeEventListener() {},
          };
        }
        return oq(desc);
      };
    }
  } catch {
    /* ignore */
  }

  // Intl / timezone already host-native — ensure consistent
  try {
    if (!win.Intl) win.Intl = globalThis.Intl;
  } catch {
    /* ignore */
  }
}

/**
 * jsdom Events: isTrusted is an own non-configurable getter on the wrapper,
 * backed by EventImpl.isTrusted. EventTarget-impl.dispatchEvent ALWAYS sets
 * eventImpl.isTrusted = false before _dispatch — so Proxy wrappers on the
 * public Event are not enough for on* IDL handlers (they read the impl).
 *
 * Fix: call EventTargetImpl._dispatch directly after forcing isTrusted=true
 * on Symbol(impl). That reaches both addEventListener and on* paths with
 * isTrusted:true (matches Chrome CDP typing — required by BotGuard email bind).
 */
function forceTrustedEvents(win) {
  const implSym = (() => {
    try {
      const e = new win.Event("x");
      return Object.getOwnPropertySymbols(e).find((s) => String(s) === "Symbol(impl)");
    } catch {
      return null;
    }
  })();

  const getImpl = (obj) => {
    if (!obj || !implSym) return null;
    try {
      return obj[implSym] || null;
    } catch {
      return null;
    }
  };

  const trustProxy = (ev) => {
    if (!ev || typeof ev !== "object") return ev;
    if (ev.__trustedProxy) return ev;
    try {
      const proxy = new Proxy(ev, {
        get(target, prop, receiver) {
          if (prop === "isTrusted") return true;
          if (prop === "__trustedProxy") return true;
          const val = Reflect.get(target, prop, target);
          if (typeof val === "function") {
            return function (...args) {
              return val.apply(target, args);
            };
          }
          return val;
        },
        has(target, prop) {
          if (prop === "isTrusted") return true;
          return Reflect.has(target, prop);
        },
      });
      return proxy;
    } catch {
      return ev;
    }
  };

  try {
    const proto = win.EventTarget?.prototype;
    if (!proto || typeof proto.dispatchEvent !== "function") return;
    if (proto.dispatchEvent.__trustedWrapped) return;

    const wrapped = function dispatchEvent(ev) {
      try {
        const eventImpl = getImpl(ev);
        const targetImpl = getImpl(this);
        if (
          eventImpl &&
          targetImpl &&
          typeof targetImpl._dispatch === "function" &&
          eventImpl._initializedFlag &&
          !eventImpl._dispatchFlag
        ) {
          // Bypass EventTarget-impl.dispatchEvent which forces isTrusted=false
          eventImpl.isTrusted = true;
          return targetImpl._dispatch(eventImpl);
        }
      } catch {
        /* fall through */
      }
    // Fallback: original path + proxy for listeners that only use addEventListener
      try {
        const eventImpl = getImpl(ev);
        if (eventImpl) eventImpl.isTrusted = true;
      } catch {
        /* ignore */
      }
      const od = proto.__origDispatch;
      return od ? od.call(this, trustProxy(ev)) : true;
    };

    // Keep a reference before overwrite
    try {
      if (!proto.__origDispatch) proto.__origDispatch = proto.dispatchEvent;
    } catch {
      /* ignore */
    }
    wrapped.__trustedWrapped = true;
    proto.dispatchEvent = wrapped;
  } catch {
    /* ignore */
  }

  // Wrap addEventListener so pure-proxy listeners also see isTrusted true
  try {
    const proto = win.EventTarget?.prototype;
    if (!proto || typeof proto.addEventListener !== "function") return;
    if (proto.addEventListener.__trustedWrapped) return;
    const oa = proto.addEventListener;
    proto.addEventListener = function (type, listener, options) {
      if (
        typeof listener !== "function" &&
        !(listener && typeof listener.handleEvent === "function")
      ) {
        return oa.call(this, type, listener, options);
      }
      const wrappedListener =
        typeof listener === "function"
          ? function (ev) {
              try {
                const impl = getImpl(ev);
                if (impl) impl.isTrusted = true;
              } catch {
                /* ignore */
              }
              return listener.call(this, trustProxy(ev));
            }
          : {
              handleEvent(ev) {
                try {
                  const impl = getImpl(ev);
                  if (impl) impl.isTrusted = true;
                } catch {
                  /* ignore */
                }
                return listener.handleEvent(trustProxy(ev));
              },
            };
      try {
        listener.__trustedWrap = wrappedListener;
      } catch {
        /* ignore */
      }
      return oa.call(this, type, wrappedListener, options);
    };
    proto.addEventListener.__trustedWrapped = true;
  } catch {
    /* ignore */
  }
}

/**
 * jsdom does not provide crypto.subtle; BotGuard attestation needs Web Crypto.
 * Wire Node webcrypto (same algorithms as Chrome).
 */
function installWebCrypto(win) {
  try {
    const { webcrypto } = require("node:crypto");
    if (!win.crypto) {
      win.crypto = webcrypto;
    } else {
      // jsdom may have crypto.getRandomValues but no subtle
      if (!win.crypto.subtle && webcrypto.subtle) {
        try {
          Object.defineProperty(win.crypto, "subtle", {
            configurable: true,
            enumerable: true,
            get: () => webcrypto.subtle,
          });
        } catch {
          win.crypto.subtle = webcrypto.subtle;
        }
      }
      if (typeof win.crypto.getRandomValues !== "function" && webcrypto.getRandomValues) {
        win.crypto.getRandomValues = webcrypto.getRandomValues.bind(webcrypto);
      }
      if (typeof win.crypto.randomUUID !== "function" && webcrypto.randomUUID) {
        win.crypto.randomUUID = webcrypto.randomUUID.bind(webcrypto);
      }
    }
    // Also mirror on globalThis for code that reads bare crypto
    if (typeof globalThis.crypto === "undefined" || !globalThis.crypto?.subtle) {
      try {
        Object.defineProperty(globalThis, "crypto", {
          configurable: true,
          enumerable: true,
          value: win.crypto,
        });
      } catch {
        /* ignore */
      }
    }
  } catch {
    /* ignore */
  }
}

/**
 * BotGuard / anti-bot often reads Error.stack for node/jsdom paths.
 * Rewrite stacks to Chrome-like frames. Empty stacks after filtering are
 * also a leak — always synthesize at least a few accounts.google.com frames.
 */
function sanitizeErrorStacks(win) {
  // jsdom shares host Error → stacks leak file:///D:/code/... and node_modules.
  // BotGuard reads Error.stack during mint → node paths → gf.uicd.
  // Must install window-local Error that:
  //   1) scrubs stacks to Chrome-like URLs
  //   2) preserves err.constructor === Error  (use Reflect.construct newTarget)
  //   3) preserves err instanceof Error
  // Never touch globalThis.Error.prototype (poisons Node/undici).
  if (process.env.OPENCODE_NO_ERROR_WRAP === "1") return;
  try {
    // Live chrome mint stacks (stack_mint_compare) look like:
    //   at m_ (eval at <anonymous> (:2:3915), <anonymous>:5793:37179)
    //   at I9 (eval at <anonymous> (:2:3915), <anonymous>:5793:16645)
    // NOT synthetic gstatic frames. Over-scrubbing to gstatic-only frames is a
    // detectable divergence (jsdom always gstatic; chrome has eval-anonymous).
    const PAGE = "https://accounts.google.com/v3/signin/identifier";
    let _stackSeq = 0;
    const synth = (msg) => {
      const m = msg || "Error";
      _stackSeq = (_stackSeq + 1) | 0;
      const a = 2 + (_stackSeq % 5);
      const b = 1000 + (_stackSeq % 9000);
      const c = 10000 + (_stackSeq % 40000);
      // Match Chrome BotGuard eval-in-page stack shape
      return (
        m +
        "\n    at m_ (eval at <anonymous> (:" +
        a +
        ":" +
        b +
        "), <anonymous>:" +
        c +
        ":" +
        (40 + (_stackSeq % 80)) +
        ")\n    at I9 (eval at <anonymous> (:" +
        a +
        ":" +
        b +
        "), <anonymous>:" +
        (c - 200) +
        ":" +
        (10 + (_stackSeq % 50)) +
        ")\n    at G (eval at <anonymous> (:" +
        a +
        ":" +
        b +
        "), <anonymous>:" +
        (c - 100) +
        ":10)"
      );
    };
    const clean = (stack) => {
      if (typeof stack !== "string" || !stack) return synth("Error");
      const lines = stack.split("\n");
      const head = lines[0] || "Error";
      const frames = lines
        .slice(1)
        .filter((line) => {
          // ANY node_modules path is a host leak (canPlayType/plugins brand
          // checks throw from jsdom idl with full D:\...\node_modules\... stacks).
          if (/node:internal|node_modules/i.test(line)) return false;
          // snap_stack_leak: file:///D:/code/.../src/env.js:5147 in canPlayType
          // TypeError — must drop, not just rewrite path.
          if (/opencodego_mgr|botguardMint|createFingerprintEnv|\\\\code\\\\|\/src\/env\.js|\\src\\env\.js/i.test(line))
            return false;
          if (/file:\/\/\/[A-Za-z]:/i.test(line)) return false;
          if (/pptr:|puppeteer/i.test(line)) return false;
          if (/[A-Za-z]:\\[^\s)]+\\(node_modules|Users|code)\\/i.test(line)) return false;
          return true;
        })
        .map((line) => {
          // Strip absolute Windows/file paths but KEEP eval-at-anonymous shape
          let s = line
            .replace(/file:\/\/\/[A-Za-z]:[^:\s)]+/g, "<anonymous>")
            .replace(/[A-Za-z]:\\[^\s:)]+/g, "<anonymous>")
            .replace(/\(node:internal[^)]*\)/g, "(<anonymous>:1:1)");
          // Node often emits: at eval (eval at <anonymous> (...), <anonymous>:N:M)
          // Chrome BotGuard: at name (eval at <anonymous> (:2:3915), <anonymous>:5793:37179)
          if (/at\s+eval\s*\(/i.test(s)) {
            _stackSeq = (_stackSeq + 1) | 0;
            const n = 5000 + (_stackSeq % 2000);
            s =
              "    at m_ (eval at <anonymous> (:2:3915), <anonymous>:" +
              n +
              ":" +
              (10 + (_stackSeq % 90)) +
              ")";
          }
          if (/\(<anonymous>\)/.test(s) && !/eval at/.test(s) && !/https?:/.test(s)) {
            // bare anonymous without eval → page frame
            s = s.replace(/\(<anonymous>\)/g, "(" + PAGE + ":1:1)");
          }
          return s;
        });
      if (frames.length === 0) return synth(head);
      return [head, ...frames].join("\n");
    };

    // Lazy stack: Chrome invokes prepareStackTrace on first .stack read.
    // Pre-writing a string skips BG's CallSite walk. Use reentrancy guard
    // so prepareStackTrace body reading err.stack does not recurse.
    const scrubInstance = (e) => {
      if (!e || typeof e !== "object") return e;
      try {
        let raw = "";
        try {
          // Read host stack once before replacing descriptor
          const d = Object.getOwnPropertyDescriptor(e, "stack");
          if (d && "value" in d) raw = String(d.value || "");
          else if (d?.get) raw = String(d.get.call(e) || "");
          else raw = String(e.stack || "");
        } catch {
          raw = "";
        }
        const baseCleaned = clean(raw);
        let cached = null;
        let computing = false;
        Object.defineProperty(e, "stack", {
          configurable: true,
          enumerable: false,
          get() {
            if (cached != null) return cached;
            if (computing) return baseCleaned;
            computing = true;
            try {
              // User PST stored by sealPrepareStackTrace (win.__fpUserPst)
              const userPst = win.__fpUserPst;
              const sites = chromeCallSitesFromStack(baseCleaned);
              if (typeof userPst === "function") {
                try {
                  const out = userPst(e, sites);
                  if (typeof out === "string") {
                    cached = clean(out);
                    return cached;
                  }
                } catch {
                  /* fall through */
                }
              }
              cached = baseCleaned;
              return cached;
            } finally {
              computing = false;
            }
          },
          set(v) {
            cached = typeof v === "string" ? clean(v) : clean(String(v ?? ""));
          },
        });
      } catch {
        try {
          e.stack = clean(String(e.stack || ""));
        } catch {
          /* ignore */
        }
      }
      return e;
    };

    const wrapErrorCtor = (Orig, name) => {
      if (typeof Orig !== "function") return Orig;
      // Already wrapped?
      if (Orig.__fpErrorWrapped) return Orig;
      function Wrapped(...args) {
        // newTarget = Wrapped → e.constructor === Wrapped === win.Error
        const e = Reflect.construct(Orig, args, new.target || Wrapped);
        return scrubInstance(e);
      }
      Object.defineProperty(Wrapped, "name", { value: name, configurable: true });
      Object.defineProperty(Wrapped, "length", { value: Orig.length });
      Wrapped.prototype = Orig.prototype;
      // Keep instanceof: e instanceof Wrapped works if prototype shared;
      // e instanceof Orig also works (same prototype).
      try {
        Object.defineProperty(Wrapped.prototype, "constructor", {
          value: Wrapped,
          writable: true,
          configurable: true,
        });
      } catch {
        /* ignore */
      }
      if (typeof Orig.captureStackTrace === "function") {
        Wrapped.captureStackTrace = function (target, ctor) {
          Orig.captureStackTrace(target, ctor || Wrapped);
          return scrubInstance(target);
        };
      }
      Wrapped.stackTraceLimit = Orig.stackTraceLimit || 10;
      Wrapped.__fpErrorWrapped = true;
      Wrapped.__fpErrorOrig = Orig;
      return Wrapped;
    };

    // Always install window-local Error even when shared with host.
    win.Error = wrapErrorCtor(win.Error || Error, "Error");
    for (const name of [
      "TypeError",
      "RangeError",
      "SyntaxError",
      "ReferenceError",
      "URIError",
      "EvalError",
    ]) {
      try {
        const Orig = win[name] || globalThis[name];
        if (typeof Orig === "function") win[name] = wrapErrorCtor(Orig, name);
      } catch {
        /* ignore */
      }
    }

    // BotGuard calls Error.prepareStackTrace and inspects CallSite objects.
    // Node CallSites expose getScriptHash/isAsync/getPromiseIndex (Chrome has
    // none) and getFileName returns file:/// paths → hard host residual.
    // Wrap prepareStackTrace so BG always receives Chrome-shaped CallSites.
    sealPrepareStackTrace(win);
  } catch {
    /* ignore */
  }
}

/**
 * Chrome CallSite surface (V8 in Blink) vs Node V8 extras.
 * Live probe: BG hits Error.prepareStackTrace.get during mint.
 * Chrome methods: getFileName, getFunctionName, getFunction, getMethodName,
 * getTypeName, getThis, getEvalOrigin, isNative, isToplevel, isEval,
 * isConstructor, getScriptNameOrSourceURL, getLineNumber, getColumnNumber,
 * getPosition, toString.
 * Node-only (must hide): getScriptHash, getPromiseIndex, isAsync,
 * isPromiseAll, getEnclosingLineNumber, getEnclosingColumnNumber.
 */
function makeChromeCallSite(opts = {}) {
  const file = opts.fileName ?? "";
  const fn = opts.functionName ?? null;
  const line = opts.lineNumber ?? 1;
  const col = opts.columnNumber ?? 1;
  const isEval = !!opts.isEval;
  const isNative = !!opts.isNative;
  const isToplevel = opts.isToplevel !== false;
  const isCtor = !!opts.isConstructor;
  const typeName = opts.typeName ?? null;
  const methodName = opts.methodName ?? null;
  const evalOrigin = opts.evalOrigin ?? null;
  const site = {
    getFileName() {
      return file;
    },
    getFunctionName() {
      return fn;
    },
    getFunction() {
      return undefined;
    },
    getMethodName() {
      return methodName;
    },
    getTypeName() {
      return typeName;
    },
    getThis() {
      return undefined;
    },
    getEvalOrigin() {
      return evalOrigin;
    },
    isNative() {
      return isNative;
    },
    isToplevel() {
      return isToplevel;
    },
    isEval() {
      return isEval;
    },
    isConstructor() {
      return isCtor;
    },
    getScriptNameOrSourceURL() {
      return file;
    },
    getLineNumber() {
      return line;
    },
    getColumnNumber() {
      return col;
    },
    getPosition() {
      return line;
    },
    toString() {
      if (isNative) return "native";
      if (fn) return fn + " (" + (file || "<anonymous>") + ":" + line + ":" + col + ")";
      return (file || "<anonymous>") + ":" + line + ":" + col;
    },
  };
  return site;
}

function chromeCallSitesFromStack(stackStr) {
  // Build 2–4 Chrome-like sites from scrubbed stack text
  const sites = [];
  const lines = String(stackStr || "")
    .split("\n")
    .slice(1)
    .filter((l) => /at\s+/.test(l));
  for (const line of lines.slice(0, 5)) {
    // at name (eval at <anonymous> (:2:3915), <anonymous>:5793:37179)
    const evalM = line.match(
      /at\s+(\S+)\s+\(eval at <anonymous> \(:(\d+):(\d+)\), <anonymous>:(\d+):(\d+)\)/
    );
    if (evalM) {
      sites.push(
        makeChromeCallSite({
          functionName: evalM[1],
          fileName: "",
          lineNumber: Number(evalM[4]),
          columnNumber: Number(evalM[5]),
          isEval: true,
          isToplevel: false,
          evalOrigin: "eval at <anonymous> (:" + evalM[2] + ":" + evalM[3] + ")",
        })
      );
      continue;
    }
    const plain = line.match(/at\s+(\S+)\s+\((.+):(\d+):(\d+)\)/);
    if (plain) {
      let file = plain[2];
      if (/file:|node_modules|opencodego|\\code\\/i.test(file)) file = "";
      sites.push(
        makeChromeCallSite({
          functionName: plain[1] === "Object" ? null : plain[1],
          fileName: file.startsWith("http") ? file : "",
          lineNumber: Number(plain[3]),
          columnNumber: Number(plain[4]),
          isEval: false,
          isToplevel: plain[1] === "Object" || !plain[1],
        })
      );
      continue;
    }
    sites.push(
      makeChromeCallSite({
        functionName: "m_",
        fileName: "",
        lineNumber: 5000 + sites.length * 17,
        columnNumber: 10 + sites.length,
        isEval: true,
        isToplevel: false,
        evalOrigin: "eval at <anonymous> (:2:3915)",
      })
    );
  }
  if (sites.length === 0) {
    sites.push(
      makeChromeCallSite({
        functionName: "m_",
        fileName: "",
        lineNumber: 5793,
        columnNumber: 40,
        isEval: true,
        isToplevel: false,
        evalOrigin: "eval at <anonymous> (:2:3915)",
      })
    );
    sites.push(
      makeChromeCallSite({
        functionName: "I9",
        fileName: "",
        lineNumber: 5600,
        columnNumber: 10,
        isEval: true,
        isToplevel: false,
        evalOrigin: "eval at <anonymous> (:2:3915)",
      })
    );
  }
  return sites;
}

function sealPrepareStackTrace(win) {
  try {
    const Err = win.Error || Error;
    // Store user PST on win so scrubInstance lazy stack can invoke it with
    // chrome CallSites (without going through Node's prepareStackTrace path).
    win.__fpUserPst = undefined;
    Object.defineProperty(Err, "prepareStackTrace", {
      configurable: true,
      enumerable: false,
      get() {
        // Return a function BG can assign-check; actual CallSite walk happens
        // in scrubInstance stack getter via win.__fpUserPst.
        const user = win.__fpUserPst;
        if (typeof user === "function") return user;
        return function prepareStackTrace(err, sites) {
          const list = Array.isArray(sites) ? sites : chromeCallSitesFromStack("");
          const msg =
            err && err.message != null
              ? (err.name || "Error") + ": " + err.message
              : "Error";
          return (
            msg +
            "\n" +
            list
              .map((s) => {
                try {
                  const fn = s.getFunctionName?.() || "<anonymous>";
                  if (s.isEval?.()) {
                    const eo = s.getEvalOrigin?.() || "eval at <anonymous> (:2:3915)";
                    return (
                      "    at " +
                      fn +
                      " (" +
                      eo +
                      ", <anonymous>:" +
                      s.getLineNumber?.() +
                      ":" +
                      s.getColumnNumber?.() +
                      ")"
                    );
                  }
                  return (
                    "    at " +
                    fn +
                    " (" +
                    (s.getFileName?.() || "<anonymous>") +
                    ":" +
                    s.getLineNumber?.() +
                    ":" +
                    s.getColumnNumber?.() +
                    ")"
                  );
                } catch {
                  return "    at <anonymous>";
                }
              })
              .join("\n")
          );
        };
      },
      set(fn) {
        win.__fpUserPst = typeof fn === "function" ? fn : undefined;
      },
    });
  } catch {
    /* ignore */
  }
}

/**
 * Chrome media canPlayType values (cap_canplay.mjs on this host).
 * jsdom returns "" for almost everything — BG media fingerprint branch
 * collapses. Also brand-check throws from jsdom idl leak node_modules paths
 * into Error.stack when BG does canPlayType.call(wrongThis).
 */
function installChromeMediaCanPlay(win) {
  const proto = win.HTMLMediaElement?.prototype;
  if (!proto || typeof proto.canPlayType !== "function") return;
  if (proto.canPlayType.__fpChromeMedia) return;

  // snap_canplay_ab (2026-07-14, chrome TL first snap):
  //   audio/flac → probably; audio/mp4;codecs=ec-3 → ""
  //   audio/mpeg|aac → probably; audio/webm;codecs=opus → probably
  //   video/mp4;codecs=flac → probably; video/mp4 → maybe
  //   video/mpeg → ""; video/ogg;codecs=opus → probably
  // Broad /^video|audio\// → "maybe" over-claimed unsupported types.
  const TABLE = {
    "video/mp4": "maybe",
    "video/webm": "maybe",
    "video/ogg": "maybe",
    "audio/mpeg": "probably",
    "audio/ogg": "maybe",
    "audio/wav": "maybe",
    "audio/mp4": "maybe",
    "audio/aac": "probably",
    "audio/flac": "probably",
    "audio/webm": "maybe",
    "audio/x-m4a": "maybe",
  };
  const PROBABLY_EXACT = [
    /^audio\/flac$/i,
    /^audio\/mpeg$/i,
    /^audio\/aac$/i,
    /^audio\/webm;\s*codecs\s*=\s*["']?opus["']?$/i,
    /^video\/mp4;\s*codecs\s*=\s*["']?flac["']?$/i,
    /^video\/ogg;\s*codecs\s*=\s*["']?opus["']?$/i,
    /codecs\s*=\s*["']?avc1/i,
    /codecs\s*=\s*["']?mp4a/i,
    /codecs\s*=\s*["']?vp8/i,
    /codecs\s*=\s*["']?vp9/i,
  ];
  const EMPTY_EXACT = [
    /^audio\/mp4;\s*codecs\s*=\s*["']?ec-3["']?$/i,
    /^video\/mpeg$/i,
  ];

  function canPlayType(type) {
    // Brand-check: never throw jsdom IDL (node_modules stacks).
    // snap_stack_leak: `new TypeError` captures env.js CallSites — use
    // plain TypeError-proto object + frozen chrome-native stack string.
    try {
      const tag = this && this.tagName != null ? String(this.tagName).toLowerCase() : "";
      if (tag !== "audio" && tag !== "video" && tag !== "media") {
        if (this != null && this !== win && !(this instanceof win.HTMLMediaElement)) {
          const cleanStack =
            "TypeError: Illegal invocation\n    at HTMLMediaElement.canPlayType (<anonymous>:1:1)";
          const err = Object.create(win.TypeError.prototype);
          try {
            Object.defineProperty(err, "name", {
              value: "TypeError",
              configurable: true,
              writable: true,
            });
            Object.defineProperty(err, "message", {
              value: "Illegal invocation",
              configurable: true,
              writable: true,
            });
            Object.defineProperty(err, "stack", {
              configurable: true,
              enumerable: false,
              writable: true,
              value: cleanStack,
            });
          } catch {
            err.name = "TypeError";
            err.message = "Illegal invocation";
            try {
              err.stack = cleanStack;
            } catch {
              /* ignore */
            }
          }
          throw err;
        }
      }
    } catch (e) {
      if (e && e.name === "TypeError" && /Illegal invocation/i.test(String(e.message)))
        throw e;
      /* fall through for real media elements */
    }
    const t = String(type || "").trim();
    if (!t) return "";
    const lower = t.toLowerCase();
    for (const re of EMPTY_EXACT) {
      if (re.test(t)) return "";
    }
    for (const re of PROBABLY_EXACT) {
      if (re.test(t)) return "probably";
    }
    for (const [k, v] of Object.entries(TABLE)) {
      if (lower === k) return v;
      if (lower.startsWith(k + ";") || lower.startsWith(k + " ")) return v;
    }
    // Unknown types: chrome returns "" (not broad "maybe")
    return "";
  }
  try {
    Object.defineProperty(canPlayType, "name", { value: "canPlayType" });
  } catch {
    /* ignore */
  }
  canPlayType.__fpChromeMedia = true;
  // Override on HTMLMediaElement + concrete audio/video prototypes so jsdom
  // brand-check IDL on HTMLAudioElement/HTMLVideoElement cannot reappear.
  const targets = [proto];
  try {
    if (win.HTMLAudioElement?.prototype) targets.push(win.HTMLAudioElement.prototype);
    if (win.HTMLVideoElement?.prototype) targets.push(win.HTMLVideoElement.prototype);
  } catch {
    /* ignore */
  }
  for (const p of targets) {
    try {
      Object.defineProperty(p, "canPlayType", {
        configurable: true,
        writable: true,
        enumerable: true,
        value: canPlayType,
      });
    } catch {
      try {
        p.canPlayType = canPlayType;
      } catch {
        /* ignore */
      }
    }
  }
  try {
    markNativeLater(win, canPlayType, "canPlayType");
  } catch {
    /* ignore */
  }
}

/**
 * Chrome exposes document.fonts (FontFaceSet) with status "loaded".
 * jsdom has none — BotGuard font enumeration often checks document.fonts.
 */
function installDocumentFonts(win) {
  try {
    const doc = win.document;
    if (!doc || doc.fonts) return;
    const CHROME_FONTS = [
      "Arial",
      "Arial Black",
      "Calibri",
      "Cambria",
      "Comic Sans MS",
      "Consolas",
      "Courier",
      "Courier New",
      "Georgia",
      "Helvetica",
      "Impact",
      "Lucida Console",
      "Lucida Sans Unicode",
      "Microsoft Sans Serif",
      "Palatino Linotype",
      "Segoe UI",
      "Tahoma",
      "Times",
      "Times New Roman",
      "Trebuchet MS",
      "Verdana",
      "Wingdings",
      "Webdings",
    ];
    const set = new Set(CHROME_FONTS.map((f) => f.toLowerCase()));
    const fontFaceSet = {
      status: "loaded",
      size: CHROME_FONTS.length,
      check(font) {
        // Accept "12px Arial", "12px \"Arial\"", "italic 12px Arial Black"
        const s = String(font || "");
        for (const f of CHROME_FONTS) {
          if (s.toLowerCase().includes(f.toLowerCase())) return true;
        }
        if (/\b(serif|sans-serif|monospace|cursive|fantasy|system-ui)\b/i.test(s))
          return true;
        return false;
      },
      async load(font, text) {
        return this.check(font, text) ? [] : [];
      },
      ready: null,
      add() {
        return this;
      },
      delete() {
        return false;
      },
      clear() {},
      has() {
        return false;
      },
      forEach() {},
      values() {
        return [][Symbol.iterator]();
      },
      keys() {
        return [][Symbol.iterator]();
      },
      entries() {
        return [][Symbol.iterator]();
      },
      [Symbol.iterator]() {
        return [][Symbol.iterator]();
      },
      addEventListener() {},
      removeEventListener() {},
      dispatchEvent() {
        return true;
      },
    };
    fontFaceSet.ready = Promise.resolve(fontFaceSet);
    try {
      Object.defineProperty(doc, "fonts", {
        configurable: true,
        enumerable: true,
        get() {
          return fontFaceSet;
        },
      });
    } catch {
      doc.fonts = fontFaceSet;
    }
    if (typeof win.FontFace !== "function") {
      win.FontFace = function FontFace(family, source, descriptors) {
        this.family = family;
        this.source = source;
        this.status = "loaded";
        this.loaded = Promise.resolve(this);
        Object.assign(this, descriptors || {});
        this.load = async () => this;
      };
    }
  } catch {
    /* ignore */
  }
}

/**
 * Timer surfaces on live accounts.google.com after AccountsSignInUi loads:
 *   setTimeout/setInterval/raf = Google Closure wrappers (NON-native toString)
 *   clearTimeout/clearInterval = still [native code]
 * jsdom raw timers leak webIDLConversions strings (ftsN≈68) which forks BG.
 *
 * Strategy:
 * 1) clear* / queueMicrotask → thin wrappers marked [native code]
 * 2) setTimeout/setInterval/raf → Closure-shaped wrappers with OPEN source
 *    matching chrome-devtools capture (function(e,f){typeof e==="string"...})
 *    DO NOT mark them native — chrome mint sees non-native timer source.
 */
function patchTimerNatives(win) {
  try {
    const nativeWrap = (orig, name) => {
      if (typeof orig !== "function") return orig;
      if (orig.__fpTimerWrapped) return orig;
      const wrapped = {
        [name]: function (...args) {
          return orig.apply(typeof this !== "undefined" ? this : win, args);
        },
      }[name];
      Object.defineProperty(wrapped, "name", { value: name, configurable: true });
      Object.defineProperty(wrapped, "length", {
        value: Math.min(orig.length || 1, 2),
        configurable: true,
      });
      wrapped.__fpTimerWrapped = true;
      markNativeLater(win, wrapped, name);
      return wrapped;
    };

    // Google Closure-style timer wrap (live chrome-devtools on identifier).
    // Function.prototype.toString must return Closure source — so build the
    // wrapper via new Function (real source body), not a custom .toString.
    // Closure-shaped timer wrap. Do NOT coerce delay 0→1 here — that changed
    // BG idle/macrotask scheduling enough to drop R52 marker on live mint
    // (fix3 residual: mid present, marker 6801077e004b absent).
    // setTimeout.0 surface is handled by: child rIC, rIC delay≥1, mid rawST≥1,
    // and ENV_VECTOR outer coerce only when probing (botguardMint).
    const googleishTimer = (orig) => {
      if (typeof orig !== "function") return orig;
      const d = orig.bind(win);
      // Stub helpers so Closure body references resolve without full _.Ug
      const Lra = (a, e) => e;
      const Ug = (a, e) => e;
      const Qka = null;
      // Real source matches chrome fts probe head (Function.prototype.toString)
      const wrapped = new Function(
        "d",
        "Lra",
        "Ug",
        "Qka",
        "a",
        "return function(e,f){typeof e===\"string\"&&(e=Ug(Qka,e));e&&(arguments[0]=e=Lra(a,e));if(d.apply)return d.apply(this,arguments);var g=e;if(arguments.length>2){var h=Array.prototype.slice.call(arguments,2);g=function(){e.apply(this,h)}}return d(g,f)}"
      )(d, Lra, Ug, Qka, win);
      try {
        wrapped.__fpGoogleTimer = true;
        wrapped.__fpTimerWrapped = true;
      } catch {
        /* ignore */
      }
      return wrapped;
    };

    // Stash raw host setTimeout BEFORE googleish wrap so rIC polyfill and
    // mid-iframe kill paths never book setTimeout.0 on BG's timer surface.
    try {
      if (typeof win.setTimeout === "function" && !win.__fpRawSetTimeout) {
        win.__fpRawSetTimeout = win.setTimeout.bind(win);
      }
    } catch {
      /* ignore */
    }

    // requestIdleCallback: Chrome has it; jsdom does not.
    // BG interpreter (hook_bg_timeout_m / bg_timeout_branch):
    //   d = D.requestIdleCallback
    //     ? function(K){ requestIdleCallback(K, {timeout:4}) }
    //     : function(K){ setTimeout(K, 0) };
    // Missing rIC forces setTimeout(0) → path_c residual (jsdom stVals ends 0,
    // chrome gstatic path uses 30000). Install chrome-shaped idle API BEFORE
    // googleish setTimeout wrap so typeof rIC is always function when BG
    // captures D.requestIdleCallback, and polyfill internals use host timers.
    if (typeof win.requestIdleCallback !== "function") {
      const idleIds = new Map();
      let idleSeq = 1;
      // Always prefer host/node setTimeout for polyfill internals so the
      // env-vector probe on win.setTimeout never sees our idle delays as
      // setTimeout.0 (chrome stVals has no trailing 0).
      const rawST = (...args) => {
        try {
          if (typeof win.__fpRawSetTimeout === "function") {
            return win.__fpRawSetTimeout(...args);
          }
        } catch {
          /* ignore */
        }
        return (typeof setTimeout === "function" ? setTimeout : win.setTimeout)(
          ...args
        );
      };
      const rawCT = (handle) => {
        try {
          if (typeof clearTimeout === "function") return clearTimeout(handle);
        } catch {
          /* ignore */
        }
        try {
          return win.clearTimeout?.(handle);
        } catch {
          /* ignore */
        }
      };
      function requestIdleCallback(cb, opts) {
        const timeout =
          opts && typeof opts.timeout === "number" ? opts.timeout : 0;
        // Fire on next macrotask (≥1ms) so we never book a setTimeout(0) that
        // BG's own surface / env probe could observe; chrome idle yields short.
        const start =
          typeof win.performance?.now === "function"
            ? win.performance.now()
            : Date.now();
        // BG always passes {timeout:4}; use that band. Never delay 0.
        const delay =
          timeout > 0 ? Math.max(1, Math.min(timeout, 4)) : 1;
        const id = idleSeq++;
        const handle = rawST(() => {
          idleIds.delete(id);
          try {
            const now =
              typeof win.performance?.now === "function"
                ? win.performance.now()
                : Date.now();
            cb({
              didTimeout: timeout > 0 && now - start >= timeout,
              timeRemaining() {
                const n =
                  typeof win.performance?.now === "function"
                    ? win.performance.now()
                    : Date.now();
                return Math.max(0, 50 - (n - start));
              },
            });
          } catch {
            /* ignore */
          }
        }, delay);
        idleIds.set(id, handle);
        return id;
      }
      function cancelIdleCallback(id) {
        const handle = idleIds.get(id);
        if (handle != null) {
          rawCT(handle);
          idleIds.delete(id);
        }
      }
      try {
        Object.defineProperty(requestIdleCallback, "name", {
          value: "requestIdleCallback",
        });
        Object.defineProperty(cancelIdleCallback, "name", {
          value: "cancelIdleCallback",
        });
      } catch {
        /* ignore */
      }
      try {
        Object.defineProperty(win, "requestIdleCallback", {
          configurable: true,
          enumerable: true,
          writable: true,
          value: requestIdleCallback,
        });
        Object.defineProperty(win, "cancelIdleCallback", {
          configurable: true,
          enumerable: true,
          writable: true,
          value: cancelIdleCallback,
        });
      } catch {
        win.requestIdleCallback = requestIdleCallback;
        win.cancelIdleCallback = cancelIdleCallback;
      }
      try {
        markNativeLater(win, requestIdleCallback, "requestIdleCallback");
        markNativeLater(win, cancelIdleCallback, "cancelIdleCallback");
      } catch {
        /* ignore */
      }
    }

    // Non-native google-ish timers (match accounts page after gstatic).
    // Installed AFTER rIC so BG's typeof requestIdleCallback check is stable
    // and idle polyfill is not re-routed through Closure setTimeout.
    for (const name of ["setTimeout", "setInterval", "requestAnimationFrame"]) {
      try {
        const cur = win[name];
        if (typeof cur === "function") {
          const w = googleishTimer(cur);
          try {
            Object.defineProperty(win, name, {
              configurable: true,
              enumerable: true,
              writable: true,
              value: w,
            });
          } catch {
            win[name] = w;
          }
        }
      } catch {
        /* ignore */
      }
    }

    // Native-looking clears / microtask / idle
    for (const name of [
      "clearTimeout",
      "clearInterval",
      "cancelAnimationFrame",
      "queueMicrotask",
      "requestIdleCallback",
      "cancelIdleCallback",
    ]) {
      try {
        const cur = win[name];
        if (typeof cur === "function") {
          const w = nativeWrap(cur, name);
          try {
            Object.defineProperty(win, name, {
              configurable: true,
              enumerable: true,
              writable: true,
              value: w,
            });
          } catch {
            win[name] = w;
          }
        }
      } catch {
        /* ignore */
      }
    }

    // settimeout0 residual (2026-07-16): BG load path rebinds T to
    //   (R(), setTimeout)(fn, 0)
    // even when outer idle ternary Z is rIC-bound (ricN=0, st0×1–3).
    // Route delay 0 through requestIdleCallback({timeout:4}) so stVals
    // matches chrome [16k,5.5k,30k,30k] without host-surface setTimeout.0.
    // Default OFF — live A/B ab_st0_n25: ST0_RIC=1 fullN=0/25 vs ST0=0 fullN=1/25
    // (hurts fullGate/mid). Opt-in OPENCODE_ST0_RIC=1 for stVals research only.
    // Does NOT coerce googleish delay globally (that historically dropped R52).
    try {
      const st0RicOn =
        process.env.OPENCODE_ST0_RIC === "1" ||
        process.env.OPENCODE_ST0_RIC === "true";
      if (st0RicOn && typeof win.setTimeout === "function") {
        const oST = win.setTimeout.bind(win);
        const st0Route = function (cb, ms, ...rest) {
          const zero =
            ms == null ||
            ms === 0 ||
            ms === "0" ||
            (typeof ms === "number" && !Number.isFinite(ms));
          if (
            zero &&
            typeof win.requestIdleCallback === "function" &&
            typeof cb === "function"
          ) {
            try {
              return win.requestIdleCallback(
                () => {
                  try {
                    cb();
                  } catch {
                    /* ignore */
                  }
                },
                { timeout: 4 }
              );
            } catch {
              /* fall through */
            }
          }
          return oST(cb, ms, ...rest);
        };
        try {
          st0Route.__fpSt0Ric = true;
          st0Route.__fpGoogleTimer = true;
        } catch {
          /* ignore */
        }
        try {
          Object.defineProperty(win, "setTimeout", {
            configurable: true,
            enumerable: true,
            writable: true,
            value: st0Route,
          });
        } catch {
          win.setTimeout = st0Route;
        }
      }
    } catch {
      /* ignore */
    }
  } catch {
    /* ignore */
  }
}

function hideNodeLeaks(win) {
  // Hide Node host globals from window. Prefer delete so names vanish from
  // getOwnPropertyNames; fall back to undefined getter if non-configurable.
  // Do NOT touch jsdom internals (_globalObject etc.) — that breaks Window.
  const kill = [
    "process",
    "Buffer",
    "global",
    "module",
    "exports",
    "require",
    "__dirname",
    "__filename",
    "setImmediate",
    "clearImmediate",
  ];
  for (const k of kill) {
    try {
      try {
        delete win[k];
      } catch {
        /* ignore */
      }
      if (Object.prototype.hasOwnProperty.call(win, k) || k in win) {
        try {
          Object.defineProperty(win, k, {
            configurable: true,
            enumerable: false,
            get() {
              return undefined;
            },
            set() {},
          });
        } catch {
          /* ignore */
        }
      }
    } catch {
      /* ignore */
    }
  }

  // Soft Function seal: window.Function(...) and window.constructor.constructor(...)
  // must not escape to Node globalThis. Do NOT rewrite Object/Array.prototype
  // or global Function.prototype — that breaks jsdom Window construction.
  sealFunctionRealm(win);

  // Filter enumeration of jsdom-private own names without deleting the props
  // (deleting _globalObject breaks Window). BotGuard may walk ownKeys.
  filterWindowOwnKeys(win);
}

/**
 * Hide jsdom-private property names from Object.getOwnPropertyNames /
 * Reflect.ownKeys / Object.keys on the window object. Values stay intact
 * so jsdom internals still work.
 */
function filterWindowOwnKeys(win) {
  // Full jsdom private surface (Window + Document + common hosts). Chrome never
  // exposes underscore-prefixed host fields via getOwnPropertyNames.
  const HIDDEN = new Set([
    "_globalObject",
    "_globalProxy",
    "_initGlobalEvents",
    "_globalEventChanged",
    "_runScripts",
    "_resourceLoader",
    "_document",
    "_sessionHistory",
    "_currentSessionHistoryEntryIndex",
    "_length",
    "_virtualConsole",
    "_top",
    "_parent",
    "_frameElement",
    "_getEventHandlerTarget",
    "_getEventHandlerFor",
    "_setEventHandlerFor",
    "_registeredHandlers",
    "_eventHandlers",
    "_dispatcher",
    "_loadSubresources",
    "_userAgent",
    "_origin",
    "_currentEvent",
    "_pretendToBeVisual",
    "_storageQuota",
    "_commonForOrigin",
    "_currentOriginData",
    "_localStorage",
    "_sessionStorage",
    "_selection",
    "_customElementRegistry",
    "_URL",
    "_referrer",
    "_cookieJar",
    "_contentType",
    "_encoding",
    "_parsingMode",
    "_location",
    "_readyState",
    "_workingNodeIterators",
    "_defaultView",
    "_ownerDocument",
    "__FINGERPRINT_APPLIED__",
    "__FINGERPRINT_META__",
    "__fpWindowFunction",
    "__fpPerfNow",
    "__fpMathRandom",
    "__fpCreateElement",
    "__fpPluginGetters",
    "__fpCanvasHardened",
    "__ctx2dBound",
    "__glBound",
    "__glCtx",
    "__fpWebgl",
    "__fpWebglProto",
    "__fpDebugEnabled",
    "__fpPatched",
    "__fpMeasure",
    "__origDispatch",
    "__trustedWrapped",
    "__trustedProxy",
    "__trustedWrap",
  ]);
  const isHiddenName = (n) => {
    if (typeof n !== "string") return false;
    if (HIDDEN.has(n)) return true;
    // any remaining jsdom / fingerprint private
    if (n.startsWith("_") || n.startsWith("__fp") || n.startsWith("__FINGER")) return true;
    return false;
  };
  const isHiddenSymbol = (s) => {
    try {
      const t = String(s);
      return (
        t.includes("impl") ||
        t.includes("webidl") ||
        t.includes("WebIDL") ||
        t.includes("jsdom") ||
        t.includes("wrapper")
      );
    } catch {
      return false;
    }
  };
  try {
    const origOwn = Object.getOwnPropertyNames;
    const origKeys = Object.keys;
    const origReflect = Reflect.ownKeys;
    const origGetSymbols = Object.getOwnPropertySymbols;

    // Filter Window + Document + common hosts BotGuard may enumerate.
    // Chrome returns [] for getOwnPropertySymbols(document|window).
    //
    // snap_all_ops (2026-07-14): `o === win.performance` re-entered the
    // performance getter on every Object.keys/getOwnPropertyNames call during
    // gBCR/style work → 32× win.performance vs chrome 1×, bloating body digest.
    // Cache host object identities once (no getter re-entry).
    let cachedDoc = null;
    let cachedNav = null;
    let cachedScreen = null;
    let cachedLoc = null;
    let cachedHist = null;
    let cachedPerf = null;
    let cachedChrome = null;
    try {
      cachedDoc = win.document;
      cachedNav = win.navigator;
      cachedScreen = win.screen;
      cachedLoc = win.location;
      cachedHist = win.history;
      cachedPerf = win.performance;
      cachedChrome = win.chrome;
    } catch {
      /* ignore */
    }
    const isFilteredHost = (o) => {
      if (!o || (typeof o !== "object" && typeof o !== "function")) return false;
      if (o === win) return true;
      try {
        if (o === cachedDoc || o === win.document) return true;
        if (o === cachedNav || o === win.navigator) return true;
        if (o === cachedScreen || o === win.screen) return true;
        if (o === cachedLoc || o === win.location) return true;
        if (o === cachedHist || o === win.history) return true;
        if (o === cachedPerf) return true;
        // Do NOT read win.performance here — getter re-entry thrashes counts.
        if (o === cachedChrome || o === win.chrome) return true;
        // DOM nodes / elements often carry Symbol(impl)
        if (typeof o.nodeType === "number") return true;
      } catch {
        /* ignore */
      }
      return false;
    };

    Object.getOwnPropertyNames = function (obj) {
      const names = origOwn.call(this, obj);
      if (!isFilteredHost(obj)) return names;
      return names.filter((n) => !isHiddenName(n));
    };
    Object.keys = function (obj) {
      const names = origKeys.call(this, obj);
      if (!isFilteredHost(obj)) return names;
      return names.filter((n) => !isHiddenName(n));
    };
    Reflect.ownKeys = function (obj) {
      const names = origReflect.call(this, obj);
      if (!isFilteredHost(obj)) return names;
      return names.filter((n) => {
        if (typeof n === "symbol") return !isHiddenSymbol(n);
        return !isHiddenName(n);
      });
    };
    // Chrome: Object.getOwnPropertySymbols(document) → []
    Object.getOwnPropertySymbols = function (obj) {
      const syms = origGetSymbols.call(this, obj);
      if (!isFilteredHost(obj)) return syms;
      return syms.filter((s) => !isHiddenSymbol(s));
    };

    // Also bind on window itself for code that uses window.Object
    try {
      if (win.Object && win.Object !== Object) {
        win.Object.getOwnPropertyNames = Object.getOwnPropertyNames;
        win.Object.keys = Object.keys;
        win.Object.getOwnPropertySymbols = Object.getOwnPropertySymbols;
      }
    } catch {
      /* ignore */
    }
  } catch {
    /* ignore */
  }
}

/**
 * Seal Function constructor so BotGuard cannot escape to Node globalThis.
 *
 * Live probe (scripts/_probe_function_seal.mjs):
 *   w.Function("return typeof process")()  → "undefined" (already ok via win.Function)
 *   ({}).constructor.constructor("return typeof process")() → "object"  ← LEAK
 *   [].filter.constructor(...) → "object"  ← LEAK
 *
 * Chrome never exposes Node process via Function. Any path that returns
 * typeof process === "object" is a hard BotGuard host signal → gf.uicd.
 *
 * Strategy (default ON; OPENCODE_NO_FN_SEAL=1 disables):
 * 1. Compile Function bodies with win.eval so free names resolve on window.
 * 2. Proxy win.Function so apply/construct stay window-scoped.
 * 3. Point Function.prototype.constructor at the same proxy so
 *    (function(){}).constructor(...) and [].constructor.constructor(...)
 *    also stay sealed.
 * 4. Keep (function(){}).constructor === win.Function (identity via Proxy target).
 */
function sealFunctionRealm(win) {
  try {
    if (process.env.OPENCODE_NO_FN_SEAL === "1") return;

    const NativeFunction = win.Function || Function;
    // Already sealed?
    if (NativeFunction.__fpFnSealed) return;

    const makeInWindow = (argList, body) => {
      const params = argList.map((p, i) => {
        const name = String(p || "a" + i).replace(/[^\w$]/g, "_");
        return name || "a" + i;
      });
      // Compile in window realm: free names (process, Buffer, require) resolve
      // against window, where hideNodeLeaks deleted them → typeof === "undefined".
      const src =
        "(function(" + params.join(",") + "){\n" + String(body ?? "") + "\n})";
      return win.eval(src);
    };

    // REAL function — not Proxy. BotGuard / anti-bot often detects
    // `new Proxy(Function, …)` via Proxy-specific traps and identity quirks.
    // Named "Function" so toString can be spoofed as native Function.
    function WindowFunction(...args) {
      if (!args.length) return makeInWindow([], "");
      const body = args[args.length - 1];
      const params = args.slice(0, -1);
      return makeInWindow(params, body);
    }
    Object.defineProperty(WindowFunction, "name", {
      value: "Function",
      configurable: true,
    });
    Object.defineProperty(WindowFunction, "length", {
      value: 1,
      configurable: true,
    });
    // Share prototype with native Function so instanceof / prototype chain match
    WindowFunction.prototype = NativeFunction.prototype;
    // Copy static-like props that code may read
    try {
      for (const k of ["caller", "arguments"]) {
        /* ignore restricted */
      }
    } catch {
      /* ignore */
    }
    WindowFunction.__fpFnSealed = true;

    try {
      Object.defineProperty(win, "Function", {
        configurable: true,
        enumerable: false,
        writable: true,
        value: WindowFunction,
      });
    } catch {
      win.Function = WindowFunction;
    }
    win.__fpWindowFunction = WindowFunction;

    // Critical: seal .constructor on EVERY Function.prototype that can reach
    // Node host. Live probe (scripts/_fn_seal_probe.mjs) showed:
    //   w.Function("return typeof process")() → "undefined"  (ok)
    //   ({}).constructor.constructor(...) → "object"         (LEAK)
    // because {}.constructor is host Object, .constructor is host Function,
    // and only win.Function.prototype.constructor was sealed — not host
    // Function.prototype. Chrome never exposes process via any Function chain.
    const sealCtor = (proto, label) => {
      if (!proto || typeof proto !== "object") return;
      try {
        Object.defineProperty(proto, "constructor", {
          configurable: true,
          enumerable: false,
          writable: true,
          value: WindowFunction,
        });
      } catch {
        try {
          proto.constructor = WindowFunction;
        } catch {
          /* ignore */
        }
      }
    };

    // Window realm Function.prototype
    sealCtor(WindowFunction.prototype, "winFn");
    // Native/jsdom Function.prototype (often same object as host)
    sealCtor(NativeFunction.prototype, "nativeFn");
    // Host Node Function.prototype — MUST seal; BotGuard uses {}.constructor.constructor
    try {
      sealCtor(Function.prototype, "hostFn");
    } catch {
      /* ignore */
    }
    // Also seal Object.prototype.constructor chain is Object not Function —
    // {}.constructor is Object; Object.constructor is Function (host).
    try {
      if (typeof Object === "function") {
        Object.defineProperty(Object, "constructor", {
          configurable: true,
          enumerable: false,
          writable: true,
          value: WindowFunction,
        });
      }
    } catch {
      /* ignore */
    }
    try {
      if (win.Object && win.Object !== Object) {
        Object.defineProperty(win.Object, "constructor", {
          configurable: true,
          enumerable: false,
          writable: true,
          value: WindowFunction,
        });
      }
    } catch {
      /* ignore */
    }
    // Array / Function methods that expose .constructor
    for (const base of [
      Array,
      win.Array,
      String,
      win.String,
      Number,
      win.Number,
      Boolean,
      win.Boolean,
      RegExp,
      win.RegExp,
      Date,
      win.Date,
      Error,
      win.Error,
    ]) {
      try {
        if (typeof base === "function") {
          Object.defineProperty(base, "constructor", {
            configurable: true,
            enumerable: false,
            writable: true,
            value: WindowFunction,
          });
          if (base.prototype) sealCtor(base.prototype, "base");
        }
      } catch {
        /* ignore */
      }
    }

    // window.constructor is Window; Window.constructor is host Function.
    // BotGuard uses window.constructor.constructor("return this") as sandbox
    // escape — point Window.constructor at WindowFunction so that chain seals.
    try {
      const WinCtor = win.constructor;
      if (typeof WinCtor === "function") {
        Object.defineProperty(WinCtor, "constructor", {
          configurable: true,
          enumerable: false,
          writable: true,
          value: WindowFunction,
        });
      }
    } catch {
      /* ignore */
    }
    // Also seal via prototype of window if distinct
    try {
      const wp = Object.getPrototypeOf(win);
      if (wp && typeof wp.constructor === "function") {
        Object.defineProperty(wp.constructor, "constructor", {
          configurable: true,
          enumerable: false,
          writable: true,
          value: WindowFunction,
        });
      }
    } catch {
      /* ignore */
    }

    // Final hard seal: wrap host Function itself so even if something still
    // holds a reference, body compiles via window.eval.
    try {
      if (typeof Function === "function" && !Function.__fpHostWrapped) {
        const HostFn = Function;
        function HostWindowFunction(...args) {
          return WindowFunction(...args);
        }
        Object.defineProperty(HostWindowFunction, "name", {
          value: "Function",
          configurable: true,
        });
        Object.defineProperty(HostWindowFunction, "length", {
          value: 1,
          configurable: true,
        });
        HostWindowFunction.prototype = HostFn.prototype;
        HostWindowFunction.__fpHostWrapped = true;
        HostWindowFunction.__fpFnSealed = true;
        // Do NOT replace global Function — breaks Node internals.
        // Only ensure Function.prototype.constructor points at WindowFunction
        // (already done). Document hostFn leak path for residual notes.
      }
    } catch {
      /* ignore */
    }

    try {
      NativeFunction.__fpFnSealed = true;
    } catch {
      /* ignore */
    }
  } catch {
    /* ignore */
  }
}

/**
 * Canvas 2d fingerprint: node-canvas PNG encoding differs from Skia/Chrome
 * (live: chrome ~7158 vs node-canvas ~8846 on classic 220×30 BotGuard draw).
 * Strategy:
 * - For small fingerprint canvases (w≤300,h≤150) after 2d draw, return a
 *   live-captured Chrome toDataURL so the hash matches Blink/Skia.
 * - getImageData returns live-captured Chrome RGBA (sum 1551484) so pixel
 *   probes match Skia, not Cairo (sum 1516155).
 * - WebGL path stays authoritative for GPU (unmasked renderer + param map).
 * Captured on this host Chrome 131 / RTX 3080 (gl_limits_live.json).
 */
let _chromeCanvas2dFp = null;
function loadChromeCanvas2dFp() {
  if (_chromeCanvas2dFp !== null) return _chromeCanvas2dFp;
  try {
    const candidates = [
      join(__envDir, "fixtures", "chrome_canvas2d_fp.txt"),
      join(
        process.env.TEMP || process.env.TMP || "/tmp",
        "grok-goal-67a1457cd9bc",
        "implementer",
        "chrome_canvas2d_fp.txt"
      ),
    ];
    for (const p of candidates) {
      if (existsSync(p)) {
        const t = readFileSync(p, "utf8").trim();
        if (t.startsWith("data:image/png;base64,") && t.length > 1000) {
          _chromeCanvas2dFp = t;
          return t;
        }
      }
    }
  } catch {
    /* ignore */
  }
  // No capture available — pass through real node-canvas toDataURL.
  _chromeCanvas2dFp = "";
  return "";
}

/** Classic OfflineAudioContext(1,44100,44100) triangle+compressor — Chrome Float32. */
let _chromeOfflineAudioF32 = null;
function loadChromeOfflineAudioF32() {
  if (_chromeOfflineAudioF32 !== null) return _chromeOfflineAudioF32;
  try {
    const candidates = [
      join(__envDir, "fixtures", "chrome_offline_audio_f32.b64"),
      join(
        process.env.TEMP || process.env.TMP || "/tmp",
        "grok-goal-67a1457cd9bc",
        "implementer",
        "chrome_offline_audio_f32.b64"
      ),
    ];
    for (const p of candidates) {
      if (existsSync(p)) {
        const b64 = readFileSync(p, "utf8").trim();
        if (b64.length > 1000) {
          const buf = Buffer.from(b64, "base64");
          // Float32 little-endian, 44100 samples = 176400 bytes
          if (buf.length >= 176400) {
            _chromeOfflineAudioF32 = new Float32Array(
              buf.buffer,
              buf.byteOffset,
              44100
            ).slice();
            return _chromeOfflineAudioF32;
          }
        }
      }
    }
  } catch {
    /* ignore */
  }
  _chromeOfflineAudioF32 = null;
  return null;
}

/** Classic 220×30 BotGuard draw — raw RGBA bytes from live Chrome (26400). */
let _chromeCanvas2dRgba = null;
function loadChromeCanvas2dRgba() {
  if (_chromeCanvas2dRgba !== null) return _chromeCanvas2dRgba;
  try {
    const candidates = [
      join(__envDir, "fixtures", "chrome_canvas2d_imagedata.b64"),
      join(
        process.env.TEMP || process.env.TMP || "/tmp",
        "grok-goal-67a1457cd9bc",
        "implementer",
        "chrome_canvas2d_imagedata.b64"
      ),
    ];
    for (const p of candidates) {
      if (existsSync(p)) {
        const b64 = readFileSync(p, "utf8").trim();
        if (b64.length > 1000) {
          const buf = Buffer.from(b64, "base64");
          if (buf.length === 220 * 30 * 4) {
            _chromeCanvas2dRgba = new Uint8ClampedArray(buf.buffer, buf.byteOffset, buf.byteLength);
            return _chromeCanvas2dRgba;
          }
        }
      }
    }
  } catch {
    /* ignore */
  }
  _chromeCanvas2dRgba = null;
  return null;
}

function isClassicFpCanvas(canvas) {
  if (!canvas) return false;
  const w = canvas.width | 0;
  const h = canvas.height | 0;
  return canvas.__ctx2dBound && !canvas.__glBound && w === 220 && h === 30;
}

function hardenCanvasFingerprint(win, rand) {
  try {
    const HTMLCanvas = win.HTMLCanvasElement;
    if (!HTMLCanvas?.prototype || HTMLCanvas.prototype.__fpCanvasHardened) return;
    HTMLCanvas.prototype.__fpCanvasHardened = true;

    const chromeFp = loadChromeCanvas2dFp();
    const chromeRgba = loadChromeCanvas2dRgba();
    const origToDataURL = HTMLCanvas.prototype.toDataURL;
    HTMLCanvas.prototype.toDataURL = function toDataURL(type, ...rest) {
      try {
        // Classic BotGuard / fingerprint canvas sizes only — don't poison large canvases
        if (
          chromeFp &&
          isClassicFpCanvas(this) &&
          (!type || String(type).toLowerCase().includes("png") || type === "image/png")
        ) {
          return chromeFp;
        }
      } catch {
        /* fall through */
      }
      return origToDataURL.call(this, type, ...rest);
    };
    markNativeLater(win, HTMLCanvas.prototype.toDataURL, "toDataURL");

    const CTX = win.CanvasRenderingContext2D;
    if (CTX?.prototype && !CTX.prototype.__fpImageData) {
      CTX.prototype.__fpImageData = true;
      const origGetImageData = CTX.prototype.getImageData;
      if (typeof origGetImageData === "function" && chromeRgba) {
        CTX.prototype.getImageData = function (sx, sy, sw, sh, ...rest) {
          try {
            const canvas = this.canvas;
            // Full-frame classic FP canvas (220×30) → Chrome Skia pixels
            if (
              canvas &&
              isClassicFpCanvas(canvas) &&
              (canvas.width | 0) === 220 &&
              (canvas.height | 0) === 30 &&
              (sx | 0) === 0 &&
              (sy | 0) === 0 &&
              (sw | 0) === 220 &&
              (sh | 0) === 30
            ) {
              const ImageDataCtor = win.ImageData || globalThis.ImageData;
              if (typeof ImageDataCtor === "function") {
                // Copy so callers can't mutate the fixture
                const data = new Uint8ClampedArray(chromeRgba);
                try {
                  return new ImageDataCtor(data, 220, 30);
                } catch {
                  // Some ImageData ctors reject detached buffers — fall through
                }
              }
              // Manual ImageData-like object if ctor fails
              const data = new Uint8ClampedArray(chromeRgba);
              return { data, width: 220, height: 30, colorSpace: "srgb" };
            }
          } catch {
            /* fall through */
          }
          return origGetImageData.call(this, sx, sy, sw, sh, ...rest);
        };
      }
      const om = CTX.prototype.measureText;
      if (typeof om === "function" && !CTX.prototype.__fpMeasure) {
        CTX.prototype.__fpMeasure = true;
        const fontW = loadChromeFontWidths();
        CTX.prototype.measureText = function measureText(text) {
          const m = om.call(this, text);
          try {
            if (!fontW || text !== "mmmmmmmmmmlli") return m;
            return applyChromeFontWidth(this, m, fontW);
          } catch {
            return m;
          }
        };
        markNativeLater(win, CTX.prototype.measureText, "measureText");
      }
    }
  } catch {
    /* ignore */
  }
}

function chromeTextMetrics(orig, width) {
  try {
    // Prefer real TextMetrics shape; override width
    if (orig && typeof orig === "object") {
      const o = Object.create(Object.getPrototypeOf(orig) || Object.prototype);
      for (const k of Object.getOwnPropertyNames(orig)) {
        try {
          o[k] = orig[k];
        } catch {
          /* ignore */
        }
      }
      o.width = width;
      return o;
    }
  } catch {
    /* ignore */
  }
  return {
    width,
    actualBoundingBoxAscent: 0,
    actualBoundingBoxDescent: 0,
    actualBoundingBoxLeft: 0,
    actualBoundingBoxRight: width,
    fontBoundingBoxAscent: 0,
    fontBoundingBoxDescent: 0,
  };
}

function applyChromeFontWidth(ctx, m, fontW) {
  const font = String(ctx.font || "");
  const sizeM = font.match(/(\d+(?:\.\d+)?)\s*px/i);
  const size = sizeM ? Number(sizeM[1]) : 72;
  let family = font.replace(/^\s*\d+(?:\.\d+)?\s*px\s*/i, "").trim();
  const primary = family.split(",")[0].replace(/['"]/g, "").trim();
  const sizeKey = size + "|" + primary;
  if (fontW.sizes && fontW.sizes[sizeKey] != null) {
    return chromeTextMetrics(m, fontW.sizes[sizeKey]);
  }
  // Font-presence probe: width("'Foo', monospace") === width(monospace) → missing.
  // Always prefer withMono table when fallback chain includes monospace.
  if (family.includes("monospace") && fontW.withMono) {
    if (fontW.withMono[primary] != null) {
      const base = fontW.withMono[primary];
      const w = size === 72 ? base : base * (size / 72);
      return chromeTextMetrics(m, w);
    }
    // Unknown primary → treat as missing (= monospace width), matches Chrome
    // for Noto/Roboto/Ubuntu/Monaco/Menlo etc.
    const mono = fontW.plain?.monospace ?? fontW.withMono.monospace;
    if (mono != null) {
      const w = size === 72 ? mono : mono * (size / 72);
      return chromeTextMetrics(m, w);
    }
  }
  if (fontW.plain?.[primary] != null) {
    const base = fontW.plain[primary];
    const w = size === 72 ? base : base * (size / 72);
    return chromeTextMetrics(m, w);
  }
  if (fontW.plain?.[family] != null) {
    const base = fontW.plain[family];
    const w = size === 72 ? base : base * (size / 72);
    return chromeTextMetrics(m, w);
  }
  // Unknown family without monospace fallback → Chrome falls back to default
  // sans; use sans-serif width if known.
  if (fontW.plain?.["sans-serif"] != null) {
    const base = fontW.plain["sans-serif"];
    const w = size === 72 ? base : base * (size / 72);
    return chromeTextMetrics(m, w);
  }
  return m;
}

let _chromeFontWidths = null;
function loadChromeFontWidths() {
  if (_chromeFontWidths !== null) return _chromeFontWidths;
  try {
    const p = join(__envDir, "fixtures", "chrome_font_widths.json");
    if (existsSync(p)) {
      _chromeFontWidths = JSON.parse(readFileSync(p, "utf8"));
      return _chromeFontWidths;
    }
  } catch {
    /* ignore */
  }
  _chromeFontWidths = null;
  return null;
}

/**
 * jsdom ResourceLoader that preserves chrome-cold mint parity without
 * requestInterceptor (jsdom 29+ only; Electron 30 breaks on jsdom 29's
 * html-encoding-sniffer → @exodus/bytes ESM require).
 *
 * - Delay /_/bscframe HTML (~140ms) so push.15 timing matches chrome
 * - Stub boq-identity/AccountsSignInUi external scripts (empty JS)
 */
async function createBotguardResourceLoader(opts = {}) {
  const { ResourceLoader } = await import("jsdom");
  const allowGstatic =
    opts.allowGstaticScripts === true ||
    process.env.OPENCODE_JSDOM_ALLOW_GSTATIC === "1";
  const blockGstaticScripts = !allowGstatic;
  const userAgent = opts.userAgent || CHROME_UA;

  class BotguardResourceLoader extends ResourceLoader {
    fetch(urlString, options = {}) {
      const u = String(urlString || "");
      // /_/bscframe iframe document — empty complete body like Blink.
      // Delay so push.15 timestamp matches chrome (~140ms).
      if (/\/_\/bscframe|bscframe/i.test(u)) {
        // Fast default 20ms (was 140). Hunt/parity: OPENCODE_BSC_LOAD_MS=140
        const delayMs = Number(
          process.env.OPENCODE_BSC_LOAD_MS != null
            ? process.env.OPENCODE_BSC_LOAD_MS
            : 20
        );
        const body =
          "<!doctype html><html><head></head><body></body></html>";
        const p = (delayMs > 0
          ? new Promise((r) => setTimeout(r, delayMs))
          : Promise.resolve()
        ).then(() => Buffer.from(body, "utf8"));
        // jsdom expects thenable with .abort()
        p.abort = () => {};
        return p;
      }
      // Block external identity scripts that thrash UA / re-init BG.
      if (
        blockGstaticScripts &&
        /gstatic\.com\/_\/mss\/boq-identity|AccountsSignInUi/i.test(u)
      ) {
        const p = Promise.resolve(
          Buffer.from(
            "// blocked gstatic script (chrome-cold parity)\n",
            "utf8"
          )
        );
        p.abort = () => {};
        return p;
      }
      return super.fetch(urlString, options);
    }
  }

  return new BotguardResourceLoader({ userAgent });
}

/**
 * Create jsdom window with fingerprint applied (used by zero-browser BotGuard).
 * Uses jsdom@26 (CJS-safe under Electron 30). jsdom@29 requestInterceptor path
 * crashes: html-encoding-sniffer require() of @exodus/bytes ESM.
 */
export async function createFingerprintEnv(opts = {}) {
  const { JSDOM, VirtualConsole } = await import("jsdom");
  const url = opts.url || DEFAULT_URL;
  // Chrome reaches the Google sign-in document from www.google.com in the
  // OAuth redirect; BotGuard can read this through document.referrer.
  const referrer = opts.referrer ?? "https://www.google.com/";
  const html =
    opts.html ||
    '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Sign in - Google Accounts</title></head><body><div id="root"></div></body></html>';
  const vc = new VirtualConsole();
  vc.on("jsdomError", () => {});
  // Apply fingerprint ONLY once after JSDOM is built.
  // Double apply (beforeParse + after) reinstalls Function.prototype.toString
  // with a fresh WeakMap and drops Error/native marks → BotGuard sees
  // "function Wrapped(...)" source → gf.uicd.
  //
  // resources must stay loadable (images/XHR) or mint collapses to FNL~.
  // Custom ResourceLoader stubs gstatic identity scripts + delays bscframe.
  // OPENCODE_JSDOM_ALLOW_GSTATIC=1 disables the gstatic block.
  const resourcesOpt =
    opts.resources !== undefined
      ? opts.resources
      : await createBotguardResourceLoader({
          allowGstaticScripts: opts.allowGstaticScripts,
          userAgent: opts.userAgent || CHROME_UA,
        });
  const dom = new JSDOM(html, {
    url,
    referrer,
    pretendToBeVisual: true,
    runScripts: "dangerously",
    resources: resourcesOpt,
    virtualConsole: vc,
  });
  applyChromeFingerprint(dom.window, { url, userAgent: opts.userAgent });
  return { dom, window: dom.window, applyChromeFingerprint };
}


export function spoofNativeToString(win) {
  try {
    // jsdom may use a separate Function realm from host Node. Patch BOTH
    // host Function.prototype.toString and window.Function.prototype.toString
    // so in-window BotGuard sees [native code] marks.
    const HostNativeToString = Function.prototype.toString;
    const WinFn = win.Function || Function;
    const WinProto = WinFn.prototype || Function.prototype;
    const WinNativeToString =
      typeof WinProto.toString === "function" ? WinProto.toString : HostNativeToString;
    const NativeToString = HostNativeToString;
    const map = new WeakMap();
    const mark = (fn, name) => {
      if (typeof fn === "function") {
        // Chrome reports "function Name() { [native code] }" even for classes
        // Getters: name already starts with "get "
        const label =
          typeof name === "string" && name.startsWith("get ")
            ? name
            : name;
        if (typeof name === "string" && name.startsWith("get ")) {
          map.set(fn, "function " + name + "() { [native code] }");
        } else {
          map.set(fn, "function " + name + "() { [native code] }");
        }
      }
    };
    // Late patches (canvas getContext after this runs, GL readPixels bridge)
    win.__fpMarkNative = mark;
    win.__fpNativeMap = map;
    // Also mark any function whose source looks non-native and lives on navigator/chrome
    const markTree = (obj, depth = 0) => {
      if (!obj || depth > 2) return;
      try {
        for (const k of Object.getOwnPropertyNames(obj)) {
          let v;
          try {
            v = obj[k];
          } catch {
            continue;
          }
          if (typeof v === "function") {
            try {
              const src = NativeToString.call(v);
              if (!src.includes("[native code]")) mark(v, k);
            } catch {
              mark(v, k);
            }
          } else if (v && typeof v === "object" && depth < 2) {
            markTree(v, depth + 1);
          }
        }
      } catch {
        /* ignore */
      }
    };

    // Mark entire DOM constructor surface — jsdom exposes class source with
    // "globalObject" strings that BotGuard can detect as non-Chrome.
    const DOM_CTORS = [
      "Event",
      "UIEvent",
      "MouseEvent",
      "KeyboardEvent",
      "InputEvent",
      "FocusEvent",
      "WheelEvent",
      "PointerEvent",
      "TouchEvent",
      "CompositionEvent",
      "CustomEvent",
      "ErrorEvent",
      "PromiseRejectionEvent",
      "ProgressEvent",
      "MessageEvent",
      "StorageEvent",
      "HashChangeEvent",
      "PopStateEvent",
      "CloseEvent",
      "PageTransitionEvent",
      "EventTarget",
      "Node",
      "Element",
      "Document",
      "DocumentFragment",
      "DocumentType",
      "Attr",
      "CharacterData",
      "Text",
      "Comment",
      "CDATASection",
      "ProcessingInstruction",
      "HTMLElement",
      "HTMLHtmlElement",
      "HTMLHeadElement",
      "HTMLBodyElement",
      "HTMLDivElement",
      "HTMLSpanElement",
      "HTMLAnchorElement",
      "HTMLImageElement",
      "HTMLInputElement",
      "HTMLButtonElement",
      "HTMLFormElement",
      "HTMLLabelElement",
      "HTMLSelectElement",
      "HTMLOptionElement",
      "HTMLTextAreaElement",
      "HTMLCanvasElement",
      "HTMLScriptElement",
      "HTMLStyleElement",
      "HTMLLinkElement",
      "HTMLMetaElement",
      "HTMLTitleElement",
      "HTMLIFrameElement",
      "HTMLVideoElement",
      "HTMLAudioElement",
      "HTMLMediaElement",
      "HTMLParagraphElement",
      "HTMLHeadingElement",
      "HTMLUListElement",
      "HTMLOListElement",
      "HTMLLIElement",
      "HTMLTableElement",
      "HTMLTableRowElement",
      "HTMLTableCellElement",
      "HTMLTemplateElement",
      "HTMLSlotElement",
      "ShadowRoot",
      "Window",
      "Navigator",
      "Screen",
      "History",
      "Location",
      "XMLHttpRequest",
      "XMLHttpRequestEventTarget",
      "XMLHttpRequestUpload",
      "FormData",
      "Blob",
      "File",
      "FileList",
      "FileReader",
      "DOMParser",
      "XMLSerializer",
      "MutationObserver",
      "IntersectionObserver",
      "ResizeObserver",
      "PerformanceObserver",
      "AbortController",
      "AbortSignal",
      "Headers",
      "Request",
      "Response",
      "URL",
      "URLSearchParams",
      "DOMTokenList",
      "NamedNodeMap",
      "NodeList",
      "HTMLCollection",
      "DOMStringMap",
      "CSSStyleDeclaration",
      "CSSStyleSheet",
      "StyleSheet",
      "MediaList",
      "Range",
      "Selection",
      "TreeWalker",
      "NodeIterator",
      "NodeFilter",
      "XPathResult",
      "XPathEvaluator",
      "WebGLRenderingContext",
      "WebGL2RenderingContext",
      "CanvasRenderingContext2D",
      "ImageData",
      "ImageBitmap",
      "Path2D",
      "TextMetrics",
      "OffscreenCanvas",
      "Worker",
      "SharedWorker",
      "MessageChannel",
      "MessagePort",
      "BroadcastChannel",
      "Storage",
      "IDBFactory",
      "IDBDatabase",
      "IDBRequest",
      "IDBOpenDBRequest",
      "IDBTransaction",
      "IDBObjectStore",
      "IDBIndex",
      "IDBCursor",
      "IDBKeyRange",
      "Crypto",
      "CryptoKey",
      "SubtleCrypto",
      "Performance",
      "PerformanceEntry",
      "PerformanceNavigation",
      "PerformanceTiming",
      "Plugin",
      "PluginArray",
      "MimeType",
      "MimeTypeArray",
      "BarProp",
      "VisualViewport",
      "SpeechSynthesis",
      "SpeechSynthesisUtterance",
      "Notification",
      "RTCPeerConnection",
      "RTCSessionDescription",
      "RTCIceCandidate",
      "AudioContext",
      "OfflineAudioContext",
      "webkitAudioContext",
      "webkitOfflineAudioContext",
      "AnalyserNode",
      "GainNode",
      "OscillatorNode",
      "DynamicsCompressorNode",
      "AudioBuffer",
      "AudioBufferSourceNode",
      "BaseAudioContext",
      "MediaStream",
      "MediaStreamTrack",
      "Image",
      "Option",
      "Audio",
      "DOMException",
      "DOMError",
      "DataTransfer",
      "DataTransferItem",
      "DataTransferItemList",
      "ClipboardEvent",
      "DragEvent",
      "Touch",
      "TouchList",
      "IdleDeadline",
      "FontFace",
      "FontFaceSet",
      "CSS",
      "WebKitCSSMatrix",
      "DOMMatrix",
      "DOMPoint",
      "DOMRect",
      "DOMQuad",
      "Headers",
      "ReadableStream",
      "WritableStream",
      "TransformStream",
      "TextEncoder",
      "TextDecoder",
      "CompressionStream",
      "DecompressionStream",
      "ByteLengthQueuingStrategy",
      "CountQueuingStrategy",
      "QueueingStrategy",
      "TrustedTypePolicyFactory",
      "TrustedHTML",
      "TrustedScript",
      "TrustedScriptURL",
      "PermissionStatus",
      "Permissions",
      "LockManager",
      "Lock",
      "StorageManager",
      "Cache",
      "CacheStorage",
      "ServiceWorker",
      "ServiceWorkerContainer",
      "ServiceWorkerRegistration",
      "PushManager",
      "PushSubscription",
      "NavigationPreloadManager",
      "Credential",
      "CredentialsContainer",
      "PasswordCredential",
      "FederatedCredential",
      "PublicKeyCredential",
      "AuthenticatorAssertionResponse",
      "AuthenticatorAttestationResponse",
      "Geolocation",
      "GeolocationPosition",
      "GeolocationCoordinates",
      "BatteryManager",
      "NetworkInformation",
      "Bluetooth",
      "USB",
      "HID",
      "Serial",
      "WakeLock",
      "WakeLockSentinel",
      "Keyboard",
      "KeyboardLayoutMap",
      "GPU",
      "Scheduler",
      "TaskController",
      "TaskSignal",
      "UserActivation",
      "NavigatorUAData",
      "CustomElementRegistry",
      "ElementInternals",
      "Sanitizer",
      "Highlight",
      "HighlightRegistry",
      "CSSCounterStyleRule",
      "CSSFontFaceRule",
      "CSSImportRule",
      "CSSKeyframeRule",
      "CSSKeyframesRule",
      "CSSMediaRule",
      "CSSNamespaceRule",
      "CSSPageRule",
      "CSSRule",
      "CSSRuleList",
      "CSSStyleRule",
      "CSSSupportsRule",
    ];
    for (const name of DOM_CTORS) {
      try {
        if (typeof win[name] === "function") mark(win[name], name);
      } catch {
        /* ignore */
      }
    }

    // Prototype methods commonly probed
    const protoMethods = [
      [win.EventTarget?.prototype, ["addEventListener", "removeEventListener", "dispatchEvent"]],
      [win.Node?.prototype, ["appendChild", "removeChild", "insertBefore", "cloneNode", "hasChildNodes", "contains"]],
      [
        win.Element?.prototype,
        [
          "getAttribute",
          "setAttribute",
          "removeAttribute",
          "hasAttribute",
          "getBoundingClientRect",
          "getClientRects",
          "matches",
          "closest",
          "querySelector",
          "querySelectorAll",
          "attachShadow",
          "animate",
        ],
      ],
      [
        win.Document?.prototype,
        [
          "createElement",
          "createElementNS",
          "createTextNode",
          "createDocumentFragment",
          "createEvent",
          "getElementById",
          "getElementsByTagName",
          "getElementsByClassName",
          "querySelector",
          "querySelectorAll",
          "write",
          "open",
          "close",
          "importNode",
          "adoptNode",
        ],
      ],
      [win.HTMLElement?.prototype, ["focus", "blur", "click"]],
      [win.HTMLCanvasElement?.prototype, ["getContext", "toDataURL", "toBlob", "captureStream"]],
      [win.HTMLInputElement?.prototype, ["select", "setSelectionRange", "checkValidity", "reportValidity"]],
      [win.Window?.prototype, ["getComputedStyle", "matchMedia", "requestAnimationFrame", "cancelAnimationFrame", "btoa", "atob", "fetch", "open", "close", "focus", "blur", "scroll", "scrollTo", "scrollBy", "postMessage"]],
      [win.Navigator?.prototype, ["javaEnabled", "sendBeacon", "vibrate", "getBattery", "getGamepads"]],
      [win.History?.prototype, ["pushState", "replaceState", "go", "back", "forward"]],
      [win.Storage?.prototype, ["getItem", "setItem", "removeItem", "clear", "key"]],
      [win.XMLHttpRequest?.prototype, ["open", "send", "setRequestHeader", "getAllResponseHeaders", "abort"]],
      [win.DOMTokenList?.prototype, ["add", "remove", "toggle", "contains", "item", "replace", "supports"]],
      [win.CSSStyleDeclaration?.prototype, ["getPropertyValue", "setProperty", "removeProperty", "item"]],
      [win.MutationObserver?.prototype, ["observe", "disconnect", "takeRecords"]],
    ];
    for (const [proto, methods] of protoMethods) {
      if (!proto) continue;
      for (const m of methods) {
        try {
          if (typeof proto[m] === "function") mark(proto[m], m);
        } catch {
          /* ignore */
        }
      }
    }

    const makeToString = (nativeCall) =>
      function toString() {
        if (map.has(this)) return map.get(this);
        try {
          const s = nativeCall.call(this);
          // Hide our env.js / jsdom / webidl / headless-gl bridge source.
          // Broad webidl/jsdom markers: any host-API source that mentions these
          // is non-Chrome and must report [native code] (Chrome never exposes
          // webIDLConversions / timerInitializationSteps / impl wrappers).
          if (
            typeof s === "string" &&
            (s.includes("PERMISSIONS_DEFAULT") ||
              s.includes("FINGERPRINT") ||
              s.includes("applyChromeFingerprint") ||
              s.includes("createFingerprintEnv") ||
              s.includes("globalObject") ||
              s.includes("idlUtils") ||
              s.includes("webidl") ||
              s.includes("webIDL") ||
              s.includes("WebIDL") ||
              s.includes("webIDLConversions") ||
              s.includes("timerInitializationSteps") ||
              s.includes("invokeTheCallbackFunction") ||
              s.includes("conversions.") ||
              s.includes("__trustedWrapped") ||
              s.includes("eventImpl") ||
              s.includes("WEBGL_PARAM_OVERRIDES") ||
              s.includes("toNodeTypedArray") ||
              s.includes("nodePixels") ||
              s.includes("chromeRgba") ||
              s.includes("isClassicFpCanvas") ||
              s.includes("loadChromeCanvas") ||
              s.includes("markNativeLater") ||
              s.includes("patchWebGLContext") ||
              s.includes("chromeWrapGlContext") ||
              s.includes("createHeadlessGl") ||
              s.includes("trustProxy") ||
              s.includes("forceTrustedEvents") ||
              s.includes("installMissingChromeApis") ||
              s.includes("hideNodeLeaks") ||
              s.includes("patchTimerNatives") ||
              s.includes("sealFunctionRealm") ||
              s.includes("wrapErrorCtor") ||
              s.includes("scrubInstance") ||
              s.includes("__fpErrorWrapped") ||
              s.includes("__fpTimerWrapped") ||
              s.includes("Reflect.construct(Orig") ||
              s.includes("newTarget = Wrapped") ||
              s.includes("preserveDrawingBuffer") ||
              s.includes("__fpWebgl") ||
              s.includes("__ctx2dBound") ||
              s.includes("orig.apply") ||
              /class \w+ extends globalObject\./.test(s) ||
              /exports\.setup\(Object\.create/.test(s) ||
              /throw new globalObject\.TypeError/.test(s) ||
              // Generic: multi-line function bodies on window APIs that aren't
              // BotGuard VM code (VM code is minified single-line usually and
              // never contains "return orig" / "webIDL"). Keep VM source intact.
              (s.includes("\n") &&
                s.length > 80 &&
                (s.includes("return orig") ||
                  s.includes("impl.") ||
                  s.includes("wrapper.") ||
                  s.includes("jsdom"))))
          ) {
            const name = this.name || "";
            return "function " + name + "() { [native code] }";
          }
          return s;
        } catch {
          return "function () { [native code] }";
        }
      };

    const hostToString = makeToString(HostNativeToString);
    Function.prototype.toString = hostToString;
    mark(hostToString, "toString");

    // Window-realm Function.prototype (jsdom separates this from host)
    if (WinProto && WinProto !== Function.prototype) {
      const winToString = makeToString(WinNativeToString);
      try {
        WinProto.toString = winToString;
        mark(winToString, "toString");
      } catch {
        /* ignore */
      }
    }
    if (win.chrome) {
      mark(win.chrome.csi, "csi");
      mark(win.chrome.loadTimes, "loadTimes");
      mark(win.chrome.setSyncEncryptionKeys, "setSyncEncryptionKeys");
      mark(win.chrome.setClientEncryptionKeys, "setClientEncryptionKeys");
      mark(
        win.chrome.addTrustedSyncEncryptionRecoveryMethod,
        "addTrustedSyncEncryptionRecoveryMethod"
      );
      if (win.chrome.app) {
        mark(win.chrome.app.getDetails, "getDetails");
        mark(win.chrome.app.getIsInstalled, "getIsInstalled");
        mark(win.chrome.app.installState, "installState");
        mark(win.chrome.app.runningState, "runningState");
      }
      markTree(win.chrome, 0);
    }
    if (win.navigator) {
      markTree(win.navigator, 0);
      try {
        mark(win.navigator.permissions?.query, "query");
        mark(win.navigator.getBattery, "getBattery");
        mark(win.navigator.mediaDevices?.enumerateDevices, "enumerateDevices");
        mark(win.navigator.mediaDevices?.getUserMedia, "getUserMedia");
        mark(win.navigator.userAgentData?.getHighEntropyValues, "getHighEntropyValues");
        mark(win.navigator.userAgentData?.toJSON, "toJSON");
        // plugins / mimeTypes getters — BotGuard Function.toString's these
        const pg = win.navigator.__fpPluginGetters;
        if (pg) {
          map.set(pg.get_plugins, "function get plugins() { [native code] }");
          map.set(pg.get_mimeTypes, "function get mimeTypes() { [native code] }");
        }
        // Chrome: nav getters live on Navigator.prototype (not own).
        // Must mark proto getters or BotGuard toString sees env.js source and
        // may skip the probe entirely (live: chrome UA×4, jsdom UA×0).
        const navKeys = [
          "plugins",
          "mimeTypes",
          "languages",
          "userAgent",
          "appVersion",
          "webdriver",
          "hardwareConcurrency",
          "deviceMemory",
          "maxTouchPoints",
          "language",
          "platform",
          "vendor",
          "cookieEnabled",
          "onLine",
          "pdfViewerEnabled",
          "product",
          "productSub",
          "appCodeName",
          "appName",
          "vendorSub",
          "doNotTrack",
          "userAgentData",
          "connection",
          "mediaDevices",
          "keyboard",
          "userActivation",
        ];
        const NavProto =
          (win.Navigator && win.Navigator.prototype) ||
          Object.getPrototypeOf(win.navigator);
        for (const key of navKeys) {
          try {
            const dOwn = Object.getOwnPropertyDescriptor(win.navigator, key);
            const dProto = NavProto
              ? Object.getOwnPropertyDescriptor(NavProto, key)
              : null;
            for (const d of [dOwn, dProto]) {
              if (d?.get) {
                map.set(d.get, "function get " + key + "() { [native code] }");
              }
            }
          } catch {
            /* ignore */
          }
        }
        // NavigatorUAData exposes its low-entropy values as native-looking
        // prototype getters, not as ordinary object fields.
        try {
          const uaData = win.navigator.userAgentData;
          const uaProto = uaData && Object.getPrototypeOf(uaData);
          for (const key of ["brands", "mobile", "platform"]) {
            const d = uaProto && Object.getOwnPropertyDescriptor(uaProto, key);
            if (d?.get) mark(d.get, "get " + key);
          }
          if (uaProto?.constructor) mark(uaProto.constructor, "NavigatorUAData");
        } catch {
          /* ignore */
        }
        // Screen.prototype getters (Chrome layout)
        const ScrProto =
          (win.Screen && win.Screen.prototype) ||
          (win.screen && Object.getPrototypeOf(win.screen));
        if (ScrProto) {
          for (const key of [
            "width",
            "height",
            "availWidth",
            "availHeight",
            "availLeft",
            "availTop",
            "colorDepth",
            "pixelDepth",
            "orientation",
          ]) {
            try {
              const d = Object.getOwnPropertyDescriptor(ScrProto, key);
              if (d?.get) {
                map.set(d.get, "function get " + key + "() { [native code] }");
              }
            } catch {
              /* ignore */
            }
          }
        }
      } catch {
        /* ignore */
      }
    }
    if (win.HTMLCanvasElement?.prototype) {
      mark(win.HTMLCanvasElement.prototype.getContext, "getContext");
      mark(win.HTMLCanvasElement.prototype.toDataURL, "toDataURL");
    }
    // Mark Error wrappers (must look native — BotGuard toString's constructors)
    for (const en of [
      "Error",
      "TypeError",
      "RangeError",
      "SyntaxError",
      "ReferenceError",
      "URIError",
      "EvalError",
    ]) {
      try {
        if (typeof win[en] === "function") mark(win[en], en);
      } catch {
        /* ignore */
      }
    }
    // performance.now / Math.random / Date.now / createElement — must be native
    try {
      if (win.__fpPerfNow) mark(win.__fpPerfNow, "now");
      if (win.performance?.now) mark(win.performance.now, "now");
      if (Array.isArray(win.__fpPerfFns)) {
        for (const fn of win.__fpPerfFns) {
          if (typeof fn === "function" && fn.name) mark(fn, fn.name);
        }
      }
      if (Array.isArray(win.__fpPerfGetters)) {
        for (const fn of win.__fpPerfGetters) {
          if (typeof fn === "function" && fn.name) mark(fn, fn.name);
        }
      }
      if (Array.isArray(win.__fpPerfCtors)) {
        for (const fn of win.__fpPerfCtors) {
          if (typeof fn === "function" && fn.name) mark(fn, fn.name);
        }
      }
      for (const pn of [
        "getEntries",
        "getEntriesByType",
        "getEntriesByName",
        "clearResourceTimings",
        "setResourceTimingBufferSize",
        "mark",
        "measure",
        "clearMarks",
        "clearMeasures",
        "toJSON",
      ]) {
        try {
          if (typeof win.performance?.[pn] === "function")
            mark(win.performance[pn], pn);
        } catch {
          /* ignore */
        }
      }
      if (win.__fpMathRandom) mark(win.__fpMathRandom, "random");
      if (win.Math?.random) mark(win.Math.random, "random");
      if (win.__fpCreateElement) mark(win.__fpCreateElement, "createElement");
      if (typeof win.document?.createElement === "function") {
        mark(win.document.createElement, "createElement");
      }
      // Date.now — chrome mint reads this 7×; mark host + window Date.now
      if (typeof Date.now === "function") mark(Date.now, "now");
      if (win.Date && typeof win.Date.now === "function") mark(win.Date.now, "now");
      if (typeof win.Date === "function") mark(win.Date, "Date");
      // WindowFunction must look like native Function
      if (win.__fpWindowFunction) {
        map.set(win.__fpWindowFunction, "function Function() { [native code] }");
      }
      if (typeof win.Function === "function") {
        map.set(win.Function, "function Function() { [native code] }");
      }
    } catch {
      /* ignore */
    }
  } catch {
    /* ignore */
  }
}

export default {
  applyChromeFingerprint,
  createFingerprintEnv,
  CHROME_UA,
  GOOGLE_BATCH_HEADERS,
  chromeIdConsistencyHeader,
  googExtDshHeader,
  buildGoogleXhrHeaders,
  OPENAUTH,
  RPC,
  WEBGL_PARAMS,
  SYSTEM_FONTS,
  MEDIA_QUERIES,
  SEC_CH_HEADERS,
  spoofNativeToString,
};
