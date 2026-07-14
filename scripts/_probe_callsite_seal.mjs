import { createFingerprintEnv } from "../src/env.js";

const { window: w } = await createFingerprintEnv({});
const r = w.eval(`
(function(){
  var sites = null;
  Error.prepareStackTrace = function(e, s) { sites = s; return "X"; };
  var e = new Error("t");
  var st = e.stack;
  if (!sites || !sites[0]) return { n: 0, st: st };
  var c = sites[0];
  return {
    n: sites.length,
    file: c.getFileName(),
    fn: c.getFunctionName(),
    isEval: c.isEval(),
    isNative: c.isNative(),
    hasScriptHash: typeof c.getScriptHash,
    hasIsAsync: typeof c.isAsync,
    hasPromiseIndex: typeof c.getPromiseIndex,
    methods: Object.keys(c),
    st: String(st).slice(0, 120),
  };
})()
`);
console.log(JSON.stringify(r, null, 2));
