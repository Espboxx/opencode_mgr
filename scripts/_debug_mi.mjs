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
import { OPENAUTH, RPC, buildGoogleXhrHeaders } from "../src/env.js";
import {
  buildMi613eParams,
  parseWrbFr,
  extractTL,
} from "../src/protocolLoginZero.js";

const SCRATCH = "C:/Users/93715/AppData/Local/Temp/grok-goal-67a1457cd9bc/implementer";
const list = parseAccounts(readFileSync("测试账号.txt", "utf8"));
const acc = list[0];
installProxy(resolveProxy());
const jar = new CookieJar();

const appState = "dbg" + Math.random().toString(36).slice(2);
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
console.log("wiz keys", Object.fromEntries(Object.entries(wiz).map(([k, v]) => [k, typeof v === "string" ? v.slice(0, 40) : v])));
console.log(
  "cookies",
  jar.entries().map((c) => c.name + "@" + c.domain)
);

const mint = await mintBotguardToken(pack);
console.log("mint", mint.bang, mint.token?.slice(0, 50), mint.token?.length);
if (!mint.bang) process.exit(2);

const miParams = buildMi613eParams({ email: acc.email, bgToken: mint.token, wiz });
const miUrl = batchUrl({
  rpcids: RPC.email,
  sourcePath: RPC.sourceIdentifier,
  fSid: wiz.fSid,
  bl: wiz.bl,
  dsh: wiz.dsh,
});
const miBody = batchBody(RPC.email, miParams, wiz.at);
const hdr = buildGoogleXhrHeaders({
  dsh: wiz.dsh,
  cookie: jar.header(miUrl),
  referer: pageUrl,
});
writeFileSync(SCRATCH + "/debug_mi_headers.json", JSON.stringify(hdr, null, 2));
console.log("Cookie", hdr.Cookie);

// browserinfo first like real page
try {
  const biUrl =
    "https://accounts.google.com" +
    RPC.browserInfoPath +
    "?" +
    new URLSearchParams({
      "f.sid": wiz.fSid,
      bl: wiz.bl,
      hl: "en-US",
      dsh: wiz.dsh,
      _reqid: String(100000 + Math.floor(Math.random() * 900000)),
    });
  await jarFetch(jar, biUrl, {
    method: "POST",
    contentType: "application/x-www-form-urlencoded;charset=UTF-8",
    origin: "https://accounts.google.com",
    referer: pageUrl,
    body: new URLSearchParams({
      "f.req": JSON.stringify([9, 1, 1.5, [null, 1080, 1920], [null, 900, 1400], [1, 1, null, 1], [0, 0, 0]]),
      at: wiz.at,
    }).toString(),
    headers: { "x-same-domain": "1" },
  });
  console.log("browserinfo ok, cookies now", jar.entries().map((c) => c.name));
} catch (e) {
  console.log("browserinfo", e.message);
}

// rebuild headers after browserinfo cookies
const miRes = await googleBatch(jar, {
  url: miUrl,
  dsh: wiz.dsh,
  body: miBody,
  referer: pageUrl,
});
const miText = await miRes.text();
writeFileSync(SCRATCH + "/debug_mi_res.txt", miText);
console.log("MI", miRes.status, miText.slice(0, 700).replace(/\n/g, "|"));
const parsed = parseWrbFr(miText, RPC.email);
console.log("empty", !!parsed?.empty, "TL", extractTL(parsed?.data));
if (parsed?.raw) console.log("raw[2] type", typeof parsed.raw[2], String(parsed.raw[2]).slice(0, 80));
