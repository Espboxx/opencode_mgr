/**
 * Capture stack for performance.now during jsdom mint.
 * path_c_host_hits: chrome perf.now=0, jsdom=1 — find caller.
 */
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
  createFingerprintEnv,
  CHROME_UA,
  OPENAUTH,
  RPC,
} from "../src/env.js";
import {
  assertMiAcceptsToken,
  buildMi613eParams,
} from "../src/protocolLoginZero.js";
import { parseAccounts } from "../src/accountParser.js";

const S =
  "C:/Users/93715/AppData/Local/Temp/grok-goal-9fa9d0f211cd/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
installProxy(resolveProxy());

const jar = new CookieJar();
const authUrl =
  OPENAUTH.authorizeBase + "tps" + Math.random().toString(36).slice(2);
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
const shell = html.replace(
  /<script\b([^>]*)\bsrc\s*=\s*(["'])([^"']*)\2([^>]*)>\s*<\/script>/gi,
  (full, pre, q, src, post) => {
    const attrs = String(pre) + String(post);
    if (/\bid\s*=\s*["']base-js["']/i.test(attrs)) return full;
    return "";
  }
);

const { window: w } = await createFingerprintEnv({
  url: pageUrl,
  html: shell,
  userAgent: CHROME_UA,
});
for (const part of (jar.header(pageUrl) || "").split(";")) {
  const t = part.trim();
  if (t)
    try {
      w.document.cookie = t + "; path=/";
    } catch {}
}
Object.defineProperty(w, "outerWidth", { configurable: true, get: () => 1898 });
Object.defineProperty(w, "outerHeight", { configurable: true, get: () => 2058 });
Object.defineProperty(w, "innerWidth", { configurable: true, get: () => 1525 });
Object.defineProperty(w, "innerHeight", { configurable: true, get: () => 904 });

const stacks = [];
const op = w.performance.now.bind(w.performance);
w.performance.now = function now() {
  try {
    throw new Error("perf");
  } catch (e) {
    if (stacks.length < 5) {
      stacks.push(
        String(e.stack)
          .split("\n")
          .map((s) => s.trim())
          .filter(Boolean)
          .slice(0, 14)
      );
    }
  }
  return op();
};

const dprStacks = [];
try {
  const d = Object.getOwnPropertyDescriptor(w, "devicePixelRatio");
  const g = d?.get ? d.get.bind(w) : () => 1.5;
  Object.defineProperty(w, "devicePixelRatio", {
    configurable: true,
    get() {
      if (dprStacks.length < 5) {
        try {
          throw new Error("dpr");
        } catch (e) {
          dprStacks.push(
            String(e.stack)
              .split("\n")
              .map((s) => s.trim())
              .filter(Boolean)
              .slice(0, 10)
          );
        }
      }
      return g();
    },
  });
} catch {}

w.eval(pack.interpreter);
const bg = w.botguard;
let el = w.document.querySelector("#identifierId");
if (!el) {
  el = w.document.createElement("input");
  el.id = "identifierId";
  w.document.body.appendChild(el);
}
el.value = acc.email;
el.setAttribute("data-initial-value", acc.email);
stacks.length = 0;
dprStacks.length = 0;

const emptyFns = [() => {}, () => {}, () => {}, () => {}];
const jTok = await new Promise((resolve) => {
  const t = setTimeout(() => resolve(null), 16000);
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
    clearTimeout(t);
    return resolve("ERR:" + e.message);
  }
  setTimeout(() => {
    if (typeof snap === "function") {
      snap((t2) => {
        clearTimeout(t);
        resolve(String(t2));
      }, [null, null, null, null]);
    } else {
      clearTimeout(t);
      resolve(null);
    }
  }, 5500);
});

const p = buildMi613eParams({ email: acc.email, bgToken: jTok, wiz });
const url = batchUrl({
  rpcids: RPC.email,
  sourcePath: RPC.sourceIdentifier,
  fSid: wiz.fSid,
  bl: wiz.bl,
  dsh: wiz.dsh,
  hl: "zh-CN",
});
const body = batchBody(RPC.email, p, wiz.at);
const res = await googleBatch(jar, {
  url,
  dsh: wiz.dsh,
  body,
  referer: pageUrl,
});
const mi = { status: res.status, ...assertMiAcceptsToken(await res.text()) };

const clean = (ss) =>
  ss.map((s) =>
    s.filter(
      (l) =>
        !l.includes("node_modules") &&
        !l.includes("node:internal") &&
        !l.includes("_perf_now_stack")
    )
  );

const out = {
  mi,
  bang: jTok?.startsWith?.("!"),
  hasAAAA: jTok?.includes?.("AAAA"),
  perfN: stacks.length,
  dprN: dprStacks.length,
  perfStacks: clean(stacks),
  dprStacks: clean(dprStacks),
};
writeFileSync(S + "/perf_now_stack.json", JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
