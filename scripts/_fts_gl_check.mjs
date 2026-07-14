import { createFingerprintEnv } from "../src/env.js";

const { window: w } = await createFingerprintEnv({});
const r = w.eval(`
(() => {
  const c = document.createElement("canvas");
  c.width = 300;
  c.height = 150;
  const gl = c.getContext("webgl");
  const c2 = document.createElement("canvas");
  c2.width = 220;
  c2.height = 30;
  const x = c2.getContext("2d");
  const fts = (fn) => {
    try {
      return Function.prototype.toString.call(fn);
    } catch (e) {
      return "err:" + e.message;
    }
  };
  return {
    getContext: fts(HTMLCanvasElement.prototype.getContext),
    toDataURL: fts(HTMLCanvasElement.prototype.toDataURL),
    glGetParameter: gl ? fts(gl.getParameter) : null,
    glReadPixels: gl ? fts(gl.readPixels) : null,
    glGetExtension: gl ? fts(gl.getExtension) : null,
    getImageData: x ? fts(x.getImageData) : null,
    getContextOwn: fts(c.getContext),
  };
})()
`);
console.log(JSON.stringify(r, null, 2));
const bad = Object.entries(r).filter(
  ([, v]) => typeof v === "string" && !v.includes("[native code]")
);
console.log("nonNative", bad);
process.exit(bad.length ? 1 : 0);
