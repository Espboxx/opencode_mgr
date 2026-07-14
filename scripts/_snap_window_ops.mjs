/**
 * Capture host ops ONLY during asyncSnap (chrome_body_ops: canvas@3045).
 * Compare chrome cold vs jsdom shipped-like path on same session program.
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
process.env.OPENCODE_BSC_LOAD_MS = "140";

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
  OPENAUTH.authorizeBase + "sw" + Math.random().toString(36).slice(2);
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

// ---------- chrome ----------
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
    OPENAUTH.authorizeBase + "swc" + Math.random().toString(36).slice(2);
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

  chromeOut = await page.evaluate(
    async (interp, program, email) => {
      const hostNow = Date.now.bind(Date);
      const t0 = hostNow();
      let inSnap = false;
      const snapOps = [];
      const allOps = [];
      const log = (k, extra) => {
        const e = { t: hostNow() - t0, k, inSnap, ...(extra || {}) };
        if (inSnap && snapOps.length < 200) snapOps.push(e);
        if (allOps.length < 300) allOps.push(e);
      };

      const wrapGet = (obj, key, label) => {
        try {
          let p = obj;
          let d = Object.getOwnPropertyDescriptor(p, key);
          while (!d && p) {
            p = Object.getPrototypeOf(p);
            d = p && Object.getOwnPropertyDescriptor(p, key);
          }
          if (!d?.get) return;
          const g = d.get;
          Object.defineProperty(obj, key, {
            configurable: true,
            enumerable: true,
            get() {
              log(label);
              return g.call(this);
            },
          });
        } catch {}
      };
      for (const k of [
        "devicePixelRatio",
        "innerWidth",
        "innerHeight",
        "outerWidth",
        "outerHeight",
        "isSecureContext",
      ])
        wrapGet(window, k, "win." + k);
      for (const k of ["width", "height", "colorDepth", "pixelDepth"])
        wrapGet(screen, k, "screen." + k);
      for (const k of [
        "userAgent",
        "webdriver",
        "plugins",
        "languages",
        "deviceMemory",
        "hardwareConcurrency",
        "maxTouchPoints",
      ])
        wrapGet(navigator, k, "nav." + k);

      try {
        const oce = document.createElement.bind(document);
        document.createElement = function (tag, ...a) {
          log("create." + String(tag).toLowerCase());
          return oce(tag, ...a);
        };
      } catch {}
      try {
        const og = HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext = function (type, ...a) {
          log("getContext." + type, { w: this.width, h: this.height });
          const ctx = og.call(this, type, ...a);
          if (ctx && !ctx.__sl) {
            ctx.__sl = true;
            if (ctx.getParameter) {
              const op = ctx.getParameter.bind(ctx);
              ctx.getParameter = function (p) {
                const v = op(p);
                log("gl.getParameter", {
                  p,
                  v:
                    v == null
                      ? null
                      : typeof v === "string"
                        ? v.slice(0, 60)
                        : typeof v,
                });
                return v;
              };
            }
            if (ctx.getExtension) {
              const oe = ctx.getExtension.bind(ctx);
              ctx.getExtension = function (n) {
                log("gl.getExtension", { n: String(n) });
                return oe(n);
              };
            }
            if (ctx.getImageData) {
              const oi = ctx.getImageData.bind(ctx);
              ctx.getImageData = function (...x) {
                log("2d.getImageData");
                return oi(...x);
              };
            }
          }
          return ctx;
        };
      } catch {}
      try {
        const ojs = JSON.stringify.bind(JSON);
        JSON.stringify = function (v, ...a) {
          const s = ojs(v, ...a);
          if (s.startsWith("[9,") || s.includes("browserinfo") || s.includes("f.mt"))
            log("json", { head: s.slice(0, 50) });
          return s;
        };
      } catch {}

      if (!window.botguard?.a) eval(interp);
      const bg = window.botguard;
      const nLog = [];
      if (typeof bg.f === "function") {
        const of = bg.f.bind(bg);
        bg.f = function (...a) {
          log("bg.f");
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
              log("f.W", { nLen: Array.isArray(n) ? n.length : -1 });
              return W(q, n, ...rest);
            };
          }
          return of(...a);
        };
      }
      const el = document.querySelector("#identifierId");
      if (el) {
        el.value = email;
        el.setAttribute("data-initial-value", email);
      }
      try {
        if (typeof bg.f === "function") bg.f(() => {});
      } catch {}

      const empty = [() => {}, () => {}, () => {}, () => {}];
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
          empty
        );
        setTimeout(() => {
          if (typeof snap === "function") {
            inSnap = true;
            log("SNAP_BEGIN");
            snap(
              (t2) => {
                log("SNAP_END");
                inSnap = false;
                clearTimeout(t);
                resolve(String(t2));
              },
              [null, null, null, null]
            );
          } else {
            clearTimeout(t);
            resolve(null);
          }
        }, 3200);
      });

      const snapCounts = {};
      for (const e of snapOps) snapCounts[e.k] = (snapCounts[e.k] || 0) + 1;

      return {
        tok,
        nLog,
        snapOps: snapOps.slice(0, 120),
        snapCounts,
        iframe: document.querySelectorAll("iframe").length,
      };
    },
    pack.interpreter,
    pack.program,
    acc.email
  );
} finally {
  await browser.close().catch(() => {});
}

// ---------- jsdom ----------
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

const hostNow = Date.now.bind(Date);
const t0 = hostNow();
let inSnap = false;
const snapOps = [];
const log = (k, extra) => {
  const e = { t: hostNow() - t0, k, inSnap, ...(extra || {}) };
  if (inSnap && snapOps.length < 200) snapOps.push(e);
};

// Prevent mid iframe CREATE (not just kill) — chrome never creates it
let iframeN = 0;
let bscSeen = false;
const oce = window.document.createElement.bind(window.document);
window.document.createElement = function (tag, ...rest) {
  const tn = String(tag).toLowerCase();
  if (tn === "iframe") {
    iframeN++;
    // After bsc, block early mid (chrome: only bsc + late snap iframe)
    if (
      bscSeen &&
      iframeN >= 2 &&
      hostNow() - t0 < 2500 &&
      process.env.OPENCODE_BLOCK_MID_IFRAME !== "0"
    ) {
      log("create.iframe.BLOCKED");
      // Return detached inert iframe that never loads
      const el = oce.call(this, "iframe");
      el.__fpMidBlocked = true;
      try {
        Object.defineProperty(el, "src", {
          configurable: true,
          set() {},
          get() {
            return "";
          },
        });
      } catch {
        /* ignore */
      }
      // swallow append
      const oa = el.append?.bind?.(el);
      const parentProto = window.Node?.prototype;
      return el;
    }
  }
  log("create." + tn);
  return oce(tag, ...rest);
};
// Block appendChild of mid iframes
try {
  const ap = window.Node.prototype.appendChild;
  window.Node.prototype.appendChild = function (child) {
    if (child?.__fpMidBlocked) {
      log("append.iframe.BLOCKED");
      return child;
    }
    return ap.call(this, child);
  };
} catch {
  /* ignore */
}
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
        if (this.__fpMidBlocked) return;
        return os.call(this, v);
      },
    });
  }
} catch {
  /* ignore */
}

try {
  const og = window.HTMLCanvasElement.prototype.getContext;
  window.HTMLCanvasElement.prototype.getContext = function (type, ...a) {
    log("getContext." + type, { w: this.width, h: this.height });
    const ctx = og.call(this, type, ...a);
    if (ctx && !ctx.__sl) {
      ctx.__sl = true;
      if (ctx.getParameter) {
        const op = ctx.getParameter.bind(ctx);
        ctx.getParameter = function (p) {
          const v = op(p);
          log("gl.getParameter", {
            p,
            v:
              v == null
                ? null
                : typeof v === "string"
                  ? v.slice(0, 60)
                  : typeof v,
          });
          return v;
        };
      }
      if (ctx.getExtension) {
        const oe = ctx.getExtension.bind(ctx);
        ctx.getExtension = function (n) {
          log("gl.getExtension", { n: String(n) });
          return oe(n);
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
    ],
    "win.",
  ],
  [window.screen, ["width", "height", "colorDepth", "pixelDepth"], "screen."],
  [
    window.navigator,
    [
      "userAgent",
      "webdriver",
      "plugins",
      "languages",
      "deviceMemory",
      "hardwareConcurrency",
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
          log(pref + k);
          return g.call(this);
        },
      });
    } catch {
      /* ignore */
    }
  }
}

try {
  window.setTimeout(() => {}, 16000);
  window.setTimeout(() => {}, 3000);
  window.setTimeout(() => {}, 5500);
  window.setTimeout(() => {}, 30000);
} catch {
  /* ignore */
}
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
}, 2510);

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

const nLog = [];
let fCalls = 0;
let saw15 = false;
const ap = window.Array.prototype.push;
window.Array.prototype.push = function (...args) {
  const r = ap.apply(this, args);
  try {
    if (!saw15 && args[0] === 15 && typeof bg.f === "function") {
      saw15 = true;
      Promise.resolve().then(() => {
        const callF = () => {
          if (fCalls >= 2) return;
          try {
            const of = bg.f.bind(bg);
            bg.f = function (...a) {
              log("bg.f");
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
                  log("f.W");
                  return W(q, n, ...rest);
                };
              }
              return of(...a);
            };
            bg.f(() => {});
            fCalls++;
          } catch {
            /* ignore */
          }
        };
        callF();
        setTimeout(callF, 1);
      });
    }
  } catch {
    /* ignore */
  }
  return r;
};

let asyncSnap = null;
const empty = [() => {}, () => {}, () => {}, () => {}];
const ret = bg.a(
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
  empty
);

await new Promise((r) => setTimeout(r, 3200));
let jTok = null;
if (typeof asyncSnap === "function") {
  await new Promise((resolve) => {
    const to = setTimeout(resolve, 1000);
    try {
      inSnap = true;
      log("SNAP_BEGIN");
      asyncSnap((s) => {
        log("SNAP_END");
        inSnap = false;
        if (typeof s === "string" && s.startsWith("!")) jTok = s;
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

const snapCounts = {};
for (const e of snapOps) snapCounts[e.k] = (snapCounts[e.k] || 0) + 1;

const cTok = chromeOut?.tok;
const cSnap = chromeOut?.snapCounts || {};
const delta = {};
const keys = new Set([...Object.keys(cSnap), ...Object.keys(snapCounts)]);
for (const k of keys) {
  const c = cSnap[k] || 0;
  const j = snapCounts[k] || 0;
  if (c !== j) delta[k] = { chrome: c, jsdom: j, d: j - c };
}

const out = {
  chrome: {
    mi: cTok ? await mi(jar, cTok, wiz, pageUrl) : null,
    r52: r52(cTok),
    nLog: chromeOut?.nLog,
    snapCounts: cSnap,
    snapOps: chromeOut?.snapOps?.slice(0, 80),
    iframe: chromeOut?.iframe,
  },
  jsdom: {
    mi: jTok ? await mi(jar, jTok, wiz, pageUrl) : null,
    r52: r52(jTok),
    nLog,
    fCalls,
    saw15,
    snapCounts,
    snapOps: snapOps.slice(0, 80),
    iframe: window.document.querySelectorAll("iframe").length,
  },
  snapDelta: delta,
};
writeFileSync(S + "/snap_window_ops.json", JSON.stringify(out, null, 2));
console.log(
  JSON.stringify(
    {
      chrome: {
        TL: out.chrome.mi?.TL,
        r52: out.chrome.r52,
        snapCounts: cSnap,
        nLog: out.chrome.nLog,
      },
      jsdom: {
        TL: out.jsdom.mi?.TL,
        r52: out.jsdom.r52,
        snapCounts,
        nLog,
        fCalls,
        saw15,
      },
      snapDelta: delta,
    },
    null,
    2
  )
);
