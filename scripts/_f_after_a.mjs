/**
 * Prove f.W fires when f is rebound after a() (F installs G.f).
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
      body: p.subarray(6).toString("hex").slice(0, 80),
      marker: p.subarray(0, 6).toString("hex"),
      AAAA: tok.includes("AAAA"),
      beforeR: buf.subarray(i - 16, i).toString("hex"),
      len: tok.length,
    };
  }
  return null;
}

async function open() {
  const jar = new CookieJar();
  const auth =
    OPENAUTH.authorizeBase + "fa" + Math.random().toString(36).slice(2);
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

const rows = [];
for (let i = 0; i < 6; i++) {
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
    r52: r,
    TL: miRes?.TL,
    uicd: miRes?.uicd,
    firstAuth: miRes?.firstAuth,
    loadVia: m.loadVia,
  };
  rows.push(row);
  console.log(
    JSON.stringify({
      i,
      bodyLen: r?.bodyLen,
      next: r?.next,
      prev: r?.prev,
      AAAA: r?.AAAA,
      marker: r?.marker,
      TL: miRes?.TL,
      uicd: miRes?.uicd,
    })
  );
  if (miRes?.TL) break;
}

const anyTL = rows.some((r) => r.TL);
writeFileSync(S + "/f_after_a.json", JSON.stringify(rows, null, 2));
writeFileSync(
  S + "/mint-accept.json",
  JSON.stringify(
    {
      engine: "jsdom",
      TL: anyTL,
      uicd: !anyTL,
      rows,
      via: "f_after_a_rebind",
      ts: Date.now(),
    },
    null,
    2
  )
);
writeFileSync(
  S + "/VERIFICATION_STATUS.json",
  JSON.stringify(
    {
      mintAcceptTL: anyTL,
      bestBody: Math.max(...rows.map((r) => r.r52?.bodyLen || 0), 0),
      bodies: rows.map((r) => r.r52?.bodyLen),
      prevs: rows.map((r) => r.r52?.prev),
      residual: anyTL
        ? "closed"
        : "f rebind after a(); body digest still open",
      c3: anyTL ? "pass" : "fail",
      ts: Date.now(),
    },
    null,
    2
  )
);
console.log("TL", anyTL);
