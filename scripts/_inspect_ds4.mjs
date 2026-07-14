import { readFileSync } from "node:fs";

const html = readFileSync(
  "C:/Users/93715/AppData/Local/Temp/grok-goal-67a1457cd9bc/implementer/ident_fresh.html",
  "utf8"
);
const start = html.indexOf("key: 'ds:4'");
const chunk = html.slice(start, start + 250000);
const dataPart = chunk.slice(chunk.indexOf("data:") + 5);
const data = Function("return (" + dataPart.slice(0, dataPart.indexOf(", sideChannel")) + ")")();
const pack = data[4];
console.log("pack length", pack.length);
for (let i = 0; i < pack.length; i++) {
  const v = pack[i];
  if (typeof v === "string") console.log(i, "str", v.length, v.slice(0, 50));
  else if (Array.isArray(v)) console.log(i, "arr", v.length, v.map((x) => (typeof x === "string" ? "s" + x.length : typeof x)).join(","));
  else console.log(i, typeof v, v);
}
console.log("data[3] view", data[3]);
console.log("program starts", String(pack[4]).slice(0, 10));
