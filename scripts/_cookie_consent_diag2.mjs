/**
 * Minimal post-auth cookie/URL dump once TL hits.
 * Logs exact Cookie header sent to consent and every Set-Cookie received.
 */
import { readFileSync, writeFileSync } from "fs";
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

function allSetCookie(res) {
  try {
    return res.headers.getSetCookie?.() || [];
  } catch {
    return [];
  }
}

function metaUrl(body) {
  const m =
    body.match(/content=["'][^"']*url=['"]([^'"]+)['"]/i) ||
    body.match(/location\.replace\(\s*['"]([^'"]+)['"]\s*\)/i);
  if (!m) return null;
  return m[1]
    .replace(/\\\//g, "/")
    .replace(/\\x3d/gi, "=")
    .replace(/\\x26/gi, "&")
    .replace(/&amp;/g, "&");
}

for (let i = 0; i < 100; i++) {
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
  const miRes = await googleBatch(sess.jar, {
    url: batchUrl({
      rpcids: RPC.email,
      sourcePath: RPC.sourceIdentifier,
      fSid: sess.wiz.fSid,
      bl: sess.wiz.bl,
      dsh: sess.wiz.dsh,
      hl: "zh-CN",
    }),
    dsh: sess.wiz.dsh,
    body: batchBody(RPC.email, p, sess.wiz.at),
    referer: sess.pageUrl,
  });
  const miText = await miRes.text();
  const mi = assertMiAcceptsToken(miText);
  console.log(JSON.stringify({ i, TL: mi.TL }));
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
  await jarFetch(sess.jar, pwdUrl, {
    referer: sess.pageUrl,
    accept: "text/html",
  }).then(async (r) => {
    const html = await r.text();
    return html;
  });
  // re-fetch pwd for wiz+pack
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
  const br = await googleBatch(sess.jar, {
    url: batchUrl({
      rpcids: RPC.password,
      sourcePath: RPC.sourcePassword,
      fSid: pwdWiz.fSid,
      bl: pwdWiz.bl,
      dsh: pwdWiz.dsh,
      hl: "zh-CN",
      TL,
      soc: false,
    }),
    dsh: pwdWiz.dsh,
    body: batchBody(RPC.password, b4p, pwdWiz.at),
    referer: pwdUrl,
  });
  const b4sc = allSetCookie(br);
  const b4Text = await br.text();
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

  // Manual hop with full set-cookie logging via raw ufetch so we see headers
  const log = [];
  async function hop(url, referer) {
    const cookie = sess.jar.header(url);
    const headers = {
      "user-agent": CHROME_UA,
      accept:
        "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8",
      "accept-language": "zh-CN,zh;q=0.9",
      "upgrade-insecure-requests": "1",
      "sec-fetch-dest": "document",
      "sec-fetch-mode": "navigate",
      "sec-fetch-site": referer ? "same-origin" : "none",
      "sec-fetch-user": "?1",
    };
    if (cookie) headers.cookie = cookie;
    if (referer) headers.referer = referer;
    const res = await ufetch(url, { redirect: "manual", headers });
    const sc = allSetCookie(res);
    for (const raw of sc) sess.jar.setRaw(raw, new URL(url).hostname);
    const loc = res.headers.get("location");
    let body = "";
    if (res.status === 200 || res.status === 401) body = await res.text();
    const entry = {
      status: res.status,
      url: url.slice(0, 180),
      referer: referer?.slice(0, 80),
      cookieNames: cookie ? cookie.split("; ").map((x) => x.split("=")[0]) : [],
      cookieLen: cookie?.length || 0,
      cookieSample: cookie?.slice(0, 200),
      setCookieN: sc.length,
      setCookieHeads: sc.map((s) => s.split(";")[0].slice(0, 80)),
      loc: loc?.slice(0, 180),
      meta: body ? metaUrl(body)?.slice(0, 180) : null,
      bodyHead: body.replace(/\s+/g, " ").slice(0, 180),
    };
    log.push(entry);
    console.log(JSON.stringify(entry));
    return { res, body, loc, meta: body ? metaUrl(body) : null };
  }

  // CheckCookie
  let r1 = await hop(cont, pwdUrl);
  let next = r1.loc
    ? absUrl(cont, r1.loc)
    : r1.meta
      ? absUrl(cont, r1.meta)
      : null;
  if (next) next = next.replace(/accounts\.google\.com\.[a-z]{2,3}/i, "accounts.google.com");
  let prev = cont;
  // SetSID
  if (next) {
    const r2 = await hop(next, prev);
    prev = next;
    next = r2.loc
      ? absUrl(prev, r2.loc)
      : r2.meta
        ? absUrl(prev, r2.meta)
        : null;
  }
  // consent — try raw meta URL without re-encoding via URL()
  if (next) {
    // strip hash for fetch? keep it
    const r3 = await hop(next, prev);
    // if 401, try without hash
    if (r3.res.status === 401 && next.includes("#")) {
      const noHash = next.replace(/#.*$/, "");
      await hop(noHash, prev);
    }
    // if 401, try encoding requestPath
    if (r3.res.status === 401) {
      try {
        const uu = new URL(next);
        const rp = uu.searchParams.get("requestPath");
        if (rp && rp.startsWith("/")) {
          uu.searchParams.set("requestPath", rp); // already
          // force encode path slash by building manually
          const qs = [];
          for (const [k, v] of uu.searchParams) {
            qs.push(
              encodeURIComponent(k) + "=" + encodeURIComponent(v)
            );
          }
          const forced =
            uu.origin + uu.pathname + "?" + qs.join("&") + (uu.hash || "");
          await hop(forced, prev);
        }
      } catch {}
    }
  }

  const out = {
    b4sc: b4sc.map((s) => s.slice(0, 80)),
    cont: cont?.slice(0, 200),
    log,
    jar: sess.jar.entries().map((c) => ({
      name: c.name,
      domain: c.domain,
      path: c.path,
      vlen: String(c.value).length,
    })),
  };
  writeFileSync(S + "/cookie_consent_diag.json", JSON.stringify(out, null, 2));
  console.log(
    JSON.stringify({
      statuses: log.map((x) => x.status),
      setCookieNs: log.map((x) => x.setCookieN),
      jarNames: out.jar.map((c) => c.name),
    })
  );
  process.exit(0);
}
console.log("no TL");
process.exit(1);

