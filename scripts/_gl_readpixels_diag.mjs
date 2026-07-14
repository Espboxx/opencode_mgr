/**
 * Diagnose why patched jsdom WebGL readPixels returns zeros
 * while raw headless-gl returns correct clear color.
 */
import { createFingerprintEnv } from "../src/env.js";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);

// 1) raw headless-gl baseline
const create = require("gl");
const raw = create(300, 150, { preserveDrawingBuffer: true });
raw.clearColor(0.2, 0.4, 0.6, 1);
raw.clear(raw.COLOR_BUFFER_BIT);
const rpx = new Uint8Array(4);
raw.readPixels(0, 0, 1, 1, raw.RGBA, raw.UNSIGNED_BYTE, rpx);
console.log("raw_gl", Array.from(rpx));

// 2) via createFingerprintEnv
const { window: w } = await createFingerprintEnv({});
const code = `
(() => {
  const cg = document.createElement("canvas");
  cg.width = 300;
  cg.height = 150;
  const gl = cg.getContext("webgl") || cg.getContext("experimental-webgl");
  if (!gl) return { err: "no gl" };
  const out = {
    drawingBufferWidth: gl.drawingBufferWidth,
    drawingBufferHeight: gl.drawingBufferHeight,
    viewport: Array.from(gl.getParameter(0x0d3a) || []),
    colorMask: Array.from(gl.getParameter(0x0c23) || []),
    framebuffer: gl.getParameter(0x8ca6),
    RGBA: gl.RGBA,
    UNSIGNED_BYTE: gl.UNSIGNED_BYTE,
    COLOR_BUFFER_BIT: gl.COLOR_BUFFER_BIT,
  };
  gl.clearColor(0.2, 0.4, 0.6, 1);
  gl.clear(gl.COLOR_BUFFER_BIT);
  const px = new Uint8Array(4);
  gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
  out.readPixels = Array.from(px);
  // also try numeric enums
  const pxn = new Uint8Array(4);
  gl.readPixels(0, 0, 1, 1, 0x1908, 0x1401, pxn);
  out.readPixelsNum = Array.from(pxn);
  // check if readPixels is bound correctly
  out.readType = typeof gl.readPixels;
  out.hasOwnRead = Object.prototype.hasOwnProperty.call(gl, "readPixels");
  // try triangle
  try {
    const vs = gl.createShader(gl.VERTEX_SHADER);
    gl.shaderSource(vs, "attribute vec2 p;void main(){gl_Position=vec4(p,0,1);}");
    gl.compileShader(vs);
    out.vsOk = gl.getShaderParameter(vs, gl.COMPILE_STATUS);
    out.vsLog = gl.getShaderInfoLog(vs);
    const fs = gl.createShader(gl.FRAGMENT_SHADER);
    gl.shaderSource(fs, "void main(){gl_FragColor=vec4(0.1,0.2,0.3,1);}");
    gl.compileShader(fs);
    out.fsOk = gl.getShaderParameter(fs, gl.COMPILE_STATUS);
    out.fsLog = gl.getShaderInfoLog(fs);
    const prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    out.linkOk = gl.getProgramParameter(prog, gl.LINK_STATUS);
    out.linkLog = gl.getProgramInfoLog(prog);
    gl.useProgram(prog);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-0.5, -0.5, 0.5, -0.5, 0, 0.5]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, "p");
    out.loc = loc;
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    const px2 = new Uint8Array(4);
    gl.readPixels(150, 75, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px2);
    out.triPixels = Array.from(px2);
    const px3 = new Uint8Array(4);
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px3);
    out.cornerAfterTri = Array.from(px3);
  } catch (e) {
    out.triErr = e.message;
  }
  return out;
})()
`;
const js = w.eval(code);
console.log("jsdom_gl", JSON.stringify(js, null, 2));

// 3) deeper state after getContext
const deep = w.eval(`
(() => {
  const cg = document.createElement("canvas");
  cg.width = 300;
  cg.height = 150;
  const gl = cg.getContext("webgl");
  if (!gl) return { err: "no" };
  const out = {
    dw: gl.drawingBufferWidth,
    dh: gl.drawingBufferHeight,
    VIEWPORT_enum: gl.VIEWPORT,
    VIEWPORT: Array.from(gl.getParameter(gl.VIEWPORT) || []),
    MAX_VIEWPORT: Array.from(gl.getParameter(0x0d3a) || []),
    COLOR_CLEAR_before: Array.from(gl.getParameter(gl.COLOR_CLEAR_VALUE) || []),
    SCISSOR_TEST: gl.getParameter(gl.SCISSOR_TEST),
    SCISSOR_BOX: Array.from(gl.getParameter(gl.SCISSOR_BOX) || []),
  };
  if (typeof gl._resizeDrawingBuffer === "function") {
    try {
      gl._resizeDrawingBuffer(300, 150);
      out.resized = true;
    } catch (e) {
      out.resizeErr = e.message;
    }
  }
  gl.viewport(0, 0, 300, 150);
  gl.clearColor(0.2, 0.4, 0.6, 1);
  gl.clear(gl.COLOR_BUFFER_BIT);
  out.COLOR_CLEAR_after = Array.from(gl.getParameter(gl.COLOR_CLEAR_VALUE) || []);
  out.VIEWPORT_after = Array.from(gl.getParameter(gl.VIEWPORT) || []);
  const px = new Uint8Array(4);
  gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
  out.px = Array.from(px);
  out.getError = gl.getError();
  // is clear/readPixels the original?
  out.clearSrc = Function.prototype.toString.call(gl.clear).slice(0, 120);
  out.readSrc = Function.prototype.toString.call(gl.readPixels).slice(0, 120);
  out.ownKeys = Object.getOwnPropertyNames(gl)
    .filter((k) => /buffer|frame|draw|width|height|stack|gl/i.test(k))
    .slice(0, 40);
  // try binding default framebuffer explicitly
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.clear(gl.COLOR_BUFFER_BIT);
  const px2 = new Uint8Array(4);
  gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px2);
  out.pxAfterBindNull = Array.from(px2);
  return out;
})()
`);
console.log("deep", JSON.stringify(deep, null, 2));
