/**
 * Rewrite setTimeout(0) from BG load path to 30000 (chrome gstatic Tr path).
 * Measure impact on MI TL / iframe count / AAAA.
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
} from "../src/env.js";
import {
  assertMiAcceptsToken,
  buildMi613eParams,
  mintAcceptedBgToken,
} from "../src/protocolLoginZero.js";
import { parseAccounts } from "../src/accountParser.js";

const S =
  "C:/Users/93715/AppData/Local/Temp/grok-goal-449fced5b757/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
installProxy(resolveProxy());

function analyze(tok) {
  if (!tok?.startsWith("!")) return { err: "no bang" };
  let b = tok.slice(1).replace(/-/g, "+").replace(/_/g, "/");
  while (b.length % 4) b += "=";
  const buf = Buffer.from(b, "base64");
  for (let i = 85; i < 130 && i < buf.length - 8; i++) {
    if (buf[i] === 0x52) {
      return {
        len: tok.length,
        hasAAAA: tok.includes("AAAA"),
        r52: {
          at: i,
          prev: buf.readUInt32BE(i - 4),
          next: buf[i + 1],
          bodyHex: buf.subarray(i + 5, Math.min(i + 40, buf.length)).toString("hex"),
          midHex: buf.subarray(5, 48).toString("hex"),
        },
      };
    }
  }
  return { len: tok.length, hasAAAA: tok.includes("AAAA") };
}

async function session() {
  const jar = new CookieJar();
  const authUrl =
    OPENAUTH.authorizeBase + "trw" + Math.random().toString(36).slice(2);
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
  return { jar, html, pageUrl, wiz: extractWizContext(html, pageUrl) };
}

async function mi(jar, tok, wiz, pageUrl) {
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

/**
 * Mint with optional setTimeout rewrite inside createFingerprintEnv window.
 * modes:
 *  - baseline: shipped mintAcceptedBgToken
 *  - rewrite0to30k: map ms===0 from BG to 30000
 *  - drop0: ignore setTimeout(0) entirely (no-op timer)
 *  - delay0: map 0 → 1 (non-zero micro delay)
 */
async function mintMode(mode) {
  if (mode === "baseline") {
    const { jar, html, pageUrl, wiz } = await session();
    const mint = await mintAcceptedBgToken({
      email: acc.email,
      html,
      pageUrl,
      cookie: jar.header(pageUrl),
    });
    const accept = await mi(jar, mint.token, wiz, pageUrl);
    return {
      mode,
      engine: mint.engine,
      ...accept,
      tok: analyze(mint.token),
    };
  }

  const { jar, html, pageUrl, wiz } = await session();
  const pack = extractBotguardPack(html);
  const shell = html.replace(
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
    url: pageUrl,
    html: shell,
    userAgent: CHROME_UA,
  });
  for (const part of (jar.header(pageUrl) || "").split(";")) {
    const t = part.trim();
    if (t)
      try {
        w.document.cookie = t + "; path=/";
      } catch {
        /* ignore */
      }
  }

  const timerLog = [];
  const oST = w.setTimeout.bind(w);
  w.setTimeout = function (cb, ms, ...rest) {
    let m = Number(ms);
    if (m === 0 || m <= 1) {
      timerLog.push({ mode, raw: m, action: mode });
      if (mode === "rewrite0to30k") m = 30000;
      else if (mode === "drop0") return 0; // no-op id
      else if (mode === "delay0") m = 1;
    }
    return oST(cb, m, ...rest);
  };

  // manual mint like botguardMint core
  w.eval(pack.interpreter);
  const bg = w.botguard;
  const idEl = w.document.querySelector("#identifierId");
  if (idEl) {
    idEl.value = acc.email;
    idEl.setAttribute("data-initial-value", acc.email);
  }
  const emptyFns = [() => {}, () => {}, () => {}, () => {}];
  const tok = await new Promise((resolve) => {
    const t = setTimeout(() => resolve(null), 16000);
    let snap = null;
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
    }, 5500);
  });

  const accept = await mi(jar, tok, wiz, pageUrl);
  return {
    mode,
    ...accept,
    tok: analyze(tok),
    timerLog,
    iframeN: w.document.querySelectorAll("iframe").length,
  };
}

const modes = ["baseline", "rewrite0to30k", "drop0", "delay0"];
const rows = [];
for (const mode of modes) {
  try {
    const row = await mintMode(mode);
    rows.push(row);
    console.log(
      JSON.stringify({
        mode: row.mode,
        TL: row.TL,
        uicd: row.uicd,
        AAAA: row.tok?.hasAAAA,
        len: row.tok?.len,
        timers: row.timerLog?.length,
        iframeN: row.iframeN,
      })
    );
  } catch (e) {
    rows.push({ mode, err: e.message });
    console.log(JSON.stringify({ mode, err: e.message }));
  }
}
writeFileSync(S + "/mint_timer_rewrite.json", JSON.stringify(rows, null, 2));
console.log(JSON.stringify({ n: rows.length, anyTL: rows.some((r) => r.TL) }));
