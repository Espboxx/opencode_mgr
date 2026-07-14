/**
 * Same-session program: Chrome mint vs jsdom mint → token byte structure diff.
 * Also try jsdom mint with various env kill-switches to see what changes token.
 */
import puppeteer from "puppeteer";
import { readFileSync, writeFileSync } from "node:fs";
import {
  CookieJar,
  resolveProxy,
  installProxy,
  jarFetch,
  absUrl,
  batchUrl,
  batchBody,
  googleBatch,
} from "../src/httpJar.js";
import {
  extractBotguardPack,
  extractWizContext,
  mintBotguardToken,
} from "../src/botguardMint.js";
import {
  buildMi613eParams,
  parseWrbFr,
  extractTL,
  extractTLFromText,
} from "../src/protocolLoginZero.js";
import {
  OPENAUTH,
  RPC,
  CHROME_UA,
  createFingerprintEnv,
  applyChromeFingerprint,
} from "../src/env.js";
import { parseAccounts } from "../src/accountParser.js";

const SCRATCH =
  "C:/Users/93715/AppData/Local/Temp/grok-goal-67a1457cd9bc/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
installProxy(resolveProxy());

function b64urlParts(tok) {
  if (!tok || tok[0] !== "!") return null;
  const body = tok.slice(1);
  // split on known separators if any
  return {
    len: tok.length,
    head16: tok.slice(0, 16),
    mid: tok.slice(40, 80),
    // find AAABlSAAAA or similar markers
    markers: [...tok.matchAll(/AAAA[A-Za-z0-9_-]{4,12}/g)].map((m) => m[0]),
    hasFNL: tok.includes("FNL"),
  };
}

// Open chrome, get program + mint
const browser = await puppeteer.launch({
  headless: "new",
  args: [
    "--disable-blink-features=AutomationControlled",
    "--proxy-server=http://127.0.0.1:7897",
  ],
});
const page = await browser.newPage();
await page.setUserAgent(CHROME_UA);
const authUrl = OPENAUTH.authorizeBase + "ts" + Math.random().toString(36).slice(2);
await page.goto(authUrl, { waitUntil: "networkidle2", timeout: 60000 });
const gl = await page.waitForSelector('a[href*="/google/authorize"]', { timeout: 8000 });
await Promise.all([
  page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: 60000 }).catch(() => {}),
  gl.click(),
]);
await page.waitForSelector("#identifierId", { visible: true, timeout: 30000 });
await page.type("#identifierId", acc.email, { delay: 12 });
await new Promise((r) => setTimeout(r, 1000));

const chromeData = await page.evaluate(async (email) => {
  const html = document.documentElement.innerHTML;
  const start = html.indexOf("key: 'ds:4'");
  const chunk = html.slice(start, start + 250000);
  const dataPart = chunk.slice(chunk.indexOf("data:") + 5);
  const data = new Function(
    "return (" + dataPart.slice(0, dataPart.indexOf(", sideChannel")) + ")"
  )();
  const pack = data[4];
  const program = pack[4];
  const interpreter = pack[1]?.[5];
  const bg = window.botguard;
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
      } else {
        clearTimeout(t);
        resolve(null);
      }
    }, 2800);
  });
  // env snapshot at mint
  const c = document.createElement("canvas");
  const glctx = c.getContext("webgl");
  const ext = glctx?.getExtension("WEBGL_debug_renderer_info");
  return {
    token,
    program,
    programLen: program.length,
    programHead: program.slice(0, 40),
    interpreterLen: typeof interpreter === "string" ? interpreter.length : 0,
    env: {
      ua: navigator.userAgent,
      hw: navigator.hardwareConcurrency,
      languages: [...navigator.languages],
      unmasked: glctx ? glctx.getParameter(0x9246) : null,
      ext: !!ext,
      webdriver: navigator.webdriver,
      chrome: Object.keys(window.chrome || {}),
      process: typeof process,
      outer: [outerWidth, outerHeight, innerWidth, innerHeight],
      screen: [screen.width, screen.height],
      cookie: document.cookie.slice(0, 80),
      value: document.querySelector("#identifierId")?.value,
      dataInitial: document
        .querySelector("#identifierId")
        ?.getAttribute("data-initial-value"),
    },
  };
}, acc.email);

const html = await page.content();
const pageUrl = page.url();
const cookies = await page.cookies("https://accounts.google.com");
await browser.close();

// jsdom mint with SAME program from chrome page html
const pack = extractBotguardPack(html);
pack.pageUrl = pageUrl;
pack.email = acc.email;
pack.html = html;
// force same program
pack.program = chromeData.program;

const mintJ = await mintBotguardToken(pack);

// Also mint with chrome program in fresh env without typing (control)
const { window: w2 } = await createFingerprintEnv({ url: pageUrl, userAgent: CHROME_UA });
const el = w2.document.createElement("input");
el.id = "identifierId";
el.value = acc.email;
el.setAttribute("data-initial-value", acc.email);
w2.document.body.appendChild(el);
w2.eval(pack.interpreter);
const bg2 = w2.botguard;
const emptyFns = [() => {}, () => {}, () => {}, () => {}];
const tokQuick = await new Promise((resolve) => {
  const t = setTimeout(() => resolve(null), 15000);
  let snap = null;
  bg2.a(
    chromeData.program,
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
  }, 2800);
});

// env snapshot jsdom
const { window: w3 } = await createFingerprintEnv({ url: pageUrl });
const c3 = w3.document.createElement("canvas");
const gl3 = c3.getContext("webgl");
const jsdomEnv = {
  ua: w3.navigator.userAgent,
  hw: w3.navigator.hardwareConcurrency,
  languages: [...w3.navigator.languages],
  unmasked: gl3?.getParameter(0x9246) || null,
  webdriver: w3.navigator.webdriver,
  chrome: Object.keys(w3.chrome || {}),
  process: w3.eval("typeof process"),
  outer: [w3.outerWidth, w3.outerHeight, w3.innerWidth, w3.innerHeight],
  screen: [w3.screen.width, w3.screen.height],
  eventTrusted: (() => {
    let t;
    const el = w3.document.createElement("input");
    w3.document.body.appendChild(el);
    el.addEventListener("input", (e) => {
      t = e.isTrusted;
    });
    el.dispatchEvent(new w3.Event("input", { bubbles: true }));
    return t;
  })(),
  onTrusted: (() => {
    let t;
    const el = w3.document.createElement("input");
    w3.document.body.appendChild(el);
    el.oninput = (e) => {
      t = e.isTrusted;
    };
    el.dispatchEvent(new w3.Event("input", { bubbles: true }));
    return t;
  })(),
  EventToString: w3.Event.toString().slice(0, 40),
};

// token LCS / common substrings of length 32
function sharedGrams(a, b, n = 24) {
  if (!a || !b) return 0;
  const set = new Set();
  for (let i = 0; i <= a.length - n; i++) set.add(a.slice(i, i + n));
  let hits = 0;
  for (let i = 0; i <= b.length - n; i++) if (set.has(b.slice(i, i + n))) hits++;
  return hits;
}

const ct = chromeData.token;
const jt = mintJ.token;
const out = {
  chrome: b64urlParts(ct),
  jsdomMint: b64urlParts(jt),
  jsdomQuick: b64urlParts(tokQuick),
  shared24: sharedGrams(ct, jt, 24),
  shared48: sharedGrams(ct, jt, 48),
  chromeEnv: chromeData.env,
  jsdomEnv,
  programMatch: pack.program === chromeData.program,
  programLen: chromeData.programLen,
  // first divergence index
  divergeAt: (() => {
    if (!ct || !jt) return -1;
    let i = 0;
    while (i < ct.length && i < jt.length && ct[i] === jt[i]) i++;
    return i;
  })(),
  chromeHead: ct?.slice(0, 80),
  jsdomHead: jt?.slice(0, 80),
};

writeFileSync(SCRATCH + "/token_structure_diff.json", JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
process.exit(0);
