/**
 * Compare botguard.a / AOa_ / f source after chrome interpreter in jsdom
 * vs live chrome (from chrome_now_mint if needed, or puppeteer).
 * Then mint with forced a-signature matching live chrome mode-16 path.
 */
import { readFileSync, writeFileSync } from "node:fs";
import puppeteer from "puppeteer";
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
const authUrl = OPENAUTH.authorizeBase + "as" + Math.random().toString(36).slice(2);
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

async function mi(token) {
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
  return {
    ...assertMiAcceptsToken(await miRes.text()),
    status: miRes.status,
    tokenLen: token.length,
    head: token.slice(0, 40),
    hasAAAA: token.includes("AAAA"),
  };
}

// jsdom after chrome interpreter
const { window: w } = await createFingerprintEnv({
  url: pageUrl,
  userAgent: CHROME_UA,
});
w.eval(live.interpreter);
const jsdomSrc = {
  keys: Object.keys(w.botguard || {}),
  m: w.botguard?.m,
  a: w.botguard?.a
    ? Function.prototype.toString.call(w.botguard.a).slice(0, 250)
    : null,
  AOa: w.botguard?.AOa_
    ? Function.prototype.toString.call(w.botguard.AOa_).slice(0, 250)
    : null,
  f: w.botguard?.f
    ? Function.prototype.toString.call(w.botguard.f).slice(0, 250)
    : null,
  bg: w.botguard?.bg
    ? Function.prototype.toString.call(w.botguard.bg).slice(0, 250)
    : null,
  aLen: w.botguard?.a?.length,
  AOaLen: w.botguard?.AOa_?.length,
};

// chrome live sources via puppeteer
const browser = await puppeteer.launch({
  headless: "new",
  args: [
    "--disable-blink-features=AutomationControlled",
    "--proxy-server=http://127.0.0.1:7897",
  ],
});
let chromeSrc = null;
let chromeTok = null;
try {
  const page = await browser.newPage();
  await page.setUserAgent(CHROME_UA);
  const aurl = OPENAUTH.authorizeBase + "sc" + Math.random().toString(36).slice(2);
  await page.goto(aurl, { waitUntil: "networkidle2", timeout: 90000 });
  await page.waitForSelector('a[href*="/google/authorize"]', { timeout: 15000 });
  await Promise.all([
    page
      .waitForNavigation({ waitUntil: "domcontentloaded", timeout: 90000 })
      .catch(() => {}),
    page.click('a[href*="/google/authorize"]'),
  ]);
  await page.waitForSelector("#identifierId", { timeout: 60000 });
  for (let i = 0; i < 40; i++) {
    if (await page.evaluate(() => !!(window.botguard && window.botguard.a))) break;
    await new Promise((r) => setTimeout(r, 400));
  }
  chromeSrc = await page.evaluate(() => {
    const bg = window.botguard;
    return {
      keys: Object.keys(bg || {}),
      m: bg?.m,
      a: bg?.a ? Function.prototype.toString.call(bg.a).slice(0, 250) : null,
      AOa: bg?.AOa_
        ? Function.prototype.toString.call(bg.AOa_).slice(0, 250)
        : null,
      f: bg?.f ? Function.prototype.toString.call(bg.f).slice(0, 250) : null,
      bg: bg?.bg ? Function.prototype.toString.call(bg.bg).slice(0, 250) : null,
      aLen: bg?.a?.length,
      AOaLen: bg?.AOa_?.length,
    };
  });

  // cold reeval on chrome and capture sources
  const coldSrc = await page.evaluate((interp) => {
    try {
      delete window.botguard;
    } catch {
      window.botguard = undefined;
    }
    eval(interp);
    const bg = window.botguard;
    return {
      keys: Object.keys(bg || {}),
      m: bg?.m,
      a: bg?.a ? Function.prototype.toString.call(bg.a).slice(0, 250) : null,
      AOa: bg?.AOa_
        ? Function.prototype.toString.call(bg.AOa_).slice(0, 250)
        : null,
      EOa: bg?.EOa_
        ? Function.prototype.toString.call(bg.EOa_).slice(0, 100)
        : null,
      f: bg?.f ? Function.prototype.toString.call(bg.f).slice(0, 250) : null,
      aIsAOa: bg?.a === bg?.AOa_,
    };
  }, live.interpreter);

  // mint cold on chrome with live program
  chromeTok = await page.evaluate(async (program, email) => {
    const el = document.querySelector("#identifierId");
    if (el) {
      el.value = email;
      el.setAttribute("data-initial-value", email);
    }
    const emptyFns = [() => {}, () => {}, () => {}, () => {}];
    return await new Promise((resolve) => {
      const t = setTimeout(() => resolve(null), 16000);
      let snap = null;
      window.botguard.a(
        program,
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
      }, 4000);
    });
  }, live.program, acc.email);

  // load cookies for MI
  const cJar = new CookieJar();
  for (const c of await page.cookies()) {
    cJar.setRaw(
      `${c.name}=${c.value}; Domain=${c.domain}; Path=${c.path || "/"}`,
      (c.domain || "accounts.google.com").replace(/^\./, "")
    );
  }
  const cPageUrl = page.url();
  const cHtml = await page.content();
  const cWiz = extractWizContext(cHtml, cPageUrl);

  let coldMi = null;
  if (chromeTok?.startsWith("!")) {
    const miParams = buildMi613eParams({
      email: acc.email,
      bgToken: chromeTok,
      wiz: cWiz,
    });
    const miUrl = batchUrl({
      rpcids: RPC.email,
      sourcePath: RPC.sourceIdentifier,
      fSid: cWiz.fSid,
      bl: cWiz.bl,
      dsh: cWiz.dsh,
      hl: "zh-CN",
    });
    const miBody = batchBody(RPC.email, miParams, cWiz.at);
    const miRes = await googleBatch(cJar, {
      url: miUrl,
      dsh: cWiz.dsh,
      body: miBody,
      referer: cPageUrl,
    });
    coldMi = {
      ...assertMiAcceptsToken(await miRes.text()),
      status: miRes.status,
      tokenLen: chromeTok.length,
    };
  }

  // Also: after cold reeval, does a source match jsdom?
  chromeSrc.cold = coldSrc;
  chromeSrc.coldMint = {
    bang: !!(chromeTok && chromeTok[0] === "!"),
    len: chromeTok?.length,
    head: chromeTok?.slice(0, 40),
    mi: coldMi,
  };
} finally {
  await browser.close().catch(() => {});
}

// jsdom mint with chrome interp+prog, and inject stub f matching chrome source shape
const shell = html.replace(
  /<script\b([^>]*)\bsrc\s*=\s*(["'])[^"']*\2([^>]*)>\s*<\/script>/gi,
  ""
);
const { window: w2 } = await createFingerprintEnv({
  url: pageUrl,
  html: shell,
  userAgent: CHROME_UA,
});
for (const part of (jar.header(pageUrl) || "").split(";")) {
  const t = part.trim();
  if (t)
    try {
      w2.document.cookie = t + "; path=/";
    } catch {}
}
w2.eval(live.interpreter);
// Install f if missing — chrome cold has f after interp
if (w2.botguard && typeof w2.botguard.f !== "function") {
  // From live: function(u,R,I){for(I=44;I!=12;)I==56?(u(g,G),I=12):I==23?(R=T,T=function(){(R(),setTimeout)(function(){u(g,G)},0)},I=12):I==44&&(I=T?23:56)}
  // Simplified interaction notifier: call callback, optionally debounce via setTimeout
  let T = null;
  const g = null;
  const G = null;
  w2.botguard.f = function f(u, R, I) {
    for (I = 44; I != 12; )
      if (I == 56) {
        try {
          u(g, G);
        } catch {}
        I = 12;
      } else if (I == 23) {
        R = T;
        T = function () {
          try {
            R();
          } catch {}
          setTimeout(function () {
            try {
              u(g, G);
            } catch {}
          }, 0);
        };
        I = 12;
      } else if (I == 44) I = T ? 23 : 56;
  };
}
// If a is missing but AOa_ exists, leave a as interpreter set it

let id = w2.document.querySelector("#identifierId");
if (!id) {
  id = w2.document.createElement("input");
  id.id = "identifierId";
  id.type = "text";
  w2.document.body.appendChild(id);
}
id.value = acc.email;
id.setAttribute("data-initial-value", acc.email);
for (let i = 0; i < 5; i++) {
  try {
    w2.botguard.f(() => {});
  } catch {}
  await new Promise((r) => setTimeout(r, 40));
}

const emptyFns = [() => {}, () => {}, () => {}, () => {}];
const token = await new Promise((resolve) => {
  const t = setTimeout(() => resolve(null), 18000);
  let snap = null;
  w2.botguard.a(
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
  const piv = setInterval(() => {
    try {
      w2.botguard.f(() => {});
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

const bang =
  typeof token === "string" && token.startsWith("!") && token.length > 800;
const jsdomMi = bang ? await mi(token) : { err: "no bang" };

const out = {
  jsdomSrc,
  chromeSrc,
  aSrcMatch: jsdomSrc.a === chromeSrc?.a,
  aSrcMatchCold: jsdomSrc.a === chromeSrc?.cold?.a,
  AOaMatch: jsdomSrc.AOa === chromeSrc?.AOa || jsdomSrc.AOa === chromeSrc?.cold?.AOa,
  jsdomMint: {
    bang,
    len: token?.length,
    head: token?.slice(0, 40),
    hasAAAA: !!(token && token.includes("AAAA")),
    keys: Object.keys(w2.botguard || {}),
    mi: jsdomMi,
  },
};
writeFileSync(S + "/mint_a_src_compare.json", JSON.stringify(out, null, 2));
if (jsdomMi?.TL) {
  writeFileSync(
    S + "/mint-accept.json",
    JSON.stringify(
      {
        engine: "jsdom",
        bang: true,
        tokenLen: token.length,
        tokenHead: token.slice(0, 48),
        ...jsdomMi,
        miStatus: jsdomMi.status,
        ts: Date.now(),
        via: "stub_f_chrome_interp",
      },
      null,
      2
    )
  );
}
console.log(JSON.stringify(out, null, 2));
process.exit(jsdomMi?.TL ? 0 : 1);
