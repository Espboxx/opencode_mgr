/**
 * Dual consecutive full purecalc login via mintAcceptedBgToken (shipped stack).
 * Writes purecalc_login_ok.json / purecalc_login_ok_2.json under OPENCODE_SCRATCH.
 */
import { writeFileSync, readFileSync, mkdirSync } from "node:fs";
import { parseAccounts } from "../src/accountParser.js";
import {
  CookieJar,
  jarFetch,
  absUrl,
  batchUrl,
  batchBody,
  googleBatch,
  ensureNetworkDispatcher,
  resolveProxy,
  installProxy,
} from "../src/httpJar.js";
import {
  extractBotguardPack,
  extractWizContext,
  rankBgTokenCandidates,
  decodeR52,
} from "../src/botguardMint.js";
import {
  mintAcceptedBgToken,
  assertMiAcceptsToken,
  buildMi613eParams,
  buildB4hajbParams,
  extractMiSessionPairs,
  extractChallengePath,
  parseWrbFr,
  extractCheckCookieUrl,
} from "../src/protocolLoginZero.js";
import { decodeBangToken } from "../src/bgTokenCodec.js";
import { OPENAUTH, RPC } from "../src/env.js";

const S =
  process.env.OPENCODE_SCRATCH ||
  "C:/Users/93715/AppData/Local/Temp/grok-goal-e59ed80fecb7/implementer";
mkdirSync(S, { recursive: true });

const DEF = {
  OPENCODE_LOGIN_MODE: "purecalc",
  OPENCODE_MINT_ENGINE: "purecalc",
  OPENCODE_PURECALC_INVM: "0",
  OPENCODE_PURECALC_POST_EXPAND: "0",
  OPENCODE_MINT_FULL_HTML: "1",
  OPENCODE_MINT_MULTI: "1",
  OPENCODE_MINT_ALL_CANDIDATES: "1",
  OPENCODE_MINT_SNAP_OFFSETS: "100,150,200,300,500,800,1200",
  OPENCODE_MINT_SNAP_AFTER_15_MS: "100",
  BOTGUARD_COLLECT_MS: "1500",
  OPENCODE_BSC_LOAD_MS: "140",
  OPENCODE_TAGNAME_CAP: "1",
  OPENCODE_BLOCK_MID_IFRAME: "1",
  OPENCODE_MINT_HOST_PAD: "0",
  OPENCODE_MINT_SURFACE_PRIME: "0",
  OPENCODE_MINT_EARLY_F: "0",
  OPENCODE_MINT_F_COUNT: "0",
  OPENCODE_MINT_TIMER_PAD: "0",
  OPENCODE_BSC_BLANK_FAIL: "0",
  OPENCODE_PROXY_PROBE: "0",
};
for (const [k, v] of Object.entries(DEF)) {
  if (process.env[k] == null) process.env[k] = v;
}

const accs = parseAccounts(readFileSync("测试账号.txt", "utf8"));
const net = await ensureNetworkDispatcher({ proxy: resolveProxy() });
installProxy(net.proxy);

const N = Number(process.env.OPENCODE_MINT_N || 80);
const fullOk = [];
let tlHits = 0;

function pin() {
  try {
    installProxy(net.proxy);
  } catch {
    /* ignore */
  }
}

async function open(acc) {
  pin();
  const jar = new CookieJar();
  const f = (u, o) => jarFetch(jar, u, { ...o, retries: 1 });
  const auth =
    OPENAUTH.authorizeBase + "sp" + Math.random().toString(36).slice(2);
  let r = await f(auth);
  r = await f(OPENAUTH.googleAuthorize, { referer: auth });
  let loc = absUrl(OPENAUTH.googleAuthorize, r.headers.get("location"));
  r = await f(loc);
  loc = absUrl(loc, r.headers.get("location"));
  let pageUrl = loc;
  while (loc && r.status >= 300 && r.status < 400) {
    pageUrl = loc;
    r = await f(loc);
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

async function finishFromTl({
  acc,
  jar,
  pageUrl,
  wiz,
  mint1Token,
  miText,
  TL,
}) {
  pin();
  const miPairs = extractMiSessionPairs(miText);
  if (miPairs.TL && miPairs.TL.length > String(TL || "").length) TL = miPairs.TL;
  if (miPairs.continue) wiz.continue = miPairs.continue;
  if (miPairs.dsh) wiz.dsh = miPairs.dsh;
  if (miPairs.rart) wiz.rart = miPairs.rart;
  if (miPairs.state) wiz.state = miPairs.state;
  if (miPairs.nonce) wiz.nonce = miPairs.nonce;

  const pwdReferer =
    "https://accounts.google.com/v3/signin/challenge/pwd?" +
    new URLSearchParams({
      TL,
      app_domain: miPairs.app_domain || "https://auth.opencode.ai",
      checkConnection: "",
      checkedDomains: "",
      cid: miPairs.cid || "3",
      client_id: wiz.client_id || "",
      continue: wiz.continue || "",
      dsh: wiz.dsh || "",
      flowName: "GeneralOAuthFlow",
      nonce: wiz.nonce || "",
      o2v: "2",
      opparams: "%3Fresponse_mode%3Dform_post",
      pstMsg: "0",
      rart: wiz.rart || "",
      redirect_uri:
        wiz.redirect_uri || "https://auth.opencode.ai/google/callback",
      response_type: "id_token",
      scope: "openid openid email",
      service: "lso",
      state: wiz.state || "",
    }).toString();

  let pwdToken = mint1Token;
  let pwdWiz = wiz;
  pin();
  const pwdRes = await jarFetch(jar, pwdReferer, {
    referer: pageUrl,
    accept: "text/html,application/xhtml+xml",
  });
  const pwdHtml = await pwdRes.text();
  const pw = extractWizContext(pwdHtml, pwdReferer);
  if (pw?.at && pw?.fSid) {
    pwdWiz = {
      ...wiz,
      ...pw,
      continue: pw.continue || wiz.continue,
      client_id: pw.client_id || wiz.client_id,
      nonce: pw.nonce || wiz.nonce,
      state: pw.state || wiz.state,
      redirect_uri: pw.redirect_uri || wiz.redirect_uri,
      rart: pw.rart || wiz.rart,
      dsh: pw.dsh || wiz.dsh,
    };
  }
  try {
    pin();
    const bg2 = extractBotguardPack(pwdHtml);
    if (bg2?.program && bg2?.interpreter) {
      const mint2 = await mintAcceptedBgToken({
        email: acc.email,
        html: pwdHtml,
        pageUrl: pwdReferer,
        jar,
        cookie:
          jar.header(pwdReferer) ||
          jar.header("https://accounts.google.com/"),
        program: bg2.program,
        interpreter: bg2.interpreter,
        engine: "purecalc",
        expand: false,
      });
      if (mint2.bang && mint2.token?.startsWith("!")) pwdToken = mint2.token;
    }
  } catch {
    /* keep mint1 */
  }
  pin();
  const b4Params = buildB4hajbParams({
    password: acc.password,
    bgToken: pwdToken,
    wiz: pwdWiz,
    TL,
    sessionPairs: miPairs,
  });
  const b4Url = batchUrl({
    rpcids: RPC.password,
    sourcePath: RPC.sourcePassword || "/v3/signin/challenge/pwd",
    fSid: pwdWiz.fSid,
    bl: pwdWiz.bl,
    dsh: pwdWiz.dsh,
    hl: "zh-CN",
    TL,
    soc: false,
  });
  const b4Body = batchBody(RPC.password, b4Params, pwdWiz.at);
  const b4Res = await googleBatch(jar, {
    url: b4Url,
    dsh: pwdWiz.dsh,
    body: b4Body,
    referer: pwdReferer,
  });
  const b4Text = await b4Res.text();
  const b4Parsed = parseWrbFr(b4Text, RPC.password || "B4hajb");
  if (!b4Parsed || b4Parsed.empty) {
    throw new Error(
      "B4 empty wrb status=" +
        b4Res.status +
        " " +
        b4Text.slice(0, 180).replace(/\n/g, "|")
    );
  }
  let idToken = null;
  const idm = b4Text.match(
    /id_token["'\\s:=]+([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)/
  );
  if (idm) idToken = idm[1];
  let cont =
    extractCheckCookieUrl(b4Text) ||
    extractChallengePath(b4Parsed.data) ||
    extractChallengePath(b4Text);
  let url = cont;
  let referer = pwdReferer;
  let hops = 0;
  let last = b4Res;
  while (url && hops < 12) {
    if (url.includes("auth.opencode.ai") && url.includes("callback")) break;
    pin();
    last = await jarFetch(jar, absUrl(referer, url), {
      referer,
      redirect: "manual",
      retries: 1,
    });
    const loc = last.headers.get("location");
    referer = absUrl(referer, url);
    if (!loc) {
      const html = await last.text();
      const m = html.match(
        /name=["']id_token["'][^>]*value=["']([^"']+)["']/i
      );
      if (m) idToken = m[1];
      const action = html.match(/<form[^>]+action=["']([^"']+)["']/i);
      if (action) {
        url = action[1];
        hops++;
        continue;
      }
      break;
    }
    url = loc;
    hops++;
  }
  if (idToken) {
    pin();
    last = await jarFetch(jar, "https://auth.opencode.ai/google/callback", {
      method: "POST",
      referer: "https://accounts.google.com/",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        id_token: idToken,
        state: wiz.state || "",
      }).toString(),
      redirect: "manual",
      retries: 1,
    });
  } else if (url) {
    pin();
    last = await jarFetch(jar, absUrl(referer, url), {
      referer,
      redirect: "manual",
      retries: 1,
    });
  }
  let cookieStr =
    jar.header("https://auth.opencode.ai/") ||
    jar.header("https://opencode.ai/") ||
    "";
  try {
    for (const host of ["auth.opencode.ai", "opencode.ai"]) {
      const h = jar.header("https://" + host + "/");
      if (h && h.length > cookieStr.length) cookieStr = h;
    }
  } catch {
    /* ignore */
  }
  if (!cookieStr || cookieStr.length < 8) {
    throw new Error(
      "no auth cookie after B4. b4Status=" +
        b4Res.status +
        " hops=" +
        hops +
        " hasIdToken=" +
        !!idToken
    );
  }
  return {
    authCookie: cookieStr,
    TL,
    idToken: idToken?.slice(0, 40),
    b4Status: b4Res.status,
    hops,
  };
}

for (let i = 0; i < N && fullOk.length < 2; i++) {
  const acc = accs[i % accs.length];
  try {
    const s = await open(acc);
    const mint = await mintAcceptedBgToken({
      email: acc.email,
      html: s.html,
      pageUrl: s.pageUrl,
      jar: s.jar,
      cookie: s.jar.header(s.pageUrl) || "",
      program: s.pack.program,
      interpreter: s.pack.interpreter,
      engine: "purecalc",
      expand: false,
    });
    const ranked = rankBgTokenCandidates(
      mint.tokenCandidates || [mint.token],
      8
    );
    let got = false;
    for (const r of ranked.slice(0, 6)) {
      pin();
      const p = buildMi613eParams({
        email: acc.email,
        bgToken: r.token,
        wiz: s.wiz,
      });
      const url = batchUrl({
        rpcids: RPC.email,
        sourcePath: RPC.sourceIdentifier,
        fSid: s.wiz.fSid,
        bl: s.wiz.bl,
        dsh: s.wiz.dsh,
        hl: "zh-CN",
      });
      const body = batchBody(RPC.email, p, s.wiz.at);
      const res = await googleBatch(s.jar, {
        url,
        dsh: s.wiz.dsh,
        body,
        referer: s.pageUrl,
      });
      const text = await res.text();
      const a = assertMiAcceptsToken(text);
      if (a.TL) {
        tlHits++;
        const d = r.r52 || decodeR52(r.token);
        const hit = {
          i,
          email: acc.email,
          prev: d?.prev,
          body: d?.bodyLen,
          fs: d?.fieldStart,
          engine: mint.engine,
          tl: a.tlValue?.slice(0, 48),
          firstAuth: a.firstAuth,
          pwd: a.pwd,
        };
        writeFileSync(
          S + "/tl_hit.json",
          JSON.stringify({ hit, token: r.token, accept: a }, null, 2)
        );
        writeFileSync(
          S + "/purecalc_token_struct.json",
          JSON.stringify(decodeBangToken(r.token), null, 2)
        );
        console.log("TL HIT", JSON.stringify(hit));
        try {
          const t0 = Date.now();
          const fin = await finishFromTl({
            acc,
            jar: s.jar,
            pageUrl: s.pageUrl,
            wiz: s.wiz,
            mint1Token: r.token,
            miText: text,
            TL: a.tlValue,
          });
          const ok = {
            ok: true,
            email: acc.email,
            ms: Date.now() - t0,
            authLen: fin.authCookie?.length,
            authHead: fin.authCookie?.slice(0, 48),
            chromium: false,
            engine: mint.engine || "purecalc",
            path: "mintAcceptedBgToken",
            TL: fin.TL?.slice(0, 40),
            b4Status: fin.b4Status,
            sameSession: true,
          };
          fullOk.push(ok);
          const path =
            fullOk.length === 1
              ? "/purecalc_login_ok.json"
              : "/purecalc_login_ok_2.json";
          writeFileSync(S + path, JSON.stringify(ok, null, 2));
          console.log("FULL OK", JSON.stringify(ok));
        } catch (e) {
          console.log("FULL FAIL", e.message?.slice(0, 300));
          writeFileSync(
            S + "/purecalc_mi_tl_only.json",
            JSON.stringify(
              { miTL: true, hit, err: e.message?.slice(0, 500) },
              null,
              2
            )
          );
        }
        got = true;
        break;
      }
    }
    if (!got && i % 5 === 0) {
      const d = decodeR52(mint.token);
      console.log(
        i,
        "uicd",
        JSON.stringify({
          prev: d?.prev,
          body: d?.bodyLen,
          fs: d?.fieldStart,
          eng: mint.engine,
          cands: ranked.length,
        })
      );
    }
  } catch (e) {
    console.log(i, "ERR", e.message?.slice(0, 140));
  }
}

writeFileSync(
  S + "/tl_then_full.json",
  JSON.stringify({ tlHits, fullOk }, null, 2)
);
console.log("DONE tlHits", tlHits, "fullOk", fullOk.length);
process.exit(fullOk.length >= 2 ? 0 : 1);
