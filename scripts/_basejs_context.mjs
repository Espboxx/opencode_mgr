import { CookieJar, resolveProxy, installProxy, jarFetch, absUrl } from "../src/httpJar.js";
import { OPENAUTH } from "../src/env.js";
import { writeFileSync } from "node:fs";

installProxy(resolveProxy());
const jar = new CookieJar();
const authUrl = OPENAUTH.authorizeBase + "bj2" + Math.random().toString(36).slice(2);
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
const i = html.indexOf("base-js");
const snips = [];
let pos = 0;
while (pos < html.length && snips.length < 5) {
  const at = html.indexOf("base-js", pos);
  if (at < 0) break;
  snips.push({ at, snip: html.slice(Math.max(0, at - 150), at + 300) });
  pos = at + 7;
}

// Find script that sets _.ia
const iaSnips = [];
pos = 0;
while (pos < html.length && iaSnips.length < 5) {
  const at = html.indexOf("_F_", pos);
  if (at < 0) break;
  iaSnips.push(html.slice(Math.max(0, at - 40), at + 120));
  pos = at + 3;
}

// Parse WIZ keys
const wizMatch = html.match(/WIZ_global_data\s*=\s*(\{[\s\S]*?\});\s*/);
let wizKeys = [];
let wizJsRelated = {};
if (wizMatch) {
  try {
    // not pure JSON (unicode escapes ok) — use Function
    const obj = Function("return (" + wizMatch[1] + ")")();
    wizKeys = Object.keys(obj);
    for (const k of wizKeys) {
      const v = obj[k];
      if (typeof v === "string" && (v.includes("gstatic") || v.includes(".js") || v.includes("base"))) {
        wizJsRelated[k] = v.slice(0, 200);
      }
    }
  } catch (e) {
    wizKeys = ["parse_err:" + e.message];
  }
}

const out = { snips, iaSnips: iaSnips.slice(0, 20), wizKeysN: wizKeys.length, wizJsRelated };
writeFileSync(
  "C:/Users/93715/AppData/Local/Temp/grok-goal-67a1457cd9bc/implementer/basejs_context.json",
  JSON.stringify(out, null, 2)
);
console.log(JSON.stringify(out, null, 2));
