import { createFingerprintEnv, CHROME_UA } from "../src/env.js";
import puppeteer from "puppeteer";

const CODE = `() => {
  const d = Object.getOwnPropertyDescriptor(Function.prototype, "toString");
  const ed = Object.getOwnPropertyDescriptor(Error.prototype, "stack");
  const e = new Error("x");
  let stackDesc;
  try {
    stackDesc = Object.getOwnPropertyDescriptor(e, "stack");
  } catch {}
  return {
    fts: {
      writable: d?.writable,
      enumerable: d?.enumerable,
      configurable: d?.configurable,
      hasGet: !!d?.get,
      hasValue: typeof d?.value,
      valueName: d?.value?.name,
      valueLen: d?.value?.length,
      src: Function.prototype.toString.call(Function.prototype.toString),
    },
    errStackOwn: stackDesc
      ? {
          configurable: stackDesc.configurable,
          enumerable: stackDesc.enumerable,
          hasGet: !!stackDesc.get,
          hasValue: stackDesc.value !== undefined,
        }
      : null,
    errProtoStack: ed
      ? { configurable: ed.configurable, hasGet: !!ed.get }
      : null,
    errCtorSrc: Function.prototype.toString.call(Error),
    errName: Error.name,
    errLen: Error.length,
    // Proxy detection on Function
    fnIsProxy: (() => {
      try {
        return Function.toString().includes("Proxy");
      } catch {
        return "err";
      }
    })(),
    // classic integrity
    bindName: Function.prototype.bind.name,
    callName: Function.prototype.call.name,
    applyName: Function.prototype.apply.name,
    // Date
    dateSrc: Function.prototype.toString.call(Date),
    dateNowSrc: Function.prototype.toString.call(Date.now),
  };
}`;

const { window: w } = await createFingerprintEnv({});
const js = w.eval(`(${CODE})()`);
console.log("JSDOM", JSON.stringify(js, null, 2));

const b = await puppeteer.launch({
  headless: "new",
  args: ["--disable-blink-features=AutomationControlled"],
});
const p = await b.newPage();
await p.setUserAgent(CHROME_UA);
const ch = await p.evaluate(new Function(`return (${CODE})()`));
console.log("CHROME", JSON.stringify(ch, null, 2));
await b.close();
