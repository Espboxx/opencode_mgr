import { writeFileSync, statSync } from "node:fs";
import { createFingerprintEnv } from "../src/env.js";
import { mintBotguardToken } from "../src/botguardMint.js";
const { window: w } = await createFingerprintEnv({});
const gl = w.document.createElement("canvas").getContext("webgl");
const ext = gl.getExtension("WEBGL_debug_renderer_info");
const out = {
  envBytes: statSync(new URL("../src/env.js", import.meta.url)).size,
  hasCreate: typeof createFingerprintEnv === "function",
  hasMint: typeof mintBotguardToken === "function",
  languages: [...w.navigator.languages],
  hw: w.navigator.hardwareConcurrency,
  unmasked: ext ? gl.getParameter(0x9246) : null,
  viewport: Array.from(gl.getParameter(0x0d3a)),
  fnInst: w.eval("(function(){}).constructor === Function"),
  errCtor: w.eval("(function(){const e=new Error(); return e.constructor===Error})()"),
  process: typeof w.process,
  canvasLen: (() => {
    const c = w.document.createElement("canvas");
    c.width = 220;
    c.height = 30;
    c.getContext("2d").fillText("x", 1, 1);
    return c.toDataURL().length;
  })(),
};
console.log(JSON.stringify(out, null, 2));
writeFileSync(
  "C:/Users/93715/AppData/Local/Temp/grok-goal-67a1457cd9bc/implementer/mint-unit-evidence.json",
  JSON.stringify(out, null, 2)
);
