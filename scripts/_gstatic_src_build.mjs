import { CookieJar, resolveProxy, installProxy, jarFetch, absUrl } from "../src/httpJar.js";
import { extractAccountsSignInUiScriptUrl } from "../src/botguardMint.js";
import { OPENAUTH, CHROME_UA } from "../src/env.js";
import { fetch as ufetch, getGlobalDispatcher } from "undici";
import { writeFileSync } from "node:fs";

installProxy(resolveProxy());
const jar = new CookieJar();
const authUrl = OPENAUTH.authorizeBase + "sx" + Math.random().toString(36).slice(2);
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
const pageUrl = loc;
const gstaticUrl = extractAccountsSignInUiScriptUrl(html);
const res = await ufetch(gstaticUrl, {
  headers: { "User-Agent": CHROME_UA, Referer: pageUrl },
  dispatcher: getGlobalDispatcher(),
});
const bundle = await res.text();
const finds = { gstaticUrl, len: bundle.length };
const needles = [
  'createElement("script")',
  "createElement('script')",
  "httpck",
  'setAttribute("src"',
  "setAttribute('src'",
];
for (const n of needles) {
  const i = bundle.indexOf(n);
  finds[n] = i;
  if (i >= 0) finds[n + "_snip"] = bundle.slice(Math.max(0, i - 100), i + 250);
}
const uqa = bundle.indexOf("Uqa=");
finds.Uqa_snip = bundle.slice(uqa, uqa + 900);
// how ck query is built - GGa is "ck"
const gga = bundle.indexOf('GGa:"ck"');
finds.GGa_snip = bundle.slice(Math.max(0, gga - 50), gga + 400);
// find function that builds URL from params
const re = /\.src=([a-zA-Z0-9_.]+)/g;
const srcAssigns = [];
let m;
while ((m = re.exec(bundle)) && srcAssigns.length < 40) {
  srcAssigns.push({ i: m.index, snip: bundle.slice(m.index - 80, m.index + 100) });
}
finds.srcAssigns = srcAssigns;
// search for "https://www.gstatic.com" construction
const gs = [];
let pos = 0;
while (pos < bundle.length && gs.length < 15) {
  const i = bundle.indexOf("gstatic.com", pos);
  if (i < 0) break;
  gs.push(bundle.slice(Math.max(0, i - 60), i + 80));
  pos = i + 10;
}
finds.gstaticRefs = gs;
writeFileSync(
  "C:/Users/93715/AppData/Local/Temp/grok-goal-67a1457cd9bc/implementer/gstatic_src_build.json",
  JSON.stringify(finds, null, 2)
);
console.log(JSON.stringify(finds, null, 2).slice(0, 6000));
