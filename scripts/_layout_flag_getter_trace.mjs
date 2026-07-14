/**
 * Chrome cold: log which host getters fire around layout JSON [9,1,1.5,...]
 * and whether flag ends as 1. Identify the source of layout[5][3].
 * Research only (chrome allowed for residual isolation; success path still jsdom).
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
          .subarray(i + 5, Math.min(i + 45, buf.length))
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

async function open() {
  const jar = new CookieJar();
  const authUrl =
    OPENAUTH.authorizeBase + "gt" + Math.random().toString(36).slice(2);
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

// ---- chrome with getter trace ----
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
    OPENAUTH.authorizeBase + "gtc" + Math.random().toString(36).slice(2);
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
      const log = {
        layouts: [],
        aroundLayout: [],
        counts: {},
        surface: {},
      };
      const bump = (k) => {
        log.counts[k] = (log.counts[k] || 0) + 1;
      };
      const wrapGet = (obj, key, name) => {
        try {
          const d = Object.getOwnPropertyDescriptor(obj, key);
          if (!d) {
            // try prototype
            const p = Object.getPrototypeOf(obj);
            const dp = p && Object.getOwnPropertyDescriptor(p, key);
            if (!dp?.get) return;
            const og = dp.get;
            Object.defineProperty(p, key, {
              configurable: true,
              enumerable: dp.enumerable,
              get: function () {
                bump(name);
                return og.call(this);
              },
            });
            return;
          }
          if (d.get) {
            const og = d.get;
            Object.defineProperty(obj, key, {
              configurable: true,
              enumerable: d.enumerable,
              get: function () {
                bump(name);
                return og.call(this);
              },
            });
          }
        } catch {}
      };

      wrapGet(window, "outerWidth", "win.outerWidth");
      wrapGet(window, "outerHeight", "win.outerHeight");
      wrapGet(window, "innerWidth", "win.innerWidth");
      wrapGet(window, "innerHeight", "win.innerHeight");
      wrapGet(window, "devicePixelRatio", "win.dpr");
      wrapGet(window, "screenX", "win.screenX");
      wrapGet(window, "screenY", "win.screenY");
      wrapGet(window, "screenLeft", "win.screenLeft");
      wrapGet(window, "screenTop", "win.screenTop");
      wrapGet(screen, "width", "scr.width");
      wrapGet(screen, "height", "scr.height");
      wrapGet(screen, "availWidth", "scr.availWidth");
      wrapGet(screen, "availHeight", "scr.availHeight");
      wrapGet(screen, "colorDepth", "scr.colorDepth");
      wrapGet(screen, "pixelDepth", "scr.pixelDepth");
      try {
        wrapGet(document, "hidden", "doc.hidden");
        wrapGet(document, "visibilityState", "doc.visibilityState");
      } catch {}
      try {
        const oh = document.hasFocus.bind(document);
        document.hasFocus = function hasFocus() {
          bump("doc.hasFocus");
          return oh();
        };
      } catch {}
      for (const k of [
        "menubar",
        "toolbar",
        "locationbar",
        "personalbar",
        "scrollbars",
        "statusbar",
      ]) {
        try {
          const bar = window[k];
          if (bar) {
            const d = Object.getOwnPropertyDescriptor(
              Object.getPrototypeOf(bar) || bar,
              "visible"
            );
            if (d?.get) {
              const og = d.get;
              Object.defineProperty(Object.getPrototypeOf(bar), "visible", {
                configurable: true,
                get: function () {
                  bump("bar." + k + ".visible");
                  return og.call(this);
                },
              });
            } else {
              // value prop
              let v = bar.visible;
              Object.defineProperty(bar, "visible", {
                configurable: true,
                get: () => {
                  bump("bar." + k + ".visible");
                  return v;
                },
              });
            }
          }
        } catch {}
      }

      // capture layout stringify + snapshot counts just before
      const ojs = JSON.stringify.bind(JSON);
      let lastCounts = {};
      JSON.stringify = function (v, ...a) {
        const s = ojs(v, ...a);
        if (s.startsWith("[9,1,") || /^\[9,/.test(s)) {
          const delta = {};
          for (const [k, n] of Object.entries(log.counts)) {
            const prev = lastCounts[k] || 0;
            if (n > prev) delta[k] = n - prev;
          }
          lastCounts = { ...log.counts };
          if (log.layouts.length < 8) {
            log.layouts.push(s.slice(0, 140));
            log.aroundLayout.push({ s: s.slice(0, 140), delta, counts: { ...log.counts } });
          }
        }
        return s;
      };

      log.surface = {
        screen: [screen.width, screen.height, screen.availWidth, screen.availHeight],
        outer: [outerWidth, outerHeight, innerWidth, innerHeight],
        dpr: devicePixelRatio,
        hasFocus: document.hasFocus(),
        bars: {
          menu: menubar?.visible,
          tool: toolbar?.visible,
          loc: locationbar?.visible,
          scroll: scrollbars?.visible,
          status: statusbar?.visible,
          personal: personalbar?.visible,
        },
      };

      try {
        delete window.botguard;
      } catch {
        window.botguard = undefined;
      }
      eval(interp);
      const bg = window.botguard;
      if (!bg?.a) return { err: "no a", log };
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
      let flag = null;
      for (const s of log.layouts) {
        const m = s.match(/\[1,1,null,(\d+)\]/);
        if (m) flag = Number(m[1]);
      }
      return { tok, keys: Object.keys(bg), log, flag };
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

// ---- jsdom mirror with same getter names for comparison ----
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
const jLog = { layouts: [], counts: {}, aroundLayout: [] };
const jBump = (k) => {
  jLog.counts[k] = (jLog.counts[k] || 0) + 1;
};
// lightweight: only JSON layouts + surface snapshot
const ojs = w.JSON.stringify.bind(w.JSON);
w.JSON.stringify = function (v, ...a) {
  const s = ojs(v, ...a);
  if (s.startsWith("[9,1,") || /^\[9,/.test(s)) {
    if (jLog.layouts.length < 8) jLog.layouts.push(s.slice(0, 140));
  }
  return s;
};
// force outer like chrome for fair compare
Object.defineProperty(w, "outerHeight", {
  configurable: true,
  get: () => {
    jBump("win.outerHeight");
    return 2058;
  },
});
Object.defineProperty(w, "outerWidth", {
  configurable: true,
  get: () => {
    jBump("win.outerWidth");
    return 1898;
  },
});
try {
  Object.defineProperty(w.screen, "availHeight", {
    configurable: true,
    get: () => {
      jBump("scr.availHeight");
      return 1440;
    },
  });
} catch {}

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
let jFlag = null;
for (const s of jLog.layouts) {
  const m = s.match(/\[1,1,null,(\d+)\]/);
  if (m) jFlag = Number(m[1]);
}

const out = {
  programHead: sess.pack.program.slice(0, 40),
  prefix: sess.pack.program.slice(0, 4),
  chrome: {
    flag: cOut?.flag,
    layouts: cOut?.log?.layouts,
    aroundLayout: cOut?.log?.aroundLayout,
    counts: cOut?.log?.counts,
    surface: cOut?.log?.surface,
    r52: cR,
    mi: cMi,
    keys: cOut?.keys,
    bang: !!cOut?.tok?.startsWith("!"),
  },
  jsdom: {
    flag: jFlag,
    layouts: jLog.layouts,
    counts: jLog.counts,
    r52: jR,
    mi: jMi,
    bang: !!jTok?.startsWith("!"),
    outer: [w.outerWidth, w.outerHeight],
    screen: [
      w.screen.width,
      w.screen.height,
      w.screen.availWidth,
      w.screen.availHeight,
    ],
  },
  sharedMid: jR?.midHex && cR?.midHex ? jR.midHex === cR.midHex : null,
  conclusion:
    "layout[5][3] chrome=" +
    cOut?.flag +
    " jsdom=" +
    jFlag +
    "; getter deltas around layout stringify",
};
writeFileSync(S + "/layout_flag_getter_trace.json", JSON.stringify(out, null, 2));
console.log(
  JSON.stringify(
    {
      chromeFlag: cOut?.flag,
      jsdomFlag: jFlag,
      chromeTL: cMi?.TL,
      jsdomTL: jMi?.TL,
      chromeLayouts: cOut?.log?.layouts,
      jsdomLayouts: jLog.layouts,
      chromeAround: cOut?.log?.aroundLayout,
      chromeCounts: cOut?.log?.counts,
    },
    null,
    2
  )
);
process.exit(jMi?.TL ? 0 : 3);
