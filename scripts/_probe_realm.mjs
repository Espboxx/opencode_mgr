import { createFingerprintEnv } from "../src/env.js";
const { window: w } = await createFingerprintEnv({});
const r = w.eval(`(function(){
  try { throw new Error("inner"); } catch(e) { return String(e.stack); }
})()`);
const r2 = w.eval(`(function(){
  try { null.x } catch(e) { return String(e.stack); }
})()`);
const fts = Function.prototype.toString;
const pluginsGet = Object.getOwnPropertyDescriptor(w.navigator, "plugins");
const o = {};
try { w.Error.captureStackTrace(o); } catch (e) {}
const own = Object.getOwnPropertyNames(w).filter(n =>
  /process|buffer|global|module|require|jsdom|node|_global|__fp|__FINGER|Buffer|Symbol/i.test(n)
);
const allOwn = Object.getOwnPropertyNames(w);
const suspicious = allOwn.filter(n => n.startsWith("_") || n.startsWith("__"));
const ftsDesc = Object.getOwnPropertyDescriptor(Function.prototype, "toString");
const out = {
  evalThrow: String(r).split("\n").slice(0, 6),
  typeThrow: String(r2).split("\n").slice(0, 6),
  ftsSelf: fts.call(fts).slice(0, 80),
  pluginsGet: pluginsGet ? fts.call(pluginsGet.get) : null,
  e2: String(w.eval('new Error("x").stack')).split("\n").slice(0, 5),
  captureStack: String(o.stack || "").split("\n").slice(0, 5),
  escape: (() => {
    try {
      return w.eval('this.constructor.constructor("return typeof process")()');
    } catch (e) {
      return "err:" + e.message;
    }
  })(),
  escape2: (() => {
    try {
      return typeof w.Function("return typeof process")();
    } catch (e) {
      return "err:" + e.message;
    }
  })(),
  escape3: (() => {
    try {
      return typeof w.eval("(function(){return typeof process})()");
    } catch (e) {
      return "err:" + e.message;
    }
  })(),
  processInWin: typeof w.process,
  ftsDesc: {
    w: ftsDesc?.writable,
    e: ftsDesc?.enumerable,
    c: ftsDesc?.configurable,
    hasGet: !!ftsDesc?.get,
  },
  ownLeaks: own,
  suspicious: suspicious.slice(0, 40),
  winKeysN: allOwn.length,
  // document features
  impl: typeof w.document.implementation?.createHTMLDocument,
  // Event target
  composed: (() => {
    try {
      const e = new w.Event("x", { bubbles: true });
      return typeof e.composedPath;
    } catch (e) {
      return e.message;
    }
  })(),
  // iframe realm
  iframeFn: (() => {
    try {
      const f = w.document.createElement("iframe");
      w.document.body.appendChild(f);
      const cw = f.contentWindow;
      return {
        sameWin: cw === w,
        hasFn: typeof cw?.Function,
        process: typeof cw?.process,
      };
    } catch (e) {
      return e.message;
    }
  })(),
};
console.log(JSON.stringify(out, null, 2));
