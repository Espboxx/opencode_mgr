/**
 * Same program, Chrome VM vs jsdom mint — dump tokens and env probe results.
 */
import puppeteer from "puppeteer";
import { writeFileSync, readFileSync } from "node:fs";
import {
  CHROME_UA,
  createFingerprintEnv,
  OPENAUTH,
} from "../src/env.js";
import { extractBotguardPack } from "../src/botguardMint.js";

const SCRATCH = "C:/Users/93715/AppData/Local/Temp/grok-goal-67a1457cd9bc/implementer";

const browser = await puppeteer.launch({
  headless: "new",
  args: [
    "--disable-blink-features=AutomationControlled",
    "--proxy-server=http://127.0.0.1:7897",
  ],
});
const page = await browser.newPage();
await page.setUserAgent(CHROME_UA);
await page.evaluateOnNewDocument(() => {
  Object.defineProperty(navigator, "webdriver", { get: () => undefined });
});

const authUrl = OPENAUTH.authorizeBase + "dj" + Math.random().toString(36).slice(2);
await page.goto(authUrl, { waitUntil: "networkidle2", timeout: 60000 });
const gl = await page.waitForSelector('a[href*="/google/authorize"]', { timeout: 8000 });
await Promise.all([
  page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: 60000 }).catch(() => {}),
  gl.click(),
]);
await page.waitForSelector("#identifierId", { visible: true, timeout: 30000 });
await new Promise((r) => setTimeout(r, 2000));

const chromeProbe = await page.evaluate(async () => {
  const html = document.documentElement.innerHTML;
  const start = html.indexOf("key: 'ds:4'");
  const chunk = html.slice(start, start + 250000);
  const dataPart = chunk.slice(chunk.indexOf("data:") + 5);
  const data = new Function("return (" + dataPart.slice(0, dataPart.indexOf(", sideChannel")) + ")")();
  const program = data[4][4];
  const bg = window.botguard;

  // env probes BotGuard often uses
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 256;
  const gl = c.getContext("webgl") || c.getContext("experimental-webgl");
  const glInfo = gl
    ? {
        vendor: gl.getParameter(gl.VENDOR),
        renderer: gl.getParameter(gl.RENDERER),
        unmaskedV: gl.getParameter(0x9245),
        unmaskedR: gl.getParameter(0x9246),
        exts: (gl.getSupportedExtensions() || []).length,
      }
    : null;
  const ctx2d = c.getContext("2d");
  if (ctx2d) {
    ctx2d.textBaseline = "top";
    ctx2d.font = "14px Arial";
    ctx2d.fillText("BotGuard", 2, 2);
  }
  const canvasData = c.toDataURL().slice(0, 80);
  const canvasLen = c.toDataURL().length;

  const emptyFns = [() => {}, () => {}, () => {}, () => {}];
  const token = await new Promise((resolve) => {
    const t = setTimeout(() => resolve(null), 15000);
    let snap = null;
    bg.a(
      program,
      (s) => {
        snap = s;
      },
      true,
      undefined,
      () => {},
      [[], []],
      "",
      false,
      emptyFns
    );
    setTimeout(() => {
      if (typeof snap === "function") {
        snap((tok) => {
          clearTimeout(t);
          resolve(String(tok));
        }, [null, null, null, null]);
      } else clearTimeout(t), resolve(null);
    }, 3000);
  });

  return {
    program,
    programLen: program.length,
    token,
    tokenLen: token?.length,
    glInfo,
    canvasData,
    canvasLen,
    ua: navigator.userAgent,
    webdriver: navigator.webdriver,
    languages: navigator.languages,
    platform: navigator.platform,
    hw: navigator.hardwareConcurrency,
    deviceMemory: navigator.deviceMemory,
    plugins: navigator.plugins?.length,
    chrome: !!window.chrome,
    process: typeof process,
    ErrorStack: new Error().stack?.split("\n").slice(0, 5),
    toStringCanvas: HTMLCanvasElement.prototype.getContext.toString().slice(0, 80),
  };
});

console.log("chrome token", chromeProbe.tokenLen, chromeProbe.token?.slice(0, 50));
console.log("chrome gl", chromeProbe.glInfo);
console.log("chrome canvasLen", chromeProbe.canvasLen);

const pack = extractBotguardPack(await page.content());
// use chrome's program
const prog = chromeProbe.program;
const pageUrl = page.url();
await browser.close();

const { window } = await createFingerprintEnv({ url: pageUrl, userAgent: CHROME_UA });
window.eval(pack.interpreter);
const bg = window.botguard;

const jsdomProbe = {};
const cJ = window.document.createElement("canvas");
cJ.width = 256;
cJ.height = 256;
const glJ = cJ.getContext("webgl") || cJ.getContext("experimental-webgl");
jsdomProbe.glInfo = glJ
  ? {
      vendor: glJ.getParameter(0x1f00),
      renderer: glJ.getParameter(0x1f01),
      unmaskedV: glJ.getParameter(0x9245),
      unmaskedR: glJ.getParameter(0x9246),
      exts: (glJ.getSupportedExtensions() || []).length,
      getParameterType: typeof glJ.getParameter,
    }
  : null;
const ctx2dJ = cJ.getContext("2d");
if (ctx2dJ) {
  ctx2dJ.textBaseline = "top";
  ctx2dJ.font = "14px Arial";
  ctx2dJ.fillText("BotGuard", 2, 2);
}
jsdomProbe.canvasData = cJ.toDataURL().slice(0, 80);
jsdomProbe.canvasLen = cJ.toDataURL().length;
jsdomProbe.ua = window.navigator.userAgent;
jsdomProbe.webdriver = window.navigator.webdriver;
jsdomProbe.languages = window.navigator.languages;
jsdomProbe.platform = window.navigator.platform;
jsdomProbe.hw = window.navigator.hardwareConcurrency;
jsdomProbe.deviceMemory = window.navigator.deviceMemory;
jsdomProbe.plugins = window.navigator.plugins?.length;
jsdomProbe.chrome = !!window.chrome;
jsdomProbe.process = typeof process;
jsdomProbe.ErrorStack = new Error().stack?.split("\n").slice(0, 5);
jsdomProbe.toStringCanvas = window.HTMLCanvasElement.prototype.getContext.toString().slice(0, 80);

const emptyFns = [() => {}, () => {}, () => {}, () => {}];
const jsTok = await new Promise((resolve) => {
  const t = setTimeout(() => resolve(null), 15000);
  let snap = null;
  bg.a(
    prog,
    (s) => {
      snap = s;
    },
    true,
    undefined,
    () => {},
    [[], []],
    "",
    false,
    emptyFns
  );
  setTimeout(() => {
    if (typeof snap === "function") {
      snap((tok) => {
        clearTimeout(t);
        resolve(String(tok));
      }, [null, null, null, null]);
    } else {
      clearTimeout(t);
      resolve(null);
    }
  }, 3000);
});
jsdomProbe.token = jsTok;
jsdomProbe.tokenLen = jsTok?.length;

console.log("jsdom token", jsdomProbe.tokenLen, jsTok?.slice(0, 50));
console.log("jsdom gl", jsdomProbe.glInfo);
console.log("jsdom canvasLen", jsdomProbe.canvasLen);
console.log("canvas data equal?", chromeProbe.canvasData === jsdomProbe.canvasData);
console.log("chrome process", chromeProbe.process, "jsdom process", jsdomProbe.process);
console.log("chrome stack0", chromeProbe.ErrorStack?.[0]);
console.log("jsdom stack0", jsdomProbe.ErrorStack?.[0]);

writeFileSync(
  SCRATCH + "/diff_chrome_jsdom.json",
  JSON.stringify(
    {
      chrome: { ...chromeProbe, program: undefined, token: chromeProbe.token?.slice(0, 100) },
      jsdom: { ...jsdomProbe, token: jsTok?.slice(0, 100) },
      tokenLens: { chrome: chromeProbe.tokenLen, jsdom: jsdomProbe.tokenLen },
    },
    null,
    2
  )
);

if (chromeProbe.token && jsTok) {
  writeFileSync(SCRATCH + "/tok_chrome.txt", chromeProbe.token);
  writeFileSync(SCRATCH + "/tok_jsdom.txt", jsTok);
  // common prefix
  let i = 0;
  while (i < chromeProbe.token.length && i < jsTok.length && chromeProbe.token[i] === jsTok[i]) i++;
  console.log("common prefix", i);
}
