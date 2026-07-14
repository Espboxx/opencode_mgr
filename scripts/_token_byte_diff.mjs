/**
 * Same undici program: mint in jsdom vs Chrome page.botguard, binary-diff tokens,
 * and hook Date/perf/Math during both mints.
 */
import { readFileSync, writeFileSync } from "node:fs";
import puppeteer from "puppeteer";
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
} from "../src/botguardMint.js";
import {
  buildMi613eParams,
  assertMiAcceptsToken,
} from "../src/protocolLoginZero.js";
import {
  createFingerprintEnv,
  OPENAUTH,
  RPC,
  CHROME_UA,
} from "../src/env.js";
import { parseAccounts } from "../src/accountParser.js";

const S = "C:/Users/93715/AppData/Local/Temp/grok-goal-01f64fa3363a/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
installProxy(resolveProxy());

async function mi(jar, pageUrl, wiz, token) {
  const miParams = buildMi613eParams({
    email: acc.email,
    bgToken: token,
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
  const text = await miRes.text();
  return { ...assertMiAcceptsToken(text), status: miRes.status };
}

function decode(tok) {
  if (!tok || tok[0] !== "!") return null;
  let b = tok.slice(1).replace(/-/g, "+").replace(/_/g, "/");
  while (b.length % 4) b += "=";
  try {
    return Buffer.from(b, "base64");
  } catch {
    return null;
  }
}

// Session
const jar = new CookieJar();
const authUrl = OPENAUTH.authorizeBase + "bd" + Math.random().toString(36).slice(2);
let r = await jarFetch(jar, authUrl);
r = await jarFetch(jar, OPENAUTH.googleAuthorize, { referer: authUrl });
let loc = absUrl(OPENAUTH.googleAuthorize, r.headers.get("location"));
r = await jarFetch(jar, loc);
loc = absUrl(loc, r.headers.get("location"));
let pageUrl = loc;
while (loc && r.status >= 300 && r.status < 400) {
  pageUrl = loc;
  r = await jarFetch(jar, loc);
  const n = absUrl(loc, r.headers.get("location"));
  if (!n) break;
  loc = n;
}
const html = await r.text();
pageUrl = loc || pageUrl;
const pack = extractBotguardPack(html);
const wiz = extractWizContext(html, pageUrl);

// --- jsdom mint with hooks ---
const shell = html.replace(
  /<script\b([^>]*)\bsrc\s*=\s*(["'])[^"']*\2([^>]*)>\s*<\/script>/gi,
  ""
);
const { window: w } = await createFingerprintEnv({
  url: pageUrl,
  html: shell,
  userAgent: CHROME_UA,
});
for (const part of (jar.header(pageUrl) || "").split(";")) {
  const t = part.trim();
  if (t) try { w.document.cookie = t + "; path=/"; } catch {}
}

const jCounts = { DateNow: 0, perfNow: 0, MathRandom: 0, Error: 0 };
const OD = w.Date.now.bind(w.Date);
w.Date.now = function now() {
  jCounts.DateNow++;
  return OD();
};
const OP = w.performance.now.bind(w.performance);
w.performance.now = function now() {
  jCounts.perfNow++;
  return OP();
};
const OR = w.Math.random.bind(w.Math);
w.Math.random = function random() {
  jCounts.MathRandom++;
  return OR();
};

let id = w.document.querySelector("#identifierId");
if (!id) {
  id = w.document.createElement("input");
  id.id = "identifierId";
  w.document.body.appendChild(id);
}
id.value = acc.email;
id.setAttribute("data-initial-value", acc.email);

w.eval(pack.interpreter);
const bg = w.botguard;
const emptyFns = [() => {}, () => {}, () => {}, () => {}];
const jsTok = await new Promise((resolve) => {
  const t = setTimeout(() => resolve(null), 16000);
  let snap = null;
  bg.a(
    pack.program,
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
  }, 4000);
});

// --- chrome mint same program ---
const browser = await puppeteer.launch({
  headless: "new",
  args: [
    "--disable-blink-features=AutomationControlled",
    "--proxy-server=http://127.0.0.1:7897",
  ],
});
const page = await browser.newPage();
await page.setUserAgent(CHROME_UA);
const cAuth = OPENAUTH.authorizeBase + "bd" + Math.random().toString(36).slice(2);
await page.goto(cAuth, { waitUntil: "networkidle2", timeout: 60000 });
const gl = await page.waitForSelector('a[href*="/google/authorize"]', {
  timeout: 10000,
});
await Promise.all([
  page
    .waitForNavigation({ waitUntil: "domcontentloaded", timeout: 60000 })
    .catch(() => {}),
  gl.click(),
]);
await page.waitForSelector("#identifierId", { timeout: 30000 });
await page.waitForFunction(() => window.botguard?.a, { timeout: 30000 });
await page.click("#identifierId", { clickCount: 3 });
await page.keyboard.press("Backspace");
await page.type("#identifierId", acc.email, { delay: 12 });
await new Promise((r) => setTimeout(r, 500));

const chromeRes = await page.evaluate(
  async (program, email) => {
    const counts = { DateNow: 0, perfNow: 0, MathRandom: 0 };
    const OD = Date.now;
    Date.now = function () {
      counts.DateNow++;
      return OD();
    };
    const OP = performance.now.bind(performance);
    performance.now = function () {
      counts.perfNow++;
      return OP();
    };
    const OR = Math.random;
    Math.random = function () {
      counts.MathRandom++;
      return OR();
    };
    const el = document.querySelector("#identifierId");
    if (el) {
      el.value = email;
      el.setAttribute("data-initial-value", email);
    }
    const emptyFns = [() => {}, () => {}, () => {}, () => {}];
    const token = await new Promise((resolve) => {
      const t = setTimeout(() => resolve(null), 16000);
      let snap = null;
      // Use PAGE program from undici (passed in) OR page's natural
      window.botguard.a(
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
          snap(
            (tok) => {
              clearTimeout(t);
              resolve(String(tok));
            },
            [null, null, null, null]
          );
        } else {
          clearTimeout(t);
          resolve(null);
        }
      }, 4000);
    });
    Date.now = OD;
    performance.now = OP;
    Math.random = OR;
    return {
      token,
      counts,
      env: {
        hw: navigator.hardwareConcurrency,
        dpr: devicePixelRatio,
        outer: [outerWidth, outerHeight, innerWidth, innerHeight],
        langs: [...navigator.languages],
        isSecure: isSecureContext,
      },
    };
  },
  pack.program,
  acc.email
);
await browser.close();

const jsBuf = decode(jsTok);
const chBuf = decode(chromeRes.token);
let divergeAt = -1;
let shared = 0;
if (jsBuf && chBuf) {
  const n = Math.min(jsBuf.length, chBuf.length);
  for (let i = 0; i < n; i++) {
    if (jsBuf[i] === chBuf[i]) shared++;
    else if (divergeAt < 0) divergeAt = i;
  }
}

const jsMi = jsTok?.startsWith("!")
  ? await mi(jar, pageUrl, wiz, jsTok)
  : { err: "no js" };
const chMi = chromeRes.token?.startsWith("!")
  ? await mi(jar, pageUrl, wiz, chromeRes.token)
  : { err: "no ch" };

const out = {
  programLen: pack.program.length,
  programHead: pack.program.slice(0, 24),
  jsdom: {
    len: jsTok?.length,
    head: jsTok?.slice(0, 40),
    counts: jCounts,
    mi: jsMi,
    bytes: jsBuf?.length,
    headHex: jsBuf?.subarray(0, 24).toString("hex"),
  },
  chrome: {
    len: chromeRes.token?.length,
    head: chromeRes.token?.slice(0, 40),
    counts: chromeRes.counts,
    env: chromeRes.env,
    mi: chMi,
    bytes: chBuf?.length,
    headHex: chBuf?.subarray(0, 24).toString("hex"),
  },
  binary: {
    divergeAt,
    sharedPrefixBytes: divergeAt < 0 ? shared : divergeAt,
    sharedTotalEqual: shared,
    jsLen: jsBuf?.length,
    chLen: chBuf?.length,
  },
};
writeFileSync(S + "/token_byte_diff.json", JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
