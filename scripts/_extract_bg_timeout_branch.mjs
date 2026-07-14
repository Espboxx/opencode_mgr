import { readFileSync, writeFileSync } from "node:fs";
import {
  CookieJar,
  resolveProxy,
  installProxy,
  jarFetch,
  absUrl,
} from "../src/httpJar.js";
import { extractBotguardPack } from "../src/botguardMint.js";
import { OPENAUTH } from "../src/env.js";

const S =
  "C:/Users/93715/AppData/Local/Temp/grok-goal-449fced5b757/implementer";
installProxy(resolveProxy());
const jar = new CookieJar();
const authUrl =
  OPENAUTH.authorizeBase + "ex" + Math.random().toString(36).slice(2);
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
const pack = extractBotguardPack(html);
const interp = pack.interpreter;

const markers = [
  "(y(),setTimeout)(function(){W(q,n)},x)",
  "setTimeout)(function(){W(q,n)}",
  "function(){W(q,n)},x)",
  "M?34:84",
];
const finds = {};
for (const mk of markers) {
  const at = interp.indexOf(mk);
  finds[mk] = at;
  if (at >= 0) {
    const snip = interp.slice(Math.max(0, at - 600), at + 500);
    writeFileSync(S + "/bg_snip_" + mk.slice(0, 12).replace(/\W/g, "_") + ".txt", snip);
  }
}

// Find function M definition-ish near setTimeout delay x
const at = interp.indexOf("(y(),setTimeout)(function(){W(q,n)},x)");
let big = "";
if (at >= 0) {
  big = interp.slice(Math.max(0, at - 1500), at + 800);
  writeFileSync(S + "/bg_timeout_branch.txt", big);
}

// dump program head + any numeric literals near M branch
const numNear = [];
if (at >= 0) {
  const window = interp.slice(Math.max(0, at - 200), at + 100);
  const re = /\b(\d{2,5})\b/g;
  let m;
  while ((m = re.exec(window))) numNear.push(m[1]);
}

console.log(
  JSON.stringify(
    {
      programHead: pack.program.slice(0, 40),
      finds,
      at,
      numNear,
      bigHead: big.slice(0, 1200),
      bigTail: big.slice(-600),
    },
    null,
    2
  )
);
