/**
 * Inject chrome layout / streamz JSON during mint; measure r52 + MI.
 * chrome body_writers: 4× JSON incl [9,1,1.5,[null,2160,3840],...]
 * jsdom: jsonN=0 → bloated body. Force-feed same strings during collect.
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
  SCREEN_PROPS,
} from "../src/env.js";
import {
  assertMiAcceptsToken,
  buildMi613eParams,
} from "../src/protocolLoginZero.js";
import { parseAccounts } from "../src/accountParser.js";

const S =
  process.env.OPENCODE_SCRATCH ||
  "C:/Users/93715/AppData/Local/Temp/grok-goal-449fced5b757/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
installProxy(resolveProxy());
process.env.OPENCODE_BSC_BLANK_FAIL = "0";
process.env.BOTGUARD_COLLECT_MS = "6000";

const LAYOUT = [
  9,
  1,
  WINDOW_METRICS.devicePixelRatio,
  [null, SCREEN_PROPS.height * WINDOW_METRICS.devicePixelRatio, SCREEN_PROPS.width * WINDOW_METRICS.devicePixelRatio],
  [null, WINDOW_METRICS.innerHeight, WINDOW_METRICS.innerWidth],
  [1, 1, null, 1],
  [0, 0, 0],
];

function r52full(tok) {
  if (!tok?.startsWith("!")) return null;
  let b = tok.slice(1).replace(/-/g, "+").replace(/_/g, "/");
  while (b.length % 4) b += "=";
  const buf = Buffer.from(b, "base64");
  for (let i = 85; i < 140 && i < buf.length - 8; i++) {
    if (buf[i] !== 0x52) continue;
    const next = buf.readUInt32BE(i + 1);
    if (next <= 0 || next > 4000) continue;
    const payload = buf.subarray(i + 5, Math.min(i + 5 + next, buf.length));
    return {
      prev: buf.readUInt32BE(i - 4),
      next,
      hasAAAA: tok.includes("AAAA"),
      len: tok.length,
      marker: payload.subarray(0, 6).toString("hex"),
      bodyLen: Math.max(0, payload.length - 6),
      body: payload.subarray(6).toString("hex").slice(0, 80),
    };
  }
  return null;
}

async function session() {
  const jar = new CookieJar();
  const auth =
    OPENAUTH.authorizeBase + "il" + Math.random().toString(36).slice(2);
  let r = await jarFetch(jar, auth);
  r = await jarFetch(jar, OPENAUTH.googleAuthorize, { referer: auth });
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
    pack: extractBotguardPack(html),
    wiz: extractWizContext(html, pageUrl),
  };
}

async function mi(sess, tok) {
  if (!tok?.startsWith("!")) return { err: "no bang" };
  const p = buildMi613eParams({
    email: acc.email,
    bgToken: tok,
    wiz: sess.wiz,
  });
  const url = batchUrl({
    rpcids: RPC.email,
    sourcePath: RPC.sourceIdentifier,
    fSid: sess.wiz.fSid,
    bl: sess.wiz.bl,
    dsh: sess.wiz.dsh,
    hl: "zh-CN",
  });
  const body = batchBody(RPC.email, p, wizSafe(sess.wiz), sess.wiz.at);
  // fix: batchBody uses wiz.at
  const body2 = batchBody(RPC.email, p, sess.wiz.at);
  const res = await googleBatch(sess.jar, {
    url,
    dsh: sess.wiz.dsh,
    body: body2,
    referer: sess.pageUrl,
  });
  return assertMiAcceptsToken(await res.text());
}
function wizSafe() {}

async function mintWithInject(mode) {
  const sess = await session();
  const shell = sess.html.replace(
    /<script\b([^>]*)\bsrc\s*=\s*(["'])([^"']*)\2([^>]*)>\s*<\/script>/gi,
    (full, pre, q, src, post) => {
      const attrs = String(pre) + String(post);
      if (/\bid\s*=\s*["']base-js["']/i.test(attrs)) {
        return (
          "<script" +
          pre +
          ' id="base-js" data-src=' +
          q +
          src +
          q +
          post +
          "></script>"
        );
      }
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
      } catch {
        /* ignore */
      }
  }

  const jsonLog = [];
  const ojs = w.JSON.stringify.bind(w.JSON);
  w.JSON.stringify = function (v, ...a) {
    const s = ojs(v, ...a);
    if (s.length > 30 && jsonLog.length < 20)
      jsonLog.push({ len: s.length, head: s.slice(0, 90) });
    return s;
  };

  let dateNow = 0;
  const odn = w.Date.now.bind(w.Date);
  w.Date.now = function now() {
    dateNow++;
    return odn();
  };

  w.eval(sess.pack.interpreter);
  const bg = w.botguard;
  const el = w.document.querySelector("#identifierId");
  if (el) {
    el.value = acc.email;
    el.setAttribute("data-initial-value", acc.email);
  }

  // inject modes
  if (mode.includes("layout")) {
    // fire chrome layout vector twice (body_writers chrome does ×2)
    try {
      w.JSON.stringify(LAYOUT);
      w.JSON.stringify(LAYOUT);
    } catch {
      /* ignore */
    }
  }
  if (mode.includes("streamz")) {
    try {
      w.JSON.stringify([
        0,
        "xK4gQc",
        2,
        "POST",
        0,
        "V1GM4b",
        2,
        "/v3/signin/_/AccountsSignInUi/browserinfo",
        0,
        "OWXEXe",
      ]);
      w.JSON.stringify([0, "IE0Oi", 2, "4", 0, "cESSm", 2, "f.mt", 0, "OWXEXe"]);
    } catch {
      /* ignore */
    }
  }
  if (mode.includes("extraDate")) {
    // pad Date.now to chrome ~9
    for (let i = 0; i < 3; i++) w.Date.now();
  }
  if (mode.includes("extraDpr")) {
    void w.devicePixelRatio;
    void w.devicePixelRatio;
    void w.innerWidth;
    void w.innerWidth;
    void w.innerHeight;
    void w.innerHeight;
    void w.outerWidth;
    void w.outerHeight;
  }
  if (mode.includes("extraUa")) {
    void w.navigator.userAgent;
    void w.navigator.userAgent;
    void w.navigator.userAgent;
    void w.navigator.plugins;
    void w.navigator.plugins;
  }

  // schedule inject during collect (BG may capture late)
  if (mode.includes("lateLayout")) {
    setTimeout(() => {
      try {
        w.JSON.stringify(LAYOUT);
        w.JSON.stringify(LAYOUT);
      } catch {
        /* ignore */
      }
    }, 100);
    setTimeout(() => {
      try {
        w.JSON.stringify(LAYOUT);
      } catch {
        /* ignore */
      }
    }, 2000);
  }

  let fCalled = false;
  const callF = () => {
    if (fCalled || typeof bg.f !== "function") return;
    try {
      bg.f(() => {});
      fCalled = true;
    } catch {
      /* ignore */
    }
  };
  const ap = w.Array.prototype.push;
  w.Array.prototype.push = function (...args) {
    const r = ap.apply(this, args);
    if (args[0] === 15) {
      Promise.resolve().then(callF);
      setTimeout(callF, 0);
    }
    return r;
  };
  for (const ms of [40, 100, 200, 300]) setTimeout(callF, ms);

  const empty = [() => {}, () => {}, () => {}, () => {}];
  const tok = await new Promise((resolve) => {
    const t = setTimeout(() => resolve(null), 16000);
    let snap = null;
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
      empty
    );
    setTimeout(() => {
      if (typeof snap === "function") {
        snap(
          (t2) => {
            clearTimeout(t);
            resolve(String(t2));
          },
          [null, null, null, null]
        );
      } else {
        clearTimeout(t);
        resolve(null);
      }
    }, 5500);
  });

  const accept = await mi(sess, tok);
  return {
    mode,
    prefix: sess.pack.program.slice(0, 4),
    r52: r52full(tok),
    mi: accept,
    dateNow,
    jsonN: jsonLog.length,
    json: jsonLog.slice(0, 8),
    layoutStr: JSON.stringify(LAYOUT),
  };
}

const modes = [
  "baseline",
  "layout",
  "layout+streamz",
  "layout+streamz+extraDate+extraDpr+extraUa",
  "lateLayout+layout+streamz+extraDate",
];
const rows = [];
for (const m of modes) {
  try {
    rows.push(await mintWithInject(m));
  } catch (e) {
    rows.push({ mode: m, err: String(e?.stack || e).slice(0, 300) });
  }
}

writeFileSync(S + "/inject_layout_mint.json", JSON.stringify({ rows }, null, 2));
console.log(
  JSON.stringify(
    rows.map((r) => ({
      mode: r.mode,
      err: r.err,
      TL: r.mi?.TL,
      uicd: r.mi?.uicd,
      r52: r.r52 && {
        prev: r.r52.prev,
        next: r.r52.next,
        bodyLen: r.r52.bodyLen,
        AAAA: r.r52.hasAAAA,
      },
      dateNow: r.dateNow,
      jsonN: r.jsonN,
    })),
    null,
    2
  )
);

if (rows.some((r) => r.mi?.TL)) {
  const hit = rows.find((r) => r.mi?.TL);
  writeFileSync(
    S + "/mint-accept.json",
    JSON.stringify(
      {
        engine: "jsdom",
        TL: true,
        uicd: false,
        via: "inject_layout:" + hit.mode,
        r52: hit.r52,
        ts: Date.now(),
      },
      null,
      2
    )
  );
}
process.exit(rows.some((r) => r.mi?.TL) ? 0 : 3);
