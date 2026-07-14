/**
 * Find what bloats the 0x52 attestation block on jsdom vs chrome (same program).
 * Hooks: btoa, TextEncoder, large Uint8Array fills, Function bodies, Error stacks.
 */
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
import { extractBotguardPack, extractWizContext } from "../src/botguardMint.js";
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
import puppeteer from "puppeteer";

const S =
  "C:/Users/93715/AppData/Local/Temp/grok-goal-449fced5b757/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
installProxy(resolveProxy());

function decodeBang(tok) {
  if (!tok?.startsWith("!")) return null;
  let b = tok.slice(1).replace(/-/g, "+").replace(/_/g, "/");
  while (b.length % 4) b += "=";
  return Buffer.from(b, "base64");
}
function r52info(tok) {
  const buf = decodeBang(tok);
  if (!buf) return null;
  for (let i = 80; i < Math.min(buf.length - 8, 130); i++) {
    if (buf[i] === 0x52) {
      return {
        at: i,
        prev: buf.readUInt32BE(i - 4),
        next: buf.readUInt32BE(i + 1),
        hex: buf.subarray(i - 4, Math.min(i + 48, buf.length)).toString("hex"),
        hasAAAA: tok.includes("AAAA"),
        len: tok.length,
        bytes: buf.length,
      };
    }
  }
  return { err: "no52", hasAAAA: tok.includes("AAAA"), len: tok?.length };
}

function installHooks(w, tag) {
  const log = {
    tag,
    btoa: [],
    te: [],
    fnBig: [],
    err: [],
    dateNow: 0,
    largeArr: [],
    json: [],
  };

  try {
    const ob = w.btoa?.bind(w);
    if (ob) {
      w.btoa = function btoa(s) {
        const str = String(s);
        if (log.btoa.length < 25)
          log.btoa.push({
            len: str.length,
            head: str.slice(0, 40),
            hasNode: /node|jsdom|opencode|file:|\\\\code/i.test(str),
          });
        return ob(str);
      };
    }
  } catch {}

  try {
    const TE = w.TextEncoder || TextEncoder;
    const proto = TE.prototype;
    const oe = proto.encode;
    proto.encode = function encode(s) {
      const str = String(s ?? "");
      if (str.length > 40 && log.te.length < 40)
        log.te.push({
          len: str.length,
          head: str.slice(0, 60),
          hasNode: /node|jsdom|opencode|file:|\\\\code|node_modules/i.test(str),
        });
      return oe.call(this, s);
    };
  } catch {}

  try {
    const OF = w.Function;
    w.Function = function Function(...args) {
      const body = args[args.length - 1];
      if (typeof body === "string" && body.length > 80 && log.fnBig.length < 15)
        log.fnBig.push({ len: body.length, head: body.slice(0, 80) });
      return OF(...args);
    };
    w.Function.prototype = OF.prototype;
    Object.setPrototypeOf(w.Function, OF);
  } catch {}

  try {
    const OE = w.Error;
    const wrap = function Error(...a) {
      const e = Reflect.construct(OE, a, new.target || wrap);
      const st = String(e.stack || "");
      if (log.err.length < 20)
        log.err.push({
          msg: String(a[0] || "").slice(0, 50),
          stLen: st.length,
          stHead: st.slice(0, 100),
          hasNode: /node|jsdom|opencode|file:|\\\\code|node_modules/i.test(st),
        });
      return e;
    };
    wrap.prototype = OE.prototype;
    Object.setPrototypeOf(wrap, OE);
    wrap.stackTraceLimit = OE.stackTraceLimit;
    wrap.captureStackTrace = OE.captureStackTrace;
    w.Error = wrap;
  } catch {}

  try {
    const OD = w.Date.now.bind(w.Date);
    w.Date.now = function now() {
      log.dateNow++;
      return OD();
    };
  } catch {}

  try {
    const ojs = w.JSON.stringify.bind(w.JSON);
    w.JSON.stringify = function stringify(v, ...a) {
      const s = ojs(v, ...a);
      if (s.length > 100 && log.json.length < 15)
        log.json.push({ len: s.length, head: s.slice(0, 80) });
      return s;
    };
  } catch {}

  return log;
}

async function mi(jar, tok, wiz, pageUrl) {
  const miParams = buildMi613eParams({
    email: acc.email,
    bgToken: tok,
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
  return assertMiAcceptsToken(await miRes.text());
}

const jar = new CookieJar();
const authUrl = OPENAUTH.authorizeBase + "r5" + Math.random().toString(36).slice(2);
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
  if (t)
    try {
      w.document.cookie = t + "; path=/";
    } catch {}
}

const jLog = installHooks(w, "jsdom");
const el =
  w.document.querySelector("#identifierId") ||
  w.document.createElement("input");
if (!el.id) {
  el.id = "identifierId";
  w.document.body.appendChild(el);
}
el.value = acc.email;
el.setAttribute("data-initial-value", acc.email);
w.eval(pack.interpreter);
const bg = w.botguard;
const emptyFns = [() => {}, () => {}, () => {}, () => {}];
const jTok = await new Promise((resolve) => {
  const t = setTimeout(() => resolve(null), 18000);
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
const jMi = jTok?.startsWith("!") ? await mi(jar, jTok, wiz, pageUrl) : null;

// chrome
const browser = await puppeteer.launch({
  headless: "new",
  args: [
    "--disable-blink-features=AutomationControlled",
    "--proxy-server=http://127.0.0.1:7897",
  ],
});
let cOut = null;
try {
  const page = await browser.newPage();
  await page.setUserAgent(CHROME_UA);
  const aurl = OPENAUTH.authorizeBase + "r5c" + Math.random().toString(36).slice(2);
  await page.goto(aurl, { waitUntil: "networkidle2", timeout: 90000 });
  await page.waitForSelector('a[href*="/google/authorize"]', { timeout: 15000 });
  await Promise.all([
    page
      .waitForNavigation({ waitUntil: "domcontentloaded", timeout: 90000 })
      .catch(() => {}),
    page.click('a[href*="/google/authorize"]'),
  ]);
  await page.waitForSelector("#identifierId", { timeout: 60000 });
  for (let i = 0; i < 50; i++) {
    if (await page.evaluate(() => !!(window.botguard && window.botguard.a))) break;
    await new Promise((r) => setTimeout(r, 300));
  }
  cOut = await page.evaluate(
    async (interp, program, email) => {
      try {
        delete window.botguard;
      } catch {
        window.botguard = undefined;
      }
      const log = {
        btoa: [],
        te: [],
        fnBig: [],
        err: [],
        dateNow: 0,
        json: [],
      };
      const ob = btoa.bind(window);
      window.btoa = function btoa(s) {
        const str = String(s);
        if (log.btoa.length < 25)
          log.btoa.push({ len: str.length, head: str.slice(0, 40) });
        return ob(str);
      };
      const oe = TextEncoder.prototype.encode;
      TextEncoder.prototype.encode = function (s) {
        const str = String(s ?? "");
        if (str.length > 40 && log.te.length < 40)
          log.te.push({ len: str.length, head: str.slice(0, 60) });
        return oe.call(this, s);
      };
      const OD = Date.now;
      Date.now = function () {
        log.dateNow++;
        return OD();
      };
      const OE = Error;
      // count only
      const ojs = JSON.stringify;
      JSON.stringify = function (v, ...a) {
        const s = ojs(v, ...a);
        if (s.length > 100 && log.json.length < 15)
          log.json.push({ len: s.length, head: s.slice(0, 80) });
        return s;
      };
      eval(interp);
      const bg = window.botguard;
      if (!bg?.a) return { err: "no a" };
      const el = document.querySelector("#identifierId");
      if (el) {
        el.value = email;
        el.setAttribute("data-initial-value", email);
      }
      const emptyFns = [() => {}, () => {}, () => {}, () => {}];
      const tok = await new Promise((resolve) => {
        const t = setTimeout(() => resolve(null), 16000);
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
            snap((t2) => {
              clearTimeout(t);
              resolve(String(t2));
            }, [null, null, null, null]);
          } else {
            clearTimeout(t);
            resolve(null);
          }
        }, 4000);
      });
      return { tok, log };
    },
    pack.interpreter,
    pack.program,
    acc.email
  );
} finally {
  await browser.close().catch(() => {});
}

const cTok = cOut?.tok;
const cMi = cTok?.startsWith("!") ? await mi(jar, cTok, wiz, pageUrl) : null;

const out = {
  programHead: pack.program.slice(0, 40),
  jsdom: {
    r52: r52info(jTok),
    mi: jMi,
    dateNow: jLog.dateNow,
    btoaN: jLog.btoa.length,
    btoa: jLog.btoa.slice(0, 10),
    teN: jLog.te.length,
    teNode: jLog.te.filter((t) => t.hasNode).slice(0, 5),
    teBig: jLog.te
      .slice()
      .sort((a, b) => b.len - a.len)
      .slice(0, 8),
    fnBig: jLog.fnBig.slice(0, 5),
    err: jLog.err.slice(0, 8),
    errNode: jLog.err.filter((e) => e.hasNode).length,
    json: jLog.json.slice(0, 5),
  },
  chrome: {
    r52: r52info(cTok),
    mi: cMi,
    dateNow: cOut?.log?.dateNow,
    btoaN: cOut?.log?.btoa?.length,
    btoa: cOut?.log?.btoa?.slice(0, 10),
    teN: cOut?.log?.te?.length,
    teBig: cOut?.log?.te
      ?.slice()
      .sort((a, b) => b.len - a.len)
      .slice(0, 8),
    json: cOut?.log?.json?.slice(0, 5),
  },
};
writeFileSync(S + "/r52_bloat_hook.json", JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
process.exit(jMi?.TL ? 0 : 3);
