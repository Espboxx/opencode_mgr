/**
 * Path-C follow-up: force jsdom outer to chrome cold actual (1898x2058 from
 * path_c_same_jar) and log chrome script injects during mint.
 * Research only.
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
  OPENAUTH.authorizeBase + "po" + Math.random().toString(36).slice(2);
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

// chrome cold with script inventory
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
    OPENAUTH.authorizeBase + "poc" + Math.random().toString(36).slice(2);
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
      const scripts = [];
      const mut = { counts: {} };
      try {
        const mo = new MutationObserver((muts) => {
          for (const m of muts) {
            for (const n of m.addedNodes || []) {
              const tag = n.tagName?.toLowerCase?.();
              if (!tag) continue;
              mut.counts[tag] = (mut.counts[tag] || 0) + 1;
              if (tag === "script" && scripts.length < 10) {
                scripts.push({
                  src: String(n.src || "").slice(0, 160),
                  id: n.id || "",
                  textLen: (n.textContent || "").length,
                  textHead: String(n.textContent || "")
                    .replace(/\s+/g, " ")
                    .slice(0, 80),
                });
              }
              if (tag === "iframe" && scripts.length < 20) {
                scripts.push({
                  kind: "iframe",
                  src: String(n.src || "").slice(0, 120),
                  name: n.name || "",
                });
              }
            }
          }
        });
        mo.observe(document.documentElement, {
          childList: true,
          subtree: true,
        });
      } catch (e) {
        mut.err = e.message;
      }

      try {
        delete window.botguard;
      } catch {
        window.botguard = undefined;
      }
      eval(interp);
      const bg = window.botguard;
      if (!bg?.a) return { err: "no a", mut, scripts };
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
        mut,
        scripts,
        outer: [outerWidth, outerHeight, innerWidth, innerHeight],
        dpr: devicePixelRatio,
        screen: [
          screen.width,
          screen.height,
          screen.availWidth,
          screen.availHeight,
        ],
      };
    },
    pack.interpreter,
    pack.program,
    acc.email
  );
} finally {
  await browser.close().catch(() => {});
}

const chromeOuter = cOut?.outer || [1898, 2058, 1525, 904];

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
  const accept = await mi(jar, tok, wiz, pageUrl);
  return {
    label,
    bang: !!tok?.startsWith("!"),
    r52: r52(tok),
    mi: accept,
    outer: [w.outerWidth, w.outerHeight, w.innerWidth, w.innerHeight],
    keys: bg ? Object.keys(bg) : null,
  };
}

const cR = r52(cOut?.tok);
const cMi = await mi(jar, cOut?.tok, wiz, pageUrl);

const jMatch = await mintJsdom("jsdom_match_chrome_outer", chromeOuter);
const j1540 = await mintJsdom("jsdom_live_1540", [1540, 1054, 1525, 904]);
const j1898_1058 = await mintJsdom("jsdom_shipped_1898x1058", [
  1898, 1058, 1525, 904,
]);

const out = {
  programHead: pack.program.slice(0, 40),
  prefix: pack.program.slice(0, 4),
  programLen: pack.program.length,
  chrome: {
    bang: !!cOut?.tok?.startsWith("!"),
    r52: cR,
    mi: cMi,
    outer: cOut?.outer,
    screen: cOut?.screen,
    mut: cOut?.mut,
    scripts: cOut?.scripts,
    keys: cOut?.keys,
  },
  jsdom: [jMatch, j1540, j1898_1058].map((r) => ({
    label: r.label,
    TL: r.mi?.TL,
    uicd: r.mi?.uicd,
    AAAA: r.r52?.hasAAAA,
    next: r.r52?.next,
    bang: r.bang,
    outer: r.outer,
    bodyHex: r.r52?.bodyHex,
    midHex: r.r52?.midHex,
  })),
  sharedMidMatch:
    cR?.midHex && jMatch.r52?.midHex
      ? cR.midHex === jMatch.r52.midHex
      : null,
  bodyEqualMatch:
    cR?.bodyHex && jMatch.r52?.bodyHex
      ? cR.bodyHex === jMatch.r52.bodyHex
      : null,
};
writeFileSync(S + "/path_c_outer_match.json", JSON.stringify(out, null, 2));
console.log(
  JSON.stringify(
    {
      chromeTL: cMi?.TL,
      chromeOuter: cOut?.outer,
      chromeScripts: cOut?.scripts,
      chromeMut: cOut?.mut,
      cNext: cR?.next,
      jsdom: out.jsdom,
      sharedMidMatch: out.sharedMidMatch,
      bodyEqualMatch: out.bodyEqualMatch,
    },
    null,
    2
  )
);
const anyTl = [jMatch, j1540, j1898_1058].find((r) => r.mi?.TL);
process.exit(anyTl ? 0 : 3);
