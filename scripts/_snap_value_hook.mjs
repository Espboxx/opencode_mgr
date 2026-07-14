/**
 * Hook offsetWidth/gBCR/getParameter/navigator during asyncSnap only.
 * Compare chrome vs jsdom values BG actually reads (not post-create probe).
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
  process.env.OPENCODE_SCRATCH ||
  "C:/Users/93715/AppData/Local/Temp/grok-goal-449fced5b757/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
installProxy(resolveProxy());
process.env.OPENCODE_BSC_LOAD_MS = "140";
process.env.OPENCODE_BLOCK_MID_IFRAME = "1";
process.env.OPENCODE_MINT_LAYOUT_EMIT = "0";
process.env.OPENCODE_MINT_HOST_PAD = "0";
process.env.OPENCODE_MINT_TIMER_PAD = "0";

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

const jar = new CookieJar();
const auth =
  OPENAUTH.authorizeBase + "vh" + Math.random().toString(36).slice(2);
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
const pack = extractBotguardPack(html);
const wiz = extractWizContext(html, pageUrl);

const browser = await puppeteer.launch({
  headless: "new",
  args: [
    "--disable-blink-features=AutomationControlled",
    "--proxy-server=http://127.0.0.1:7897",
  ],
});
let chromeOut = null;
try {
  const page = await browser.newPage();
  await page.setUserAgent(CHROME_UA);
  await page.setViewport({ width: 1525, height: 904, deviceScaleFactor: 1.5 });
  const aurl =
    OPENAUTH.authorizeBase + "vhc" + Math.random().toString(36).slice(2);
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
    await new Promise((res) => setTimeout(res, 300));
  }

  chromeOut = await page.evaluate(
    async (interp, program, email) => {
      const t0 = Date.now();
      let inSnap = false;
      const hits = [];
      const log = (k, extra) => {
        if (!inSnap || hits.length > 200) return;
        hits.push({ t: Date.now() - t0, k, ...(extra || {}) });
      };

      // Hook Element dimensions
      for (const [proto, names] of [
        [Element.prototype, ["offsetWidth", "offsetHeight", "clientWidth", "clientHeight"]],
        [HTMLElement.prototype, ["offsetWidth", "offsetHeight"]],
      ]) {
        for (const name of names) {
          try {
            let p = proto;
            let d = Object.getOwnPropertyDescriptor(p, name);
            while (!d && p) {
              p = Object.getPrototypeOf(p);
              d = p && Object.getOwnPropertyDescriptor(p, name);
            }
            if (!d?.get) continue;
            const g = d.get;
            Object.defineProperty(proto, name, {
              configurable: true,
              enumerable: true,
              get: function () {
                const v = g.call(this);
                if (inSnap) {
                  log("dim." + name, {
                    tag: String(this.tagName || "").toLowerCase(),
                    text: String(this.textContent || "").slice(0, 12),
                    code: (this.textContent || "").codePointAt?.(0),
                    connected: this.isConnected,
                    v,
                  });
                }
                return v;
              },
            });
          } catch {
            /* ignore */
          }
        }
      }
      try {
        const og = Element.prototype.getBoundingClientRect;
        Element.prototype.getBoundingClientRect = function () {
          const r = og.call(this);
          if (inSnap) {
            log("gBCR", {
              tag: String(this.tagName || "").toLowerCase(),
              text: String(this.textContent || "").slice(0, 12),
              code: (this.textContent || "").codePointAt?.(0),
              connected: this.isConnected,
              w: r.width,
              h: r.height,
            });
          }
          return r;
        };
      } catch {
        /* ignore */
      }

      try {
        const og = HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext = function (type, ...a) {
          const ctx = og.call(this, type, ...a);
          if (inSnap) log("getContext." + type, { w: this.width, h: this.height });
          if (ctx && String(type).includes("webgl") && !ctx.__vh) {
            ctx.__vh = true;
            const op = ctx.getParameter?.bind(ctx);
            if (op) {
              ctx.getParameter = function (p) {
                const v = op(p);
                if (inSnap) {
                  log("gl.param", {
                    p,
                    v:
                      v == null
                        ? null
                        : typeof v === "string"
                          ? v.slice(0, 80)
                          : typeof v === "number"
                            ? v
                            : ArrayBuffer.isView(v) || Array.isArray(v)
                              ? [...v].slice(0, 6)
                              : typeof v,
                  });
                }
                return v;
              };
            }
          }
          return ctx;
        };
      } catch {
        /* ignore */
      }

      for (const [obj, keys, pref] of [
        [
          window,
          [
            "devicePixelRatio",
            "innerWidth",
            "innerHeight",
            "outerWidth",
            "outerHeight",
            "isSecureContext",
            "screenX",
            "screenY",
          ],
          "win.",
        ],
        [
          screen,
          [
            "width",
            "height",
            "colorDepth",
            "pixelDepth",
            "availWidth",
            "availHeight",
            "availLeft",
            "availTop",
          ],
          "screen.",
        ],
        [
          navigator,
          [
            "userAgent",
            "languages",
            "language",
            "deviceMemory",
            "hardwareConcurrency",
            "plugins",
            "webdriver",
            "maxTouchPoints",
          ],
          "nav.",
        ],
      ]) {
        for (const k of keys) {
          try {
            let p = obj;
            let d = Object.getOwnPropertyDescriptor(p, k);
            while (!d && p) {
              p = Object.getPrototypeOf(p);
              d = p && Object.getOwnPropertyDescriptor(p, k);
            }
            if (!d?.get) continue;
            const g = d.get;
            Object.defineProperty(obj, k, {
              configurable: true,
              enumerable: true,
              get() {
                const v = g.call(this);
                if (inSnap) {
                  log(pref + k, {
                    v:
                      v && typeof v === "object"
                        ? v.length != null
                          ? { length: v.length }
                          : String(v).slice(0, 40)
                        : v,
                  });
                }
                return v;
              },
            });
          } catch {
            /* ignore */
          }
        }
      }

      if (!window.botguard?.a) eval(interp);
      const bg = window.botguard;
      const el = document.querySelector("#identifierId");
      if (el) {
        el.value = email;
        el.setAttribute("data-initial-value", email);
      }
      try {
        bg.f(() => {});
        bg.f(() => {});
      } catch {
        /* ignore */
      }
      let asyncSnap = null;
      bg.a(
        program,
        (s) => {
          if (typeof s === "function") asyncSnap = s;
        },
        true,
        undefined,
        () => {},
        [[], []],
        "",
        false,
        [() => {}, () => {}, () => {}, () => {}]
      );
      await new Promise((res) => setTimeout(res, 140));
      let tok = null;
      if (typeof asyncSnap === "function") {
        await new Promise((resolve) => {
          const to = setTimeout(resolve, 500);
          try {
            inSnap = true;
            asyncSnap((s) => {
              if (typeof s === "string" && s.startsWith("!")) tok = s;
              inSnap = false;
              clearTimeout(to);
              resolve();
            }, [null, null, null, null]);
          } catch {
            inSnap = false;
            clearTimeout(to);
            resolve();
          }
        });
      }
      return { tok, hits, t: Date.now() - t0 };
    },
    pack.interpreter,
    pack.program,
    acc.email
  );
} finally {
  await browser.close().catch(() => {});
}

// jsdom
let htmlOpt = html.replace(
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
  url: pageUrl,
  userAgent: CHROME_UA,
  html: htmlOpt,
});
for (const part of (jar.header(pageUrl) || "").split(";")) {
  const t = part.trim();
  if (t)
    try {
      window.document.cookie = t + "; path=/";
    } catch {
      /* ignore */
    }
}

const t0 = Date.now();
let inSnap = false;
const hits = [];
const log = (k, extra) => {
  if (!inSnap || hits.length > 200) return;
  hits.push({ t: Date.now() - t0, k, ...(extra || {}) });
};

// Hook dims on protos after env install
for (const proto of [
  window.Element?.prototype,
  window.HTMLElement?.prototype,
  window.HTMLSpanElement?.prototype,
].filter(Boolean)) {
  for (const name of [
    "offsetWidth",
    "offsetHeight",
    "clientWidth",
    "clientHeight",
  ]) {
    try {
      let p = proto;
      let d = Object.getOwnPropertyDescriptor(p, name);
      while (!d && p) {
        p = Object.getPrototypeOf(p);
        d = p && Object.getOwnPropertyDescriptor(p, name);
      }
      if (!d?.get) continue;
      const g = d.get;
      Object.defineProperty(proto, name, {
        configurable: true,
        enumerable: true,
        get: function () {
          const v = g.call(this);
          if (inSnap) {
            log("dim." + name, {
              tag: String(this.tagName || "").toLowerCase(),
              text: String(this.textContent || "").slice(0, 12),
              code: (this.textContent || "").codePointAt?.(0),
              connected: this.isConnected,
              v,
            });
          }
          return v;
        },
      });
    } catch {
      /* ignore */
    }
  }
}
try {
  const og = window.Element.prototype.getBoundingClientRect;
  window.Element.prototype.getBoundingClientRect = function () {
    const r = og.call(this);
    if (inSnap) {
      log("gBCR", {
        tag: String(this.tagName || "").toLowerCase(),
        text: String(this.textContent || "").slice(0, 12),
        code: (this.textContent || "").codePointAt?.(0),
        connected: this.isConnected,
        w: r.width,
        h: r.height,
      });
    }
    return r;
  };
} catch {
  /* ignore */
}

try {
  const og = window.HTMLCanvasElement.prototype.getContext;
  window.HTMLCanvasElement.prototype.getContext = function (type, ...a) {
    const ctx = og.call(this, type, ...a);
    if (inSnap) log("getContext." + type, { w: this.width, h: this.height });
    if (ctx && String(type).includes("webgl") && !ctx.__vh) {
      ctx.__vh = true;
      const op = ctx.getParameter?.bind(ctx);
      if (op) {
        ctx.getParameter = function (p) {
          const v = op(p);
          if (inSnap) {
            log("gl.param", {
              p,
              v:
                v == null
                  ? null
                  : typeof v === "string"
                    ? v.slice(0, 80)
                    : typeof v === "number"
                      ? v
                      : ArrayBuffer.isView?.(v) || Array.isArray(v)
                        ? [...v].slice(0, 6)
                        : typeof v,
            });
          }
          return v;
        };
      }
    }
    return ctx;
  };
} catch {
  /* ignore */
}

for (const [obj, keys, pref] of [
  [
    window,
    [
      "devicePixelRatio",
      "innerWidth",
      "innerHeight",
      "outerWidth",
      "outerHeight",
      "isSecureContext",
      "screenX",
      "screenY",
    ],
    "win.",
  ],
  [
    window.screen,
    [
      "width",
      "height",
      "colorDepth",
      "pixelDepth",
      "availWidth",
      "availHeight",
      "availLeft",
      "availTop",
    ],
    "screen.",
  ],
  [
    window.navigator,
    [
      "userAgent",
      "languages",
      "language",
      "deviceMemory",
      "hardwareConcurrency",
      "plugins",
      "webdriver",
      "maxTouchPoints",
    ],
    "nav.",
  ],
]) {
  for (const k of keys) {
    try {
      let p = obj;
      let d = Object.getOwnPropertyDescriptor(p, k);
      while (!d && p) {
        p = Object.getPrototypeOf(p);
        d = p && Object.getOwnPropertyDescriptor(p, k);
      }
      if (!d?.get) continue;
      const g = d.get;
      Object.defineProperty(obj, k, {
        configurable: true,
        enumerable: true,
        get() {
          const v = g.call(this);
          if (inSnap) {
            log(pref + k, {
              v:
                v && typeof v === "object"
                  ? v.length != null
                    ? { length: v.length }
                    : String(v).slice(0, 40)
                  : v,
            });
          }
          return v;
        },
      });
    } catch {
      /* ignore */
    }
  }
}

window.eval(pack.interpreter);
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

let fCalls = 0;
const callF = () => {
  if (fCalls >= 2 || typeof bg.f !== "function") return;
  try {
    bg.f(() => {});
    fCalls++;
  } catch {
    /* ignore */
  }
};
let polls = 0;
const pollF = () => {
  polls++;
  if (typeof bg.f === "function") {
    callF();
    setTimeout(callF, 1);
    return;
  }
  if (polls < 50) setTimeout(pollF, 0);
};
Promise.resolve().then(pollF);

let asyncSnap = null;
bg.a(
  pack.program,
  (s) => {
    if (typeof s === "function") asyncSnap = s;
  },
  true,
  undefined,
  () => {},
  [[], []],
  "",
  false,
  [() => {}, () => {}, () => {}, () => {}]
);

await new Promise((res) => setTimeout(res, 200));
let jTok = null;
if (typeof asyncSnap === "function") {
  await new Promise((resolve) => {
    const to = setTimeout(resolve, 800);
    try {
      inSnap = true;
      asyncSnap((s) => {
        if (typeof s === "string" && s.startsWith("!")) jTok = s;
        inSnap = false;
        clearTimeout(to);
        resolve();
      }, [null, null, null, null]);
    } catch {
      inSnap = false;
      clearTimeout(to);
      resolve();
    }
  });
}

const cTok = chromeOut?.tok;
const summarize = (h) => {
  const dims = h.filter((x) => String(x.k).startsWith("dim.") || x.k === "gBCR");
  const nav = h.filter(
    (x) =>
      String(x.k).startsWith("nav.") ||
      String(x.k).startsWith("win.") ||
      String(x.k).startsWith("screen.")
  );
  const gl = h.filter((x) => String(x.k).startsWith("gl") || String(x.k).startsWith("getContext"));
  return { dims, nav, gl, n: h.length };
};

const out = {
  chrome: {
    mi: cTok ? await mi(jar, cTok, wiz, pageUrl) : null,
    r52: r52(cTok),
    ...summarize(chromeOut?.hits || []),
    hits: chromeOut?.hits,
  },
  jsdom: {
    mi: jTok ? await mi(jar, jTok, wiz, pageUrl) : null,
    r52: r52(jTok),
    ...summarize(hits),
    hits,
    fCalls,
  },
};

// value diffs on dim/gBCR
const keyOf = (x) =>
  `${x.k}|${x.tag || ""}|${x.code || ""}|${x.text || ""}|c=${x.connected}`;
const cMap = new Map();
for (const x of out.chrome.dims || []) {
  cMap.set(keyOf(x), x);
}
const diffs = [];
for (const x of out.jsdom.dims || []) {
  const k = keyOf(x);
  const c = cMap.get(k);
  if (!c) {
    diffs.push({ kind: "jsdomOnly", j: x });
    continue;
  }
  const cv = c.v ?? c.w;
  const jv = x.v ?? x.w;
  if (JSON.stringify(cv) !== JSON.stringify(jv)) {
    diffs.push({ kind: "val", k, chrome: c, jsdom: x });
  }
}

out.diffs = diffs.slice(0, 40);
writeFileSync(S + "/snap_value_hook.json", JSON.stringify(out, null, 2));
console.log(
  JSON.stringify(
    {
      chrome: {
        TL: out.chrome.mi?.TL,
        r52: out.chrome.r52 && {
          bodyLen: out.chrome.r52.bodyLen,
          prev: out.chrome.r52.prev,
          AAAA: out.chrome.r52.AAAA,
        },
        hitsN: out.chrome.n,
        dims: out.chrome.dims?.slice(0, 20),
        nav: out.chrome.nav,
        gl: out.chrome.gl?.slice(0, 10),
      },
      jsdom: {
        TL: out.jsdom.mi?.TL,
        r52: out.jsdom.r52 && {
          bodyLen: out.jsdom.r52.bodyLen,
          prev: out.jsdom.r52.prev,
          AAAA: out.jsdom.r52.AAAA,
        },
        hitsN: out.jsdom.n,
        dims: out.jsdom.dims?.slice(0, 20),
        nav: out.jsdom.nav,
        gl: out.jsdom.gl?.slice(0, 10),
      },
      diffs: out.diffs,
    },
    null,
    2
  )
);
