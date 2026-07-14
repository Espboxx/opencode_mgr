/**
 * A/B: is layout[5][3] causal for MI, or only correlated telemetry?
 * 1) jsdom mint, rewrite JSON layout flag 0→1 before emit (streamz only)
 * 2) chrome mint, rewrite flag 1→0 — if still TL, layout JSON is not MI input
 * 3) recover _.x.Fe source snippet for flag bit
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
    OPENAUTH.authorizeBase + "rw" + Math.random().toString(36).slice(2);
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

function installLayoutRewrite(win, mode) {
  // mode: 'force1' | 'force0' | 'observe'
  const layouts = [];
  const ojs = win.JSON.stringify.bind(win.JSON);
  win.JSON.stringify = function (v, ...a) {
    // rewrite array in-place if it's the layout shape
    try {
      if (
        Array.isArray(v) &&
        v[0] === 9 &&
        Array.isArray(v[5]) &&
        v[5].length >= 4
      ) {
        const before = v[5][3];
        if (mode === "force1") v[5][3] = 1;
        if (mode === "force0") v[5][3] = 0;
        layouts.push({
          before,
          after: v[5][3],
          s: ojs(v).slice(0, 120),
        });
      }
    } catch {}
    const s = ojs(v, ...a);
    if (s.startsWith("[9,") && layouts.length < 8 && !layouts.some((x) => x.s === s.slice(0, 120))) {
      layouts.push({ s: s.slice(0, 120) });
    }
    return s;
  };
  return layouts;
}

async function mintJsdom(sess, mode) {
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
  const layouts = installLayoutRewrite(w, mode);
  Object.defineProperty(w, "outerHeight", {
    configurable: true,
    get: () => 2058,
  });
  Object.defineProperty(w, "outerWidth", {
    configurable: true,
    get: () => 1898,
  });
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
  const tok = await new Promise((resolve) => {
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
  const accept = await mi(sess.jar, tok, sess.wiz, sess.pageUrl);
  return {
    mode,
    bang: !!tok?.startsWith("!"),
    r52: r52(tok),
    mi: accept,
    layouts: layouts.slice(0, 6),
  };
}

async function mintChrome(sess, mode) {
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
    await page.setViewport({
      width: 1525,
      height: 904,
      deviceScaleFactor: 1.5,
    });
    const aurl =
      OPENAUTH.authorizeBase + "rwc" + Math.random().toString(36).slice(2);
    await page.goto(aurl, { waitUntil: "networkidle2", timeout: 90000 });
    await page.waitForSelector('a[href*="/google/authorize"]', {
      timeout: 15000,
    });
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

    const out = await page.evaluate(
      async (interp, program, email, mode) => {
        const layouts = [];
        const ojs = JSON.stringify.bind(JSON);
        JSON.stringify = function (v, ...a) {
          try {
            if (
              Array.isArray(v) &&
              v[0] === 9 &&
              Array.isArray(v[5]) &&
              v[5].length >= 4
            ) {
              const before = v[5][3];
              if (mode === "force1") v[5][3] = 1;
              if (mode === "force0") v[5][3] = 0;
              layouts.push({
                before,
                after: v[5][3],
                s: ojs(v).slice(0, 120),
              });
            }
          } catch {}
          return ojs(v, ...a);
        };
        // capture Fe source if present
        let feSrc = null;
        try {
          if (typeof _ !== "undefined" && _?.x?.Fe)
            feSrc = String(_.x.Fe).slice(0, 2500);
        } catch {}
        try {
          delete window.botguard;
        } catch {
          window.botguard = undefined;
        }
        eval(interp);
        const bg = window.botguard;
        if (!bg?.a) return { err: "no a", layouts, feSrc };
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
        return {
          tok,
          layouts,
          feSrc,
          keys: Object.keys(bg),
        };
      },
      sess.pack.interpreter,
      sess.pack.program,
      acc.email,
      mode
    );
    const accept = await mi(sess.jar, out.tok, sess.wiz, sess.pageUrl);
    return {
      mode,
      bang: !!out.tok?.startsWith("!"),
      r52: r52(out.tok),
      mi: accept,
      layouts: out.layouts?.slice?.(0, 6),
      feSrc: out.feSrc,
      keys: out.keys,
      err: out.err,
    };
  } finally {
    await browser.close().catch(() => {});
  }
}

const sess = await open();
const results = {};

// jsdom: observe, force1
results.jsdom_observe = await mintJsdom(sess, "observe");
console.log(
  "jsdom_observe",
  JSON.stringify({
    TL: results.jsdom_observe.mi?.TL,
    layouts: results.jsdom_observe.layouts,
    next: results.jsdom_observe.r52?.next,
  })
);

const sess2 = await open();
results.jsdom_force1 = await mintJsdom(sess2, "force1");
console.log(
  "jsdom_force1",
  JSON.stringify({
    TL: results.jsdom_force1.mi?.TL,
    layouts: results.jsdom_force1.layouts,
    next: results.jsdom_force1.r52?.next,
  })
);

// chrome: force0 (if still TL => layout JSON not causal for MI)
const sess3 = await open();
results.chrome_force0 = await mintChrome(sess3, "force0");
console.log(
  "chrome_force0",
  JSON.stringify({
    TL: results.chrome_force0.mi?.TL,
    layouts: results.chrome_force0.layouts,
    next: results.chrome_force0.r52?.next,
    feHead: results.chrome_force0.feSrc?.slice?.(0, 200),
  })
);

const sess4 = await open();
results.chrome_observe = await mintChrome(sess4, "observe");
console.log(
  "chrome_observe",
  JSON.stringify({
    TL: results.chrome_observe.mi?.TL,
    layouts: results.chrome_observe.layouts,
    next: results.chrome_observe.r52?.next,
  })
);

const conclusion = {
  jsdomForce1TL: !!results.jsdom_force1.mi?.TL,
  chromeForce0TL: !!results.chrome_force0.mi?.TL,
  chromeObserveTL: !!results.chrome_observe.mi?.TL,
  // if chrome force0 still TL => streamz layout JSON not MI input
  layoutJsonCausal:
    results.chrome_force0.mi?.TL === false &&
    results.chrome_observe.mi?.TL === true
      ? "maybe_causal"
      : results.chrome_force0.mi?.TL === true
        ? "not_causal_streamz_only"
        : "inconclusive",
};

const out = { results, conclusion };
writeFileSync(S + "/layout_flag_rewrite_mi.json", JSON.stringify(out, null, 2));
if (results.chrome_force0.feSrc) {
  writeFileSync(S + "/fe_src_snippet.txt", results.chrome_force0.feSrc);
}
if (results.jsdom_force1.mi?.TL) {
  writeFileSync(
    S + "/mint-accept.json",
    JSON.stringify(
      {
        engine: "jsdom",
        bang: true,
        TL: true,
        uicd: false,
        via: "layout_flag_rewrite force1",
        r52: results.jsdom_force1.r52,
        layouts: results.jsdom_force1.layouts,
        ts: Date.now(),
      },
      null,
      2
    )
  );
}
console.log(JSON.stringify(conclusion, null, 2));
process.exit(results.jsdom_force1.mi?.TL ? 0 : 3);
