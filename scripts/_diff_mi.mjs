import { readFileSync } from "node:fs";
import { buildMi613eParams } from "../src/protocolLoginZero.js";

const post = readFileSync("src/fixtures/mi613e_template.post.txt", "utf8");
const live = JSON.parse(JSON.parse(new URLSearchParams(post).get("f.req"))[0][0][1]);
const cont = live[37][3][0][4];
const rart = live[37][3][0][0];
const dsh = live[37][0];
const clientId = live[37][3][0][7];
const pairs = live[37][3][1][6];
const map = Object.fromEntries(pairs);
const wiz = {
  dsh,
  rart,
  continue: cont,
  client_id: clientId,
  nonce: map.nonce,
  state: map.state,
  redirect_uri: map.redirect_uri,
};
const built = buildMi613eParams({
  email: live[1],
  bgToken: live[37][2][0][1],
  wiz,
});

function diff(a, b, path = "") {
  if (a === b) return null;
  if (typeof a !== typeof b) return path + ": type " + typeof a + " vs " + typeof b;
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) return path + ": len " + a.length + " vs " + b.length;
    for (let i = 0; i < a.length; i++) {
      const d = diff(a[i], b[i], path + "[" + i + "]");
      if (d) return d;
    }
    return null;
  }
  if (typeof a === "string" && a !== b)
    return path + ": " + JSON.stringify(a.slice(0, 50)) + " vs " + JSON.stringify(b.slice(0, 50));
  if (typeof a === "number" && a !== b) return path + ": " + a + " vs " + b;
  return path + ": mismatch";
}

console.log("equal", JSON.stringify(live) === JSON.stringify(built));
console.log("firstDiff", diff(live, built));
// list all string diffs
const diffs = [];
function walk(a, b, path) {
  if (typeof a === "string" && typeof b === "string" && a !== b) {
    diffs.push(path + " live=" + a.slice(0, 40) + " built=" + b.slice(0, 40));
    return;
  }
  if (Array.isArray(a) && Array.isArray(b)) {
    for (let i = 0; i < Math.max(a.length, b.length); i++) walk(a[i], b[i], path + "[" + i + "]");
  }
}
walk(live, built, "root");
console.log("diffs", diffs.length);
diffs.slice(0, 30).forEach((d) => console.log(d));
