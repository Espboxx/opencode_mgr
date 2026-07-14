import { createFingerprintEnv, CHROME_UA } from "../src/env.js";

const { window: w } = await createFingerprintEnv({
  url: "https://accounts.google.com/v3/signin/identifier",
  userAgent: CHROME_UA,
});

const tests = {
  direct: w.Function("return typeof process")(),
  ctor: (() => {
    try {
      return {}.constructor.constructor("return typeof process")();
    } catch (e) {
      return "err:" + e.message;
    }
  })(),
  filter: (() => {
    try {
      return [].filter.constructor("return typeof process")();
    } catch (e) {
      return "err:" + e.message;
    }
  })(),
  winFnName: w.Function.name,
  winFnFts: Function.prototype.toString.call(w.Function).slice(0, 60),
  stackFromFn: (() => {
    try {
      return w
        .Function('try{throw new Error("x")}catch(e){return e.stack}')()
        .split("\n")
        .slice(0, 5);
    } catch (e) {
      return String(e);
    }
  })(),
  // host Function leak?
  hostFn: (() => {
    try {
      return Function("return typeof process")();
    } catch (e) {
      return "err:" + e.message;
    }
  })(),
};

console.log(JSON.stringify(tests, null, 2));
