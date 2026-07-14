// Build the exact double-escaped form Google returns
const inner = JSON.stringify([
  null,null,null,null,
  [null,[2,[null,[null,null,
    "https://accounts.google.com/CheckCookie?continue=https://accounts.google.com/signin/oauth/consent?authuser=0&part=XYZ&flowName=GeneralOAuthFlow",
    null
  ]]]]
]);
// batchexecute wraps payload as a JSON string field
const line = JSON.stringify([["wrb.fr","B4hajb", inner, null, null, null, "generic"]]);
const body = ")]}'\n1538\n" + line;
console.log("sample slice", body.slice(body.indexOf("CheckCookie")-10, body.indexOf("CheckCookie")+120));
import { extractCheckCookieUrl } from "../src/protocolLoginZero.js";
const u = extractCheckCookieUrl(body);
console.log("extracted", u);
console.log("ok", u && u.includes("part=XYZ") && u.includes("continue="));

// Also: JSON.parse the wrb payload path (what we should do in production)
import { parseWrbFr } from "../src/protocolLoginZero.js";
const p = parseWrbFr(body, "B4hajb");
function findUrl(n) {
  if (typeof n === "string" && n.includes("CheckCookie")) return n;
  if (Array.isArray(n)) {
    for (const x of n) {
      const h = findUrl(x);
      if (h) return h;
    }
  }
  return null;
}
console.log("from parseWrbFr walk", findUrl(p?.data));
