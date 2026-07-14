/**
 * Passive (non-poisoning) mid-mint inventory: MutationObserver + Performance
 * entries only — no Date/crypto/createElement wraps (those kill bang).
 * Same undici program: jsdom gstatic+xga vs chrome cold. Write body hex + MI.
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
  mintBotguardToken,
} from "../src/botguardMint.js";
import {
  createFingerprintEnv,
  CHROME_UA,
  OPENAUTH,
  RPC,
  WINDOW_METRICS,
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
  if (!tok?.startsWith("!")) return null;
  let b = tok.slice(1).replace(/-/g, "+").replace(/_/g, "/");
  while (b.length % 4) b += "=";
  return Buffer.from(b, "base64");
}
function r52(tok) {
  const buf = decodeBang(tok);
  if (!buf) return null;
  for (let i = 85; i < 130 && i < buf.length - 8; i++) {
    if (buf[i] === 0x52) {
      const prev = buf.readUInt32BE(i - 4);
      const next = buf.readUInt32BE(i + 1);
      const bodyStart = i + 5;
      return {
        at: i,
        prev,
        next,
        hasAAAA: tok.includes("AAAA"),
        len: tok.length,
        bytes: buf.length,
        midHex: buf.subarray(5, 48).toString("hex"),
        bodyHex: buf
          .subarray(bodyStart, Math.min(bodyStart + 48, buf.length))
          .toString("hex"),
        headHex: buf.subarray(0, 16).toString("hex"),
      };
    }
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

// ---- session ----
const jar = new CookieJar();
const authUrl =
  OPENAUTH.authorizeBase + "pb" + Math.random().toString(36).slice(2);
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

// ---- jsdom: shipped mint + passive inventory ----
process.env.BOTGUARD_COLLECT_MS = "6000";
process.env.OPENCODE_MINT_CALL_F = "0";
const shell = html.replace(
  /<script\b([^>]*)\bsrc\s*=\s*(["'])([^"']*)\2([^>]*)>\s*<\/script>/gi,
  (full, pre, q, src, post) => {
    const attrs = String(pre) + String(post);
    if (/\bid\s*=\s*["']base-js["']/i.test(attrs) || /\bid\s*=\s*["']base-js["']/i.test(full))
      return full;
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

const jMut = { tags: [], counts: {} };
try {
  const mo = new w.MutationObserver((muts) => {
    for (const m of muts) {
      for (const n of m.addedNodes || []) {
        const tag = n.tagName?.toLowerCase?.();
        if (!tag) continue;
        jMut.counts[tag] = (jMut.counts[tag] || 0) + 1;
        if (jMut.tags.length < 40) jMut.tags.push(tag);
      }
    }
  });
  mo.observe(w.document.documentElement, { childList: true, subtree: true });
} catch (e) {
  jMut.err = e.message;
}

// Use shipped mintBotguardToken for real path
const jMint = await mintBotguardToken({
  ...pack,
  pageUrl,
  email: acc.email,
  html,
  cookie: jar.header(pageUrl),
});
const jTok = jMint.token;
const jR = r52(jTok);
const jMi = await mi(jar, jTok, wiz, pageUrl);

const jAfter = {
  canvas: [...w.document.querySelectorAll("canvas")].map((c) => ({
    w: c.width,
    h: c.height,
  })),
  audio: w.document.querySelectorAll("audio").length,
  video: w.document.querySelectorAll("video").length,
  iframe: w.document.querySelectorAll("iframe").length,
  outer: [w.outerWidth, w.outerHeight, w.innerWidth, w.innerHeight],
  dpr: w.devicePixelRatio,
  baseJs: !!w.document.getElementById("base-js"),
  WINDOW_METRICS,
};

// ---- chrome cold same program, passive only ----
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
    OPENAUTH.authorizeBase + "pbc" + Math.random().toString(36).slice(2);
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
      const mut = { tags: [], counts: {} };
      try {
        const mo = new MutationObserver((muts) => {
          for (const m of muts) {
            for (const n of m.addedNodes || []) {
              const tag = n.tagName?.toLowerCase?.();
              if (!tag) continue;
              mut.counts[tag] = (mut.counts[tag] || 0) + 1;
              if (mut.tags.length < 40) mut.tags.push(tag);
            }
          }
        });
        mo.observe(document.documentElement, { childList: true, subtree: true });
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
        }, 4500);
      });

      const after = {
        canvas: [...document.querySelectorAll("canvas")].map((c) => ({
          w: c.width,
          h: c.height,
        })),
        audio: document.querySelectorAll("audio").length,
        video: document.querySelectorAll("video").length,
        iframe: document.querySelectorAll("iframe").length,
        outer: [outerWidth, outerHeight, innerWidth, innerHeight],
        dpr: devicePixelRatio,
        baseJs: !!document.getElementById("base-js"),
      };
      // resource timing (passive)
      let res = [];
      try {
        res = performance.getEntriesByType("resource").slice(0, 20).map((e) => ({
          name: String(e.name).slice(0, 100),
          type: e.initiatorType,
        }));
      } catch {}
      return {
        tok,
        keys: Object.keys(bg),
        mut,
        after,
        res,
      };
    },
    pack.interpreter,
    pack.program,
    acc.email
  );
} finally {
  await browser.close().catch(() => {});
}

const cTok = cOut?.tok;
const cR = r52(cTok);
const cMi = await mi(jar, cTok, wiz, pageUrl);

const out = {
  programHead: pack.program.slice(0, 40),
  prefix: pack.program.slice(0, 4),
  programLen: pack.program.length,
  WINDOW_METRICS,
  jsdom: {
    loadVia: jMint.loadVia,
    r52: jR,
    mi: jMi,
    mut: jMut,
    after: jAfter,
    bang: !!jTok?.startsWith("!"),
  },
  chrome: {
    r52: cR,
    mi: cMi,
    keys: cOut?.keys,
    mut: cOut?.mut,
    after: cOut?.after,
    res: cOut?.res,
    bang: !!cTok?.startsWith("!"),
  },
  sharedMid: jR?.midHex && cR?.midHex ? jR.midHex === cR.midHex : null,
  bodyEqual: jR?.bodyHex && cR?.bodyHex ? jR.bodyHex === cR.bodyHex : null,
  sizeGap: jR?.next != null && cR?.next != null ? jR.next - cR.next : null,
};
writeFileSync(S + "/passive_body_probe.json", JSON.stringify(out, null, 2));
writeFileSync(
  S + "/mint-accept.json",
  JSON.stringify(
    {
      engine: "jsdom",
      bang: !!jTok?.startsWith("!"),
      tokenLen: jR?.len,
      hasAAAA: jR?.hasAAAA,
      programPrefix: pack.program.slice(0, 4),
      loadVia: jMint.loadVia,
      r52: jR && { prev: jR.prev, next: jR.next, hasAAAA: jR.hasAAAA },
      ...jMi,
      miStatus: jMi?.status,
      via: "passive_body_probe",
      chromeTL: !!cMi?.TL,
      sharedMid: out.sharedMid,
      sizeGap: out.sizeGap,
      outer: WINDOW_METRICS,
      onceTLFile: "mint-accept-once-TL-true.json",
      ts: Date.now(),
    },
    null,
    2
  )
);
console.log(JSON.stringify(out, null, 2));
process.exit(jMi?.TL ? 0 : 3);
