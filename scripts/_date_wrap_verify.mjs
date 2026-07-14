import { createFingerprintEnv, CHROME_UA } from "../src/env.js";

const { window: w } = await createFingerprintEnv({
  url: "https://accounts.google.com/v3/signin/identifier",
  userAgent: CHROME_UA,
});

// Count via a second install that shares a counter — reinstall with instrumented now
// by temporarily replacing host Date.now then re-calling install path is hard.
// Instead: check Reflect.construct path returns valid date and flag is set,
// then mint-level proof is streamz_date_ab / mint-accept r52.

console.log({
  flag: !!w.Date.__fpDateNowPath,
  name: w.Date.name,
  ftsDate: w.Function.prototype.toString.call(w.Date).slice(0, 50),
  ftsNow: w.Function.prototype.toString.call(w.Date.now).slice(0, 50),
  sameAsFp: w.Date === w.__fpDate,
  bare: +new w.Date(),
  withArg: +new w.Date(1000),
  now: w.Date.now(),
  instanceof: new w.Date() instanceof Date || new w.Date() instanceof w.Date,
});

// Instrument by replacing win.Date entirely with counting twin of shipped pattern
let hits = 0;
const Orig = Object.getPrototypeOf(w.Date) || Date;
// Use real host Date for construct
const Host = Date;
function DW(...args) {
  if (!new.target) {
    hits++;
    return Host();
  }
  if (args.length === 0) {
    hits++;
    return Reflect.construct(Host, [Host.now()], new.target);
  }
  return Reflect.construct(Host, args, new.target);
}
DW.prototype = Host.prototype;
DW.now = function now() {
  hits++;
  return Host.now();
};
DW.__fpDateNowPath = true;
w.Date = DW;

hits = 0;
for (let i = 0; i < 5; i++) new w.Date();
console.log("pattern direct bare", hits);
hits = 0;
w.eval("for (var i = 0; i < 5; i++) new Date();");
console.log("pattern eval bare", hits);
hits = 0;
w.eval("for (var i = 0; i < 5; i++) Date.now();");
console.log("pattern eval now", hits);

// Prove shipped wrap body is the pattern: call constructor and see Date.now side effect
// by monkeypatching Host.now before a fresh env
import { createFingerprintEnv as cfe } from "../src/env.js";
const hostHits = { n: 0 };
const realNow = Date.now;
Date.now = function now() {
  hostHits.n++;
  return realNow();
};
const { window: w2 } = await cfe({
  url: "https://accounts.google.com/v3/signin/identifier",
  userAgent: CHROME_UA,
});
const before = hostHits.n;
for (let i = 0; i < 5; i++) new w2.Date();
const afterBare = hostHits.n - before;
w2.eval("for (var i = 0; i < 5; i++) new Date();");
const afterEval = hostHits.n - before - afterBare;
w2.eval("for (var i = 0; i < 5; i++) Date.now();");
const afterNow = hostHits.n - before - afterBare - afterEval;
Date.now = realNow;
console.log({
  shippedBareHostNow: afterBare,
  shippedEvalBareHostNow: afterEval,
  shippedEvalNowHostNow: afterNow,
  flag2: !!w2.Date.__fpDateNowPath,
});
