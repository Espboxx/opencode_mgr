import { readFileSync, writeFileSync } from "fs";
import {
  CookieJar, resolveProxy, installProxy, jarFetch, absUrl,
  batchUrl, batchBody, googleBatch,
} from "../src/httpJar.js";
import {
  extractBotguardPack, extractWizContext, mintBotguardToken,
} from "../src/botguardMint.js";
import { OPENAUTH, RPC } from "../src/env.js";
import {
  assertMiAcceptsToken, buildMi613eParams, buildB4hajbParams, parseWrbFr, extractTL,
} from "../src/protocolLoginZero.js";
import { parseAccounts } from "../src/accountParser.js";

const S = process.env.OPENCODE_SCRATCH;
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[1]; // fiyaz - got TL fast before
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
      prev: buf.readUInt32BE(i - 4), next,
      bodyLen: Math.max(0, p.length - 6),
      marker: p.subarray(0, 6).toString("hex"),
      AAAA: tok.includes("AAAA"), len: tok.length,
    };
  }
  return null;
}

async function open() {
  const jar = new CookieJar();
  const auth = OPENAUTH.authorizeBase + "ht" + Math.random().toString(36).slice(2);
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
  return { jar, html, pageUrl, wiz: extractWizContext(html, pageUrl), pack: extractBotguardPack(html) };
}

// Extract session kv pairs from MI response
function extractSessionPairs(miText) {
  const pairs = {};
  const re = /\\?"(TL|cid|continue|dsh|rart|client_id|state|nonce|redirect_uri|flowName|service|checkConnection|checkedDomains|pstMsg|app_domain|o2v|opparams|scope|response_type)\\?"\s*,\s*\\?"([^"\\]*)/g;
  let m;
  while ((m = re.exec(miText))) pairs[m[1]] = m[2];
  // also unescaped
  const re2 = /"(TL|cid|continue|dsh|rart|client_id|state|nonce|redirect_uri|flowName|service|checkConnection|checkedDomains|pstMsg|app_domain)"\s*,\s*"([^"]*)"/g;
  while ((m = re2.exec(miText))) if (!pairs[m[1]]) pairs[m[1]] = m[2];
  return pairs;
}

const N = 100;
const rows = [];
let hit = null;
for (let i = 0; i < N; i++) {
  const sess = await open();
  const m = await mintBotguardToken({
    html: sess.html, pageUrl: sess.pageUrl, email: acc.email, jar: sess.jar,
    program: sess.pack.program, interpreter: sess.pack.interpreter,
  });
  const tok = m.token || m.full;
  const r = r52(tok);
  if (!tok?.startsWith("!")) { console.log(JSON.stringify({i, err:"no bang"})); continue; }
  const p = buildMi613eParams({ email: acc.email, bgToken: tok, wiz: sess.wiz });
  const url = batchUrl({ rpcids: RPC.email, sourcePath: RPC.sourceIdentifier, fSid: sess.wiz.fSid, bl: sess.wiz.bl, dsh: sess.wiz.dsh, hl: "zh-CN" });
  const body = batchBody(RPC.email, p, sess.wiz.at);
  const res = await googleBatch(sess.jar, { url, dsh: sess.wiz.dsh, body, referer: sess.pageUrl });
  const text = await res.text();
  const mi = assertMiAcceptsToken(text);
  const row = { i, ...r, TL: mi.TL, uicd: mi.uicd, firstAuth: mi.firstAuth, tl: mi.tlValue?.slice?.(0,40) };
  rows.push(row);
  console.log(JSON.stringify(row));
  if (mi.TL) {
    hit = { i, sess, tok, miText: text, mi, r };
    break;
  }
}

if (!hit) {
  writeFileSync(S + "/b4_diag.json", JSON.stringify({ anyTL: false, N: rows.length, rows }, null, 2));
  console.log(JSON.stringify({ anyTL: false, N: rows.length }));
  process.exit(1);
}

// Build B4 variants
const TL = hit.mi.tlValue;
const pairs = extractSessionPairs(hit.miText);
const wiz = hit.sess.wiz;

// Variant A: current builder (fixture-shaped)
const b4A = buildB4hajbParams({ password: acc.password, bgToken: hit.tok, wiz, TL });

// Variant B: patch fixture pairs with MI-extracted + chrome_click_next shape
const b4B = JSON.parse(JSON.stringify(b4A));
const forceKv = (node, k, v) => {
  if (!Array.isArray(node)) return;
  if (node.length === 2 && node[0] === k) node[1] = v;
  for (const x of node) forceKv(x, k, v);
};
// chrome_click_next: empty checkConnection, empty checkedDomains, pstMsg=0
forceKv(b4B, "checkConnection", "");
forceKv(b4B, "checkedDomains", "");
forceKv(b4B, "pstMsg", "0");
forceKv(b4B, "TL", TL);
if (pairs.cid) forceKv(b4B, "cid", pairs.cid);
if (pairs.continue) forceKv(b4B, "continue", pairs.continue);
if (pairs.dsh) forceKv(b4B, "dsh", pairs.dsh);
if (pairs.rart) forceKv(b4B, "rart", pairs.rart);
if (pairs.state) forceKv(b4B, "state", pairs.state);
if (pairs.nonce) forceKv(b4B, "nonce", pairs.nonce);
// password email slot: full email not truncated
if (Array.isArray(b4B[3]?.[4])) b4B[3][4][0] = acc.password;

// Variant C: fetch pwd page HTML with TL, remint password token
const pwdUrl = "https://accounts.google.com/v3/signin/challenge/pwd?" + new URLSearchParams({
  TL, app_domain: "https://auth.opencode.ai",
  checkConnection: "", checkedDomains: "", cid: "3",
  client_id: wiz.client_id || "",
  continue: wiz.continue || "",
  dsh: wiz.dsh || "",
  flowName: "GeneralOAuthFlow",
  nonce: wiz.nonce || "",
  o2v: "2",
  opparams: "%3Fresponse_mode%3Dform_post",
  pstMsg: "0",
  rart: wiz.rart || "",
  redirect_uri: wiz.redirect_uri || "https://auth.opencode.ai/google/callback",
  response_type: "id_token",
  scope: "openid openid email",
  service: "lso",
  state: wiz.state || "",
}).toString();

let pwdHtml = "", pwdWiz = null, pwdTok = hit.tok, pwdPack = null;
try {
  const pr = await jarFetch(hit.sess.jar, pwdUrl, { referer: hit.sess.pageUrl, accept: "text/html" });
  pwdHtml = await pr.text();
  pwdWiz = extractWizContext(pwdHtml, pwdUrl);
  try {
    pwdPack = extractBotguardPack(pwdHtml);
    if (pwdPack?.program) {
      const m2 = await mintBotguardToken({
        html: pwdHtml, pageUrl: pwdUrl, email: acc.email, jar: hit.sess.jar,
        program: pwdPack.program, interpreter: pwdPack.interpreter,
      });
      if (m2.bang && m2.token) pwdTok = m2.token;
    }
  } catch (e) {
    pwdPack = { err: String(e.message || e).slice(0, 200) };
  }
} catch (e) {
  pwdHtml = "ERR " + e.message;
}

const b4C = buildB4hajbParams({
  password: acc.password,
  bgToken: pwdTok,
  wiz: { ...wiz, ...(pwdWiz || {}), at: pwdWiz?.at || wiz.at, fSid: pwdWiz?.fSid || wiz.fSid },
  TL,
});
forceKv(b4C, "checkConnection", "");
forceKv(b4C, "checkedDomains", "");
forceKv(b4C, "pstMsg", "0");
if (Array.isArray(b4C[3]?.[4])) b4C[3][4][0] = acc.password;

async function postB4(label, params, useWiz, referer) {
  const w = useWiz || wiz;
  const url = batchUrl({
    rpcids: RPC.password,
    sourcePath: RPC.sourcePassword,
    fSid: w.fSid,
    bl: w.bl || wiz.bl,
    dsh: w.dsh || wiz.dsh,
    hl: "zh-CN",
  });
  const body = batchBody(RPC.password, params, w.at || wiz.at);
  const res = await googleBatch(hit.sess.jar, {
    url, dsh: w.dsh || wiz.dsh, body,
    referer: referer || hit.sess.pageUrl.replace("/identifier", "/challenge/pwd"),
  });
  const text = await res.text();
  return {
    label,
    status: res.status,
    textHead: text.slice(0, 300).replace(/\n/g, "|"),
    hasId: /id_token/.test(text),
    empty: text.includes("null,null,null,[3]"),
    checkCookie: /CheckCookie/.test(text),
  };
}

const results = [];
results.push(await postB4("A_fixture", b4A, wiz, hit.sess.pageUrl));
// fresh open for B? same jar may be poisoned after A — use same session carefully
// Actually Google may rate-limit; try B and C on same session anyway
results.push(await postB4("B_empty_conn", b4B, wiz, pwdUrl));
results.push(await postB4("C_pwd_remint", b4C, { ...wiz, ...pwdWiz }, pwdUrl));

const out = {
  email: acc.email,
  miTry: hit.i,
  r52: hit.r,
  TL: TL?.slice(0, 48),
  pairs,
  pwdHtmlLen: pwdHtml.length,
  pwdHasInput: /type=.?password/.test(pwdHtml),
  pwdWiz: pwdWiz ? { at: !!pwdWiz.at, fSid: pwdWiz.fSid, bl: pwdWiz.bl, dsh: pwdWiz.dsh } : null,
  pwdTokLen: pwdTok?.length,
  pwdTokAAAA: pwdTok?.includes("AAAA"),
  pwdPackErr: pwdPack?.err || null,
  b4A_checkConn: b4A[6]?.[0]?.find?.(x => x[0]==="checkConnection"),
  b4B_checkConn: b4B[6]?.[0]?.find?.(x => x[0]==="checkConnection"),
  b4A_pwdSlot: b4A[3]?.[4],
  results,
  miTextHead: hit.miText.slice(0, 500).replace(/\n/g, "|"),
};
writeFileSync(S + "/b4_diag.json", JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
process.exit(results.some(r => r.hasId || r.checkCookie) ? 0 : 2);

