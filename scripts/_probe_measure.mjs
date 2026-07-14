import { createFingerprintEnv } from "../src/env.js";
import { readFileSync } from "fs";

const { window: w } = await createFingerprintEnv({});
const c = w.document.createElement("canvas");
const x = c.getContext("2d");
const fontW = JSON.parse(
  readFileSync("src/fixtures/chrome_font_widths.json", "utf8")
);
const tests = [
  "Arial",
  "Impact",
  "Courier New",
  "monospace",
  "Arial Black",
  "Helvetica",
];
for (const f of tests) {
  x.font = "72px '" + f + "', monospace";
  const m = x.measureText("mmmmmmmmmmlli");
  console.log(
    f,
    "got",
    m.width,
    "fixture",
    fontW.withMono?.[f],
    "plain",
    fontW.plain?.[f]
  );
}
console.log(
  "CTX global",
  typeof w.CanvasRenderingContext2D,
  "proto measure",
  w.CanvasRenderingContext2D?.prototype?.measureText?.name,
  "__fpMeasure",
  !!w.CanvasRenderingContext2D?.prototype?.__fpMeasure
);
console.log(
  "instance proto",
  Object.getPrototypeOf(x)?.constructor?.name,
  "measure name",
  x.measureText?.name
);
