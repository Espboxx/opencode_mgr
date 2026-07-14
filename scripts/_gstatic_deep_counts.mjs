/**
 * Gstatic mint with in-window host counters (Date, st, json layout, dpr, plugins).
 * Goal: match chrome layout JSON + Date.now×9 + st 30000 for compact TL body.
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
  extractAccountsSignInUiScriptUrl,
} from "../src/botguardMint.js";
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
import { fetch as ufetch, getGlobalDispatcher } from "undici";

const S =
  process.env.OPENCODE_SCRATCH ||
  "C:/Users/93715/AppData/Local/Temp/grok-goal-449fced5b757/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
installProxy(resolveProxy());
process.env.OPENCODE_BSC_BLANK_FAIL = "0";

function installGstaticMarkers(win, gstaticUrl) {
  if (!win || !gstaticUrl) return;
  try {
    win._F_jsUrl = gstaticUrl;
    if (!win._) win._ = {};
    if (!win._.ia) win._.ia = {};
    win._.ia._F_jsUrl = gstaticUrl;
  } catch {
    /* ignore */
  }
  try {
    const el = win.document?.getElementById?.("base-js");
    if (el) el.setAttribute("data-src", gstaticUrl);
  } catch {
    /* ignore */
  }
}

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
    OPENAUTH.authorizeBase + "gd" + Math.random().toString(36).slice(2);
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
    gstaticUrl: extractAccountsSignInUiScriptUrl(html),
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
  const body = batchBody(RPC.email, p, sess.wiz.at);
  const res = await googleBatch(sess.jar, {
    url,
    dsh: sess.wiz.dsh,
    body,
    referer: sess.pageUrl,
  });
  return assertMiAcceptsToken(await res.text());
}

async function mintMode(mode) {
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

  // Optional: override screen to 4K matching chrome layout JSON
  if (mode.includes("4k")) {
    process.env.OPENCODE_SCREEN_W = "3840";
    process.env.OPENCODE_SCREEN_H = "2160";
  }

  const { window: w } = await createFingerprintEnv({
    url: sess.pageUrl,
    html: shell,
    userAgent: CHROME_UA,
  });

  // Force 4K screen on window if mode says so
  if (mode.includes("4k")) {
    for (const [k, v] of [
      ["width", 3840],
      ["height", 2160],
      ["availWidth", 3840],
      ["availHeight", 2160],
    ]) {
      try {
        Object.defineProperty(w.screen, k, {
          configurable: true,
          get: () => v,
        });
      } catch {
        /* ignore */
      }
    }
  }

  for (const part of (sess.jar.header(sess.pageUrl) || "").split(";")) {
    const t = part.trim();
    if (t)
      try {
        w.document.cookie = t + "; path=/";
      } catch {
        /* ignore */
      }
  }

  const log = {
    dateNow: 0,
    dateCtor: 0,
    st: [],
    json: [],
    dpr: 0,
    plugins: 0,
    ua: 0,
    screen: {},
    create: {},
  };

  // Date.now
  const odn = w.Date.now.bind(w.Date);
  w.Date.now = function now() {
    log.dateNow++;
    return odn();
  };
  // also count construct
  const OD = w.Date;
  const wrapDate = OD;
  // setTimeout
  const ost = w.setTimeout.bind(w);
  w.setTimeout = function (fn, ms, ...r) {
    log.st.push(Number(ms) || 0);
    return ost(fn, ms, ...r);
  };
  // JSON
  const ojs = w.JSON.stringify.bind(w.JSON);
  w.JSON.stringify = function (v, ...a) {
    const s = ojs(v, ...a);
    if (s.length > 30 && log.json.length < 20) {
      log.json.push({
        len: s.length,
        head: s.slice(0, 100),
        layout: s.startsWith("[9,"),
        streamz: /streamz|browserinfo|f\.mt/i.test(s),
      });
    }
    return s;
  };
  // dpr
  try {
    const dd = Object.getOwnPropertyDescriptor(w, "devicePixelRatio");
    if (dd?.get) {
      Object.defineProperty(w, "devicePixelRatio", {
        configurable: true,
        enumerable: true,
        get() {
          log.dpr++;
          return dd.get.call(this);
        },
      });
    }
  } catch {
    /* ignore */
  }
  // plugins / ua
  try {
    const nav = w.navigator;
    const proto = Object.getPrototypeOf(nav);
    for (const k of ["plugins", "userAgent"]) {
      const d =
        Object.getOwnPropertyDescriptor(proto, k) ||
        Object.getOwnPropertyDescriptor(nav, k);
      if (d?.get) {
        Object.defineProperty(proto, k, {
          configurable: true,
          enumerable: true,
          get() {
            if (k === "plugins") log.plugins++;
            else log.ua++;
            return d.get.call(this);
          },
        });
      }
    }
  } catch {
    /* ignore */
  }
  // createElement
  const oc = w.document.createElement.bind(w.document);
  w.document.createElement = function (tag, ...r) {
    const t = String(tag).toLowerCase();
    log.create[t] = (log.create[t] || 0) + 1;
    return oc(tag, ...r);
  };

  // gstatic load
  let loadVia = "interpreter";
  if (mode.includes("gstatic") && sess.gstaticUrl) {
    try {
      installGstaticMarkers(w, sess.gstaticUrl);
      const disp = getGlobalDispatcher();
      const res = await ufetch(sess.gstaticUrl, {
        dispatcher: disp,
        headers: {
          "user-agent": CHROME_UA,
          referer: sess.pageUrl,
          cookie: sess.jar.header(sess.pageUrl) || "",
        },
      });
      const bundle = await res.text();
      if (bundle.length > 1000) {
        const onU = (reason) => {
          const msg = String(reason?.message || reason || "");
          if (/^(ib|je|gb|hb)/.test(msg)) return;
        };
        process.on("uncaughtException", onU);
        process.on("unhandledRejection", onU);
        try {
          w.eval(
            "try{this._F_jsUrl=" +
              JSON.stringify(sess.gstaticUrl) +
              ";}catch(e){}\n" +
              bundle
          );
          loadVia = "gstatic";
        } catch (e) {
          loadVia = "gstatic_fail:" + String(e.message || e).slice(0, 40);
        } finally {
          process.off("uncaughtException", onU);
          process.off("unhandledRejection", onU);
        }
      }
    } catch (e) {
      loadVia = "gstatic_fetch:" + String(e.message || e).slice(0, 40);
    }
  }

  // interpreter
  w.eval(sess.pack.interpreter);
  const bg = w.botguard;
  const el = w.document.querySelector("#identifierId");
  if (el) {
    el.value = acc.email;
    el.setAttribute("data-initial-value", acc.email);
  }

  // early f on push.15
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
    loadVia,
    prefix: sess.pack.program.slice(0, 4),
    r52: r52full(tok),
    mi: accept,
    log: {
      dateNow: log.dateNow,
      st: log.st,
      stUnique: [...new Set(log.st)].sort((a, b) => a - b),
      st30000: log.st.filter((x) => x === 30000).length,
      jsonN: log.json.length,
      json: log.json,
      dpr: log.dpr,
      plugins: log.plugins,
      ua: log.ua,
      create: log.create,
    },
  };
}

const modes = ["interpreter", "gstatic", "gstatic+4k"];
const rows = [];
for (const m of modes) {
  try {
    rows.push(await mintMode(m));
  } catch (e) {
    rows.push({ mode: m, err: String(e?.stack || e).slice(0, 400) });
  }
}

const out = { rows, ts: Date.now() };
writeFileSync(S + "/gstatic_deep_counts.json", JSON.stringify(out, null, 2));
console.log(
  JSON.stringify(
    rows.map((r) => ({
      mode: r.mode,
      err: r.err,
      loadVia: r.loadVia,
      TL: r.mi?.TL,
      uicd: r.mi?.uicd,
      r52: r.r52 && {
        prev: r.r52.prev,
        next: r.r52.next,
        bodyLen: r.r52.bodyLen,
        AAAA: r.r52.hasAAAA,
        marker: r.r52.marker,
      },
      dateNow: r.log?.dateNow,
      st30000: r.log?.st30000,
      stUnique: r.log?.stUnique,
      jsonN: r.log?.jsonN,
      jsonLayout: r.log?.json?.filter((j) => j.layout),
      dpr: r.log?.dpr,
      plugins: r.log?.plugins,
      ua: r.log?.ua,
      create: r.log?.create,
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
        via: "gstatic_deep_counts:" + hit.mode,
        r52: hit.r52,
        ts: Date.now(),
      },
      null,
      2
    )
  );
}
process.exit(rows.some((r) => r.mi?.TL) ? 0 : 3);
