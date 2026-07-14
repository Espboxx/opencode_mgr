import { readFileSync, writeFileSync } from "node:fs";

const SCRATCH = "C:/Users/93715/AppData/Local/Temp/grok-goal-67a1457cd9bc/implementer";
const sub = readFileSync(SCRATCH + "/submit_prog_full.txt", "utf8");
const d4 = readFileSync(SCRATCH + "/ds4_same_session.txt", "utf8");

console.log("prefix", sub.slice(0, 3), d4.slice(0, 3));
console.log("lens", sub.length, d4.length);

// strip prefix
const S = sub.slice(3);
const D = d4.slice(3);
console.log("body lens", S.length, D.length);

// Try: is S a base64url re-encoding of something derived from D?
function b64urlToBuf(s) {
  const pad = s + "=".repeat((4 - (s.length % 4)) % 4);
  return Buffer.from(pad.replace(/-/g, "+").replace(/_/g, "/"), "base64");
}
let bs, bd;
try {
  bs = b64urlToBuf(S);
  bd = b64urlToBuf(D);
  console.log("decoded", bs.length, bd.length);
  // Hamming on min length
  let same = 0;
  const n = Math.min(bs.length, bd.length);
  for (let i = 0; i < n; i++) if (bs[i] === bd[i]) same++;
  console.log("decoded same ratio", (same / n).toFixed(4));
} catch (e) {
  console.log("b64 fail", e.message);
}

// Rolling hash search: find any 32-char window of S in D
let hits = 0;
for (let i = 0; i < S.length - 32; i += 17) {
  if (D.includes(S.slice(i, i + 32))) hits++;
}
console.log("32-char window hits in D (step17)", hits);

// Character set
const setS = new Set(S);
const setD = new Set(D);
console.log("unique chars S", setS.size, "D", setD.size);

// Maybe program is built by botguard from interpreter hash + challenge
// Check if first N chars after prefix share structure
console.log("S[0:80]", S.slice(0, 80));
console.log("D[0:80]", D.slice(0, 80));
console.log("S[-80:]", S.slice(-80));
console.log("D[-80:]", D.slice(-80));

// Length ratio
console.log("ratio", (S.length / D.length).toFixed(4));

// Check pack structure from earlier - maybe program is in AF_initDataCallback with different key
// Search both for common 20-char tokens
const tokens = new Map();
for (let i = 0; i < D.length - 20; i += 20) {
  const t = D.slice(i, i + 20);
  tokens.set(t, (tokens.get(t) || 0) + 1);
}
let shared = 0;
for (let i = 0; i < S.length - 20; i += 20) {
  if (tokens.has(S.slice(i, i + 20))) shared++;
}
console.log("shared 20-char blocks", shared, "/", Math.floor(S.length / 20));

writeFileSync(
  SCRATCH + "/align_progs.json",
  JSON.stringify(
    {
      subLen: sub.length,
      d4Len: d4.length,
      ratio: S.length / D.length,
      decoded: bs && bd ? { s: bs.length, d: bd.length } : null,
    },
    null,
    2
  )
);
