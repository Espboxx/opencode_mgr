/**
 * jsdom: load nearly-full identifier HTML, set email+data-initial-value, mint, MI.
 */
import { readFileSync, writeFileSync } from "node:fs";
import jsdom from "jsdom";
const { JSDOM, VirtualConsole } = jsdom;
import { applyChromeFingerprint, CHROME_UA } from "../src/env.js";
import { extractBotguardPack, extractWizContext } from "../src/botguardMint.js";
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
  buildMi613eParams,
  parseWrbFr,
  extractTL,
  extractTLFromText,
} from "../src/protocolLoginZero.js";
import { OPENAUTH, RPC } from "../src/env.js";
import { parseAccounts } from "../src/accountParser.js";

const SCRATCH = "C:/Users/93715/AppData/Local/Temp/grok-goal-67a1457cd9bc/implementer";
const EMAIL = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0].email;

installProxy(resolveProxy());
const jar = new CookieJar();
const authUrl = OPENAUTH.authorizeBase + "fh" + Math.random().toString(36).slice(2);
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
console.log("html", html.length, "prog", pack.program.length, pack.program.slice(0, 10));

// Strip only external script SRC tags; keep inline AF_initDataCallback so DOM is full
const shell = html.replace(
  /<script\b([^>]*)\bsrc\s*=\s*(["'])[^"']*\2([^>]*)>\s*<\/script>/gi,
  ""
);

const vc = new VirtualConsole();
vc.on("jsdomError", () => {});
const dom = new JSDOM(shell, {
  url: pageUrl,
  pretendToBeVisual: true,
  runScripts: "outside-only",
  virtualConsole: vc,
  beforeParse(window) {
    applyChromeFingerprint(window, { userAgent: CHROME_UA });
  },
});
const win = dom.window;
applyChromeFingerprint(win, { userAgent: CHROME_UA });

// Ensure identifier field matches live type() state
let input = win.document.querySelector("#identifierId");
if (!input) {
  input = win.document.createElement("input");
  input.id = "identifierId";
  input.type = "text";
  input.name = "identifier";
  win.document.body.appendChild(input);
}
input.type = "text";
input.autocomplete = "username webauthn";
input.className = "whsOnd zHQkBf";
input.setAttribute("jsname", "YPqjbf");
input.value = EMAIL;
input.setAttribute("data-initial-value", EMAIL);
try {
  input.focus();
  input.setSelectionRange(EMAIL.length, EMAIL.length);
} catch {}
console.log("field", {
  value: input.value,
  dataInitial: input.getAttribute("data-initial-value"),
  type: input.type,
  hasId: !!win.document.querySelector("#identifierId"),
});

// eval interpreter
try {
  win.eval(pack.interpreter);
} catch (e) {
  console.log("interp err", e.message);
  process.exit(2);
}
const bg = win.botguard;
console.log("bg", bg && Object.keys(bg));

const emptyFns = [() => {}, () => {}, () => {}, () => {}];
const token = await new Promise((resolve) => {
  const t = setTimeout(() => resolve(null), 20000);
  let snap = null;
  let ret;
  try {
    ret = bg.a(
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
  } catch (e) {
    clearTimeout(t);
    return resolve("ERR:" + e.message);
  }
  console.log("ret types", Array.isArray(ret) ? ret.map((x) => typeof x) : typeof ret);
  setTimeout(() => {
    // keep field stable
    try {
      const el = win.document.querySelector("#identifierId");
      if (el) {
        el.value = EMAIL;
        el.setAttribute("data-initial-value", EMAIL);
      }
    } catch {}
    let best = null;
    if (Array.isArray(ret) && typeof ret[0] === "function") {
      try {
        const s = ret[0](() => {});
        if (typeof s === "string" && s.startsWith("!")) best = s;
      } catch {}
    }
    if (typeof snap === "function") {
      snap((tok) => {
        const s = String(tok);
        if (s.startsWith("!") && (!best || s.length > best.length)) best = s;
        clearTimeout(t);
        resolve(best);
      }, [null, null, null, null]);
    } else {
      clearTimeout(t);
      resolve(best);
    }
  }, 3500);
});
console.log("token", token?.length, token?.startsWith?.("!"), String(token).slice(0, 40));
if (!token?.startsWith?.("!")) process.exit(2);

const miParams = buildMi613eParams({ email: EMAIL, bgToken: token, wiz });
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
const TL = extractTL(parseWrbFr(miText, RPC.email)?.data) || extractTLFromText(miText);
const out = {
  TL: !!TL,
  TLVal: TL?.slice(0, 40),
  uicd: miText.includes("gf.uicd"),
  firstAuth: miText.includes("FIRST_AUTH_FACTOR"),
  pwd: miText.includes("challenge/pwd") || miText.includes("challenge\\/pwd"),
  head: miText.replace(/\n/g, "|").slice(0, 220),
};
console.log(JSON.stringify(out, null, 2));
writeFileSync(SCRATCH + "/jsdom_full_html_mi.json", JSON.stringify(out, null, 2));
process.exit(TL ? 0 : 3);
