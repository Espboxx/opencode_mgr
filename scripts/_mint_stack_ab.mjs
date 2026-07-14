/**
 * Same undici program: instrument Error construction + Function() during mint
 * in jsdom vs chrome cold reeval. Diff signals that fire only on one side.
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
  OPENAUTH,
  RPC,
  CHROME_UA,
} from "../src/env.js";
import {
  assertMiAcceptsToken,
  buildMi613eParams,
} from "../src/protocolLoginZero.js";
import { parseAccounts } from "../src/accountParser.js";

const S =
  "C:/Users/93715/AppData/Local/Temp/grok-goal-01f64fa3363a/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
installProxy(resolveProxy());

const jar = new CookieJar();
const authUrl = OPENAUTH.authorizeBase + "sk" + Math.random().toString(36).slice(2);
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

async function mi(token, j, w, purl) {
  if (!token?.startsWith("!")) return { err: "no" };
  const miParams = buildMi613eParams({
    email: acc.email,
    bgToken: token,
    wiz: w,
  });
  const miUrl = batchUrl({
    rpcids: RPC.email,
    sourcePath: RPC.sourceIdentifier,
    fSid: w.fSid,
    bl: w.bl,
    dsh: w.dsh,
    hl: "zh-CN",
  });
  const miBody = batchBody(RPC.email, miParams, w.at);
  const miRes = await googleBatch(j, {
    url: miUrl,
    dsh: w.dsh,
    body: miBody,
    referer: purl,
  });
  return {
    ...assertMiAcceptsToken(await miRes.text()),
    status: miRes.status,
    tokenLen: token.length,
  };
}

// ---- jsdom instrumented mint ----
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

const jLog = {
  Error: 0,
  stacks: [],
  Function: 0,
  fnBodies: [],
  processHits: 0,
  Worker: 0,
  eval: 0,
};
const OE = w.Error;
w.Error = function Error(...a) {
  jLog.Error++;
  const e = Reflect.construct(OE, a, new.target || Error);
  try {
    const st = String(e.stack || "");
    if (jLog.stacks.length < 8) jLog.stacks.push(st.split("\n").slice(0, 5));
    if (/process|node:|opencodego|jsdom|webidl/i.test(st)) jLog.processHits++;
  } catch {}
  return e;
};
w.Error.prototype = OE.prototype;
Object.setPrototypeOf(w.Error, OE);
for (const k of ["captureStackTrace", "stackTraceLimit", "prepareStackTrace"]) {
  try {
    if (k in OE) w.Error[k] = OE[k];
  } catch {}
}

const OF = w.Function;
w.Function = function Function(...args) {
  jLog.Function++;
  if (jLog.fnBodies.length < 10) {
    jLog.fnBodies.push(String(args[args.length - 1] || "").slice(0, 80));
  }
  return OF(...args);
};
w.Function.prototype = OF.prototype;
Object.setPrototypeOf(w.Function, OF);

const OW = w.Worker;
if (typeof OW === "function") {
  w.Worker = function Worker(...a) {
    jLog.Worker++;
    return new OW(...a);
  };
}

w.eval(pack.interpreter);
let id = w.document.querySelector("#identifierId");
if (!id) {
  id = w.document.createElement("input");
  id.id = "identifierId";
  id.type = "text";
  w.document.body.appendChild(id);
}
id.value = acc.email;
id.setAttribute("data-initial-value", acc.email);

// reset counters for mint phase only
jLog.Error = 0;
jLog.stacks = [];
jLog.Function = 0;
jLog.fnBodies = [];
jLog.processHits = 0;
jLog.Worker = 0;

const emptyFns = [() => {}, () => {}, () => {}, () => {}];
const jTok = await new Promise((resolve) => {
  const t = setTimeout(() => resolve(null), 18000);
  let snap = null;
  w.botguard.a(
    pack.program,
    (s) => {
      if (typeof s === "function") snap = s;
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
  }, 5000);
});

const jBang = !!(jTok && jTok.startsWith("!") && jTok.length > 800);
const jMi = jBang ? await mi(jTok, jar, wiz, pageUrl) : { err: "no bang" };

// ---- chrome cold instrumented mint with SAME undici program ----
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
  const aurl = OPENAUTH.authorizeBase + "sc" + Math.random().toString(36).slice(2);
  await page.goto(aurl, { waitUntil: "networkidle2", timeout: 90000 });
  await page.waitForSelector('a[href*="/google/authorize"]', { timeout: 15000 });
  await Promise.all([
    page
      .waitForNavigation({ waitUntil: "domcontentloaded", timeout: 90000 })
      .catch(() => {}),
    page.click('a[href*="/google/authorize"]'),
  ]);
  await page.waitForSelector("#identifierId", { timeout: 60000 });
  for (let i = 0; i < 40; i++) {
    if (await page.evaluate(() => !!(window.botguard && window.botguard.a))) break;
    await new Promise((r) => setTimeout(r, 400));
  }
  const cPageUrl = page.url();
  const cHtml = await page.content();
  const cPack = extractBotguardPack(cHtml);
  const cWiz = extractWizContext(cHtml, cPageUrl);

  cOut = await page.evaluate(async (interp, program, email) => {
    try {
      delete window.botguard;
    } catch {
      window.botguard = undefined;
    }
    eval(interp);
    const log = {
      Error: 0,
      stacks: [],
      Function: 0,
      fnBodies: [],
      processHits: 0,
      Worker: 0,
    };
    const OE = Error;
    // count Error constructions
    const Ewrap = function Error(...a) {
      log.Error++;
      const e = Reflect.construct(OE, a, new.target || Error);
      try {
        const st = String(e.stack || "");
        if (log.stacks.length < 8) log.stacks.push(st.split("\n").slice(0, 5));
        if (/process|node:|pptr|puppeteer/i.test(st)) log.processHits++;
      } catch {}
      return e;
    };
    Ewrap.prototype = OE.prototype;
    Object.setPrototypeOf(Ewrap, OE);
    Ewrap.stackTraceLimit = OE.stackTraceLimit;
    // Don't replace Error fully - breaks things; just count via prepareStackTrace
    let pstGets = 0;
    try {
      const desc = Object.getOwnPropertyDescriptor(Error, "prepareStackTrace");
      let user;
      Object.defineProperty(Error, "prepareStackTrace", {
        configurable: true,
        get() {
          pstGets++;
          return user;
        },
        set(fn) {
          user = fn;
        },
      });
    } catch {}

    const OF = Function;
    // Don't replace Function - just note
    const OW = Worker;
    window.Worker = function Worker(...a) {
      log.Worker++;
      return new OW(...a);
    };

    const el = document.querySelector("#identifierId");
    if (el) {
      el.value = email;
      el.setAttribute("data-initial-value", email);
    }

    // Reset after setup - Error wrap may not work if BG uses native
    // Sample stacks by throwing after hooks via Error.stack read of thrown
    const emptyFns = [() => {}, () => {}, () => {}, () => {}];
    const token = await new Promise((resolve) => {
      const t = setTimeout(() => resolve(null), 16000);
      let snap = null;
      botguard.a(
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
      }, 4500);
    });

    // sample stack after mint
    let sampleStack = null;
    try {
      throw new Error("post");
    } catch (e) {
      sampleStack = String(e.stack).split("\n").slice(0, 5);
    }

    return {
      bang: !!(token && token[0] === "!"),
      len: token?.length,
      head: token?.slice(0, 40),
      hasAAAA: !!(token && token.includes("AAAA")),
      token,
      keys: Object.keys(botguard || {}),
      aSrc: botguard?.a
        ? Function.prototype.toString.call(botguard.a).slice(0, 100)
        : null,
      log,
      pstGets,
      sampleStack,
    };
  }, pack.interpreter, pack.program, acc.email);

  const cJar = new CookieJar();
  for (const c of await page.cookies()) {
    cJar.setRaw(
      `${c.name}=${c.value}; Domain=${c.domain}; Path=${c.path || "/"}`,
      (c.domain || "accounts.google.com").replace(/^\./, "")
    );
  }
  cOut.mi =
    cOut.bang && cOut.token
      ? await mi(cOut.token, cJar, cWiz, cPageUrl)
      : { err: "no" };
  // also undici jar
  cOut.miUndici =
    cOut.bang && cOut.token ? await mi(cOut.token, jar, wiz, pageUrl) : null;
} catch (e) {
  cOut = { err: e.message, stack: String(e.stack).split("\n").slice(0, 10) };
} finally {
  await browser.close().catch(() => {});
}

const out = {
  programLen: pack.program.length,
  programHead: pack.program.slice(0, 40),
  jsdom: {
    bang: jBang,
    len: jTok?.length,
    head: jTok?.slice(0, 40),
    hasAAAA: !!(jTok && jTok.includes("AAAA")),
    log: jLog,
    mi: jMi,
    keys: w.botguard ? Object.keys(w.botguard) : [],
    aSrc: w.botguard?.a
      ? Function.prototype.toString.call(w.botguard.a).slice(0, 100)
      : null,
  },
  chrome: cOut,
};
writeFileSync(S + "/mint_stack_ab.json", JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
process.exit(jMi?.TL ? 0 : cOut?.mi?.TL || cOut?.miUndici?.TL ? 2 : 1);
