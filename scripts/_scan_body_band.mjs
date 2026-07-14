import { readdirSync, readFileSync } from "node:fs";

const S =
  process.env.OPENCODE_SCRATCH ||
  "C:/Users/93715/AppData/Local/Temp/grok-goal-449fced5b757/implementer";
const hits = [];
const tlHits = [];

function walk(o, p, f) {
  if (!o || typeof o !== "object") return;
  if (Array.isArray(o)) {
    o.forEach((x, i) => walk(x, p + "[" + i + "]", f));
    return;
  }
  const bl = o.bodyLen ?? o.r52?.bodyLen;
  const nx = o.next ?? o.r52?.next;
  const TL = o.TL ?? o.mi?.TL;
  const uicd = o.uicd ?? o.mi?.uicd;
  if (typeof bl === "number") {
    if (bl >= 24 && bl <= 48) {
      hits.push({
        f,
        bl,
        nx,
        prev: o.prev ?? o.r52?.prev,
        TL,
        uicd,
        AAAA: o.AAAA ?? o.r52?.hasAAAA ?? o.hasAAAA,
        path: p.slice(0, 80),
      });
    }
    if (TL === true) {
      tlHits.push({ f, bl, nx, path: p.slice(0, 80) });
    }
  }
  for (const k of Object.keys(o)) walk(o[k], p + "." + k, f);
}

for (const f of readdirSync(S)) {
  if (!f.endsWith(".json")) continue;
  try {
    const j = JSON.parse(readFileSync(S + "/" + f, "utf8"));
    walk(j, "", f);
  } catch {
    /* ignore */
  }
}

hits.sort((a, b) => a.bl - b.bl);
console.log("band24-48", hits.length);
for (const h of hits.slice(0, 50)) console.log(JSON.stringify(h));
console.log("TL true", tlHits.length);
for (const h of tlHits.slice(0, 20)) console.log(JSON.stringify(h));
