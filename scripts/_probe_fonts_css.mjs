import { createFingerprintEnv, CHROME_UA } from "../src/env.js";
import puppeteer from "puppeteer";

const CODE = `() => {
  const fonts = [
    "Arial", "Arial Black", "Calibri", "Cambria", "Comic Sans MS", "Consolas",
    "Courier", "Courier New", "Georgia", "Helvetica", "Impact", "Lucida Console",
    "Lucida Sans Unicode", "Microsoft Sans Serif", "Palatino Linotype",
    "Segoe UI", "Tahoma", "Times", "Times New Roman", "Trebuchet MS", "Verdana",
    "Wingdings", "Webdings", "MS Gothic", "MS Mincho", "SimSun", "Noto Sans",
    "Roboto", "Ubuntu", "Monaco", "Menlo",
  ];
  const base = ["monospace", "sans-serif", "serif"];
  const c = document.createElement("canvas");
  c.width = 200; c.height = 40;
  const ctx = c.getContext("2d");
  const measure = (family) => {
    ctx.font = "72px " + family;
    return ctx.measureText("mmmmmmmmmmlli").width;
  };
  const basem = {};
  for (const b of base) basem[b] = measure(b);
  const present = {};
  for (const f of fonts) {
    const w = measure("'" + f + "', monospace");
    present[f] = w !== basem.monospace;
  }
  // document.fonts if any
  let fontsReady = null;
  try {
    fontsReady = document.fonts ? document.fonts.status : null;
  } catch {}
  // CSS
  let computed = null;
  try {
    const d = document.createElement("div");
    d.style.fontFamily = "Arial";
    document.body.appendChild(d);
    computed = getComputedStyle(d).fontFamily;
    d.remove();
  } catch (e) {
    computed = e.message;
  }
  return {
    basem,
    present,
    fontsReady,
    computed,
    hasDocumentFonts: typeof document.fonts,
  };
}`;

const { window: w } = await createFingerprintEnv({});
const js = w.eval(`(${CODE})()`);
console.log("JSDOM", JSON.stringify(js, null, 2));

const b = await puppeteer.launch({
  headless: "new",
  args: ["--disable-blink-features=AutomationControlled"],
});
const p = await b.newPage();
await p.setUserAgent(CHROME_UA);
const ch = await p.evaluate(new Function(`return (${CODE})()`));
console.log("CHROME", JSON.stringify(ch, null, 2));
// diff
const onlyJs = Object.keys(js.present).filter((k) => js.present[k] !== ch.present[k]);
console.log("fontDiff", onlyJs.map((k) => [k, js.present[k], ch.present[k]]));
await b.close();
