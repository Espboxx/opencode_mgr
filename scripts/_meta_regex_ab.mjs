import { readFileSync } from "fs";
const body = readFileSync(
  "C:/Users/93715/AppData/Local/Temp/grok-goal-449fced5b757/implementer/postauth_hop_1.html",
  "utf8"
);
// current broken-ish patterns
const patterns = [
  [/content=["'][^"']*url=['"]([^'"]+)['"]/i, "content-nested"],
  [/url=['"](https?:\/\/[^'"]+)['"]/i, "url-quoted"],
  [/url='(https?:\/\/[^']+)'/i, "url-single"],
  [/location\.replace\(\s*['"]([^'"]+)['"]\s*\)/i, "loc-replace"],
  [/content="0;\s*url='([^']+)'"/i, "content-exact"],
];
for (const [re, name] of patterns) {
  const m = body.match(re);
  if (!m) {
    console.log(name, "NO MATCH");
    continue;
  }
  let u = m[1]
    .replace(/\\\//g, "/")
    .replace(/\\x3d/gi, "=")
    .replace(/\\x26/gi, "&")
    .replace(/&amp;/g, "&");
  console.log(
    name,
    "len=" + u.length,
    "hasFlow=" + u.includes("flowName"),
    "hasRapt=" + u.includes("rapt"),
    "hasAs=" + /[?&]as=/.test(u),
    u.slice(0, 100)
  );
}
