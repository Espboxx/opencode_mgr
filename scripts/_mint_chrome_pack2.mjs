/**
 * Mint in jsdom with EXACT chrome live pack2 (program + interpreter),
 * MI chrome token + jsdom token on fresh undici session.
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
const live = JSON.parse(readFileSync(S + "/chrome_live_pack2.json", "utf8"));
installProxy(resolveProxy());

// Fresh undici session for MI
const jar = new CookieJar();
const authUrl = OPENAUTH.authorizeBase + "p2" + Math.random().toString(36).slice(2);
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

async function mi(token, label) {
  if (!token?.startsWith("!")) return { label, err: "no token" };
  const miParams = buildMi613eParams({
    email: acc.email,
    bgToken: token,
    wiz,
  });
  const miUrl = batchUrl({
    rpcids: RPC.email,
    sourcePath: RPC.sourceIdentifier,
    fSid: wiz.fSid,
    bl: wiz.bl,
    dsh: wiz.dsh,
    hl: "zh-CN",
  });
  const miBody = batchBody(RPC.email, miParams, wiz.at);
  const miRes = await googleBatch(jar, {
    url: miUrl,
    dsh: wiz.dsh,
    body: miBody,
    referer: pageUrl,
  });
  return {
    label,
    ...assertMiAcceptsToken(await miRes.text()),
    status: miRes.status,
    tokenLen: token.length,
    hasAAAA: token.includes("AAAA"),
    head: token.slice(0, 40),
  };
}

const results = {
  live: {
    programLen: live.program?.length,
    programHead: live.program?.slice(0, 40),
    interpLen: live.interpreter?.length,
    tokenLen: live.token?.length,
    hasAAAA: live.token?.includes("AAAA"),
  },
  undici: {
    programLen: undiciPack.program.length,
    programHead: undiciPack.program.slice(0, 40),
    prefix: undiciPack.program.slice(0, 3),
  },
};

// A) chrome live token on undici (path C)
results.A_chromeToken = await mi(live.token, "chrome_token_undici");

// B) jsdom + chrome interpreter + chrome program via mintBotguardToken
{
  const mint = await mintBotguardToken({
    interpreter: live.interpreter,
    program: live.program,
    email: acc.email,
    html,
    pageUrl,
    cookie: jar.header(pageUrl),
  });
  results.B_shipped = {
    bang: mint.bang,
    len: mint.token?.length,
    head: mint.token?.slice(0, 40),
    hasAAAA: mint.token?.includes("AAAA"),
    loadVia: mint.loadVia,
    attempts: mint.attempts?.slice?.(0, 2),
  };
  if (mint.bang) results.B_mi = await mi(mint.token, "jsdom_chrome_pair_shipped");
}

// C) manual jsdom: chrome pair, no extra instrumentation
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
  // inject chrome interpreter via script tag + sourceURL
  const script = w.document.createElement("script");
  script.textContent =
    live.interpreter +
    "\n//# sourceURL=https://www.gstatic.com/_/mss/boq-identity/botguard.js\n";
  try {
    w.document.head.appendChild(script);
  } catch {
    w.eval(live.interpreter);
  }
  let id = w.document.querySelector("#identifierId");
  if (!id) {
    id = w.document.createElement("input");
    id.id = "identifierId";
    id.type = "text";
    w.document.body.appendChild(id);
  }
  // type email with events
  id.focus?.();
  id.value = "";
  id.setAttribute("data-initial-value", "");
  for (let i = 0; i < acc.email.length; i++) {
    const partial = acc.email.slice(0, i + 1);
    id.value = partial;
    id.setAttribute("data-initial-value", partial);
    try {
      id.dispatchEvent(new w.Event("input", { bubbles: true }));
    } catch {}
    await new Promise((r) => setTimeout(r, 8));
  }
  id.value = acc.email;
  id.setAttribute("data-initial-value", acc.email);

  const emptyFns = [() => {}, () => {}, () => {}, () => {}];
  const token = await new Promise((resolve) => {
    const t = setTimeout(() => resolve(null), 20000);
    let snap = null;
    try {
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
    } catch (e) {
      clearTimeout(t);
      return resolve({ err: e.message });
    }
    // longer collect like natural chrome ~4-5s then snap; also try multiple snaps
    setTimeout(() => {
      if (typeof snap === "function") {
        snap(
          (tok) => {
            clearTimeout(t);
            resolve(String(tok));
          },
          [null, null, null, null]
        );
      } else {
        clearTimeout(t);
        resolve(null);
      }
    }, 6000);
  });
  const bang =
    typeof token === "string" && token.startsWith("!") && token.length > 800;
  results.C_manual = {
    bang,
    len: bang ? token.length : 0,
    head: bang ? token.slice(0, 40) : token?.err || null,
    hasAAAA: bang && token.includes("AAAA"),
    bgKeys: w.botguard ? Object.keys(w.botguard) : [],
  };
  if (bang) results.C_mi = await mi(token, "jsdom_manual_chrome_pair");
}

// D) jsdom + undici pack (control)
{
  const mint = await mintBotguardToken({
    interpreter: undiciPack.interpreter,
    program: undiciPack.program,
    email: acc.email,
    html,
    pageUrl,
    cookie: jar.header(pageUrl),
  });
  results.D_undici = {
    bang: mint.bang,
    len: mint.token?.length,
    head: mint.token?.slice(0, 40),
    hasAAAA: mint.token?.includes("AAAA"),
  };
  if (mint.bang) results.D_mi = await mi(mint.token, "jsdom_undici");
}

writeFileSync(S + "/mint_chrome_pack2.json", JSON.stringify(results, null, 2));
console.log(JSON.stringify(results, null, 2));

const win = [results.B_mi, results.C_mi, results.D_mi].find((x) => x?.TL);
if (win) {
  writeFileSync(
    S + "/mint-accept.json",
    JSON.stringify(
      {
        engine: "jsdom",
        bang: true,
        tokenLen: win.tokenLen,
        tokenHead: win.head,
        TL: true,
        uicd: false,
        firstAuth: win.firstAuth,
        pwd: win.pwd,
        tlValue: win.tlValue,
        miStatus: win.status,
        ts: Date.now(),
        via: win.label,
      },
      null,
      2
    )
  );
}
// refresh path_c if chrome token TL
if (results.A_chromeToken?.TL) {
  writeFileSync(
    S + "/path_c_oracle.json",
    JSON.stringify(
      {
        ts: Date.now(),
        jsdom: results.B_mi || results.C_mi || results.D_mi,
        chrome: {
          bang: true,
          len: live.token.length,
          mi_on_undici_session: results.A_chromeToken,
        },
        conclusion: "host residual confirmed",
      },
      null,
      2
    )
  );
}
process.exit(win ? 0 : results.A_chromeToken?.TL ? 2 : 1);
