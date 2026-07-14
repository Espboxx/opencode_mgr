/**
 * High-frequency ret0/async snap timeline to catch bodyLen 28-40 band.
 * Disables early_f so body starts bloated (~250) then shrinks.
 */
import { writeFileSync, readFileSync } from "node:fs";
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
process.env.OPENCODE_BSC_LOAD_MS = "140";
process.env.OPENCODE_BLOCK_MID_IFRAME = "1";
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
      bodyLen: Math.max(0, p.length - 6),
      body: p.subarray(6).toString("hex").slice(0, 64),
      marker: p.subarray(0, 6).toString("hex"),
      AAAA: tok.includes("AAAA"),
      len: tok.length,
    };
  }
  return null;
}

async function open() {
  const jar = new CookieJar();
  const auth =
    OPENAUTH.authorizeBase + "dt" + Math.random().toString(36).slice(2);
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
  return {
    jar,
    html,
    pageUrl,
    wiz: extractWizContext(html, pageUrl),
    pack: extractBotguardPack(html),
  };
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

const sess = await open();
let htmlOpt = sess.html.replace(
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

const { window } = await createFingerprintEnv({
  url: sess.pageUrl,
  userAgent: CHROME_UA,
  html: htmlOpt,
});
for (const part of (sess.jar.header(sess.pageUrl) || "").split(";")) {
  const t = part.trim();
  if (t)
    try {
      window.document.cookie = t + "; path=/";
    } catch {
      /* ignore */
    }
}

// mid iframe block
try {
  const { mintBotguardToken } = await import("../src/botguardMint.js");
  // just use interpreter eval path manually for dense control
} catch {
  /* ignore */
}

// install mid block from mint internals via env only
window.eval(sess.pack.interpreter);
const bg = window.botguard;
const el = window.document.querySelector("#identifierId");
if (!el) {
  const input = window.document.createElement("input");
  input.id = "identifierId";
  input.type = "text";
  window.document.body.appendChild(input);
}
const id = window.document.querySelector("#identifierId");
id.value = acc.email;
id.setAttribute("data-initial-value", acc.email);

const timeline = [];
const hostNow = Date.now.bind(Date);
const t0 = hostNow();
let asyncSnap = null;
const empty = [() => {}, () => {}, () => {}, () => {}];
const ret = bg.a(
  sess.pack.program,
  (s) => {
    if (typeof s === "function") asyncSnap = s;
  },
  true,
  undefined,
  () => {},
  [[], []],
  "",
  false,
  empty
);

// optional early f after push.15
let fCalled = false;
const earlyF = process.env.OPENCODE_DENSE_EARLY_F === "1";
if (earlyF) {
  const ap = window.Array.prototype.push;
  window.Array.prototype.push = function (...args) {
    const r = ap.apply(this, args);
    if (!fCalled && args[0] === 15 && typeof bg.f === "function") {
      fCalled = true;
      setTimeout(() => {
        try {
          bg.f(() => {});
        } catch {
          /* ignore */
        }
      }, Number(process.env.OPENCODE_MINT_EARLY_F_MS || 40));
    }
    return r;
  };
}

const bandHits = [];
for (let ms = 50; ms <= 4000; ms += 50) {
  await new Promise((r) => setTimeout(r, 50));
  const t = hostNow() - t0;
  let tok = null;
  let via = null;
  try {
    if (Array.isArray(ret) && typeof ret[0] === "function") {
      const s = ret[0](() => {});
      if (typeof s === "string" && s.startsWith("!")) {
        tok = s;
        via = "ret0";
      }
    }
  } catch {
    /* ignore */
  }
  if (!tok && typeof asyncSnap === "function") {
    try {
      await new Promise((resolve) => {
        let done = false;
        const to = setTimeout(() => {
          if (!done) {
            done = true;
            resolve();
          }
        }, 30);
        try {
          asyncSnap((s) => {
            if (!done && typeof s === "string" && s.startsWith("!")) {
              tok = s;
              via = "async";
            }
            if (!done) {
              done = true;
              clearTimeout(to);
              resolve();
            }
          }, [null, null, null, null]);
        } catch {
          if (!done) {
            done = true;
            clearTimeout(to);
            resolve();
          }
        }
      });
    } catch {
      /* ignore */
    }
  }
  if (tok) {
    const r = r52(tok);
    const row = { t, via, tok, ...r };
    timeline.push(row);
    if (r && r.bodyLen >= 24 && r.bodyLen <= 48) {
      bandHits.push(row);
      console.log(
        "BAND",
        JSON.stringify({
          t,
          via,
          bodyLen: r.bodyLen,
          next: r.next,
          prev: r.prev,
          AAAA: r.AAAA,
        })
      );
    } else if (timeline.length <= 8 || timeline.length % 10 === 0) {
      console.log(
        JSON.stringify({
          t,
          via,
          bodyLen: r?.bodyLen,
          next: r?.next,
          prev: r?.prev,
          AAAA: r?.AAAA,
        })
      );
    }
  } else if (ms % 500 === 0) {
    console.log(JSON.stringify({ t, via: null, async: !!asyncSnap }));
  }
}

let best = null;
for (const row of timeline) {
  if (!row.bodyLen) continue;
  const score = Math.abs(row.bodyLen - 30) + (row.AAAA ? 0 : 50);
  if (!best || score < best._s) best = { ...row, _s: score };
}

let miRes = null;
if (best?.tok?.startsWith("!")) {
  miRes = await mi(sess.jar, best.tok, sess.wiz, sess.pageUrl);
  console.log("MI", JSON.stringify({ ...miRes, bodyLen: best.bodyLen }));
}

const out = {
  fCalled,
  earlyF,
  n: timeline.length,
  bandHits: bandHits.map(({ tok, ...r }) => r),
  sample: timeline
    .filter((_, i) => i < 20 || i % 5 === 0)
    .map(({ tok, ...r }) => r),
  closest: best && {
    t: best.t,
    bodyLen: best.bodyLen,
    next: best.next,
    prev: best.prev,
    AAAA: best.AAAA,
  },
  mi: miRes,
};
writeFileSync(S + "/dense_timeline.json", JSON.stringify(out, null, 2));
console.log(JSON.stringify(out.closest), "band", bandHits.length, "mi", miRes);
