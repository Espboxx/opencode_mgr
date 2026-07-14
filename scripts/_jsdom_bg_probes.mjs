/**
 * Log what BotGuard probes during jsdom mint — compare to chrome_bg_signals.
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
} from "../src/httpJar.js";
import { OPENAUTH } from "../src/env.js";
import { parseAccounts } from "../src/accountParser.js";

const SCRATCH = "C:/Users/93715/AppData/Local/Temp/grok-goal-67a1457cd9bc/implementer";
const EMAIL = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0].email;

installProxy(resolveProxy());
const jar = new CookieJar();
const authUrl = OPENAUTH.authorizeBase + "jp" + Math.random().toString(36).slice(2);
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

const { window } = await createFingerprintEnv({ url: pageUrl, userAgent: CHROME_UA });
const log = [];
const push = (o) => {
  if (log.length < 3000) log.push(o);
};

// Hook canvas getContext
const HTMLCanvas = window.HTMLCanvasElement;
if (HTMLCanvas?.prototype) {
  const ogc = HTMLCanvas.prototype.getContext;
  HTMLCanvas.prototype.getContext = function (type, ...rest) {
    push({ k: "getContext", type: String(type), w: this.width, h: this.height });
    const ctx = ogc.call(this, type, ...rest);
    if (ctx && /webgl/i.test(String(type)) && !ctx.__h) {
      ctx.__h = true;
      const ogp = ctx.getParameter?.bind(ctx);
      if (ogp) {
        ctx.getParameter = function (p) {
          const r = ogp(p);
          push({
            k: "gl.getParameter",
            p,
            r: typeof r === "string" ? r.slice(0, 140) : r,
          });
          return r;
        };
      }
      const oge = ctx.getExtension?.bind(ctx);
      if (oge) {
        ctx.getExtension = function (n) {
          const r = oge(n);
          push({ k: "gl.getExtension", n, ok: !!r });
          return r;
        };
      }
    }
    return ctx;
  };
}

// Hook navigator key props
for (const p of [
  "userAgent",
  "platform",
  "languages",
  "hardwareConcurrency",
  "deviceMemory",
  "webdriver",
  "plugins",
  "maxTouchPoints",
]) {
  try {
    const desc = Object.getOwnPropertyDescriptor(window.Navigator.prototype, p);
    if (desc?.get) {
      Object.defineProperty(window.navigator, p, {
        configurable: true,
        get() {
          const v = desc.get.call(this);
          push({ k: "nav." + p, v: typeof v === "object" ? typeof v : v });
          return v;
        },
      });
    }
  } catch {}
}

// Hook crypto
if (window.crypto?.subtle?.digest) {
  const od = window.crypto.subtle.digest.bind(window.crypto.subtle);
  window.crypto.subtle.digest = function (algo, data) {
    push({ k: "subtle.digest", algo: String(algo), n: data?.byteLength || data?.length });
    return od(algo, data);
  };
}

// form field
const input = window.document.createElement("input");
input.id = "identifierId";
input.type = "text";
input.name = "identifier";
input.className = "whsOnd zHQkBf";
input.autocomplete = "username webauthn";
window.document.body.appendChild(input);
input.value = EMAIL;
input.setAttribute("data-initial-value", EMAIL);

window.eval(pack.interpreter);
const bg = window.botguard;
const emptyFns = [() => {}, () => {}, () => {}, () => {}];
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
  setTimeout(() => {
    // re-assert email
    input.value = EMAIL;
    input.setAttribute("data-initial-value", EMAIL);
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

const counts = {};
for (const e of log) counts[e.k] = (counts[e.k] || 0) + 1;
console.log("token", token?.length, token?.startsWith("!"));
console.log("counts", counts);
console.log(
  "gl",
  log.filter((e) => e.k.startsWith("gl.")).slice(0, 20)
);
console.log(
  "nav",
  log.filter((e) => e.k.startsWith("nav.")).slice(0, 30)
);
writeFileSync(
  SCRATCH + "/jsdom_bg_probes.json",
  JSON.stringify({ tokenLen: token?.length, bang: token?.startsWith("!"), counts, log: log.slice(0, 200) }, null, 2)
);
