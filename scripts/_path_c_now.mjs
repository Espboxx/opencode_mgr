/**
 * Immediate path-C using chrome_now_mint.json (devtools capture just now).
 * 1) chrome token → undici MI (with cookies from page if present)
 * 2) jsdom mint with chrome program+interpreter → undici MI
 * 3) jsdom mint with undici pack → undici MI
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
} from "../src/botguardMint.js";
import {
  createFingerprintEnv,
  OPENAUTH,
  RPC,
  CHROME_UA,
} from "../src/env.js";
import {
  assertMiAcceptsToken,
  buildMi613eParams,
} from "../src/protocolLoginZero.js";
import { parseAccounts } from "../src/accountParser.js";

const S =
  "C:/Users/93715/AppData/Local/Temp/grok-goal-01f64fa3363a/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
const live = JSON.parse(readFileSync(S + "/chrome_now_mint.json", "utf8"));
installProxy(resolveProxy());

function decodeBang(tok) {
  if (!tok || tok[0] !== "!") return null;
  let b = tok.slice(1).replace(/-/g, "+").replace(/_/g, "/");
  while (b.length % 4) b += "=";
  try {
    return Buffer.from(b, "base64");
  } catch {
    return null;
  }
}

function analyzeTok(tok, label) {
  const buf = decodeBang(tok);
  if (!buf) return { label, err: "decode" };
  const zeros = [];
  for (let i = 0; i < buf.length - 1; i++) {
    if (buf[i] === 0 && buf[i + 1] === 0) {
      let j = i;
      while (j < buf.length && buf[j] === 0) j++;
      if (j - i >= 2)
        zeros.push({
          at: i,
          run: j - i,
          next: buf.subarray(i, Math.min(i + 16, buf.length)).toString("hex"),
        });
      i = j;
    }
  }
  return {
    label,
    len: tok.length,
    bytes: buf.length,
    hasAAAA: tok.includes("AAAA"),
    headHex: buf.subarray(0, 32).toString("hex"),
    midHex: buf
      .subarray(Math.floor(buf.length / 2) - 8, Math.floor(buf.length / 2) + 8)
      .toString("hex"),
    zeros: zeros.slice(0, 12),
  };
}

// Build jar: start undici session for wiz/cookies, also inject chrome cookies
const jar = new CookieJar();
const authUrl = OPENAUTH.authorizeBase + "pn" + Math.random().toString(36).slice(2);
let r = await jarFetch(jar, authUrl);
r = await jarFetch(jar, OPENAUTH.googleAuthorize, { referer: authUrl });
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
const wiz = extractWizContext(html, pageUrl);
const undiciPack = extractBotguardPack(html);

// Also try with live wiz from chrome page if present
const wizChrome = {
  at: live.at || wiz.at,
  fSid: live.fSid || wiz.fSid,
  bl: live.bl || wiz.bl,
  dsh: live.dsh || wiz.dsh,
  continue: wiz.continue,
  state: wiz.state,
  nonce: wiz.nonce,
  client_id: wiz.client_id,
  redirect_uri: wiz.redirect_uri,
  rart: wiz.rart,
};

// inject document.cookie from chrome page into jar
if (live.cookies) {
  for (const part of live.cookies.split(";")) {
    const t = part.trim();
    if (!t || !t.includes("=")) continue;
    const eq = t.indexOf("=");
    const name = t.slice(0, eq);
    const value = t.slice(eq + 1);
    try {
      jar.setRaw(
        `${name}=${value}; Domain=accounts.google.com; Path=/`,
        "accounts.google.com"
      );
    } catch {}
  }
}

async function mi(token, w, purl, label) {
  if (!token?.startsWith("!")) return { label, err: "no token" };
  const miParams = buildMi613eParams({
    email: acc.email,
    bgToken: token,
    wiz: w,
  });
  const miUrl = batchUrl({
    rpcids: RPC.email,
    sourcePath: RPC.sourceIdentifier,
    fSid: w.fSid,
    bl: w.bl,
    dsh: w.dsh,
    hl: "zh-CN",
  });
  const miBody = batchBody(RPC.email, miParams, w.at);
  const miRes = await googleBatch(jar, {
    url: miUrl,
    dsh: w.dsh,
    body: miBody,
    referer: purl || pageUrl,
  });
  const text = await miRes.text();
  return {
    label,
    ...assertMiAcceptsToken(text),
    status: miRes.status,
    tokenLen: token.length,
    hasAAAA: token.includes("AAAA"),
    head: token.slice(0, 40),
    bodyHead: text.slice(0, 120),
  };
}

const results = {
  liveMeta: {
    bang: live.bang,
    len: live.len,
    hasAAAA: live.hasAAAA,
    programLen: live.programLen,
    prefix: live.prefix,
    programHead: live.programHead,
  },
  tokChrome: analyzeTok(live.token, "chrome"),
  mi: {},
};

// A chrome token + undici wiz
results.mi.A_chrome_undiciWiz = await mi(
  live.token,
  wiz,
  pageUrl,
  "chrome_tok+undici_wiz"
);
// B chrome token + chrome wiz fields
results.mi.B_chrome_chromeWiz = await mi(
  live.token,
  wizChrome,
  live.pageUrl || pageUrl,
  "chrome_tok+chrome_wiz"
);

// C jsdom with chrome program+interpreter
{
  const mint = await mintBotguardToken({
    interpreter: live.interpreter,
    program: live.program,
    email: acc.email,
    html,
    pageUrl,
    cookie: jar.header(pageUrl),
  });
  results.C_jsdom_chromePair = {
    bang: mint.bang,
    len: mint.token?.length,
    head: mint.token?.slice(0, 40),
    hasAAAA: mint.token?.includes("AAAA"),
    loadVia: mint.loadVia,
  };
  if (mint.bang) {
    results.tokJsdomChrome = analyzeTok(mint.token, "jsdom_chromePair");
    results.mi.C = await mi(mint.token, wiz, pageUrl, "jsdom_chromePair");
    // binary vs chrome
    const a = decodeBang(live.token);
    const b = decodeBang(mint.token);
    if (a && b) {
      let i = 0;
      const n = Math.min(a.length, b.length);
      while (i < n && a[i] === b[i]) i++;
      // also count equal after first 16 (skip nonce)
      let sharedAfter16 = 0;
      for (let j = 16; j < n; j++) if (a[j] === b[j]) sharedAfter16++;
      results.binary = {
        divergeAt: i,
        aLen: a.length,
        bLen: b.length,
        sharedAfter16,
        aAt: a.subarray(Math.max(0, i - 4), i + 20).toString("hex"),
        bAt: b.subarray(Math.max(0, i - 4), i + 20).toString("hex"),
        a16: a.subarray(16, 48).toString("hex"),
        b16: b.subarray(16, 48).toString("hex"),
      };
    }
  }
}

// D jsdom undici pack
{
  const mint = await mintBotguardToken({
    interpreter: undiciPack.interpreter,
    program: undiciPack.program,
    email: acc.email,
    html,
    pageUrl,
    cookie: jar.header(pageUrl),
  });
  results.D_jsdom_undici = {
    bang: mint.bang,
    len: mint.token?.length,
    head: mint.token?.slice(0, 40),
    hasAAAA: mint.token?.includes("AAAA"),
    prefix: undiciPack.program.slice(0, 3),
  };
  if (mint.bang) {
    results.tokJsdomUndici = analyzeTok(mint.token, "jsdom_undici");
    results.mi.D = await mi(mint.token, wiz, pageUrl, "jsdom_undici");
  }
}

// E manual long collect with chrome pair
{
  const shell = html.replace(
    /<script\b([^>]*)\bsrc\s*=\s*(["'])[^"']*\2([^>]*)>\s*<\/script>/gi,
    ""
  );
  const { window: w } = await createFingerprintEnv({
    url: pageUrl,
    html: shell,
    userAgent: CHROME_UA,
  });
  for (const part of (jar.header(pageUrl) || "").split(";")) {
    const t = part.trim();
    if (t)
      try {
        w.document.cookie = t + "; path=/";
      } catch {}
  }
  w.eval(live.interpreter);
  let id = w.document.querySelector("#identifierId");
  if (!id) {
    id = w.document.createElement("input");
    id.id = "identifierId";
    id.type = "text";
    w.document.body.appendChild(id);
  }
  id.value = acc.email;
  id.setAttribute("data-initial-value", acc.email);
  const emptyFns = [() => {}, () => {}, () => {}, () => {}];
  const tokens = [];
  await new Promise((resolve) => {
    let snap = null;
    w.botguard.a(
      live.program,
      (s) => {
        if (typeof s === "function") snap = s;
      },
      true,
      undefined,
      () => {},
      [[], []],
      "",
      false,
      emptyFns
    );
    // snap at 2s, 5s, 8s — keep longest bang
    let done = 0;
    const trySnap = (ms) => {
      setTimeout(() => {
        if (typeof snap === "function") {
          try {
            snap(
              (tok) => {
                const t = String(tok);
                tokens.push({ ms, len: t.length, bang: t.startsWith("!"), head: t.slice(0, 40), token: t });
                done++;
                if (done >= 3) resolve();
              },
              [null, null, null, null]
            );
          } catch {
            done++;
            if (done >= 3) resolve();
          }
        } else {
          done++;
          if (done >= 3) resolve();
        }
      }, ms);
    };
    trySnap(2000);
    trySnap(5000);
    trySnap(8000);
    setTimeout(() => resolve(), 16000);
  });
  const bangs = tokens.filter((t) => t.bang && t.len > 800);
  bangs.sort((a, b) => b.len - a.len);
  const best = bangs[0];
  results.E_multiSnap = {
    n: tokens.length,
    lens: tokens.map((t) => t.len),
    best: best
      ? { ms: best.ms, len: best.len, head: best.head, hasAAAA: best.token.includes("AAAA") }
      : null,
  };
  if (best) {
    results.tokMulti = analyzeTok(best.token, "multiSnap");
    results.mi.E = await mi(best.token, wiz, pageUrl, "jsdom_multiSnap");
  }
}

writeFileSync(S + "/path_c_now.json", JSON.stringify(results, null, 2));

const win = Object.values(results.mi).find((x) => x?.TL && String(x.label || "").includes("jsdom"));
const anyJsdomTL = Object.values(results.mi).some(
  (x) => x?.TL && /jsdom/i.test(String(x.label || ""))
);
if (anyJsdomTL) {
  const w = Object.values(results.mi).find((x) => x?.TL && /jsdom/i.test(String(x.label || "")));
  writeFileSync(
    S + "/mint-accept.json",
    JSON.stringify(
      {
        engine: "jsdom",
        bang: true,
        tokenLen: w.tokenLen,
        tokenHead: w.head,
        TL: true,
        uicd: false,
        firstAuth: w.firstAuth,
        pwd: w.pwd,
        tlValue: w.tlValue,
        miStatus: w.status,
        ts: Date.now(),
        via: w.label,
      },
      null,
      2
    )
  );
}

// path_c oracle refresh
writeFileSync(
  S + "/path_c_oracle.json",
  JSON.stringify(
    {
      ts: Date.now(),
      jsdom: results.mi.C || results.mi.D || results.mi.E,
      chrome: {
        bang: live.bang,
        len: live.len,
        mi_on_undici_session: results.mi.A_chrome_undiciWiz || results.mi.B_chrome_chromeWiz,
      },
      conclusion: results.mi.A_chrome_undiciWiz?.TL
        ? "host residual confirmed"
        : results.mi.B_chrome_chromeWiz?.TL
          ? "chrome token needs chrome wiz/cookies"
          : "chrome token stale or session mismatch",
    },
    null,
    2
  )
);

console.log(JSON.stringify(results, null, 2));
process.exit(anyJsdomTL ? 0 : 1);
