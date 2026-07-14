/**
 * Oracle path C: Chrome mint ONLY (spawn+connect) → undici MI/B4/callback.
 * Not full chrome login. Proves mint acceptance independent of full-page chrome.
 * Writes mint-accept-chrome.json for comparison with jsdom mint-accept.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { mintBotguardViaChrome } from '../research/chromeMint.js';
import {
  CookieJar,
  resolveProxy,
  installProxy,
  batchUrl,
  batchBody,
  googleBatch,
  jarFetch,
  absUrl,
} from "../src/httpJar.js";
import {
  buildMi613eParams,
  buildB4hajbParams,
  assertMiAcceptsToken,
  parseWrbFr,
  extractTL,
  extractTLFromText,
} from "../src/protocolLoginZero.js";
import { OPENAUTH, RPC } from "../src/env.js";
import { parseAccounts } from "../src/accountParser.js";

const SCRATCH =
  "C:/Users/93715/AppData/Local/Temp/grok-goal-67a1457cd9bc/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
installProxy(resolveProxy());

const m = await mintBotguardViaChrome({ email: acc.email });
console.log("chrome mint", m.token?.length, m.meta?.value);

const jar = new CookieJar();
for (const c of m.cookies || []) {
  const domain = (c.domain || "accounts.google.com").replace(/^\./, "");
  jar.setRaw(
    `${c.name}=${c.value}; Domain=${c.domain || domain}; Path=${c.path || "/"}`,
    domain
  );
}

const wiz = m.wiz;
const miParams = buildMi613eParams({
  email: acc.email,
  bgToken: m.token,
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
  referer: m.pageUrl,
});
const miText = await miRes.text();
const accept = assertMiAcceptsToken(miText);
const out = {
  engine: "chrome-mint-only",
  bang: true,
  tokenLen: m.token.length,
  ...accept,
  miStatus: miRes.status,
};
console.log(JSON.stringify(out, null, 2));
writeFileSync(SCRATCH + "/mint-accept-chrome.json", JSON.stringify(out, null, 2));

if (!accept.TL) {
  process.exit(1);
}

// Continue B4 with same chrome token (reuse) — password may need second mint
// For oracle we only need MI TL proof here.
console.log("oracle MI TL=true with chrome-mint-only + undici");
process.exit(0);
