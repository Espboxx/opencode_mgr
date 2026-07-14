import { CookieJar, resolveProxy, installProxy, jarFetch, absUrl } from "../src/httpJar.js";
import { extractBotguardPack } from "../src/botguardMint.js";
import { OPENAUTH } from "../src/env.js";

installProxy(resolveProxy());
const jar = new CookieJar();
const auth = OPENAUTH.authorizeBase + "pfx" + Math.random().toString(36).slice(2);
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
const cands = [];
for (const key of ["ds:4", "ds:3", "ds:2", "ds:1", "ds:5", "ds:0"]) {
  const marker = "key: '" + key + "'";
  let idx = 0;
  while (true) {
    const start = html.indexOf(marker, idx);
    if (start < 0) break;
    const chunk = html.slice(start, start + 300000);
    const dataStart = chunk.indexOf("data:");
    if (dataStart < 0) {
      idx = start + 5;
      continue;
    }
    const dataPart = chunk.slice(dataStart + 5);
    const end = dataPart.indexOf(", sideChannel");
    if (end <= 0) {
      idx = start + 5;
      continue;
    }
    try {
      const data = Function("return (" + dataPart.slice(0, end) + ")")();
      const walk = (node) => {
        if (!node) return;
        if (Array.isArray(node)) {
          if (node[0] === "bfkj") {
            const program = node[4];
            if (typeof program === "string" && program.length > 500) {
              cands.push({
                key,
                prefix: program.slice(0, 8),
                len: program.length,
              });
            }
          }
          for (const c of node) walk(c);
        }
      };
      walk(data);
    } catch {
      /* ignore */
    }
    idx = start + 5;
  }
}
const pack = extractBotguardPack(html);
console.log(
  JSON.stringify(
    {
      chosen: pack.program.slice(0, 12),
      chosenLen: pack.program.length,
      cands: cands.sort((a, b) => b.len - a.len),
    },
    null,
    2
  )
);
