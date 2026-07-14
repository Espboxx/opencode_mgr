/**
 * After chrome interpreter in jsdom, try mint via a / AOa_ / bg methods
 * and with chrome-shaped f installed. Also puppeteer: cold reeval + undici program.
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
const authUrl = OPENAUTH.authorizeBase + "mm" + Math.random().toString(36).slice(2);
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

async function mi(token) {
  if (!token?.startsWith("!") || token.length < 800)
    return { err: "bad token", len: token?.length };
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

function installChromeF(bg, w) {
  if (!bg || typeof bg.f === "function") return false;
  // Live chrome f (variable names from capture; g/h closed over as null)
  let wRef = null;
  bg.f = function (d, a, u) {
    for (u = 99; u != 51; )
      if (u == 6) {
        a = wRef;
        wRef = function () {
          try {
            a();
          } catch {}
          w.setTimeout(function () {
            try {
              d(null, null);
            } catch {}
          }, 0);
        };
        u = 51;
      } else if (u == 99) u = wRef ? 6 : 62;
      else if (u == 62) {
        try {
          d(null, null);
        } catch {}
        u = 51;
      }
  };
  return true;
}

async function mintInWindow(w, method, program, collectMs = 5000) {
  let id = w.document.querySelector("#identifierId");
  if (!id) {
    id = w.document.createElement("input");
    id.id = "identifierId";
    id.type = "text";
    w.document.body.appendChild(id);
  }
  id.value = acc.email;
  id.setAttribute("data-initial-value", acc.email);
  const bg = w.botguard;
  if (!bg) return { err: "no bg" };
  installChromeF(bg, w);
  for (let i = 0; i < 3; i++) {
    try {
      bg.f(() => {});
    } catch {}
    await new Promise((r) => setTimeout(r, 30));
  }
  const emptyFns = [() => {}, () => {}, () => {}, () => {}];
  return await new Promise((resolve) => {
    const t = setTimeout(() => resolve({ err: "timeout" }), collectMs + 12000);
    let snap = null;
    try {
      if (method === "a" && typeof bg.a === "function") {
        bg.a(
          program,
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
      } else if (method === "AOa_" && typeof bg.AOa_ === "function") {
        bg.AOa_(
          program,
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
      } else if (method === "bg" && typeof bg.bg === "function") {
        // bg(q,v,x,L,k,E) — try similar signature
        bg.bg(
          program,
          (s) => {
            if (typeof s === "function") snap = s;
          },
          true,
          undefined,
          () => {},
          [[], []]
        );
      } else {
        clearTimeout(t);
        return resolve({ err: "method missing " + method });
      }
    } catch (e) {
      clearTimeout(t);
      return resolve({ err: e.message });
    }
    const piv = setInterval(() => {
      try {
        bg.f(() => {});
      } catch {}
    }, 250);
    setTimeout(() => {
      clearInterval(piv);
      if (typeof snap === "function") {
        try {
          snap(
            (tok) => {
              clearTimeout(t);
              const s = String(tok);
              resolve({
                bang: s.startsWith("!") && s.length > 800,
                len: s.length,
                head: s.slice(0, 40),
                hasAAAA: s.includes("AAAA"),
                token: s,
              });
            },
            [null, null, null, null]
          );
        } catch (e) {
          clearTimeout(t);
          resolve({ err: e.message });
        }
      } else {
        clearTimeout(t);
        resolve({ err: "no snap" });
      }
    }, collectMs);
  });
}

const results = {
  undiciProg: pack.program.slice(0, 40),
  chromeProg: live.program.slice(0, 40),
  variants: [],
};

// jsdom variants
for (const [interpLabel, interpreter] of [
  ["chromeInterp", live.interpreter],
  ["undiciInterp", pack.interpreter],
]) {
  for (const [progLabel, program] of [
    ["chromeProg", live.program],
    ["undiciProg", pack.program],
  ]) {
    for (const method of ["a", "AOa_", "bg"]) {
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
      try {
        w.eval(interpreter);
      } catch (e) {
        results.variants.push({
          interpLabel,
          progLabel,
          method,
          err: "eval " + e.message,
        });
        continue;
      }
      const keys = w.botguard ? Object.keys(w.botguard) : [];
      const mint = await mintInWindow(w, method, program, 5000);
      let accept = null;
      if (mint.bang) accept = await mi(mint.token);
      results.variants.push({
        interpLabel,
        progLabel,
        method,
        keys,
        bang: mint.bang,
        len: mint.len,
        head: mint.head,
        hasAAAA: mint.hasAAAA,
        err: mint.err,
        mi: accept
          ? {
              TL: accept.TL,
              uicd: accept.uicd,
              firstAuth: accept.firstAuth,
              status: accept.status,
            }
          : null,
      });
      if (accept?.TL) {
        writeFileSync(
          S + "/mint-accept.json",
          JSON.stringify(
            {
              engine: "jsdom",
              bang: true,
              tokenLen: mint.len,
              tokenHead: mint.head,
              ...accept,
              miStatus: accept.status,
              ts: Date.now(),
              via: `${interpLabel}/${progLabel}/${method}`,
            },
            null,
            2
          )
        );
      }
    }
  }
}

// puppeteer: cold reeval SAME page interp + undici program
const browser = await puppeteer.launch({
  headless: "new",
  args: [
    "--disable-blink-features=AutomationControlled",
    "--proxy-server=http://127.0.0.1:7897",
  ],
});
try {
  const page = await browser.newPage();
  await page.setUserAgent(CHROME_UA);
  const aurl = OPENAUTH.authorizeBase + "cu" + Math.random().toString(36).slice(2);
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
  const cPageUrl = page.url();
  const cHtml = await page.content();
  const cPack = extractBotguardPack(cHtml);
  const cWiz = extractWizContext(cHtml, cPageUrl);

  // cold reeval same-page interpreter
  const cold = await page.evaluate(
    async (interp, undiciProg, sameProg, email) => {
      try {
        delete window.botguard;
      } catch {
        window.botguard = undefined;
      }
      eval(interp);
      const keys = window.botguard ? Object.keys(window.botguard) : [];
      const aSrc = window.botguard?.a
        ? Function.prototype.toString.call(window.botguard.a).slice(0, 120)
        : null;
      const el = document.querySelector("#identifierId");
      if (el) {
        el.value = email;
        el.setAttribute("data-initial-value", email);
      }
      async function mint(program) {
        const emptyFns = [() => {}, () => {}, () => {}, () => {}];
        return await new Promise((resolve) => {
          const t = setTimeout(() => resolve(null), 16000);
          let snap = null;
          try {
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
          } catch (e) {
            clearTimeout(t);
            return resolve({ err: e.message });
          }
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
      }
      const tokSame = await mint(sameProg);
      const tokUndici = await mint(undiciProg);
      return {
        keys,
        aSrc,
        same: {
          bang: !!(tokSame && tokSame[0] === "!"),
          len: tokSame?.length,
          head: tokSame?.slice?.(0, 40) || tokSame,
          token: typeof tokSame === "string" ? tokSame : null,
        },
        undici: {
          bang: !!(tokUndici && tokUndici[0] === "!"),
          len: tokUndici?.length,
          head: tokUndici?.slice?.(0, 40) || tokUndici,
          token: typeof tokUndici === "string" ? tokUndici : null,
        },
      };
    },
    cPack.interpreter,
    pack.program,
    cPack.program,
    acc.email
  );

  const cJar = new CookieJar();
  for (const c of await page.cookies()) {
    cJar.setRaw(
      `${c.name}=${c.value}; Domain=${c.domain}; Path=${c.path || "/"}`,
      (c.domain || "accounts.google.com").replace(/^\./, "")
    );
  }

  async function miC(token) {
    if (!token?.startsWith("!")) return { err: "no" };
    const miParams = buildMi613eParams({
      email: acc.email,
      bgToken: token,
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
    return {
      ...assertMiAcceptsToken(await miRes.text()),
      status: miRes.status,
      tokenLen: token.length,
    };
  }

  results.chromeCold = {
    keys: cold.keys,
    aSrc: cold.aSrc,
    same: {
      bang: cold.same.bang,
      len: cold.same.len,
      head: cold.same.head,
      mi: cold.same.token ? await miC(cold.same.token) : null,
    },
    undiciProg: {
      bang: cold.undici.bang,
      len: cold.undici.len,
      head: cold.undici.head,
      mi: cold.undici.token ? await miC(cold.undici.token) : null,
    },
  };
} catch (e) {
  results.chromeCold = { err: e.message };
} finally {
  await browser.close().catch(() => {});
}

writeFileSync(S + "/mint_bg_method_matrix.json", JSON.stringify(results, null, 2));
console.log(JSON.stringify(results, null, 2));
const win = results.variants.find((v) => v.mi?.TL);
process.exit(win ? 0 : 1);
