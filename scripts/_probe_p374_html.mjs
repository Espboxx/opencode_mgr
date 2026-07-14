import { readFileSync } from "node:fs";

const html = readFileSync(
  "C:/Users/93715/AppData/Local/Temp/grok-goal-67a1457cd9bc/implementer/ident_fresh.html",
  "utf8"
);

const keys = [...html.matchAll(/key: '(ds:\d+)'/g)].map((m) => m[1]);
console.log("ds keys", keys);

for (const k of keys) {
  const start = html.indexOf("key: '" + k + "'");
  if (start < 0) continue;
  const chunk = html.slice(start, start + 8000);
  const dataStart = chunk.indexOf("data:");
  if (dataStart < 0) {
    console.log(k, "no data");
    continue;
  }
  const dataPart = chunk.slice(dataStart + 5);
  const end = dataPart.indexOf(", sideChannel");
  if (end < 0 || end > 12000) {
    console.log(k, "end", end);
    continue;
  }
  try {
    const data = Function("return (" + dataPart.slice(0, end) + ")")();
    const s = JSON.stringify(data);
    console.log(k, "jsonLen", s.length, Array.isArray(data) ? "arr" + data.length : typeof data);
    const b64 = [...s.matchAll(/"([A-Za-z0-9+/]{80,100}={0,2})"/g)].map((m) => m[1]);
    if (b64.length) console.log("  80-100 b64", b64.map((h) => h.length + ":" + h.slice(0, 28)));
  } catch (e) {
    console.log(k, "err", e.message);
  }
}

const all = [...html.matchAll(/["'](B[A-Za-z0-9+/]{80,95}={0,2})["']/g)].map((m) => m[1]);
const uniq = [...new Set(all)];
console.log("B~88 count", uniq.length);
uniq.slice(0, 15).forEach((s) => console.log(" ", s.length, s.slice(0, 55)));

// WIZ config fields that might hold session blob
const wizFields = ["SNlM0e", "FdrFJe", "cfb2h", "Qzxixc", "eZsLEd", "u4nFde", "Im6cmf", "b5W2zf"];
for (const f of wizFields) {
  const re = new RegExp('"' + f + '":"([^"]{0,200})"');
  const m = html.match(re);
  if (m) console.log("WIZ", f, m[1].slice(0, 60), "len", m[1].length);
}

// search for strings near "device" / fingerprint session
const idx = html.indexOf("BHFQZj4");
console.log("live p374 in html?", idx >= 0);
const idx2 = html.indexOf("BLyRG76");
console.log("fixture p374 in html?", idx2 >= 0);

// Look for base64url patterns of length 88 anywhere
const re88 = /[A-Za-z0-9+/]{86,90}={0,2}/g;
const hits88 = [];
let mm;
while ((mm = re88.exec(html)) && hits88.length < 40) {
  if (mm[0].startsWith("B") || mm[0].length === 88) hits88.push(mm[0]);
}
console.log("88-ish hits sample", hits88.slice(0, 10).map((h) => h.length + " " + h.slice(0, 40)));
