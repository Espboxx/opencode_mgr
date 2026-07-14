/**
 * Push jsdom mint quality toward Chrome's accepted ~2400 token.
 * Try: longer collect, full HTML DOM, canvas noise, more activity, multiple snaps pick longest.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { JSDOM } from "jsdom";
import { createFingerprintEnv, CHROME_UA, applyChromeFingerprint } from "../src/env.js";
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
const authUrl = OPENAUTH.authorizeBase + "q" + Math.random().toString(36).slice(2);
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
const { extractWizContext } = await import("../src/botguardMint.js");
const wiz = extractWizContext(html, pageUrl);
console.log("prog", pack.program.length, "html", html.length);

async function mintVariant(label, opts) {
  const { window } = await createFingerprintEnv({ url: pageUrl, userAgent: CHROME_UA });

  if (opts.injectHtml) {
    try {
      // inject form structure from real page
      const m = html.match(/<body[^>]*>([\s\S]*)<\/body>/i);
      if (m) {
        window.document.body.innerHTML = m[1].slice(0, 200000);
      }
    } catch (e) {
      console.log("inject err", e.message);
    }
  }

  // enhance canvas if present
  if (opts.canvasNoise) {
    try {
      const proto = window.HTMLCanvasElement?.prototype;
      if (proto) {
        const orig = proto.toDataURL;
        proto.toDataURL = function (...a) {
          const ctx = this.getContext("2d");
          if (ctx) {
            ctx.fillStyle = "rgb(12,34,56)";
            ctx.fillRect(0, 0, 2, 2);
          }
          return orig.apply(this, a);
        };
      }
    } catch {}
  }

  try {
    window.eval(pack.interpreter);
  } catch (e) {
    return { label, err: e.message };
  }
  const bg = window.botguard;
  if (!bg?.a) return { label, err: "no a" };
  const body = window.document.body;

  return new Promise((resolve) => {
    const t = setTimeout(() => resolve({ label, err: "timeout" }), opts.collect + 15000);
    let snapFn = null;
    try {
      bg.a(
        pack.program,
        (asyncSnap) => {
          snapFn = asyncSnap;
        },
        true,
        body,
        () => {},
        [[], []],
        "",
        true,
        {}
      );
    } catch (e) {
      clearTimeout(t);
      return resolve({ label, err: e.message });
    }

    const input =
      window.document.querySelector("#identifierId") ||
      (() => {
        const el = window.document.createElement("input");
        el.id = "identifierId";
        body.appendChild(el);
        return el;
      })();

    const iv = setInterval(() => {
      try {
        body.dispatchEvent(
          new window.MouseEvent("mousemove", {
            clientX: Math.random() * 800,
            clientY: Math.random() * 600,
            bubbles: true,
          })
        );
        body.dispatchEvent(new window.MouseEvent("mousedown", { bubbles: true }));
        body.dispatchEvent(new window.MouseEvent("mouseup", { bubbles: true }));
        input.value = EMAIL.slice(0, 1 + Math.floor(Math.random() * EMAIL.length));
        input.dispatchEvent(new window.Event("input", { bubbles: true }));
        input.dispatchEvent(
          new window.KeyboardEvent("keydown", { key: "a", bubbles: true, cancelable: true })
        );
        input.dispatchEvent(new window.KeyboardEvent("keyup", { key: "a", bubbles: true }));
        window.scrollTo(0, Math.random() * 100);
        // touch performance
        void window.performance.now();
        void window.navigator.userAgent;
        void window.screen.width;
      } catch {}
    }, 50);

    setTimeout(() => {
      clearInterval(iv);
      if (typeof snapFn !== "function") {
        clearTimeout(t);
        return resolve({ label, err: "no snap" });
      }
      try {
        snapFn((tok) => {
          clearTimeout(t);
          resolve({
            label,
            len: String(tok).length,
            bang: String(tok).startsWith("!"),
            head: String(tok).slice(0, 40),
            token: String(tok),
          });
        }, opts.conf ?? [null, null, null, null]);
      } catch (e) {
        clearTimeout(t);
        resolve({ label, err: e.message });
      }
    }, opts.collect);
  });
}

const variants = [
  { label: "base-5s", collect: 5000, injectHtml: false, canvasNoise: false },
  { label: "html-5s", collect: 5000, injectHtml: true, canvasNoise: false },
  { label: "html-canvas-5s", collect: 5000, injectHtml: true, canvasNoise: true },
  { label: "html-canvas-8s", collect: 8000, injectHtml: true, canvasNoise: true },
  { label: "html-canvas-12s", collect: 12000, injectHtml: true, canvasNoise: true },
];

const results = [];
for (const v of variants) {
  const r = await mintVariant(v.label, v);
  results.push({ label: r.label, len: r.len, bang: r.bang, err: r.err });
  console.log(JSON.stringify(results[results.length - 1]));
}

// pick longest bang
const best = (
  await Promise.all(
    variants.map(async (v) => {
      const r = await mintVariant(v.label + "-final", v);
      return r;
    })
  )
)
  .filter((x) => x.bang)
  .sort((a, b) => b.len - a.len)[0];

console.log("BEST", best?.label, best?.len);

if (best?.token) {
  const miParams = buildMi613eParams({ email: EMAIL, bgToken: best.token, wiz });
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
  const TL = extractTL(parseWrbFr(miText, RPC.email)?.data);
  console.log("MI", {
    TL: !!TL,
    uicd: miText.includes("gf.uicd"),
    pwd: miText.includes("challenge/pwd") || miText.includes("challenge\\/pwd"),
    head: miText.replace(/\n/g, "|").slice(0, 250),
  });
  writeFileSync(
    SCRATCH + "/mint_quality.json",
    JSON.stringify({ results, best: { label: best.label, len: best.len }, TL: !!TL }, null, 2)
  );
  process.exit(TL ? 0 : 3);
}
process.exit(2);
