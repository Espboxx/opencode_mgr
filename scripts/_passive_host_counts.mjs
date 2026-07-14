/**
 * Clean passive host counts during same-program mint.
 * Only MutationObserver + defineProperty getters that call through.
 * No Date/crypto/createElement replacement (those poison bang).
 * Goal: find chrome TL vs jsdom uicd count deltas without killing bang.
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
  "C:/Users/93715/AppData/Local/Temp/grok-goal-01f64fa3363a/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
installProxy(resolveProxy());

function r52(tok) {
  if (!tok?.startsWith("!")) return null;
  let b = tok.slice(1).replace(/-/g, "+").replace(/_/g, "/");
  while (b.length % 4) b += "=";
  const buf = Buffer.from(b, "base64");
  for (let i = 85; i < 130 && i < buf.length - 8; i++) {
    if (buf[i] === 0x52)
      return {
        at: i,
        prev: buf.readUInt32BE(i - 4),
        next: buf.readUInt32BE(i + 1),
        hasAAAA: tok.includes("AAAA"),
        len: tok.length,
        bodyHex: buf
          .subarray(i + 5, Math.min(i + 37, buf.length))
          .toString("hex"),
        midHex: buf.subarray(5, 48).toString("hex"),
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

function installPassiveCounts(win) {
  const c = {
    mut: {},
    get: {},
    dateNow: 0,
    perfNow: 0,
  };
  const bump = (k) => {
    c.get[k] = (c.get[k] || 0) + 1;
  };
  try {
    const mo = new win.MutationObserver((muts) => {
      for (const m of muts) {
        for (const n of m.addedNodes || []) {
          const tag = n.tagName?.toLowerCase?.();
          if (tag) c.mut[tag] = (c.mut[tag] || 0) + 1;
        }
      }
    });
    mo.observe(win.document.documentElement, {
      childList: true,
      subtree: true,
    });
  } catch {}

  // wrap Date.now only if already a function we can rebind carefully
  try {
    const OD = win.Date.now.bind(win.Date);
    win.Date.now = function now() {
      c.dateNow++;
      return OD();
    };
  } catch {}
  try {
    const op = win.performance.now.bind(win.performance);
    win.performance.now = function now() {
      c.perfNow++;
      return op();
    };
  } catch {}

  // getters on window metrics (call-through)
  for (const k of [
    "outerWidth",
    "outerHeight",
    "innerWidth",
    "innerHeight",
    "devicePixelRatio",
  ]) {
    try {
      const d =
        Object.getOwnPropertyDescriptor(win, k) ||
        Object.getOwnPropertyDescriptor(Object.getPrototypeOf(win), k);
      if (d?.get) {
        const og = d.get;
        Object.defineProperty(win, k, {
          configurable: true,
          enumerable: true,
          get: function () {
            bump("win." + k);
            return og.call(this);
          },
        });
      }
    } catch {}
  }
  // performance object access
  try {
    const d = Object.getOwnPropertyDescriptor(win, "performance");
    if (d?.get) {
      const og = d.get;
      Object.defineProperty(win, "performance", {
        configurable: true,
        enumerable: true,
        get: function () {
          bump("win.performance");
          return og.call(this);
        },
      });
    } else if (win.performance) {
      // can't easily wrap value prop without breaking
    }
  } catch {}

  // navigator key gets
  for (const k of [
    "userAgent",
    "webdriver",
    "plugins",
    "languages",
    "hardwareConcurrency",
    "deviceMemory",
    "maxTouchPoints",
    "connection",
    "mediaDevices",
    "mimeTypes",
  ]) {
    try {
      const nav = win.navigator;
      const d =
        Object.getOwnPropertyDescriptor(nav, k) ||
        Object.getOwnPropertyDescriptor(Object.getPrototypeOf(nav), k);
      if (d?.get) {
        const og = d.get;
        Object.defineProperty(Object.getPrototypeOf(nav), k, {
          configurable: true,
          enumerable: true,
          get: function () {
            bump("nav." + k);
            return og.call(this);
          },
        });
      }
    } catch {}
  }

  // hasFocus
  try {
    const oh = win.document.hasFocus.bind(win.document);
    win.document.hasFocus = function hasFocus() {
      bump("doc.hasFocus");
      return oh();
    };
  } catch {}

  // canvas getContext count only (call through)
  try {
    const HP = win.HTMLCanvasElement?.prototype;
    if (HP?.getContext) {
      const og = HP.getContext;
      HP.getContext = function (type, ...a) {
        bump("canvas.getContext." + String(type || ""));
        return og.call(this, type, ...a);
      };
    }
  } catch {}

  return c;
}

async function open() {
  const jar = new CookieJar();
  const authUrl =
    OPENAUTH.authorizeBase + "ph" + Math.random().toString(36).slice(2);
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
  return {
    jar,
    html,
    pageUrl,
    wiz: extractWizContext(html, pageUrl),
    pack: extractBotguardPack(html),
  };
}

const sess = await open();

// ---- jsdom ----
const shell = sess.html.replace(
  /<script\b([^>]*)\bsrc\s*=\s*(["'])([^"']*)\2([^>]*)>\s*<\/script>/gi,
  (full, pre, q, src, post) => {
    const attrs = String(pre) + String(post);
    if (/\bid\s*=\s*["']base-js["']/i.test(attrs)) return full;
    return "";
  }
);
const { window: w } = await createFingerprintEnv({
  url: sess.pageUrl,
  html: shell,
  userAgent: CHROME_UA,
});
for (const part of (sess.jar.header(sess.pageUrl) || "").split(";")) {
  const t = part.trim();
  if (t)
    try {
      w.document.cookie = t + "; path=/";
    } catch {}
}
Object.defineProperty(w, "outerHeight", {
  configurable: true,
  get: () => 2058,
});
Object.defineProperty(w, "outerWidth", {
  configurable: true,
  get: () => 1898,
});
const jC = installPassiveCounts(w);
w.eval(sess.pack.interpreter);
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
const emptyFns = [() => {}, () => {}, () => {}, () => {}];
const jTok = await new Promise((resolve) => {
  const t = setTimeout(() => resolve(null), 16000);
  let snap = null;
  try {
    bg.a(
      sess.pack.program,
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
  }, 6000);
});
const jR = r52(jTok);
const jMi = await mi(sess.jar, jTok, sess.wiz, sess.pageUrl);

// ---- chrome ----
const browser = await puppeteer.launch({
  headless: "new",
  args: [
    "--disable-blink-features=AutomationControlled",
    "--proxy-server=http://127.0.0.1:7897",
  ],
});
let cOut = null;
try {
  const page = await browser.newPage();
  await page.setUserAgent(CHROME_UA);
  await page.setViewport({ width: 1525, height: 904, deviceScaleFactor: 1.5 });
  const aurl =
    OPENAUTH.authorizeBase + "phc" + Math.random().toString(36).slice(2);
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
  cOut = await page.evaluate(
    async (interp, program, email) => {
      const c = { mut: {}, get: {}, dateNow: 0, perfNow: 0 };
      const bump = (k) => {
        c.get[k] = (c.get[k] || 0) + 1;
      };
      try {
        const mo = new MutationObserver((muts) => {
          for (const m of muts) {
            for (const n of m.addedNodes || []) {
              const tag = n.tagName?.toLowerCase?.();
              if (tag) c.mut[tag] = (c.mut[tag] || 0) + 1;
            }
          }
        });
        mo.observe(document.documentElement, {
          childList: true,
          subtree: true,
        });
      } catch {}
      try {
        const OD = Date.now.bind(Date);
        Date.now = function now() {
          c.dateNow++;
          return OD();
        };
      } catch {}
      try {
        const op = performance.now.bind(performance);
        performance.now = function now() {
          c.perfNow++;
          return op();
        };
      } catch {}
      for (const k of [
        "outerWidth",
        "outerHeight",
        "innerWidth",
        "innerHeight",
        "devicePixelRatio",
      ]) {
        try {
          const d = Object.getOwnPropertyDescriptor(window, k);
          // window metrics often on Window.prototype
          const proto = Object.getPrototypeOf(window);
          const dp =
            d ||
            Object.getOwnPropertyDescriptor(proto, k) ||
            Object.getOwnPropertyDescriptor(Window.prototype, k);
          if (dp?.get) {
            const og = dp.get;
            Object.defineProperty(window, k, {
              configurable: true,
              get: function () {
                bump("win." + k);
                return og.call(this);
              },
            });
          }
        } catch {}
      }
      for (const k of [
        "userAgent",
        "webdriver",
        "plugins",
        "languages",
        "hardwareConcurrency",
        "deviceMemory",
        "maxTouchPoints",
        "connection",
        "mediaDevices",
        "mimeTypes",
      ]) {
        try {
          const dp = Object.getOwnPropertyDescriptor(
            Navigator.prototype,
            k
          );
          if (dp?.get) {
            const og = dp.get;
            Object.defineProperty(Navigator.prototype, k, {
              configurable: true,
              enumerable: true,
              get: function () {
                bump("nav." + k);
                return og.call(this);
              },
            });
          }
        } catch {}
      }
      try {
        const oh = document.hasFocus.bind(document);
        document.hasFocus = function hasFocus() {
          bump("doc.hasFocus");
          return oh();
        };
      } catch {}
      try {
        const og = HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext = function (type, ...a) {
          bump("canvas.getContext." + String(type || ""));
          return og.call(this, type, ...a);
        };
      } catch {}

      try {
        delete window.botguard;
      } catch {
        window.botguard = undefined;
      }
      eval(interp);
      const bg = window.botguard;
      if (!bg?.a) return { err: "no a", c };
      const el = document.querySelector("#identifierId");
      if (el) {
        el.value = email;
        el.setAttribute("data-initial-value", email);
      }
      const emptyFns = [() => {}, () => {}, () => {}, () => {}];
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
          emptyFns
        );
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
        }, 6000);
      });
      return { tok, keys: Object.keys(bg), c };
    },
    sess.pack.interpreter,
    sess.pack.program,
    acc.email
  );
} finally {
  await browser.close().catch(() => {});
}

const cR = r52(cOut?.tok);
const cMi = await mi(sess.jar, cOut?.tok, sess.wiz, sess.pageUrl);

const out = {
  programHead: sess.pack.program.slice(0, 40),
  prefix: sess.pack.program.slice(0, 4),
  jsdom: {
    bang: !!jTok?.startsWith("!"),
    r52: jR,
    mi: jMi,
    counts: jC,
    keys: bg ? Object.keys(bg) : null,
  },
  chrome: {
    bang: !!cOut?.tok?.startsWith("!"),
    r52: cR,
    mi: cMi,
    counts: cOut?.c,
    keys: cOut?.keys,
    err: cOut?.err,
  },
  sharedMid: jR?.midHex && cR?.midHex ? jR.midHex === cR.midHex : null,
  deltas: {
    dateNow: {
      j: jC.dateNow,
      c: cOut?.c?.dateNow,
    },
    perfNow: { j: jC.perfNow, c: cOut?.c?.perfNow },
    mut: { j: jC.mut, c: cOut?.c?.mut },
    get: { j: jC.get, c: cOut?.c?.get },
  },
};
writeFileSync(S + "/passive_host_counts.json", JSON.stringify(out, null, 2));
console.log(
  JSON.stringify(
    {
      jTL: jMi?.TL,
      cTL: cMi?.TL,
      jBang: !!jTok?.startsWith("!"),
      cBang: !!cOut?.tok?.startsWith("!"),
      sharedMid: out.sharedMid,
      jNext: jR?.next,
      cNext: cR?.next,
      dateNow: out.deltas.dateNow,
      perfNow: out.deltas.perfNow,
      jMut: jC.mut,
      cMut: cOut?.c?.mut,
      jGet: jC.get,
      cGet: cOut?.c?.get,
    },
    null,
    2
  )
);
process.exit(jMi?.TL ? 0 : 3);
