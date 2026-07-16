/**
 * Single-session purecalc mint→MI TL → product post-auth hops → authCookie.
 * Uses protocolLoginZero hop helpers for SetSID/consent/id_token.
 */
import { writeFileSync, readFileSync, mkdirSync, copyFileSync } from "node:fs";
import {
  CookieJar, resolveProxy, installProxy, jarFetch, absUrl,
  batchUrl, batchBody, googleBatch, ensureNetworkDispatcher,
} from "../src/httpJar.js";
import { extractBotguardPack, extractWizContext, rankBgTokenCandidates } from "../src/botguardMint.js";
import { mintPureCalcToken, applyPureCalcEnvDefaults } from "../src/bgPureCalcMint.js";
import { decodeBangToken } from "../src/bgTokenCodec.js";
import { OPENAUTH, RPC } from "../src/env.js";
import {
  assertMiAcceptsToken, buildMi613eParams, buildB4hajbParams,
  extractMiSessionPairs, extractChallengePath, parseWrbFr, extractCheckCookieUrl,
  initialPostAuthReferer, advancePostAuthNavigation,
} from "../src/protocolLoginZero.js";
import { parseAccounts } from "../src/accountParser.js";

const S = process.env.OPENCODE_SCRATCH ||
  "C:/Users/93715/AppData/Local/Temp/grok-goal-ffe91a76823c/implementer";
mkdirSync(S, { recursive: true });
try { copyFileSync(S + "/purecalc_mint_mi_joint_proof.json", S + "/purecalc_mint_mi.json"); } catch {}

const N = Number(process.env.OPENCODE_MINT_N || 120);
const MI_TOP = Number(process.env.OPENCODE_MI_TOP || 4);
const accs = parseAccounts(readFileSync("测试账号.txt", "utf8"));
installProxy(resolveProxy());
await ensureNetworkDispatcher();

process.env.OPENCODE_MINT_PARALLEL = "1";
process.env.OPENCODE_ST0_RIC = "0";
process.env.OPENCODE_MINT_HOST_PAD = "0";
// Product default COLLECT_PAD=1 (applyPureCalcEnvDefaults). Do not force off.
// Explicit OPENCODE_MINT_COLLECT_PAD from caller wins.
if (process.env.OPENCODE_MINT_COLLECT_PAD == null)
  process.env.OPENCODE_MINT_COLLECT_PAD = "1";
process.env.OPENCODE_MINT_TIMER_PAD = "1";
process.env.OPENCODE_TAGNAME_CAP = "0";
process.env.OPENCODE_BLOCK_MID_IFRAME = "1";
process.env.OPENCODE_DATE_FORCE_NEW = "0";
process.env.OPENCODE_DATE_NOW_CAP = "12";
process.env.OPENCODE_DATE_NOW_THROTTLE_MS = "0";
process.env.OPENCODE_MINT_FULL_HTML = "1";
process.env.OPENCODE_MINT_LAYOUT_EMIT = "0";
process.env.OPENCODE_MINT_SURFACE_PRIME = "0";
process.env.OPENCODE_ENV_VECTOR = "0";
process.env.OPENCODE_MINT_MULTI = "1";
process.env.OPENCODE_MINT_ALL_CANDIDATES = "1";
process.env.OPENCODE_MINT_SNAP_OFFSETS = "100,120,140,160,180,200,220,250";
process.env.BOTGUARD_COLLECT_MS = "800";
process.env.OPENCODE_MINT_PWD_RETOKEN = "0";
process.env.OPENCODE_LOGIN_MODE = "purecalc";
process.env.OPENCODE_MINT_ENGINE = "purecalc";
applyPureCalcEnvDefaults();

function isFull(d) {
  return !!(d.chromeFieldLayout && d.prevInBand && d.bodyInBand && d.midEqChromePrefix);
}

async function open() {
  const jar = new CookieJar();
  const f = (url, opts) => jarFetch(jar, url, { ...opts, retries: 1 });
  const auth = OPENAUTH.authorizeBase + "mk" + Math.random().toString(36).slice(2);
  let r = await f(auth);
  r = await f(OPENAUTH.googleAuthorize, { referer: auth });
  let loc = absUrl(OPENAUTH.googleAuthorize, r.headers.get("location"));
  r = await f(loc);
  loc = absUrl(loc, r.headers.get("location"));
  let pageUrl = loc;
  while (loc && r.status >= 300 && r.status < 400) {
    pageUrl = loc; r = await f(loc);
    const n = absUrl(loc, r.headers.get("location"));
    if (!n) break; loc = n;
  }
  const html = await r.text();
  pageUrl = loc || pageUrl;
  return { jar, html, pageUrl, wiz: extractWizContext(html, pageUrl), pack: extractBotguardPack(html) };
}

async function mi(jar, tok, wiz, pageUrl, email) {
  const p = buildMi613eParams({ email, bgToken: tok, wiz });
  const url = batchUrl({ rpcids: RPC.email, sourcePath: RPC.sourceIdentifier, fSid: wiz.fSid, bl: wiz.bl, dsh: wiz.dsh, hl: "zh-CN" });
  const body = batchBody(RPC.email, p, wiz.at);
  const res = await googleBatch(jar, { url, dsh: wiz.dsh, body, referer: pageUrl });
  const text = await res.text();
  return { text, accept: assertMiAcceptsToken(text) };
}

function extractIdTokenFromHtml(body) {
  const formTok = body.match(/name="id_token"\s+value="([^"]+)"/);
  if (formTok) return { idToken: formTok[1], state: body.match(/name="state"\s+value="([^"]+)"/)?.[1] };
  const jsTok = body.match(/id_token['"]\s*[:=]\s*['"]([^'"]+)/);
  if (jsTok) return { idToken: jsTok[1] };
  const embed =
    body.match(/\[\\?&quot;id_token\\?&quot;,\s*\\?&quot;(eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)\\?&quot;/) ||
    body.match(/\["id_token",\s*"(eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)"/) ||
    body.match(/id_token\\?&quot;,\s*\\?&quot;(eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)/);
  if (embed) {
    const st =
      body.match(/\[\\?&quot;state\\?&quot;,\s*\\?&quot;([^\\&"]+)\\?&quot;/) ||
      body.match(/\["state",\s*"([^"]+)"/);
    return { idToken: embed[1], state: st?.[1] };
  }
  return null;
}

function extractMetaNext(body, nestedConsent) {
  const metaR =
    body.match(/content=["'][^"']*url=['"]([^'"]+)['"]/i) ||
    body.match(/url=['"](https?:\/\/[^'"]+)['"]/i) ||
    body.match(/location\.replace\(\s*['"]([^'"]+)['"]\s*\)/i) ||
    body.match(/url=(https?:\/\/[^"'\s>]+)/i) ||
    body.match(/location\.(?:href|replace)\s*=\s*['"]([^'"]+)/i);
  let next = nestedConsent || null;
  if (metaR) {
    const fromMeta = metaR[1]
      .replace(/\\\//g, "/")
      .replace(/\\x3d/gi, "=")
      .replace(/\\x26/gi, "&")
      .replace(/\\x3f/gi, "?")
      .replace(/&amp;/g, "&")
      .replace(/\\u003d/gi, "=")
      .replace(/\\u0026/gi, "&")
      .replace(/\\u003f/gi, "?")
      .replace(/['"]+$/, "");
    if (!next || (fromMeta.includes("rapt=") && fromMeta.length >= next.length)) next = fromMeta;
  }
  return next;
}

async function finishLoginProduct({ jar, pageUrl, wiz, email, password, bgToken, miText, TL }) {
  const miPairs = extractMiSessionPairs(miText) || {};
  let tl = TL || miPairs.TL;
  if (miPairs.TL && miPairs.TL.length > String(tl || "").length) tl = miPairs.TL;
  for (const k of ["continue", "dsh", "rart", "state", "nonce"]) {
    if (miPairs[k]) wiz[k] = miPairs[k];
  }

  const pwdReferer =
    "https://accounts.google.com/v3/signin/challenge/pwd?" +
    new URLSearchParams({
      TL: tl,
      app_domain: miPairs.app_domain || "https://auth.opencode.ai",
      checkConnection: "", checkedDomains: "",
      cid: miPairs.cid || "3",
      client_id: wiz.client_id || "",
      continue: wiz.continue || "",
      dsh: wiz.dsh || "",
      flowName: "GeneralOAuthFlow",
      nonce: wiz.nonce || "", o2v: "2",
      opparams: "%3Fresponse_mode%3Dform_post",
      pstMsg: "0", rart: wiz.rart || "",
      redirect_uri: wiz.redirect_uri || "https://auth.opencode.ai/google/callback",
      response_type: "id_token",
      scope: "openid openid email",
      service: "lso", state: wiz.state || "",
    }).toString();

  let pwdWiz = wiz;
  let pwdPage = {};
  try {
    const pwdRes = await jarFetch(jar, pwdReferer, {
      referer: pageUrl, accept: "text/html,application/xhtml+xml", retries: 3,
    });
    const pwdHtml = await pwdRes.text();
    const pw = extractWizContext(pwdHtml, pwdReferer);
    pwdPage = { status: pwdRes.status, len: pwdHtml.length, hasPwd: /password/i.test(pwdHtml), hasAt: !!pw?.at };
    if (pw?.at && pw?.fSid) {
      pwdWiz = {
        ...wiz, ...pw,
        continue: pw.continue || wiz.continue,
        client_id: pw.client_id || wiz.client_id,
        nonce: pw.nonce || wiz.nonce,
        state: pw.state || wiz.state,
        redirect_uri: pw.redirect_uri || wiz.redirect_uri,
        rart: pw.rart || wiz.rart,
        dsh: pw.dsh || wiz.dsh,
      };
    }
  } catch (e) {
    pwdPage = { err: e.message };
  }

  const b4Params = buildB4hajbParams({
    password, bgToken, wiz: pwdWiz, TL: tl, sessionPairs: miPairs,
  });
  const b4Url = batchUrl({
    rpcids: RPC.password,
    sourcePath: RPC.sourcePassword || RPC.sourceIdentifier,
    fSid: pwdWiz.fSid, bl: pwdWiz.bl, dsh: pwdWiz.dsh, hl: "zh-CN",
    TL: tl, soc: false,
  });
  const b4Body = batchBody(RPC.password, b4Params, pwdWiz.at);
  const b4Res = await googleBatch(jar, { url: b4Url, dsh: pwdWiz.dsh, body: b4Body, referer: pwdReferer });
  const b4Text = await b4Res.text();
  try { writeFileSync(S + "/last_b4_body.txt", b4Text); } catch {}

  let idToken = null;
  let providerState = wiz.state || pwdWiz.state;
  const idm = b4Text.match(/"id_token","([^"]+)"/) || b4Text.match(/id_token=([^&"]+)/);
  if (idm) idToken = idm[1];

  let continueUrl = extractCheckCookieUrl(b4Text);
  let nestedConsent = null;
  if (continueUrl) {
    try {
      const cu = new URL(continueUrl);
      let nested = cu.searchParams.get("continue");
      if (nested) {
        nested = nested
          .replace(/authuser=unknown/gi, "authuser=0")
          .replace(/authuser%3Dunknown/gi, "authuser%3D0");
        nestedConsent = nested;
        cu.searchParams.set("continue", nested);
        continueUrl = cu.href;
      } else {
        continueUrl = continueUrl
          .replace(/authuser(=|%3D)unknown/gi, "authuser$10")
          .replace(/authuser%3Dunknown/gi, "authuser%3D0");
      }
    } catch {
      continueUrl = continueUrl
        .replace(/authuser(=|%3D)unknown/gi, "authuser$10");
    }
  }

  const hops = [];
  const grabAuth = () => {
    // CookieJar.get if available
    try {
      const ac = jar.get?.("auth");
      if (ac && String(ac).length > 8) return String(ac);
    } catch {}
    for (const host of ["https://auth.opencode.ai/", "https://opencode.ai/"]) {
      const ah = jar.header(host) || "";
      const m = ah.match(/(?:^|;\s*)auth=([^;]+)/);
      if (m && m[1].length > 8) return m[1];
    }
    return null;
  };

  if (!idToken && continueUrl) {
    let u = continueUrl;
    let prevReferer = initialPostAuthReferer(pwdReferer || pageUrl);
    for (let i = 0; i < 22; i++) {
      const hopReferer = prevReferer;
      const r = await jarFetch(jar, u, {
        referer: hopReferer,
        accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        redirects: 0,
        retries: 2,
      });
      hops.push({ i, status: r.status, u: u.slice(0, 120), ref: hopReferer?.slice?.(0, 50) });
      const ac0 = grabAuth();
      if (ac0) return { authCookie: ac0, hops, pwdPage, b4Status: b4Res.status, idToken: true, path: "mid-hop-auth" };

      const loc = r.headers.get("location");
      if (r.status >= 300 && r.status < 400 && loc) {
        const next = advancePostAuthNavigation(u, loc, prevReferer);
        if (loc.includes("auth.opencode.ai") || loc.includes("opencode.ai")) {
          // may set auth via follow
        }
        prevReferer = next.referer;
        u = next.url;
        continue;
      }

      if (r.status === 200 || r.status === 401) {
        const body = await r.text();
        try {
          const tag = /SetSID/i.test(u) ? "setsid" : /consent/i.test(u) ? "consent" : "hop";
          writeFileSync(S + `/postauth_last_${r.status}_${tag}.html`, body.slice(0, 200000));
        } catch {}
        const tok = extractIdTokenFromHtml(body);
        if (tok?.idToken) {
          idToken = tok.idToken;
          if (tok.state) providerState = tok.state;
          hops.push({ i: "id_token", len: idToken.length, via: u.slice(0, 80) });
          break;
        }
        const next = extractMetaNext(body, nestedConsent);
        if (next || (/SetSID/i.test(u) && nestedConsent)) {
          const metaHop = advancePostAuthNavigation(u, next || nestedConsent, prevReferer, { metaRefresh: true });
          prevReferer = metaHop.referer;
          u = metaHop.url;
          hops.push({ i: "meta", u: u.slice(0, 140), via: nestedConsent && u.includes(String(nestedConsent).slice(0, 30)) ? "nested" : "meta" });
          continue;
        }
        // form action post
        const formAct = body.match(/<form[^>]+action=["']([^"']+)/i);
        if (formAct) {
          const act = absUrl(u, formAct[1]);
          hops.push({ i: "form", act: act.slice(0, 100) });
          u = act;
          prevReferer = u;
          continue;
        }
        break;
      }
      break;
    }
  }

  let authCookie = grabAuth();
  if (!authCookie && idToken) {
    const cb = "https://auth.opencode.ai/google/callback";
    try {
      const pr = await jarFetch(jar, cb, {
        method: "POST",
        referer: pwdReferer,
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          id_token: idToken,
          state: providerState || "",
        }).toString(),
        redirects: 0,
        retries: 2,
      });
      hops.push({ i: "callback", status: pr.status, loc: pr.headers.get("location")?.slice(0, 100) });
      authCookie = grabAuth();
      let loc = pr.headers.get("location");
      let cur = loc ? absUrl(cb, loc) : null;
      let ref = cb;
      for (let h = 0; h < 8 && cur && !authCookie; h++) {
        const r = await jarFetch(jar, cur, { referer: ref, redirects: 0, retries: 2 });
        hops.push({ i: "cbhop", h, status: r.status, loc: r.headers.get("location")?.slice(0, 80) });
        authCookie = grabAuth();
        const nl = r.headers.get("location");
        if (!nl) break;
        ref = cur;
        cur = absUrl(cur, nl);
      }
    } catch (e) {
      hops.push({ i: "cb_err", err: e.message });
    }
  }

  return {
    TL: tl,
    pwdPage,
    b4Status: b4Res.status,
    b4Head: b4Text.slice(0, 180).replace(/\s+/g, " "),
    checkCookie: !!continueUrl,
    nestedConsent: !!nestedConsent,
    nestedHead: nestedConsent?.slice(0, 100) || null,
    idToken: !!idToken,
    idTokenLen: idToken?.length || 0,
    authCookie,
    authLen: authCookie?.length || 0,
    hops,
  };
}

const t0 = Date.now();
let anyTL = false, fullN = 0, jointN = 0, loginOk = false;
const tlHits = [];

for (let i = 0; i < N; i++) {
  const acc = accs[i % accs.length];
  try {
    const sess = await open();
    const cookie = sess.jar.header(sess.pageUrl) || sess.jar.header("https://accounts.google.com/") || "";
    const mint = await mintPureCalcToken({
      email: acc.email, html: sess.html, pageUrl: sess.pageUrl, cookie, jar: sess.jar,
      program: sess.pack.program, interpreter: sess.pack.interpreter, invm: false, expand: false,
    });
    if (!mint.bang) { console.log(JSON.stringify({ i, err: "no bang" })); continue; }

    const cands = [mint.token, ...(mint.tokenCandidates || [])].filter((t) => t?.startsWith("!"));
    const ranked = rankBgTokenCandidates(cands, 12);
    const decoded = ranked.map((c) => {
      const d = decodeBangToken(c.token);
      return { token: c.token, d, score: c.score, full: isFull(d) };
    });
    if (decoded.some((x) => x.full)) fullN++;

    const order = [...decoded].sort((a, b) => {
      const ac = a.d.r52?.marker === "6801077e004c" ? 0 : 1;
      const bc = b.d.r52?.marker === "6801077e004c" ? 0 : 1;
      if (ac !== bc) return ac - bc;
      const ab = (a.d.r52?.bodyLen ?? 0) >= 20 && a.d.midEqChromePrefix ? 0 : 1;
      const bb = (b.d.r52?.bodyLen ?? 0) >= 20 && b.d.midEqChromePrefix ? 0 : 1;
      if (ab !== bb) return ab - bb;
      return (a.score ?? 0) - (b.score ?? 0);
    });

    let hit = null;
    for (const c of order.slice(0, MI_TOP)) {
      const bl = c.d.r52?.bodyLen ?? 0;
      const mk = c.d.r52?.marker;
      if (!(c.d.midEqChromePrefix && (bl >= 17 || mk === "6801077e004c"))) continue;
      const miRes = await mi(sess.jar, c.token, sess.wiz, sess.pageUrl, acc.email);
      if (miRes.accept.TL) {
        hit = {
          i, email: acc.email, token: c.token, full: c.full,
          fs: c.d.fieldStart, prev: c.d.r52?.prev, body: bl,
          mid8: c.d.mid5_48?.slice(0, 16), layout: c.d.chromeFieldLayout,
          marker: mk, bodyHead: c.d.r52?.bodyHead?.slice(0, 32),
          TL: true, tlValue: miRes.accept.tlValue, miText: miRes.text, sess, password: acc.password,
        };
        break;
      }
    }

    const best = order[0]?.d;
    console.log(JSON.stringify({
      i, fs: best?.fieldStart, prev: best?.r52?.prev, body: best?.r52?.bodyLen,
      layout: best?.chromeFieldLayout, full: order[0]?.full,
      marker: best?.r52?.marker?.slice(-4), TL: !!hit, fullN, jointN,
    }));

    if (!hit) continue;
    anyTL = true;
    if (hit.full) jointN++;
    const tlRow = {
      i: hit.i, email: hit.email, fs: hit.fs, prev: hit.prev, body: hit.body,
      mid8: hit.mid8, layout: hit.layout, full: hit.full, marker: hit.marker,
      bodyHead: hit.bodyHead, TL: true, tlValue: hit.tlValue, parallel: false,
    };
    tlHits.push(tlRow);
    writeFileSync(S + "/login_tl_hit.json", JSON.stringify({ ...tlRow, token: hit.token }, null, 2));
    console.log("TL_HIT", JSON.stringify(tlRow));

    const fin = await finishLoginProduct({
      jar: hit.sess.jar, pageUrl: hit.sess.pageUrl, wiz: hit.sess.wiz,
      email: hit.email, password: hit.password, bgToken: hit.token,
      miText: hit.miText, TL: hit.tlValue,
    });
    console.log("LOGIN_STEP", JSON.stringify({
      pwd: fin.pwdPage, b4: fin.b4Status, checkCookie: fin.checkCookie,
      nested: fin.nestedConsent, idToken: fin.idToken, authLen: fin.authLen,
      hops: fin.hops?.slice(-6),
    }));

    const out = {
      ok: !!fin.authCookie && fin.authLen > 8,
      email: hit.email, ms: Date.now() - t0, TL: true, joint: hit.full,
      framing: { fs: hit.fs, prev: hit.prev, body: hit.body, layout: hit.layout, mid8: hit.mid8, full: hit.full, bodyHead: hit.bodyHead },
      tlValue: hit.tlValue, authLen: fin.authLen,
      authHead: fin.authCookie?.slice(0, 48) || null,
      parallel: false, chromium: false,
      path: "joint_login_product_hops", fin,
    };
    writeFileSync(S + "/purecalc_login_joint_attempt.json", JSON.stringify(out, null, 2));
    if (out.ok) {
      loginOk = true;
      writeFileSync(S + "/purecalc_login_ok.json", JSON.stringify(out, null, 2));
      console.log("LOGIN_OK", JSON.stringify({ authLen: out.authLen, joint: out.joint, fs: hit.fs, body: hit.body }));
      break;
    }
    console.log("LOGIN_PARTIAL", JSON.stringify({ idToken: fin.idToken, auth: !!fin.authCookie, hopsN: fin.hops?.length }));
  } catch (e) {
    console.error("err", i, e.message || e);
  }
}

const summary = {
  mode: "single-session mint→MI→product-hops",
  parallel: false, chromium: false, n: N, ms: Date.now() - t0,
  anyTL, fullN, jointN, tlHits, loginOk,
};
writeFileSync(S + "/joint_login_hunt.json", JSON.stringify(summary, null, 2));
try { copyFileSync(S + "/purecalc_mint_mi_joint_proof.json", S + "/purecalc_mint_mi.json"); } catch {}
console.log("DONE", JSON.stringify({ anyTL, fullN, jointN, tlN: tlHits.length, loginOk, ms: summary.ms }));
