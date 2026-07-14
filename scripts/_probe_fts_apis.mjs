import { createFingerprintEnv, CHROME_UA } from "../src/env.js";
import puppeteer from "puppeteer";

const CODE = `
(function(){
  var o = {};
  o.ftsFts = Function.prototype.toString.call(Function.prototype.toString);
  o.ftsFn = Function.prototype.toString.call(Function);
  o.ftsEval = Function.prototype.toString.call(eval);
  o.ftsObject = Function.prototype.toString.call(Object);
  o.ftsArray = Function.prototype.toString.call(Array);
  o.ftsPromise = Function.prototype.toString.call(Promise);
  try { o.ftsPermQuery = Function.prototype.toString.call(navigator.permissions.query); } catch(e){ o.ftsPermQuery = e.message }
  try { o.ftsGetContext = Function.prototype.toString.call(HTMLCanvasElement.prototype.getContext); } catch(e){ o.ftsGetContext = e.message }
  try { o.ftsPerfNow = Function.prototype.toString.call(performance.now); } catch(e){ o.ftsPerfNow = e.message }
  try { o.ftsError = Function.prototype.toString.call(Error); } catch(e){ o.ftsError = e.message }
  try { o.ftsDate = Function.prototype.toString.call(Date); } catch(e){ o.ftsDate = e.message }
  try { o.ftsMathRandom = Function.prototype.toString.call(Math.random); } catch(e){ o.ftsMathRandom = e.message }
  try { o.ftsSetTimeout = Function.prototype.toString.call(setTimeout); } catch(e){ o.ftsSetTimeout = e.message }
  try {
    var g = document.createElement('canvas').getContext('webgl');
    o.ftsGlGetParam = Function.prototype.toString.call(g.getParameter);
    o.ftsGlGetExt = Function.prototype.toString.call(g.getExtension);
    o.ftsGlRead = Function.prototype.toString.call(g.readPixels);
  } catch(e){ o.glErr = e.message }
  try {
    var x = document.createElement('canvas').getContext('2d');
    o.ftsGetImageData = Function.prototype.toString.call(x.getImageData);
    o.ftsFillRect = Function.prototype.toString.call(x.fillRect);
  } catch(e){ o.c2dErr = e.message }
  // sample: call toString on a few random own functions from botguard-like path
  try {
    var n = 0, bad = 0, samples = [];
    var names = Object.getOwnPropertyNames(window).slice(0, 80);
    for (var i = 0; i < names.length; i++) {
      try {
        var v = window[names[i]];
        if (typeof v === 'function') {
          n++;
          var s = Function.prototype.toString.call(v);
          if (s.indexOf('[native code]') < 0) {
            bad++;
            if (samples.length < 5) samples.push(names[i] + ':' + s.slice(0, 50));
          }
        }
      } catch(e) {}
    }
    o.winFnN = n; o.winFnBad = bad; o.winFnSamples = samples;
  } catch(e) {}
  return o;
})()
`;

const { window: w } = await createFingerprintEnv({});
const js = w.eval(CODE);
console.log("JSDOM", JSON.stringify(js, null, 2));

const b = await puppeteer.launch({
  headless: "new",
  args: ["--disable-blink-features=AutomationControlled"],
});
const p = await b.newPage();
await p.setUserAgent(CHROME_UA);
const ch = await p.evaluate(CODE);
console.log("CHROME", JSON.stringify(ch, null, 2));
await b.close();
