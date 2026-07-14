/**
 * Hypothesis: layout[5][3] == 1 when screen.availHeight === screen.height
 * (no taskbar / chrome headless full avail). jsdom has 1392 vs 1440.
 * Fix availHeight=1440, capture exact [9,...] layout + MI.
 */
import { readFileSync, writeFileSync } from "node:fs";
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
  SCREEN_PROPS,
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
    OPENAUTH.authorizeBase + "ah" + Math.random().toString(36).slice(2);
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

function patchScreen(w, availH) {
  const set = (obj, k, v) => {
    try {
      Object.defineProperty(obj, k, {
        configurable: true,
        enumerable: true,
        get: () => v,
      });
      return true;
    } catch {
      try {
        obj[k] = v;
        return true;
      } catch {
        return false;
      }
    }
  };
  const scr = w.screen;
  const proto = Object.getPrototypeOf(scr);
  const ok = {
    own: set(scr, "availHeight", availH),
    proto: proto ? set(proto, "availHeight", availH) : false,
    heightOwn: set(scr, "height", 1440),
    widthOwn: set(scr, "width", 2560),
    availW: set(scr, "availWidth", 2560),
  };
  // also reassign win.screen if needed
  try {
    Object.defineProperty(w, "screen", {
      configurable: true,
      get: () => scr,
    });
  } catch {}
  return {
    ok,
    read: [scr.width, scr.height, scr.availWidth, scr.availHeight],
  };
}

async function mint(sess, label, { availH, outerH } = {}) {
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

  const layouts = [];
  const ojs = w.JSON.stringify.bind(w.JSON);
  w.JSON.stringify = function (v, ...a) {
    const s = ojs(v, ...a);
    if (s.startsWith("[9,1,") || /^\[9,/.test(s)) {
      if (layouts.length < 10) layouts.push(s.slice(0, 120));
    }
    return s;
  };

  const patch =
    availH != null
      ? patchScreen(w, availH)
      : {
          read: [
            w.screen.width,
            w.screen.height,
            w.screen.availWidth,
            w.screen.availHeight,
          ],
        };
  if (outerH != null) {
    Object.defineProperty(w, "outerHeight", {
      configurable: true,
      get: () => outerH,
    });
    Object.defineProperty(w, "outerWidth", {
      configurable: true,
      get: () => 1898,
    });
  }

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
  let flag = null;
  for (const s of layouts) {
    const m = s.match(/\[1,1,null,(\d+)\]/);
    if (m) flag = Number(m[1]);
  }
  return {
    label,
    flag,
    layouts,
    bang: !!tok?.startsWith("!"),
    r52: r52(tok),
    mi: accept,
    patch,
    screenRead: [
      w.screen.width,
      w.screen.height,
      w.screen.availWidth,
      w.screen.availHeight,
    ],
    outer: [w.outerWidth, w.outerHeight],
    SCREEN_PROPS_avail: SCREEN_PROPS.availHeight,
  };
}

const rows = [];
for (const v of [
  { label: "baseline_1392", availH: null, outerH: null },
  { label: "avail_1440", availH: 1440, outerH: null },
  { label: "avail_1440_outer2058", availH: 1440, outerH: 2058 },
  { label: "avail_eq_height_only", availH: 1440, outerH: 1058 },
]) {
  const sess = await open();
  const row = await mint(sess, v.label, v);
  rows.push(row);
  console.log(
    JSON.stringify({
      label: row.label,
      flag: row.flag,
      layouts: row.layouts,
      TL: row.mi?.TL,
      uicd: row.mi?.uicd,
      AAAA: row.r52?.hasAAAA,
      next: row.r52?.next,
      bang: row.bang,
      screenRead: row.screenRead,
      outer: row.outer,
    })
  );
  if (row.mi?.TL) {
    writeFileSync(
      S + "/mint-accept.json",
      JSON.stringify(
        {
          engine: "jsdom",
          bang: true,
          tokenLen: row.r52?.len,
          hasAAAA: row.r52?.hasAAAA,
          loadVia: "interpreter",
          r52: row.r52,
          ...row.mi,
          via: "flag_availheight:" + row.label,
          flag: row.flag,
          layouts: row.layouts,
          ts: Date.now(),
        },
        null,
        2
      )
    );
    break;
  }
}

writeFileSync(
  S + "/flag_availheight.json",
  JSON.stringify(
    {
      rows: rows.map((r) => ({
        label: r.label,
        flag: r.flag,
        layouts: r.layouts,
        TL: r.mi?.TL,
        uicd: r.mi?.uicd,
        AAAA: r.r52?.hasAAAA,
        next: r.r52?.next,
        bang: r.bang,
        screenRead: r.screenRead,
        bodyHex: r.r52?.bodyHex,
      })),
      flag1: rows.filter((r) => r.flag === 1).map((r) => r.label),
      tl: rows.filter((r) => r.mi?.TL).map((r) => r.label),
    },
    null,
    2
  )
);
process.exit(rows.some((r) => r.mi?.TL) ? 0 : 3);
