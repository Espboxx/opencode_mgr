import { createFingerprintEnv, CHROME_UA } from "../src/env.js";

const { window } = await createFingerprintEnv({
  url: "https://accounts.google.com",
  userAgent: CHROME_UA,
});

const r = window.eval(`
(function(){
  const out = {};
  try { out.process = typeof process; } catch(e) { out.process = 'throw:'+e.message; }
  try { out.processKeys = typeof process==='object' && process ? Object.keys(process).slice(0,20) : null; } catch(e) {}
  try { out.processVersions = process && process.versions; } catch(e) {}
  try { out.Buffer = typeof Buffer; } catch(e) { out.Buffer = 'throw'; }
  try { out.global = typeof global; } catch(e) { out.global = 'throw'; }
  try { out.require = typeof require; } catch(e) { out.require = 'throw'; }
  try { out.module = typeof module; } catch(e) { out.module = 'throw'; }
  try { out.setImmediate = typeof setImmediate; } catch(e) { out.setImmediate = 'throw'; }
  try {
    const g = (function(){ return this; })();
    out.thisProcess = g && typeof g.process;
  } catch(e) { out.thisProcess = e.message; }
  try {
    out.ctor = ({}).constructor.constructor('return typeof process')();
  } catch(e) { out.ctor = e.message; }
  out.navigatorWebdriver = navigator.webdriver;
  out.chrome = typeof chrome;
  out.ErrorStack = (new Error()).stack.split('\\n').slice(0,6);
  return out;
})()
`);
console.log(JSON.stringify(r, null, 2));
