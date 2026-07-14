/**
 * Decode bang token payload and compare chrome vs jsdom structure.
 * BotGuard ! tokens are often XOR-scrambled base64 of protobuf-like payload.
 */
import { readFileSync } from "node:fs";

const SCRATCH =
  "C:/Users/93715/AppData/Local/Temp/grok-goal-67a1457cd9bc/implementer";

function tryDecode(tok) {
  if (!tok || tok[0] !== "!") return null;
  const body = tok.slice(1);
  // standard base64url
  let b = body.replace(/-/g, "+").replace(/_/g, "/");
  while (b.length % 4) b += "=";
  let buf;
  try {
    buf = Buffer.from(b, "base64");
  } catch {
    return { err: "b64 fail", bodyLen: body.length };
  }
  // Many BG tokens XOR first N bytes with a key from header
  // Pattern from head hex: both start ~0x7a/0x7b then diverge
  return {
    len: buf.length,
    head32: buf.subarray(0, 32).toString("hex"),
    // printable runs
    ascii: buf
      .toString("latin1")
      .replace(/[^\x20-\x7e]/g, ".")
      .slice(0, 120),
    // find "AAAA" markers in original
    markers: [...tok.matchAll(/AAAA[A-Za-z0-9_-]{0,20}/g)].map((m) => ({
      m: m[0],
      i: m.index,
    })),
  };
}

// Re-mint fresh pair via path_c files if tokens saved
const oracle = JSON.parse(readFileSync(SCRATCH + "/path_c_oracle.json", "utf8"));
// only heads stored — re-run mint to get full tokens? use mint-accept + need chrome token

// From mint-accept latest jsdom
const accept = JSON.parse(readFileSync(SCRATCH + "/mint-accept.json", "utf8"));
console.log("jsdom accept token head", accept.tokenHead);
console.log("jsdom decode partial", tryDecode(accept.tokenHead + "A".repeat(2000)));

// Compare hex heads from oracle
function xorPairs(h1, h2) {
  const a = Buffer.from(h1, "hex");
  const b = Buffer.from(h2, "hex");
  const out = Buffer.alloc(Math.min(a.length, b.length));
  for (let i = 0; i < out.length; i++) out[i] = a[i] ^ b[i];
  return out.toString("hex");
}
const bin = oracle.binary;
console.log("chromeHeadHex", bin.chromeHeadHex);
console.log("jsdomHeadHex ", bin.jsdomHeadHex);
console.log("xor         ", xorPairs(bin.chromeHeadHex, bin.jsdomHeadHex));
// byte-wise first 16
const c = Buffer.from(bin.chromeHeadHex, "hex");
const j = Buffer.from(bin.jsdomHeadHex, "hex");
for (let i = 0; i < 16; i++) {
  console.log(
    i,
    c[i].toString(16).padStart(2, "0"),
    j[i].toString(16).padStart(2, "0"),
    (c[i] ^ j[i]).toString(16).padStart(2, "0"),
    c[i] - j[i]
  );
}
