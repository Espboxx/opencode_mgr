import { readFileSync, writeFileSync } from "node:fs";

const p = "src/env.js";
let s = readFileSync(p, "utf8");

const start = s.indexOf("// Captured Chrome headless toDataURL body");
const end = s.indexOf("function hardenCanvasFingerprint");
if (start < 0 || end < 0) {
  console.error("markers", start, end);
  process.exit(1);
}

const head = s.slice(0, start);
const tail = s.slice(end); // includes "function hardenCanvasFingerprint..."

const middle = `// Canvas 2d length band: Chrome ~2800-3400, node-canvas often 4000+.
// Build a fixed Chrome-band base64 on the fly (no multi-MB literal).
const CHROME_CANVAS_FP_SEED =
  "iVBORw0KGgoAAAANSUhEUgAAANwAAAAeCAYAAABPhbJhAAAB";

`;

// Rewrite the toDataURL body builder inside hardenCanvasFingerprint
let newTail = tail;
const oldBody = `let body = CHROME_CANVAS_FP_PNG;
          // Mix canvas size into body so different canvases aren't identical
          const salt = String((this.width || 0) * 131 + (this.height || 0) * 17);
          body = (salt + body).replace(/[^A-Za-z0-9+/=]/g, "A");
          if (body.length < targetBody) {
            while (body.length < targetBody) body += body;
          }
          body = body.slice(0, targetBody);`;

const newBody = `let body = CHROME_CANVAS_FP_SEED;
          // Expand with deterministic salt so length hits Chrome band
          const salt = String((this.width || 0) * 131 + (this.height || 0) * 17);
          const alphabet =
            "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
          let n = FINGERPRINT_SEED ^ ((this.width || 0) << 8) ^ (this.height || 0);
          let expanded = salt + body;
          while (expanded.length < targetBody) {
            n = (Math.imul(n, 1664525) + 1013904223) | 0;
            expanded += alphabet[(n >>> 0) % 64];
          }
          body = expanded.slice(0, targetBody);`;

if (!newTail.includes("CHROME_CANVAS_FP_PNG")) {
  console.error("CHROME_CANVAS_FP_PNG not found in tail");
  process.exit(1);
}
newTail = newTail.replace(oldBody, newBody);
if (newTail.includes("CHROME_CANVAS_FP_PNG")) {
  // fallback: simple rename
  newTail = newTail.replace(/CHROME_CANVAS_FP_PNG/g, "CHROME_CANVAS_FP_SEED");
}

const out = head + middle + newTail;
writeFileSync(p, out);
console.log("new size", Buffer.byteLength(out), "lines", out.split("\n").length);
