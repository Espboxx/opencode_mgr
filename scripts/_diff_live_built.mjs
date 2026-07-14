/**
 * Diff live successful MI body vs buildMi613eParams with identical inputs.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { buildMi613eParams } from "../src/protocolLoginZero.js";

const SCRATCH = "C:/Users/93715/AppData/Local/Temp/grok-goal-67a1457cd9bc/implementer";
const live = JSON.parse(readFileSync(SCRATCH + "/full_mi_inner.json", "utf8"));

// Extract wiz from live payload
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
const token = live[37][2][0][1];
const email = live[1];

const built = buildMi613eParams({
  email,
  bgToken: token,
  wiz,
  checkConnection: "", // we'll override
});
built[21] = live[21];
built[23] = JSON.parse(JSON.stringify(live[23]));
// also set p37[4] from live
built[37][4] = live[37][4];

const diffs = [];
function walk(a, b, path) {
  if (a === b) return;
  if (typeof a !== typeof b) {
    diffs.push({ path, type: typeof a + " vs " + typeof b, a: String(a).slice(0, 80), b: String(b).slice(0, 80) });
    return;
  }
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) {
      diffs.push({ path, len: a.length + " vs " + b.length });
    }
    for (let i = 0; i < Math.max(a.length, b.length); i++) {
      walk(a[i], b[i], path + "[" + i + "]");
    }
    return;
  }
  if (typeof a === "string" && a !== b) {
    diffs.push({
      path,
      aLen: a.length,
      bLen: b.length,
      a: a.slice(0, 60),
      b: b.slice(0, 60),
      aEqLiveToken: a === token,
      bEqLiveToken: b === token,
    });
    return;
  }
  if (typeof a === "number" && a !== b) {
    diffs.push({ path, a, b });
  }
  if (a == null && b != null) diffs.push({ path, a, b });
  if (a != null && b == null) diffs.push({ path, a, b });
}

walk(live, built, "root");
console.log("equal", JSON.stringify(live) === JSON.stringify(built));
console.log("diffs", diffs.length);
diffs.slice(0, 50).forEach((d) => console.log(JSON.stringify(d)));

// Specifically check p37[3] nested consent URL and opparams
function findAll(node, pred, path = "", out = []) {
  if (pred(node)) out.push({ path, v: typeof node === "string" ? node.slice(0, 100) : node });
  if (Array.isArray(node)) node.forEach((x, i) => findAll(x, pred, path + "[" + i + "]", out));
  return out;
}

const liveEmails = findAll(live, (x) => typeof x === "string" && x.includes("@"));
const builtEmails = findAll(built, (x) => typeof x === "string" && x.includes("@"));
console.log("\nlive emails", liveEmails);
console.log("built emails", builtEmails);

// Check if fixture has extra emails that got wrongly replaced
const fix = JSON.parse(readFileSync("src/fixtures/mi613e_inner.json", "utf8"));
const fixEmails = findAll(fix, (x) => typeof x === "string" && x.includes("@"));
console.log("fixture emails", fixEmails);

writeFileSync(SCRATCH + "/diff_live_built.json", JSON.stringify({ diffs, liveEmails, builtEmails }, null, 2));

// Deep equality of p37[3] only with live session values forced
const p37b = JSON.parse(JSON.stringify(built[37]));
const p37l = live[37];
const d37 = [];
function w2(a, b, path) {
  if (JSON.stringify(a) === JSON.stringify(b)) return;
  if (typeof a === "string" && typeof b === "string") {
    d37.push(path + " L=" + a.slice(0, 40) + " B=" + b.slice(0, 40));
    return;
  }
  if (Array.isArray(a) && Array.isArray(b)) {
    for (let i = 0; i < Math.max(a.length, b.length); i++) w2(a[i], b[i], path + "[" + i + "]");
  } else d37.push(path + " type mismatch");
}
w2(p37l, p37b, "p37");
console.log("\np37 diffs", d37.length);
d37.slice(0, 40).forEach((x) => console.log(x));
