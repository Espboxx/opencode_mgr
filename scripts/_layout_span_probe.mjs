/**
 * Verify layout metrics: offsetWidth for 1200px font probe spans.
 */
import { createFingerprintEnv, CHROME_UA } from "../src/env.js";

const { window: w } = await createFingerprintEnv({
  url: "https://accounts.google.com/",
  html: "<html><body></body></html>",
  userAgent: CHROME_UA,
});

function measure(style, text) {
  const span = w.document.createElement("span");
  span.setAttribute("style", style);
  span.textContent = text;
  w.document.body.appendChild(span);
  const ow = span.offsetWidth;
  const oh = span.offsetHeight;
  const cs = w.getComputedStyle(span);
  const out = {
    ow,
    oh,
    fontSize: cs.fontSize,
    fontFamily: String(cs.fontFamily || "").slice(0, 40),
    text,
  };
  span.remove();
  return out;
}

const cases = [
  measure(
    "visibility: hidden !important; display: inline !important; float: none !important; font: 1200px \"Lucida Sans\" !important;",
    "mmmmmmmmmmlli"
  ),
  measure(
    "visibility: hidden !important; display: inline !important; float: none !important; font: 1200px monospace !important;",
    "mmmmmmmmmmlli"
  ),
  measure(
    "visibility: hidden !important; display: inline !important; float: none !important; font: 72px Arial !important;",
    "mmmmmmmmmmlli"
  ),
  measure(
    "visibility: hidden !important; display: inline !important; float: none !important; font: 16px Arial !important;",
    "X"
  ),
  measure(
    "position: absolute; left: -9999px; font: 72px Arial;",
    "mmmmmmmmmmlli"
  ),
];

const dHtml = Object.getOwnPropertyDescriptor(
  w.HTMLElement.prototype,
  "offsetWidth"
);
const dEl = Object.getOwnPropertyDescriptor(w.Element.prototype, "offsetWidth");

console.log(
  JSON.stringify(
    {
      cases,
      layoutFlag: !!w.Element.prototype.__fpLayoutMetrics,
      htmlGetter: dHtml?.get?.name || typeof dHtml?.get,
      elGetter: dEl?.get?.name || typeof dEl?.get,
      htmlGetSrc: String(dHtml?.get || "").slice(0, 120),
    },
    null,
    2
  )
);
