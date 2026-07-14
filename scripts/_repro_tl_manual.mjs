/**
 * Reproduce manual_gstatic TL path 3× and isolate minimal factors.
 * Factors: gstatic attempt (even fail), snap delay, email typing, JSON hook.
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
    OPENAUTH.authorizeBase + "rp" + Math.random().toString(36).slice(2);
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
 * @param {object} sess
 * @param {{ tryGstatic?: boolean, snapMs?: number, typeEmail?: boolean, jsonHook?: boolean, label: string }} opts
 */
async function mintVariant(sess, opts) {
  const {
    tryGstatic = false,
    snapMs = 4500,
    typeEmail = false,
    jsonHook = false,
    label,
  } = opts;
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
  if (jsonHook) {
    const ojs = w.JSON.stringify.bind(w.JSON);
    w.JSON.stringify = function (v, ...a) {
      return ojs(v, ...a);
    };
  }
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
        gstaticErr = e.message;
        loadVia = "gstatic_fail";
      }
    } catch (e) {
      gstaticErr = "fetch " + e.message;
      loadVia = "gstatic_fetch_fail";
    }
  }
  if (!w.botguard?.a) {
    try {
      w.eval(sess.pack.interpreter);
      loadVia =
        loadVia.startsWith("gstatic")
          ? loadVia + "+interpreter"
          : "interpreter";
    } catch (e) {
      return { label, err: "interp " + e.message };
    }
  }
  const bg = w.botguard;
  const keys = bg ? Object.keys(bg) : null;

  let identifierInput =
    w.document.querySelector("#identifierId") ||
    w.document.createElement("input");
  if (!identifierInput.id) {
    identifierInput.id = "identifierId";
    identifierInput.type = "text";
    w.document.body.appendChild(identifierInput);
  }

  if (typeEmail) {
    // mimic mintBotguardToken typing
    identifierInput.value = "";
    identifierInput.setAttribute("data-initial-value", "");
    for (let i = 0; i < acc.email.length; i++) {
      const partial = acc.email.slice(0, i + 1);
      identifierInput.value = partial;
      identifierInput.setAttribute("data-initial-value", partial);
      try {
        identifierInput.dispatchEvent(
          new w.Event("input", { bubbles: true })
        );
      } catch {}
      await new Promise((r) => setTimeout(r, 8));
    }
  } else {
    identifierInput.value = acc.email;
    identifierInput.setAttribute("data-initial-value", acc.email);
  }

  if (typeof bg?.f === "function") {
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

  const accept = await mi(sess.jar, tok, sess.wiz, sess.pageUrl);
  return {
    label,
    loadVia,
    gstaticErr,
    keys,
    bang: !!tok?.startsWith("!"),
    r52: r52(tok),
    mi: accept,
    len: tok?.length,
    head: tok?.slice?.(0, 40),
    snapMs,
    typeEmail,
    tryGstatic,
    jsonHook,
  };
}

const sess = await openSession();
const matrix = [
  { label: "repro_exact", tryGstatic: true, snapMs: 6000, typeEmail: false, jsonHook: true },
  { label: "repro_exact_2", tryGstatic: true, snapMs: 6000, typeEmail: false, jsonHook: true },
  { label: "repro_exact_3", tryGstatic: true, snapMs: 6000, typeEmail: false, jsonHook: true },
  { label: "no_gstatic_6s", tryGstatic: false, snapMs: 6000, typeEmail: false, jsonHook: false },
  { label: "gstatic_4.5s", tryGstatic: true, snapMs: 4500, typeEmail: false, jsonHook: false },
  { label: "gstatic_type_6s", tryGstatic: true, snapMs: 6000, typeEmail: true, jsonHook: false },
  { label: "no_gstatic_type_6s", tryGstatic: false, snapMs: 6000, typeEmail: true, jsonHook: false },
];

const results = [];
for (const m of matrix) {
  try {
    results.push(await mintVariant(sess, m));
  } catch (e) {
    results.push({ label: m.label, err: e.message });
  }
}

// also fresh session repro exact once
const sess2 = await openSession();
results.push(
  await mintVariant(sess2, {
    label: "fresh_session_exact",
    tryGstatic: true,
    snapMs: 6000,
    typeEmail: false,
    jsonHook: true,
  })
);

const out = {
  programPrefix: sess.pack.program.slice(0, 4),
  programLen: sess.pack.program.length,
  results,
  tlLabels: results.filter((r) => r.mi?.TL).map((r) => r.label),
  uicdLabels: results.filter((r) => r.mi && !r.mi.TL).map((r) => r.label),
};
writeFileSync(S + "/repro_tl_manual.json", JSON.stringify(out, null, 2));

const anyTl = results.find((r) => r.mi?.TL);
if (anyTl) {
  writeFileSync(
    S + "/mint-accept.json",
    JSON.stringify(
      {
        engine: "jsdom",
        bang: true,
        tokenLen: anyTl.len,
        hasAAAA: anyTl.r52?.hasAAAA,
        programPrefix: sess.pack.program.slice(0, 4),
        ...anyTl.mi,
        r52: anyTl.r52,
        via: "repro_tl_manual:" + anyTl.label,
        loadVia: anyTl.loadVia,
        snapMs: anyTl.snapMs,
        ts: Date.now(),
      },
      null,
      2
    )
  );
}
console.log(JSON.stringify(out, null, 2));
process.exit(anyTl ? 0 : 3);
