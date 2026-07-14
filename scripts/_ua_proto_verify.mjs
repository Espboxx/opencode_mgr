import { createFingerprintEnv, CHROME_UA } from "../src/env.js";
const { window: w } = await createFingerprintEnv({});
const r = w.eval(`(() => {
  const own = Object.getOwnPropertyDescriptor(navigator, "userAgent");
  const proto = Object.getOwnPropertyDescriptor(Navigator.prototype, "userAgent");
  // force read via various paths
  let n = 0;
  const p = Object.getOwnPropertyDescriptor(Navigator.prototype, "userAgent");
  if (p?.get) {
    const og = p.get;
    Object.defineProperty(Navigator.prototype, "userAgent", {
      configurable: true,
      enumerable: true,
      get() { n++; return og.call(this); },
    });
  }
  const v1 = navigator.userAgent;
  const v2 = navigator["userAgent"];
  const v3 = Object.getOwnPropertyDescriptor(Navigator.prototype, "userAgent").get.call(navigator);
  return {
    own: own && { get: !!own.get, cfg: own.configurable },
    proto: proto && { get: !!proto.get, cfg: proto.configurable },
    v1: v1.slice(0,50),
    n,
    v3: String(v3).slice(0,50),
  };
})()`);
console.log(JSON.stringify(r, null, 2));
