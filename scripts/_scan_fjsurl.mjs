import { writeFileSync } from "node:fs";
import { CookieJar, resolveProxy, installProxy, jarFetch, absUrl } from "../src/httpJar.js";
import { OPENAUTH } from "../src/env.js";

installProxy(resolveProxy());
const jar = new CookieJar();
const authUrl = OPENAUTH.authorizeBase + "fj" + Math.random().toString(36).slice(2);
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

const idx = html.indexOf("_F_jsUrl");
const snips = [];
let pos = 0;
while (pos < html.length && snips.length < 8) {
  const i = html.indexOf("_F_jsUrl", pos);
  if (i < 0) break;
  snips.push(html.slice(Math.max(0, i - 80), i + 200));
  pos = i + 8;
}

// WIZ_global_data block
const wizStart = html.indexOf("WIZ_global_data");
const wizSnip = wizStart >= 0 ? html.slice(wizStart, wizStart + 3000) : null;

// look for cfb2h / jsurl style fields
const fieldHits = {};
for (const key of [
  "_F_jsUrl",
  "cfb2h",
  "Qzxixc",
  "base-js",
  "AccountsSignInUi",
  "boq-identity",
  "xga(",
  "yga(",
]) {
  fieldHits[key] = (html.match(new RegExp(key.replace(/[()]/g, "\\$&"), "g")) || []).length;
}

// extract quoted gstatic urls
const rawUrls = [];
const re = /https:\/\/www\.gstatic\.com[^"'\\\s]+/g;
let m;
while ((m = re.exec(html)) && rawUrls.length < 40) {
  rawUrls.push(m[0]);
}

// unicode-escaped urls
const escUrls = [];
const re2 = /https:\\\/\\\/www\.gstatic\.com[^"']+/g;
while ((m = re2.exec(html)) && escUrls.length < 20) {
  escUrls.push(m[0].replace(/\\\//g, "/"));
}

const out = {
  htmlLen: html.length,
  fieldHits,
  snips,
  wizSnipHead: wizSnip?.slice(0, 500),
  rawUrls,
  escUrls,
};
writeFileSync(
  "C:/Users/93715/AppData/Local/Temp/grok-goal-67a1457cd9bc/implementer/fjsurl_scan.json",
  JSON.stringify(out, null, 2)
);
console.log(JSON.stringify(out, null, 2));
