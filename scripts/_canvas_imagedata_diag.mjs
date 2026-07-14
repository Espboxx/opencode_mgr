/**
 * Compare getImageData sum/nz between chrome and jsdom after classic BG draw.
 * Optionally capture chrome fixture for override.
 */
import { writeFileSync, existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import puppeteer from "puppeteer";
import { createFingerprintEnv, CHROME_UA } from "../src/env.js";

const SCRATCH =
  "C:/Users/93715/AppData/Local/Temp/grok-goal-67a1457cd9bc/implementer";

const DRAW = `
(() => {
  const c = document.createElement("canvas");
  c.width = 220;
  c.height = 30;
  const x = c.getContext("2d");
  x.textBaseline = "top";
  x.font = "14px 'Arial'";
  x.fillStyle = "#f60";
  x.fillRect(125, 1, 62, 20);
  x.fillStyle = "#069";
  x.fillText("Cwm fjordbank glyphs vext quiz, \\uD83D\\uDE03", 2, 15);
  x.fillStyle = "rgba(102, 204, 0, 0.7)";
  x.fillText("Cwm fjordbank glyphs vext quiz, \\uD83D\\uDE03", 4, 17);
  const img = x.getImageData(0, 0, 220, 30);
  let sum = 0, nz = 0;
  for (let i = 0; i < img.data.length; i++) {
    sum = (sum + img.data[i]) >>> 0;
    if (img.data[i]) nz++;
  }
  // base64 of raw rgba for fixture
  let b64 = "";
  try {
    const u8 = img.data;
    let bin = "";
    for (let i = 0; i < u8.length; i++) bin += String.fromCharCode(u8[i]);
    b64 = btoa(bin);
  } catch (e) {
    b64 = "err:" + e.message;
  }
  return {
    sum,
    nz,
    len: img.data.length,
    sample: Array.from(img.data.slice(0, 32)),
    mid: Array.from(img.data.slice(220 * 15 * 4, 220 * 15 * 4 + 32)),
    dataUrlLen: c.toDataURL().length,
    dataUrlHead: c.toDataURL().slice(0, 60),
    rgbaB64: b64,
  };
})()
`;

const browser = await puppeteer.launch({
  headless: true,
  args: ["--no-sandbox", "--proxy-server=http://127.0.0.1:7897"],
});
let chrome;
try {
  const page = await browser.newPage();
  await page.setUserAgent(CHROME_UA);
  await page.goto("about:blank");
  chrome = await page.evaluate(DRAW);
} finally {
  await browser.close().catch(() => {});
}

const { window: w } = await createFingerprintEnv({});
const jsdom = w.eval(DRAW);

const out = {
  chrome: {
    sum: chrome.sum,
    nz: chrome.nz,
    len: chrome.len,
    sample: chrome.sample,
    mid: chrome.mid,
    dataUrlLen: chrome.dataUrlLen,
  },
  jsdom: {
    sum: jsdom.sum,
    nz: jsdom.nz,
    len: jsdom.len,
    sample: jsdom.sample,
    mid: jsdom.mid,
    dataUrlLen: jsdom.dataUrlLen,
  },
  sameSum: chrome.sum === jsdom.sum,
  sameNz: chrome.nz === jsdom.nz,
  sameSample: JSON.stringify(chrome.sample) === JSON.stringify(jsdom.sample),
};
console.log(JSON.stringify(out, null, 2));

// write chrome rgba fixture
const fixPath = join("src", "fixtures", "chrome_canvas2d_imagedata.b64");
writeFileSync(fixPath, chrome.rgbaB64, "utf8");
writeFileSync(join(SCRATCH, "canvas_imagedata_diff.json"), JSON.stringify(out, null, 2));
console.log("wrote", fixPath, "len", chrome.rgbaB64.length);
