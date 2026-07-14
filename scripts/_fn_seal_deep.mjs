import { createFingerprintEnv, CHROME_UA } from "../src/env.js";

const { window: w } = await createFingerprintEnv({
  url: "https://accounts.google.com/v3/signin/identifier",
  userAgent: CHROME_UA,
});

const f = [].filter;
console.log("host-side", {
  filterCtorIsWin: f.constructor === w.Function,
  filterCtorIsHost: f.constructor === Function,
  own: Object.getOwnPropertyDescriptor(f, "constructor"),
  proto: Object.getOwnPropertyDescriptor(Object.getPrototypeOf(f), "constructor"),
  fnProto: Object.getOwnPropertyDescriptor(Function.prototype, "constructor"),
  fnProtoVal: Function.prototype.constructor === w.Function,
});

const r = w.eval(`
(function(){
  const f = [].filter;
  return {
    filterCtorIsWinFn: f.constructor === Function,
    filterCtorName: f.constructor.name,
    processViaFilter: (function(){ try { return f.constructor('return typeof process')(); } catch(e){ return 'err:'+e.message; } })(),
    processViaObj: (function(){ try { return ({}).constructor.constructor('return typeof process')(); } catch(e){ return 'err:'+e.message; } })(),
    processViaFn: (function(){ try { return Function('return typeof process')(); } catch(e){ return 'err:'+e.message; } })(),
    processViaLit: (function(){ try { return (function(){}).constructor('return typeof process')(); } catch(e){ return 'err:'+e.message; } })(),
    litFnCtorIsFn: (function(){}).constructor === Function,
    typeofProcess: typeof process,
    typeofRequire: typeof require,
    typeofBuffer: typeof Buffer,
  };
})()
`);
console.log("in-window", JSON.stringify(r, null, 2));
