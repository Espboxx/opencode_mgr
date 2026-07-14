/**
 * Reproduce lucky gstatic_streamz_mint sequence:
 * 1) mintBotguardToken interpreter_only + MI (usually uicd)
 * 2) fresh window manual path (set email, snap 6s, optional gstatic fail) + MI
 * Same jar across both. N fresh sessions.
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
const N = Number(process.env.WARMUP_N || 6);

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
    OPENAUTH.authorizeBase + "wu" + Math.random().toString(36).slice(2);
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

async function manualMint(sess, { tryGstatic, snapMs, jsonHook }) {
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

  if (jsonHook) {
    // exact lucky path wrapped JSON.stringify (observe only)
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
  }

  let loadVia = "none";
  let gstaticErr = null;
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
      try {
        w.eval(bundle);
        loadVia = "gstatic";
      } catch (e) {
        gstaticErr = String(e.message || e).slice(0, 40);
        // lucky path did NOT set loadVia on fail — leave as none until interpreter
      }
    } catch (e) {
      gstaticErr = "fetch:" + e.message;
    }
  }
  if (!w.botguard?.a) {
    w.eval(sess.pack.interpreter);
    loadVia = loadVia === "gstatic" ? "gstatic+interpreter" : "interpreter";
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

  if (typeof bg?.f === "function") {
    try {
      bg.f(() => {});
    } catch {}
  }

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
    try {
      if (typeof bg.f === "function") bg.f(() => {});
    } catch {}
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

  return {
    loadVia,
    gstaticErr,
    keys,
    bang: !!tok?.startsWith("!"),
    token: tok,
    r52: r52(tok),
    len: tok?.length,
    head: tok?.slice?.(0, 40),
  };
}

const rows = [];
for (let i = 0; i < N; i++) {
  const sess = await openSession();
  process.env.BOTGUARD_COLLECT_MS = "5000";
  delete process.env.OPENCODE_MINT_GSTATIC;

  // step 1: warmup mint + MI (lucky sequence)
  const warm = await mintBotguardToken({
    ...sess.pack,
    pageUrl: sess.pageUrl,
    email: acc.email,
    html: sess.html,
    cookie: sess.jar.header(sess.pageUrl),
  });
  const warmMi = await mi(
    sess.jar,
    warm.token,
    sess.wiz,
    sess.pageUrl
  );

  // step 2: exact lucky manual path
  const man = await manualMint(sess, {
    tryGstatic: true,
    snapMs: 6000,
    jsonHook: true,
  });
  const manMi = await mi(sess.jar, man.token, sess.wiz, sess.pageUrl);

  // control: manual without warmup on NEW session
  const sess2 = await openSession();
  const ctrl = await manualMint(sess2, {
    tryGstatic: true,
    snapMs: 6000,
    jsonHook: true,
  });
  const ctrlMi = await mi(sess2.jar, ctrl.token, sess2.wiz, sess2.pageUrl);

  const row = {
    i,
    prefix: sess.pack.program.slice(0, 4),
    warm: {
      bang: warm.bang,
      r52: r52(warm.token),
      mi: warmMi,
      len: warm.token?.length,
    },
    afterWarm: {
      ...man,
      token: undefined,
      mi: manMi,
    },
    noWarmCtrl: {
      ...ctrl,
      token: undefined,
      mi: ctrlMi,
      prefix: sess2.pack.program.slice(0, 4),
    },
  };
  rows.push(row);
  console.log(
    JSON.stringify({
      i,
      warmTL: warmMi?.TL,
      afterWarmTL: manMi?.TL,
      ctrlTL: ctrlMi?.TL,
      afterWarmAAAA: man.r52?.hasAAAA,
      afterWarmNext: man.r52?.next,
      keys: man.keys,
      loadVia: man.loadVia,
    })
  );

  if (manMi?.TL || ctrlMi?.TL) {
    const win = manMi?.TL ? man : ctrl;
    const winMi = manMi?.TL ? manMi : ctrlMi;
    writeFileSync(
      S + "/mint-accept.json",
      JSON.stringify(
        {
          engine: "jsdom",
          bang: true,
          tokenLen: win.len,
          hasAAAA: win.r52?.hasAAAA,
          programPrefix: sess.pack.program.slice(0, 4),
          ...winMi,
          r52: win.r52,
          via: manMi?.TL
            ? "warmup_dual_mint:afterWarm"
            : "warmup_dual_mint:ctrl",
          loadVia: win.loadVia,
          warmFirst: !!warmMi?.TL,
          keys: win.keys,
          ts: Date.now(),
        },
        null,
        2
      )
    );
    // keep going to measure rate unless we want early exit — collect full N for rate
  }
}

const out = {
  N,
  afterWarmTL: rows.filter((r) => r.afterWarm.mi?.TL).length,
  ctrlTL: rows.filter((r) => r.noWarmCtrl.mi?.TL).length,
  warmTL: rows.filter((r) => r.warm.mi?.TL).length,
  rows,
};
writeFileSync(S + "/warmup_dual_mint.json", JSON.stringify(out, null, 2));

if (!rows.some((r) => r.afterWarm.mi?.TL || r.noWarmCtrl.mi?.TL)) {
  const last = rows[rows.length - 1];
  writeFileSync(
    S + "/mint-accept.json",
    JSON.stringify(
      {
        engine: "jsdom",
        bang: !!last?.afterWarm?.bang,
        tokenLen: last?.afterWarm?.len,
        hasAAAA: last?.afterWarm?.r52?.hasAAAA,
        ...last?.afterWarm?.mi,
        r52: last?.afterWarm?.r52,
        via: "warmup_dual_mint_no_tl",
        rates: {
          afterWarmTL: out.afterWarmTL,
          ctrlTL: out.ctrlTL,
          N,
        },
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
      afterWarmTL: out.afterWarmTL,
      ctrlTL: out.ctrlTL,
      warmTL: out.warmTL,
      N,
    },
    null,
    2
  )
);
process.exit(out.afterWarmTL + out.ctrlTL > 0 ? 0 : 3);
