import puppeteer from "puppeteer";
import { writeFileSync } from "fs";

const fonts = [
  "monospace",
  "sans-serif",
  "serif",
  "Arial",
  "Arial Black",
  "Calibri",
  "Cambria",
  "Comic Sans MS",
  "Consolas",
  "Courier",
  "Courier New",
  "Georgia",
  "Helvetica",
  "Impact",
  "Lucida Console",
  "Lucida Sans Unicode",
  "Microsoft Sans Serif",
  "Palatino Linotype",
  "Segoe UI",
  "Tahoma",
  "Times",
  "Times New Roman",
  "Trebuchet MS",
  "Verdana",
  "Wingdings",
  "Webdings",
  "MS Gothic",
  "MS Mincho",
  "SimSun",
];

const b = await puppeteer.launch({
  headless: "new",
  args: ["--disable-blink-features=AutomationControlled"],
});
const p = await b.newPage();
const r = await p.evaluate((fonts) => {
  const c = document.createElement("canvas");
  const ctx = c.getContext("2d");
  const out = { plain: {}, withMono: {}, sizes: {} };
  for (const f of fonts) {
    ctx.font = "72px " + f;
    out.plain[f] = ctx.measureText("mmmmmmmmmmlli").width;
    ctx.font = "72px '" + f + "', monospace";
    out.withMono[f] = ctx.measureText("mmmmmmmmmmlli").width;
  }
  for (const size of [11, 12, 14, 16, 18, 20, 48, 72]) {
    for (const f of ["Arial", "monospace", "sans-serif", "serif", "Verdana", "Tahoma"]) {
      ctx.font = size + "px " + f;
      out.sizes[size + "|" + f] = ctx.measureText("mmmmmmmmmmlli").width;
    }
  }
  return out;
}, fonts);
writeFileSync("src/fixtures/chrome_font_widths.json", JSON.stringify(r, null, 2));
console.log(
  "ok",
  Object.keys(r.plain).length,
  "mono",
  r.plain.monospace,
  "arial",
  r.plain.Arial,
  "impact",
  r.plain.Impact
);
await b.close();
