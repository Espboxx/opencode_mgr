import { readFileSync } from "node:fs";

const nat = readFileSync(
  "C:/Users/93715/AppData/Local/Temp/grok-goal-67a1457cd9bc/implementer/nat_prog_0.txt",
  "utf8"
);
const html = readFileSync(
  "C:/Users/93715/AppData/Local/Temp/grok-goal-67a1457cd9bc/implementer/ident_fresh.html",
  "utf8"
);
const start = html.indexOf("key: 'ds:4'");
const chunk = html.slice(start, start + 250000);
const dataPart = chunk.slice(chunk.indexOf("data:") + 5);
const data = Function("return (" + dataPart.slice(0, dataPart.indexOf(", sideChannel")) + ")")();
const ds4 = data[4][4];
console.log("nat", nat.length, "ds4", ds4.length);
console.log("nat head in html", html.includes(nat.slice(0, 40)));
console.log("nat mid in html", html.includes(nat.slice(1000, 1040)));
// search all long strings starting with uOa in html
const re = /uOa[A-Za-z0-9+/]{20,}/g;
const hits = [];
let m;
while ((m = re.exec(html)) && hits.length < 10) {
  hits.push({ at: m.index, len: m[0].length, head: m[0].slice(0, 30) });
}
console.log("uOa hits in html", hits);
// length of full program strings in AF_initDataCallback
console.log("nat starts with", nat.slice(0, 10));
console.log("ds4 starts with", ds4.slice(0, 10));
