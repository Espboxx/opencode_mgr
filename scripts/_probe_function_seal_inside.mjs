import { createFingerprintEnv } from "../src/env.js";

const { window: w } = await createFingerprintEnv({});

// Run probes INSIDE the window realm via eval
const code = `
(function(){
  var o = {};
  try { o.arrCtor = [].constructor.constructor('return typeof process')(); } catch(e){ o.arrCtor = e.message; }
  try { o.filterCtor = [].filter.constructor('return typeof process')(); } catch(e){ o.filterCtor = e.message; }
  try { o.mapCtor = [].map.constructor('return typeof process')(); } catch(e){ o.mapCtor = e.message; }
  try { o.fnCtor = (function(){}).constructor.constructor('return typeof process')(); } catch(e){ o.fnCtor = e.message; }
  try { o.thisFn = (function(){}).constructor('return typeof process')(); } catch(e){ o.thisFn = e.message; }
  try {
    var g = (function(){}).constructor.constructor('return this')();
    o.gIsWin = g === window;
    o.gProcess = typeof g.process;
    o.gBuffer = typeof g.Buffer;
  } catch(e){ o.gErr = e.message; }
  o.ArrayCtorName = Array.constructor.name;
  o.FnName = Function.name;
  try { o.FnToString = Function.toString().slice(0,80); } catch(e){ o.FnToString = e.message; }
  try { o.ArrayCtorToString = Array.constructor.toString().slice(0,80); } catch(e){}
  // property names on 'this' from Function
  try {
    var g2 = Function('return this')();
    o.fnThisIsWin = g2 === window;
    o.fnThisProcess = typeof g2.process;
  } catch(e){ o.fnThisErr = e.message; }
  return o;
})()
`;

const r = w.eval(code);
console.log(JSON.stringify(r, null, 2));
