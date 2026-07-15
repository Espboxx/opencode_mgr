/**
 * Shipped-path mint → MI613e accept check. Evidence for C3.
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
  mintBotguardToken,
} from "../src/botguardMint.js";
import { CHROME_UA, OPENAUTH, RPC } from "../src/env.js";
import {
  assertMiAcceptsToken,
  buildMi613eParams,
} from "../src/protocolLoginZero.js";
import { parseAccounts } from "../src/accountParser.js";

const S =
  process.env.OPENCODE_SCRATCH ||
  "C:/Users/93715/AppData/Local/Temp/grok-goal-449fced5b757/implementer";
const N = Number(process.env.OPENCODE_MINT_N || 6);
const BROWSERINFO_STAGE = process.env.OPENCODE_BROWSERINFO_STAGE || "none";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
installProxy(resolveProxy());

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
      body: p.subarray(6).toString("hex").slice(0, 96),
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
    OPENAUTH.authorizeBase + "ma" + Math.random().toString(36).slice(2);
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

async function browserInfo(jar, wiz, pageUrl) {
  const url =
    "https://accounts.google.com" +
    RPC.browserInfoPath +
    "?" +
    new URLSearchParams({
      "f.sid": wiz.fSid,
      bl: wiz.bl,
      hl: "zh-CN",
      dsh: wiz.dsh,
      _reqid: String(100000 + Math.floor(Math.random() * 900000)),
      rt: "j",
    });
  const res = await jarFetch(jar, url, {
    method: "POST",
    contentType: "application/x-www-form-urlencoded;charset=UTF-8",
    origin: "https://accounts.google.com",
    referer: pageUrl,
    headers: { "x-same-domain": "1" },
    body: new URLSearchParams({
      "f.req": JSON.stringify([
        9,
        1,
        1.5,
        [null, 2160, 3840],
        [null, 963, 1529],
        [1, 1, null, 1],
        [0, 0, 0],
      ]),
      at: wiz.at,
    }).toString(),
  });
  const text = await res.text();
  return {
    status: res.status,
    mt: text.includes('"f.mt"'),
  };
}

const rows = [];
let anyTL = false;
for (let i = 0; i < N; i++) {
  const sess = await open();
  try {
    let bi = null;
    if (BROWSERINFO_STAGE === "before-mint") {
      bi = await browserInfo(sess.jar, sess.wiz, sess.pageUrl);
    }
    const m = await mintBotguardToken({
      html: sess.html,
      pageUrl: sess.pageUrl,
      email: acc.email,
      jar: sess.jar,
      program: sess.pack.program,
      interpreter: sess.pack.interpreter,
    });
    const tok = m.token || m.full || null;
    const r = r52(tok);
    let miRes = null;
    if (BROWSERINFO_STAGE === "after-mint") {
      bi = await browserInfo(sess.jar, sess.wiz, sess.pageUrl);
    }
    if (tok?.startsWith("!")) {
      miRes = await mi(sess.jar, tok, sess.wiz, sess.pageUrl);
      if (miRes.TL) anyTL = true;
    }
    const row = {
      i,
      prefix: String(sess.pack.program || "").slice(0, 4),
      loadVia: m.loadVia,
      bang: !!tok?.startsWith("!"),
      r52: r,
      TL: miRes?.TL ?? false,
      uicd: miRes?.uicd ?? null,
      firstAuth: miRes?.firstAuth ?? null,
      browserInfoStage: BROWSERINFO_STAGE,
      browserInfo: bi,
      err: m.err || null,
    };
    rows.push(row);
    console.log(
      JSON.stringify({
        i,
        bodyLen: r?.bodyLen,
        next: r?.next,
        prev: r?.prev,
        AAAA: r?.AAAA,
        TL: row.TL,
        uicd: row.uicd,
        browserInfo: bi,
      })
    );
  } catch (e) {
    rows.push({ i, err: String(e.message || e).slice(0, 160) });
    console.log(i, "ERR", e.message);
  }
}

writeFileSync(S + "/mint_accept_once.json", JSON.stringify(rows, null, 2));
const status = {
  mintAcceptTL: anyTL,
  n: N,
  bestBody: Math.max(...rows.map((r) => r.r52?.bodyLen || 0), 0),
  bestNext: Math.max(...rows.map((r) => r.r52?.next || 0), 0),
  bodies: rows.map((r) => r.r52?.bodyLen),
  residual: anyTL
    ? "closed"
    : "body digest still uicd after screen15+BarProp",
  c3: anyTL ? "pass" : "fail",
  ts: Date.now(),
};
writeFileSync(S + "/VERIFICATION_STATUS.json", JSON.stringify(status, null, 2));
console.log(JSON.stringify(status, null, 2));
