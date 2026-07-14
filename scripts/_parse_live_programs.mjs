import { readFileSync } from "node:fs";

const html = readFileSync("research/zero_probe/live_identifier.html", "utf8");
for (const pfx of ["oOa", "pOa", "AOa", "EOa", "ZOV", "BOD", "uOa", "vOa"]) {
  let i = 0;
  let idx = 0;
  const lens = [];
  const needle = '"' + pfx;
  while ((idx = html.indexOf(needle, idx)) !== -1 && i < 20) {
    let j = idx + 1;
    while (j < html.length && html[j] !== '"') j++;
    lens.push(j - idx - 1);
    idx = j + 1;
    i++;
  }
  console.log(pfx, "count", i, "lens", lens.slice(0, 8));
}

// extractBotguard candidates via same walk as botguardMint if possible
import { extractBotguardPack } from "../src/botguardMint.js";
try {
  const pack = extractBotguardPack(html);
  console.log("selected", pack.program?.slice(0, 8), pack.program?.length);
} catch (e) {
  console.log("extract err", e.message);
}
