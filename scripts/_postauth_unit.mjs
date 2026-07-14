import { readFileSync } from "fs";
import { CookieJar } from "../src/httpJar.js";

const body = readFileSync(
  "C:/Users/93715/AppData/Local/Temp/grok-goal-449fced5b757/implementer/postauth_hop_1.html",
  "utf8"
);
const m2 = body.match(/content=["'][^"']*url=['"]([^'"]+)['"]/i);
const n2 = m2[1].replace(/&amp;/g, "&");
console.log("from content has part", n2.includes("part="), n2.slice(0, 100));

const m3 = body.match(/location\.replace\(\s*['"]([^'"]+)['"]\s*\)/i);
if (m3) {
  const n3 = m3[1]
    .replace(/\\\//g, "/")
    .replace(/\\x3d/gi, "=")
    .replace(/\\x26/gi, "&");
  console.log("from replace has part", n3.includes("part="), n3.slice(0, 100));
}

const jar = new CookieJar();
jar.setFrom(
  {
    headers: {
      getSetCookie: () => [
        "SID=s1; Domain=.google.com; Path=/; Secure; HttpOnly",
        "HSID=h1; Domain=.google.com; Path=/; Secure; HttpOnly",
      ],
    },
  },
  "accounts.google.com"
);
console.log("cookies", jar.entries().map((c) => c.name).join(","));
