import { createFingerprintEnv } from "../src/env.js";

const { window: w } = await createFingerprintEnv({});
const e = new w.Error("t");
console.log("w.Error stack:\n" + e.stack);
console.log("---");
const r = w.eval("try{throw new Error('t')}catch(e){e.stack}");
console.log("eval stack:\n" + r);
console.log("---");
console.log("now toString:", Function.prototype.toString.call(w.performance.now));
console.log(
  "getBoundingClientRect:",
  Function.prototype.toString.call(w.Element.prototype.getBoundingClientRect)
);
console.log(
  "createElement:",
  Function.prototype.toString.call(w.document.createElement)
);
console.log("dispatchEvent wrapped?", w.EventTarget.prototype.dispatchEvent.__trustedWrapped);
console.log(
  "dispatchEvent toString:",
  Function.prototype.toString.call(w.EventTarget.prototype.dispatchEvent)
);
// canvas classic glyph
const c = w.document.createElement("canvas");
c.width = 220;
c.height = 30;
const ctx = c.getContext("2d");
ctx.textBaseline = "top";
ctx.font = "14px 'Arial'";
ctx.fillText("Cwm fjordbank glyphs vext quiz, \uD83D\uDE03", 2, 2);
const url = c.toDataURL();
console.log("canvasLen", url.length, "head", url.slice(22, 60));
// Math.random identity
console.log("Math.random is global Math?", w.Math === Math);
console.log("rands", w.Math.random(), w.Math.random());
w.close?.();
