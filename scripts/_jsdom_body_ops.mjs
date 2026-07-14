/**
 * Instrument host ops during shipped jsdom mint (mirror chrome_body_ops).
 * Compare counts to chrome TL evidence.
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
  extractAccountsSignInUiScriptUrl,
} from "../src/botguardMint.js";
import {
  createFingerprintEnv,
  CHROME_UA,
  OPENAUTH,
  RPC,
  WINDOW_METRICS,
  SCREEN_PROPS,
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

// Match shipped defaults
process.env.OPENCODE_BSC_LOAD_MS = process.env.OPENCODE_BSC_LOAD_MS || "140";
process.env.OPENCODE_BLOCK_MID_IFRAME =
  process.env.OPENCODE_BLOCK_MID_IFRAME || "1";

function r52(tok) {
  if (!tok?.startsWith("!")) return null;
  let b = tok.slice(1).replace(/-/g, "+").replace(/_/g, "/");
  while (b.length % 4) b += "=";
  const buf = Buffer.from(b, "base64");
  for (let i = 85; i < 140 && i < buf.length - 8; i++) {
    if (buf[i] !== 0x52) continue;
    const next = buf.readUInt32BE(i + 1);
    if (next <= 0 || next > 4000) continue;
    const p = buf.subarray(i + 5, Math.min(i + 5 + next, buf.length));
    return {
      prev: buf.readUInt32BE(i - 4),
      next,
      bodyLen: Math.max(0, p.length - 6),
      body: p.subarray(6).toString("hex"),
      marker: p.subarray(0, 6).toString("hex"),
      AAAA: tok.includes("AAAA"),
      beforeR: buf.subarray(i - 16, i).toString("hex"),
      len: tok.length,
    };
  }
  return null;
}

async function open() {
  const jar = new CookieJar();
  const auth =
    OPENAUTH.authorizeBase + "jo" + Math.random().toString(36).slice(2);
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
  return {
    jar,
    html,
    pageUrl,
    wiz: extractWizContext(html, pageUrl),
    pack: extractBotguardPack(html),
  };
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

const sess = await open();
let htmlOpt = sess.html.replace(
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
  url: sess.pageUrl,
  userAgent: CHROME_UA,
  html: htmlOpt,
});
for (const part of (sess.jar.header(sess.pageUrl) || "").split(";")) {
  const t = part.trim();
  if (t)
    try {
      window.document.cookie = t + "; path=/";
    } catch {
      /* ignore */
    }
}

// mid iframe block like shipped
const { mintBotguardToken } = await import("../src/botguardMint.js");
// use internal path: install mid via env that mint does — call mint's block by
// re-importing after setting up hooks on window is hard. Do manual mint.

const hostNow = Date.now.bind(Date);
const t0 = hostNow();
const counts = {};
const timeline = [];
const bump = (k, extra) => {
  counts[k] = (counts[k] || 0) + 1;
  if (timeline.length < 250)
    timeline.push({ t: hostNow() - t0, k, ...(extra || {}) });
};

const wrapGet = (obj, key, label) => {
  try {
    let proto = obj;
    let d = Object.getOwnPropertyDescriptor(proto, key);
    while (!d && proto) {
      proto = Object.getPrototypeOf(proto);
      d = proto && Object.getOwnPropertyDescriptor(proto, key);
    }
    if (!d?.get && d?.value === undefined) return;
    if (d?.get) {
      const g = d.get;
      Object.defineProperty(obj, key, {
        configurable: true,
        enumerable: true,
        get() {
          bump(label);
          return g.call(this);
        },
      });
    }
  } catch {
    /* ignore */
  }
};

for (const k of [
  "devicePixelRatio",
  "innerWidth",
  "innerHeight",
  "outerWidth",
  "outerHeight",
  "screenX",
  "screenY",
  "screenLeft",
  "screenTop",
  "isSecureContext",
])
  wrapGet(window, k, "win." + k);
for (const k of [
  "width",
  "height",
  "availWidth",
  "availHeight",
  "availLeft",
  "availTop",
  "colorDepth",
  "pixelDepth",
])
  wrapGet(window.screen, k, "screen." + k);
for (const k of [
  "userAgent",
  "webdriver",
  "plugins",
  "languages",
  "hardwareConcurrency",
  "deviceMemory",
  "maxTouchPoints",
  "mimeTypes",
  "platform",
  "vendor",
])
  wrapGet(window.navigator, k, "nav." + k);

try {
  const od = window.Date.now.bind(window.Date);
  window.Date.now = function () {
    bump("Date.now");
    return od();
  };
} catch {
  /* ignore */
}
try {
  const om = window.Math.random.bind(window.Math);
  window.Math.random = function () {
    bump("Math.random");
    return om();
  };
} catch {
  /* ignore */
}
try {
  const oce = window.document.createElement.bind(window.document);
  window.document.createElement = function (tag, ...a) {
    bump("create." + String(tag).toLowerCase());
    return oce(tag, ...a);
  };
} catch {
  /* ignore */
}
try {
  const ost = window.setTimeout.bind(window);
  window.setTimeout = function (fn, ms, ...a) {
    bump("st." + String(ms));
    return ost(fn, ms, ...a);
  };
} catch {
  /* ignore */
}
try {
  const ojs = window.JSON.stringify.bind(window.JSON);
  window.JSON.stringify = function (v, ...a) {
    const s = ojs(v, ...a);
    if (
      s.startsWith("[9,") ||
      s.includes("browserinfo") ||
      s.includes("f.mt")
    )
      bump("json." + s.slice(0, 40));
    return s;
  };
} catch {
  /* ignore */
}
try {
  const proto = window.HTMLCanvasElement?.prototype;
  if (proto?.getContext) {
    const oget = proto.getContext;
    proto.getContext = function (type, ...a) {
      bump("getContext." + type);
      return oget.call(this, type, ...a);
    };
  }
} catch {
  /* ignore */
}

// mid-block (shipped default)
if (process.env.OPENCODE_BLOCK_MID_IFRAME !== "0") {
  // lightweight: remove 2nd iframe without src within 2.5s after first bsc
  let iframeN = 0;
  let bscSeen = false;
  const oce2 = window.document.createElement.bind(window.document);
  // already wrapped — chain
  const prevCreate = window.document.createElement;
  window.document.createElement = function (tag, ...rest) {
    const el = prevCreate.call(this, tag, ...rest);
    if (String(tag).toLowerCase() === "iframe") {
      iframeN++;
      if (bscSeen && iframeN >= 2 && iframeN < 4 && hostNow() - t0 < 2500) {
        el.__fpMid = true;
        const kill = () => {
          try {
            if (el.parentNode) el.parentNode.removeChild(el);
          } catch {
            /* ignore */
          }
        };
        setTimeout(kill, 0);
        setTimeout(kill, 5);
      }
    }
    return el;
  };
  try {
    const proto = window.HTMLIFrameElement?.prototype;
    const desc = proto && Object.getOwnPropertyDescriptor(proto, "src");
    if (desc?.set) {
      const os = desc.set;
      Object.defineProperty(proto, "src", {
        configurable: true,
        enumerable: true,
        get: desc.get,
        set(v) {
          if (/bscframe/i.test(String(v ?? ""))) bscSeen = true;
          return os.call(this, v);
        },
      });
    }
  } catch {
    /* ignore */
  }
}

// pad + timers + late layout like shipped mintBotguardToken
try {
  for (let i = 0; i < 4; i++) void window.devicePixelRatio;
  for (let i = 0; i < 3; i++) {
    void window.innerWidth;
    void window.innerHeight;
  }
  for (let i = 0; i < 2; i++) {
    void window.outerWidth;
    void window.outerHeight;
  }
  void window.screenX;
  void window.screenY;
  for (const bar of [
    "menubar",
    "toolbar",
    "locationbar",
    "personalbar",
    "scrollbars",
    "statusbar",
  ]) {
    void window[bar];
    void window[bar]?.visible;
  }
  void window.Date.now();
  void window.Date.now();
  void window.Date.now();
} catch {
  /* ignore */
}

try {
  window.setTimeout(() => {}, 16000);
  window.setTimeout(() => {}, 5500);
  window.setTimeout(() => {}, 30000);
  window.setTimeout(() => {}, 30000);
} catch {
  /* ignore */
}

const lateMs = Number(process.env.OPENCODE_MINT_LAYOUT_MS || 2510);
setTimeout(() => {
  try {
    const dpr = Number(window.devicePixelRatio) || WINDOW_METRICS.devicePixelRatio;
    const sw = Number(window.screen?.width) || SCREEN_PROPS.width;
    const sh = Number(window.screen?.height) || SCREEN_PROPS.height;
    const iw = Number(window.innerWidth) || WINDOW_METRICS.innerWidth;
    const ih = Number(window.innerHeight) || WINDOW_METRICS.innerHeight;
    const layout = [
      9,
      1,
      dpr,
      [null, sh * dpr, sw * dpr],
      [null, ih, iw],
      [1, 1, null, 1],
      [0, 0, 0],
    ];
    void window.devicePixelRatio;
    void window.innerWidth;
    void window.innerHeight;
    void window.outerWidth;
    void window.outerHeight;
    void window.navigator?.userAgent;
    window.JSON.stringify(layout);
    window.JSON.stringify(layout);
    window.JSON.stringify([
      0,
      "xK4gQc",
      2,
      "POST",
      0,
      "V1GM4b",
      2,
      "/v3/signin/_/AccountsSignInUi/browserinfo",
      0,
      "OWXEXe",
    ]);
    window.JSON.stringify([0, "IE0Oi", 2, "4", 0, "cESSm", 2, "f.mt", 0, "OWXEXe"]);
  } catch {
    /* ignore */
  }
}, lateMs);

window.eval(sess.pack.interpreter);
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

const nLog = [];
let fCalls = 0;
if (typeof bg.f === "function") {
  const of = bg.f.bind(bg);
  bg.f = function (...a) {
    bump("bg.f");
    if (typeof a[0] === "function") {
      const W = a[0];
      a[0] = function (q, n, ...rest) {
        nLog.push({
          t: hostNow() - t0,
          sample: Array.isArray(n)
            ? n.slice(0, 8).map((x) =>
                typeof x === "number" ? Math.round(x) : typeof x
              )
            : null,
        });
        bump("f.W", { nLen: Array.isArray(n) ? n.length : -1 });
        return W(q, n, ...rest);
      };
    }
    return of(...a);
  };
}

const empty = [() => {}, () => {}, () => {}, () => {}];
let asyncSnap = null;
const ret = bg.a(
  sess.pack.program,
  (s) => {
    if (typeof s === "function") asyncSnap = s;
  },
  true,
  undefined,
  () => {},
  [[], []],
  "",
  false,
  empty
);

// f×2 at a() like shipped
const callF = () => {
  if (fCalls >= 2 || typeof bg.f !== "function") return;
  try {
    bg.f(() => {});
    fCalls++;
  } catch {
    /* ignore */
  }
};
callF();
setTimeout(() => callF(), 1);

// dense snap after layout
let best = null;
const snapOnce = async (via) => {
  let tok = null;
  try {
    if (Array.isArray(ret) && typeof ret[0] === "function") {
      const s = ret[0](() => {});
      if (typeof s === "string" && s.startsWith("!")) tok = s;
    }
  } catch {
    /* ignore */
  }
  if (!tok && typeof asyncSnap === "function") {
    try {
      await new Promise((resolve) => {
        let d = false;
        const to = setTimeout(() => {
          if (!d) {
            d = true;
            resolve();
          }
        }, 40);
        asyncSnap((s) => {
          if (typeof s === "string" && s.startsWith("!")) tok = s;
          if (!d) {
            d = true;
            clearTimeout(to);
            resolve();
          }
        }, [null, null, null, null]);
      });
    } catch {
      /* ignore */
    }
  }
  if (!tok) return;
  const r = r52(tok);
  if (!r) return;
  const score =
    Math.abs((r.bodyLen || 0) - 36) +
    Math.abs((r.prev || 0) - 30) * 2 +
    (r.AAAA ? 0 : 40);
  if (!best || score < best._s)
    best = { tok, r, t: hostNow() - t0, via, _s: score };
};

await new Promise((r) => setTimeout(r, 2400));
for (let i = 0; i < 40; i++) {
  await snapOnce("dense");
  await new Promise((r) => setTimeout(r, 50));
}

let miRes = null;
if (best?.tok) {
  miRes = await mi(sess.jar, best.tok, sess.wiz, sess.pageUrl);
}

// chrome counts from chrome_body_ops.json
let chromeCounts = {};
try {
  chromeCounts = JSON.parse(
    readFileSync(S + "/chrome_body_ops.json", "utf8")
  ).counts;
} catch {
  /* ignore */
}

const delta = {};
const allKeys = new Set([
  ...Object.keys(counts),
  ...Object.keys(chromeCounts || {}),
]);
for (const k of allKeys) {
  const c = chromeCounts[k] || 0;
  const j = counts[k] || 0;
  if (c !== j) delta[k] = { chrome: c, jsdom: j, d: j - c };
}

const out = {
  best: best && {
    t: best.t,
    via: best.via,
    r52: best.r,
  },
  mi: miRes,
  nLog,
  fCalls,
  iframe: window.document.querySelectorAll("iframe").length,
  counts,
  chromeCounts,
  delta,
  timeline: timeline.slice(0, 80),
};
writeFileSync(S + "/jsdom_body_ops.json", JSON.stringify(out, null, 2));
console.log(
  JSON.stringify(
    {
      TL: miRes?.TL,
      uicd: miRes?.uicd,
      r52: best?.r,
      fCalls,
      nLog,
      iframe: out.iframe,
      delta,
    },
    null,
    2
  )
);
