/**
 * Live mint-acceptance probe (scratch only).
 * Mint via jsdom+env.js → POST real MI613e → write {SCRATCH}/mint-accept.json
 * Gate: progress on criterion 3 requires TL===true with engine==='jsdom'.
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
  mintAcceptedBgToken,
  assertMiAcceptsToken,
  buildMi613eParams,
} from "../src/protocolLoginZero.js";
import { OPENAUTH, RPC } from "../src/env.js";
import { parseAccounts } from "../src/accountParser.js";

const SCRATCH =
  "C:/Users/93715/AppData/Local/Temp/grok-goal-01f64fa3363a/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];

installProxy(resolveProxy());
const jar = new CookieJar();
const authUrl = OPENAUTH.authorizeBase + "ma" + Math.random().toString(36).slice(2);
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
const pack = extractBotguardPack(html);
console.log("pack", {
  programLen: pack.program.length,
  programHead: pack.program.slice(0, 40),
  prefix: pack.program.slice(0, 3),
});

const mint = await mintAcceptedBgToken({
  email: acc.email,
  html,
  pageUrl,
  cookie: jar.header(pageUrl),
});
console.log("mint", mint.engine, mint.bang, mint.token.length, mint.token.slice(0, 48), {
  hasAAAA: mint.token.includes("AAAA"),
});

const miParams = buildMi613eParams({
  email: acc.email,
  bgToken: mint.token,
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
let miRes;
let miText = "";
let lastErr;
for (let attempt = 0; attempt < 4; attempt++) {
  try {
    miRes = await googleBatch(jar, {
      url: miUrl,
      dsh: wiz.dsh,
      body: miBody,
      referer: pageUrl,
    });
    miText = await miRes.text();
    lastErr = null;
    break;
  } catch (e) {
    lastErr = e;
    await new Promise((r) => setTimeout(r, 500 * (attempt + 1)));
  }
}
if (lastErr) throw lastErr;
const accept = assertMiAcceptsToken(miText);
const out = {
  engine: mint.engine,
  bang: mint.bang,
  tokenLen: mint.token.length,
  tokenHead: mint.token.slice(0, 48),
  hasAAAA: mint.token.includes("AAAA"),
  programPrefix: pack.program.slice(0, 3),
  programLen: pack.program.length,
  ...accept,
  miStatus: miRes.status,
  ts: Date.now(),
  via: "mint_accept_probe_aoa_pref",
};
writeFileSync(SCRATCH + "/mint-accept.json", JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
process.exit(accept.TL && mint.engine === "jsdom" ? 0 : 1);
