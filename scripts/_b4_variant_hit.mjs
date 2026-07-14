import { readFileSync, writeFileSync } from "node:fs";
import {
  CookieJar, resolveProxy, installProxy, jarFetch, absUrl,
  batchUrl, batchBody, googleBatch,
} from "../src/httpJar.js";
import {
  extractBotguardPack, extractWizContext, mintBotguardToken,
} from "../src/botguardMint.js";
import { OPENAUTH, RPC } from "../src/env.js";
import {
  assertMiAcceptsToken, buildMi613eParams, buildB4hajbParams,
  extractMiSessionPairs, parseWrbFr,
} from "../src/protocolLoginZero.js";
import { parseAccounts } from "../src/accountParser.js";

const S = process.env.OPENCODE_SCRATCH;
const N = 80;
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[1];
installProxy(resolveProxy());
process.env.OPENCODE_BSC_LOAD_MS = "140";
process.env.OPENCODE_BLOCK_MID_IFRAME = "1";
process.env.OPENCODE_MINT_LAYOUT_EMIT = "0";
process.env.OPENCODE_MINT_HOST_PAD = "0";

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

function forceKv(node, k, v) {
  if (!Array.isArray(node)) return;
  if (node.length === 2 && node[0] === k) node[1] = v;
  for (const x of node) forceKv(x, k, v);
}

for (let i = 0; i < N; i++) {
  const sess = await open();
  const m = await mintBotguardToken({
    html: sess.html, pageUrl: sess.pageUrl, email: acc.email, jar: sess.jar,
    program: sess.pack.program, interpreter: sess.pack.interpreter,
  });
  const tok = m.token || m.full;
  if (!tok?.startsWith("!")) { console.log(JSON.stringify({i, err:"nobang"})); continue; }
  const p = buildMi613eParams({ email: acc.email, bgToken: tok, wiz: sess.wiz });
  const url = batchUrl({
    rpcids: RPC.email, sourcePath: RPC.sourceIdentifier,
    fSid: sess.wiz.fSid, bl: sess.wiz.bl, dsh: sess.wiz.dsh, hl: "zh-CN",
  });
  const body = batchBody(RPC.email, p, sess.wiz.at);
  const res = await googleBatch(sess.jar, { url, dsh: sess.wiz.dsh, body, referer: sess.pageUrl });
  const miText = await res.text();
  const mi = assertMiAcceptsToken(miText);
  console.log(JSON.stringify({ i, TL: mi.TL, uicd: mi.uicd, tlLen: mi.tlValue?.length, tokLen: tok.length }));
  if (!mi.TL) continue;

  const pairs = extractMiSessionPairs(miText);
  const TL = pairs.TL || mi.tlValue;
  const parsed = parseWrbFr(miText, "MI613e");
  // full dump
  writeFileSync(S + "/mi_tl_full.txt", miText);
  writeFileSync(S + "/mi_tl_parsed.json", JSON.stringify(parsed?.data ?? null, null, 2));

  // cookies after MI
  const cookies = [...sess.jar.m.entries()].map(([k,v]) => ({k, v: String(v).slice(0,80)}));

  // pwd page
  const qs = new URLSearchParams({
    TL, app_domain: "https://auth.opencode.ai",
    checkConnection: "", checkedDomains: "", cid: pairs.cid || "3",
    client_id: sess.wiz.client_id || "",
    continue: sess.wiz.continue || "",
    dsh: sess.wiz.dsh || "",
    flowName: "GeneralOAuthFlow",
    nonce: sess.wiz.nonce || "",
    o2v: "2",
    opparams: "%3Fresponse_mode%3Dform_post",
    pstMsg: "0",
    rart: sess.wiz.rart || "",
    redirect_uri: sess.wiz.redirect_uri || "https://auth.opencode.ai/google/callback",
    response_type: "id_token",
    scope: "openid openid email",
    service: "lso",
    state: sess.wiz.state || "",
  });
  const pwdUrl = "https://accounts.google.com/v3/signin/challenge/pwd?" + qs;
  const pr = await jarFetch(sess.jar, pwdUrl, { referer: sess.pageUrl, accept: "text/html" });
  const pwdHtml = await pr.text();
  const pwdWiz = extractWizContext(pwdHtml, pwdUrl);
  const pwdPack = (() => { try { return extractBotguardPack(pwdHtml); } catch(e) { return {err:e.message}; } })();

  // mint pwd token
  let pwdTok = tok;
  let mint2meta = null;
  if (pwdPack?.program) {
    try {
      const m2 = await mintBotguardToken({
        html: pwdHtml, pageUrl: pwdUrl, email: acc.email, jar: sess.jar,
        program: pwdPack.program, interpreter: pwdPack.interpreter,
      });
      if (m2.bang && m2.token) { pwdTok = m2.token; mint2meta = { len: pwdTok.length, AAAA: pwdTok.includes("AAAA"), via: m2.loadVia }; }
    } catch (e) { mint2meta = { err: e.message }; }
  }

  // variants of B4
  const variants = [];

  // V1: shipped builder + full TL + pwd wiz + pwd tok
  const v1 = buildB4hajbParams({ password: acc.password, bgToken: pwdTok, wiz: { ...sess.wiz, ...pwdWiz }, TL, sessionPairs: pairs });
  variants.push({ name: "V1_pwd_wiz_tok", params: v1, wiz: { ...sess.wiz, ...pwdWiz } });

  // V2: identifier tok + identifier wiz + full TL
  const v2 = buildB4hajbParams({ password: acc.password, bgToken: tok, wiz: sess.wiz, TL, sessionPairs: pairs });
  variants.push({ name: "V2_id_tok", params: v2, wiz: sess.wiz });

  // V3: strip OAuth kv from fixture — only keep MI challenge keys + password + token
  const v3 = JSON.parse(JSON.stringify(v1));
  // remove extra keys not in MI challenge list
  const keep = new Set(["TL","cid","flowName","checkedDomains","checkConnection","pstMsg","client_id","continue","dsh","rart","state","nonce","redirect_uri","app_domain","o2v","opparams","scope","response_type","service"]);
  if (Array.isArray(v3[6]?.[0])) {
    v3[6][0] = v3[6][0].filter((x) => Array.isArray(x) && keep.has(x[0]));
  }
  variants.push({ name: "V3_slim_kv", params: v3, wiz: { ...sess.wiz, ...pwdWiz } });

  // V4: wrong password control
  const v4 = buildB4hajbParams({ password: "WRONG_PASS_xyz", bgToken: pwdTok, wiz: { ...sess.wiz, ...pwdWiz }, TL, sessionPairs: pairs });
  variants.push({ name: "V4_wrong_pass", params: v4, wiz: { ...sess.wiz, ...pwdWiz } });

  // V5: empty password
  const v5 = buildB4hajbParams({ password: "", bgToken: pwdTok, wiz: { ...sess.wiz, ...pwdWiz }, TL, sessionPairs: pairs });
  variants.push({ name: "V5_empty_pass", params: v5, wiz: { ...sess.wiz, ...pwdWiz } });

  const results = [];
  for (const v of variants) {
    const w = v.wiz;
    const burl = batchUrl({
      rpcids: RPC.password, sourcePath: RPC.sourcePassword,
      fSid: w.fSid || sess.wiz.fSid, bl: w.bl || sess.wiz.bl, dsh: w.dsh || sess.wiz.dsh, hl: "zh-CN",
    });
    const bbody = batchBody(RPC.password, v.params, w.at || sess.wiz.at);
    // save first body
    if (results.length === 0) writeFileSync(S + "/b4_post_sample.txt", bbody.slice(0, 4000));
    const br = await googleBatch(sess.jar, { url: burl, dsh: w.dsh || sess.wiz.dsh, body: bbody, referer: pwdUrl });
    const bt = await br.text();
    results.push({
      name: v.name,
      status: br.status,
      hasId: /id_token/.test(bt),
      empty3: bt.includes("null,null,null,[3]") || bt.includes('null,null,null,[3]'),
      checkCookie: /CheckCookie/.test(bt),
      head: bt.slice(0, 250).replace(/\n/g, "|"),
    });
  }

  const out = {
    i, email: acc.email, TL: TL?.slice(0, 20) + "...", tlLen: TL?.length,
    pairs, cookiesN: cookies.length, cookies: cookies.slice(0, 15),
    pwd: {
      status: pr.status, len: pwdHtml.length,
      hasPwd: /type=["']?password/i.test(pwdHtml),
      hasCaptcha: /g-recaptcha|recaptcha|Captcha/i.test(pwdHtml),
      at: !!pwdWiz?.at, fSid: !!pwdWiz?.fSid, bl: !!pwdWiz?.bl,
      atHead: pwdWiz?.at?.slice?.(0, 20),
      idAtHead: sess.wiz.at?.slice?.(0, 20),
      sameAt: pwdWiz?.at === sess.wiz.at,
      sameFsid: pwdWiz?.fSid === sess.wiz.fSid,
    },
    mint2meta,
    pwdTokLen: pwdTok?.length,
    idTokLen: tok?.length,
    results,
    wizKeys: Object.keys(sess.wiz || {}),
    pwdWizKeys: Object.keys(pwdWiz || {}),
  };
  writeFileSync(S + "/b4_variant_hit.json", JSON.stringify(out, null, 2));
  console.log(JSON.stringify(out, null, 2));
  process.exit(results.some((r) => r.hasId || r.checkCookie) ? 0 : 2);
}
console.log(JSON.stringify({ anyTL: false, N }));
process.exit(1);
