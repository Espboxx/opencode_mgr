import { createFingerprintEnv } from "../src/env.js";

const { window: w } = await createFingerprintEnv({});

const r = {
  winFnSealed: !!w.Function?.__fpFnSealed,
  winFnIsProxy: w.Function !== Function,
  hostFnIsSealed: !!Function.__fpFnSealed,
  hostProtoCtorIsWin: Function.prototype.constructor === w.Function,
  hostProtoCtorName: Function.prototype.constructor?.name,
  winFnProtoCtor: w.Function.prototype.constructor === w.Function,
  hostFnProcess: Function("return typeof process")(),
  hostCtorProcess: (function () {}).constructor("return typeof process")(),
};

r.inWin = w.eval(`
(function () {
  var f = function () {};
  var out = {};
  out.typeofProcess = typeof process;
  out.fCtorIsFn = f.constructor === Function;
  out.fCtorName = f.constructor.name;
  try { out.fCtorProcess = f.constructor("return typeof process")(); }
  catch (e) { out.fCtorProcess = "err:" + e.message; }
  try { out.arrCtorProcess = [].constructor.constructor("return typeof process")(); }
  catch (e) { out.arrCtorProcess = "err:" + e.message; }
  try { out.winCtorProcess = window.constructor.constructor("return typeof process")(); }
  catch (e) { out.winCtorProcess = "err:" + e.message; }
  try { out.directFn = Function("return typeof process")(); }
  catch (e) { out.directFn = "err:" + e.message; }
  try { out.filterCtor = [].filter.constructor("return typeof process")(); }
  catch (e) { out.filterCtor = "err:" + e.message; }
  try { out.objCtor = ({}).constructor.constructor("return typeof process")(); }
  catch (e) { out.objCtor = "err:" + e.message; }
  try {
    var g = window.constructor.constructor("return this")();
    out.gIsWin = g === window;
    out.gProcess = typeof g.process;
    out.gBuffer = typeof g.Buffer;
  } catch (e) { out.gErr = e.message; }
  return out;
})()
`);

console.log(JSON.stringify(r, null, 2));
