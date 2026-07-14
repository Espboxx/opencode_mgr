/**
 * Mint with chrome interp+prog; suppress img createElement (chrome mid_signal
 * has no img, jsdom often creates one — potential host fork).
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
const live = JSON.parse(readFileSync(S + "/chrome_now_mint.json", "utf8"));
installProxy(resolveProxy());

const jar = new CookieJar();
const authUrl = OPENAUTH.authorizeBase + "ni" + Math.random().toString(36).slice(2);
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

const tags = [];
const oce = w.document.createElement.bind(w.document);
// Keep existing iframe lazy hook: call through __fpCreateElement if present
const baseCreate = w.__fpCreateElement || oce;
w.document.createElement = function (tag, ...rest) {
  const t = String(tag).toLowerCase();
  tags.push(t);
  // chrome mid_signal: no img; redirect img probes to span
  if (t === "img") return baseCreate.call(w.document, "span", ...rest);
  return baseCreate.call(w.document, tag, ...rest);
};

w.eval(live.interpreter);
let id = w.document.querySelector("#identifierId");
if (!id) {
  id = w.document.createElement("input");
  id.id = "identifierId";
  id.type = "text";
  w.document.body.appendChild(id);
}
id.value = acc.email;
id.setAttribute("data-initial-value", acc.email);
tags.length = 0;

const emptyFns = [() => {}, () => {}, () => {}, () => {}];
const token = await new Promise((resolve) => {
  const t = setTimeout(() => resolve(null), 18000);
  let snap = null;
  w.botguard.a(
    live.program,
    (s) => {
      if (typeof s === "function") snap = s;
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
const hist = {};
for (const t of tags) hist[t] = (hist[t] || 0) + 1;
const bang = !!(token && token[0] === "!" && token.length > 800);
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
  hist,
  createN: tags.length,
  bang,
  len: token?.length,
  head: token?.slice(0, 40),
  hasAAAA: !!(token && token.includes("AAAA")),
  mi,
  keys: w.botguard ? Object.keys(w.botguard) : [],
};
writeFileSync(S + "/mint_no_img.json", JSON.stringify(out, null, 2));
if (mi?.TL) {
  writeFileSync(
    S + "/mint-accept.json",
    JSON.stringify(
      {
        engine: "jsdom",
        bang: true,
        tokenLen: token.length,
        tokenHead: token.slice(0, 48),
        ...mi,
        miStatus: mi.status,
        ts: Date.now(),
        via: "no_img_chrome_pair",
      },
      null,
      2
    )
  );
}
console.log(JSON.stringify(out, null, 2));
process.exit(mi?.TL ? 0 : 1);
