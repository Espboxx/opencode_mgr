/**
 * Try BotGuard mint under happy-dom instead of jsdom.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { Window } from "happy-dom";
import { applyChromeFingerprint, CHROME_UA } from "../src/env.js";
import {
  decodeR52,
  extractBotguardPack,
  extractWizContext,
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

const SCRATCH = "C:/Users/93715/AppData/Local/Temp/grok-goal-01f64fa3363a/implementer";
const EMAIL = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0].email;

installProxy(resolveProxy());
const jar = new CookieJar();
const authUrl = OPENAUTH.authorizeBase + "hd" + Math.random().toString(36).slice(2);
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

const window = new Window({ url: pageUrl });
// happy-dom exposes these as getter-only Navigator prototype properties.
// Pre-shadow them so applyChromeFingerprint can finish instead of aborting at
// its assignment fallback. Keep this local until the engine proves MI-valid.
for (const [key, value] of Object.entries({
  credentials: {
    get: async () => null,
    store: async () => {},
    create: async () => null,
    preventSilentAccess: async () => {},
  },
  locks: {
    request: async (_name, callback) => callback({}),
    query: async () => ({ held: [], pending: [] }),
  },
})) {
  Object.defineProperty(window.navigator, key, {
    configurable: true,
    enumerable: false,
    writable: true,
    value,
  });
}
try {
  applyChromeFingerprint(window, { userAgent: CHROME_UA });
} catch (e) {
  console.log("fp warn", e.message);
}

window.document.body.innerHTML =
  '<input id="identifierId" type="text" name="identifier" class="whsOnd zHQkBf" autocomplete="username webauthn" />';
const input = window.document.querySelector("#identifierId");
input.value = EMAIL;
input.setAttribute("data-initial-value", EMAIL);

try {
  window.eval(pack.interpreter);
} catch (e) {
  console.log("interp", e.message);
  process.exit(2);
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
console.log(
  "token",
  typeof token,
  String(token).slice(0, 50),
  String(token).length,
  String(token).startsWith("!")
);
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
const out = {
  engine: "happy-dom",
  TL: !!TL,
  uicd: miText.includes("gf.uicd"),
  firstAuth: miText.includes("FIRST_AUTH_FACTOR"),
  len: String(token).length,
  r52: decodeR52(token),
  fingerprintApplied: window.__FINGERPRINT_APPLIED__ === true,
};
console.log(JSON.stringify(out));
writeFileSync(SCRATCH + "/happy_dom_mint.json", JSON.stringify(out, null, 2));
process.exit(TL ? 0 : 3);

