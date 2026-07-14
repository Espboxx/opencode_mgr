import { createFingerprintEnv } from "../src/env.js";
const { window: w } = await createFingerprintEnv({});
const r = w.eval(`(() => {
  const fts = (fn) => { try { return Function.prototype.toString.call(fn); } catch(e){ return String(e); } };
  return {
    DateNow: fts(Date.now),
    Date: fts(Date),
    perfNow: fts(performance.now),
    DateIsNative: fts(Date.now).includes("[native code]"),
    perfIsNative: fts(performance.now).includes("[native code]"),
    sameDate: Date === window.Date,
    sameNow: Date.now === window.Date.now,
    hostDateNow: typeof Date.now,
  };
})()`);
console.log(JSON.stringify(r, null, 2));
// host side
console.log("host Date.now", Function.prototype.toString.call(Date.now).slice(0,60));
console.log("win Date.now", Function.prototype.toString.call(w.Date.now).slice(0,80));
console.log("win perf", Function.prototype.toString.call(w.performance.now).slice(0,80));
