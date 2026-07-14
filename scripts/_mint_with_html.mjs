/**
 * Test: mint BotGuard inside jsdom populated with real identifier HTML.
 * Hypothesis: short tokens because empty DOM / missing page signals.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { JSDOM } from "jsdom";
import { createFingerprintEnv, CHROME_UA, applyChromeFingerprint } from "../src/env.js";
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
import { buildMi613eParams, parseWrbFr, extractTL } from "../src/protocolLoginZero.js";
import { OPENAUTH, RPC } from "../src/env.js";
import { parseAccounts } from "../src/accountParser.js";

const SCRATCH = "C:/Users/93715/AppData/Local/Temp/grok-goal-67a1457cd9bc/implementer";
const EMAIL = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0].email;

// Fresh HTML + live session
installProxy(resolveProxy());
const jar = new CookieJar();
const authUrl = OPENAUTH.authorizeBase + "m" + Math.random().toString(36).slice(2);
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
writeFileSync(SCRATCH + "/mint_html_live.html", html);
const pack = extractBotguardPack(html);
const wiz = extractWizContext(html, pageUrl);
console.log("html", html.length, "prog", pack.program.length, "wiz.dsh", wiz.dsh);

async function mintInDom(label, useFullHtml) {
  let window;
  if (useFullHtml) {
    // Load real HTML into JSDOM then apply fingerprint patches
    const dom = new JSDOM(html, {
      url: pageUrl,
      pretendToBeVisual: true,
      runScripts: "outside-only",
      resources: "usable",
    });
    window = dom.window;
    // apply chrome fingerprint if exported
    if (typeof applyChromeFingerprint === "function") {
      applyChromeFingerprint(window);
    } else {
      // use createFingerprintEnv style — re-import path
      const env = await createFingerprintEnv({ url: pageUrl, userAgent: CHROME_UA, html });
      window = env.window;
    }
  } else {
    const env = await createFingerprintEnv({ url: pageUrl, userAgent: CHROME_UA });
    window = env.window;
  }

  // Prefer createFingerprintEnv with html option if we add it
  try {
    window.eval(pack.interpreter);
  } catch (e) {
    return { label, err: "interp " + e.message };
  }
  const bg = window.botguard;
  if (!bg?.a) return { label, err: "no bg.a" };

  const body = window.document.body;
  // Simulate some activity
  try {
    body.dispatchEvent(new window.MouseEvent("mousemove", { clientX: 100, clientY: 200, bubbles: true }));
    body.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    const input = window.document.querySelector("#identifierId") || window.document.createElement("input");
    if (!input.id) {
      input.id = "identifierId";
      input.type = "email";
      body.appendChild(input);
    }
    input.value = EMAIL;
    input.dispatchEvent(new window.Event("input", { bubbles: true }));
  } catch {}

  return new Promise((resolve) => {
    const t = setTimeout(() => resolve({ label, err: "timeout" }), 20000);
    try {
      bg.a(
        pack.program,
        function (asyncSnap) {
          if (typeof asyncSnap === "function") {
            // delay snap like user typing
            setTimeout(() => {
              try {
                asyncSnap(
                  (tok) => {
                    clearTimeout(t);
                    resolve({
                      label,
                      len: String(tok).length,
                      bang: String(tok).startsWith("!"),
                      head: String(tok).slice(0, 50),
                      token: String(tok),
                    });
                  },
                  [null, null, null, null]
                );
              } catch (e) {
                clearTimeout(t);
                resolve({ label, err: e.message });
              }
            }, 500);
          }
        },
        true,
        body,
        () => {},
        [[], []]
      );
    } catch (e) {
      clearTimeout(t);
      resolve({ label, err: e.message });
    }
  });
}

// Test createFingerprintEnv with html content injected
async function mintWithHtmlOption() {
  // Manually: create env then write HTML into document
  const { window } = await createFingerprintEnv({ url: pageUrl, userAgent: CHROME_UA });
  // Replace body content with key form elements from real page
  window.document.open();
  // can't easily reparse full html; inject critical nodes
  window.document.documentElement.innerHTML = html
    .replace(/^[\s\S]*?<html[^>]*>/i, "")
    .replace(/<\/html>[\s\S]*$/i, "");
  // re-apply? 
  try {
    window.eval(pack.interpreter);
  } catch (e) {
    return { label: "html-inject", err: e.message };
  }
  const bg = window.botguard;
  const body = window.document.body;
  return new Promise((resolve) => {
    const t = setTimeout(() => resolve({ label: "html-inject", err: "timeout" }), 20000);
    bg.a(
      pack.program,
      (asyncSnap) => {
        if (typeof asyncSnap === "function") {
          setTimeout(() => {
            asyncSnap((tok) => {
              clearTimeout(t);
              resolve({
                label: "html-inject",
                len: String(tok).length,
                bang: String(tok).startsWith("!"),
                head: String(tok).slice(0, 50),
                token: String(tok),
              });
            }, [null, null, null, null]);
          }, 800);
        }
      },
      true,
      body,
      () => {},
      [[], []],
      "",
      true,
      {}
    );
  });
}

// Baseline via existing mint
import { mintBotguardToken } from "../src/botguardMint.js";
pack.pageUrl = pageUrl;
const base = await mintBotguardToken(pack);
console.log("baseline", { bang: base.bang, len: base.token?.length });

const inj = await mintWithHtmlOption();
console.log("html-inject", { len: inj.len, bang: inj.bang, err: inj.err, head: inj.head });

// Try MI with longest token we got
const tokens = [
  { label: "base", token: base.token },
  { label: "inj", token: inj.token },
].filter((t) => t.token?.startsWith("!"));

// pick longest
tokens.sort((a, b) => (b.token?.length || 0) - (a.token?.length || 0));
console.log(
  "candidates",
  tokens.map((t) => t.label + ":" + t.token.length)
);

for (const { label, token } of tokens.slice(0, 2)) {
  const miParams = buildMi613eParams({ email: EMAIL, bgToken: token, wiz });
  miParams[21] = "CN";
  miParams[23] = ["", "", 0];
  // p37[4]: generate random EC-like 65 bytes (version 4)
  const buf = Buffer.alloc(65);
  buf[0] = 4;
  for (let i = 1; i < 65; i++) buf[i] = (Math.random() * 256) | 0;
  miParams[37][4] = buf.toString("base64");

  const miUrl = batchUrl({
    rpcids: RPC.email,
    sourcePath: RPC.sourceIdentifier,
    fSid: wiz.fSid,
    bl: wiz.bl,
    dsh: wiz.dsh,
  });
  const miBody = batchBody(RPC.email, miParams, wiz.at);
  const miRes = await googleBatch(jar, {
    url: miUrl,
    dsh: wiz.dsh,
    body: miBody,
    referer: pageUrl,
  });
  const miText = await miRes.text();
  const parsed = parseWrbFr(miText, RPC.email);
  const TL = extractTL(parsed?.data);
  console.log("MI", label, {
    hasTL: !!TL,
    uicd: miText.includes("gf.uicd"),
    pwd: miText.includes("challenge/pwd"),
    head: miText.replace(/\n/g, "|").slice(0, 200),
  });
  if (TL) {
    writeFileSync(SCRATCH + "/MI_SUCCESS_TL.txt", TL);
    break;
  }
}
