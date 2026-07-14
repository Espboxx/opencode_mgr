/**
 * First asyncSnap only (~150ms after a): chrome vs jsdom host values during
 * that single collect. MI both. Research chrome allowed.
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
  OPENAUTH.authorizeBase + "fs" + Math.random().toString(36).slice(2);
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

// ---- chrome first snap ----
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
    OPENAUTH.authorizeBase + "fsc" + Math.random().toString(36).slice(2);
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
      const snap = [];
      const log = (k, extra) => {
        if (!inSnap) return;
        if (snap.length < 100)
          snap.push({ t: hostNow() - t0, k, ...(extra || {}) });
      };

      const oce = document.createElement.bind(document);
      document.createElement = function (tag, ...a) {
        const el = oce(tag, ...a);
        const tn = String(tag).toLowerCase();
        log("create." + tn);
        if (["span", "a", "canvas", "audio", "video", "iframe"].includes(tn)) {
          queueMicrotask(() => {
            try {
              const r = el.getBoundingClientRect();
              const cs = getComputedStyle(el);
              log("dim." + tn, {
                text: String(el.textContent || "").slice(0, 30),
                textCodes: [...String(el.textContent || "")]
                  .slice(0, 4)
                  .map((c) => c.codePointAt(0)),
                ow: el.offsetWidth,
                oh: el.offsetHeight,
                gbcr: [r.width, r.height],
                font: (cs.font || "").slice(0, 40),
                fontSize: cs.fontSize,
                fontFamily: cs.fontFamily,
                display: cs.display,
                visibility: cs.visibility,
                w: el.width,
                h: el.height,
                videoW: el.videoWidth,
                videoH: el.videoHeight,
              });
            } catch (e) {
              log("dim.err", { tag: tn, err: String(e.message) });
            }
          });
        }
        return el;
      };

      try {
        const og = HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext = function (type, ...a) {
          log("getContext." + type, { w: this.width, h: this.height });
          const ctx = og.call(this, type, ...a);
          if (ctx && String(type).includes("webgl") && !ctx.__fs) {
            ctx.__fs = true;
            const oe = ctx.getExtension?.bind(ctx);
            if (oe) {
              ctx.getExtension = function (n) {
                log("gl.ext", { n: String(n) });
                return oe(n);
              };
            }
            const op = ctx.getParameter?.bind(ctx);
            if (op) {
              ctx.getParameter = function (p) {
                const v = op(p);
                log("gl.param", {
                  p,
                  v:
                    v == null
                      ? null
                      : typeof v === "string"
                        ? v.slice(0, 70)
                        : typeof v,
                });
                return v;
              };
            }
          }
          return ctx;
        };
      } catch {}

      // property reads during snap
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
        [
          screen,
          ["width", "height", "colorDepth", "pixelDepth", "availWidth"],
          "screen.",
        ],
        [
          navigator,
          [
            "userAgent",
            "languages",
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
                log(pref + k, {
                  v:
                    v && typeof v === "object"
                      ? v.length != null
                        ? { length: v.length }
                        : String(v).slice(0, 30)
                      : v,
                });
                return v;
              },
            });
          } catch {}
        }
      }

      if (!window.botguard?.a) eval(interp);
      const bg = window.botguard;
      const nLog = [];
      if (typeof bg.f === "function") {
        const of = bg.f.bind(bg);
        bg.f = function (...a) {
          if (typeof a[0] === "function") {
            const W = a[0];
            a[0] = function (q, n, ...rest) {
              if (Array.isArray(n))
                nLog.push(
                  n.slice(0, 8).map((x) =>
                    typeof x === "number" ? Math.round(x) : typeof x
                  )
                );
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
        if (typeof bg.f === "function") {
          bg.f(() => {});
          bg.f(() => {});
        }
      } catch {}

      const empty = [() => {}, () => {}, () => {}, () => {}];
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
        empty
      );

      // first snap ASAP after f.W (~150ms)
      await new Promise((r) => setTimeout(r, 130));
      let tok = null;
      if (typeof asyncSnap === "function") {
        await new Promise((resolve) => {
          const to = setTimeout(resolve, 200);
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
      return {
        tok,
        nLog,
        snap,
        t: hostNow() - t0,
        keys: Object.keys(bg || {}),
      };
    },
    pack.interpreter,
    pack.program,
    acc.email
  );
} finally {
  await browser.close().catch(() => {});
}

// ---- jsdom first snap ----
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
const snap = [];
const log = (k, extra) => {
  if (!inSnap) return;
  if (snap.length < 100) snap.push({ t: hostNow() - t0, k, ...(extra || {}) });
};

let iframeN = 0;
let bscSeen = false;
const oce = window.document.createElement.bind(window.document);
window.document.createElement = function (tag, ...rest) {
  const el = oce(tag, ...rest);
  const tn = String(tag).toLowerCase();
  log("create." + tn);
  if (tn === "iframe") {
    iframeN++;
    if (bscSeen && iframeN >= 2 && hostNow() - t0 < 800 && iframeN < 3) {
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
      setTimeout(() => {
        try {
          if (el.parentNode) el.parentNode.removeChild(el);
        } catch {
          /* ignore */
        }
      }, 0);
    }
  }
  if (["span", "a", "canvas", "audio", "video", "iframe"].includes(tn)) {
    queueMicrotask(() => {
      try {
        const r = el.getBoundingClientRect();
        const cs = window.getComputedStyle?.(el);
        log("dim." + tn, {
          text: String(el.textContent || "").slice(0, 30),
          textCodes: [...String(el.textContent || "")]
            .slice(0, 4)
            .map((c) => c.codePointAt(0)),
          ow: el.offsetWidth,
          oh: el.offsetHeight,
          gbcr: [r.width, r.height],
          font: (cs?.font || "").slice?.(0, 40),
          fontSize: cs?.fontSize,
          fontFamily: cs?.fontFamily,
          display: cs?.display,
          visibility: cs?.visibility,
          w: el.width,
          h: el.height,
          videoW: el.videoWidth,
          videoH: el.videoHeight,
        });
      } catch (e) {
        log("dim.err", { tag: tn, err: String(e.message) });
      }
    });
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
    if (ctx && String(type).includes("webgl") && !ctx.__fs) {
      ctx.__fs = true;
      const oe = ctx.getExtension?.bind(ctx);
      if (oe) {
        ctx.getExtension = function (n) {
          log("gl.ext", { n: String(n) });
          return oe(n);
        };
      }
      const op = ctx.getParameter?.bind(ctx);
      if (op) {
        ctx.getParameter = function (p) {
          const v = op(p);
          log("gl.param", {
            p,
            v:
              v == null
                ? null
                : typeof v === "string"
                  ? v.slice(0, 70)
                  : typeof v,
          });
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
    ],
    "win.",
  ],
  [
    window.screen,
    ["width", "height", "colorDepth", "pixelDepth", "availWidth"],
    "screen.",
  ],
  [
    window.navigator,
    [
      "userAgent",
      "languages",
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
          log(pref + k, {
            v:
              v && typeof v === "object"
                ? v.length != null
                  ? { length: v.length }
                  : String(v).slice(0, 30)
                : v,
          });
          return v;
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

// queue f early (poll)
let fCalls = 0;
const callF = () => {
  if (fCalls >= 2 || typeof bg.f !== "function") return;
  try {
    const of = bg.f.bind(bg);
    bg.f = function (...a) {
      if (typeof a[0] === "function") {
        const W = a[0];
        a[0] = function (q, n, ...rest) {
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
const empty = [() => {}, () => {}, () => {}, () => {}];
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
  empty
);

// wait for bsc+f then first snap (chrome ~138)
await new Promise((r) => setTimeout(r, 160));
let jTok = null;
const nLog = [];
if (typeof asyncSnap === "function") {
  await new Promise((resolve) => {
    const to = setTimeout(resolve, 200);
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
const out = {
  chrome: {
    mi: cTok ? await mi(jar, cTok, wiz, pageUrl) : null,
    r52: r52(cTok),
    nLog: chromeOut?.nLog,
    snap: chromeOut?.snap,
    t: chromeOut?.t,
  },
  jsdom: {
    mi: jTok ? await mi(jar, jTok, wiz, pageUrl) : null,
    r52: r52(jTok),
    fCalls,
    snap,
    t: hostNow() - t0,
  },
};

// compare dim values
const cDims = (chromeOut?.snap || []).filter((s) => s.k?.startsWith("dim."));
const jDims = snap.filter((s) => s.k?.startsWith("dim."));
out.dimCompare = {
  chrome: cDims,
  jsdom: jDims,
};

writeFileSync(S + "/first_snap_ab.json", JSON.stringify(out, null, 2));
console.log(
  JSON.stringify(
    {
      chrome: {
        TL: out.chrome.mi?.TL,
        r52: out.chrome.r52 && {
          bodyLen: out.chrome.r52.bodyLen,
          prev: out.chrome.r52.prev,
          next: out.chrome.r52.next,
          AAAA: out.chrome.r52.AAAA,
        },
        nLog: out.chrome.nLog,
        dims: cDims,
        gl: (chromeOut?.snap || []).filter((s) => s.k?.startsWith("gl")),
        reads: (chromeOut?.snap || []).filter(
          (s) => s.k?.startsWith("win.") || s.k?.startsWith("nav.") || s.k?.startsWith("screen.")
        ),
      },
      jsdom: {
        TL: out.jsdom.mi?.TL,
        r52: out.jsdom.r52 && {
          bodyLen: out.jsdom.r52.bodyLen,
          prev: out.jsdom.r52.prev,
          next: out.jsdom.r52.next,
          AAAA: out.jsdom.r52.AAAA,
        },
        fCalls,
        dims: jDims,
        gl: snap.filter((s) => s.k?.startsWith("gl")),
        reads: snap.filter(
          (s) => s.k?.startsWith("win.") || s.k?.startsWith("nav.") || s.k?.startsWith("screen.")
        ),
      },
    },
    null,
    2
  )
);
