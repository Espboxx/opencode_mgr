/**
 * Combine findings into closest chrome-parity mint:
 * 1) early bg.f after n code 15 (W(q,n) like chrome t≈1)
 * 2) block mid blank iframe (id=1 @t~40)
 * 3) optional delay first bsc load so code-15 timestamp ~100ms
 * Measure r52 next/prev + MI TL.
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

function r52full(tok) {
  if (!tok?.startsWith("!")) return null;
  let b = tok.slice(1).replace(/-/g, "+").replace(/_/g, "/");
  while (b.length % 4) b += "=";
  const buf = Buffer.from(b, "base64");
  for (let i = 85; i < 130 && i < buf.length - 8; i++) {
    if (buf[i] === 0x52) {
      const next = buf.readUInt32BE(i + 1);
      return {
        prev: buf.readUInt32BE(i - 4),
        next,
        hasAAAA: tok.includes("AAAA"),
        len: tok.length,
        bytes: buf.length,
        payloadHex: buf
          .subarray(i + 5, Math.min(i + 5 + next, buf.length))
          .toString("hex"),
      };
    }
  }
  return null;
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

async function run(opts) {
  const jar = new CookieJar();
  const auth =
    OPENAUTH.authorizeBase + "cpm" + Math.random().toString(36).slice(2);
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

  const t0 = Date.now();
  let iframeN = 0;
  let midBlocked = 0;
  let bscLoadDelay = opts.bscDelayMs || 0;

  // Delay first bscframe load by deferring src set
  if (bscLoadDelay > 0) {
    try {
      const desc = Object.getOwnPropertyDescriptor(
        w.HTMLIFrameElement.prototype,
        "src"
      );
      if (desc?.set) {
        let first = true;
        const os = desc.set;
        Object.defineProperty(w.HTMLIFrameElement.prototype, "src", {
          configurable: true,
          enumerable: true,
          get: desc.get,
          set(v) {
            if (first && /bscframe/i.test(String(v))) {
              first = false;
              const el = this;
              setTimeout(() => {
                try {
                  os.call(el, v);
                } catch {
                  /* ignore */
                }
              }, bscLoadDelay);
              return;
            }
            return os.call(this, v);
          },
        });
      }
    } catch {
      /* ignore */
    }
  }

  const oce = w.document.createElement.bind(w.document);
  w.document.createElement = function (tag, ...rest) {
    const el = oce(tag, ...rest);
    if (String(tag).toLowerCase() === "iframe") {
      iframeN++;
      if (opts.blockMid && iframeN === 2 && Date.now() - t0 < 4000) {
        midBlocked++;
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
          setTimeout(() => obs.disconnect(), 5000);
        } catch {
          /* ignore */
        }
        queueMicrotask(kill);
        setTimeout(kill, 0);
        setTimeout(kill, 10);
      }
    }
    return el;
  };

  let saw15 = false;
  let nAt15 = null;
  const codes = new Set([15, 29, 82]);
  const ap = w.Array.prototype.push;
  w.Array.prototype.push = function (...args) {
    try {
      if (typeof args[0] === "number" && codes.has(args[0])) {
        if (args[0] === 15) {
          saw15 = true;
          nAt15 = Array.isArray(this) ? [...this] : null;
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
  const meta = { fCalls: 0, wCalls: 0, wN: null, via: null, nAt15: null };

  const collectMs = opts.collectMs || 5500;
  const tok = await new Promise((resolve) => {
    const t = setTimeout(() => resolve(null), Math.max(18000, collectMs + 8000));
    let snap = null;
    let settled = false;
    const finish = (tok, via) => {
      if (settled) return;
      if (typeof tok === "string" && tok.startsWith("!")) {
        settled = true;
        meta.via = via;
        meta.nAt15 = nAt15;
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

    let fDone = false;
    const tryF = () => {
      if (settled || fDone) return;
      if (!saw15) return;
      if (typeof bg.f !== "function") return;
      fDone = true;
      meta.fCalls++;
      try {
        bg.f(function W(q, n) {
          meta.wCalls++;
          meta.wN = Array.isArray(n) ? n.slice(0, 24) : null;
          if (typeof snap === "function") {
            try {
              // chrome-like: snap soon after W, with small delay for collect
              const delay = opts.snapDelayMs || 0;
              setTimeout(() => {
                try {
                  snap(
                    (tok) => finish(String(tok), "f.W+snap@" + delay),
                    [null, null, null, null]
                  );
                } catch {
                  /* ignore */
                }
              }, delay);
            } catch {
              /* ignore */
            }
          }
        });
      } catch {
        fDone = false;
      }
    };
    const piv = setInterval(tryF, 5);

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
          finish(null, "err");
        }
      } else finish(null, "no snap");
    }, collectMs);
  });

  let miRes = null;
  if (tok?.startsWith("!")) {
    miRes = await mi(jar, tok, wiz, pageUrl);
  }
  const r52info = r52full(tok);
  return {
    name: opts.name,
    bang: !!tok?.startsWith("!"),
    AAAA: !!tok?.includes("AAAA"),
    len: tok?.length,
    iframeN,
    midBlocked,
    r52: r52info && {
      prev: r52info.prev,
      next: r52info.next,
      hasAAAA: r52info.hasAAAA,
      len: r52info.len,
      bytes: r52info.bytes,
      payloadLen: r52info.payloadHex ? r52info.payloadHex.length / 2 : null,
    },
    TL: miRes?.TL,
    uicd: miRes?.uicd,
    firstAuth: miRes?.firstAuth,
    pwd: miRes?.pwd,
    tlValue: miRes?.tlValue,
    meta,
    prefix: pack.program.slice(0, 4),
  };
}

const variants = [
  { name: "f15+blockMid", blockMid: true, snapDelayMs: 0 },
  {
    name: "f15+blockMid+snap500",
    blockMid: true,
    snapDelayMs: 500,
  },
  {
    name: "f15+blockMid+bsc100",
    blockMid: true,
    bscDelayMs: 80,
    snapDelayMs: 200,
  },
  {
    name: "f15+blockMid+bsc100+long",
    blockMid: true,
    bscDelayMs: 80,
    snapDelayMs: 500,
    collectMs: 7000,
  },
  {
    name: "f15+blockMid+snap2000",
    blockMid: true,
    snapDelayMs: 2000,
    collectMs: 6000,
  },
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
        prev: row.r52?.prev,
        next: row.r52?.next,
        payloadLen: row.r52?.payloadLen,
        iframeN: row.iframeN,
        midBlocked: row.midBlocked,
        via: row.meta?.via,
        wN: row.meta?.wN,
        nAt15: row.meta?.nAt15,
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
            programPrefix: row.prefix,
            TL: true,
            uicd: false,
            firstAuth: row.firstAuth,
            pwd: row.pwd,
            tlValue: row.tlValue,
            r52: row.r52,
            via: "chrome_parity_mint:" + row.name,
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
writeFileSync(S + "/chrome_parity_mint.json", JSON.stringify(rows, null, 2));
const tl = rows.filter((r) => r.TL).length;
if (!tl) {
  const best = rows
    .filter((r) => r.bang)
    .sort((a, b) => (a.r52?.next || 9999) - (b.r52?.next || 9999))[0];
  writeFileSync(
    S + "/mint-accept.json",
    JSON.stringify(
      {
        engine: "jsdom",
        bang: !!best?.bang,
        tokenLen: best?.len,
        hasAAAA: best?.AAAA,
        TL: false,
        uicd: true,
        r52: best?.r52,
        via: "chrome_parity_mint_best_next",
        bestName: best?.name,
        rows: rows.map((r) => ({
          name: r.name,
          TL: r.TL,
          next: r.r52?.next,
          prev: r.r52?.prev,
          AAAA: r.AAAA,
        })),
        ts: Date.now(),
      },
      null,
      2
    )
  );
}
console.log(JSON.stringify({ tl, N: rows.length }));
process.exit(tl ? 0 : 3);
