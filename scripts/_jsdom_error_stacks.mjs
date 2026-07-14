/**
 * Capture Error.stack samples during jsdom BotGuard mint.
 */
import { readFileSync, writeFileSync } from "node:fs";
import {
  CookieJar,
  resolveProxy,
  installProxy,
  jarFetch,
  absUrl,
} from "../src/httpJar.js";
import { extractBotguardPack, extractWizContext } from "../src/botguardMint.js";
import { createFingerprintEnv, CHROME_UA, OPENAUTH } from "../src/env.js";
import { parseAccounts } from "../src/accountParser.js";

const SCRATCH =
  "C:/Users/93715/AppData/Local/Temp/grok-goal-67a1457cd9bc/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
installProxy(resolveProxy());

const jar = new CookieJar();
const authUrl = OPENAUTH.authorizeBase + "er" + Math.random().toString(36).slice(2);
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

const shell = html.replace(
  /<script\b([^>]*)\bsrc\s*=\s*(["'])[^"']*\2([^>]*)>\s*<\/script>/gi,
  ""
);
const { window } = await createFingerprintEnv({
  url: pageUrl,
  userAgent: CHROME_UA,
  html: shell,
});

const stacks = [];
const OE = window.Error;
window.Error = function (...a) {
  const e = new OE(...a);
  stacks.push(String(e.stack || "").slice(0, 300));
  return e;
};
window.Error.prototype = OE.prototype;
window.Error.captureStackTrace = OE.captureStackTrace;
window.Error.stackTraceLimit = OE.stackTraceLimit;

const el =
  window.document.querySelector("#identifierId") ||
  window.document.createElement("input");
if (!el.id) {
  el.id = "identifierId";
  window.document.body.appendChild(el);
}
el.value = acc.email;
el.setAttribute("data-initial-value", acc.email);

window.eval(pack.interpreter);
const bg = window.botguard;
const emptyFns = [() => {}, () => {}, () => {}, () => {}];
const token = await new Promise((resolve) => {
  const t = setTimeout(() => resolve(null), 20000);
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
  }, 3000);
});

const bad = stacks.filter((s) =>
  /node_modules|jsdom|opencodego|file:\/\/\/[A-Za-z]:|node:internal/i.test(s)
);
const out = {
  tokenLen: token?.length,
  bang: token?.startsWith("!"),
  stacks: stacks.length,
  bad: bad.length,
  sample: stacks.slice(0, 12),
  badSample: bad.slice(0, 5),
};
console.log(JSON.stringify({ ...out, sample: out.sample.slice(0, 3) }, null, 2));
writeFileSync(SCRATCH + "/jsdom_error_stacks.json", JSON.stringify(out, null, 2));
process.exit(0);
