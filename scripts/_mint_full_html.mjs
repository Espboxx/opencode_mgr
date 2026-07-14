/**
 * Load full identifier HTML into jsdom (runScripts), let page init BotGuard,
 * then trigger identifier submit path if possible — or find warm snapshot.
 */
import { readFileSync, writeFileSync } from "node:fs";
import jsdom from "jsdom";
const { JSDOM, VirtualConsole } = jsdom;
import { applyChromeFingerprint, CHROME_UA } from "../src/env.js";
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
import { buildMi613eParams, parseWrbFr, extractTL } from "../src/protocolLoginZero.js";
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
console.log("html", html.length, "prog", pack.program.length);

// Resource loader that blocks external scripts (too heavy / will fail) but allows nothing
// Instead: inject only interpreter into full HTML shell
const shell = html
  // neutralize remote script src to avoid network storm
  .replace(/<script\b[^>]*\bsrc=/gi, "<script data-blocked-src=")
  // keep inline scripts
  ;

const vc = new VirtualConsole();
vc.on("jsdomError", (e) => {
  /* silence */
});
vc.on("error", () => {});

const dom = new JSDOM(shell, {
  url: pageUrl,
  pretendToBeVisual: true,
  runScripts: "dangerously",
  resources: "usable",
  virtualConsole: vc,
  beforeParse(window) {
    applyChromeFingerprint(window, { userAgent: CHROME_UA });
  },
});
const win = dom.window;
applyChromeFingerprint(win, { userAgent: CHROME_UA });

// eval interpreter
try {
  win.eval(pack.interpreter);
  console.log("interpreter ok, bg", typeof win.botguard, win.botguard && Object.keys(win.botguard));
} catch (e) {
  console.log("interpreter err", e.message);
}

// simulate activity + mint with natural args after delay
const body = win.document.body;
const input = win.document.createElement("input");
input.id = "identifierId";
input.type = "email";
body.appendChild(input);

const emptyFns = [() => {}, () => {}, () => {}, () => {}];
const bg = win.botguard;

// Try: init a() once, wait, then ret[0] poll (warm instance)
const token = await new Promise((resolve) => {
  const t = setTimeout(() => resolve(null), 20000);
  if (!bg?.a) {
    clearTimeout(t);
    return resolve(null);
  }
  let best = null;
  let snap = null;
  const ret = bg.a(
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

  const ivAct = setInterval(() => {
    try {
      body.dispatchEvent(
        new win.MouseEvent("mousemove", {
          clientX: Math.random() * 800,
          clientY: Math.random() * 600,
          bubbles: true,
        })
      );
      input.value = EMAIL.slice(0, 5 + ((Math.random() * 10) | 0));
      input.dispatchEvent(new win.Event("input", { bubbles: true }));
    } catch {}
  }, 50);

  // poll ret0 for growing token
  let n = 0;
  const iv = setInterval(() => {
    n++;
    if (Array.isArray(ret) && typeof ret[0] === "function") {
      try {
        const s = ret[0](() => {});
        if (typeof s === "string" && s.startsWith("!")) {
          if (!best || s.length > best.length) best = s;
        }
      } catch {}
    }
    if (n >= 50) {
      clearInterval(iv);
      clearInterval(ivAct);
      // also try snap once
      if (typeof snap === "function") {
        try {
          snap((tok) => {
            const s = String(tok);
            if (s.startsWith("!") && (!best || s.length > best.length)) best = s;
            clearTimeout(t);
            resolve(best);
          }, [null, null, null, null]);
          return;
        } catch {}
      }
      clearTimeout(t);
      resolve(best);
    }
  }, 100);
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
  writeFileSync(SCRATCH + "/full_html_mi.txt", miText);
  const TL = extractTL(parseWrbFr(miText, RPC.email)?.data);
  console.log("MI", {
    TL: !!TL,
    uicd: miText.includes("gf.uicd"),
    pwd: miText.includes("challenge/pwd") || miText.includes("challenge\\/pwd"),
    head: miText.replace(/\n/g, "|").slice(0, 250),
  });
  process.exit(TL ? 0 : 3);
}
process.exit(2);
