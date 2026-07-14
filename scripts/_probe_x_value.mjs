/**
 * Instrument BG interpreter: log closed-over x when M schedules setTimeout(W,x).
 * Also try coercing x=0 → 1 and measure MI TL.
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
} from "../src/env.js";
import {
  assertMiAcceptsToken,
  buildMi613eParams,
} from "../src/protocolLoginZero.js";
import { parseAccounts } from "../src/accountParser.js";

const S =
  "C:/Users/93715/AppData/Local/Temp/grok-goal-449fced5b757/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
installProxy(resolveProxy());

function analyze(tok) {
  if (!tok?.startsWith("!")) return { err: "no bang", head: String(tok).slice(0, 40) };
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

async function session() {
  const jar = new CookieJar();
  const authUrl =
    OPENAUTH.authorizeBase + "xv" + Math.random().toString(36).slice(2);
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
  };
}

/**
 * modes:
 * - log: instrument x value only
 * - coerce0to1: if x==0 use 1
 * - coerce0to30k: if x==0 use 30000
 * - forceX1: always pass 1 as delay in M path
 * - forceX30k: always pass 30000
 * - baseline: no interp patch
 */
async function runMode(mode) {
  const { jar, html, pageUrl, pack, wiz } = await session();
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

  const xLog = [];
  w.__fpXLog = xLog;

  let interp = pack.interpreter;
  const needle = "(y(),setTimeout)(function(){W(q,n)},x)";
  if (!interp.includes(needle) && mode !== "baseline") {
    return { mode, err: "needle not found in interpreter" };
  }

  if (mode === "log") {
    interp = interp.replace(
      needle,
      '(y(),setTimeout)(function(){W(q,n)},(function(xx){try{window.__fpXLog.push({t:Date.now(),typeof:typeof xx,v:xx,num:+xx,json:JSON.stringify(xx)});}catch(e){}return xx;})(x))'
    );
  } else if (mode === "coerce0to1") {
    interp = interp.replace(
      needle,
      '(y(),setTimeout)(function(){W(q,n)},(function(xx){var n=+xx;try{window.__fpXLog.push({raw:xx,num:n});}catch(e){}return (n===0||xx===0||xx==="")?1:xx;})(x))'
    );
  } else if (mode === "coerce0to30k") {
    interp = interp.replace(
      needle,
      '(y(),setTimeout)(function(){W(q,n)},(function(xx){var n=+xx;try{window.__fpXLog.push({raw:xx,num:n});}catch(e){}return (n===0||xx===0||xx==="")?30000:xx;})(x))'
    );
  } else if (mode === "forceX1") {
    interp = interp.replace(needle, "(y(),setTimeout)(function(){W(q,n)},1)");
  } else if (mode === "forceX30k") {
    interp = interp.replace(needle, "(y(),setTimeout)(function(){W(q,n)},30000)");
  }

  // Also log all setTimeout delays
  const stLog = [];
  const oST = w.setTimeout.bind(w);
  w.setTimeout = function (cb, ms, ...rest) {
    const n = Number(ms);
    if (n === 0 || n === 1 || n === 30000 || n === 10000 || typeof ms === "boolean") {
      stLog.push({ typeof: typeof ms, ms, num: n });
    }
    return oST(cb, ms, ...rest);
  };

  w.eval(interp);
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

  const a = analyze(tok);
  const accept = await mi(jar, tok, wiz, pageUrl);
  return {
    mode,
    ...accept,
    tok: a,
    xLog,
    stLog,
    iframeN: w.document.querySelectorAll("iframe").length,
  };
}

const modes = [
  "baseline",
  "log",
  "coerce0to1",
  "coerce0to30k",
  "forceX1",
  "forceX30k",
];
const rows = [];
for (const mode of modes) {
  try {
    const row = await runMode(mode);
    rows.push(row);
    console.log(
      JSON.stringify({
        mode: row.mode,
        TL: row.TL,
        uicd: row.uicd,
        AAAA: row.tok?.hasAAAA,
        len: row.tok?.len || row.tok?.err,
        xLog: row.xLog,
        stLog: row.stLog,
        iframeN: row.iframeN,
        err: row.err,
      })
    );
  } catch (e) {
    rows.push({ mode, err: e.message });
    console.log(JSON.stringify({ mode, err: e.message }));
  }
}

writeFileSync(S + "/probe_x_value.json", JSON.stringify(rows, null, 2));
console.log(
  JSON.stringify({
    anyTL: rows.some((r) => r.TL),
    summary: rows.map((r) => ({
      mode: r.mode,
      TL: r.TL,
      uicd: r.uicd,
      AAAA: r.tok?.hasAAAA,
    })),
  })
);
