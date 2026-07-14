/**
 * Test whether delaying asyncSnap after a() (and simulating activity)
 * produces longer BotGuard tokens closer to Chrome's ~2400.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { createFingerprintEnv, CHROME_UA } from "../src/env.js";
import { extractBotguardPack } from "../src/botguardMint.js";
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

installProxy(resolveProxy());
const jar = new CookieJar();
const authUrl = OPENAUTH.authorizeBase + "d" + Math.random().toString(36).slice(2);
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
pack.pageUrl = pageUrl;
const { extractWizContext } = await import("../src/botguardMint.js");
const wiz = extractWizContext(html, pageUrl);

async function mintDelayed(delayMs) {
  const { window } = await createFingerprintEnv({ url: pageUrl, userAgent: CHROME_UA });
  window.eval(pack.interpreter);
  const bg = window.botguard;
  const body = window.document.body;
  // inject identifier form
  const form = window.document.createElement("form");
  const input = window.document.createElement("input");
  input.id = "identifierId";
  input.type = "email";
  input.name = "identifier";
  form.appendChild(input);
  body.appendChild(form);

  return new Promise((resolve) => {
    const t = setTimeout(() => resolve({ err: "timeout", delayMs }), 30000);
    let asyncSnapFn = null;
    bg.a(
      pack.program,
      function (asyncSnap) {
        asyncSnapFn = asyncSnap;
      },
      true,
      body,
      () => {},
      [[], []],
      "",
      true,
      {}
    );

    // activity loop
    const act = setInterval(() => {
      try {
        body.dispatchEvent(
          new window.MouseEvent("mousemove", {
            clientX: 50 + Math.random() * 400,
            clientY: 50 + Math.random() * 300,
            bubbles: true,
          })
        );
        input.value = EMAIL.slice(0, Math.min(EMAIL.length, 3 + Math.floor(Math.random() * 20)));
        input.dispatchEvent(new window.Event("input", { bubbles: true }));
        input.dispatchEvent(new window.KeyboardEvent("keydown", { key: "a", bubbles: true }));
      } catch {}
    }, 100);

    setTimeout(() => {
      clearInterval(act);
      if (typeof asyncSnapFn !== "function") {
        clearTimeout(t);
        return resolve({ err: "no snap", delayMs });
      }
      try {
        asyncSnapFn(
          (tok) => {
            clearTimeout(t);
            resolve({
              delayMs,
              len: String(tok).length,
              bang: String(tok).startsWith("!"),
              head: String(tok).slice(0, 40),
              token: String(tok),
            });
          },
          [null, null, null, null]
        );
      } catch (e) {
        clearTimeout(t);
        resolve({ err: e.message, delayMs });
      }
    }, delayMs);
  });
}

const results = [];
for (const d of [0, 500, 1500, 3000, 5000]) {
  const r = await mintDelayed(d);
  results.push({ delayMs: d, len: r.len, bang: r.bang, err: r.err, head: r.head });
  console.log(JSON.stringify(results[results.length - 1]));
}

// take longest and try MI
results.sort((a, b) => (b.len || 0) - (a.len || 0));
const bestDelay = results[0]?.delayMs ?? 3000;
const best = await mintDelayed(bestDelay);
console.log("best token", best.len, best.bang);

if (best.token) {
  const miParams = buildMi613eParams({ email: EMAIL, bgToken: best.token, wiz });
  miParams[21] = "CN";
  miParams[23] = ["", "", 0];
  // force state/nonce deep replace
  const s = JSON.stringify(miParams);
  // already patched by function

  const miUrl = batchUrl({
    rpcids: RPC.email,
    sourcePath: RPC.sourceIdentifier,
    fSid: wiz.fSid,
    bl: wiz.bl,
    dsh: wiz.dsh,
  });
  const miBody = batchBody(RPC.email, miParams, wiz.at);
  const miRes = await googleBatch(jar, { url: miUrl, dsh: wiz.dsh, body: miBody, referer: pageUrl });
  const miText = await miRes.text();
  const parsed = parseWrbFr(miText, RPC.email);
  const TL = extractTL(parsed?.data);
  console.log("MI result", {
    TL: TL?.slice(0, 30),
    uicd: miText.includes("gf.uicd"),
    pwd: miText.includes("challenge/pwd") || miText.includes("challenge\\/pwd"),
    head: miText.replace(/\n/g, "|").slice(0, 250),
  });
  writeFileSync(SCRATCH + "/mint_delay.json", JSON.stringify({ results, best: { len: best.len }, TL }, null, 2));
}
