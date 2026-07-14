import { createFingerprintEnv, CHROME_UA } from "../src/env.js";

const { window: w } = await createFingerprintEnv({
  url: "https://accounts.google.com/",
  html: "<html><body></body></html>",
  userAgent: CHROME_UA,
});
const tags = ["a", "span", "canvas", "audio", "video", "iframe"];
const out = {};
for (const tag of tags) {
  const e = w.document.createElement(tag);
  w.document.body.appendChild(e);
  const r = e.getBoundingClientRect();
  out[tag] = {
    ow: e.offsetWidth,
    oh: e.offsetHeight,
    gbcr: [r.width, r.height],
    w: e.width,
    h: e.height,
  };
  e.remove();
}
const s = w.document.createElement("span");
s.textContent = "getBoundingClientRect";
s.style.fontSize = "1200px";
s.style.fontFamily = '"Lucida Sans"';
s.style.position = "fixed";
w.document.body.appendChild(s);
let r = s.getBoundingClientRect();
out.probeLucida = { ow: s.offsetWidth, oh: s.offsetHeight, gbcr: [r.width, r.height] };
s.style.fontFamily = '"MT Extra"';
r = s.getBoundingClientRect();
out.probeMT = { ow: s.offsetWidth, oh: s.offsetHeight, gbcr: [r.width, r.height] };
s.textContent = "\uFBEE";
s.style.fontFamily = "monospace";
r = s.getBoundingClientRect();
out.glyphFBEE = { ow: s.offsetWidth, oh: s.offsetHeight, gbcr: [r.width, r.height] };
// display none iframe
const ifr = w.document.createElement("iframe");
ifr.style.display = "none";
w.document.body.appendChild(ifr);
r = ifr.getBoundingClientRect();
out.iframeNone = { ow: ifr.offsetWidth, oh: ifr.offsetHeight, gbcr: [r.width, r.height] };
console.log(JSON.stringify(out, null, 2));
