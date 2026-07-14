import puppeteer from "puppeteer";
import { writeFileSync } from "node:fs";

const S =
  "C:/Users/93715/AppData/Local/Temp/grok-goal-449fced5b757/implementer";
const b = await puppeteer.launch({ headless: "new" });
const p = await b.newPage();
await p.setViewport({ width: 1525, height: 904, deviceScaleFactor: 1.5 });
const r = await p.evaluate(() => {
  const measure = (text, style) => {
    const span = document.createElement("span");
    span.textContent = text;
    span.style.cssText = style;
    document.body.appendChild(span);
    const cs = getComputedStyle(span);
    const o = {
      text,
      ow: span.offsetWidth,
      oh: span.offsetHeight,
      fontSize: cs.fontSize,
      fontFamily: cs.fontFamily,
      font: cs.font,
    };
    span.remove();
    return o;
  };
  const base =
    "display:inline !important;visibility:hidden !important;float:none !important;clear:none !important;border:0 !important;margin:6px !important";
  return {
    defaultX: measure("X", base),
    arial16: measure("X", base + ";font:16px Arial !important"),
    mono16: measure("X", base + ";font:16px monospace !important"),
    segoe16: measure("X", base + ';font:16px "Segoe UI" !important'),
    mmm72: measure(
      "mmmmmmmmmmlli",
      "font:72px monospace;position:absolute;left:-9999px"
    ),
    mmmArial72: measure(
      "mmmmmmmmmmlli",
      "font:72px Arial;position:absolute;left:-9999px"
    ),
  };
});
writeFileSync(S + "/chrome_default_span.json", JSON.stringify(r, null, 2));
console.log(JSON.stringify(r, null, 2));
await b.close();
