/**
 * Mint in jsdom using EXACT chrome live program + interpreter from chrome_live_pack.json.
 * Then MI on a fresh undici session (path C style).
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
  assertMiAcceptsToken,
  buildMi613eParams,
} from "../src/protocolLoginZero.js";
import {
  createFingerprintEnv,
  OPENAUTH,
  RPC,
  CHROME_UA,
} from "../src/env.js";
import { parseAccounts } from "../src/accountParser.js";

const S =
  "C:/Users/93715/AppData/Local/Temp/grok-goal-01f64fa3363a/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
const live = JSON.parse(readFileSync(S + "/chrome_live_pack.json", "utf8"));
installProxy(resolveProxy());

// Fresh undici session for MI cookies/wiz
const jar = new CookieJar();
const authUrl = OPENAUTH.authorizeBase + "cx" + Math.random().toString(36).slice(2);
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
const packLocal = extractBotguardPack(html);

const results = [];

async function mi(token, label) {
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
  const accept = assertMiAcceptsToken(await miRes.text());
  return { label, ...accept, status: miRes.status, tokenLen: token.length, hasAAAA: token.includes("AAAA") };
}

// 1) chrome token on undici session (path C oracle reconfirm)
if (live.token?.startsWith("!")) {
  results.push(await mi(live.token, "chrome_token_undici_session"));
}

// 2) jsdom + chrome program + chrome interpreter
{
  const mint = await mintBotguardToken({
    interpreter: live.program ? (packLocal.interpreter /* fallback */) : packLocal.interpreter,
    program: live.program,
    // Prefer live interpreter if present in pack file — chrome_live_pack may not embed full interp
    email: acc.email,
    html,
    pageUrl,
    cookie: jar.header(pageUrl),
  });
  // Override: if we only have program from chrome, use local interpreter
  results.push({
    label: "jsdom_chromeProg_localInterp",
    bang: mint.bang,
    len: mint.token?.length,
    head: mint.token?.slice(0, 40),
    hasAAAA: mint.token?.includes("AAAA"),
    loadVia: mint.loadVia,
  });
  if (mint.bang && mint.token) {
    results.push(await mi(mint.token, "jsdom_chromeProg_MI"));
  }
}

// 3) Manual mint with instrumented createElement tags using chrome program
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

  const tags = [];
  const oce = w.document.createElement.bind(w.document);
  w.document.createElement = function (tag, ...rest) {
    tags.push(String(tag));
    return oce(tag, ...rest);
  };

  // Google-like setTimeout wrapper (accounts page shape) — do NOT mark native
  try {
    const d = w.setTimeout.bind(w);
    w.setTimeout = function (e, f, ...rest) {
      // mirror google wrap signature without Closure deps
      if (typeof e === "string") {
        try {
          e = w.eval("(function(){" + e + "})");
        } catch {}
      }
      if (rest.length) {
        const args = rest;
        const g = e;
        e = function () {
          return g.apply(this, args);
        };
      }
      return d(e, f);
    };
    // leave toString as non-native (matches chrome accounts page after gstatic)
  } catch {}

  w.eval(packLocal.interpreter);
  let id = w.document.querySelector("#identifierId");
  if (!id) {
    id = w.document.createElement("input");
    id.id = "identifierId";
    id.type = "text";
    w.document.body.appendChild(id);
  }
  id.value = acc.email;
  id.setAttribute("data-initial-value", acc.email);

  // Warm: pre-create elements chrome mint creates
  for (const tag of ["iframe", "iframe", "canvas", "span", "a", "audio", "video"]) {
    try {
      const el = w.document.createElement(tag);
      if (tag === "canvas") {
        el.width = 300;
        el.height = 150;
        try {
          el.getContext("webgl");
        } catch {}
      }
      w.document.body.appendChild(el);
    } catch {}
  }

  tags.length = 0; // reset for mint-only
  const emptyFns = [() => {}, () => {}, () => {}, () => {}];
  const prog = live.program || packLocal.program;
  const token = await new Promise((resolve) => {
    const t = setTimeout(() => resolve(null), 18000);
    let snap = null;
    w.botguard.a(
      prog,
      (s) => {
        snap = s;
      },
      true,
      undefined,
      () => {},
      [[], []],
      "",
      false,
      emptyFns
    );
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
    }, 5000);
  });

  const hist = {};
  for (const t of tags) hist[t] = (hist[t] || 0) + 1;
  const bang = !!(token && token.startsWith("!") && token.length > 800);
  const row = {
    label: "jsdom_manual_chromeProg",
    bang,
    len: token?.length,
    head: token?.slice(0, 48),
    hasAAAA: token?.includes("AAAA"),
    createElementN: tags.length,
    hist,
    programHead: prog.slice(0, 40),
  };
  results.push(row);
  if (bang) {
    const accept = await mi(token, "jsdom_manual_chromeProg_MI");
    results.push(accept);
    if (accept.TL) {
      writeFileSync(
        S + "/mint-accept.json",
        JSON.stringify(
          {
            engine: "jsdom",
            bang: true,
            tokenLen: token.length,
            tokenHead: token.slice(0, 48),
            hasAAAA: token.includes("AAAA"),
            ...accept,
            miStatus: accept.status,
            ts: Date.now(),
            via: "chrome_prog_manual_setTimeout_wrap",
          },
          null,
          2
        )
      );
    }
  }
}

writeFileSync(S + "/mint_chrome_prog_exact.json", JSON.stringify(results, null, 2));
console.log(JSON.stringify(results, null, 2));
const win = results.find((x) => x.TL);
process.exit(win ? 0 : 1);
