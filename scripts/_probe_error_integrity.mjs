import { createFingerprintEnv } from "../src/env.js";
const { window: w } = await createFingerprintEnv({});
const checks = w.eval(`(function(){
  const out = {};
  const e = new Error("t");
  out.ctorName = e.constructor.name;
  out.ctorIsError = e.constructor === Error;
  out.instOf = e instanceof Error;
  out.proto = Object.getPrototypeOf(e) === Error.prototype;
  out.ErrorName = Error.name;
  out.ErrorLen = Error.length;
  out.ErrorToString = Function.prototype.toString.call(Error).slice(0,80);
  out.capture = typeof Error.captureStackTrace;
  // TypeError
  try { null.x } catch(te) {
    out.teCtor = te.constructor.name;
    out.teInst = te instanceof TypeError;
    out.teIsType = te.constructor === TypeError;
  }
  // Function constructor identity
  out.FnIsFn = Function === window.Function;
  out.fnInst = (function(){}).constructor === Function;
  out.evalFn = (0,eval)("Function") === Function;
  // Array/Object integrity
  out.arr = Array.isArray([]);
  out.objToString = Object.prototype.toString.call(window);
  out.docToString = Object.prototype.toString.call(document);
  // descriptor of Error
  const d = Object.getOwnPropertyDescriptor(window, "Error");
  out.errDesc = d ? {w:d.writable,e:d.enumerable,c:d.configurable, hasGet:!!d.get} : null;
  // stack getter own?
  const sd = Object.getOwnPropertyDescriptor(e, "stack");
  out.stackDesc = sd ? {get:!!sd.get, set:!!sd.set, c:sd.configurable, e:sd.enumerable, v:typeof sd.value} : "none";
  return out;
})()`);
console.log(JSON.stringify(checks, null, 2));
