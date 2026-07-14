import { createFingerprintEnv } from "../src/env.js";
import { existsSync, readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const dir = join(dirname(fileURLToPath(import.meta.url)), "..", "src", "fixtures");
console.log("fixture exists", existsSync(join(dir, "chrome_canvas2d_imagedata.b64")));
const b64 = readFileSync(join(dir, "chrome_canvas2d_imagedata.b64"), "utf8").trim();
const buf = Buffer.from(b64, "base64");
console.log("buf len", buf.length, "expect", 220 * 30 * 4);

const { window: w } = await createFingerprintEnv({});
const CTX = w.CanvasRenderingContext2D;
console.log("CTX", !!CTX, "fpImageData", CTX?.prototype?.__fpImageData);
console.log("getImageData src", Function.prototype.toString.call(CTX.prototype.getImageData).slice(0, 200));

const r = w.eval(`
(() => {
  const c = document.createElement("canvas");
  c.width = 220;
  c.height = 30;
  const x = c.getContext("2d");
  const out = {
    bound: !!c.__ctx2dBound,
    gl: !!c.__glBound,
    hasOwnGet: Object.prototype.hasOwnProperty.call(x, "getImageData"),
    protoSame: x.getImageData === CanvasRenderingContext2D.prototype.getImageData,
    src: Function.prototype.toString.call(x.getImageData).slice(0, 180),
    ImageData: typeof ImageData,
  };
  x.fillStyle = "#f60";
  x.fillRect(0, 0, 10, 10);
  try {
    const img = x.getImageData(0, 0, 220, 30);
    let sum = 0;
    for (let i = 0; i < img.data.length; i++) sum = (sum + img.data[i]) >>> 0;
    out.sum = sum;
    out.len = img.data.length;
    out.w = img.width;
    out.h = img.height;
  } catch (e) {
    out.err = e.message;
  }
  return out;
})()
`);
console.log(JSON.stringify(r, null, 2));
