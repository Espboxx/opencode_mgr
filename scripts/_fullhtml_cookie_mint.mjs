/**
 * Full identifier HTML + jar cookies in jsdom → mint → MI613e.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { JSDOM, VirtualConsole } from "jsdom";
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
  buildMi613eParams,
  parseWrbFr,
  extractTL,
  extractTLFromText,
} from "../src/protocolLoginZero.js";
import {
  OPENAUTH,
  RPC,
  CHROME_UA,
  applyChromeFingerprint,
} from "../src/env.js";
import { parseAccounts } from "../src/accountParser.js";

const SCRATCH =
  "C:/Users/93715/AppData/Local/Temp/grok-goal-67a1457cd9bc/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];

installProxy(resolveProxy());
const jar = new CookieJar();
const authUrl = OPENAUTH.authorizeBase + "ck" + Math.random().toString(36).slice(2);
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
const cookieStr = jar.header("https://accounts.google.com/");
console.log("cookies", cookieStr.slice(0, 200), "len", cookieStr.length);

const shell = html.replace(
  /<script\b([^>]*)\bsrc\s*=\s*(["'])[^"']*\2([^>]*)>\s*<\/script>/gi,
  ""
);

const vc = new VirtualConsole();
vc.on("jsdomError", () => {});
const dom = new JSDOM(shell, {
  url: pageUrl,
  pretendToBeVisual: true,
  runScripts: "dangerously",
  virtualConsole: vc,
  beforeParse(window) {
    applyChromeFingerprint(window, { userAgent: CHROME_UA });
  },
});
const win = dom.window;
applyChromeFingerprint(win, { userAgent: CHROME_UA });

try {
  for (const part of cookieStr.split("; ")) {
    if (part) win.document.cookie = part + "; path=/; domain=.google.com";
  }
} catch (e) {
  console.log("cookie set err", e.message);
}
console.log("doc.cookie", win.document.cookie.slice(0, 150));

let el = win.document.querySelector("#identifierId");
if (!el) {
  el = win.document.createElement("input");
  el.id = "identifierId";
  el.type = "text";
  el.name = "identifier";
  el.autocomplete = "username webauthn";
  el.className = "whsOnd zHQkBf";
  el.setAttribute("jsname", "YPqjbf");
  win.document.body.appendChild(el);
}
el.value = acc.email;
el.setAttribute("data-initial-value", acc.email);
el.focus?.();

// Patch Event constructors so isTrusted is true at creation
function wrapCtor(Orig) {
  if (!Orig || Orig.__trustedCtor) return Orig;
  function Wrapped(...args) {
    const ev = new Orig(...args);
    return new Proxy(ev, {
      get(t, p) {
        if (p === "isTrusted") return true;
        if (p === "__trustedProxy") return true;
        const v = Reflect.get(t, p, t);
        if (typeof v === "function") return v.bind(t);
        return v;
      },
      getOwnPropertyDescriptor(t, p) {
        if (p === "isTrusted") {
          return { configurable: true, enumerable: true, get: () => true };
        }
        return Reflect.getOwnPropertyDescriptor(t, p);
      },
    });
  }
  Wrapped.prototype = Orig.prototype;
  Object.setPrototypeOf(Wrapped, Orig);
  Wrapped.__trustedCtor = true;
  return Wrapped;
}
try {
  win.Event = wrapCtor(win.Event);
  win.KeyboardEvent = wrapCtor(win.KeyboardEvent);
  win.InputEvent = wrapCtor(win.InputEvent || win.Event);
  win.MouseEvent = wrapCtor(win.MouseEvent);
  win.FocusEvent = wrapCtor(win.FocusEvent || win.Event);
  win.UIEvent = wrapCtor(win.UIEvent || win.Event);
} catch (e) {
  console.log("ctor wrap", e.message);
}

// type email with trusted events
for (let i = 0; i < acc.email.length; i++) {
  const ch = acc.email[i];
  const partial = acc.email.slice(0, i + 1);
  el.value = partial;
  el.setAttribute("data-initial-value", partial);
  el.dispatchEvent(new win.KeyboardEvent("keydown", { key: ch, bubbles: true }));
  el.dispatchEvent(
    new (win.InputEvent || win.Event)("input", {
      bubbles: true,
      data: ch,
      inputType: "insertText",
    })
  );
  el.dispatchEvent(new win.KeyboardEvent("keyup", { key: ch, bubbles: true }));
}
el.value = acc.email;
el.setAttribute("data-initial-value", acc.email);

win.eval(pack.interpreter);
const bg = win.botguard;
if (!bg?.a) {
  console.log("no botguard");
  process.exit(2);
}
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
  }, 3500);
});
console.log("token", token?.slice(0, 40), token?.length, token?.startsWith("!"));
if (!token?.startsWith("!")) {
  writeFileSync(
    SCRATCH + "/fullhtml_cookie_mint.json",
    JSON.stringify({ mint: false, token }, null, 2)
  );
  process.exit(2);
}

// browserinfo
try {
  const biUrl =
    "https://accounts.google.com" +
    RPC.browserInfoPath +
    "?" +
    new URLSearchParams({
      "f.sid": wiz.fSid,
      bl: wiz.bl,
      hl: "zh-CN",
      dsh: wiz.dsh,
      _reqid: String(100000 + Math.floor(Math.random() * 900000)),
    });
  await jarFetch(jar, biUrl, {
    method: "POST",
    contentType: "application/x-www-form-urlencoded;charset=UTF-8",
    origin: "https://accounts.google.com",
    referer: pageUrl,
    body: new URLSearchParams({
      "f.req": JSON.stringify([
        9,
        1,
        1.5,
        [null, 1440, 2560],
        [null, 900, 1280],
        [1, 1, null, 1],
        [0, 0, 0],
      ]),
      at: wiz.at,
    }).toString(),
    headers: { "x-same-domain": "1" },
  });
} catch {
  /* optional */
}

const miParams = buildMi613eParams({
  email: acc.email,
  bgToken: token,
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
const miText = await miRes.text();
const TL = extractTL(parseWrbFr(miText, RPC.email)?.data) || extractTLFromText(miText);
const out = {
  TL: !!TL,
  uicd: miText.includes("gf.uicd"),
  firstAuth: miText.includes("firstAuth"),
  len: token.length,
  head: miText.slice(0, 220).replace(/\n/g, "|"),
};
console.log(JSON.stringify(out, null, 2));
writeFileSync(SCRATCH + "/fullhtml_cookie_mint.json", JSON.stringify(out, null, 2));
process.exit(TL ? 0 : 1);
