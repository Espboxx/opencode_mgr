import { createFingerprintEnv } from "../src/env.js";
const { window: w } = await createFingerprintEnv({});
const s = w.eval(`(function(){ try { throw new Error("inner"); } catch(e){ return e.stack; } })()`);
const id = w.eval(`(function(){ const e=new Error("x"); return {ctor:e.constructor===Error, inst:e instanceof Error, name:e.constructor.name, fts:Function.prototype.toString.call(Error).slice(0,80)}; })()`);
console.log("stack", String(s).split("\n").slice(0, 6));
console.log("id", id);
console.log("nodeLeak", /node_modules|opencodego|file:\/\/\/[A-Z]:/i.test(String(s)));
console.log("nativeErr", Function.prototype.toString.call(w.Error));
console.log("nativeTE", Function.prototype.toString.call(w.TypeError));
