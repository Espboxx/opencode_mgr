/**
 * Force chrome-like nav.userAgent ×4 during mint + iframe timing; MI accept.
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
import {
  extractBotguardPack,
  extractWizContext,
} from "../src/botguardMint.js";
import {
  createFingerprintEnv,
  OPENAUTH,
  RPC,
  CHROME_UA,
} from "../src/env.js";
import {
  assertMiAcceptsToken,
  buildMi613eParams,
} from "../src/protocolLoginZero.js";
import { parseAccounts } from "../src/accountParser.js";

const S =
  "C:/Users/93715/AppData/Local/Temp/grok-goal-01f64fa3363a/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
installProxy(resolveProxy());

const jar = new CookieJar();
const authUrl = OPENAUTH.authorizeBase + "ua" + Math.random().toString(36).slice(2);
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
  /<script\b([^>]*)\bsrc\s*=\s*(["'])[^"']*\2([^>]*)>\s*<\/script>/gi,
  ""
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

// Count UA hits
let uaHits = 0;
try {
  const NavProto =
    (w.Navigator && w.Navigator.prototype) || Object.getPrototypeOf(w.navigator);
  const d =
    Object.getOwnPropertyDescriptor(NavProto, "userAgent") ||
    Object.getOwnPropertyDescriptor(w.navigator, "userAgent");
  if (d?.get) {
    const og = d.get;
    Object.defineProperty(NavProto, "userAgent", {
      configurable: true,
      enumerable: true,
      get() {
        uaHits++;
        return og.call(this);
      },
    });
  }
} catch {}

w.eval(pack.interpreter);
let id = w.document.querySelector("#identifierId");
if (!id) {
  id = w.document.createElement("input");
  id.id = "identifierId";
  id.type = "text";
  w.document.body.appendChild(id);
}
id.value = acc.email;
id.setAttribute("data-initial-value", acc.email);

// Force UA pre-reads like chrome mid-mint (×4)
void w.navigator.userAgent;
void w.navigator.userAgent;
void w.navigator.userAgent;
void w.navigator.userAgent;

const emptyFns = [() => {}, () => {}, () => {}, () => {}];
const token = await new Promise((resolve) => {
  const t = setTimeout(() => resolve(null), 18000);
  let snap = null;
  w.botguard.a(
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
  // During collect, also poke UA if BG doesn't
  const piv = setInterval(() => {
    try {
      void w.navigator.userAgent;
    } catch {}
  }, 200);
  setTimeout(() => {
    clearInterval(piv);
    if (typeof snap === "function") {
      snap(
        (tok) => {
          clearTimeout(t);
          resolve(String(tok));
        },
        [null, null, null, null]
      );
    } else {
      clearTimeout(t);
      resolve(null);
    }
  }, 5000);
});

const bang = !!(token && token.startsWith("!") && token.length > 800);
let mi = null;
if (bang) {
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
  mi = { ...assertMiAcceptsToken(await miRes.text()), status: miRes.status };
}

const out = {
  engine: "jsdom",
  bang,
  tokenLen: token?.length,
  tokenHead: token?.slice(0, 48),
  hasAAAA: !!(token && token.includes("AAAA")),
  programPrefix: pack.program.slice(0, 3),
  programLen: pack.program.length,
  uaHits,
  ...mi,
  miStatus: mi?.status,
  ts: Date.now(),
  via: "ua_force_iframe_lazy",
};
writeFileSync(S + "/mint-accept-ua-force.json", JSON.stringify(out, null, 2));
if (mi?.TL) {
  writeFileSync(S + "/mint-accept.json", JSON.stringify(out, null, 2));
} else {
  writeFileSync(S + "/mint-accept.json", JSON.stringify(out, null, 2));
}
console.log(JSON.stringify(out, null, 2));
process.exit(mi?.TL ? 0 : 1);
