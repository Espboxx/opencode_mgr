import { JSDOM } from "jsdom";
// bare jsdom Function identity
const dom = new JSDOM("<!doctype html><html><body></body></html>", {
  url: "https://accounts.google.com/",
  runScripts: "dangerously",
  pretendToBeVisual: true,
});
const w = dom.window;
const r = w.eval(`(function(){
  return {
    FnIsFn: Function === window.Function,
    fnInst: (function(){}).constructor === Function,
    fnCtorName: (function(){}).constructor.name,
    typeofProcess: typeof process,
    viaFn: (function(){ try { return typeof Function("return typeof process")(); } catch(e){ return "err:"+e.message } })(),
    viaCtor: (function(){ try { return typeof ({}).constructor.constructor("return typeof process")(); } catch(e){ return "err:"+e.message } })(),
    viaWinCtor: (function(){ try { return typeof window.constructor.constructor("return typeof process")(); } catch(e){ return "err:"+e.message } })(),
  };
})()`);
console.log("bare jsdom", JSON.stringify(r, null, 2));
