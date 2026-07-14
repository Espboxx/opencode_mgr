import { createFingerprintEnv, CHROME_UA } from "../src/env.js";

const { window: w } = await createFingerprintEnv({
  url: "https://accounts.google.com/",
  html: "<html><body></body></html>",
  userAgent: CHROME_UA,
});

function m(text, ff) {
  const span = w.document.createElement("span");
  span.style.cssText =
    "position:fixed;visibility:hidden;display:inline;font-size:1200px;font-family:" +
    ff;
  span.textContent = text;
  w.document.body.appendChild(span);
  const r = span.getBoundingClientRect();
  const out = { text: [...text].map((c) => c.codePointAt(0).toString(16)), ff, w: r.width, h: r.height };
  span.remove();
  return out;
}

const rows = [
  m("getBoundingClientRect", '"Lucida Sans"'),
  m("getBoundingClientRect", '"MT Extra"'),
  m("getBoundingClientRect", '"MS Mincho"'),
  m("\u20B9", "monospace"),
  m("\uA73D", "monospace"),
  m("\u2B06", "monospace"),
  m("\u007F", "monospace"),
  m("mmmmmmmmmmlli", "monospace"),
  m("X", "Arial"),
];
console.log(JSON.stringify(rows, null, 2));
// chrome targets
const ok =
  Math.abs(rows[0].w - 12974.40625) < 0.1 &&
  Math.abs(rows[1].w - 14444.40625) < 0.1 &&
  Math.abs(rows[0].h - 1737.3333740234375) < 0.1;
console.log("matchChrome", ok, { w0: rows[0].w, w1: rows[1].w, h0: rows[0].h });
