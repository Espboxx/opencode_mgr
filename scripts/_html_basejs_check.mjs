import { CookieJar, resolveProxy, installProxy, jarFetch, absUrl } from "../src/httpJar.js";
import { extractAccountsSignInUiScriptUrl } from "../src/botguardMint.js";
import { OPENAUTH } from "../src/env.js";

installProxy(resolveProxy());
const jar = new CookieJar();
const authUrl = OPENAUTH.authorizeBase + "bj" + Math.random().toString(36).slice(2);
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
const g = extractAccountsSignInUiScriptUrl(html);
const hasBaseJsId = /id=["']base-js["']/.test(html);
const baseIdx = html.indexOf("base-js");
const scripts = [...html.matchAll(/<script[^>]+src=["']([^"']+)["'][^>]*>/gi)].map(
  (x) => x[1]
);
console.log(
  JSON.stringify(
    {
      gstaticUrl: g?.slice(0, 140),
      hasBaseJsId,
      baseJsContext:
        baseIdx >= 0 ? html.slice(Math.max(0, baseIdx - 80), baseIdx + 160) : null,
      scriptN: scripts.length,
      scripts: scripts.slice(0, 12).map((s) => s.slice(0, 110)),
      _F_jsUrl_in_html: /_F_jsUrl/.test(html),
      AF_init: /AF_initDataCallback/.test(html),
    },
    null,
    2
  )
);
