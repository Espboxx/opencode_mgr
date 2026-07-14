/**
 * Load full identifier HTML with external scripts via jar ResourceLoader,
 * then mint BotGuard and POST MI613e.
 */
import jsdom from "jsdom";
const { JSDOM, ResourceLoader, VirtualConsole } = jsdom;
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

class JarLoader extends ResourceLoader {
  constructor(jar) {
    super({ userAgent: CHROME_UA });
    this.jar = jar;
    this.fetched = [];
  }
  fetch(url, options) {
    const u = String(url);
    this.fetched.push(u.slice(0, 120));
    const p = (async () => {
      const r = await jarFetch(this.jar, u, {
        headers: {
          "User-Agent": CHROME_UA,
          Accept: "*/*",
          Referer:
            options?.element?.ownerDocument?.URL ||
            "https://accounts.google.com/",
        },
      });
      return Buffer.from(await r.arrayBuffer());
    })();
    p.abort = () => {};
    return p;
  }
}

const jar = new CookieJar();
const authUrl = OPENAUTH.authorizeBase + "fl" + Math.random().toString(36).slice(2);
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
console.log("html", html.length, "prog", pack.program?.length);

const vc = new VirtualConsole();
const errors = [];
vc.on("jsdomError", (e) => errors.push(String(e.message || e).slice(0, 160)));
vc.on("error", (...a) => errors.push(String(a[0]).slice(0, 160)));

const loader = new JarLoader(jar);
const dom = new JSDOM(html, {
  url: pageUrl,
  pretendToBeVisual: true,
  runScripts: "dangerously",
  resources: loader,
  virtualConsole: vc,
  beforeParse(window) {
    applyChromeFingerprint(window, { userAgent: CHROME_UA });
  },
});
const win = dom.window;
applyChromeFingerprint(win, { userAgent: CHROME_UA });

// wait for external scripts
for (let i = 0; i < 20; i++) {
  await new Promise((r) => setTimeout(r, 500));
  if (win.botguard?.a) break;
}
console.log(
  "botguard",
  typeof win.botguard?.a,
  "fetched",
  loader.fetched.length,
  "errors",
  errors.length
);
if (errors[0]) console.log("err0", errors[0]);
if (loader.fetched[0]) console.log("res0", loader.fetched[0]);

if (!win.botguard?.a) {
  console.log("fallback eval interpreter");
  try {
    win.eval(pack.interpreter);
  } catch (e) {
    console.log("eval", e.message);
  }
}
console.log("botguard2", typeof win.botguard?.a);

let el = win.document.querySelector("#identifierId");
if (!el) {
  el = win.document.createElement("input");
  el.id = "identifierId";
  el.type = "text";
  el.autocomplete = "username webauthn";
  win.document.body.appendChild(el);
}
for (let i = 0; i < acc.email.length; i++) {
  const ch = acc.email[i];
  el.value = acc.email.slice(0, i + 1);
  el.setAttribute("data-initial-value", el.value);
  el.dispatchEvent(new win.KeyboardEvent("keydown", { key: ch, bubbles: true }));
  el.dispatchEvent(
    new (win.InputEvent || win.Event)("input", {
      bubbles: true,
      data: ch,
      inputType: "insertText",
    })
  );
}
el.value = acc.email;
el.setAttribute("data-initial-value", acc.email);

const bg = win.botguard;
const emptyFns = [() => {}, () => {}, () => {}, () => {}];
const token = await new Promise((resolve) => {
  if (!bg?.a) return resolve(null);
  const t = setTimeout(() => resolve(null), 22000);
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
    console.log("a throw", e.message);
    clearTimeout(t);
    return resolve(null);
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
  }, 4500);
});
console.log("token", token?.slice(0, 40), token?.length, token?.startsWith("!"));

if (!token?.startsWith("!")) {
  writeFileSync(
    SCRATCH + "/full_script_load_mi.json",
    JSON.stringify({ mint: false, errors: errors.slice(0, 10), fetched: loader.fetched.slice(0, 20) }, null, 2)
  );
  process.exit(2);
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
  pwd: /challenge\/pwd/.test(miText),
  len: token.length,
  fetched: loader.fetched.length,
};
console.log(JSON.stringify(out));
writeFileSync(SCRATCH + "/full_script_load_mi.json", JSON.stringify(out, null, 2));
process.exit(TL ? 0 : 1);
