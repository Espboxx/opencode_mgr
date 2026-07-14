/**
 * Focused post-auth: hunt TL, B4 CheckCookie, dump every Set-Cookie + try consent variants.
 */
import { readFileSync, writeFileSync } from "fs";
import { fetch as ufetch, getGlobalDispatcher } from "undici";
import {
  CookieJar,
  resolveProxy,
  installProxy,
  jarFetch,
  absUrl,
  batchUrl,
  batchBody,
  googleBatch,
  CHROME_UA,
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
  buildB4hajbParams,
  extractMiSessionPairs,
  extractCheckCookieUrl,
} from "../src/protocolLoginZero.js";
import { parseAccounts } from "../src/accountParser.js";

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

function dumpSetCookie(res) {
  let list = [];
  try {
    list = res.headers.getSetCookie?.() || [];
  } catch {}
  if (!list.length) {
    const s = res.headers.get("set-cookie");
    if (s) list = [s];
  }
  return list.map((x) => x.slice(0, 120));
}

function metaUrl(body) {
  const m =
    body.match(/content=["'][^"']*url=['"]([^'"]+)['"]/i) ||
    body.match(/location\.replace\(\s*['"]([^'"]+)['"]\s*\)/i) ||
    body.match(/url=['"](https?:\/\/[^'"]+)['"]/i);
  if (!m) return null;
  return m[1]
    .replace(/\\\//g, "/")
    .replace(/\\x3d/gi, "=")
    .replace(/\\x26/gi, "&")
    .replace(/&amp;/g, "&");
}

for (let i = 0; i < 80; i++) {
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
  if (!tok?.startsWith("!")) continue;
  const p = buildMi613eParams({
    email: acc.email,
    bgToken: tok,
    wiz: sess.wiz,
  });
  const url = batchUrl({
    rpcids: RPC.email,
    sourcePath: RPC.sourceIdentifier,
    fSid: sess.wiz.fSid,
    bl: sess.wiz.bl,
    dsh: sess.wiz.dsh,
    hl: "zh-CN",
  });
  const res = await googleBatch(sess.jar, {
    url,
    dsh: sess.wiz.dsh,
    body: batchBody(RPC.email, p, sess.wiz.at),
    referer: sess.pageUrl,
  });
  const miText = await res.text();
  const mi = assertMiAcceptsToken(miText);
  console.log(JSON.stringify({ i, TL: mi.TL, tlLen: mi.tlValue?.length }));
  if (!mi.TL) continue;

  const pairs = extractMiSessionPairs(miText);
  const TL = pairs.TL || mi.tlValue;
  const pwdUrl =
    "https://accounts.google.com/v3/signin/challenge/pwd?" +
    new URLSearchParams({
      TL,
      app_domain: "https://auth.opencode.ai",
      checkConnection: "",
      checkedDomains: "",
      cid: "3",
      client_id: sess.wiz.client_id || "",
      continue: sess.wiz.continue || "",
      dsh: sess.wiz.dsh || "",
      flowName: "GeneralOAuthFlow",
      nonce: sess.wiz.nonce || "",
      o2v: "2",
      opparams: "%3Fresponse_mode%3Dform_post",
      pstMsg: "0",
      rart: sess.wiz.rart || "",
      redirect_uri:
        sess.wiz.redirect_uri || "https://auth.opencode.ai/google/callback",
      response_type: "id_token",
      scope: "openid openid email",
      service: "lso",
      state: sess.wiz.state || "",
    });
  const pr = await jarFetch(sess.jar, pwdUrl, {
    referer: sess.pageUrl,
    accept: "text/html",
  });
  const pwdHtml = await pr.text();
  const pwdWiz = { ...sess.wiz, ...extractWizContext(pwdHtml, pwdUrl) };
  let pwdTok = tok;
  try {
    const pack2 = extractBotguardPack(pwdHtml);
    if (pack2?.program) {
      const m2 = await mintBotguardToken({
        html: pwdHtml,
        pageUrl: pwdUrl,
        email: acc.email,
        jar: sess.jar,
        program: pack2.program,
        interpreter: pack2.interpreter,
      });
      if (m2.bang && m2.token) pwdTok = m2.token;
    }
  } catch {}

  const b4p = buildB4hajbParams({
    password: acc.password,
    bgToken: pwdTok,
    wiz: pwdWiz,
    TL,
    sessionPairs: pairs,
  });
  const b4url = batchUrl({
    rpcids: RPC.password,
    sourcePath: RPC.sourcePassword,
    fSid: pwdWiz.fSid,
    bl: pwdWiz.bl,
    dsh: pwdWiz.dsh,
    hl: "zh-CN",
    TL,
    soc: false,
  });
  const br = await googleBatch(sess.jar, {
    url: b4url,
    dsh: pwdWiz.dsh,
    body: batchBody(RPC.password, b4p, pwdWiz.at),
    referer: pwdUrl,
  });
  // capture set-cookie on B4
  const b4sc = dumpSetCookie(br);
  const b4Text = await br.text();
  writeFileSync(S + "/consent_b4.txt", b4Text);
  let cont = extractCheckCookieUrl(b4Text);
  if (cont) {
    const cu = new URL(cont);
    let nested = cu.searchParams.get("continue");
    if (nested) {
      nested = nested.replace(/authuser=unknown/gi, "authuser=0");
      cu.searchParams.set("continue", nested);
      cont = cu.href;
    }
  }

  const hops = [];
  let u = cont;
  let prev = pwdUrl;
  for (let h = 0; h < 12 && u; h++) {
    const before = new Set(sess.jar.entries().map((c) => c.name));
    const cookieHdr = sess.jar.header(u);
    const r = await jarFetch(sess.jar, u, {
      referer: prev,
      accept:
        "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8",
    });
    const sc = dumpSetCookie(r);
    const after = sess.jar.entries().map((c) => c.name);
    const newC = after.filter((n) => !before.has(n));
    let loc = absUrl(u, r.headers.get("location"));
    let body = "";
    if (r.status === 200 || r.status === 401 || r.status === 403) {
      body = await r.text();
      writeFileSync(
        S + `/consent_hop_${h}_${r.status}.html`,
        body.slice(0, 100000)
      );
    }
    const mu = body ? metaUrl(body) : null;
    hops.push({
      h,
      status: r.status,
      u: u.slice(0, 160),
      prev: prev.slice(0, 80),
      loc: loc?.slice(0, 160),
      setCookie: sc,
      newCookies: newC,
      cookieHdrNames: cookieHdr
        ? cookieHdr.split("; ").map((x) => x.split("=")[0])
        : [],
      cookieHdrLen: cookieHdr?.length || 0,
      meta: mu?.slice(0, 160),
      hasId: /id_token/i.test(body),
      hasForm: /<form/i.test(body),
      title: (body.match(/<title>([^<]+)/i) || [])[1],
      bodyHead: body.replace(/\s+/g, " ").slice(0, 200),
    });
    console.log(JSON.stringify(hops[hops.length - 1]));

    if (r.status >= 300 && r.status < 400 && loc) {
      prev = u;
      u = loc;
      continue;
    }
    if ((r.status === 200 || r.status === 401) && mu) {
      prev = u;
      u = absUrl(u, mu);
      continue;
    }
    if (r.status === 200 && /id_token/i.test(body)) {
      writeFileSync(S + "/consent_id_token_hit.html", body.slice(0, 50000));
      break;
    }
    // try form
    if (r.status === 200 && /<form/i.test(body)) {
      const action = body.match(/<form[^>]+action=["']([^"']+)["']/i);
      const inputs = [
        ...body.matchAll(
          /<input[^>]+name=["']([^"']+)["'][^>]*value=["']([^"']*)["'][^>]*>/gi
        ),
      ];
      if (action) {
        const actionUrl = absUrl(u, action[1].replace(/&amp;/g, "&"));
        const params = new URLSearchParams();
        for (const x of inputs) params.set(x[1], x[2]);
        const r2 = await jarFetch(sess.jar, actionUrl, {
          method: "POST",
          contentType: "application/x-www-form-urlencoded",
          origin: new URL(u).origin,
          referer: u,
          body: params.toString(),
          accept: "text/html",
        });
        hops.push({
          h: h + 0.5,
          step: "form",
          status: r2.status,
          action: actionUrl.slice(0, 120),
          loc: absUrl(actionUrl, r2.headers.get("location"))?.slice(0, 140),
          inputs: [...params.keys()],
        });
        console.log(JSON.stringify(hops[hops.length - 1]));
        const loc2 = absUrl(actionUrl, r2.headers.get("location"));
        if (loc2) {
          prev = actionUrl;
          u = loc2;
          continue;
        }
      }
    }
    break;
  }

  const out = {
    b4sc,
    cont: cont?.slice(0, 200),
    hops,
    cookies: sess.jar.entries().map((c) => ({
      name: c.name,
      domain: c.domain,
      path: c.path,
      v: String(c.value).slice(0, 24),
    })),
    auth: sess.jar.get("auth"),
  };
  writeFileSync(S + "/consent_diag.json", JSON.stringify(out, null, 2));
  console.log(
    JSON.stringify({
      hopsN: hops.length,
      statuses: hops.map((h) => h.status),
      cookieNames: out.cookies.map((c) => c.name),
      auth: !!out.auth,
    })
  );
  process.exit(0);
}
console.log("no TL");
process.exit(1);
