/**
 * Mint in jsdom while recording any fetch/XHR BotGuard attempts.
 * If BG needs a network round-trip during snapshot, missing it would explain uicd.
 */
import { readFileSync, writeFileSync } from "node:fs";
import {
  CookieJar,
  resolveProxy,
  installProxy,
  jarFetch,
  absUrl,
} from "../src/httpJar.js";
import { extractBotguardPack, extractWizContext, mintBotguardToken } from "../src/botguardMint.js";
import { createFingerprintEnv, CHROME_UA, OPENAUTH } from "../src/env.js";
import { parseAccounts } from "../src/accountParser.js";

const SCRATCH =
  "C:/Users/93715/AppData/Local/Temp/grok-goal-67a1457cd9bc/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
installProxy(resolveProxy());

const jar = new CookieJar();
const authUrl = OPENAUTH.authorizeBase + "nw" + Math.random().toString(36).slice(2);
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
pack.email = acc.email;
pack.html = html;
pack.cookie = jar.header(pageUrl);

// Custom mint with network hooks (duplicate minimal path)
const { window } = await createFingerprintEnv({
  url: pageUrl,
  userAgent: CHROME_UA,
  html: html.replace(/<script\b([^>]*)\bsrc\s*=\s*(["'])[^"']*\2([^>]*)>\s*<\/script>/gi, ""),
});
const net = [];
const ofetch = window.fetch?.bind(window);
window.fetch = async function (...args) {
  const u = String(args[0]?.url || args[0] || "");
  net.push({ api: "fetch", url: u.slice(0, 160) });
  if (ofetch) return ofetch(...args);
  throw new Error("no fetch");
};
const OX = window.XMLHttpRequest;
if (OX) {
  window.XMLHttpRequest = function () {
    const x = new OX();
    const oopen = x.open.bind(x);
    x.open = function (m, u, ...r) {
      net.push({ api: "xhr", method: m, url: String(u).slice(0, 160) });
      return oopen(m, u, ...r);
    };
    return x;
  };
}

window.eval(pack.interpreter);
const bg = window.botguard;
const el = window.document.querySelector("#identifierId") || (() => {
  const i = window.document.createElement("input");
  i.id = "identifierId";
  window.document.body.appendChild(i);
  return i;
})();
for (let i = 0; i < acc.email.length; i++) {
  el.value = acc.email.slice(0, i + 1);
  el.setAttribute("data-initial-value", el.value);
  el.dispatchEvent(new window.Event("input", { bubbles: true }));
}
el.value = acc.email;
el.setAttribute("data-initial-value", acc.email);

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
    if (typeof snap === "function") {
      snap((tok) => {
        clearTimeout(t);
        resolve(String(tok));
      }, [null, null, null, null]);
    } else {
      clearTimeout(t);
      resolve(null);
    }
  }, 4000);
});

const out = {
  tokenLen: token?.length,
  bang: token?.startsWith("!"),
  head: token?.slice(0, 40),
  net,
  netN: net.length,
};
console.log(JSON.stringify(out, null, 2));
writeFileSync(SCRATCH + "/mint_network_probe.json", JSON.stringify(out, null, 2));
