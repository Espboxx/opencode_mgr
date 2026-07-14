/**
 * Path-C body residual probe: same undici program.
 * Chrome cold + jsdom with call-through host probes that previously did NOT
 * kill bang on chrome-devtools (createElement counts, gl, iframe src/load).
 * Avoid Date.now reassignment on chrome (optional light count only on jsdom).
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
  "C:/Users/93715/AppData/Local/Temp/grok-goal-9fa9d0f211cd/implementer";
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
          .subarray(i + 5, Math.min(i + 53, buf.length))
          .toString("hex"),
        midHex: buf.subarray(5, 48).toString("hex"),
        headHex: buf.subarray(0, 16).toString("hex"),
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
const authUrl =
  OPENAUTH.authorizeBase + "bp" + Math.random().toString(36).slice(2);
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

// ---- chrome cold ----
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
    OPENAUTH.authorizeBase + "bpc" + Math.random().toString(36).slice(2);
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
        create: {},
        getContext: [],
        gl: [],
        iframeSrc: [],
        iframeLoad: 0,
        imgSrc: [],
        measureText: 0,
        fontsCheck: 0,
      };
      const oc = document.createElement.bind(document);
      document.createElement = function (tag, ...rest) {
        const el = oc(tag, ...rest);
        const t = String(tag).toLowerCase();
        log.create[t] = (log.create[t] || 0) + 1;
        return el;
      };
      try {
        const desc = Object.getOwnPropertyDescriptor(
          HTMLIFrameElement.prototype,
          "src"
        );
        if (desc?.set) {
          const os = desc.set;
          Object.defineProperty(HTMLIFrameElement.prototype, "src", {
            configurable: true,
            enumerable: true,
            get: desc.get,
            set(v) {
              log.iframeSrc.push(String(v || "").slice(0, 100));
              return os.call(this, v);
            },
          });
        }
      } catch {}
      try {
        const desc = Object.getOwnPropertyDescriptor(
          HTMLImageElement.prototype,
          "src"
        );
        if (desc?.set) {
          const os = desc.set;
          Object.defineProperty(HTMLImageElement.prototype, "src", {
            configurable: true,
            enumerable: true,
            get: desc.get,
            set(v) {
              log.imgSrc.push(String(v || "").slice(0, 100));
              return os.call(this, v);
            },
          });
        }
      } catch {}
      try {
        const og = HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext = function (type, ...a) {
          log.getContext.push({
            t: String(type),
            w: this.width,
            h: this.height,
          });
          const ctx = og.call(this, type, ...a);
          if (ctx && /webgl/i.test(String(type)) && !ctx.__l) {
            ctx.__l = true;
            const op = ctx.getParameter?.bind(ctx);
            if (op)
              ctx.getParameter = function (p) {
                const v = op(p);
                if ([0x9245, 0x9246, 0x1f00, 0x1f01].includes(p))
                  log.gl.push({ p, v: String(v).slice(0, 90) });
                return v;
              };
          }
          if (ctx && /2d/i.test(String(type)) && ctx.measureText && !ctx.__mt) {
            ctx.__mt = true;
            const om = ctx.measureText.bind(ctx);
            ctx.measureText = function (s) {
              log.measureText++;
              return om(s);
            };
          }
          return ctx;
        };
      } catch {}
      try {
        if (document.fonts?.check) {
          const oc = document.fonts.check.bind(document.fonts);
          document.fonts.check = function (...a) {
            log.fontsCheck++;
            return oc(...a);
          };
        }
      } catch {}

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
        }, 5500);
      });
      return {
        tok,
        keys: Object.keys(bg),
        log,
        outer: [outerWidth, outerHeight, innerWidth, innerHeight],
        dpr: devicePixelRatio,
        screen: [
          screen.width,
          screen.height,
          screen.availWidth,
          screen.availHeight,
        ],
        iframeN: document.querySelectorAll("iframe").length,
      };
    },
    pack.interpreter,
    pack.program,
    acc.email
  );
} finally {
  await browser.close().catch(() => {});
}

// ---- jsdom same program, live metrics + chrome outer variant ----
async function mintJsdom(label, outer) {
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
  Object.defineProperty(w, "outerWidth", {
    configurable: true,
    get: () => outer[0],
  });
  Object.defineProperty(w, "outerHeight", {
    configurable: true,
    get: () => outer[1],
  });
  Object.defineProperty(w, "innerWidth", {
    configurable: true,
    get: () => outer[2],
  });
  Object.defineProperty(w, "innerHeight", {
    configurable: true,
    get: () => outer[3],
  });
  try {
    Object.defineProperty(w.screen, "availHeight", {
      configurable: true,
      get: () => 1440,
    });
  } catch {}

  const log = {
    create: {},
    iframeSrc: [],
    imgSrc: [],
    getContext: [],
    gl: [],
    measureText: 0,
    fontsCheck: 0,
  };
  // don't re-wrap createElement (env already wraps) — count via MO
  const moCounts = {};
  try {
    const mo = new w.MutationObserver((muts) => {
      for (const m of muts) {
        for (const n of m.addedNodes || []) {
          const tag = n.tagName?.toLowerCase?.();
          if (tag) moCounts[tag] = (moCounts[tag] || 0) + 1;
        }
      }
    });
    mo.observe(w.document.documentElement, { childList: true, subtree: true });
  } catch {}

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
  const emptyFns = [() => {}, () => {}, () => {}, () => {}];
  const tok = await new Promise((resolve) => {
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
  await new Promise((r) => setTimeout(r, 50));
  const iframes = [...w.document.querySelectorAll("iframe")].map((f) => ({
    src: String(f.src || "").slice(0, 80),
    rs: (() => {
      try {
        return f.contentWindow.document.readyState;
      } catch (e) {
        return e.message;
      }
    })(),
  }));
  const accept = await mi(jar, tok, wiz, pageUrl);
  return {
    label,
    bang: !!tok?.startsWith("!"),
    r52: r52(tok),
    mi: accept,
    outer: [w.outerWidth, w.outerHeight, w.innerWidth, w.innerHeight],
    moCounts,
    iframes,
    keys: bg ? Object.keys(bg) : null,
  };
}

const cR = r52(cOut?.tok);
const cMi = await mi(jar, cOut?.tok, wiz, pageUrl);

// prefer chrome actual outer for match
const chromeOuter = cOut?.outer || [1898, 2058, 1525, 904];
const jRows = [];
jRows.push(await mintJsdom("jsdom_chrome_outer", chromeOuter));
jRows.push(await mintJsdom("jsdom_1898x1058", [1898, 1058, 1525, 904]));

const out = {
  programHead: pack.program.slice(0, 40),
  prefix: pack.program.slice(0, 4),
  programLen: pack.program.length,
  chrome: {
    bang: !!cOut?.tok?.startsWith("!"),
    r52: cR,
    mi: cMi,
    log: cOut?.log,
    outer: cOut?.outer,
    screen: cOut?.screen,
    iframeN: cOut?.iframeN,
    keys: cOut?.keys,
  },
  jsdom: jRows.map((r) => ({
    label: r.label,
    TL: r.mi?.TL,
    uicd: r.mi?.uicd,
    AAAA: r.r52?.hasAAAA,
    next: r.r52?.next,
    bang: r.bang,
    outer: r.outer,
    moCounts: r.moCounts,
    iframes: r.iframes,
    bodyHex: r.r52?.bodyHex,
    midHex: r.r52?.midHex,
  })),
  sharedMid: {
    chrome_vs_j0:
      cR?.midHex && jRows[0]?.r52?.midHex
        ? cR.midHex === jRows[0].r52.midHex
        : null,
  },
  bodyEqual: {
    chrome_vs_j0:
      cR?.bodyHex && jRows[0]?.r52?.bodyHex
        ? cR.bodyHex === jRows[0].r52.bodyHex
        : null,
  },
};
writeFileSync(S + "/path_c_body_probe.json", JSON.stringify(out, null, 2));
console.log(
  JSON.stringify(
    {
      chromeTL: cMi?.TL,
      cNext: cR?.next,
      cLog: cOut?.log,
      cOuter: cOut?.outer,
      jsdom: out.jsdom,
      sharedMid: out.sharedMid,
      bodyEqual: out.bodyEqual,
    },
    null,
    2
  )
);
const tl = jRows.find((r) => r.mi?.TL);
if (tl) {
  writeFileSync(
    S + "/mint-accept.json",
    JSON.stringify(
      {
        engine: "jsdom",
        bang: true,
        ...tl.mi,
        r52: tl.r52,
        via: "path_c_body_probe:" + tl.label,
        ts: Date.now(),
      },
      null,
      2
    )
  );
}
process.exit(tl ? 0 : 3);
