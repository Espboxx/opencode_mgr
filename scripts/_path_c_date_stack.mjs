/**
 * Capture Error stacks for early Date.now calls during jsdom mint.
 * Goal: find why jsdom Date.now×2 before first iframe (chrome×0).
 */
import { readFileSync, writeFileSync } from "node:fs";
import {
  CookieJar,
  resolveProxy,
  installProxy,
  jarFetch,
  absUrl,
} from "../src/httpJar.js";
import { extractBotguardPack } from "../src/botguardMint.js";
import { createFingerprintEnv, CHROME_UA, OPENAUTH } from "../src/env.js";
import { parseAccounts } from "../src/accountParser.js";

const S =
  "C:/Users/93715/AppData/Local/Temp/grok-goal-449fced5b757/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
installProxy(resolveProxy());

const jar = new CookieJar();
const authUrl = OPENAUTH.authorizeBase + "ds" + Math.random().toString(36).slice(2);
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

const { window: w } = await createFingerprintEnv({
  url: pageUrl,
  html: shell,
  userAgent: CHROME_UA,
});

const stacks = [];
const hostNow = Date.now.bind(Date);
const t0 = hostNow();
let phase = "pre";
const origNow = w.Date.now.bind(w.Date);
w.Date.now = function now() {
  const v = origNow();
  if (stacks.length < 40) {
    let stack = "";
    try {
      stack = new Error("dn").stack || "";
    } catch {
      stack = "";
    }
    // scrub long
    const lines = String(stack)
      .split("\n")
      .slice(1, 8)
      .map((l) => l.trim().slice(0, 120));
    stacks.push({ t: hostNow() - t0, phase, v, lines });
  }
  return v;
};
// also wrap constructor path
const OD = w.Date;
function DateWrapped(...args) {
  if (stacks.length < 40) {
    let stack = "";
    try {
      stack = new Error("Date").stack || "";
    } catch {
      stack = "";
    }
    const lines = String(stack)
      .split("\n")
      .slice(1, 6)
      .map((l) => l.trim().slice(0, 120));
    stacks.push({
      t: hostNow() - t0,
      phase,
      kind: new.target ? "newDate" : "Date()",
      lines,
    });
  }
  if (!new.target) {
    origNow();
    return OD();
  }
  if (args.length === 0) return Reflect.construct(OD, [origNow()], new.target);
  return Reflect.construct(OD, args, new.target);
}
DateWrapped.now = w.Date.now;
DateWrapped.parse = OD.parse.bind(OD);
DateWrapped.UTC = OD.UTC.bind(OD);
DateWrapped.prototype = OD.prototype;
w.Date = DateWrapped;

const creates = [];
const oce = w.document.createElement.bind(w.document);
w.document.createElement = function (tag, ...rest) {
  creates.push({ t: hostNow() - t0, tag: String(tag).toLowerCase() });
  return oce(tag, ...rest);
};

phase = "eval";
w.eval(pack.interpreter);
const bg = w.botguard;
const el = w.document.querySelector("#identifierId");
if (el) {
  el.value = acc.email;
  el.setAttribute("data-initial-value", acc.email);
}
phase = "mint";
const emptyFns = [() => {}, () => {}, () => {}, () => {}];
const tok = await new Promise((resolve) => {
  const t = setTimeout(() => resolve(null), 12000);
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
    phase = "snap";
    if (typeof snap === "function") {
      snap((t2) => {
        clearTimeout(t);
        resolve(String(t2));
      }, [null, null, null, null]);
    } else {
      clearTimeout(t);
      resolve(null);
    }
  }, 3000);
});

const out = {
  bang: tok?.startsWith("!"),
  len: tok?.length,
  creates: creates.slice(0, 20),
  stacks: stacks.slice(0, 25),
  stackN: stacks.length,
};
writeFileSync(S + "/path_c_date_stack.json", JSON.stringify(out, null, 2));
console.log(
  JSON.stringify(
    {
      bang: out.bang,
      len: out.len,
      creates: out.creates,
      earlyStacks: stacks.filter((s) => s.t < 200).slice(0, 12),
    },
    null,
    2
  )
);
