/**
 * jsdom mint after key-by-key typing full email → MI613e.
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
  buildMi613eParams,
  parseWrbFr,
  extractTL,
  extractTLFromText,
  loginAccountZeroBrowser,
} from "../src/protocolLoginZero.js";
import { OPENAUTH, RPC } from "../src/env.js";
import { parseAccounts } from "../src/accountParser.js";

const SCRATCH = "C:/Users/93715/AppData/Local/Temp/grok-goal-67a1457cd9bc/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];

installProxy(resolveProxy());

// Direct mint+MI with typed email
const jar = new CookieJar();
const authUrl = OPENAUTH.authorizeBase + "te" + Math.random().toString(36).slice(2);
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
pack.email = acc.email;
const wiz = extractWizContext(html, pageUrl);
const mint = await mintBotguardToken(pack);
console.log("mint", mint.bang, mint.token?.length, mint.token?.slice(0, 40));

if (!mint.bang) {
  writeFileSync(SCRATCH + "/type_email_jsdom.json", JSON.stringify({ mint: false, attempts: mint.attempts }, null, 2));
  process.exit(2);
}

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
        [null, 1440, 2560],
        [null, 900, 1280],
        [1, 1, null, 1],
        [0, 0, 0],
      ]),
      at: wiz.at,
    }).toString(),
    headers: { "x-same-domain": "1" },
  });
} catch {}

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
const miRes = await googleBatch(jar, {
  url: miUrl,
  dsh: wiz.dsh,
  body: miBody,
  referer: pageUrl,
});
const miText = await miRes.text();
const TL = extractTL(parseWrbFr(miText, RPC.email)?.data) || extractTLFromText(miText);
const out = {
  mintLen: mint.token.length,
  TL: !!TL,
  TLVal: TL?.slice(0, 48),
  uicd: miText.includes("gf.uicd"),
  firstAuth: miText.includes("FIRST_AUTH_FACTOR"),
  pwd: miText.includes("challenge/pwd") || miText.includes("challenge\\/pwd"),
  head: miText.replace(/\n/g, "|").slice(0, 220),
};
console.log(JSON.stringify(out, null, 2));
writeFileSync(SCRATCH + "/type_email_jsdom.json", JSON.stringify(out, null, 2));
writeFileSync(SCRATCH + "/type_email_jsdom_mi.txt", miText.slice(0, 1000));

if (TL) {
  // full zero login dual
  console.log("MI TL ok — running dual loginAccountZeroBrowser");
  for (let i = 1; i <= 2; i++) {
    try {
      const res = await loginAccountZeroBrowser(acc, {});
      console.log("login" + i, {
        auth: res.authCookie?.slice(0, 40),
        expires: res.expiresAt,
        mode: res.meta?.mode,
      });
      writeFileSync(
        SCRATCH + `/zero-login-ok-${i}.json`,
        JSON.stringify(
          {
            authPrefix: res.authCookie?.slice(0, 48),
            expiresAt: res.expiresAt,
            meta: res.meta,
          },
          null,
          2
        )
      );
    } catch (e) {
      console.log("login" + i + " FAIL", e.message);
      writeFileSync(SCRATCH + `/zero-login-fail-${i}.txt`, e.message);
    }
  }
  process.exit(0);
}
process.exit(3);
