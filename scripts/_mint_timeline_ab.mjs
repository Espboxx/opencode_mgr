/**
 * Mint timeline A/B: mirror chrome-devtools live reverse on jsdom.
 * Chrome evidence (this session): new Image + Image.src=/generate_204;
 * createElement tags iframe×2 canvas span a audio video (no createElement img);
 * Math.random×8 Date.now×3 grv×0; body residual still open.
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
  "C:/Users/93715/AppData/Local/Temp/grok-goal-9fa9d0f211cd/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
installProxy(resolveProxy());

function analyze(tok) {
  if (!tok?.startsWith("!")) return { err: "no bang", head: String(tok).slice(0, 40) };
  let b = tok.slice(1).replace(/-/g, "+").replace(/_/g, "/");
  while (b.length % 4) b += "=";
  const buf = Buffer.from(b, "base64");
  let r52 = null;
  for (let i = 85; i < 130 && i < buf.length - 8; i++) {
    if (buf[i] === 0x52) {
      r52 = {
        at: i,
        prev: buf.readUInt32BE(i - 4),
        next: buf[i + 1],
        bodyHex: buf
          .subarray(i + 5, Math.min(i + 40, buf.length))
          .toString("hex"),
        headHex: buf.subarray(0, 8).toString("hex"),
        midHex: buf.subarray(5, 48).toString("hex"),
      };
      break;
    }
  }
  return {
    len: tok.length,
    bytes: buf.length,
    hasAAAA: tok.includes("AAAA"),
    r52,
  };
}

const jar = new CookieJar();
const authUrl =
  OPENAUTH.authorizeBase + "tmt" + Math.random().toString(36).slice(2);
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
  /<script\b([^>]*)\bsrc\s*=\s*(["'])([^"']*)\2([^>]*)>\s*<\/script>/gi,
  (full, pre, q, src, post) => {
    const attrs = String(pre) + String(post);
    if (/\bid\s*=\s*["']base-js["']/i.test(attrs)) return full;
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
    } catch {}
}

// live headed chrome-devtools metrics
Object.defineProperty(w, "outerWidth", { configurable: true, get: () => 1540 });
Object.defineProperty(w, "outerHeight", { configurable: true, get: () => 1054 });
Object.defineProperty(w, "innerWidth", { configurable: true, get: () => 1525 });
Object.defineProperty(w, "innerHeight", { configurable: true, get: () => 904 });
try {
  Object.defineProperty(w.screen, "availHeight", {
    configurable: true,
    get: () => 1392,
  });
} catch {}

const timeline = [];
let dateNow = 0;
let perfNow = 0;
let grv = 0;
let mathR = 0;
const t0 = Date.now();
const mark = (ev, extra = {}) => {
  timeline.push({ t: Date.now() - t0, ev, ...extra });
};

const OD = w.Date.now.bind(w.Date);
w.Date.now = function now() {
  dateNow++;
  mark("Date.now", { n: dateNow });
  return OD();
};
try {
  const op = w.performance.now.bind(w.performance);
  w.performance.now = function now() {
    perfNow++;
    return op();
  };
} catch {}
try {
  const og = w.crypto.getRandomValues.bind(w.crypto);
  w.crypto.getRandomValues = function (a) {
    grv++;
    mark("grv", { n: grv, len: a?.length });
    return og(a);
  };
} catch {}
try {
  const mr = w.Math.random.bind(w.Math);
  w.Math.random = function random() {
    mathR++;
    mark("Math.random", { n: mathR });
    return mr();
  };
} catch {}

// Image constructor
try {
  const OrigImage = w.Image;
  const Wrapped = function Image(...a) {
    mark("new Image", {});
    const img = new OrigImage(...a);
    try {
      const desc = Object.getOwnPropertyDescriptor(
        w.HTMLImageElement.prototype,
        "src"
      );
      if (desc?.set) {
        Object.defineProperty(img, "src", {
          configurable: true,
          enumerable: true,
          set(v) {
            mark("Image.src", { v: String(v).slice(0, 80) });
            return desc.set.call(this, v);
          },
          get() {
            return desc.get.call(this);
          },
        });
      }
    } catch {}
    const osa = img.setAttribute?.bind(img);
    if (osa) {
      img.setAttribute = function (n, v) {
        if (String(n).toLowerCase() === "src")
          mark("Image.setAttribute.src", { v: String(v).slice(0, 80) });
        return osa(n, v);
      };
    }
    return img;
  };
  Wrapped.prototype = OrigImage.prototype;
  w.Image = Wrapped;
} catch (e) {
  mark("Image_wrap_err", { e: String(e) });
}

const origCE = w.document.createElement.bind(w.document);
w.document.createElement = function createElement(tag, ...rest) {
  const t = String(tag).toLowerCase();
  mark("createElement", { tag: t, mathR, dateNow, perfNow });
  const el = origCE(tag, ...rest);
  if (t === "iframe") {
    try {
      const osa = el.setAttribute.bind(el);
      el.setAttribute = function (n, v) {
        if (String(n).toLowerCase() === "src")
          mark("iframe.setAttribute.src", { v: String(v).slice(0, 80) });
        return osa(n, v);
      };
    } catch {}
    try {
      const d = Object.getOwnPropertyDescriptor(
        w.HTMLIFrameElement.prototype,
        "src"
      );
      if (d?.set) {
        Object.defineProperty(el, "src", {
          configurable: true,
          set(v) {
            mark("iframe.src", { v: String(v).slice(0, 80) });
            return d.set.call(this, v);
          },
          get() {
            return d.get.call(this);
          },
        });
      }
    } catch {}
  }
  if (t === "img") {
    try {
      const osa = el.setAttribute.bind(el);
      el.setAttribute = function (n, v) {
        if (String(n).toLowerCase() === "src")
          mark("img.setAttribute.src", { v: String(v).slice(0, 80) });
        return osa(n, v);
      };
    } catch {}
    try {
      const d = Object.getOwnPropertyDescriptor(
        w.HTMLImageElement.prototype,
        "src"
      );
      if (d?.set) {
        Object.defineProperty(el, "src", {
          configurable: true,
          set(v) {
            mark("img.src", { v: String(v).slice(0, 80) });
            return d.set.call(this, v);
          },
          get() {
            return d.get.call(this);
          },
        });
      }
    } catch {}
  }
  if (t === "canvas") {
    try {
      const ogc = el.getContext.bind(el);
      el.getContext = function (type, ...a) {
        mark("getContext", { type });
        return ogc(type, ...a);
      };
    } catch {}
  }
  return el;
};

// reset after install
dateNow = 0;
perfNow = 0;
grv = 0;
mathR = 0;
timeline.length = 0;

w.eval(pack.interpreter);
const bg = w.botguard;
let el = w.document.querySelector("#identifierId");
if (!el) {
  el = origCE("input");
  el.id = "identifierId";
  el.type = "text";
  w.document.body.appendChild(el);
}
el.value = acc.email;
el.setAttribute("data-initial-value", acc.email);

// reset again after setup (setup may have created elements)
dateNow = 0;
perfNow = 0;
grv = 0;
mathR = 0;
timeline.length = 0;

const emptyFns = [() => {}, () => {}, () => {}, () => {}];
const jTok = await new Promise((resolve) => {
  const t = setTimeout(() => resolve(null), 16000);
  let snap = null;
  try {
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
  } catch (e) {
    clearTimeout(t);
    return resolve("ERR:" + e.message);
  }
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
  }, 5500);
});

const a = analyze(jTok);
const p = buildMi613eParams({ email: acc.email, bgToken: jTok, wiz });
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
const mi = { status: res.status, ...assertMiAcceptsToken(await res.text()) };

const evCounts = {};
for (const e of timeline) evCounts[e.ev] = (evCounts[e.ev] || 0) + 1;
const createTags = {};
for (const e of timeline) {
  if (e.ev === "createElement")
    createTags[e.tag] = (createTags[e.tag] || 0) + 1;
}

// chrome-devtools live timeline this session
const chromeLive = {
  createElement: 7,
  createTags: {
    iframe: 2,
    canvas: 1,
    span: 1,
    a: 1,
    audio: 1,
    video: 1,
  },
  "new Image": 1,
  "Image.src": 1,
  Math_random: 8,
  Date_now: 3,
  grv: 0,
  getContext: 2,
  note: "chrome uses new Image NOT createElement(img); generate_204 via Image.src",
};

const out = {
  source: "jsdom mint timeline mirror of chrome-devtools reverse",
  programHead: pack.program.slice(0, 48),
  programLen: pack.program.length,
  mi,
  tok: a,
  counts: { dateNow, perfNow, grv, mathR },
  evCounts,
  createTags,
  timeline: timeline.slice(0, 100),
  chromeLive,
  deltas: {
    hasCreateElementImg: !!createTags.img,
    hasNewImage: (evCounts["new Image"] || 0) > 0,
    hasImageSrc: (evCounts["Image.src"] || 0) > 0,
    iframeN: createTags.iframe || 0,
    chromeIframeN: 2,
    mathR: { chrome: 8, jsdom: mathR },
    dateNow: { chrome: 3, jsdom: dateNow },
  },
};

writeFileSync(S + "/mint_timeline_ab.json", JSON.stringify(out, null, 2));
console.log(
  JSON.stringify(
    {
      TL: mi.TL,
      uicd: mi.uicd,
      counts: out.counts,
      evCounts,
      createTags,
      deltas: out.deltas,
      r52: a.r52,
      timelineHead: timeline.slice(0, 25),
    },
    null,
    2
  )
);
