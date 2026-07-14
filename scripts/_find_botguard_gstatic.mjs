import { CookieJar, resolveProxy, installProxy, jarFetch, absUrl } from "../src/httpJar.js";
import { extractAccountsSignInUiScriptUrl } from "../src/botguardMint.js";
import { OPENAUTH, CHROME_UA } from "../src/env.js";
import { fetch as ufetch, getGlobalDispatcher } from "undici";
import { writeFileSync } from "node:fs";

installProxy(resolveProxy());
const jar = new CookieJar();
const authUrl = OPENAUTH.authorizeBase + "bg" + Math.random().toString(36).slice(2);
let r = await jarFetch(jar, authUrl);
r = await jarFetch(jar, OPENAUTH.googleAuthorize, { referer: authUrl });
let loc = absUrl(OPENAUTH.googleAuthorize, r.headers.get("location"));
r = await jarFetch(jar, loc);
loc = absUrl(loc, r.headers.get("location"));
while (loc && r.status >= 300 && r.status < 400) {
  r = await jarFetch(jar, loc);
  const n = absUrl(loc, r.headers.get("location"));
  if (!n) break;
  loc = n;
}
const html = await r.text();
const gstaticUrl = extractAccountsSignInUiScriptUrl(html);
const res = await ufetch(gstaticUrl, {
  headers: { "User-Agent": CHROME_UA, Referer: loc },
  dispatcher: getGlobalDispatcher(),
});
const bundle = await res.text();
const hits = [];
let pos = 0;
while (pos < bundle.length && hits.length < 30) {
  const i = bundle.toLowerCase().indexOf("botguard", pos);
  if (i < 0) break;
  hits.push({ i, snip: bundle.slice(Math.max(0, i - 40), i + 80) });
  pos = i + 8;
}
// also bg.a style
const hits2 = [];
pos = 0;
while (pos < bundle.length && hits2.length < 15) {
  const i = bundle.indexOf("window.botguard", pos);
  if (i < 0) break;
  hits2.push(bundle.slice(i, i + 100));
  pos = i + 10;
}
const hits3 = [];
pos = 0;
while (pos < bundle.length && hits3.length < 15) {
  const i = bundle.indexOf('botguard"', pos);
  if (i < 0) break;
  hits3.push(bundle.slice(Math.max(0, i - 30), i + 80));
  pos = i + 8;
}
writeFileSync(
  "C:/Users/93715/AppData/Local/Temp/grok-goal-67a1457cd9bc/implementer/botguard_in_gstatic.json",
  JSON.stringify({ hits, hits2, hits3, n: hits.length }, null, 2)
);
console.log(JSON.stringify({ n: hits.length, hits: hits.slice(0, 15), hits2, hits3 }, null, 2));
