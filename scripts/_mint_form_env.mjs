import { readFileSync, writeFileSync } from "node:fs";
import jsdom from "jsdom";
const { JSDOM, VirtualConsole } = jsdom;
import { applyChromeFingerprint, CHROME_UA } from "../src/env.js";
import { extractBotguardPack, extractWizContext } from "../src/botguardMint.js";
import { buildMi613eParams, parseWrbFr, extractTL } from "../src/protocolLoginZero.js";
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

const shell = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>登录 - Google 账号</title></head>
<body>
  <div id="initialView">
    <form>
      <input id="identifierId" type="email" name="identifier" autocomplete="username" />
      <button id="identifierNext" type="button">下一步</button>
    </form>
  </div>
</body></html>`;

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
win.WIZ_global_data = {
  SNlM0e: wiz.at,
  FdrFJe: wiz.fSid,
  cfb2h: wiz.bl,
  Qzxixc: wiz.dsh,
};
win.document.fonts = {
  check: () => true,
  ready: Promise.resolve(),
  addEventListener() {},
  removeEventListener() {},
  status: "loaded",
  size: 0,
  values: () => [][Symbol.iterator](),
  forEach() {},
};

win.eval(pack.interpreter);
const bg = win.botguard;
const emptyFns = [() => {}, () => {}, () => {}, () => {}];
const body = win.document.body;
const input = win.document.querySelector("#identifierId");

for (let i = 0; i < 40; i++) {
  body.dispatchEvent(
    new win.MouseEvent("mousemove", { clientX: 100 + i * 5, clientY: 200 + i * 2, bubbles: true })
  );
  input.focus();
  input.value = EMAIL.slice(0, Math.min(EMAIL.length, 3 + i));
  input.dispatchEvent(new win.Event("input", { bubbles: true }));
  input.dispatchEvent(new win.KeyboardEvent("keydown", { key: EMAIL[i % EMAIL.length] || "a", bubbles: true }));
}
await new Promise((r) => setTimeout(r, 800));

const token = await new Promise((resolve) => {
  const t = setTimeout(() => resolve(null), 15000);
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
  const iv = setInterval(() => {
    try {
      body.dispatchEvent(
        new win.MouseEvent("mousemove", {
          clientX: Math.random() * 800,
          clientY: Math.random() * 600,
          bubbles: true,
        })
      );
    } catch {}
  }, 40);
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
  }, 3000);
});
console.log("token", token?.length, token?.startsWith("!"), token?.slice(0, 40));

if (token?.startsWith("!")) {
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
  writeFileSync(SCRATCH + "/form_env_mi.txt", miText);
  const TL = extractTL(parseWrbFr(miText, RPC.email)?.data);
  console.log("MI", {
    TL: !!TL,
    uicd: miText.includes("gf.uicd"),
    pwd: miText.includes("challenge/pwd") || miText.includes("challenge\\/pwd"),
    head: miText.replace(/\n/g, "|").slice(0, 220),
  });
  process.exit(TL ? 0 : 3);
}
process.exit(2);
