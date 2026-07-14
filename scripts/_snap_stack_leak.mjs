/**
 * During first asyncSnap: capture Error.stack / new Error() messages.
 * Host path leaks in stack poison BotGuard body digest.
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
  createFingerprintEnv,
  CHROME_UA,
  OPENAUTH,
  RPC,
} from "../src/env.js";
import {
  assertMiAcceptsToken,
  buildMi613eParams,
} from "../src/protocolLoginZero.js";
import { parseAccounts } from "../src/accountParser.js";

const S =
  process.env.OPENCODE_SCRATCH ||
  "C:/Users/93715/AppData/Local/Temp/grok-goal-449fced5b757/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
installProxy(resolveProxy());
process.env.OPENCODE_BSC_LOAD_MS = "140";
process.env.OPENCODE_BLOCK_MID_IFRAME = "1";
process.env.OPENCODE_MINT_LAYOUT_EMIT = "0";
process.env.OPENCODE_MINT_HOST_PAD = "0";

function r52(tok) {
  if (!tok?.startsWith("!")) return null;
  let b = tok.slice(1).replace(/-/g, "+").replace(/_/g, "/");
  while (b.length % 4) b += "=";
  const buf = Buffer.from(b, "base64");
  for (let i = 85; i < 140 && i < buf.length - 8; i++) {
    if (buf[i] !== 0x52) continue;
    const next = buf.readUInt32BE(i + 1);
    if (next <= 0 || next > 4000) continue;
    return {
      prev: buf.readUInt32BE(i - 4),
      next,
      bodyLen: Math.max(0, next - 6),
      marker: buf.subarray(i + 5, i + 11).toString("hex"),
      AAAA: tok.includes("AAAA"),
      len: tok.length,
    };
  }
  return null;
}

async function mi(jar, tok, wiz, pageUrl) {
  if (!tok?.startsWith("!")) return { err: "no bang" };
  const p = buildMi613eParams({ email: acc.email, bgToken: tok, wiz });
  const url = batchUrl({
    rpcids: RPC.email,
    sourcePath: RPC.sourceIdentifier,
    fSid: wiz.fSid,
    bl: wiz.bl,
    dsh: wiz.dsh,
    hl: "zh-CN",
  });
  const body = batchBody(RPC.email, p, wiz.at);
  const res = await googleBatch(jar, {
    url,
    dsh: wiz.dsh,
    body,
    referer: pageUrl,
  });
  return { status: res.status, ...assertMiAcceptsToken(await res.text()) };
}

const jar = new CookieJar();
const auth =
  OPENAUTH.authorizeBase + "sk" + Math.random().toString(36).slice(2);
let r = await jarFetch(jar, auth);
r = await jarFetch(jar, OPENAUTH.googleAuthorize, { referer: auth });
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

// chrome stacks during snap
const browser = await puppeteer.launch({
  headless: "new",
  args: [
    "--disable-blink-features=AutomationControlled",
    "--proxy-server=http://127.0.0.1:7897",
  ],
});
let chromeOut = null;
try {
  const page = await browser.newPage();
  await page.setUserAgent(CHROME_UA);
  await page.setViewport({ width: 1525, height: 904, deviceScaleFactor: 1.5 });
  const aurl =
    OPENAUTH.authorizeBase + "skc" + Math.random().toString(36).slice(2);
  await page.goto(aurl, { waitUntil: "networkidle2", timeout: 90000 });
  await page.waitForSelector('a[href*="/google/authorize"]', {
    timeout: 15000,
  });
  await Promise.all([
    page
      .waitForNavigation({ waitUntil: "domcontentloaded", timeout: 90000 })
      .catch(() => {}),
    page.click('a[href*="/google/authorize"]'),
  ]);
  await page.waitForSelector("#identifierId", { timeout: 60000 });
  for (let i = 0; i < 50; i++) {
    if (await page.evaluate(() => !!(window.botguard && window.botguard.a)))
      break;
    await new Promise((res) => setTimeout(res, 300));
  }

  chromeOut = await page.evaluate(
    async (interp, program, email) => {
      const stacks = [];
      let on = false;
      const OE = Error;
      // trap stack reads via prepareStackTrace if available
      const origPST = Error.prepareStackTrace;
      Error.prepareStackTrace = function (err, st) {
        if (on && stacks.length < 40) {
          stacks.push({
            via: "prepareStackTrace",
            msg: String(err?.message || "").slice(0, 80),
            stack: String(err?.stack || "")
              .split("\n")
              .slice(0, 8),
          });
        }
        return origPST ? origPST(err, st) : String(err) + "\n" + st.map((x) => "    at " + x).join("\n");
      };
      // also wrap Error constructor
      function TrapError(...args) {
        const e = new OE(...args);
        if (on && stacks.length < 40) {
          stacks.push({
            via: "new Error",
            msg: String(e.message || "").slice(0, 80),
            stack: String(e.stack || "")
              .split("\n")
              .slice(0, 8),
          });
        }
        return e;
      }
      TrapError.prototype = OE.prototype;
      TrapError.captureStackTrace = OE.captureStackTrace;
      TrapError.stackTraceLimit = OE.stackTraceLimit;
      // don't replace global Error - breaks instanceof. Only prepareStackTrace.

      if (!window.botguard?.a) eval(interp);
      const bg = window.botguard;
      const el = document.querySelector("#identifierId");
      if (el) {
        el.value = email;
        el.setAttribute("data-initial-value", email);
      }
      try {
        bg.f(() => {});
        bg.f(() => {});
      } catch {}
      let asyncSnap = null;
      bg.a(
        program,
        (s) => {
          if (typeof s === "function") asyncSnap = s;
        },
        true,
        undefined,
        () => {},
        [[], []],
        "",
        false,
        [() => {}, () => {}, () => {}, () => {}]
      );
      await new Promise((res) => setTimeout(res, 140));
      let tok = null;
      if (typeof asyncSnap === "function") {
        await new Promise((resolve) => {
          const to = setTimeout(resolve, 500);
          try {
            on = true;
            asyncSnap((s) => {
              if (typeof s === "string" && s.startsWith("!")) tok = s;
              on = false;
              clearTimeout(to);
              resolve();
            }, [null, null, null, null]);
          } catch {
            on = false;
            clearTimeout(to);
            resolve();
          }
        });
      }
      Error.prepareStackTrace = origPST;
      return { tok, stacks, n: stacks.length };
    },
    pack.interpreter,
    pack.program,
    acc.email
  );
} finally {
  await browser.close().catch(() => {});
}

// jsdom
let htmlOpt = html.replace(
  /<script\b([^>]*)\bsrc\s*=\s*(["'])([^"']*)\2([^>]*)>\s*<\/script>/gi,
  (full, pre, q, src, post) => {
    const attrs = String(pre) + String(post);
    if (/\bid\s*=\s*["']base-js["']/i.test(attrs)) {
      return (
        "<script" +
        pre +
        ' id="base-js" data-src=' +
        q +
        src +
        q +
        post +
        "></script>"
      );
    }
    return "";
  }
);
const { window } = await createFingerprintEnv({
  url: pageUrl,
  userAgent: CHROME_UA,
  html: htmlOpt,
});
for (const part of (jar.header(pageUrl) || "").split(";")) {
  const t = part.trim();
  if (t)
    try {
      window.document.cookie = t + "; path=/";
    } catch {
      /* ignore */
    }
}

const stacks = [];
let on = false;
const OE = window.Error;
const origPST = OE.prepareStackTrace;
try {
  OE.prepareStackTrace = function (err, st) {
    if (on && stacks.length < 40) {
      stacks.push({
        via: "prepareStackTrace",
        msg: String(err?.message || "").slice(0, 80),
        stack: String(err?.stack || "")
          .split("\n")
          .slice(0, 10),
      });
    }
    return origPST
      ? origPST.call(this, err, st)
      : String(err) +
          "\n" +
          (Array.isArray(st)
            ? st.map((x) => "    at " + x).join("\n")
            : "");
  };
} catch {
  /* ignore */
}

// also trap stack property access via define on prototype if possible
try {
  const desc = Object.getOwnPropertyDescriptor(OE.prototype, "stack");
  // hard in many engines
} catch {
  /* ignore */
}

window.eval(pack.interpreter);
const bg = window.botguard;
let id = window.document.querySelector("#identifierId");
if (!id) {
  id = window.document.createElement("input");
  id.id = "identifierId";
  id.type = "text";
  window.document.body.appendChild(id);
}
id.value = acc.email;
id.setAttribute("data-initial-value", acc.email);

let fCalls = 0;
const callF = () => {
  if (fCalls >= 2 || typeof bg.f !== "function") return;
  try {
    bg.f(() => {});
    fCalls++;
  } catch {
    /* ignore */
  }
};
let polls = 0;
const pollF = () => {
  polls++;
  if (typeof bg.f === "function") {
    callF();
    setTimeout(callF, 1);
    return;
  }
  if (polls < 50) setTimeout(pollF, 0);
};
Promise.resolve().then(pollF);

let asyncSnap = null;
bg.a(
  pack.program,
  (s) => {
    if (typeof s === "function") asyncSnap = s;
  },
  true,
  undefined,
  () => {},
  [[], []],
  "",
  false,
  [() => {}, () => {}, () => {}, () => {}]
);

await new Promise((res) => setTimeout(res, 200));
let jTok = null;
if (typeof asyncSnap === "function") {
  await new Promise((resolve) => {
    const to = setTimeout(resolve, 800);
    try {
      on = true;
      asyncSnap((s) => {
        if (typeof s === "string" && s.startsWith("!")) jTok = s;
        on = false;
        clearTimeout(to);
        resolve();
      }, [null, null, null, null]);
    } catch {
      on = false;
      clearTimeout(to);
      resolve();
    }
  });
}

// detect leaks in stacks
const leakRe =
  /node_modules|env\.js|botguardMint|opencodego|file:\/\/\/|D:\\\\|C:\\\\Users|vm\.js|internal\//i;
const cLeaks = (chromeOut?.stacks || []).filter((s) =>
  leakRe.test(JSON.stringify(s))
);
const jLeaks = stacks.filter((s) => leakRe.test(JSON.stringify(s)));

const cTok = chromeOut?.tok;
const out = {
  chrome: {
    mi: cTok ? await mi(jar, cTok, wiz, pageUrl) : null,
    r52: r52(cTok),
    stackN: chromeOut?.n,
    stacks: chromeOut?.stacks,
    leaks: cLeaks,
  },
  jsdom: {
    mi: jTok ? await mi(jar, jTok, wiz, pageUrl) : null,
    r52: r52(jTok),
    stackN: stacks.length,
    stacks,
    leaks: jLeaks,
    fCalls,
  },
};

writeFileSync(S + "/snap_stack_leak.json", JSON.stringify(out, null, 2));
console.log(
  JSON.stringify(
    {
      chrome: {
        TL: out.chrome.mi?.TL,
        r52: out.chrome.r52,
        stackN: out.chrome.stackN,
        leaks: out.chrome.leaks?.length,
        sample: out.chrome.stacks?.slice(0, 3),
      },
      jsdom: {
        TL: out.jsdom.mi?.TL,
        r52: out.jsdom.r52,
        stackN: out.jsdom.stackN,
        leaks: out.jsdom.leaks?.length,
        leakSample: out.jsdom.leaks?.slice(0, 5),
        sample: out.jsdom.stacks?.slice(0, 5),
      },
    },
    null,
    2
  )
);
