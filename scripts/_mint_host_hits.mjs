/**
 * Instrument host surface hits during jsdom mint; compare to chrome-devtools order.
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
import { extractBotguardPack, extractWizContext } from "../src/botguardMint.js";
import {
  createFingerprintEnv,
  OPENAUTH,
  RPC,
  CHROME_UA,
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
const authUrl = OPENAUTH.authorizeBase + "hh" + Math.random().toString(36).slice(2);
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
const bump = (k) => {
  if (hits.length < 500) hits.push(k);
};

const navKeys = [
  "userAgent",
  "appVersion",
  "platform",
  "language",
  "languages",
  "hardwareConcurrency",
  "deviceMemory",
  "maxTouchPoints",
  "webdriver",
  "vendor",
  "plugins",
  "mimeTypes",
  "cookieEnabled",
  "onLine",
  "pdfViewerEnabled",
  "userAgentData",
  "connection",
  "mediaDevices",
];
const NavProto =
  (w.Navigator && w.Navigator.prototype) || Object.getPrototypeOf(w.navigator);
for (const k of navKeys) {
  try {
    const d =
      Object.getOwnPropertyDescriptor(NavProto, k) ||
      Object.getOwnPropertyDescriptor(w.navigator, k);
    if (d?.get) {
      const og = d.get;
      Object.defineProperty(NavProto, k, {
        configurable: true,
        enumerable: true,
        get() {
          bump("nav." + k);
          return og.call(this);
        },
      });
    }
  } catch {}
}

for (const k of [
  "devicePixelRatio",
  "outerWidth",
  "outerHeight",
  "innerWidth",
  "innerHeight",
  "isSecureContext",
  "crossOriginIsolated",
  "chrome",
  "performance",
  "OffscreenCanvas",
  "Worker",
  "SharedWorker",
  "SharedArrayBuffer",
  "WebAssembly",
  "RTCPeerConnection",
  "OfflineAudioContext",
  "AudioContext",
  "matchMedia",
  "CSS",
  "Notification",
]) {
  try {
    const d = Object.getOwnPropertyDescriptor(w, k);
    if (d?.get) {
      const og = d.get.bind(w);
      Object.defineProperty(w, k, {
        configurable: true,
        enumerable: true,
        get() {
          bump("win." + k);
          return og();
        },
      });
    } else if (typeof w[k] === "function") {
      const of = w[k].bind(w);
      w[k] = function (...a) {
        bump("win." + k + "()");
        return of(...a);
      };
    } else if (k in w) {
      let v = w[k];
      try {
        Object.defineProperty(w, k, {
          configurable: true,
          enumerable: true,
          get() {
            bump("win." + k);
            return v;
          },
          set(x) {
            v = x;
          },
        });
      } catch {}
    }
  } catch {}
}

if (w.chrome) {
  for (const k of Object.keys(w.chrome)) {
    if (typeof w.chrome[k] === "function") {
      const of = w.chrome[k].bind(w.chrome);
      w.chrome[k] = function (...a) {
        bump("chrome." + k + "()");
        return of(...a);
      };
    }
  }
}

// performance.now
try {
  if (w.performance?.now) {
    const pn = w.performance.now.bind(w.performance);
    w.performance.now = function now() {
      bump("perf.now");
      return pn();
    };
  }
  if (w.performance) {
    try {
      Object.defineProperty(w.performance, "memory", {
        configurable: true,
        get() {
          bump("perf.memory");
          return {
            jsHeapSizeLimit: 4294705152,
            totalJSHeapSize: 35000000,
            usedJSHeapSize: 18000000,
          };
        },
      });
    } catch {}
  }
} catch {}

// surface presence before mint
const surface = {
  connection: typeof w.navigator.connection,
  connectionType: w.navigator.connection
    ? {
        effectiveType: w.navigator.connection.effectiveType,
        rtt: w.navigator.connection.rtt,
        downlink: w.navigator.connection.downlink,
        saveData: w.navigator.connection.saveData,
      }
    : null,
  mediaDevices: typeof w.navigator.mediaDevices,
  hasEnumerate:
    typeof w.navigator.mediaDevices?.enumerateDevices === "function",
  csi: typeof w.chrome?.csi,
  loadTimes: typeof w.chrome?.loadTimes,
  csiVal: (() => {
    try {
      return w.chrome.csi();
    } catch (e) {
      return String(e);
    }
  })(),
  perfMemory: w.performance?.memory || null,
};

w.eval(pack.interpreter);
let id = w.document.querySelector("#identifierId");
if (!id) {
  id = w.document.createElement("input");
  id.id = "identifierId";
  id.type = "text";
  w.document.body.appendChild(id);
}
id.value = acc.email;
id.setAttribute("data-initial-value", acc.email);
hits.length = 0;

const emptyFns = [() => {}, () => {}, () => {}, () => {}];
const token = await new Promise((resolve) => {
  const t = setTimeout(() => resolve(null), 18000);
  let snap = null;
  w.botguard.a(
    pack.program,
    (s) => {
      if (typeof s === "function") snap = s;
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

const counts = {};
for (const h of hits) counts[h] = (counts[h] || 0) + 1;
const order = [];
const oset = new Set();
for (const h of hits) {
  if (!oset.has(h)) {
    oset.add(h);
    order.push(h);
  }
}

const bang = !!(token && token.startsWith("!") && token.length > 800);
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
  mi = { ...assertMiAcceptsToken(await miRes.text()), status: miRes.status };
}

// chrome order from live probe (devtools)
const chromeOrder = [
  "doc.readyState",
  "doc.body",
  "win.performance",
  "nav.webdriver",
  "win.devicePixelRatio",
  "nav.mediaDevices",
  "nav.hardwareConcurrency",
  "nav.maxTouchPoints",
  "win.isSecureContext",
  "doc.documentElement",
  "nav.languages",
  "nav.plugins",
  "nav.mimeTypes",
  "chrome.csi()",
  "nav.deviceMemory",
  "nav.connection",
  "win.outerWidth",
  "win.outerHeight",
  "win.innerWidth",
  "win.innerHeight",
];
const missing = chromeOrder.filter((k) => !oset.has(k) && !counts[k]);
const extra = order.filter((k) => !chromeOrder.includes(k));

const out = {
  bang,
  len: token?.length,
  hasAAAA: !!(token && token.includes("AAAA")),
  programHead: pack.program.slice(0, 40),
  surface,
  hitN: hits.length,
  uniqueN: order.length,
  order,
  counts,
  chromeOrder,
  missingVsChrome: missing,
  extraVsChrome: extra,
  mi,
};
writeFileSync(S + "/mint_host_hits.json", JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
process.exit(mi?.TL ? 0 : 1);
