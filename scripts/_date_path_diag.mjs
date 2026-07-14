/**
 * Why jsdom BotGuard never calls Date.now but hammers performance.now.
 * Instrument Date, Date.now, performance.now BEFORE interpreter eval.
 * Also check Date identity across realms.
 */
import { readFileSync, writeFileSync } from "node:fs";
import {
  CookieJar, resolveProxy, installProxy, jarFetch, absUrl,
} from "../src/httpJar.js";
import { extractBotguardPack } from "../src/botguardMint.js";
import { createFingerprintEnv, OPENAUTH } from "../src/env.js";
import { parseAccounts } from "../src/accountParser.js";

const SCRATCH =
  "C:/Users/93715/AppData/Local/Temp/grok-goal-67a1457cd9bc/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
installProxy(resolveProxy());

const jar = new CookieJar();
const authUrl = OPENAUTH.authorizeBase + "dt" + Math.random().toString(36).slice(2);
let r = await jarFetch(jar, authUrl);
r = await jarFetch(jar, OPENAUTH.googleAuthorize, { referer: authUrl });
let loc = absUrl(OPENAUTH.googleAuthorize, r.headers.get("location"));
r = await jarFetch(jar, loc);
loc = absUrl(loc, r.headers.get("location"));
while (loc && r.status >= 300 && r.status < 400) {
  r = await jarFetch(jar, loc);
  const n = absUrl(loc, r.headers.get("location"));
  if (!n) break;
  loc = n;
}
const html = await r.text();
const pack = extractBotguardPack(html);
const { window: w } = await createFingerprintEnv({ url: loc });

const counts = { DateNow: 0, DateCtor: 0, perfNow: 0, newDate: 0 };
// BEFORE interpreter
const HostDate = w.Date;
const OD = HostDate.now;
HostDate.now = function now() {
  counts.DateNow++;
  return OD();
};
const OrigDate = HostDate;
function WrappedDate(...args) {
  counts.DateCtor++;
  if (new.target) {
    counts.newDate++;
    return Reflect.construct(OrigDate, args, new.target);
  }
  return OrigDate(...args);
}
WrappedDate.now = HostDate.now;
WrappedDate.parse = OrigDate.parse;
WrappedDate.UTC = OrigDate.UTC;
WrappedDate.prototype = OrigDate.prototype;
Object.setPrototypeOf(WrappedDate, OrigDate);
w.Date = WrappedDate;

const pn = w.performance.now.bind(w.performance);
w.performance.now = function now() {
  counts.perfNow++;
  return pn();
};

// identity checks pre-eval
const pre = w.eval(`({
  DateIsWindow: Date === window.Date,
  DateNowFts: Function.prototype.toString.call(Date.now).slice(0, 60),
  DateFts: Function.prototype.toString.call(Date).slice(0, 60),
  perfFts: Function.prototype.toString.call(performance.now).slice(0, 60),
  sameNow: Date.now === window.Date.now,
})`);

w.eval(pack.interpreter);
const el = w.document.createElement("input");
el.id = "identifierId";
el.type = "text";
w.document.body.appendChild(el);
el.value = acc.email;
el.setAttribute("data-initial-value", acc.email);

// reset after setup
counts.DateNow = 0;
counts.DateCtor = 0;
counts.perfNow = 0;
counts.newDate = 0;

const token = await new Promise((resolve) => {
  const t = setTimeout(() => resolve(null), 16000);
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
    [() => {}, () => {}, () => {}, () => {}]
  );
  setTimeout(() => {
    if (typeof snap === "function") {
      snap((tok) => {
        clearTimeout(t);
        resolve(tok);
      }, [null, null, null, null]);
    } else {
      clearTimeout(t);
      resolve(null);
    }
  }, 4000);
});

const out = {
  pre,
  counts,
  bang: !!(token && String(token).startsWith("!") && token.length > 800),
  tokenLen: token?.length,
};
writeFileSync(SCRATCH + "/date_path_diag.json", JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
