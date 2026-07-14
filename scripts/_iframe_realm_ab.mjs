/**
 * Compare iframe contentWindow realm: chrome cold (path_c) vs jsdom env.
 * Focus: bscframe load, Date/Function identity, webdriver, readyState.
 * Research + optional env fit validation.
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

function inventIframes(win) {
  return [...win.document.querySelectorAll("iframe")].slice(0, 6).map((f, i) => {
    try {
      const cw = f.contentWindow;
      return {
        i,
        src: String(f.src || f.getAttribute("src") || "").slice(0, 120),
        same: cw === win,
        dateSame: !!(cw && cw.Date === win.Date),
        fnSame: !!(cw && cw.Function === win.Function),
        webdriver: cw?.navigator?.webdriver,
        hasChrome: !!(cw && cw.chrome),
        href: (() => {
          try {
            return String(cw.location.href).slice(0, 80);
          } catch (e) {
            return "err:" + e.message;
          }
        })(),
        readyState: (() => {
          try {
            return cw.document.readyState;
          } catch {
            return null;
          }
        })(),
        parentIsWin: (() => {
          try {
            return cw.parent === win;
          } catch {
            return null;
          }
        })(),
      };
    } catch (e) {
      return { i, err: e.message };
    }
  });
}

const jar = new CookieJar();
const authUrl =
  OPENAUTH.authorizeBase + "ir" + Math.random().toString(36).slice(2);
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
    OPENAUTH.authorizeBase + "irc" + Math.random().toString(36).slice(2);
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
      const create = {};
      const srcSets = [];
      const oc = document.createElement.bind(document);
      document.createElement = function (tag, ...rest) {
        const el = oc(tag, ...rest);
        const t = String(tag).toLowerCase();
        create[t] = (create[t] || 0) + 1;
        if (t === "iframe") {
          try {
            const desc = Object.getOwnPropertyDescriptor(
              HTMLIFrameElement.prototype,
              "src"
            );
            if (desc?.set) {
              const os = desc.set;
              Object.defineProperty(el, "src", {
                configurable: true,
                enumerable: true,
                get() {
                  return desc.get ? desc.get.call(this) : this.getAttribute("src");
                },
                set(v) {
                  srcSets.push(String(v || "").slice(0, 120));
                  return os.call(this, v);
                },
              });
            }
          } catch {}
        }
        return el;
      };

      try {
        delete window.botguard;
      } catch {
        window.botguard = undefined;
      }
      eval(interp);
      const bg = window.botguard;
      if (!bg?.a) return { err: "no a", create };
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

      const iframes = [...document.querySelectorAll("iframe")]
        .slice(0, 6)
        .map((f, i) => {
          try {
            const cw = f.contentWindow;
            return {
              i,
              src: String(f.src || "").slice(0, 120),
              same: cw === window,
              dateSame: !!(cw && cw.Date === Date),
              fnSame: !!(cw && cw.Function === Function),
              webdriver: cw?.navigator?.webdriver,
              hasChrome: !!(cw && cw.chrome),
              href: (() => {
                try {
                  return String(cw.location.href).slice(0, 80);
                } catch (e) {
                  return "err:" + e.message;
                }
              })(),
              readyState: (() => {
                try {
                  return cw.document.readyState;
                } catch {
                  return null;
                }
              })(),
              parentIsWin: (() => {
                try {
                  return cw.parent === window;
                } catch {
                  return null;
                }
              })(),
            };
          } catch (e) {
            return { i, err: e.message };
          }
        });

      return {
        tok,
        keys: Object.keys(bg),
        create,
        srcSets,
        iframes,
        outer: [outerWidth, outerHeight, innerWidth, innerHeight],
        parentWebdriver: navigator.webdriver,
      };
    },
    pack.interpreter,
    pack.program,
    acc.email
  );
} finally {
  await browser.close().catch(() => {});
}

// ---- jsdom ----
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
// live headed outer from chrome-devtools reverse for size branch
Object.defineProperty(w, "outerWidth", {
  configurable: true,
  get: () => 1540,
});
Object.defineProperty(w, "outerHeight", {
  configurable: true,
  get: () => 1054,
});

const jCreate = {};
const jSrcSets = [];
const oc = w.document.createElement.bind(w.document);
w.document.createElement = function (tag, ...rest) {
  const el = oc(tag, ...rest);
  const t = String(tag).toLowerCase();
  jCreate[t] = (jCreate[t] || 0) + 1;
  if (t === "iframe") {
    try {
      const desc =
        Object.getOwnPropertyDescriptor(el, "src") ||
        Object.getOwnPropertyDescriptor(
          w.HTMLIFrameElement?.prototype || Object.getPrototypeOf(el),
          "src"
        );
      // wrap setAttribute for src
      const osa = el.setAttribute?.bind(el);
      if (osa) {
        el.setAttribute = function (name, value) {
          if (String(name).toLowerCase() === "src")
            jSrcSets.push(String(value || "").slice(0, 120));
          return osa(name, value);
        };
      }
    } catch {}
  }
  return el;
};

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

// wait a tick for any iframe load handlers
await new Promise((r) => setTimeout(r, 300));

const cR = r52(cOut?.tok);
const jR = r52(jTok);
const cMi = await mi(jar, cOut?.tok, wiz, pageUrl);
const jMi = await mi(jar, jTok, wiz, pageUrl);

const out = {
  programHead: pack.program.slice(0, 40),
  prefix: pack.program.slice(0, 4),
  programLen: pack.program.length,
  chrome: {
    bang: !!cOut?.tok?.startsWith("!"),
    r52: cR,
    mi: cMi,
    create: cOut?.create,
    srcSets: cOut?.srcSets,
    iframes: cOut?.iframes,
    outer: cOut?.outer,
    parentWebdriver: cOut?.parentWebdriver,
    keys: cOut?.keys,
  },
  jsdom: {
    bang: !!jTok?.startsWith("!"),
    r52: jR,
    mi: jMi,
    create: jCreate,
    srcSets: jSrcSets,
    iframes: inventIframes(w),
    outer: [w.outerWidth, w.outerHeight, w.innerWidth, w.innerHeight],
    parentWebdriver: w.navigator.webdriver,
    keys: bg ? Object.keys(bg) : null,
  },
  sharedMid: cR?.midHex && jR?.midHex ? cR.midHex === jR.midHex : null,
  bodyEqual: cR?.bodyHex && jR?.bodyHex ? cR.bodyHex === jR.bodyHex : null,
  gaps: {
    chromeHasBscframe: (cOut?.srcSets || []).some((s) => /bscframe/.test(s)),
    jsdomHasBscframe: jSrcSets.some((s) => /bscframe/.test(s)),
    chromeIframeN: cOut?.iframes?.length,
    jsdomIframeN: inventIframes(w).length,
  },
};
writeFileSync(S + "/iframe_realm_ab.json", JSON.stringify(out, null, 2));
console.log(
  JSON.stringify(
    {
      chromeTL: cMi?.TL,
      jsdomTL: jMi?.TL,
      sharedMid: out.sharedMid,
      cCreate: cOut?.create,
      jCreate,
      cSrc: cOut?.srcSets,
      jSrc: jSrcSets,
      cIframes: cOut?.iframes,
      jIframes: out.jsdom.iframes,
      cNext: cR?.next,
      jNext: jR?.next,
      gaps: out.gaps,
    },
    null,
    2
  )
);
if (jMi?.TL) {
  writeFileSync(
    S + "/mint-accept.json",
    JSON.stringify(
      {
        engine: "jsdom",
        bang: true,
        ...jMi,
        r52: jR,
        via: "iframe_realm_ab",
        ts: Date.now(),
      },
      null,
      2
    )
  );
}
process.exit(jMi?.TL ? 0 : 3);
