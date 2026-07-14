import { createFingerprintEnv } from "../src/env.js";
const { window: w } = await createFingerprintEnv({});
const r = w.eval(`(() => {
  const keys = ["width","height","availWidth","availHeight","availLeft","availTop","colorDepth","pixelDepth","orientation"];
  const out = {};
  for (const k of keys) {
    const own = Object.getOwnPropertyDescriptor(screen, k);
    const proto = Object.getOwnPropertyDescriptor(Screen.prototype, k);
    let val;
    try { val = screen[k]; if (val && typeof val === "object") val = { type: val.type, angle: val.angle }; } catch(e) { val = "err:"+e.message; }
    out[k] = { own: !!own, proto: !!proto, val };
  }
  const nkeys = ["userAgent","webdriver","hardwareConcurrency"];
  const nav = {};
  for (const k of nkeys) {
    nav[k] = {
      own: !!Object.getOwnPropertyDescriptor(navigator, k),
      proto: !!Object.getOwnPropertyDescriptor(Navigator.prototype, k),
      val: String(navigator[k]).slice(0,40),
    };
  }
  return { screen: out, nav };
})()`);
console.log(JSON.stringify(r, null, 2));
