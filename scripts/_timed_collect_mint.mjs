/**
 * Align jsdom mint timing/signature to chrome natural path:
 * - longer collect
 * - bg.f interaction pulses
 * - more mouse/keyboard noise during collect
 * - multiple async snaps, pick chrome-length band
 * Then MI accept probe.
 */
import { readFileSync, writeFileSync } from "node:fs";
import {
  CookieJar, resolveProxy, installProxy, jarFetch, absUrl, batchUrl, batchBody, googleBatch,
} from "../src/httpJar.js";
import { extractBotguardPack, extractWizContext } from "../src/botguardMint.js";
import { createFingerprintEnv, OPENAUTH, RPC, CHROME_UA } from "../src/env.js";
import { assertMiAcceptsToken, buildMi613eParams } from "../src/protocolLoginZero.js";
import { parseAccounts } from "../src/accountParser.js";

const SCRATCH =
  "C:/Users/93715/AppData/Local/Temp/grok-goal-67a1457cd9bc/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
installProxy(resolveProxy());

const jar = new CookieJar();
const authUrl = OPENAUTH.authorizeBase + "tm" + Math.random().toString(36).slice(2);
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
const wiz = extractWizContext(html, pageUrl);
const pack = extractBotguardPack(html);
const cookie = jar.header(pageUrl);

const { window: w } = await createFingerprintEnv({
  url: pageUrl,
  html: html.replace(/<script\b([^>]*)\bsrc\s*=\s*(["'])[^"']*\2([^>]*)>\s*<\/script>/gi, ""),
  userAgent: CHROME_UA,
});
for (const part of (cookie || "").split(";")) {
  const t = part.trim();
  if (t) try { w.document.cookie = t + "; path=/"; } catch {}
}

// Eval ALL inlines including ds:4 (has botguard install + program)
const re = /<script(\s[^>]*)?>([\s\S]*?)<\/script>/gi;
let m;
while ((m = re.exec(html))) {
  if (/\bsrc\s*=/i.test(m[1] || "")) continue;
  const code = m[2];
  if (!code || code.trim().length < 5) continue;
  try { w.eval(code); } catch {}
}
if (typeof w.botguard?.a !== "function") {
  w.eval(pack.interpreter);
}

// Identifier field + realistic typing
let el = w.document.querySelector("#identifierId");
if (!el) {
  el = w.document.createElement("input");
  el.id = "identifierId";
  el.type = "text";
  el.name = "identifier";
  el.autocomplete = "username webauthn";
  el.className = "whsOnd zHQkBf";
  el.setAttribute("jsname", "YPqjbf");
  w.document.body.appendChild(el);
}
const email = acc.email;
el.focus?.();
try { w.botguard.f?.(() => {}); } catch {}
for (let i = 0; i < email.length; i++) {
  const ch = email[i];
  const partial = email.slice(0, i + 1);
  el.value = partial;
  el.setAttribute("data-initial-value", partial);
  try {
    el.dispatchEvent(new w.KeyboardEvent("keydown", { key: ch, bubbles: true }));
    el.dispatchEvent(new (w.InputEvent || w.Event)("input", { bubbles: true, data: ch, inputType: "insertText" }));
    el.dispatchEvent(new w.KeyboardEvent("keyup", { key: ch, bubbles: true }));
  } catch {
    try { el.dispatchEvent(new w.Event("input", { bubbles: true })); } catch {}
  }
  try {
    w.document.body.dispatchEvent(
      new w.MouseEvent("mousemove", {
        clientX: 100 + i * 4,
        clientY: 200 + (i % 11),
        bubbles: true,
      })
    );
  } catch {}
  await new Promise((r) => setTimeout(r, 18 + (i % 7)));
  if (i % 5 === 0) {
    try { w.botguard.f?.(() => {}); } catch {}
  }
}
el.value = email;
el.setAttribute("data-initial-value", email);
try {
  el.setSelectionRange?.(email.length, email.length);
  el.dispatchEvent(new w.Event("change", { bubbles: true }));
} catch {}

// Warm collect with interaction pulses (chrome natural is longer)
const COLLECT = 6000;
const start = Date.now();
while (Date.now() - start < COLLECT) {
  try {
    w.botguard.f?.(() => {});
    w.document.body.dispatchEvent(
      new w.MouseEvent("mousemove", {
        clientX: 120 + ((Date.now() / 30) % 200),
        clientY: 180 + ((Date.now() / 40) % 80),
        bubbles: true,
      })
    );
    // force UA / screen reads like chrome does
    void w.navigator.userAgent;
    void w.navigator.hardwareConcurrency;
    void w.screen.width;
    void w.screen.height;
    void w.performance.now();
  } catch {}
  await new Promise((r) => setTimeout(r, 50));
}

// Mint with natural signature
const emptyFns = [() => {}, () => {}, () => {}, () => {}];
const tokens = [];
const token = await new Promise((resolve) => {
  const t = setTimeout(() => resolve(null), 20000);
  let snap = null;
  let ret = null;
  try {
    ret = w.botguard.a(
      pack.program,
      (s) => { if (typeof s === "function") snap = s; },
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
    return resolve(null);
  }
  // continue interaction during snap wait
  const pulse = setInterval(() => {
    try {
      w.botguard.f?.(() => {});
      void w.navigator.userAgent;
      void w.performance.now();
    } catch {}
  }, 80);
  // poll ret0
  let polls = 0;
  const piv = setInterval(() => {
    polls++;
    try {
      if (Array.isArray(ret) && typeof ret[0] === "function") {
        const s = ret[0](() => {});
        if (typeof s === "string" && s.startsWith("!") && s.length > 800) {
          tokens.push({ via: "ret0", len: s.length, t: s });
        }
      }
    } catch {}
    if (polls > 50) clearInterval(piv);
  }, 100);
  setTimeout(() => {
    if (typeof snap === "function") {
      // multiple snaps like chrome may re-collect
      const snaps = [0, 800, 1600];
      let left = snaps.length;
      for (const delay of snaps) {
        setTimeout(() => {
          try {
            snap((tok) => {
              if (typeof tok === "string" && tok.startsWith("!") && tok.length > 800) {
                tokens.push({ via: "async" + delay, len: tok.length, t: tok });
              }
              left--;
              if (left <= 0) {
                clearInterval(pulse);
                clearInterval(piv);
                clearTimeout(t);
                // pick closest to chrome ~1668
                tokens.sort((a, b) => Math.abs(a.len - 1668) - Math.abs(b.len - 1668));
                resolve(tokens[0]?.t || null);
              }
            }, [null, null, null, null]);
          } catch {
            left--;
            if (left <= 0) {
              clearInterval(pulse);
              clearInterval(piv);
              clearTimeout(t);
              tokens.sort((a, b) => Math.abs(a.len - 1668) - Math.abs(b.len - 1668));
              resolve(tokens[0]?.t || null);
            }
          }
        }, delay);
      }
    } else {
      setTimeout(() => {
        clearInterval(pulse);
        clearInterval(piv);
        clearTimeout(t);
        tokens.sort((a, b) => Math.abs(a.len - 1668) - Math.abs(b.len - 1668));
        resolve(tokens[0]?.t || null);
      }, 5000);
    }
  }, 500);
});

const out = {
  engine: "jsdom",
  bang: !!(token && token.startsWith("!") && token.length > 800),
  tokenLen: token?.length || 0,
  tokenHead: token?.slice(0, 48) || null,
  tokensN: tokens.length,
  tokenLens: tokens.map((x) => ({ via: x.via, len: x.len })),
  bgKeys: w.botguard ? Object.keys(w.botguard) : [],
};

if (out.bang) {
  const miParams = buildMi613eParams({ email: acc.email, bgToken: token, wiz });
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
  Object.assign(out, assertMiAcceptsToken(miText));
  out.miStatus = miRes.status;
  writeFileSync(
    SCRATCH + "/mint-accept.json",
    JSON.stringify({ ...out, via: "timed-collect", ts: Date.now() }, null, 2)
  );
}

writeFileSync(SCRATCH + "/timed_mint.json", JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
process.exit(out.TL ? 0 : 1);
