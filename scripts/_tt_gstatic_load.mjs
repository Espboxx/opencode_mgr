/**
 * Improve trustedTypes so AccountsSignInUi gstatic may load past Error("ib").
 * Then mint + MI. Also test partial-gstatic state (BOQ_loadedInitialJS) alone.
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
    OPENAUTH.authorizeBase + "tg" + Math.random().toString(36).slice(2);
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

/** Chrome-like TrustedTypePolicy that always type-checks true for xga. */
function installChromeTrustedTypes(win) {
  // Live chrome: trustedTypes is a host object; createPolicy returns policy
  // with createHTML/createScript/createScriptURL. isHTML/isScript must accept
  // values produced by policies. gstatic throws Error("ib") when xga fails.
  function TrustedTypePolicy(name, rules = {}) {
    this.name = name;
    this.createHTML = function createHTML(s) {
      const v = rules.createHTML ? rules.createHTML(String(s)) : String(s);
      return mark(v, "TrustedHTML");
    };
    this.createScript = function createScript(s) {
      const v = rules.createScript ? rules.createScript(String(s)) : String(s);
      return mark(v, "TrustedScript");
    };
    this.createScriptURL = function createScriptURL(s) {
      const v = rules.createScriptURL
        ? rules.createScriptURL(String(s))
        : String(s);
      return mark(v, "TrustedScriptURL");
    };
  }
  const marks = new WeakMap();
  // strings can't be WeakMap keys — use branded object wrappers when needed,
  // but Google often just checks constructor name / toString tag. Also store
  // on String objects via Object.assign for primitives by boxing.
  const boxed = new Map(); // string -> brand for last N
  function mark(v, brand) {
    if (v != null && typeof v === "object") {
      try {
        marks.set(v, brand);
      } catch {}
      return v;
    }
    // primitive string — return as-is but track brand by value for is* checks
    const s = String(v);
    boxed.set(s, brand);
    if (boxed.size > 500) {
      const first = boxed.keys().next().value;
      boxed.delete(first);
    }
    return s;
  }
  function isBrand(v, brand) {
    if (v != null && typeof v === "object") {
      try {
        if (marks.get(v) === brand) return true;
      } catch {}
    }
    if (typeof v === "string" && boxed.get(v) === brand) return true;
    // permissive: also accept plain strings (some pages set default policy null)
    return typeof v === "string";
  }

  const tt = {
    createPolicy(name, rules) {
      return new TrustedTypePolicy(name, rules || {});
    },
    defaultPolicy: null,
    isHTML(v) {
      return isBrand(v, "TrustedHTML");
    },
    isScript(v) {
      return isBrand(v, "TrustedScript");
    },
    isScriptURL(v) {
      return isBrand(v, "TrustedScriptURL");
    },
    getAttributeType() {
      return null;
    },
    getPropertyType() {
      return null;
    },
    emptyHTML: mark("", "TrustedHTML"),
    emptyScript: mark("", "TrustedScript"),
  };
  try {
    Object.defineProperty(win, "trustedTypes", {
      configurable: true,
      enumerable: true,
      writable: true,
      value: tt,
    });
  } catch {
    win.trustedTypes = tt;
  }
  // also TrustedTypes global constructor if referenced
  try {
    win.TrustedTypePolicy = TrustedTypePolicy;
  } catch {}
  return tt;
}

async function mintOnce(sess, mode) {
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

  if (mode === "tt_fix" || mode === "tt_fix_gstatic") {
    installChromeTrustedTypes(w);
  }

  let loadVia = "none";
  let gstaticErr = null;
  let gstaticOk = false;
  let partial = {};

  if (mode !== "interp_only") {
    if (sess.gstaticUrl) {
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
        try {
          w.eval(bundle);
          gstaticOk = true;
          loadVia = "gstatic";
        } catch (e) {
          gstaticErr = String(e.message || e).slice(0, 80);
        }
        partial = {
          BOQ_loadedInitialJS: w.BOQ_loadedInitialJS,
          default_AccountsSignInUi: typeof w.default_AccountsSignInUi,
          botguardKeys: w.botguard ? Object.keys(w.botguard) : null,
        };
      } catch (e) {
        gstaticErr = "fetch:" + e.message;
      }
    }
  }

  // mode: stub partial markers without full gstatic
  if (mode === "stub_boq") {
    try {
      w.BOQ_loadedInitialJS = true;
      w.default_AccountsSignInUi = w.default_AccountsSignInUi || {};
      partial = {
        BOQ_loadedInitialJS: w.BOQ_loadedInitialJS,
        default_AccountsSignInUi: typeof w.default_AccountsSignInUi,
      };
    } catch {}
  }

  if (!w.botguard?.a) {
    w.eval(sess.pack.interpreter);
    loadVia =
      loadVia === "gstatic"
        ? "gstatic+interpreter"
        : gstaticErr
          ? "interpreter_after_gstatic_fail"
          : "interpreter";
  }

  const bg = w.botguard;
  const keys = bg ? Object.keys(bg) : null;
  let el = w.document.querySelector("#identifierId");
  if (!el) {
    el = w.document.createElement("input");
    el.id = "identifierId";
    el.type = "text";
    w.document.body.appendChild(el);
  }
  el.value = acc.email;
  el.setAttribute("data-initial-value", acc.email);

  // lucky keys had no f — skip f when absent; when present try without first
  const emptyFns = [() => {}, () => {}, () => {}, () => {}];
  const tok = await new Promise((resolve) => {
    const t = setTimeout(() => resolve(null), 20000);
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
    loadVia,
    gstaticOk,
    gstaticErr,
    partial,
    keys,
    bang: !!tok?.startsWith("!"),
    r52: r52(tok),
    mi: accept,
    len: tok?.length,
    head: tok?.slice?.(0, 40),
    prefix: sess.pack.program.slice(0, 4),
  };
}

const modes = [
  "interp_only",
  "gstatic_fail_default_tt",
  "tt_fix_gstatic",
  "stub_boq",
];
// map mode names
const modeMap = {
  interp_only: "interp_only",
  gstatic_fail_default_tt: "gstatic_default", // uses env default tt
  tt_fix_gstatic: "tt_fix_gstatic",
  stub_boq: "stub_boq",
};

const results = [];
for (const m of modes) {
  const sess = await openSession();
  const mode =
    m === "gstatic_fail_default_tt"
      ? "gstatic_default"
      : m === "tt_fix_gstatic"
        ? "tt_fix_gstatic"
        : m === "stub_boq"
          ? "stub_boq"
          : "interp_only";
  // normalize for mintOnce
  const mm =
    mode === "gstatic_default"
      ? "default_gstatic"
      : mode === "tt_fix_gstatic"
        ? "tt_fix_gstatic"
        : mode === "stub_boq"
          ? "stub_boq"
          : "interp_only";

  // reimplement mode switch cleanly
  let row;
  try {
    if (mm === "interp_only") row = await mintOnce(sess, "interp_only");
    else if (mm === "default_gstatic") row = await mintOnce(sess, "default_gstatic");
    else if (mm === "tt_fix_gstatic") row = await mintOnce(sess, "tt_fix_gstatic");
    else row = await mintOnce(sess, "stub_boq");
  } catch (e) {
    row = { mode: mm, err: e.message };
  }
  results.push(row);
  console.log(
    JSON.stringify({
      mode: row.mode || mm,
      TL: row.mi?.TL,
      bang: row.bang,
      gstaticOk: row.gstaticOk,
      gstaticErr: row.gstaticErr,
      r52: row.r52,
      keys: row.keys,
      partial: row.partial,
      err: row.err,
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
          via: "tt_gstatic_load:" + (row.mode || mm),
          loadVia: row.loadVia,
          gstaticOk: row.gstaticOk,
          gstaticErr: row.gstaticErr,
          keys: row.keys,
          ts: Date.now(),
        },
        null,
        2
      )
    );
  }
}

// if tt_fix loads gstatic, run N more
const ttWin = results.find((r) => r.gstaticOk || r.mi?.TL);
const hunt = [];
if (ttWin || true) {
  const huntMode = results.find((r) => r.gstaticOk)
    ? "tt_fix_gstatic"
    : results.find((r) => r.mi?.TL)
      ? results.find((r) => r.mi?.TL).mode
      : "tt_fix_gstatic";
  for (let i = 0; i < 6; i++) {
    const sess = await openSession();
    try {
      const row = await mintOnce(sess, huntMode);
      hunt.push(row);
      console.log(
        JSON.stringify({
          hunt: i,
          mode: huntMode,
          TL: row.mi?.TL,
          gstaticOk: row.gstaticOk,
          gstaticErr: row.gstaticErr,
          bang: row.bang,
          next: row.r52?.next,
          keys: row.keys,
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
              via: "tt_gstatic_hunt:" + i,
              loadVia: row.loadVia,
              gstaticOk: row.gstaticOk,
              keys: row.keys,
              ts: Date.now(),
            },
            null,
            2
          )
        );
      }
    } catch (e) {
      hunt.push({ i, err: e.message });
    }
  }
}

const out = {
  results,
  hunt: {
    tlHits: hunt.filter((h) => h.mi?.TL).length,
    gstaticOkHits: hunt.filter((h) => h.gstaticOk).length,
    N: hunt.length,
    rows: hunt.map((h) => ({
      TL: h.mi?.TL,
      gstaticOk: h.gstaticOk,
      gstaticErr: h.gstaticErr,
      bang: h.bang,
      next: h.r52?.next,
      keys: h.keys,
      err: h.err,
    })),
  },
};
writeFileSync(S + "/tt_gstatic_load.json", JSON.stringify(out, null, 2));
if (!results.some((r) => r.mi?.TL) && !hunt.some((h) => h.mi?.TL)) {
  const last = hunt.filter((h) => h.bang).pop() || results.find((r) => r.bang);
  writeFileSync(
    S + "/mint-accept.json",
    JSON.stringify(
      {
        engine: "jsdom",
        bang: !!last?.bang,
        tokenLen: last?.len,
        hasAAAA: last?.r52?.hasAAAA,
        ...last?.mi,
        r52: last?.r52,
        via: "tt_gstatic_load_no_tl",
        gstaticOk: last?.gstaticOk,
        gstaticErr: last?.gstaticErr,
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
      matrixTL: results.filter((r) => r.mi?.TL).map((r) => r.mode),
      gstaticOk: results.filter((r) => r.gstaticOk).map((r) => r.mode),
      hunt: out.hunt,
    },
    null,
    2
  )
);
process.exit(
  results.some((r) => r.mi?.TL) || hunt.some((h) => h.mi?.TL) ? 0 : 3
);
