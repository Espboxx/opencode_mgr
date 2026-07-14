/**
 * Prove jsdom new Image() routes through document.createElement('img').
 * Chrome live reverse: new Image + Image.src, NO createElement('img').
 * After env fix: createElement must NOT see tag=img from new Image().
 */
import { createFingerprintEnv, CHROME_UA } from "../src/env.js";

const { window: w } = await createFingerprintEnv({
  url: "https://accounts.google.com/v3/signin/identifier",
  html: "<!doctype html><html><body></body></html>",
  userAgent: CHROME_UA,
});

const tags = [];
const orig = w.document.createElement.bind(w.document);
w.document.createElement = function (tag, ...rest) {
  tags.push(String(tag).toLowerCase());
  return orig(tag, ...rest);
};

const img = new w.Image();
img.src = "/generate_204?test";

const out = {
  tagsFromCreateElement: tags,
  leakedImg: tags.includes("img"),
  imgTag: img?.tagName,
  imgSrc: String(img?.src || "").slice(0, 80),
  complete: img?.complete,
  naturalWidth: img?.naturalWidth,
  expect: "leakedImg must be false after chrome-like Image ctor",
};

console.log(JSON.stringify(out, null, 2));
if (out.leakedImg) process.exitCode = 2;
