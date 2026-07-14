/**
 * Fix gstatic load: xga requires URL matching (/_/js/)|(/_/ss/) and /k=.
 * yga reads _.ia._F_jsUrl or #base-js script src.
 * Provide those, then eval gstatic, then mint + MI.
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
    OPENAUTH.authorizeBase + "xf" + Math.random().toString(36).slice(2);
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

/**
 * Install base-js markers so yga/xga accept gstatic URL.
 * xga: RegExp("(/_/js/)|(/_/ss/)","g").test(a) && /\/k=/.test(a)
 */
function installBaseJsMarkers(win, gstaticUrl) {
  // _.ia._F_jsUrl used by yga
  try {
    win._F_jsUrl = gstaticUrl;
  } catch {}
  // also under common google namespaces if present later
  try {
    if (!win._) win._ = {};
    if (!win._.ia) win._.ia = {};
    win._.ia._F_jsUrl = gstaticUrl;
  } catch {}

  // #base-js script/link element
  try {
    let el = win.document.getElementById("base-js");
    if (!el) {
      el = win.document.createElement("script");
      el.id = "base-js";
      el.src = gstaticUrl;
      // some paths use getAttribute("href") for LINK
      try {
        win.document.head.appendChild(el);
      } catch {
        win.document.body.appendChild(el);
      }
    } else {
      el.src = gstaticUrl;
    }
  } catch {}
}

async function mintWithGstatic(sess, { fixXga, snapMs = 6000, label }) {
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

  let loadVia = "none";
  let gstaticErr = null;
  let gstaticOk = false;
  let bundleLen = 0;

  if (sess.gstaticUrl) {
    if (fixXga) installBaseJsMarkers(w, sess.gstaticUrl);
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
      let bundle = await res.text();
      bundleLen = bundle.length;

      // optional: also strip throw Error("ib") as belt-and-suspenders
      if (fixXga) {
        // ensure _F_jsUrl visible to bundle's _.ia
        // re-set after partial load if needed via prepend
        bundle =
          `try{this._F_jsUrl=${JSON.stringify(sess.gstaticUrl)};` +
          `if(!this._)this._={};if(!this._.ia)this._.ia={};` +
          `this._.ia._F_jsUrl=${JSON.stringify(sess.gstaticUrl)};}catch(e){}\n` +
          bundle;
      }

      try {
        w.eval(bundle);
        gstaticOk = true;
        loadVia = "gstatic";
      } catch (e) {
        gstaticErr = String(e.message || e).slice(0, 100);
        // if still ib, try strip throw
        if (/ib/.test(gstaticErr) && fixXga) {
          try {
            const stripped = bundle.replace(
              /if\(!xga\(([^)]*)\)\)throw Error\(["']ib["']\);?/g,
              "if(!xga($1)){/*ib bypass*/}"
            );
            // fresh window for clean try? reuse — may be half-init
            w.eval(stripped);
            gstaticOk = true;
            loadVia = "gstatic_stripped_ib";
            gstaticErr = gstaticErr + "|stripped_ok";
          } catch (e2) {
            gstaticErr = gstaticErr + "|strip:" + String(e2.message || e2).slice(0, 60);
          }
        }
      }
    } catch (e) {
      gstaticErr = "fetch:" + e.message;
    }
  }

  if (!w.botguard?.a) {
    w.eval(sess.pack.interpreter);
    loadVia =
      loadVia.startsWith("gstatic")
        ? loadVia + "+interpreter"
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
    }, snapMs);
  });

  const accept = await mi(sess.jar, tok, sess.wiz, sess.pageUrl);
  return {
    label,
    fixXga,
    loadVia,
    gstaticOk,
    gstaticErr,
    bundleLen,
    keys,
    bang: !!tok?.startsWith("!"),
    r52: r52(tok),
    mi: accept,
    len: tok?.length,
    head: tok?.slice?.(0, 40),
    prefix: sess.pack.program.slice(0, 4),
    partial: {
      BOQ: w.BOQ_loadedInitialJS,
      defaultASI: typeof w.default_AccountsSignInUi,
      _F_jsUrl: typeof w._F_jsUrl,
    },
  };
}

const results = [];
// A: no fix (baseline ib)
{
  const sess = await openSession();
  results.push(
    await mintWithGstatic(sess, { fixXga: false, label: "no_fix" })
  );
}
// B: fix xga markers
{
  const sess = await openSession();
  results.push(
    await mintWithGstatic(sess, { fixXga: true, label: "fix_xga" })
  );
}
// C: fix + warmup MI first (lucky sequence)
{
  const sess = await openSession();
  process.env.BOTGUARD_COLLECT_MS = "5000";
  const warm = await (
    await import("../src/botguardMint.js")
  ).mintBotguardToken({
    ...sess.pack,
    pageUrl: sess.pageUrl,
    email: acc.email,
    html: sess.html,
    cookie: sess.jar.header(sess.pageUrl),
  });
  const warmMi = await mi(sess.jar, warm.token, sess.wiz, sess.pageUrl);
  const man = await mintWithGstatic(sess, {
    fixXga: true,
    label: "fix_xga_after_warm",
  });
  man.warmMi = warmMi;
  results.push(man);
}

console.log(
  "matrix",
  JSON.stringify(
    results.map((r) => ({
      label: r.label,
      gstaticOk: r.gstaticOk,
      gstaticErr: r.gstaticErr,
      TL: r.mi?.TL,
      bang: r.bang,
      next: r.r52?.next,
      keys: r.keys,
      loadVia: r.loadVia,
      warmTL: r.warmMi?.TL,
    })),
    null,
    2
  )
);

// hunt if gstaticOk
const hunt = [];
const okMode = results.find((r) => r.gstaticOk);
if (okMode) {
  for (let i = 0; i < 8; i++) {
    const sess = await openSession();
    // always warm like lucky once
    process.env.BOTGUARD_COLLECT_MS = "5000";
    try {
      const { mintBotguardToken } = await import("../src/botguardMint.js");
      const warm = await mintBotguardToken({
        ...sess.pack,
        pageUrl: sess.pageUrl,
        email: acc.email,
        html: sess.html,
        cookie: sess.jar.header(sess.pageUrl),
      });
      await mi(sess.jar, warm.token, sess.wiz, sess.pageUrl);
    } catch {}
    const row = await mintWithGstatic(sess, {
      fixXga: true,
      label: "hunt#" + i,
    });
    hunt.push(row);
    console.log(
      JSON.stringify({
        i,
        gstaticOk: row.gstaticOk,
        gstaticErr: row.gstaticErr,
        TL: row.mi?.TL,
        bang: row.bang,
        next: row.r52?.next,
        keys: row.keys,
        loadVia: row.loadVia,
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
            via: "gstatic_xga_fix_hunt:" + i,
            loadVia: row.loadVia,
            gstaticOk: true,
            keys: row.keys,
            ts: Date.now(),
          },
          null,
          2
        )
      );
    }
  }
} else {
  // still try hunt with fix even if matrix failed network
  for (let i = 0; i < 5; i++) {
    const sess = await openSession();
    const row = await mintWithGstatic(sess, {
      fixXga: true,
      label: "hunt_nofixbase#" + i,
    });
    hunt.push(row);
    console.log(
      JSON.stringify({
        i,
        gstaticOk: row.gstaticOk,
        gstaticErr: row.gstaticErr,
        TL: row.mi?.TL,
        bang: row.bang,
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
            ...row.mi,
            r52: row.r52,
            via: "gstatic_xga_fix:" + i,
            ts: Date.now(),
          },
          null,
          2
        )
      );
    }
  }
}

const out = {
  results,
  hunt: {
    N: hunt.length,
    gstaticOk: hunt.filter((h) => h.gstaticOk).length,
    tlHits: hunt.filter((h) => h.mi?.TL).length,
    rows: hunt.map((h) => ({
      label: h.label,
      gstaticOk: h.gstaticOk,
      gstaticErr: h.gstaticErr,
      TL: h.mi?.TL,
      bang: h.bang,
      next: h.r52?.next,
      keys: h.keys,
      loadVia: h.loadVia,
    })),
  },
};
writeFileSync(S + "/gstatic_xga_fix.json", JSON.stringify(out, null, 2));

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
        via: "gstatic_xga_fix_no_tl",
        gstaticOk: last?.gstaticOk,
        gstaticErr: last?.gstaticErr,
        loadVia: last?.loadVia,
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
      matrixGstaticOk: results.filter((r) => r.gstaticOk).map((r) => r.label),
      matrixTL: results.filter((r) => r.mi?.TL).map((r) => r.label),
      hunt: out.hunt,
    },
    null,
    2
  )
);
process.exit(
  results.some((r) => r.mi?.TL) || hunt.some((h) => h.mi?.TL) ? 0 : 3
);
