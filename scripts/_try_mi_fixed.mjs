/**
 * Live MI613e after patch+delayed mint fixes.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { parseAccounts } from "../src/accountParser.js";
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
import { OPENAUTH, RPC } from "../src/env.js";
import {
  buildMi613eParams,
  parseWrbFr,
  extractTL,
  extractChallengePath,
} from "../src/protocolLoginZero.js";

const SCRATCH = "C:/Users/93715/AppData/Local/Temp/grok-goal-67a1457cd9bc/implementer";
const list = parseAccounts(readFileSync("测试账号.txt", "utf8"));
const acc = list[0];
process.env.BOTGUARD_COLLECT_MS = process.env.BOTGUARD_COLLECT_MS || "5000";

installProxy(resolveProxy());
const jar = new CookieJar();
const appState = "f" + Math.random().toString(36).slice(2);
const authUrl = OPENAUTH.authorizeBase + appState;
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
pack.pageUrl = pageUrl;
const wiz = extractWizContext(html, pageUrl);
console.log("wiz", {
  dsh: wiz.dsh,
  rart: wiz.rart?.slice(0, 20),
  state: wiz.state,
  nonce: wiz.nonce,
  at: !!wiz.at,
});
console.log(
  "cookies",
  jar.entries().map((c) => c.name)
);

const mint = await mintBotguardToken(pack);
console.log("mint", mint.bang, mint.token?.length, mint.token?.slice(0, 40));
if (!mint.bang) process.exit(2);

const miParams = buildMi613eParams({
  email: acc.email,
  bgToken: mint.token,
  wiz,
});
console.log("p21", miParams[21], "p23", miParams[23]);
console.log("state slot", miParams[37][3][5][14], "wiz.state", wiz.state);
console.log("token in payload len", miParams[37][2][0][1].length);
console.log("p37[4] len", miParams[37][4]?.length);

// browserinfo
try {
  const biUrl =
    "https://accounts.google.com" +
    RPC.browserInfoPath +
    "?" +
    new URLSearchParams({
      "f.sid": wiz.fSid,
      bl: wiz.bl,
      hl: "zh-CN",
      dsh: wiz.dsh,
      _reqid: String(100000 + Math.floor(Math.random() * 900000)),
    });
  await jarFetch(jar, biUrl, {
    method: "POST",
    contentType: "application/x-www-form-urlencoded;charset=UTF-8",
    origin: "https://accounts.google.com",
    referer: pageUrl,
    body: new URLSearchParams({
      "f.req": JSON.stringify([
        9,
        1,
        1.5,
        [null, 1080, 1920],
        [null, 900, 1400],
        [1, 1, null, 1],
        [0, 0, 0],
      ]),
      at: wiz.at,
    }).toString(),
    headers: { "x-same-domain": "1" },
  });
  console.log("browserinfo ok");
} catch (e) {
  console.log("browserinfo", e.message);
}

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
const miText = await miRes.text();
writeFileSync(SCRATCH + "/try_mi_fixed_res.txt", miText);
const parsed = parseWrbFr(miText, RPC.email);
const TL = extractTL(parsed?.data);
const ch = extractChallengePath(parsed?.data);
console.log("MI", miRes.status, {
  empty: !!parsed?.empty,
  TL: TL?.slice(0, 40),
  challenge: ch,
  uicd: miText.includes("gf.uicd"),
  pwd: miText.includes("challenge/pwd") || miText.includes("challenge\\/pwd"),
  head: miText.replace(/\n/g, "|").slice(0, 350),
});
process.exit(TL ? 0 : 3);
