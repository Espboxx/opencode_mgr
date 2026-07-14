/**
 * Path-C oracle (research only): same undici program+cookies.
 * 1) open OpenAuth → identifier HTML (undici jar)
 * 2) chrome cold re-eval pack.interpreter+program → bang token
 * 3) jsdom same program → bang token
 * 4) both MI via SAME undici jar+wiz
 * Proves residual is token host quality when chrome TL / jsdom uicd.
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
  return { hasAAAA: tok?.includes("AAAA"), len: tok?.length };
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
  OPENAUTH.authorizeBase + "pc" + Math.random().toString(36).slice(2);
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

// ---- chrome cold: navigate OpenAuth (own cookies) but mint SAME undici program ----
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
  // match live headed metrics from chrome-devtools reverse
  await page.setViewport({ width: 1525, height: 904, deviceScaleFactor: 1.5 });
  const aurl =
    OPENAUTH.authorizeBase + "pcc" + Math.random().toString(36).slice(2);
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

  // inventory surface before cold mint
  const surface = await page.evaluate(() => ({
    outer: [outerWidth, outerHeight, innerWidth, innerHeight],
    dpr: devicePixelRatio,
    screen: [screen.width, screen.height, screen.availWidth, screen.availHeight],
    keys: window.botguard ? Object.keys(window.botguard) : null,
    baseJs: !!document.getElementById("base-js"),
    scriptN: document.scripts.length,
  }));

  cOut = await page.evaluate(
    async (interp, program, email) => {
      const mut = { counts: {} };
      try {
        const mo = new MutationObserver((muts) => {
          for (const m of muts) {
            for (const n of m.addedNodes || []) {
              const tag = n.tagName?.toLowerCase?.();
              if (tag) mut.counts[tag] = (mut.counts[tag] || 0) + 1;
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
      if (!bg?.a) return { err: "no a", keys: bg && Object.keys(bg), mut };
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
  cOut.surfaceBefore = surface;
} finally {
  await browser.close().catch(() => {});
}

// ---- jsdom same program ----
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
// Match chrome cold actual outer (headless path_c = 1898x2058; headed live = 1540x1054).
// Prefer chrome-measured metrics so body A/B is not confounded by outer mismatch.
const cOuterMatch = cOut?.outer || [1898, 1058, 1525, 904];
Object.defineProperty(w, "outerWidth", {
  configurable: true,
  get: () => cOuterMatch[0],
});
Object.defineProperty(w, "outerHeight", {
  configurable: true,
  get: () => cOuterMatch[1],
});
Object.defineProperty(w, "innerWidth", {
  configurable: true,
  get: () => cOuterMatch[2] ?? 1525,
});
Object.defineProperty(w, "innerHeight", {
  configurable: true,
  get: () => cOuterMatch[3] ?? 904,
});
try {
  Object.defineProperty(w.screen, "availHeight", {
    configurable: true,
    get: () => cOut?.screen?.[3] ?? 1440,
  });
} catch {}

const jMut = { counts: {} };
try {
  const mo = new w.MutationObserver((muts) => {
    for (const m of muts) {
      for (const n of m.addedNodes || []) {
        const tag = n.tagName?.toLowerCase?.();
        if (tag) jMut.counts[tag] = (jMut.counts[tag] || 0) + 1;
      }
    }
  });
  mo.observe(w.document.documentElement, { childList: true, subtree: true });
} catch (e) {
  jMut.err = e.message;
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

const cTok = cOut?.tok;
const cR = r52(cTok);
const jR = r52(jTok);
const cMi = await mi(jar, cTok, wiz, pageUrl);
const jMi = await mi(jar, jTok, wiz, pageUrl);

// binary first diverge after shared mid region
function diverge(a, b) {
  if (!a || !b) return null;
  let i = 0;
  const n = Math.min(a.length, b.length);
  while (i < n && a[i] === b[i]) i++;
  return {
    at: i,
    a: a.slice(i, i + 16),
    b: b.slice(i, i + 16),
    aLen: a.length,
    bLen: b.length,
  };
}

const out = {
  programHead: pack.program.slice(0, 48),
  prefix: pack.program.slice(0, 4),
  programLen: pack.program.length,
  chrome: {
    bang: !!cTok?.startsWith("!"),
    r52: cR,
    mi: cMi,
    keys: cOut?.keys,
    mut: cOut?.mut,
    outer: cOut?.outer,
    screen: cOut?.screen,
    dpr: cOut?.dpr,
    surfaceBefore: cOut?.surfaceBefore,
    err: cOut?.err,
  },
  jsdom: {
    bang: !!jTok?.startsWith("!"),
    r52: jR,
    mi: jMi,
    keys: bg ? Object.keys(bg) : null,
    mut: jMut,
    outer: [w.outerWidth, w.outerHeight, w.innerWidth, w.innerHeight],
    screen: [
      w.screen.width,
      w.screen.height,
      w.screen.availWidth,
      w.screen.availHeight,
    ],
  },
  sharedMid: cR?.midHex && jR?.midHex ? cR.midHex === jR.midHex : null,
  bodyEqual: cR?.bodyHex && jR?.bodyHex ? cR.bodyHex === jR.bodyHex : null,
  bodyDiverge: diverge(cR?.bodyHex, jR?.bodyHex),
  conclusion:
    cMi?.TL && !jMi?.TL
      ? "path_c host residual: chrome TL jsdom uicd same program+jar"
      : cMi?.TL && jMi?.TL
        ? "both TL"
        : !cMi?.TL
          ? "chrome also uicd"
          : "mixed",
};

writeFileSync(S + "/path_c_same_jar.json", JSON.stringify(out, null, 2));

if (jMi?.TL) {
  writeFileSync(
    S + "/mint-accept.json",
    JSON.stringify(
      {
        engine: "jsdom",
        bang: true,
        ...jMi,
        r52: jR,
        via: "path_c_same_jar:jsdom",
        ts: Date.now(),
      },
      null,
      2
    )
  );
} else {
  writeFileSync(
    S + "/mint-accept.json",
    JSON.stringify(
      {
        engine: "jsdom",
        bang: !!jTok?.startsWith("!"),
        TL: false,
        uicd: true,
        r52: jR,
        chromeTL: !!cMi?.TL,
        sharedMid: out.sharedMid,
        bodyEqual: out.bodyEqual,
        residual: "0x52 body host digest",
        via: "path_c_same_jar",
        ts: Date.now(),
      },
      null,
      2
    )
  );
}

console.log(
  JSON.stringify(
    {
      conclusion: out.conclusion,
      chromeTL: cMi?.TL,
      jsdomTL: jMi?.TL,
      sharedMid: out.sharedMid,
      bodyEqual: out.bodyEqual,
      cNext: cR?.next,
      jNext: jR?.next,
      cOuter: cOut?.outer,
      jOuter: [w.outerWidth, w.outerHeight],
      cMut: cOut?.mut,
      jMut,
      bodyDiverge: out.bodyDiverge,
    },
    null,
    2
  )
);
process.exit(jMi?.TL ? 0 : 3);
