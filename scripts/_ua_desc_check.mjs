import { createFingerprintEnv, CHROME_UA } from "../src/env.js";
const { window: w } = await createFingerprintEnv({});
const r = w.eval(`(() => {
  function desc(obj, prop) {
    let o = obj;
    while (o) {
      const d = Object.getOwnPropertyDescriptor(o, prop);
      if (d) return { get: typeof d.get, value: d.value !== undefined, cfg: d.configurable, on: o === obj ? "own" : "proto" };
      o = Object.getPrototypeOf(o);
    }
    return null;
  }
  return {
    ua: navigator.userAgent,
    uaDesc: desc(navigator, "userAgent"),
    hw: navigator.hardwareConcurrency,
    hwDesc: desc(navigator, "hardwareConcurrency"),
    webdriver: navigator.webdriver,
    webdriverDesc: desc(navigator, "webdriver"),
  };
})()`);
console.log(JSON.stringify(r, null, 2));
console.log("CHROME_UA match", r.ua === CHROME_UA);
