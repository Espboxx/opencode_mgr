/**
 * Force Date.now clock path (chrome mint uses Date.now×N, perf×0)
 * then mint + MI accept.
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
} from "../src/botguardMint.js";
import {
  buildMi613eParams,
  assertMiAcceptsToken,
} from "../src/protocolLoginZero.js";
import {
  createFingerprintEnv,
  OPENAUTH,
  RPC,
  CHROME_UA,
} from "../src/env.js";
import { parseAccounts } from "../src/accountParser.js";

const S = "C:/Users/93715/AppData/Local/Temp/grok-goal-01f64fa3363a/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
installProxy(resolveProxy());

const jar = new CookieJar();
const authUrl = OPENAUTH.authorizeBase + "dt" + Math.random().toString(36).slice(2);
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
  if (t) try { w.document.cookie = t + "; path=/"; } catch {}
}

// FORCE Date.now path: chrome mint counters DateNow=9 perfNow=0
const t0 = Date.now();
const origin = w.performance.timeOrigin || t0;
function now() {
  // Call Date.now so BG's Date.now hooks fire (matches Chrome accounts path)
  return Date.now() - t0;
}
w.performance.now = now;
try {
  w.__fpMarkNative?.(now, "now");
} catch {}

let cDate = 0;
let cPerf = 0;
const OD = w.Date.now.bind(w.Date);
w.Date.now = function nowDate() {
  cDate++;
  return OD();
};
const OP = w.performance.now;
w.performance.now = function nowPerf() {
  cPerf++;
  return OP();
};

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
  const t = setTimeout(() => resolve(null), 16000);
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

console.log({
  len: token?.length,
  bang: token?.startsWith("!"),
  cDate,
  cPerf,
  head: token?.slice(0, 40),
});

if (token?.startsWith("!") && token.length > 800) {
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
  const a = assertMiAcceptsToken(text);
  const out = {
    engine: "jsdom",
    bang: true,
    tokenLen: token.length,
    tokenHead: token.slice(0, 48),
    ...a,
    miStatus: miRes.status,
    ts: Date.now(),
    via: "date_now_path",
    cDate,
    cPerf,
  };
  writeFileSync(S + "/mint-accept-datepath.json", JSON.stringify(out, null, 2));
  if (a.TL) {
    writeFileSync(S + "/mint-accept.json", JSON.stringify(out, null, 2));
  }
  console.log(JSON.stringify(out, null, 2));
  process.exit(a.TL ? 0 : 1);
}
process.exit(1);
