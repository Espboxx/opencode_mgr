/**
 * Mirror chrome-devtools live mint instrumentation on jsdom.
 * Evidence-only: no env patch. Compare host API hit counts + token shape.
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
          .subarray(i + 5, Math.min(i + 64, buf.length))
          .toString("hex"),
        midHex: buf.subarray(5, 48).toString("hex"),
        headHex: buf.subarray(0, 16).toString("hex"),
      };
      break;
    }
  }
  return {
    len: tok.length,
    bytes: buf.length,
    hasAAAA: tok.includes("AAAA"),
    r52,
    sizeLike: {
      b0: buf[0],
      b1: buf[1],
      b2: buf[2],
      b3: buf[3],
      b4: buf[4],
    },
  };
}

const jar = new CookieJar();
const authUrl =
  OPENAUTH.authorizeBase + "tbr" + Math.random().toString(36).slice(2);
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

// live chrome-devtools outer from reverse session: 1540x1054 / 1525x904
Object.defineProperty(w, "outerWidth", {
  configurable: true,
  get: () => 1540,
});
Object.defineProperty(w, "outerHeight", {
  configurable: true,
  get: () => 1054,
});
Object.defineProperty(w, "innerWidth", {
  configurable: true,
  get: () => 1525,
});
Object.defineProperty(w, "innerHeight", {
  configurable: true,
  get: () => 904,
});
try {
  Object.defineProperty(w.screen, "availHeight", {
    configurable: true,
    get: () => 1392,
  });
} catch {}

const hits = Object.create(null);
const touch = (n) => {
  hits[n] = (hits[n] || 0) + 1;
};
const createTags = {};
const glParams = [];

const OD = w.Date.now.bind(w.Date);
w.Date.now = function now() {
  touch("Date.now");
  return OD();
};
try {
  const op = w.performance.now.bind(w.performance);
  w.performance.now = function now() {
    touch("performance.now");
    return op();
  };
} catch {}
try {
  const og = w.crypto.getRandomValues.bind(w.crypto);
  w.crypto.getRandomValues = function (a) {
    touch("crypto.getRandomValues");
    return og(a);
  };
} catch {}
try {
  const mr = w.Math.random.bind(w.Math);
  w.Math.random = function random() {
    touch("Math.random");
    return mr();
  };
} catch {}
try {
  const oge = w.performance.getEntriesByType?.bind(w.performance);
  if (oge) {
    w.performance.getEntriesByType = function getEntriesByType(t) {
      touch("perf.getEntriesByType");
      return oge(t);
    };
  }
} catch {}
try {
  const ogid = w.document.getElementById.bind(w.document);
  w.document.getElementById = function getElementById(id) {
    touch("document.getElementById");
    return ogid(id);
  };
} catch {}

const origCE = w.document.createElement.bind(w.document);
w.document.createElement = function createElement(tag, ...rest) {
  touch("document.createElement");
  createTags[tag] = (createTags[tag] || 0) + 1;
  const el = origCE(tag, ...rest);
  if (String(tag).toLowerCase() === "canvas") {
    const og = el.getContext?.bind(el);
    if (og) {
      el.getContext = function getContext(type, ...a) {
        touch("canvas.getContext:" + type);
        const ctx = og(type, ...a);
        if (ctx && /webgl/i.test(String(type))) {
          const ogp = ctx.getParameter?.bind(ctx);
          if (ogp) {
            ctx.getParameter = function getParameter(p) {
              touch("gl.getParameter");
              const v = ogp(p);
              if (glParams.length < 20)
                glParams.push({ p, v: String(v).slice(0, 120) });
              return v;
            };
          }
          const oex = ctx.getExtension?.bind(ctx);
          if (oex) {
            ctx.getExtension = function getExtension(n) {
              touch("gl.getExtension:" + n);
              return oex(n);
            };
          }
        }
        return ctx;
      };
    }
  }
  return el;
};

for (const k of [
  "outerWidth",
  "outerHeight",
  "innerWidth",
  "innerHeight",
  "devicePixelRatio",
]) {
  try {
    const d = Object.getOwnPropertyDescriptor(w, k);
    if (d?.get) {
      const g = d.get.bind(w);
      Object.defineProperty(w, k, {
        configurable: true,
        get() {
          touch(k);
          return g();
        },
      });
    }
  } catch {}
}

w.eval(pack.interpreter);
const bg = w.botguard;
let el = w.document.querySelector("#identifierId");
if (!el) {
  el = w.document.createElement("input");
  el.id = "identifierId";
  el.type = "text";
  w.document.body.appendChild(el);
}
el.value = acc.email;
el.setAttribute("data-initial-value", acc.email);

for (const k of Object.keys(hits)) delete hits[k];
for (const k of Object.keys(createTags)) delete createTags[k];
glParams.length = 0;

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

const hitList = Object.entries(hits).sort((x, y) => y[1] - x[1]);

// From chrome-devtools evaluate this session (cold mint instrumented)
const chromeLiveHits = {
  "document.createElement": 14,
  "Math.random": 5,
  "Date.now": 3,
  "document.getElementById": 3,
  "gl.getExtension:WEBGL_debug_renderer_info": 2,
  "gl.getParameter": 2,
  devicePixelRatio: 1,
  "canvas.getContext:webgl": 1,
  "canvas.getContext:experimental-webgl": 1,
  "perf.getEntriesByType": 1,
  outerWidth: 1,
  outerHeight: 1,
  innerWidth: 1,
  innerHeight: 1,
  "performance.now": 0,
  "crypto.getRandomValues": 0,
};

const hitDelta = {};
for (const [k, v] of Object.entries(chromeLiveHits)) {
  const jv = hits[k] || 0;
  if (jv !== v) hitDelta[k] = { chrome: v, jsdom: jv };
}
for (const [k, v] of hitList) {
  if (!(k in chromeLiveHits)) hitDelta["EXTRA_" + k] = { chrome: 0, jsdom: v };
}

const out = {
  source: "jsdom instrumented mirror of chrome-devtools live reverse",
  programHead: pack.program.slice(0, 48),
  programLen: pack.program.length,
  mi,
  tok: a,
  hitList,
  createTags,
  glParams,
  outer: [w.outerWidth, w.outerHeight, w.innerWidth, w.innerHeight],
  chromeLiveHits,
  hitDelta,
  chromeLiveCreateTags: {
    iframe: 2,
    canvas: 1,
    span: 1,
    a: 1,
    audio: 1,
    video: 1,
  },
};

writeFileSync(S + "/browser_reverse_hits_ab.json", JSON.stringify(out, null, 2));
console.log(
  JSON.stringify(
    {
      TL: mi.TL,
      uicd: mi.uicd,
      hits: hitList,
      createTags,
      glParams,
      r52: a.r52 && {
        next: a.r52.next,
        prev: a.r52.prev,
        body: a.r52.bodyHex?.slice(0, 40),
      },
      sizeLike: a.sizeLike,
      hitDelta,
    },
    null,
    2
  )
);
