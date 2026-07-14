import { extractCheckCookieUrl, parseWrbFr } from "../src/protocolLoginZero.js";
import { writeFileSync } from "fs";

// Build double-encoded like batchexecute: payload[2] is a STRING of JSON
const continueUrl =
  "https://accounts.google.com/CheckCookie?continue=https://accounts.google.com/signin/oauth/consent?authuser=0&part=ABCXYZ&flowName=GeneralOAuthFlow&as=S1%3A2&client_id=cid.apps.googleusercontent.com&requestPath=%2Fsignin%2Foauth%2Fconsent";
const inner = [
  null, null, null, null,
  [null, [2, [null, [null, null, continueUrl, null]]]],
];
// Google sometimes HTML-escapes = and & as \u003d \u0026 inside the string before outer stringify
const innerStr = JSON.stringify(inner).replace(/=/g, "\\u003d").replace(/&/g, "\\u0026");
const body =
  ")]}'\n1537\n" +
  JSON.stringify([["wrb.fr", "B4hajb", innerStr, null, null, null, "generic"]]);
writeFileSync(
  "C:/Users/93715/AppData/Local/Temp/grok-goal-449fced5b757/implementer/b4_sim_body.txt",
  body
);
console.log("parsed empty?", parseWrbFr(body, "B4hajb")?.empty);
console.log("data type", typeof parseWrbFr(body, "B4hajb")?.data);
const u = extractCheckCookieUrl(body);
console.log("extracted", u);
console.log("ok", u === continueUrl || (u && u.includes("part=ABCXYZ")));
