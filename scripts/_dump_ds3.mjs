import { readFileSync } from "node:fs";

const html = readFileSync(
  "C:/Users/93715/AppData/Local/Temp/grok-goal-67a1457cd9bc/implementer/ident_fresh.html",
  "utf8"
);
const start = html.indexOf("key: 'ds:3'");
const chunk = html.slice(start, start + 15000);
const dataPart = chunk.slice(chunk.indexOf("data:") + 5);
const end = dataPart.indexOf(", sideChannel");
const data = Function("return (" + dataPart.slice(0, end) + ")")();
console.log("ds3 length", data.length);
for (let i = 0; i < data.length; i++) {
  const v = data[i];
  let prev;
  if (v == null) prev = "null";
  else if (typeof v === "string") prev = "str" + v.length + ":" + v.slice(0, 50);
  else if (Array.isArray(v)) prev = "arr" + v.length + ":" + JSON.stringify(v).slice(0, 100);
  else if (typeof v === "object") prev = "obj:" + JSON.stringify(v).slice(0, 60);
  else prev = String(v);
  console.log(i, prev);
}
