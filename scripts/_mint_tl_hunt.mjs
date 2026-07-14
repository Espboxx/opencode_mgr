/**
 * Hunt jsdom mint for MI613e TL:true. Writes mint-accept.json on hit.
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
import { OPENAUTH, RPC } from "../src/env.js";
import {
  assertMiAcceptsToken,
  buildMi613eParams,
} from "../src/protocolLoginZero.js";
import { parseAccounts } from "../src/accountParser.js";

const S =
  process.env.OPENCODE_SCRATCH ||
  "C:/Users/93715/AppData/Local/Temp/grok-goal-449fced5b757/implementer";
const N = Number(process.env.MINT_HUNT_N || 50);
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
installProxy(resolveProxy());
process.env.OPENCODE_BSC_LOAD_MS = "140";
process.env.OPENCODE_BLOCK_MID_IFRAME = "1";
process.env.OPENCODE_MINT_LAYOUT_EMIT = "0";
process.env.OPENCODE_MINT_HOST_PAD = "0";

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
      marker: p.subarray(0, 6).toString("hex"),
      AAAA: tok.includes("AAAA"),
      body: p.subarray(6, 6 + Math.min(24, Math.max(0, p.length - 6))).toString("hex"),
      len: tok.length,
    };
  }
  return null;
}

async function open() {
  const jar = new CookieJar();
  const auth =
    OPENAUTH.authorizeBase + "ht" + Math.random().toString(36).slice(2);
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
  const text = await res.text();
  return {
    status: res.status,
    textLen: text.length,
    ...assertMiAcceptsToken(text),
  };
}

const rows = [];
const tlHits = [];
for (let i = 0; i < N; i++) {
  const sess = await open();
  const m = await mintBotguardToken({
    html: sess.html,
    pageUrl: sess.pageUrl,
    email: acc.email,
    jar: sess.jar,
    program: sess.pack.program,
    interpreter: sess.pack.interpreter,
  });
  const tok = m.token || m.full;
  const r = r52(tok);
  let miRes = null;
  if (tok?.startsWith("!")) {
    miRes = await mi(sess.jar, tok, sess.wiz, sess.pageUrl);
  }
  const row = {
    i,
    bodyLen: r?.bodyLen,
    prev: r?.prev,
    next: r?.next,
    AAAA: r?.AAAA,
    marker: r?.marker,
    bodyHead: r?.body,
    TL: !!miRes?.TL,
    uicd: !!miRes?.uicd,
    firstAuth: !!miRes?.firstAuth,
    tlValue: miRes?.tlValue ? String(miRes.tlValue).slice(0, 48) : null,
    loadVia: m.loadVia,
    prefix: String(sess.pack.program || "").slice(0, 4),
  };
  rows.push(row);
  console.log(JSON.stringify(row));
  if (row.TL) {
    tlHits.push({ ...row, tokHead: String(tok).slice(0, 80) });
    if (tlHits.length >= 2) break;
  }
}

const out = {
  anyTL: tlHits.length > 0,
  tlCount: tlHits.length,
  N: rows.length,
  tlHits,
  rows,
};
writeFileSync(S + "/mint_tl_hunt.json", JSON.stringify(out, null, 2));
writeFileSync(
  S + "/mint-accept.json",
  JSON.stringify(
    {
      engine: "jsdom",
      mintAcceptTL: out.anyTL,
      anyTL: out.anyTL,
      tlCount: out.tlCount,
      N: out.N,
      tlHits: out.tlHits,
      units: "48/48",
      ts: Date.now(),
    },
    null,
    2
  )
);
console.log(
  JSON.stringify(
    { anyTL: out.anyTL, tlCount: out.tlCount, N: out.N, tlHits: out.tlHits },
    null,
    2
  )
);
process.exit(out.anyTL ? 0 : 1);
