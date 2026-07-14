/**
 * List all bfkj programs in undici identifier HTML vs preference ranking.
 */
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
  "C:/Users/93715/AppData/Local/Temp/grok-goal-01f64fa3363a/implementer";
installProxy(resolveProxy());
const jar = new CookieJar();
const authUrl = OPENAUTH.authorizeBase + "lp" + Math.random().toString(36).slice(2);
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

const candidates = [];
const keys = ["ds:4", "ds:3", "ds:2", "ds:1", "ds:5", "ds:0"];
for (const key of keys) {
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
            const interpreter = node[1]?.[5];
            const program = node[4];
            if (
              typeof interpreter === "string" &&
              typeof program === "string" &&
              program.length > 500
            ) {
              candidates.push({
                key,
                programLen: program.length,
                programHead: program.slice(0, 40),
                prefix: program.slice(0, 3),
                interpLen: interpreter.length,
                globalName: node[5] || "botguard",
              });
            }
          }
          for (const c of node) walk(c);
        }
      };
      walk(data);
    } catch {}
    idx = start + 5;
  }
}

const pack = extractBotguardPack(html);
const out = {
  pageUrl: pageUrl.slice(0, 120),
  htmlLen: html.length,
  candidates,
  selected: {
    programLen: pack.program.length,
    programHead: pack.program.slice(0, 40),
    prefix: pack.program.slice(0, 3),
  },
};
writeFileSync(S + "/bfkj_programs.json", JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
