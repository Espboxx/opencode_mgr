/**
 * In real Chrome: mint after poisoning individual host signals to find
 * which single flip turns TL → gf.uicd. Maps residual for jsdom parity.
 */
import { readFileSync, writeFileSync } from "node:fs";
import puppeteer from "puppeteer";
import {
  CookieJar,
  resolveProxy,
  installProxy,
  batchUrl,
  batchBody,
  googleBatch,
} from "../src/httpJar.js";
import { extractWizContext } from "../src/botguardMint.js";
import {
  buildMi613eParams,
  assertMiAcceptsToken,
} from "../src/protocolLoginZero.js";
import { CHROME_UA, OPENAUTH, RPC } from "../src/env.js";
import { parseAccounts } from "../src/accountParser.js";

const SCRATCH =
  "C:/Users/93715/AppData/Local/Temp/grok-goal-67a1457cd9bc/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
installProxy(resolveProxy());

const POISONS = {
  none: null,
  webdriver_true: () => {
    Object.defineProperty(navigator, "webdriver", { get: () => true });
  },
  hw_8: () => {
    Object.defineProperty(navigator, "hardwareConcurrency", { get: () => 8 });
  },
  maxTouch_0: () => {
    Object.defineProperty(navigator, "maxTouchPoints", { get: () => 0 });
  },
  languages_multi: () => {
    Object.defineProperty(navigator, "languages", {
      get: () => ["zh-CN", "zh", "en-US", "en"],
    });
  },
  process_leak: () => {
    window.process = { type: "renderer", versions: { node: "22.0.0" } };
  },
  canvas_zero: () => {
    const p = HTMLCanvasElement.prototype;
    const o = p.toDataURL;
    p.toDataURL = function () {
      return "data:image/png;base64,iVBORw0KGgo=";
    };
  },
  gl_null: () => {
    const o = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (t, ...r) {
      if (String(t).includes("webgl")) return null;
      return o.call(this, t, ...r);
    };
  },
  gl_read_zero: () => {
    const o = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (t, ...r) {
      const gl = o.call(this, t, ...r);
      if (gl && String(t).includes("webgl") && !gl.__p) {
        gl.__p = true;
        const rp = gl.readPixels.bind(gl);
        gl.readPixels = function (...a) {
          rp(...a);
          const pix = a[a.length - 1];
          if (pix && pix.length) for (let i = 0; i < pix.length; i++) pix[i] = 0;
        };
      }
      return gl;
    };
  },
  isTrusted_false: () => {
    const o = EventTarget.prototype.dispatchEvent;
    EventTarget.prototype.dispatchEvent = function (ev) {
      try {
        Object.defineProperty(ev, "isTrusted", { get: () => false });
      } catch {}
      return o.call(this, ev);
    };
  },
  error_node_stack: () => {
    const Orig = Error;
    function Wrapped(...a) {
      const e = Reflect.construct(Orig, a, new.target || Wrapped);
      e.stack =
        "Error: x\n    at Object.<anonymous> (file:///D:/code/opencodego_mgr/src/env.js:1:1)";
      return e;
    }
    Wrapped.prototype = Orig.prototype;
    window.Error = Wrapped;
  },
  fts_leaky: () => {
    const o = Function.prototype.toString;
    Function.prototype.toString = function () {
      if (this === HTMLCanvasElement.prototype.getContext)
        return "function getContext() { /* jsdom leak */ }";
      return o.call(this);
    };
  },
  no_chrome: () => {
    delete window.chrome;
  },
  audio_null: () => {
    window.OfflineAudioContext = undefined;
    window.webkitOfflineAudioContext = undefined;
    window.AudioContext = undefined;
  },
};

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

const authUrl = OPENAUTH.authorizeBase + "pm" + Math.random().toString(36).slice(2);
await page.goto(authUrl, { waitUntil: "networkidle2", timeout: 60000 });
const gl = await page.waitForSelector('a[href*="/google/authorize"]', { timeout: 10000 });
await Promise.all([
  page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: 60000 }).catch(() => {}),
  gl.click(),
]);
await page.waitForSelector("#identifierId", { visible: true, timeout: 30000 });
await page.waitForFunction(
  () => window.botguard && typeof window.botguard.a === "function",
  { timeout: 30000 }
);
await new Promise((r) => setTimeout(r, 1200));

const pageUrl = page.url();
const html = await page.content();
const wiz = extractWizContext(html, pageUrl);
const jar = new CookieJar();
const cookies = await page.cookies();
for (const c of cookies) {
  jar.setRaw(
    `${c.name}=${c.value}; Domain=${c.domain}; Path=${c.path || "/"}`,
    (c.domain || "accounts.google.com").replace(/^\./, "")
  );
}

const results = [];
const order = [
  "none",
  "webdriver_true",
  "hw_8",
  "maxTouch_0",
  "languages_multi",
  "process_leak",
  "canvas_zero",
  "gl_null",
  "gl_read_zero",
  "isTrusted_false",
  "error_node_stack",
  "fts_leaky",
  "no_chrome",
  "audio_null",
];

for (const name of order) {
  try {
    // reload identifier to reset botguard state when possible is heavy —
    // remint on same page with poison applied
    if (POISONS[name]) {
      await page.evaluate(POISONS[name]);
    }
    await page.click("#identifierId", { clickCount: 3 });
    await page.keyboard.press("Backspace");
    await page.type("#identifierId", acc.email, { delay: 10 });
    await new Promise((r) => setTimeout(r, 600));

    const mint = await page.evaluate(async () => {
      const html = document.documentElement.innerHTML;
      const start = html.indexOf("key: 'ds:4'");
      const chunk = html.slice(start, start + 250000);
      const dataPart = chunk.slice(chunk.indexOf("data:") + 5);
      const data = new Function(
        "return (" + dataPart.slice(0, dataPart.indexOf(", sideChannel")) + ")"
      )();
      const program = data[4][4];
      const bg = window.botguard;
      const emptyFns = [() => {}, () => {}, () => {}, () => {}];
      const token = await new Promise((resolve) => {
        const t = setTimeout(() => resolve(null), 14000);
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
              resolve(tok);
            }, [null, null, null, null]);
          }
        }, 2500);
      });
      return {
        token: token || null,
        bang: !!(token && String(token).startsWith("!") && token.length > 800),
        len: token ? String(token).length : 0,
      };
    });

    let accept = {
      TL: false,
      uicd: null,
      firstAuth: false,
      pwd: false,
      tlValue: null,
    };
    if (mint.bang) {
      const miParams = buildMi613eParams({
        email: acc.email,
        bgToken: mint.token,
        wiz,
      });
      const miUrl = batchUrl({
        rpcids: RPC.email,
        sourcePath: RPC.sourceIdentifier,
        fSid: wiz.fSid,
        bl: wiz.bl,
        dsh: wiz.dsh,
        hl: "zh-CN",
      });
      const miBody = batchBody(RPC.email, miParams, wiz.at);
      const miRes = await googleBatch(jar, {
        url: miUrl,
        dsh: wiz.dsh,
        body: miBody,
        referer: pageUrl,
      });
      const miText = await miRes.text();
      accept = assertMiAcceptsToken(miText);
    }
    const row = { name, ...mint, token: undefined, ...accept };
    results.push(row);
    console.log(JSON.stringify(row));
  } catch (e) {
    results.push({ name, err: e.message });
    console.log(JSON.stringify({ name, err: e.message }));
  }
}

await browser.close();
writeFileSync(SCRATCH + "/chrome_poison_matrix.json", JSON.stringify(results, null, 2));
console.log("wrote", results.length);
