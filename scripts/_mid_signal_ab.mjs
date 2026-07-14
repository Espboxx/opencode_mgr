/**
 * Same undici program: mint chrome (puppeteer) vs jsdom with identical signal hooks.
 * Binary-diff tokens; dump probe order + gl params.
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

function decodeBang(tok) {
  if (!tok || tok[0] !== "!") return null;
  let b = tok.slice(1).replace(/-/g, "+").replace(/_/g, "/");
  while (b.length % 4) b += "=";
  return Buffer.from(b, "base64");
}

function binDiff(a, b) {
  if (!a || !b) return null;
  let i = 0;
  const n = Math.min(a.length, b.length);
  while (i < n && a[i] === b[i]) i++;
  return {
    divergeAt: i,
    aLen: a.length,
    bLen: b.length,
    aAt: a.subarray(Math.max(0, i - 8), i + 24).toString("hex"),
    bAt: b.subarray(Math.max(0, i - 8), i + 24).toString("hex"),
    shared: i,
  };
}

// ---- undici session for program + MI ----
const jar = new CookieJar();
const authUrl = OPENAUTH.authorizeBase + "ab" + Math.random().toString(36).slice(2);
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

async function mi(token) {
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
  return { ...assertMiAcceptsToken(await miRes.text()), status: miRes.status };
}

// ---- jsdom mint with hooks ----
async function mintJsdom() {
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

  const log = [];
  const push = (k, extra) => {
    if (log.length < 400) log.push({ k, ...extra });
  };
  const oce = w.document.createElement.bind(w.document);
  w.document.createElement = function (tag, ...rest) {
    push("createElement", { tag: String(tag).toLowerCase() });
    const el = oce(tag, ...rest);
    if (String(tag).toLowerCase() === "canvas") {
      const og = el.getContext.bind(el);
      el.getContext = function (type, ...a) {
        push("getContext", { type: String(type), w: el.width, h: el.height });
        const ctx = og(type, ...a);
        if (ctx && /webgl/i.test(String(type)) && !ctx.__h) {
          ctx.__h = true;
          const ogp = ctx.getParameter?.bind(ctx);
          if (ogp) {
            ctx.getParameter = function (p) {
              const v = ogp(p);
              push("gl.getParameter", {
                p,
                r: typeof v === "string" ? v.slice(0, 100) : v,
              });
              return v;
            };
          }
          const oge = ctx.getExtension?.bind(ctx);
          if (oge) {
            ctx.getExtension = function (n) {
              push("gl.getExtension", { n });
              return oge(n);
            };
          }
        }
        return ctx;
      };
    }
    if (String(tag).toLowerCase() === "iframe") {
      Promise.resolve().then(() => {
        try {
          const cw = el.contentWindow;
          push("iframe.realm", {
            has: !!cw,
            sameFn: cw ? cw.Function === w.Function : null,
            sameDate: cw ? cw.Date === w.Date : null,
          });
        } catch (e) {
          push("iframe.err", { e: String(e) });
        }
      });
    }
    return el;
  };

  // nav getters
  for (const k of [
    "webdriver",
    "hardwareConcurrency",
    "maxTouchPoints",
    "languages",
    "plugins",
    "deviceMemory",
    "userAgent",
  ]) {
    try {
      const NavProto =
        (w.Navigator && w.Navigator.prototype) ||
        Object.getPrototypeOf(w.navigator);
      const d =
        Object.getOwnPropertyDescriptor(NavProto, k) ||
        Object.getOwnPropertyDescriptor(w.navigator, k);
      if (d?.get) {
        const og = d.get;
        Object.defineProperty(NavProto, k, {
          configurable: true,
          enumerable: true,
          get() {
            push("nav." + k);
            return og.call(this);
          },
        });
      }
    } catch {}
  }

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
  log.length = 0;

  const emptyFns = [() => {}, () => {}, () => {}, () => {}];
  const token = await new Promise((resolve) => {
    const t = setTimeout(() => resolve(null), 18000);
    let snap = null;
    w.botguard.a(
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

  const by = {};
  for (const e of log) by[e.k] = (by[e.k] || 0) + 1;
  return {
    bang: !!(token && token[0] === "!" && token.length > 800),
    len: token?.length,
    head: token?.slice(0, 48),
    hasAAAA: !!(token && token.includes("AAAA")),
    token,
    counts: by,
    sample: log.slice(0, 40),
    glParams: log.filter((e) => e.k === "gl.getParameter"),
    iframe: log.filter((e) => e.k === "iframe.realm"),
  };
}

// ---- chrome mint with SAME program from undici pack ----
async function mintChrome() {
  const browser = await puppeteer.launch({
    headless: "new",
    args: [
      "--disable-blink-features=AutomationControlled",
      "--proxy-server=http://127.0.0.1:7897",
    ],
  });
  try {
    const page = await browser.newPage();
    await page.setUserAgent(CHROME_UA);
    const aurl = OPENAUTH.authorizeBase + "ch" + Math.random().toString(36).slice(2);
    await page.goto(aurl, { waitUntil: "networkidle2", timeout: 60000 });
    const gl = await page.waitForSelector('a[href*="/google/authorize"]', {
      timeout: 10000,
    });
    await Promise.all([
      page
        .waitForNavigation({ waitUntil: "domcontentloaded", timeout: 60000 })
        .catch(() => {}),
      gl.click(),
    ]);
    await page.waitForSelector("#identifierId", { timeout: 30000 });
    await page.waitForFunction(() => window.botguard?.a, { timeout: 30000 });
    await page.type("#identifierId", acc.email, { delay: 8 });
    await new Promise((r) => setTimeout(r, 400));

    // Inject undici program into page mint
    const result = await page.evaluate(async (program, email) => {
      const log = [];
      const push = (k, extra) => {
        if (log.length < 400) log.push({ k, ...extra });
      };
      const oce = document.createElement.bind(document);
      document.createElement = function (tag, ...rest) {
        push("createElement", { tag: String(tag).toLowerCase() });
        const el = oce(tag, ...rest);
        if (String(tag).toLowerCase() === "canvas") {
          const og = el.getContext.bind(el);
          el.getContext = function (type, ...a) {
            push("getContext", {
              type: String(type),
              w: el.width,
              h: el.height,
            });
            const ctx = og(type, ...a);
            if (ctx && /webgl/i.test(String(type)) && !ctx.__h) {
              ctx.__h = true;
              const ogp = ctx.getParameter.bind(ctx);
              ctx.getParameter = function (p) {
                const v = ogp(p);
                push("gl.getParameter", {
                  p,
                  r: typeof v === "string" ? v.slice(0, 100) : v,
                });
                return v;
              };
              const oge = ctx.getExtension.bind(ctx);
              ctx.getExtension = function (n) {
                push("gl.getExtension", { n });
                return oge(n);
              };
            }
            return ctx;
          };
        }
        if (String(tag).toLowerCase() === "iframe") {
          setTimeout(() => {
            try {
              const cw = el.contentWindow;
              push("iframe.realm", {
                has: !!cw,
                sameFn: cw ? cw.Function === Function : null,
                sameDate: cw ? cw.Date === Date : null,
              });
            } catch (e) {
              push("iframe.err", { e: String(e) });
            }
          }, 0);
        }
        return el;
      };
      for (const k of [
        "webdriver",
        "hardwareConcurrency",
        "maxTouchPoints",
        "languages",
        "plugins",
        "deviceMemory",
        "userAgent",
      ]) {
        try {
          const d = Object.getOwnPropertyDescriptor(Navigator.prototype, k);
          if (d?.get) {
            const og = d.get;
            Object.defineProperty(Navigator.prototype, k, {
              configurable: true,
              get() {
                push("nav." + k);
                return og.call(this);
              },
            });
          }
        } catch {}
      }
      const el = document.querySelector("#identifierId");
      if (el) {
        el.value = email;
        el.setAttribute("data-initial-value", email);
      }
      log.length = 0;
      const emptyFns = [() => {}, () => {}, () => {}, () => {}];
      const token = await new Promise((resolve) => {
        const t = setTimeout(() => resolve(null), 16000);
        let snap = null;
        window.botguard.a(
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
      const by = {};
      for (const e of log) by[e.k] = (by[e.k] || 0) + 1;
      return {
        bang: !!(token && token[0] === "!" && token.length > 800),
        len: token?.length,
        head: token?.slice(0, 48),
        hasAAAA: !!(token && token.includes("AAAA")),
        token,
        counts: by,
        sample: log.slice(0, 40),
        glParams: log.filter((e) => e.k === "gl.getParameter"),
        iframe: log.filter((e) => e.k === "iframe.realm"),
      };
    }, pack.program, acc.email);

    return result;
  } finally {
    await browser.close().catch(() => {});
  }
}

const jsdom = await mintJsdom();
const chrome = await mintChrome();

const out = {
  programLen: pack.program.length,
  programHead: pack.program.slice(0, 40),
  prefix: pack.program.slice(0, 3),
  jsdom: {
    bang: jsdom.bang,
    len: jsdom.len,
    head: jsdom.head,
    hasAAAA: jsdom.hasAAAA,
    counts: jsdom.counts,
    glParams: jsdom.glParams,
    iframe: jsdom.iframe,
    sample: jsdom.sample,
  },
  chrome: {
    bang: chrome.bang,
    len: chrome.len,
    head: chrome.head,
    hasAAAA: chrome.hasAAAA,
    counts: chrome.counts,
    glParams: chrome.glParams,
    iframe: chrome.iframe,
    sample: chrome.sample,
  },
  binary: binDiff(decodeBang(jsdom.token), decodeBang(chrome.token)),
  mi: {},
};

if (jsdom.bang) out.mi.jsdom = await mi(jsdom.token);
if (chrome.bang) out.mi.chrome_undici = await mi(chrome.token);

if (out.mi.jsdom?.TL) {
  writeFileSync(
    S + "/mint-accept.json",
    JSON.stringify(
      {
        engine: "jsdom",
        bang: true,
        tokenLen: jsdom.len,
        tokenHead: jsdom.head,
        ...out.mi.jsdom,
        miStatus: out.mi.jsdom.status,
        ts: Date.now(),
        via: "mid_signal_ab",
      },
      null,
      2
    )
  );
}

writeFileSync(S + "/mid_signal_ab.json", JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
process.exit(out.mi.jsdom?.TL ? 0 : 1);
