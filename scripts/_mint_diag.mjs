import { readFileSync, writeFileSync } from "node:fs";
import {
  CookieJar, resolveProxy, installProxy, jarFetch, absUrl, batchUrl, batchBody, googleBatch,
} from "../src/httpJar.js";
import { extractBotguardPack, extractWizContext, mintBotguardToken, extractAccountsSignInUiScriptUrl } from "../src/botguardMint.js";
import { assertMiAcceptsToken, buildMi613eParams } from "../src/protocolLoginZero.js";
import { OPENAUTH, RPC } from "../src/env.js";
import { parseAccounts } from "../src/accountParser.js";

const SCRATCH =
  "C:/Users/93715/AppData/Local/Temp/grok-goal-67a1457cd9bc/implementer";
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
const gstaticUrl = extractAccountsSignInUiScriptUrl(html);
console.log("gstatic", gstaticUrl?.slice(0, 120));
const pack = extractBotguardPack(html);
console.log("pack", { progLen: pack.program?.length, interpLen: pack.interpreter?.length, view: pack.view });

// mint with diagnostic
process.env.OPENCODE_MINT_GSTATIC = "1";
process.env.BOTGUARD_COLLECT_MS = "5000";
const mint = await mintBotguardToken({
  ...pack,
  email: acc.email,
  html,
  pageUrl,
  cookie: jar.header(pageUrl),
});
console.log(JSON.stringify({
  bang: mint.bang,
  len: mint.token?.length,
  loadVia: mint.loadVia,
  attempts: mint.attempts?.map(a => ({ label: a.label, bang: a.bang, len: a.len, via: a.via, err: a.err })),
  head: mint.token?.slice(0, 48),
}, null, 2));

if (mint.bang) {
  const wiz = extractWizContext(html, pageUrl);
  const miParams = buildMi613eParams({ email: acc.email, bgToken: mint.token, wiz });
  const miUrl = batchUrl({ rpcids: RPC.email, sourcePath: RPC.sourceIdentifier, fSid: wiz.fSid, bl: wiz.bl, dsh: wiz.dsh, hl: "zh-CN" });
  const miBody = batchBody(RPC.email, miParams, wiz.at);
  const miRes = await googleBatch(jar, { url: miUrl, dsh: wiz.dsh, body: miBody, referer: pageUrl });
  const miText = await miRes.text();
  const accept = assertMiAcceptsToken(miText);
  console.log("MI", accept);
  writeFileSync(SCRATCH + "/mint-accept.json", JSON.stringify({ engine: "jsdom", bang: true, tokenLen: mint.token.length, tokenHead: mint.token.slice(0,48), ...accept, loadVia: mint.loadVia, miStatus: miRes.status, ts: Date.now() }, null, 2));
}
