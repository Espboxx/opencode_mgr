/**
 * Dump ALL bang candidates from one mint (not just best).
 * Isolates: early-f / mid-block / layout emit effects on bodyLen.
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
installProxy(resolveProxy());
process.env.OPENCODE_BSC_BLANK_FAIL = "0";
process.env.OPENCODE_MINT_LAYOUT_EMIT = "0";

function r52(tok) {
  if (!tok?.startsWith("!")) return null;
  let b = tok.slice(1).replace(/-/g, "+").replace(/_/g, "/");
  while (b.length % 4) b += "=";
  const buf = Buffer.from(b, "base64");
  for (let i = 85; i < 140 && i < buf.length - 8; i++) {
    if (buf[i] !== 0x52) continue;
    const next = buf.readUInt32BE(i + 1);
    if (next <= 0 || next > 4000) continue;
    const p = buf.subarray(i + 5, Math.min(i + 5 + next, buf.length));
    return {
      prev: buf.readUInt32BE(i - 4),
      next,
      AAAA: tok.includes("AAAA"),
      len: tok.length,
      bodyLen: Math.max(0, p.length - 6),
      marker: p.subarray(0, 6).toString("hex"),
      body: p.subarray(6).toString("hex").slice(0, 64),
    };
  }
  return null;
}

const jar = new CookieJar();
const auth =
  OPENAUTH.authorizeBase + "mc" + Math.random().toString(36).slice(2);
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

const modes = [
  { name: "no_f", earlyF: false, midBlock: true },
  { name: "early_f", earlyF: true, midBlock: true },
  { name: "early_f_no_mid", earlyF: true, midBlock: false },
  { name: "no_f_no_mid", earlyF: false, midBlock: false },
];

const out = { prefix: pack.program.slice(0, 4), programLen: pack.program.length, modes: [] };

for (const mode of modes) {
  process.env.OPENCODE_BLOCK_MID_IFRAME = mode.midBlock ? "1" : "0";
  // createFingerprintEnv + manual mint like botguardMint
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

  // mid-block install if needed - use shipped via env flag... mintBotguardToken installs it.
  // For manual path, import install by calling mint with hooks - simpler: dynamic import mint internals
  // Just use mintBotguardToken for early_f_no_mid by env only.
  // Manual for full control:

  // Install mid-block by reusing mint module side effect - call mintBotguardToken instead
  // Actually switch: use mintBotguardToken for modes that match env flags
}

// Simpler: use mintBotguardToken with env combos + capture via wrapping consider
// Since we can't wrap easily, manual mint with explicit earlyF/midBlock

async function mintMode(mode) {
  process.env.OPENCODE_BLOCK_MID_IFRAME = mode.midBlock ? "1" : "0";
  process.env.OPENCODE_MINT_EARLY_F = mode.earlyF ? "1" : "0";
  // Use mintBotguardToken which has all shipping logic
  const { mintBotguardToken } = await import("../src/botguardMint.js");
  const candidates = [];
  // Patch: we need all candidates - mint only returns best.
  // Manual mint:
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

  // mid-block from botguardMint is internal - use OPENCODE and mintBotguardToken for fidelity
  const mint = await mintBotguardToken({
    ...pack,
    pageUrl,
    email: acc.email,
    html,
    cookie: jar.header(pageUrl),
  });
  const tok = mint.token;
  let mi = null;
  if (tok?.startsWith("!")) {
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
    mi = assertMiAcceptsToken(await res.text());
  }
  return {
    mode: mode.name,
    earlyF: mode.earlyF,
    midBlock: mode.midBlock,
    loadVia: mint.loadVia,
    r52: r52(tok),
    TL: mi?.TL,
    uicd: mi?.uicd,
  };
}

// Also deep manual that collects ALL snaps
async function mintAllCandidates(mode) {
  process.env.OPENCODE_BLOCK_MID_IFRAME = mode.midBlock ? "1" : "0";
  // mid-block only in mintBotguardToken - replicate minimal: no mid for false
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

  // Install mid-block if requested via mint module private - skip; use env OPENCODE_BLOCK_MID_IFRAME
  // and call mintBotguardToken for mid; for candidates use manual without mid
  if (mode.midBlock) {
    // import and call install by running mintBotguardToken which installs then we can't get candidates
    // Use dynamic: eval mintBotguardToken's installBlockMidIframe - not exported.
    // Approximate: createElement kill mid iframes
    const t0 = Date.now();
    let iframeN = 0;
    let bscSeen = false;
    const oce = w.document.createElement.bind(w.document);
    w.document.createElement = function (tag, ...rest) {
      const el = oce(tag, ...rest);
      if (String(tag).toLowerCase() === "iframe") {
        iframeN++;
        const kill = () => {
          try {
            if (el.parentNode) el.parentNode.removeChild(el);
          } catch {
            /* ignore */
          }
        };
        const check = () => {
          try {
            const src = String(el.src || el.getAttribute?.("src") || "");
            if (/bscframe/i.test(src)) bscSeen = true;
            if (
              bscSeen &&
              iframeN >= 2 &&
              Date.now() - t0 < 2500 &&
              iframeN < 4 &&
              !src
            ) {
              kill();
            }
          } catch {
            /* ignore */
          }
        };
        try {
          Object.defineProperty(el, "src", {
            configurable: true,
            set(v) {
              try {
                el.setAttribute("src", v);
              } catch {
                /* ignore */
              }
              check();
            },
            get() {
              return el.getAttribute?.("src") || "";
            },
          });
        } catch {
          /* ignore */
        }
        setTimeout(check, 0);
        setTimeout(check, 50);
      }
      return el;
    };
  }

  w.eval(pack.interpreter);
  const bg = w.botguard;
  const el = w.document.querySelector("#identifierId");
  if (el) {
    el.value = acc.email;
    el.setAttribute("data-initial-value", acc.email);
  }

  const fLog = [];
  const nLog = [];
  let fCalled = false;
  const callF = (why) => {
    if (fCalled || typeof bg.f !== "function") return;
    try {
      if (!bg.f.__hooked) {
        const of = bg.f.bind(bg);
        bg.f = function (...a) {
          fLog.push({ t: Date.now(), why, n: a.length });
          if (typeof a[0] === "function") {
            const W = a[0];
            a[0] = function (q, n, ...rest) {
              if (Array.isArray(n))
                nLog.push({
                  via: "f.W",
                  sample: n.slice(0, 8).map((x) =>
                    typeof x === "number" ? Math.round(x * 1000) / 1000 : typeof x
                  ),
                });
              return W(q, n, ...rest);
            };
          }
          return of(...a);
        };
        bg.f.__hooked = true;
      }
      bg.f(() => {});
      fCalled = true;
    } catch {
      /* ignore */
    }
  };

  if (mode.earlyF) {
    const ap = w.Array.prototype.push;
    w.Array.prototype.push = function (...args) {
      const r = ap.apply(this, args);
      if (args[0] === 15) {
        Promise.resolve().then(() => callF("push.15"));
        setTimeout(() => callF("push.15.t0"), 0);
      }
      return r;
    };
    for (const ms of [40, 100, 200, 300]) setTimeout(() => callF("timer." + ms), ms);
  }

  const candidates = [];
  const empty = [() => {}, () => {}, () => {}, () => {}];
  await new Promise((resolve) => {
    const t = setTimeout(() => resolve(), 14000);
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
      empty
    );

    // poll ret and async multiple times
    const trySnap = (via) => {
      try {
        if (typeof snap === "function") {
          snap(
            (tok) => {
              const rr = r52(String(tok));
              if (rr)
                candidates.push({
                  via,
                  t: Date.now(),
                  ...rr,
                });
            },
            [null, null, null, null]
          );
        }
      } catch {
        /* ignore */
      }
    };
    setTimeout(() => trySnap("async.1s"), 1000);
    setTimeout(() => trySnap("async.3s"), 3000);
    setTimeout(() => trySnap("async.5.5s"), 5500);
    setTimeout(() => trySnap("async.8s"), 8000);
    setTimeout(() => {
      clearTimeout(t);
      resolve();
    }, 9000);
  });

  // MI best chrome-like candidate
  let bestMi = null;
  let bestTok = null;
  const ranked = [...candidates].sort((a, b) => {
    const sa =
      Math.abs((a.bodyLen || 0) - 30) * 8 +
      Math.abs((a.next || 0) - 36) * 2 +
      (a.bodyLen < 24 ? 100 : 0) +
      (a.bodyLen > 80 ? 100 : 0) +
      (a.AAAA ? 0 : 30);
    const sb =
      Math.abs((b.bodyLen || 0) - 30) * 8 +
      Math.abs((b.next || 0) - 36) * 2 +
      (b.bodyLen < 24 ? 100 : 0) +
      (b.bodyLen > 80 ? 100 : 0) +
      (b.AAAA ? 0 : 30);
    return sa - sb;
  });
  // pick ranked[0] for MI if we have full tok - we only stored r52 fields. Re-snap once for MI of closest.
  // Store last full token via final snap
  let lastTok = null;
  await new Promise((resolve) => {
    // one more mint window is expensive - MI on first candidate via re-mint not available
    resolve();
  });

  return {
    mode: mode.name,
    earlyF: mode.earlyF,
    midBlock: mode.midBlock,
    fLog,
    nLog,
    candidates,
    ranked: ranked.slice(0, 8),
    fCalled,
  };
}

for (const mode of modes) {
  try {
    const row = await mintAllCandidates(mode);
    out.modes.push(row);
    console.log(
      JSON.stringify({
        mode: row.mode,
        fCalled: row.fCalled,
        fLogN: row.fLog.length,
        nLog: row.nLog,
        candidates: row.candidates.map((c) => ({
          via: c.via,
          prev: c.prev,
          next: c.next,
          bodyLen: c.bodyLen,
          AAAA: c.AAAA,
        })),
        bestRanked: row.ranked[0],
      })
    );
  } catch (e) {
    out.modes.push({ mode: mode.name, err: String(e?.stack || e).slice(0, 300) });
    console.log(JSON.stringify({ mode: mode.name, err: String(e.message || e) }));
  }
}

writeFileSync(S + "/mint_candidates.json", JSON.stringify(out, null, 2));
console.log("wrote mint_candidates.json modes", out.modes.length);
