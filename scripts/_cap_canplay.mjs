import puppeteer from "puppeteer";
import { writeFileSync } from "node:fs";

const S =
  "C:/Users/93715/AppData/Local/Temp/grok-goal-449fced5b757/implementer";
const b = await puppeteer.launch({ headless: "new" });
const p = await b.newPage();
const r = await p.evaluate(() => {
  const v = document.createElement("video");
  const a = document.createElement("audio");
  const types = [
    "video/mp4",
    "video/webm",
    "audio/mpeg",
    "audio/ogg",
    "audio/wav",
    "video/ogg",
    "application/x-mpegURL",
    'video/mp4; codecs="avc1.42E01E"',
    'video/mp4; codecs="avc1.42E01E, mp4a.40.2"',
    "audio/mp4",
    "audio/aac",
  ];
  const out = {};
  for (const t of types) {
    out["v:" + t] = v.canPlayType(t);
    out["a:" + t] = a.canPlayType(t);
  }
  try {
    HTMLMediaElement.prototype.canPlayType.call({}, "video/mp4");
    out.wrongThis = "ok";
  } catch (e) {
    out.wrongThis = e.message.slice(0, 100);
    out.wrongStack = String(e.stack)
      .split("\n")
      .slice(0, 4)
      .map((s) => s.trim());
  }
  return out;
});
writeFileSync(S + "/chrome_canplay.json", JSON.stringify(r, null, 2));
console.log(JSON.stringify(r, null, 2));
await b.close();
