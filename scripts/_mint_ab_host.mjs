/**
 * A/B mint accept:
 * 1) baseline
 * 2) OPENCODE_NO_ERROR_WRAP=1
 * 3) long multi-frame stacks
 * 4) force gstatic with pre-seeded WIZ/AF from identifier HTML
 */
import { readFileSync, writeFileSync } from "node:fs";
import {
  CookieJar, resolveProxy, installProxy, jarFetch, absUrl, batchUrl, batchBody, googleBatch,
} from "../src/httpJar.js";
import {
  extractBotguardPack, extractWizContext, mintBotguardToken, extractAccountsSignInUiScriptUrl,
} from "../src/botguardMint.js";
import { createFingerprintEnv, OPENAUTH, RPC, CHROME_UA } from "../src/env.js";
import { assertMiAcceptsToken, buildMi613eParams } from "../src/protocolLoginZero.js";
import { parseAccounts } from "../src/accountParser.js";
import { fetch as ufetch, getGlobalDispatcher } from "undici";

const SCRATCH =
  "C:/Users/93715/AppData/Local/Temp/grok-goal-67a1457cd9bc/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
installProxy(resolveProxy());

async function session() {
  const jar = new CookieJar();
  const authUrl = OPENAUTH.authorizeBase + "ab" + Math.random().toString(36).slice(2);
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
  return {
    jar,
    html,
    pageUrl,
    wiz: extractWizContext(html, pageUrl),
    pack: extractBotguardPack(html),
  };
}

async function mi(jar, pageUrl, wiz, email, token) {
  const miParams = buildMi613eParams({ email, bgToken: token, wiz });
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
  const text = await miRes.text();
  return { ...assertMiAcceptsToken(text), status: miRes.status };
}

const results = [];

// 1 baseline
{
  delete process.env.OPENCODE_NO_ERROR_WRAP;
  delete process.env.OPENCODE_MINT_GSTATIC;
  const s = await session();
  const m = await mintBotguardToken({
    ...s.pack,
    email: acc.email,
    html: s.html,
    pageUrl: s.pageUrl,
    cookie: s.jar.header(s.pageUrl),
  });
  const a = m.bang ? await mi(s.jar, s.pageUrl, s.wiz, acc.email, m.token) : { TL: false };
  results.push({ mode: "baseline", bang: m.bang, len: m.token?.length, loadVia: m.loadVia, ...a });
  console.log(results[results.length - 1]);
}

// 2 no error wrap
{
  process.env.OPENCODE_NO_ERROR_WRAP = "1";
  const s = await session();
  const m = await mintBotguardToken({
    ...s.pack,
    email: acc.email,
    html: s.html,
    pageUrl: s.pageUrl,
    cookie: s.jar.header(s.pageUrl),
  });
  const a = m.bang ? await mi(s.jar, s.pageUrl, s.wiz, acc.email, m.token) : { TL: false };
  results.push({ mode: "no_error_wrap", bang: m.bang, len: m.token?.length, ...a });
  console.log(results[results.length - 1]);
  delete process.env.OPENCODE_NO_ERROR_WRAP;
}

// 3 custom mint: inject long chrome-like stacks on Error without replacing ctor identity poorly
{
  const s = await session();
  // patch env by monkey after create - do mint manually
  const htmlOpt = s.html.replace(
    /<script\b([^>]*)\bsrc\s*=\s*(["'])[^"']*\2([^>]*)>\s*<\/script>/gi,
    ""
  );
  const { window: w } = await createFingerprintEnv({ url: s.pageUrl, html: htmlOpt });
  // Force long stacks: override stack scrub to multi-frame AccountsSignInUi
  const PAGE = s.pageUrl.split("?")[0];
  const GSTATIC =
    "https://www.gstatic.com/_/mss/boq-identity/_/js/k=boq-identity.AccountsSignInUi.zh_CN.x/am=AAA/d=1/rs=A";
  const longStack = (msg) => {
    const m = msg || "Error";
    return (
      m +
      "\n    at n.m (https://www.gstatic.com/bg/" +
      "abc:1:100)\n    at n.l (https://www.gstatic.com/bg/abc:1:200)\n    at Object.a (" +
      GSTATIC +
      ":4500:12)\n    at HTMLInputElement.<anonymous> (" +
      PAGE +
      ":1:1)\n    at Object.dispatchEvent (" +
      GSTATIC +
      ":1200:8)\n    at HTMLFormElement.F (" +
      GSTATIC +
      ":890:3)"
    );
  };
  // Patch existing Error wrapper if any
  const OE = w.Error;
  w.Error = function Error(...args) {
    const e = Reflect.construct(OE.__fpErrorOrig || Error, args, new.target || w.Error);
    try {
      Object.defineProperty(e, "stack", {
        configurable: true,
        writable: true,
        value: longStack(String(args[0] || "Error")),
      });
    } catch {}
    return e;
  };
  w.Error.prototype = (OE.__fpErrorOrig || Error).prototype;
  Object.defineProperty(w.Error.prototype, "constructor", { value: w.Error, writable: true, configurable: true });
  // load interpreter
  w.eval(s.pack.interpreter);
  const bg = w.botguard;
  let id = w.document.querySelector("#identifierId");
  if (!id) {
    id = w.document.createElement("input");
    id.id = "identifierId";
    w.document.body.appendChild(id);
  }
  id.value = acc.email;
  id.setAttribute("data-initial-value", acc.email);
  const token = await new Promise((resolve) => {
    const t = setTimeout(() => resolve(null), 18000);
    let snap = null;
    const ret = bg.a(
      s.pack.program,
      (sfn) => {
        if (typeof sfn === "function") snap = sfn;
      },
      true,
      undefined,
      () => {},
      [[], []],
      "",
      false,
      [() => {}, () => {}, () => {}, () => {}]
    );
    setTimeout(() => {
      if (typeof snap === "function") {
        snap((tok) => {
          clearTimeout(t);
          resolve(String(tok));
        }, [null, null, null, null]);
      } else if (Array.isArray(ret) && typeof ret[0] === "function") {
        try {
          const x = ret[0](() => {});
          clearTimeout(t);
          resolve(typeof x === "string" ? x : null);
        } catch {
          clearTimeout(t);
          resolve(null);
        }
      }
    }, 4000);
  });
  const bang = !!(token && token.startsWith("!") && token.length > 800);
  const a = bang ? await mi(s.jar, s.pageUrl, s.wiz, acc.email, token) : { TL: false };
  results.push({ mode: "long_stacks", bang, len: token?.length, ...a });
  console.log(results[results.length - 1]);
}

// 4 seed AF_initData from html then eval gstatic
{
  const s = await session();
  const gstaticUrl = extractAccountsSignInUiScriptUrl(s.html);
  const htmlOpt = s.html.replace(
    /<script\b([^>]*)\bsrc\s*=\s*(["'])[^"']*\2([^>]*)>\s*<\/script>/gi,
    ""
  );
  // keep inline scripts that call AF_initDataCallback
  const { window: w } = await createFingerprintEnv({ url: s.pageUrl, html: s.html.replace(
    /<script\b([^>]*)\bsrc\s*=\s*(["'])[^"']*\2([^>]*)>\s*<\/script>/gi,
    ""
  ) });
  // execute inline AF_initDataCallback scripts from original html
  const inlineScripts = [...s.html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi)]
    .map((m) => m[1])
    .filter((code) => code && /AF_initDataCallback|WIZ_global_data|botguard|bfkj/i.test(code));
  let inlineOk = 0;
  for (const code of inlineScripts.slice(0, 40)) {
    try {
      w.eval(code);
      inlineOk++;
    } catch {
      /* ignore */
    }
  }
  let gstaticOk = false;
  let gstaticErr = null;
  if (gstaticUrl) {
    try {
      const res = await ufetch(gstaticUrl, {
        headers: {
          "User-Agent": CHROME_UA,
          Accept: "*/*",
          Referer: s.pageUrl,
          Cookie: s.jar.header(s.pageUrl) || "",
        },
        dispatcher: getGlobalDispatcher(),
      });
      const bundle = await res.text();
      try {
        w.eval(bundle);
        gstaticOk = true;
      } catch (e) {
        gstaticErr = e.message;
      }
    } catch (e) {
      gstaticErr = "fetch " + e.message;
    }
  }
  // ensure botguard
  if (!w.botguard?.a) {
    try {
      w.eval(s.pack.interpreter);
    } catch {}
  }
  const hasBg = typeof w.botguard?.a === "function";
  let token = null;
  if (hasBg) {
    let id = w.document.querySelector("#identifierId");
    if (!id) {
      id = w.document.createElement("input");
      id.id = "identifierId";
      w.document.body.appendChild(id);
    }
    id.value = acc.email;
    id.setAttribute("data-initial-value", acc.email);
    token = await new Promise((resolve) => {
      const t = setTimeout(() => resolve(null), 18000);
      let snap = null;
      try {
        w.botguard.a(
          s.pack.program,
          (sfn) => {
            if (typeof sfn === "function") snap = sfn;
          },
          true,
          undefined,
          () => {},
          [[], []],
          "",
          false,
          [() => {}, () => {}, () => {}, () => {}]
        );
      } catch (e) {
        clearTimeout(t);
        return resolve(null);
      }
      setTimeout(() => {
        if (typeof snap === "function") {
          snap((tok) => {
            clearTimeout(t);
            resolve(String(tok));
          }, [null, null, null, null]);
        } else {
          clearTimeout(t);
          resolve(null);
        }
      }, 5000);
    });
  }
  const bang = !!(token && token.startsWith("!") && token.length > 800);
  const a = bang ? await mi(s.jar, s.pageUrl, s.wiz, acc.email, token) : { TL: false };
  results.push({
    mode: "inline+gstatic",
    inlineOk,
    gstaticOk,
    gstaticErr,
    hasBg,
    bang,
    len: token?.length,
    ...a,
  });
  console.log(results[results.length - 1]);
}

writeFileSync(SCRATCH + "/mint_ab_host.json", JSON.stringify(results, null, 2));
// update mint-accept with best jsdom result
const best = results.find((r) => r.TL) || results[0];
writeFileSync(
  SCRATCH + "/mint-accept.json",
  JSON.stringify(
    {
      engine: "jsdom",
      bang: !!best.bang,
      tokenLen: best.len || 0,
      TL: !!best.TL,
      uicd: !!best.uicd,
      mode: best.mode,
      matrix: results,
      ts: Date.now(),
    },
    null,
    2
  )
);
console.log("BEST", best);
process.exit(results.some((r) => r.TL) ? 0 : 1);
