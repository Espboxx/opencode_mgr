import { createFingerprintEnv } from "../src/env.js";

const { window: w } = await createFingerprintEnv({});
const checks = w.eval(`
(function(){
  var o = {};
  try { o.winToString = Object.prototype.toString.call(window); } catch(e){ o.winToString=e.message }
  try { o.docToString = Object.prototype.toString.call(document); } catch(e){ o.docToString=e.message }
  try { o.navToString = Object.prototype.toString.call(navigator); } catch(e){ o.navToString=e.message }
  try { o.locToString = Object.prototype.toString.call(location); } catch(e){ o.locToString=e.message }
  try { o.htmlToString = Object.prototype.toString.call(document.documentElement); } catch(e){ o.htmlToString=e.message }
  try { o.eventToString = Object.prototype.toString.call(new Event('x')); } catch(e){ o.eventToString=e.message }
  try { o.errName = Error.name; o.errStack = String(new Error('x').stack).slice(0,220); } catch(e){}
  try { o.ownUnder = Object.getOwnPropertyNames(window).filter(function(k){return k[0]==='_'||k.indexOf('jsdom')>=0||k.indexOf('impl')>=0}).slice(0,20); } catch(e){}
  try { o.symbolKeys = Object.getOwnPropertySymbols(document).map(String).slice(0,10); } catch(e){}
  try {
    var c = document.createElement('canvas');
    o.canvasToString = Object.prototype.toString.call(c);
    o.canvasCtor = c.constructor.name;
    o.canvasCtorSrc = Function.prototype.toString.call(c.constructor).slice(0,80);
  } catch(e){}
  try {
    var x = document.createElement('canvas').getContext('2d');
    o.ctx2dToString = Object.prototype.toString.call(x);
    o.ctx2dCtor = x && x.constructor && x.constructor.name;
    o.ctx2dSrc = x && Function.prototype.toString.call(x.getImageData||function(){}).slice(0,60);
  } catch(e){ o.ctx2dErr = e.message }
  try {
    var g = document.createElement('canvas').getContext('webgl');
    o.glToString = Object.prototype.toString.call(g);
    o.glCtor = g && g.constructor && g.constructor.name;
    o.glHasGetParam = g && typeof g.getParameter;
    o.glUnmasked = (function(){
      if (!g) return null;
      var e = g.getExtension('WEBGL_debug_renderer_info');
      return e ? g.getParameter(0x9246) : null;
    })();
  } catch(e){ o.glErr = e.message }
  try { o.DOMExceptionSrc = Function.prototype.toString.call(DOMException).slice(0,60); } catch(e){}
  try { o.isSecureContext = window.isSecureContext; o.origin = location.origin; } catch(e){}
  try {
    // classic sandbox probes
    o.evalProcess = (0,eval)('typeof process');
    o.indirectEvalThis = (0,eval)('this === window');
  } catch(e){ o.evalErr = e.message }
  try {
    o.iframe = (function(){
      var f = document.createElement('iframe');
      document.body.appendChild(f);
      var iw = f.contentWindow;
      return {
        has: !!iw,
        process: iw ? (typeof iw.process) : null,
        fnProcess: iw ? iw.Function('return typeof process')() : null,
        chrome: iw ? typeof iw.chrome : null,
      };
    })();
  } catch(e){ o.iframeErr = e.message }
  return o;
})()
`);
console.log(JSON.stringify(checks, null, 2));
