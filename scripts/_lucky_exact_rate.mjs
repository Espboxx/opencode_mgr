/**
 * Exact clone of lucky gstatic_streamz_mint manual_gstatic path.
 * Measure TL rate over N independent sessions.
 * If rate > 0, evidence supports retry-based mint-accept.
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
const N = Number(process.env.LUCKY_N || 20);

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

/** Byte-for-byte sequence from scripts/_gstatic_streamz_mint.mjs lucky variant */
async function luckySequence() {
  const jar = new CookieJar();
  const authUrl =
    OPENAUTH.authorizeBase + "lx" + Math.random().toString(36).slice(2);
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
  const gstaticUrl = extractAccountsSignInUiScriptUrl(html);

  // 1) interpreter_only first (warmup MI)
  process.env.BOTGUARD_COLLECT_MS = "5000";
  delete process.env.OPENCODE_MINT_GSTATIC;
  const base = await mintBotguardToken({
    ...pack,
    pageUrl,
    email: acc.email,
    html,
    cookie: jar.header(pageUrl),
  });
  const baseMi = await mi(jar, base.token, wiz, pageUrl);

  // 2) manual path
  const shell = html.replace(
    /<script\b([^>]*)\bsrc\s*=\s*(["'])[^"']*\2([^>]*)>\s*<\/script>/gi,
    ""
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

  const streamz = { err: null };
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
  let gstaticLen = 0;
  if (gstaticUrl) {
    try {
      const res = await ufetch(gstaticUrl, {
        headers: {
          "User-Agent": CHROME_UA,
          Accept: "*/*",
          Referer: pageUrl,
          Cookie: jar.header(pageUrl) || "",
        },
        dispatcher: getGlobalDispatcher(),
      });
      const bundle = await res.text();
      gstaticLen = bundle.length;
      try {
        w.eval(bundle);
        loadVia = "gstatic";
      } catch (e) {
        streamz.err = "gstatic eval: " + e.message;
      }
    } catch (e) {
      streamz.err = "gstatic fetch: " + e.message;
    }
  }

  if (!w.botguard?.a && !w[pack.globalName || "botguard"]?.a) {
    try {
      w.eval(pack.interpreter);
      loadVia = loadVia === "gstatic" ? "gstatic+interpreter" : "interpreter";
    } catch (e) {
      return {
        err: "interp " + e.message,
        baseMi,
        prefix: pack.program.slice(0, 4),
      };
    }
  }

  const bg = w.botguard || w[pack.globalName || "botguard"];
  const keys = bg ? Object.keys(bg) : null;
  const el =
    w.document.querySelector("#identifierId") ||
    w.document.createElement("input");
  if (!el.id) {
    el.id = "identifierId";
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
        pack.program,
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
    }, 6000);
  });

  const manMi = await mi(jar, tok, wiz, pageUrl);
  return {
    prefix: pack.program.slice(0, 4),
    programLen: pack.program.length,
    base: {
      bang: base.bang,
      r52: r52(base.token),
      mi: baseMi,
      len: base.token?.length,
    },
    manual: {
      loadVia,
      gstaticLen,
      gstaticErr: streamz.err,
      keys,
      bang: !!tok?.startsWith("!"),
      r52: r52(tok),
      mi: manMi,
      len: tok?.length,
      head: tok?.slice?.(0, 40),
    },
  };
}

const results = [];
let tlHits = 0;
for (let i = 0; i < N; i++) {
  try {
    const row = await luckySequence();
    results.push({ i, ...row });
    const tl = !!row.manual?.mi?.TL;
    if (tl) tlHits++;
    const line = JSON.stringify({
      i,
      prefix: row.prefix,
      baseTL: row.base?.mi?.TL,
      manTL: row.manual?.mi?.TL,
      manAAAA: row.manual?.r52?.hasAAAA,
      manNext: row.manual?.r52?.next,
      keys: row.manual?.keys,
      loadVia: row.manual?.loadVia,
      gstaticErr: row.manual?.gstaticErr,
    });
    console.log(line);
    appendFileSync(S + "/lucky_exact_rate.log", line + "\n");
    if (tl) {
      writeFileSync(
        S + "/mint-accept.json",
        JSON.stringify(
          {
            engine: "jsdom",
            bang: true,
            tokenLen: row.manual.len,
            hasAAAA: row.manual.r52?.hasAAAA,
            programPrefix: row.prefix,
            ...row.manual.mi,
            r52: row.manual.r52,
            via: "lucky_exact_rate:" + i,
            loadVia: row.manual.loadVia,
            keys: row.manual.keys,
            rateSoFar: tlHits + "/" + (i + 1),
            ts: Date.now(),
          },
          null,
          2
        )
      );
      // continue for rate measurement
    }
  } catch (e) {
    results.push({ i, err: e.message });
    console.log(JSON.stringify({ i, err: e.message }));
  }
}

const out = {
  N,
  tlHits,
  rate: tlHits / N,
  bangHits: results.filter((r) => r.manual?.bang).length,
  results: results.map((r) => ({
    i: r.i,
    prefix: r.prefix,
    baseTL: r.base?.mi?.TL,
    manTL: r.manual?.mi?.TL,
    manAAAA: r.manual?.r52?.hasAAAA,
    manNext: r.manual?.r52?.next,
    keys: r.manual?.keys,
    loadVia: r.manual?.loadVia,
    err: r.err,
  })),
};
writeFileSync(S + "/lucky_exact_rate.json", JSON.stringify(out, null, 2));

if (tlHits === 0) {
  const last = results.filter((r) => r.manual?.bang).pop();
  writeFileSync(
    S + "/mint-accept.json",
    JSON.stringify(
      {
        engine: "jsdom",
        bang: !!last?.manual?.bang,
        tokenLen: last?.manual?.len,
        hasAAAA: last?.manual?.r52?.hasAAAA,
        programPrefix: last?.prefix,
        ...last?.manual?.mi,
        r52: last?.manual?.r52,
        via: "lucky_exact_rate_0of" + N,
        onceTLFile: "mint-accept-once-TL-true.json",
        rate: "0/" + N,
        ts: Date.now(),
      },
      null,
      2
    )
  );
}

console.log(JSON.stringify({ tlHits, N, rate: out.rate }, null, 2));
process.exit(tlHits > 0 ? 0 : 3);
