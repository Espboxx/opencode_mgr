/**
 * Multi-candidate MI: one mint → rank snaps → try top-N tokens on same session.
 * Measures whether candidate ranking improves TL hit rate vs single best.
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
  rankBgTokenCandidates,
  decodeR52,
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
const N = Number(process.env.OPENCODE_MINT_N || 8);
const CAND = Number(process.env.OPENCODE_MI_CANDIDATES || 6);
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
installProxy(resolveProxy());

function rewriteR52Prev(token, target) {
  if (!token?.startsWith("!")) return token;
  let encoded = token.slice(1).replace(/-/g, "+").replace(/_/g, "/");
  while (encoded.length % 4) encoded += "=";
  const buf = Buffer.from(encoded, "base64");
  for (let i = 85; i < 140 && i < buf.length - 8; i++) {
    if (buf[i] !== 0x52) continue;
    const next = buf.readUInt32BE(i + 1);
    if (next <= 0 || next > 4000) continue;
    buf.writeUInt32BE(target, i - 4);
    return "!" + buf.toString("base64url");
  }
  return token;
}

async function open() {
  const jar = new CookieJar();
  const auth =
    OPENAUTH.authorizeBase + "mm" + Math.random().toString(36).slice(2);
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

async function mi(jar, tok, wiz, pageUrl) {
  const p = buildMi613eParams({
    email: acc.email,
    bgToken: tok,
    wiz,
    templateName: "legacy",
  });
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
let anyTL = false;
let tlAt = null;

for (let i = 0; i < N; i++) {
  const sess = await open();
  try {
    const m = await mintBotguardToken({
      html: sess.html,
      pageUrl: sess.pageUrl,
      email: acc.email,
      jar: sess.jar,
      program: sess.pack.program,
      interpreter: sess.pack.interpreter,
    });
    const ranked =
      Array.isArray(m.rankedCandidates) && m.rankedCandidates.length
        ? m.rankedCandidates.slice(0, CAND)
        : rankBgTokenCandidates(
            m.tokenCandidates || (m.token ? [m.token] : []),
            CAND
          );
    const probePrev = process.env.OPENCODE_PREV_REWRITE === "1";
    const candidates = probePrev && ranked.length
      ? [
          { ...ranked[0], rewritePrev: null },
          ...[34, 36, 40, 43, 48].map((target) => ({
            ...ranked[0],
            token: rewriteR52Prev(ranked[0].token, target),
            rewritePrev: target,
          })),
        ]
      : ranked;
    const candResults = [];
    let hit = false;
    for (let ci = 0; ci < candidates.length; ci++) {
      const c = candidates[ci];
      const miRes = await mi(sess.jar, c.token, sess.wiz, sess.pageUrl);
      const decoded = decodeR52(c.token);
      candResults.push({
        ci,
        score: c.score,
        rewritePrev: c.rewritePrev ?? null,
        prev: decoded?.prev,
        bodyLen: decoded?.bodyLen,
        TL: miRes.TL,
        uicd: miRes.uicd,
        status: miRes.status,
      });
      if (miRes.TL) {
        hit = true;
        anyTL = true;
        tlAt = { i, ci, prev: decoded?.prev, bodyLen: decoded?.bodyLen };
        break;
      }
    }
    const row = {
      i,
      prefix: String(sess.pack.program || "").slice(0, 4),
      candN: ranked.length,
      hit,
      cands: candResults,
    };
    rows.push(row);
    console.log(
      JSON.stringify({
        i,
        candN: ranked.length,
        hit,
        first: candResults[0],
        win: candResults.find((c) => c.TL) || null,
      })
    );
  } catch (e) {
    rows.push({ i, err: String(e.message || e).slice(0, 160) });
    console.log(JSON.stringify({ i, err: String(e.message || e).slice(0, 120) }));
  }
}

const status = {
  multiMiTL: anyTL,
  n: N,
  sessionsWithCand: rows.filter((r) => (r.candN || 0) > 1).length,
  avgCand:
    rows.reduce((a, r) => a + (r.candN || 0), 0) / Math.max(1, rows.length),
  tlAt,
  residual: anyTL ? "multi-cand closed at least once" : "multi-cand still uicd",
  c3: anyTL ? "partial" : "fail",
  ts: Date.now(),
};
writeFileSync(S + "/mint_multi_mi.json", JSON.stringify({ status, rows }, null, 2));
writeFileSync(
  "research/zero_probe/mint_multi_mi_" + Date.now() + ".json",
  JSON.stringify({ status, rows }, null, 2)
);
console.log(JSON.stringify(status, null, 2));
process.exit(anyTL ? 0 : 3);
