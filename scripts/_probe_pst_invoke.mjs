/**
 * Prove BotGuard's prepareStackTrace is invoked with chrome CallSites during mint.
 * Count userPst calls + sample CallSite methods BG sees.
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
import { extractBotguardPack, extractWizContext } from "../src/botguardMint.js";
import {
  assertMiAcceptsToken,
  buildMi613eParams,
} from "../src/protocolLoginZero.js";
import { createFingerprintEnv, OPENAUTH, RPC, CHROME_UA } from "../src/env.js";
import { parseAccounts } from "../src/accountParser.js";

const SCRATCH =
  "C:/Users/93715/AppData/Local/Temp/grok-goal-67a1457cd9bc/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
installProxy(resolveProxy());

const jar = new CookieJar();
const authUrl = OPENAUTH.authorizeBase + "pi" + Math.random().toString(36).slice(2);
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
const pack = extractBotguardPack(html);
const wiz = extractWizContext(html, pageUrl);

const htmlOpt = html.replace(
  /<script\b([^>]*)\bsrc\s*=\s*(["'])[^"']*\2([^>]*)>\s*<\/script>/gi,
  ""
);
const { window: w } = await createFingerprintEnv({
  url: pageUrl,
  html: htmlOpt,
  userAgent: CHROME_UA,
});

const hits = [];
// Wrap after env seal: intercept __fpUserPst assignments and wrap
const wrapUser = (fn) => {
  if (typeof fn !== "function") return fn;
  return function (err, sites) {
    const sample = {
      n: Array.isArray(sites) ? sites.length : -1,
      hasScriptHash:
        sites && sites[0] ? typeof sites[0].getScriptHash : "nosite",
      hasIsAsync: sites && sites[0] ? typeof sites[0].isAsync : "nosite",
      file: sites && sites[0] ? sites[0].getFileName?.() : null,
      fn: sites && sites[0] ? sites[0].getFunctionName?.() : null,
      isEval: sites && sites[0] ? sites[0].isEval?.() : null,
      methods: sites && sites[0] ? Object.keys(sites[0]).slice(0, 20) : [],
    };
    hits.push(sample);
    return fn.call(this, err, sites);
  };
};

// Patch setter path
const Err = w.Error;
const desc = Object.getOwnPropertyDescriptor(Err, "prepareStackTrace");
if (desc && desc.set) {
  const origSet = desc.set;
  const origGet = desc.get;
  Object.defineProperty(Err, "prepareStackTrace", {
    configurable: true,
    enumerable: false,
    get: origGet,
    set(fn) {
      origSet.call(this, wrapUser(fn));
    },
  });
}
// Also wrap if already set later via direct assign on our storage
const prevDef = Object.getOwnPropertyDescriptor(w, "__fpUserPst");
Object.defineProperty(w, "__fpUserPst", {
  configurable: true,
  enumerable: false,
  get() {
    return this.__fpUserPstStore;
  },
  set(fn) {
    this.__fpUserPstStore = wrapUser(fn);
  },
});

for (const part of (jar.header(pageUrl) || "").split(";")) {
  const t = part.trim();
  if (t) try { w.document.cookie = t + "; path=/"; } catch {}
}
let id = w.document.querySelector("#identifierId");
if (!id) {
  id = w.document.createElement("input");
  id.id = "identifierId";
  w.document.body.appendChild(id);
}
id.value = acc.email;
id.setAttribute("data-initial-value", acc.email);

w.eval(pack.interpreter);
const bg = w.botguard;
const emptyFns = [() => {}, () => {}, () => {}, () => {}];
const token = await new Promise((resolve) => {
  const t = setTimeout(() => resolve(null), 18000);
  let snap = null;
  bg.a(
    pack.program,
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
      snap((tok) => {
        clearTimeout(t);
        resolve(String(tok));
      }, [null, null, null, null]);
    } else {
      clearTimeout(t);
      resolve(null);
    }
  }, 4000);
});

const bang = !!(token && token.startsWith("!") && token.length > 800);
let mi = null;
if (bang) {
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
  const text = await miRes.text();
  mi = { ...assertMiAcceptsToken(text), status: miRes.status };
}

const out = {
  bang,
  len: token?.length,
  mi,
  pstHits: hits.length,
  samples: hits.slice(0, 8),
  anyNodeLeak: hits.some(
    (h) => h.hasScriptHash === "function" || h.hasIsAsync === "function"
  ),
};
writeFileSync(SCRATCH + "/pst_invoke.json", JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
