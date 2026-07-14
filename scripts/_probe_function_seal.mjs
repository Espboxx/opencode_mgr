import { createFingerprintEnv } from "../src/env.js";

const { window: w } = await createFingerprintEnv({});
const probes = {};

try {
  probes.ctorProcess = w.constructor.constructor("return typeof process")();
} catch (e) {
  probes.ctorProcess = "throw:" + e.message;
}

try {
  const g = w.constructor.constructor("return this")();
  probes.gIsWin = g === w;
  probes.gProcess = typeof g.process;
  probes.gBuffer = typeof g.Buffer;
  probes.gKeys = Object.getOwnPropertyNames(g)
    .filter((k) => /process|Buffer|global|module|require/i.test(k))
    .slice(0, 15);
} catch (e) {
  probes.gErr = e.message;
}

try {
  probes.arrCtor = [].constructor.constructor("return typeof process")();
} catch (e) {
  probes.arrCtor = e.message;
}

try {
  probes.fnProcess = w.Function("return typeof process")();
} catch (e) {
  probes.fnProcess = e.message;
}

try {
  probes.fnThisIsWin = w.Function("return this === window")();
} catch (e) {
  probes.fnThisIsWin = e.message;
}

try {
  probes.fnCombo = w.Function(
    "return typeof process + ',' + typeof Buffer + ',' + typeof global"
  )();
} catch (e) {
  probes.fnCombo = e.message;
}

try {
  probes.filterCtor = [].filter.constructor("return typeof process")();
} catch (e) {
  probes.filterCtor = e.message;
}

try {
  probes.fnToString = Function.prototype.toString.call(w.Function);
} catch (e) {
  probes.fnToString = e.message;
}

console.log(JSON.stringify(probes, null, 2));
