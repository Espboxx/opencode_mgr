/**
 * OPENCODE_MINT_GSTATIC=1 host signal counts vs interpreter-only.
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
} from "../src/protocolLoginZero.js";
import { parseAccounts } from "../src/accountParser.js";

const S =
  process.env.OPENCODE_SCRATCH ||
  "C:/Users/93715/AppData/Local/Temp/grok-goal-449fced5b757/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
installProxy(resolveProxy());
process.env.OPENCODE_BSC_BLANK_FAIL = "0";
process.env.BOTGUARD_COLLECT_MS = "8000";

function r52(tok) {
  if (!tok?.startsWith("!")) return null;
  let b = tok.slice(1).replace(/-/g, "+").replace(/_/g, "/");
  while (b.length % 4) b += "=";
  const buf = Buffer.from(b, "base64");
  for (let i = 85; i < 130 && i < buf.length - 8; i++) {
    if (buf[i] === 0x52) {
      const next = buf.readUInt32BE(i + 1);
      const payload = buf.subarray(i + 5, Math.min(i + 5 + next, buf.length));
      return {
        prev: buf.readUInt32BE(i - 4),
        next,
        hasAAAA: tok.includes("AAAA"),
        len: tok.length,
        marker: payload.subarray(0, 6).toString("hex"),
        bodyLen: Math.max(0, payload.length - 6),
        body: payload.subarray(6).toString("hex").slice(0, 80),
      };
    }
  }
  return null;
}

async function session() {
  const jar = new CookieJar();
  const auth =
    OPENAUTH.authorizeBase + "gh" + Math.random().toString(36).slice(2);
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
    pack: extractBotguardPack(html),
    wiz: extractWizContext(html, pageUrl),
  };
}

async function mi(sess, tok) {
  if (!tok?.startsWith("!")) return { err: "no bang" };
  const p = buildMi613eParams({
    email: acc.email,
    bgToken: tok,
    wiz: sess.wiz,
  });
  const url = batchUrl({
    rpcids: RPC.email,
    sourcePath: RPC.sourceIdentifier,
    fSid: sess.wiz.fSid,
    bl: sess.wiz.bl,
    dsh: sess.wiz.dsh,
    hl: "zh-CN",
  });
  const body = batchBody(RPC.email, p, sess.wiz.at);
  const res = await googleBatch(sess.jar, {
    url,
    dsh: sess.wiz.dsh,
    body,
    referer: sess.pageUrl,
  });
  return assertMiAcceptsToken(await res.text());
}

async function instrumentedMint(gstatic) {
  process.env.OPENCODE_MINT_GSTATIC = gstatic ? "1" : "0";
  const sess = await session();
  // Use shipped mint but we need host counts — patch after env via custom path
  // Prefer mintBotguardToken for fidelity of loadVia, then also custom env probe.
  const mint = await mintBotguardToken({
    ...sess.pack,
    pageUrl: sess.pageUrl,
    email: acc.email,
    html: sess.html,
    cookie: sess.jar.header(sess.pageUrl),
  });
  const accept = await mi(sess, mint.token);
  return {
    gstatic,
    loadVia: mint.loadVia,
    bang: mint.bang,
    AAAA: !!mint.token?.includes("AAAA"),
    len: mint.token?.length,
    r52: r52(mint.token),
    mi: accept,
  };
}

// Custom env mint with counters for one gstatic run
async function deepGstatic() {
  process.env.OPENCODE_MINT_GSTATIC = "1";
  const sess = await session();
  const shell = sess.html.replace(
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
    url: sess.pageUrl,
    html: shell,
    userAgent: CHROME_UA,
  });
  for (const part of (sess.jar.header(sess.pageUrl) || "").split(";")) {
    const t = part.trim();
    if (t)
      try {
        w.document.cookie = t + "; path=/";
      } catch {
        /* ignore */
      }
  }

  const counts = {
    dateNow: 0,
    st: [],
    screen: {},
    dpr: 0,
    json: [],
    create: {},
  };
  const odn = w.Date.now.bind(w.Date);
  w.Date.now = function now() {
    counts.dateNow++;
    return odn();
  };
  const ost = w.setTimeout.bind(w);
  w.setTimeout = function (fn, ms, ...r) {
    counts.st.push(Number(ms) || 0);
    return ost(fn, ms, ...r);
  };
  for (const k of ["width", "height", "availWidth", "availHeight"]) {
    counts.screen[k] = 0;
    try {
      const d =
        Object.getOwnPropertyDescriptor(w.screen, k) ||
        Object.getOwnPropertyDescriptor(Object.getPrototypeOf(w.screen), k);
      if (d?.get) {
        const g = d.get;
        const tgt = Object.getOwnPropertyDescriptor(w.screen, k)
          ? w.screen
          : Object.getPrototypeOf(w.screen);
        Object.defineProperty(tgt, k, {
          configurable: true,
          enumerable: true,
          get() {
            counts.screen[k]++;
            return g.call(this);
          },
        });
      }
    } catch {
      /* ignore */
    }
  }
  try {
    const dd = Object.getOwnPropertyDescriptor(w, "devicePixelRatio");
    if (dd?.get) {
      Object.defineProperty(w, "devicePixelRatio", {
        configurable: true,
        enumerable: true,
        get() {
          counts.dpr++;
          return dd.get.call(this);
        },
      });
    }
  } catch {
    /* ignore */
  }
  const ojs = w.JSON.stringify.bind(w.JSON);
  w.JSON.stringify = function (v, ...a) {
    const s = ojs(v, ...a);
    if (s.length > 40 && counts.json.length < 15)
      counts.json.push(s.slice(0, 100));
    return s;
  };
  const oc = w.document.createElement.bind(w.document);
  w.document.createElement = function (tag, ...r) {
    const t = String(tag).toLowerCase();
    counts.create[t] = (counts.create[t] || 0) + 1;
    return oc(tag, ...r);
  };

  // Use shipped mint path by calling mintBotguardToken — but that creates new env.
  // Instead mirror mint internals: gstatic via env OPENCODE and re-use mintBotguardToken
  // already tested. Here run eval path similar to botguardMint with gstatic.
  const mint = await mintBotguardToken({
    ...sess.pack,
    pageUrl: sess.pageUrl,
    email: acc.email,
    html: sess.html,
    cookie: sess.jar.header(sess.pageUrl),
  });
  // counts above unused if mint creates own window — rewrite to only use mint result
  return {
    note: "deep counters need in-mint hooks; use mint result + separate",
    mint: {
      loadVia: mint.loadVia,
      bang: mint.bang,
      AAAA: !!mint.token?.includes("AAAA"),
      len: mint.token?.length,
      r52: r52(mint.token),
      mi: await mi(sess, mint.token),
    },
  };
}

const rows = [];
for (const g of [false, true]) {
  try {
    rows.push(await instrumentedMint(g));
  } catch (e) {
    rows.push({ gstatic: g, err: String(e?.message || e).slice(0, 200) });
  }
}

const out = { rows, ts: Date.now() };
writeFileSync(S + "/gstatic_host_counts.json", JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
process.exit(rows.some((r) => r.mi?.TL) ? 0 : 3);
