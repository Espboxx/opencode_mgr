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
  assertMiAcceptsToken, buildMi613eParams, buildB4hajbParams, parseWrbFr, extractTL,
} from "../src/protocolLoginZero.js";
import { parseAccounts } from "../src/accountParser.js";

const S = process.env.OPENCODE_SCRATCH ||
  "C:/Users/93715/AppData/Local/Temp/grok-goal-449fced5b757/implementer";
const N = Number(process.env.MINT_HUNT_N || 80);
const accs = parseAccounts(readFileSync("测试账号.txt", "utf8")).slice(0, 2);
installProxy(resolveProxy());
for (const k of ["OPENCODE_BSC_LOAD_MS","OPENCODE_BLOCK_MID_IFRAME","OPENCODE_MINT_LAYOUT_EMIT","OPENCODE_MINT_HOST_PAD"]) {
  if (!process.env[k]) {
    if (k === "OPENCODE_BSC_LOAD_MS") process.env[k] = "140";
    if (k === "OPENCODE_BLOCK_MID_IFRAME") process.env[k] = "1";
    if (k === "OPENCODE_MINT_LAYOUT_EMIT") process.env[k] = "0";
    if (k === "OPENCODE_MINT_HOST_PAD") process.env[k] = "0";
  }
}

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
      AAAA: tok.includes("AAAA"),
      body: p.subarray(6, 6 + Math.min(24, Math.max(0, p.length - 6))).toString("hex"),
      len: tok.length,
    };
  }
  return null;
}

function extractSessionPairs(miText) {
  const pairs = {};
  const re = /\\?"([A-Za-z_]+)\\?"\s*,\s*\\?"([^"\\]*)/g;
  let m;
  while ((m = re.exec(miText))) {
    if (["TL","cid","continue","dsh","rart","client_id","state","nonce","redirect_uri",
      "flowName","service","checkConnection","checkedDomains","pstMsg","app_domain",
      "o2v","opparams","scope","response_type"].includes(m[1])) {
      pairs[m[1]] = m[2].replace(/\\u003d/g, "=").replace(/\\u0026/g, "&");
    }
  }
  return pairs;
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

function forceKv(node, k, v) {
  if (!Array.isArray(node)) return;
  if (node.length === 2 && node[0] === k) node[1] = v;
  for (const x of node) forceKv(x, k, v);
}

async function tryB4(sess, tok, wiz, TL, miText, password, label) {
  const pairs = extractSessionPairs(miText);
  const variants = [];

  // A: shipped builder
  const a = buildB4hajbParams({ password, bgToken: tok, wiz, TL });
  variants.push({ name: "A_shipped", params: a, wiz });

  // B: chrome_click_next empty connection + pstMsg=0
  const b = JSON.parse(JSON.stringify(a));
  forceKv(b, "checkConnection", "");
  forceKv(b, "checkedDomains", "");
  forceKv(b, "pstMsg", "0");
  forceKv(b, "TL", TL);
  if (pairs.continue) forceKv(b, "continue", pairs.continue);
  if (pairs.dsh) forceKv(b, "dsh", pairs.dsh);
  if (pairs.rart) { forceKv(b, "rart", pairs.rart); if (Array.isArray(b[4])) b[4][0] = pairs.rart; }
  if (pairs.state) forceKv(b, "state", pairs.state);
  if (pairs.nonce) forceKv(b, "nonce", pairs.nonce);
  if (pairs.cid) forceKv(b, "cid", pairs.cid);
  if (Array.isArray(b[3]?.[4])) b[3][4][0] = password;
  variants.push({ name: "B_chrome_pwd_shape", params: b, wiz });

  // C: fetch pwd HTML and remint + use pwd wiz at
  let pwdTok = tok;
  let pwdWiz = wiz;
  let pwdMeta = {};
  try {
    const qs = new URLSearchParams({
      TL,
      app_domain: "https://auth.opencode.ai",
      checkConnection: "",
      checkedDomains: "",
      cid: pairs.cid || "3",
      client_id: wiz.client_id || "",
      continue: pairs.continue || wiz.continue || "",
      dsh: pairs.dsh || wiz.dsh || "",
      flowName: "GeneralOAuthFlow",
      nonce: wiz.nonce || "",
      o2v: "2",
      opparams: "%3Fresponse_mode%3Dform_post",
      pstMsg: "0",
      rart: pairs.rart || wiz.rart || "",
      redirect_uri: wiz.redirect_uri || "https://auth.opencode.ai/google/callback",
      response_type: "id_token",
      scope: "openid openid email",
      service: "lso",
      state: wiz.state || "",
    });
    const pwdUrl = "https://accounts.google.com/v3/signin/challenge/pwd?" + qs.toString();
    const pr = await jarFetch(sess.jar, pwdUrl, { referer: sess.pageUrl, accept: "text/html" });
    const pwdHtml = await pr.text();
    pwdMeta = {
      status: pr.status,
      len: pwdHtml.length,
      hasPwd: /type=["']?password/i.test(pwdHtml),
      hasCaptcha: /captcha|recaptcha|challenge\/selection/i.test(pwdHtml),
      head: pwdHtml.replace(/\s+/g, " ").slice(0, 200),
    };
    pwdWiz = { ...wiz, ...extractWizContext(pwdHtml, pwdUrl) };
    try {
      const pack = extractBotguardPack(pwdHtml);
      if (pack?.program) {
        const m2 = await mintBotguardToken({
          html: pwdHtml, pageUrl: pwdUrl, email: sess.email, jar: sess.jar,
          program: pack.program, interpreter: pack.interpreter,
        });
        if (m2.bang && m2.token) {
          pwdTok = m2.token;
          pwdMeta.pwdTokLen = pwdTok.length;
          pwdMeta.pwdAAAA = pwdTok.includes("AAAA");
        }
      }
    } catch (e) {
      pwdMeta.mintErr = String(e.message || e).slice(0, 160);
    }
    const c = buildB4hajbParams({ password, bgToken: pwdTok, wiz: pwdWiz, TL });
    forceKv(c, "checkConnection", "");
    forceKv(c, "checkedDomains", "");
    forceKv(c, "pstMsg", "0");
    if (Array.isArray(c[3]?.[4])) c[3][4][0] = password;
    variants.push({ name: "C_pwd_page_remint", params: c, wiz: pwdWiz, referer: pwdUrl });
  } catch (e) {
    pwdMeta.err = String(e.message || e).slice(0, 200);
  }

  const results = [];
  for (const v of variants) {
    try {
      const w = v.wiz || wiz;
      const url = batchUrl({
        rpcids: RPC.password,
        sourcePath: RPC.sourcePassword,
        fSid: w.fSid || wiz.fSid,
        bl: w.bl || wiz.bl,
        dsh: w.dsh || wiz.dsh,
        hl: "zh-CN",
      });
      const body = batchBody(RPC.password, v.params, w.at || wiz.at);
      const res = await googleBatch(sess.jar, {
        url,
        dsh: w.dsh || wiz.dsh,
        body,
        referer: v.referer || sess.pageUrl.replace("/identifier", "/challenge/pwd"),
      });
      const text = await res.text();
      results.push({
        name: v.name,
        status: res.status,
        hasId: /id_token/.test(text),
        empty3: /null,null,null,\[3\]/.test(text) || text.includes('null,null,null,[3]'),
        checkCookie: /CheckCookie/.test(text),
        head: text.slice(0, 220).replace(/\n/g, "|"),
      });
      if (results[results.length - 1].hasId || results[results.length - 1].checkCookie) break;
    } catch (e) {
      results.push({ name: v.name, err: String(e.message || e).slice(0, 160) });
    }
  }
  return { pairs, pwdMeta, results };
}

const rows = [];
const tlHits = [];
// Round-robin accounts
for (let i = 0; i < N; i++) {
  const acc = accs[i % accs.length];
  const sess = await open();
  sess.email = acc.email;
  const m = await mintBotguardToken({
    html: sess.html, pageUrl: sess.pageUrl, email: acc.email, jar: sess.jar,
    program: sess.pack.program, interpreter: sess.pack.interpreter,
  });
  const tok = m.token || m.full;
  const r = r52(tok);
  let miRes = null, miText = "";
  if (tok?.startsWith("!")) {
    const p = buildMi613eParams({ email: acc.email, bgToken: tok, wiz: sess.wiz });
    const url = batchUrl({
      rpcids: RPC.email, sourcePath: RPC.sourceIdentifier,
      fSid: sess.wiz.fSid, bl: sess.wiz.bl, dsh: sess.wiz.dsh, hl: "zh-CN",
    });
    const body = batchBody(RPC.email, p, sess.wiz.at);
    const res = await googleBatch(sess.jar, { url, dsh: sess.wiz.dsh, body, referer: sess.pageUrl });
    miText = await res.text();
    miRes = assertMiAcceptsToken(miText);
  }
  const row = {
    i, email: acc.email, bodyLen: r?.bodyLen, prev: r?.prev, next: r?.next,
    AAAA: r?.AAAA, marker: r?.marker, bodyHead: r?.body, TL: !!miRes?.TL,
    uicd: !!miRes?.uicd, firstAuth: !!miRes?.firstAuth,
    tlValue: miRes?.tlValue ? String(miRes.tlValue).slice(0, 48) : null,
    loadVia: m.loadVia, prefix: String(sess.pack.program || "").slice(0, 4),
  };
  rows.push(row);
  console.log(JSON.stringify(row));
  if (row.TL) {
    const b4 = await tryB4(sess, tok, sess.wiz, miRes.tlValue, miText, acc.password, "hit");
    const hit = {
      ...row, tokHead: String(tok).slice(0, 80),
      miTextHead: miText.slice(0, 800).replace(/\n/g, "|"),
      miTextLen: miText.length,
      b4,
    };
    tlHits.push(hit);
    writeFileSync(S + "/TL_B4_HIT.json", JSON.stringify(hit, null, 2));
    writeFileSync(S + "/mint-accept.json", JSON.stringify({
      engine: "jsdom", mintAcceptTL: true, anyTL: true, tlCount: tlHits.length,
      N: rows.length, tlHits: tlHits.map(h => ({
        i: h.i, email: h.email, bodyLen: h.bodyLen, prev: h.prev, next: h.next,
        AAAA: h.AAAA, marker: h.marker, TL: true, firstAuth: h.firstAuth,
        tlValue: h.tlValue, b4: h.b4?.results,
      })),
      units: "48/48", ts: Date.now(),
    }, null, 2));
    // stop after first hit so we can analyze B4
    break;
  }
}

const out = { anyTL: tlHits.length > 0, tlCount: tlHits.length, N: rows.length, tlHits, rows };
writeFileSync(S + "/mint_tl_b4_hunt.json", JSON.stringify(out, null, 2));
if (!out.anyTL) {
  writeFileSync(S + "/mint-accept.json", JSON.stringify({
    engine: "jsdom", mintAcceptTL: false, anyTL: false, tlCount: 0, N: rows.length,
    units: "48/48", ts: Date.now(),
  }, null, 2));
}
console.log(JSON.stringify({ anyTL: out.anyTL, tlCount: out.tlCount, N: out.N, b4: tlHits[0]?.b4?.results }, null, 2));
process.exit(out.anyTL ? 0 : 1);
