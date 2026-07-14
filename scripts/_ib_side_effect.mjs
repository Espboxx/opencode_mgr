/**
 * Capture what gstatic AccountsSignInUi leaves on window when eval throws "ib",
 * then matrix mint conditions matching lucky once-TL path.
 *
 * Lucky once-TL (mint-accept-once-TL-true.json):
 *   loadVia=interpreter, gstatic eval err "ib", keys=[m,bg,a,AOa_] (no f),
 *   set-email (no type), snap 6000ms, after interpreter_only warmup on same jar.
 */
import { readFileSync, writeFileSync, appendFileSync } from "node:fs";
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
  mintBotguardToken,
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
  "C:/Users/93715/AppData/Local/Temp/grok-goal-01f64fa3363a/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
installProxy(resolveProxy());
const N = Number(process.env.IB_N || 8);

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

async function openSession() {
  const jar = new CookieJar();
  const authUrl =
    OPENAUTH.authorizeBase + "ib" + Math.random().toString(36).slice(2);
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
    pack: extractBotguardPack(html),
    wiz: extractWizContext(html, pageUrl),
    gstaticUrl: extractAccountsSignInUiScriptUrl(html),
  };
}

function snapshotGlobals(w) {
  const keys = Object.getOwnPropertyNames(w).filter(
    (k) =>
      /botguard|google|gapi|WIZ|AF_|ib|_|boq|identity|BG/i.test(k) ||
      k === "botguard"
  );
  const out = { keys: keys.slice(0, 80), botguard: null };
  try {
    if (w.botguard)
      out.botguard = {
        keys: Object.keys(w.botguard),
        hasA: typeof w.botguard.a === "function",
        hasF: typeof w.botguard.f === "function",
      };
  } catch {}
  return out;
}

/**
 * @param {object} sess
 * @param {{
 *   warmup: boolean,
 *   tryGstatic: boolean,
 *   forceReevalInterp: boolean,
 *   callF: boolean,
 *   snapMs: number,
 *   label: string,
 * }} opts
 */
async function mintVariant(sess, opts) {
  const {
    warmup,
    tryGstatic,
    forceReevalInterp,
    callF,
    snapMs,
    label,
  } = opts;

  let warm = null;
  if (warmup) {
    process.env.BOTGUARD_COLLECT_MS = "5000";
    delete process.env.OPENCODE_MINT_GSTATIC;
    const m = await mintBotguardToken({
      ...sess.pack,
      pageUrl: sess.pageUrl,
      email: acc.email,
      html: sess.html,
      cookie: sess.jar.header(sess.pageUrl),
    });
    warm = {
      bang: m.bang,
      r52: r52(m.token),
      mi: await mi(sess.jar, m.token, sess.wiz, sess.pageUrl),
      len: m.token?.length,
    };
  }

  const shell = sess.html.replace(
    /<script\b([^>]*)\bsrc\s*=\s*(["'])[^"']*\2([^>]*)>\s*<\/script>/gi,
    ""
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

  // light observe only (lucky path had these wrappers)
  const ojs = w.JSON.stringify.bind(w.JSON);
  w.JSON.stringify = function (v, ...a) {
    return ojs(v, ...a);
  };
  try {
    const XO = w.XMLHttpRequest;
    if (XO) {
      const open = XO.prototype.open;
      const send = XO.prototype.send;
      XO.prototype.open = function (m, u, ...a) {
        this.__u = u;
        this.__m = m;
        return open.call(this, m, u, ...a);
      };
      XO.prototype.send = function (body) {
        return send.call(this, body);
      };
    }
  } catch {}

  let loadVia = "none";
  let gstaticErr = null;
  let gstaticLen = 0;
  let afterGstatic = null;
  if (tryGstatic && sess.gstaticUrl) {
    try {
      const res = await ufetch(sess.gstaticUrl, {
        headers: {
          "User-Agent": CHROME_UA,
          Accept: "*/*",
          Referer: sess.pageUrl,
          Cookie: sess.jar.header(sess.pageUrl) || "",
        },
        dispatcher: getGlobalDispatcher(),
      });
      const bundle = await res.text();
      gstaticLen = bundle.length;
      try {
        w.eval(bundle);
        loadVia = "gstatic";
      } catch (e) {
        gstaticErr = String(e && e.message ? e.message : e).slice(0, 120);
        // lucky: leave loadVia as-is on fail
      }
      afterGstatic = snapshotGlobals(w);
    } catch (e) {
      gstaticErr = "fetch:" + e.message;
    }
  }

  // interpreter load policy
  const hadA = !!(w.botguard?.a || w[sess.pack.globalName || "botguard"]?.a);
  if (forceReevalInterp || !hadA) {
    try {
      // wipe partial botguard before reeval if forcing
      if (forceReevalInterp) {
        try {
          delete w.botguard;
        } catch {
          w.botguard = undefined;
        }
      }
      w.eval(sess.pack.interpreter);
      loadVia =
        loadVia === "gstatic"
          ? "gstatic+interpreter"
          : gstaticErr
            ? "interpreter_after_gstatic_fail"
            : "interpreter";
    } catch (e) {
      return {
        label,
        err: "interp " + e.message,
        gstaticErr,
        afterGstatic,
        warm,
      };
    }
  } else {
    loadVia = loadVia === "gstatic" ? "gstatic_keep_a" : "preexisting_a";
  }

  const bg = w.botguard || w[sess.pack.globalName || "botguard"];
  const keys = bg ? Object.keys(bg) : null;

  let el = w.document.querySelector("#identifierId");
  if (!el) {
    el = w.document.createElement("input");
    el.id = "identifierId";
    el.type = "text";
    w.document.body.appendChild(el);
  }
  // set-email only (lucky)
  el.value = acc.email;
  el.setAttribute("data-initial-value", acc.email);

  if (callF && typeof bg?.f === "function") {
    try {
      bg.f(() => {});
    } catch {}
  }

  const emptyFns = [() => {}, () => {}, () => {}, () => {}];
  const tok = await new Promise((resolve) => {
    const t = setTimeout(() => resolve(null), Math.max(18000, snapMs + 12000));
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
    if (callF && typeof bg?.f === "function") {
      try {
        bg.f(() => {});
      } catch {}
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
    }, snapMs);
  });

  const accept = await mi(sess.jar, tok, sess.wiz, sess.pageUrl);
  return {
    label,
    prefix: sess.pack.program.slice(0, 4),
    programLen: sess.pack.program.length,
    loadVia,
    gstaticErr,
    gstaticLen,
    afterGstatic,
    hadAAfterGstatic: !!afterGstatic?.botguard?.hasA,
    keys,
    callF,
    forceReevalInterp,
    warmup,
    snapMs,
    bang: !!tok?.startsWith("!"),
    r52: r52(tok),
    mi: accept,
    len: tok?.length,
    head: tok?.slice?.(0, 40),
    warm,
  };
}

// ---- phase A: capture ib once ----
const sess0 = await openSession();
const shell0 = sess0.html.replace(
  /<script\b([^>]*)\bsrc\s*=\s*(["'])[^"']*\2([^>]*)>\s*<\/script>/gi,
  ""
);
const { window: w0 } = await createFingerprintEnv({
  url: sess0.pageUrl,
  html: shell0,
  userAgent: CHROME_UA,
});
let ibProbe = { gstaticUrl: sess0.gstaticUrl?.slice(0, 120) };
if (sess0.gstaticUrl) {
  try {
    const res = await ufetch(sess0.gstaticUrl, {
      headers: {
        "User-Agent": CHROME_UA,
        Accept: "*/*",
        Referer: sess0.pageUrl,
        Cookie: sess0.jar.header(sess0.pageUrl) || "",
      },
      dispatcher: getGlobalDispatcher(),
    });
    const bundle = await res.text();
    ibProbe.bundleLen = bundle.length;
    // find "ib" references near exports
    const ibHits = [];
    let idx = 0;
    while (ibHits.length < 8 && idx < bundle.length) {
      const j = bundle.indexOf("ib", idx);
      if (j < 0) break;
      if (/\bib\b/.test(bundle.slice(Math.max(0, j - 2), j + 4))) {
        ibHits.push(bundle.slice(Math.max(0, j - 40), j + 60));
      }
      idx = j + 2;
    }
    ibProbe.ibSnippets = ibHits.slice(0, 5);
    const before = snapshotGlobals(w0);
    try {
      w0.eval(bundle);
      ibProbe.evalOk = true;
    } catch (e) {
      ibProbe.evalOk = false;
      ibProbe.errName = e?.name;
      ibProbe.errMsg = String(e?.message || e).slice(0, 200);
      ibProbe.errStack = String(e?.stack || "")
        .split("\n")
        .slice(0, 8);
    }
    ibProbe.before = before;
    ibProbe.after = snapshotGlobals(w0);
  } catch (e) {
    ibProbe.fetchErr = e.message;
  }
}
writeFileSync(S + "/ib_probe.json", JSON.stringify(ibProbe, null, 2));
console.log("ib_probe", JSON.stringify(ibProbe, null, 2).slice(0, 1500));

// ---- phase B: matrix (small) then best condition N times ----
const matrixDefs = [
  {
    label: "lucky_exact",
    warmup: true,
    tryGstatic: true,
    forceReevalInterp: false,
    callF: true,
    snapMs: 6000,
  },
  {
    label: "lucky_no_f",
    warmup: true,
    tryGstatic: true,
    forceReevalInterp: false,
    callF: false,
    snapMs: 6000,
  },
  {
    label: "force_reeval_no_f",
    warmup: true,
    tryGstatic: true,
    forceReevalInterp: true,
    callF: false,
    snapMs: 6000,
  },
  {
    label: "force_reeval_f",
    warmup: true,
    tryGstatic: true,
    forceReevalInterp: true,
    callF: true,
    snapMs: 6000,
  },
  {
    label: "no_warm_lucky",
    warmup: false,
    tryGstatic: true,
    forceReevalInterp: false,
    callF: false,
    snapMs: 6000,
  },
  {
    label: "no_gstatic_no_f",
    warmup: true,
    tryGstatic: false,
    forceReevalInterp: true,
    callF: false,
    snapMs: 6000,
  },
];

const matrix = [];
for (const def of matrixDefs) {
  try {
    const sess = await openSession();
    const row = await mintVariant(sess, def);
    matrix.push(row);
    console.log(
      JSON.stringify({
        label: row.label,
        TL: row.mi?.TL,
        uicd: row.mi?.uicd,
        bang: row.bang,
        r52: row.r52,
        keys: row.keys,
        loadVia: row.loadVia,
        gstaticErr: row.gstaticErr,
        hadAAfterGstatic: row.hadAAfterGstatic,
        warmTL: row.warm?.mi?.TL,
      })
    );
    if (row.mi?.TL) {
      writeFileSync(
        S + "/mint-accept.json",
        JSON.stringify(
          {
            engine: "jsdom",
            bang: true,
            tokenLen: row.len,
            hasAAAA: row.r52?.hasAAAA,
            programPrefix: row.prefix,
            ...row.mi,
            r52: row.r52,
            via: "ib_side_effect:" + row.label,
            loadVia: row.loadVia,
            keys: row.keys,
            gstaticErr: row.gstaticErr,
            ts: Date.now(),
          },
          null,
          2
        )
      );
    }
  } catch (e) {
    matrix.push({ label: def.label, err: e.message });
    console.log("matrix err", def.label, e.message);
  }
}

// ---- phase C: best TL condition or lucky_exact, N sessions ----
const best =
  matrix.find((m) => m.mi?.TL)?.label ||
  matrix.find((m) => m.bang && m.r52?.hasAAAA && m.r52?.next < 80)?.label ||
  "lucky_no_f";
const bestDef = matrixDefs.find((d) => d.label === best) || matrixDefs[1];

const hunt = [];
let tlHits = 0;
for (let i = 0; i < N; i++) {
  try {
    const sess = await openSession();
    const row = await mintVariant(sess, {
      ...bestDef,
      label: best + "#" + i,
    });
    hunt.push(row);
    if (row.mi?.TL) tlHits++;
    const line = JSON.stringify({
      i,
      TL: row.mi?.TL,
      bang: row.bang,
      AAAA: row.r52?.hasAAAA,
      next: row.r52?.next,
      keys: row.keys,
      loadVia: row.loadVia,
      gstaticErr: row.gstaticErr,
      hadA: row.hadAAfterGstatic,
    });
    console.log(line);
    appendFileSync(S + "/ib_side_effect.log", line + "\n");
    if (row.mi?.TL) {
      writeFileSync(
        S + "/mint-accept.json",
        JSON.stringify(
          {
            engine: "jsdom",
            bang: true,
            tokenLen: row.len,
            hasAAAA: row.r52?.hasAAAA,
            programPrefix: row.prefix,
            ...row.mi,
            r52: row.r52,
            via: "ib_side_effect_hunt:" + best + ":" + i,
            loadVia: row.loadVia,
            keys: row.keys,
            gstaticErr: row.gstaticErr,
            rateSoFar: tlHits + "/" + (i + 1),
            ts: Date.now(),
          },
          null,
          2
        )
      );
    }
  } catch (e) {
    hunt.push({ i, err: e.message });
    console.log("hunt err", i, e.message);
  }
}

const out = {
  ibProbe: {
    errMsg: ibProbe.errMsg,
    evalOk: ibProbe.evalOk,
    afterBotguard: ibProbe.after?.botguard,
    afterKeysN: ibProbe.after?.keys?.length,
  },
  matrix: matrix.map((m) => ({
    label: m.label,
    TL: m.mi?.TL,
    uicd: m.mi?.uicd,
    bang: m.bang,
    r52: m.r52,
    keys: m.keys,
    loadVia: m.loadVia,
    gstaticErr: m.gstaticErr,
    hadAAfterGstatic: m.hadAAfterGstatic,
    err: m.err,
  })),
  hunt: {
    best,
    N,
    tlHits,
    rate: tlHits / N,
  },
};
writeFileSync(S + "/ib_side_effect.json", JSON.stringify(out, null, 2));

if (tlHits === 0 && !matrix.some((m) => m.mi?.TL)) {
  const last = hunt.filter((h) => h.bang).pop() || matrix.find((m) => m.bang);
  writeFileSync(
    S + "/mint-accept.json",
    JSON.stringify(
      {
        engine: "jsdom",
        bang: !!last?.bang,
        tokenLen: last?.len,
        hasAAAA: last?.r52?.hasAAAA,
        programPrefix: last?.prefix,
        ...last?.mi,
        r52: last?.r52,
        via: "ib_side_effect_no_tl",
        matrixBest: best,
        huntRate: "0/" + N,
        onceTLFile: "mint-accept-once-TL-true.json",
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
      ibErr: ibProbe.errMsg,
      matrixTL: matrix.filter((m) => m.mi?.TL).map((m) => m.label),
      hunt: out.hunt,
    },
    null,
    2
  )
);
process.exit(tlHits > 0 || matrix.some((m) => m.mi?.TL) ? 0 : 3);
