import { readFileSync, writeFileSync } from "fs";
import {
  CookieJar, resolveProxy, installProxy, jarFetch, absUrl,
  forceAccountsGoogleCom, batchUrl, batchBody, googleBatch, CHROME_UA,
} from "../src/httpJar.js";
import { extractBotguardPack, extractWizContext, mintBotguardToken } from "../src/botguardMint.js";
import { OPENAUTH, RPC } from "../src/env.js";
import {
  assertMiAcceptsToken, buildMi613eParams, buildB4hajbParams,
  extractMiSessionPairs, extractCheckCookieUrl,
} from "../src/protocolLoginZero.js";
import { parseAccounts } from "../src/accountParser.js";
import { fetch as ufetch } from "undici";

const S = process.env.OPENCODE_SCRATCH;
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
    pageUrl = loc; r = await jarFetch(jar, loc);
    const n = absUrl(loc, r.headers.get("location")); if (!n) break; loc = n;
  }
  const html = await r.text();
  return { jar, html, pageUrl: loc || pageUrl, wiz: extractWizContext(html, loc || pageUrl), pack: extractBotguardPack(html) };
}

function sc(res) { try { return res.headers.getSetCookie?.() || []; } catch { return []; } }
function meta(body) {
  const m = body.match(/content=["'][^"']*url=['"]([^'"]+)['"]/i) || body.match(/location\.replace\(\s*['"]([^'"]+)['"]\s*\)/i);
  return m ? m[1].replace(/\\\//g,"/").replace(/\\x3d/gi,"=").replace(/\\x26/gi,"&").replace(/&amp;/g,"&") : null;
}

for (let i = 0; i < 120; i++) {
  const sess = await open();
  const m = await mintBotguardToken({ html: sess.html, pageUrl: sess.pageUrl, email: acc.email, jar: sess.jar, program: sess.pack.program, interpreter: sess.pack.interpreter });
  const tok = m.token || m.full;
  if (!tok?.startsWith("!")) continue;
  const p = buildMi613eParams({ email: acc.email, bgToken: tok, wiz: sess.wiz });
  const miRes = await googleBatch(sess.jar, {
    url: batchUrl({ rpcids: RPC.email, sourcePath: RPC.sourceIdentifier, fSid: sess.wiz.fSid, bl: sess.wiz.bl, dsh: sess.wiz.dsh, hl: "zh-CN" }),
    dsh: sess.wiz.dsh, body: batchBody(RPC.email, p, sess.wiz.at), referer: sess.pageUrl,
  });
  const miText = await miRes.text();
  const mi = assertMiAcceptsToken(miText);
  console.log(JSON.stringify({ i, TL: mi.TL }));
  if (!mi.TL) continue;

  const pairs = extractMiSessionPairs(miText);
  const TL = pairs.TL || mi.tlValue;
  const pwdUrl = "https://accounts.google.com/v3/signin/challenge/pwd?" + new URLSearchParams({
    TL, app_domain: "https://auth.opencode.ai", checkConnection: "", checkedDomains: "", cid: "3",
    client_id: sess.wiz.client_id || "", continue: sess.wiz.continue || "", dsh: sess.wiz.dsh || "",
    flowName: "GeneralOAuthFlow", nonce: sess.wiz.nonce || "", o2v: "2", opparams: "%3Fresponse_mode%3Dform_post",
    pstMsg: "0", rart: sess.wiz.rart || "", redirect_uri: sess.wiz.redirect_uri || "https://auth.opencode.ai/google/callback",
    response_type: "id_token", scope: "openid openid email", service: "lso", state: sess.wiz.state || "",
  });
  const pr = await jarFetch(sess.jar, pwdUrl, { referer: sess.pageUrl, accept: "text/html" });
  const pwdHtml = await pr.text();
  const pwdWiz = { ...sess.wiz, ...extractWizContext(pwdHtml, pwdUrl) };
  let pwdTok = tok;
  try {
    const pack2 = extractBotguardPack(pwdHtml);
    if (pack2?.program) {
      const m2 = await mintBotguardToken({ html: pwdHtml, pageUrl: pwdUrl, email: acc.email, jar: sess.jar, program: pack2.program, interpreter: pack2.interpreter });
      if (m2.bang && m2.token) pwdTok = m2.token;
    }
  } catch {}
  const br = await googleBatch(sess.jar, {
    url: batchUrl({ rpcids: RPC.password, sourcePath: RPC.sourcePassword, fSid: pwdWiz.fSid, bl: pwdWiz.bl, dsh: pwdWiz.dsh, hl: "zh-CN", TL, soc: false }),
    dsh: pwdWiz.dsh, body: batchBody(RPC.password, buildB4hajbParams({ password: acc.password, bgToken: pwdTok, wiz: pwdWiz, TL, sessionPairs: pairs }), pwdWiz.at),
    referer: pwdUrl,
  });
  const b4Text = await br.text();
  let cont = extractCheckCookieUrl(b4Text);
  if (cont) {
    const cu = new URL(cont);
    let nested = cu.searchParams.get("continue");
    if (nested) { nested = nested.replace(/authuser=unknown/gi, "authuser=0"); cu.searchParams.set("continue", nested); cont = cu.href; }
  }

  const log = [];
  async function hop(url, referer) {
    url = forceAccountsGoogleCom(url);
    const cookie = sess.jar.header(url);
    const headers = {
      "user-agent": CHROME_UA,
      accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      "accept-language": "zh-CN,zh;q=0.9",
      "upgrade-insecure-requests": "1",
      "sec-fetch-dest": "document",
      "sec-fetch-mode": "navigate",
      "sec-fetch-site": referer ? "same-origin" : "none",
      "sec-fetch-user": "?1",
    };
    if (cookie) headers.cookie = cookie;
    if (referer) headers.referer = forceAccountsGoogleCom(referer);
    const res = await ufetch(url, { redirect: "manual", headers });
    for (const raw of sc(res)) sess.jar.setRaw(raw, new URL(url).hostname);
    const loc = forceAccountsGoogleCom(res.headers.get("location"));
    let body = "";
    if (res.status === 200 || res.status === 401) body = await res.text();
    const entry = {
      status: res.status,
      host: new URL(url).hostname,
      url: url.slice(0, 120),
      setCookieN: sc(res).length,
      setHeads: sc(res).map((s) => s.split(";")[0].slice(0, 60)),
      loc: loc?.slice(0, 120),
      meta: body ? meta(body)?.slice(0, 120) : null,
      title: (body.match(/<title>([^<]+)/i) || [])[1],
      hasId: /id_token/i.test(body),
      hasForm: /<form/i.test(body),
    };
    log.push(entry);
    console.log(JSON.stringify(entry));
    return { res, body, loc, meta: body ? meta(body) : null };
  }

  let r1 = await hop(cont, pwdUrl);
  let next = r1.loc ? absUrl(cont, r1.loc) : r1.meta ? absUrl(cont, r1.meta) : null;
  next = forceAccountsGoogleCom(next);
  let prev = cont;
  if (next) {
    const r2 = await hop(next, prev);
    prev = next;
    next = forceAccountsGoogleCom(r2.loc ? absUrl(prev, r2.loc) : r2.meta ? absUrl(prev, r2.meta) : null);
  }
  if (next) {
    const r3 = await hop(next, prev);
    if (r3.res.status === 200 && r3.body) {
      writeFileSync(S + "/consent_success.html", r3.body.slice(0, 80000));
      // form?
      const action = r3.body.match(/<form[^>]+action=["']([^"']+)["']/i);
      if (action) {
        const actionUrl = absUrl(next, action[1].replace(/&amp;/g, "&"));
        const inputs = [...r3.body.matchAll(/<input[^>]+name=["']([^"']+)["'][^>]*value=["']([^"']*)["'][^>]*>/gi)];
        const params = new URLSearchParams();
        for (const x of inputs) params.set(x[1], x[2]);
        console.log(JSON.stringify({ form: actionUrl.slice(0, 100), keys: [...params.keys()], hasId: params.has("id_token") }));
        if (params.has("id_token")) {
          writeFileSync(S + "/GOT_ID_TOKEN.txt", params.get("id_token").slice(0, 40));
        } else {
          const r4 = await hop(actionUrl, next); // may need POST - skip
        }
      }
    }
  }
  writeFileSync(S + "/novn_diag.json", JSON.stringify({ log, jar: sess.jar.entries().map(c => c.name + "@" + c.domain) }, null, 2));
  process.exit(log.some((x) => x.status === 200 && x.host === "accounts.google.com" && x.url.includes("consent")) ? 0 : 2);
}
process.exit(1);
