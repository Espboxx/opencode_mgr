/**
 * jsdom mint using full identifier HTML (scripts stripped) + email filled in real #identifierId.
 */
import { readFileSync, writeFileSync } from "node:fs";
import jsdom from "jsdom";
const { JSDOM, VirtualConsole } = jsdom;
import { applyChromeFingerprint, CHROME_UA } from "../src/env.js";
import {
  extractBotguardPack,
  extractWizContext,
  mintBotguardToken,
} from "../src/botguardMint.js";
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
const authUrl = OPENAUTH.authorizeBase + "fp" + Math.random().toString(36).slice(2);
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

// Full page HTML without external scripts; keep structure
const shell = html
  .replace(/<script\b[^>]*\bsrc=["'][^"']*["'][^>]*>\s*<\/script>/gi, "")
  .replace(/<script\b[^>]*\bsrc=["'][^"']*["'][^>]*\/>/gi, "");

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

// Fill email on real identifier field if present
let input = win.document.querySelector("#identifierId");
if (!input) {
  input = win.document.createElement("input");
  input.id = "identifierId";
  input.type = "email";
  win.document.body.appendChild(input);
}
input.value = EMAIL;
input.dispatchEvent(new win.Event("input", { bubbles: true }));
console.log("identifier value", win.document.querySelector("#identifierId")?.value);
console.log("webgl", !!win.document.createElement("canvas").getContext("webgl"));

// eval interpreter in this window
win.eval(pack.interpreter);
const bg = win.botguard;
console.log("bg keys", bg && Object.keys(bg));

const emptyFns = [() => {}, () => {}, () => {}, () => {}];
const token = await new Promise((resolve) => {
  const t = setTimeout(() => resolve(null), 20000);
  let snap = null;
  try {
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
  } catch (e) {
    clearTimeout(t);
    return resolve("ERR:" + e.message);
  }
  // keep email stable during collect
  const iv = setInterval(() => {
    try {
      const el = win.document.querySelector("#identifierId");
      if (el) el.value = EMAIL;
    } catch {}
  }, 100);
  setTimeout(() => {
    clearInterval(iv);
    if (typeof snap === "function") {
      snap((tok) => {
        clearTimeout(t);
        resolve(String(tok));
      }, [null, null, null, null]);
    } else {
      clearTimeout(t);
      resolve(null);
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
console.log({
  TL: !!TL,
  TLVal: TL?.slice(0, 40),
  uicd: miText.includes("gf.uicd"),
  firstAuth: miText.includes("FIRST_AUTH_FACTOR"),
  pwd: miText.includes("challenge/pwd") || miText.includes("challenge\\/pwd"),
});
writeFileSync(SCRATCH + "/jsdom_fullpage_mi.txt", miText.slice(0, 800));
process.exit(TL ? 0 : 3);
