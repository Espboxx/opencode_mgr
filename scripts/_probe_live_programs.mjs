/**
 * Dump live BotGuard program candidates from a fresh OAuth identifier session.
 */
import { writeFileSync } from "node:fs";
import {
  CookieJar,
  resolveProxy,
  installProxy,
  jarFetch,
  absUrl,
} from "../src/httpJar.js";
import { extractBotguardPack } from "../src/botguardMint.js";
import { OPENAUTH } from "../src/env.js";

installProxy(resolveProxy());
const jar = new CookieJar();
const auth = OPENAUTH.authorizeBase + "p" + Math.random().toString(36).slice(2);
let r = await jarFetch(jar, auth);
r = await jarFetch(jar, OPENAUTH.googleAuthorize, { referer: auth });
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
writeFileSync("research/zero_probe/live_identifier.html", html);
const pack = extractBotguardPack(html);
console.log(
  JSON.stringify(
    {
      pageUrl: pageUrl.slice(0, 140),
      packPfx: pack.program?.slice(0, 8),
      packLen: pack.program?.length,
      interpLen: pack.interpreter?.length,
    },
    null,
    2
  )
);

const re =
  /["']((?:pOa|AOa|EOa|oOa|BOD|uOa|vOa|ZOV)[A-Za-z0-9+/_-]{80,})["']/g;
const found = [];
let m;
while ((m = re.exec(html))) {
  found.push({ pfx: m[1].slice(0, 6), len: m[1].length });
  if (found.length > 50) break;
}
const pfxCount = {};
for (const f of found) pfxCount[f.pfx] = (pfxCount[f.pfx] || 0) + 1;
console.log(JSON.stringify({ found: found.slice(0, 30), pfxCount }, null, 2));
