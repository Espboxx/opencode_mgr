import { readFileSync, writeFileSync } from "fs";
import {
  CookieJar, resolveProxy, installProxy, jarFetch, absUrl,
  batchUrl, batchBody, googleBatch,
} from "../src/httpJar.js";
import { extractBotguardPack, extractWizContext, mintBotguardToken } from "../src/botguardMint.js";
import { OPENAUTH, RPC } from "../src/env.js";
import {
  assertMiAcceptsToken, buildMi613eParams, buildB4hajbParams,
  extractMiSessionPairs, extractCheckCookieUrl,
} from "../src/protocolLoginZero.js";
import { parseAccounts } from "../src/accountParser.js";

const S = process.env.OPENCODE_SCRATCH;
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[1];
installProxy(resolveProxy());
for (const [k,v] of Object.entries({
  OPENCODE_BSC_LOAD_MS:"140", OPENCODE_BLOCK_MID_IFRAME:"1",
  OPENCODE_MINT_LAYOUT_EMIT:"0", OPENCODE_MINT_HOST_PAD:"0",
})) process.env[k]=v;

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
  pageUrl = loc || pageUrl;
  return { jar, html, pageUrl, wiz: extractWizContext(html, pageUrl), pack: extractBotguardPack(html) };
}

function metaUrl(body) {
  const m = body.match(/content=["'][^"']*url=['"]([^'"]+)['"]/i)
    || body.match(/url=['"](https?:\/\/[^'"]+)['"]/i);
  return m ? m[1].replace(/&amp;/g, "&") : null;
}

for (let i = 0; i < 80; i++) {
  const sess = await open();
  const m = await mintBotguardToken({
    html: sess.html, pageUrl: sess.pageUrl, email: acc.email, jar: sess.jar,
    program: sess.pack.program, interpreter: sess.pack.interpreter,
  });
  const tok = m.token || m.full;
  if (!tok?.startsWith("!")) continue;
  const p = buildMi613eParams({ email: acc.email, bgToken: tok, wiz: sess.wiz });
  const url = batchUrl({ rpcids: RPC.email, sourcePath: RPC.sourceIdentifier, fSid: sess.wiz.fSid, bl: sess.wiz.bl, dsh: sess.wiz.dsh, hl: "zh-CN" });
  const body = batchBody(RPC.email, p, sess.wiz.at);
  const res = await googleBatch(sess.jar, { url, dsh: sess.wiz.dsh, body, referer: sess.pageUrl });
  const miText = await res.text();
  const mi = assertMiAcceptsToken(miText);
  console.log(JSON.stringify({ i, TL: mi.TL }));
  if (!mi.TL) continue;

  const pairs = extractMiSessionPairs(miText);
  const TL = pairs.TL || mi.tlValue;
  const pwdUrl = "https://accounts.google.com/v3/signin/challenge/pwd?" + new URLSearchParams({
    TL, app_domain: "https://auth.opencode.ai", checkConnection: "", checkedDomains: "", cid: "3",
    client_id: sess.wiz.client_id || "", continue: sess.wiz.continue || "", dsh: sess.wiz.dsh || "",
    flowName: "GeneralOAuthFlow", nonce: sess.wiz.nonce || "", o2v: "2",
    opparams: "%3Fresponse_mode%3Dform_post", pstMsg: "0", rart: sess.wiz.rart || "",
    redirect_uri: sess.wiz.redirect_uri || "https://auth.opencode.ai/google/callback",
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
  const b4p = buildB4hajbParams({ password: acc.password, bgToken: pwdTok, wiz: pwdWiz, TL, sessionPairs: pairs });
  const b4url = batchUrl({ rpcids: RPC.password, sourcePath: RPC.sourcePassword, fSid: pwdWiz.fSid, bl: pwdWiz.bl, dsh: pwdWiz.dsh, hl: "zh-CN", TL, soc: false });
  const br = await googleBatch(sess.jar, { url: b4url, dsh: pwdWiz.dsh, body: batchBody(RPC.password, b4p, pwdWiz.at), referer: pwdUrl });
  const b4Text = await br.text();
  let cont = extractCheckCookieUrl(b4Text);
  if (cont) {
    const cu = new URL(cont);
    let nested = cu.searchParams.get("continue");
    if (nested) { nested = nested.replace(/authuser=unknown/gi, "authuser=0"); cu.searchParams.set("continue", nested); cont = cu.href; }
  }

  const hops = [];
  let u = cont;
  for (let h = 0; h < 15 && u; h++) {
    const cookieHdr = sess.jar.header(u);
    const r = await jarFetch(sess.jar, u, { referer: h === 0 ? pwdUrl : u, accept: "text/html,application/xhtml+xml" });
    let loc = absUrl(u, r.headers.get("location"));
    let body = "";
    if (r.status === 200 || r.status === 401) {
      body = await r.text();
      writeFileSync(S + `/postauth2_hop_${h}_${r.status}.html`, body.slice(0, 80000));
    }
    const mu = body ? metaUrl(body) : null;
    hops.push({
      h, status: r.status, u: u.slice(0, 140), loc: loc?.slice(0, 140),
      cookieLen: cookieHdr?.length, cookieNames: cookieHdr?.split("; ").map(x=>x.split("=")[0]),
      meta: mu?.slice(0, 140),
      hasId: /id_token/i.test(body),
      hasForm: /<form/i.test(body),
      title: (body.match(/<title>([^<]+)/i)||[])[1],
      bodyHead: body.replace(/\s+/g," ").slice(0, 250),
    });
    console.log(JSON.stringify(hops[hops.length-1]));
    if (r.status >= 300 && r.status < 400 && loc) { u = loc; continue; }
    if (r.status === 200 && mu) { u = absUrl(u, mu); continue; }
    if (r.status === 200 && /<form/i.test(body)) {
      const action = body.match(/<form[^>]+action=["']([^"']+)["']/i);
      const inputs = [...body.matchAll(/<input[^>]+name=["']([^"']+)["'][^>]*value=["']([^"']*)["'][^>]*>/gi)];
      if (action) {
        const actionUrl = absUrl(u, action[1].replace(/&amp;/g,"&"));
        const params = new URLSearchParams();
        for (const x of inputs) params.set(x[1], x[2]);
        if (params.has("id_token")) {
          writeFileSync(S + "/postauth2_id_token.txt", params.get("id_token").slice(0,80));
          console.log("GOT id_token", params.get("id_token").slice(0,40));
          writeFileSync(S + "/postauth2_hops.json", JSON.stringify({ hops, auth: sess.jar.get("auth"), id: true }, null, 2));
          process.exit(0);
        }
        const r2 = await jarFetch(sess.jar, actionUrl, {
          method: "POST", contentType: "application/x-www-form-urlencoded",
          origin: new URL(u).origin, referer: u, body: params.toString(), accept: "text/html",
        });
        const loc2 = absUrl(actionUrl, r2.headers.get("location"));
        hops.push({ h: h+0.5, step:"form", status: r2.status, action: actionUrl.slice(0,120), loc: loc2?.slice(0,140) });
        console.log(JSON.stringify(hops[hops.length-1]));
        if (loc2) { u = loc2; continue; }
        if (r2.status === 200) {
          const b2 = await r2.text();
          writeFileSync(S + `/postauth2_form_${h}.html`, b2.slice(0, 50000));
        }
      }
    }
    break;
  }
  writeFileSync(S + "/postauth2_hops.json", JSON.stringify({
    cont, hops,
    cookies: sess.jar.entries().map(c=>({name:c.name,domain:c.domain,path:c.path,v:String(c.value).slice(0,30)})),
    auth: sess.jar.get("auth"),
  }, null, 2));
  process.exit(0);
}
process.exit(1);
