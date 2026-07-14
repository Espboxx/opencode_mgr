/**
 * Try linkedom (lighter DOM) for BotGuard mint.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { parseHTML } from "linkedom";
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
const authUrl = OPENAUTH.authorizeBase + "ld" + Math.random().toString(36).slice(2);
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

const { window, document } = parseHTML(
  `<!doctype html><html><body><input id="identifierId" type="text" name="identifier" /></body></html>`
);
// linkedom window may lack location
try {
  Object.defineProperty(window, "location", {
    value: new URL(pageUrl),
    configurable: true,
  });
} catch {}
try {
  applyChromeFingerprint(window, { userAgent: CHROME_UA });
} catch (e) {
  console.log("fp", e.message);
}
const input = document.querySelector("#identifierId");
input.value = EMAIL;
input.setAttribute("data-initial-value", EMAIL);

// eval needs Function on window
try {
  window.eval = (code) => Function("window", "document", "globalThis", code + "\n//# sourceURL=bg.js").call(window, window, document, window);
} catch {}
try {
  window.eval(pack.interpreter);
} catch (e) {
  // try bare Function
  try {
    Function("window", "document", "globalThis", "self", pack.interpreter).call(
      window,
      window,
      document,
      window,
      window
    );
  } catch (e2) {
    console.log("interp fail", e.message, e2.message);
    process.exit(2);
  }
}
const bg = window.botguard;
console.log("bg", bg && Object.keys(bg));
if (!bg?.a) process.exit(2);

const emptyFns = [() => {}, () => {}, () => {}, () => {}];
const token = await new Promise((resolve) => {
  const t = setTimeout(() => resolve(null), 15000);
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
console.log("token", String(token).slice(0, 50), String(token).length, String(token).startsWith("!"));
if (!String(token).startsWith("!")) process.exit(2);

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
  engine: "linkedom",
  TL: !!TL,
  uicd: miText.includes("gf.uicd"),
  firstAuth: miText.includes("FIRST_AUTH_FACTOR"),
  len: String(token).length,
});
process.exit(TL ? 0 : 3);
