/**
 * Mint like chrome n_array_path_c: deliver token via bg.f → W(q,n) ASAP after
 * bsc success (code 15), not only asyncSnap@5500. Also optional mid-iframe block.
 * Measure r52 next + MI TL.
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

const S =
  process.env.OPENCODE_SCRATCH ||
  "C:/Users/93715/AppData/Local/Temp/grok-goal-449fced5b757/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
process.env.OPENCODE_BSC_BLANK_FAIL = "0";
process.env.OPENCODE_MINT_CALL_F = "0";
installProxy(resolveProxy());

function r52(tok) {
  if (!tok?.startsWith("!")) return null;
  let b = tok.slice(1).replace(/-/g, "+").replace(/_/g, "/");
  while (b.length % 4) b += "=";
  const buf = Buffer.from(b, "base64");
  for (let i = 85; i < 130 && i < buf.length - 8; i++) {
    if (buf[i] === 0x52) {
      return {
        prev: buf.readUInt32BE(i - 4),
        next: buf.readUInt32BE(i + 1),
        hasAAAA: tok.includes("AAAA"),
        len: tok.length,
      };
    }
  }
  return { hasAAAA: tok?.includes("AAAA"), len: tok?.length };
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

async function run(opts = {}) {
  const jar = new CookieJar();
  const auth =
    OPENAUTH.authorizeBase + "cfm" + Math.random().toString(36).slice(2);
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
  const pack = extractBotguardPack(html);
  const wiz = extractWizContext(html, pageUrl);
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
  Object.defineProperty(w, "outerWidth", {
    configurable: true,
    get: () => 1898,
  });
  Object.defineProperty(w, "outerHeight", {
    configurable: true,
    get: () => 2058,
  });

  let iframeN = 0;
  let midBlocked = 0;
  const t0 = Date.now();
  if (opts.blockMid) {
    const oce = w.document.createElement.bind(w.document);
    w.document.createElement = function (tag, ...rest) {
      const el = oce(tag, ...rest);
      if (String(tag).toLowerCase() === "iframe") {
        iframeN++;
        if (iframeN === 2 && Date.now() - t0 < 3000) {
          midBlocked++;
          // remove if appended
          const kill = () => {
            try {
              if (el.parentNode) el.parentNode.removeChild(el);
            } catch {
              /* ignore */
            }
          };
          try {
            const obs = new w.MutationObserver(kill);
            obs.observe(w.document.documentElement, {
              childList: true,
              subtree: true,
            });
            setTimeout(() => obs.disconnect(), 4000);
          } catch {
            /* ignore */
          }
          queueMicrotask(kill);
        }
      }
      return el;
    };
  } else {
    const oce = w.document.createElement.bind(w.document);
    w.document.createElement = function (tag, ...rest) {
      const el = oce(tag, ...rest);
      if (String(tag).toLowerCase() === "iframe") iframeN++;
      return el;
    };
  }

  // track n code 15
  let saw15 = false;
  let nSnap = null;
  const codes = new Set([15, 29, 82]);
  const ap = w.Array.prototype.push;
  w.Array.prototype.push = function (...args) {
    try {
      if (typeof args[0] === "number" && codes.has(args[0])) {
        if (args[0] === 15) {
          saw15 = true;
          nSnap = this.slice ? this.slice() : [...this];
        }
      }
    } catch {
      /* ignore */
    }
    return ap.apply(this, args);
  };

  w.eval(pack.interpreter);
  const bg = w.botguard;
  const el = w.document.querySelector("#identifierId");
  if (el) {
    el.value = acc.email;
    el.setAttribute("data-initial-value", acc.email);
  }

  const empty = [() => {}, () => {}, () => {}, () => {}];
  const meta = {
    fCalls: 0,
    wCalls: 0,
    wN: null,
    via: null,
    saw15: false,
  };

  const tok = await new Promise((resolve) => {
    const t = setTimeout(() => resolve(null), 16000);
    let snap = null;
    let settled = false;
    const finish = (tok, via) => {
      if (settled) return;
      if (typeof tok === "string" && tok.startsWith("!")) {
        settled = true;
        meta.via = via;
        clearTimeout(t);
        resolve(tok);
      }
    };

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
      empty
    );

    // Poll for bsc success then call f like chrome (immediate W when M void)
    let fTried = 0;
    const tryF = () => {
      if (settled) return;
      if (!saw15 && fTried < 200) {
        // also try f before 15? chrome had f at t=1 with full n including 15
        // so 15 already happened. Wait for 15.
      }
      if (typeof bg.f !== "function") return;
      fTried++;
      if (!saw15 && fTried < 80) return; // wait up to ~400ms for 15 if interval 5ms
      if (meta.fCalls >= 3) return;
      try {
        meta.fCalls++;
        bg.f(function W(q, n) {
          meta.wCalls++;
          meta.wN = Array.isArray(n) ? n.slice(0, 20) : null;
          meta.saw15 = saw15;
          // After W, try async snap immediately for token
          if (typeof snap === "function") {
            try {
              snap(
                (tok) => finish(String(tok), "f.W+asyncSnap"),
                [null, null, null, null]
              );
            } catch {
              /* ignore */
            }
          }
        });
      } catch {
        /* ignore */
      }
    };

    const piv = setInterval(tryF, 5);
    // also baseline async path at collect time
    setTimeout(() => {
      clearInterval(piv);
      if (settled) return;
      if (typeof snap === "function") {
        try {
          snap(
            (tok) => finish(String(tok), "asyncSnap@collect"),
            [null, null, null, null]
          );
        } catch (e) {
          finish(null, "err:" + e.message);
        }
      } else {
        finish(null, "no snap");
      }
    }, opts.collectMs || 5500);
  });

  let miRes = null;
  if (tok?.startsWith("!")) {
    miRes = await mi(jar, tok, wiz, pageUrl);
  }
  return {
    name: opts.name,
    bang: !!tok?.startsWith("!"),
    AAAA: !!tok?.includes("AAAA"),
    len: tok?.length,
    iframeN,
    midBlocked,
    r52: r52(tok),
    TL: miRes?.TL,
    uicd: miRes?.uicd,
    meta,
    prefix: pack.program.slice(0, 4),
  };
}

const variants = [
  { name: "f_after_15", blockMid: false },
  { name: "f_after_15+blockMid", blockMid: true },
  { name: "f_after_15+blockMid+long", blockMid: true, collectMs: 8000 },
];

const rows = [];
for (const v of variants) {
  try {
    const row = await run(v);
    rows.push(row);
    console.log(
      JSON.stringify({
        name: row.name,
        TL: row.TL,
        uicd: row.uicd,
        AAAA: row.AAAA,
        next: row.r52?.next,
        prev: row.r52?.prev,
        iframeN: row.iframeN,
        midBlocked: row.midBlocked,
        via: row.meta?.via,
        fCalls: row.meta?.fCalls,
        wCalls: row.meta?.wCalls,
        wN: row.meta?.wN,
        prefix: row.prefix,
      })
    );
    if (row.TL) {
      writeFileSync(
        S + "/mint-accept.json",
        JSON.stringify(
          {
            engine: "jsdom",
            bang: true,
            tokenLen: row.len,
            hasAAAA: row.AAAA,
            TL: true,
            uicd: false,
            via: "chrome_f_path_mint:" + row.name,
            r52: row.r52,
            meta: row.meta,
            ts: Date.now(),
          },
          null,
          2
        )
      );
      break;
    }
  } catch (e) {
    rows.push({ name: v.name, err: e.message.slice(0, 200) });
    console.log("err", v.name, e.message.slice(0, 120));
  }
}
writeFileSync(S + "/chrome_f_path_mint.json", JSON.stringify(rows, null, 2));
const tl = rows.filter((r) => r.TL).length;
console.log(JSON.stringify({ tl, N: rows.length }));
process.exit(tl ? 0 : 3);
