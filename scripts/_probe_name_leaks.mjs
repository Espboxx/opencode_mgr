import { createFingerprintEnv } from "../src/env.js";

const { window: w } = await createFingerprintEnv({});
const names = Object.getOwnPropertyNames(w).filter((k) =>
  /process|Buffer|^global$|module|require|__dirname|setImmediate|jsdom|_global/i.test(k)
);
console.log("leaky names after delete", names);
console.log(
  "in process",
  "process" in w,
  Object.prototype.hasOwnProperty.call(w, "process")
);
console.log("desc", Object.getOwnPropertyDescriptor(w, "process"));

const code = `
(function(){
  var n = Object.getOwnPropertyNames(window).filter(function(k){
    return /process|Buffer|^global$|module|require|_global/i.test(k);
  });
  var t;
  try { t = typeof process; } catch(e) { t = 'throw:'+e.message; }
  return { names: n, hasP: 'process' in window, typeofP: t };
})()
`;
console.log("inside", w.eval(code));
