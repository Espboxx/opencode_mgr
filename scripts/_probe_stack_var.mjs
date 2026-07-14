import { createFingerprintEnv } from "../src/env.js";
const { window: w } = await createFingerprintEnv({});
// multiple errors should not all have identical stacks if we want chrome-like
const stacks = [];
for (let i = 0; i < 5; i++) {
  stacks.push(
    w.eval(`(function(){ try { throw new Error("e${i}"); } catch(e){ return e.stack; } })()`)
  );
}
// Function integrity checks BotGuard-like
const checks = w.eval(`(function(){
  const out = {};
  out.fts = Function.prototype.toString.toString();
  out.ftsNative = /\\[native code\\]/.test(out.fts);
  out.ftsLen = out.fts.length;
  try {
    const e = new Error();
    out.stackLen = (e.stack||"").length;
    out.stackLines = (e.stack||"").split("\\n").length;
  } catch(e) {}
  // bind/call/apply toString
  out.bind = Function.prototype.bind.toString().slice(0,60);
  out.call = Function.prototype.call.toString().slice(0,60);
  // document all own props with underscore
  out.docUnder = Object.getOwnPropertyNames(document).filter(n=>n[0]==="_").slice(0,20);
  out.winUnder = Object.getOwnPropertyNames(window).filter(n=>n[0]==="_").slice(0,30);
  // Reflect.ownKeys vs getOwnPropertyNames
  out.ownN = Object.getOwnPropertyNames(window).length;
  out.reflectN = Reflect.ownKeys(window).length;
  // descriptor of plugins
  const d = Object.getOwnPropertyDescriptor(Navigator.prototype, "plugins") || Object.getOwnPropertyDescriptor(navigator, "plugins");
  out.pluginsDesc = d ? { get: !!d.get, set: !!d.set, c: d.configurable, e: d.enumerable } : null;
  // is chrome.runtime present?
  out.chromeKeys = Object.keys(chrome||{});
  out.hasRuntime = !!(chrome && chrome.runtime);
  // permissions query toString
  out.perm = navigator.permissions.query.toString().slice(0,80);
  return out;
})()`);
console.log(JSON.stringify({ sameStacks: stacks.every(s=>s===stacks[0]), stacks: stacks.map(s=>String(s).slice(0,120)), checks }, null, 2));
