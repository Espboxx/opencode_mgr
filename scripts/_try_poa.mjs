/**
 * Natural Chrome uses program prefix pOa (not uOa) on submit.
 * Test: convert uOa→pOa / call pOa_ / use ret[0] snapshot path.
 */
import { readFileSync, writeFileSync } from "node:fs";
import puppeteer from "puppeteer";
import { createFingerprintEnv, CHROME_UA, buildGoogleXhrHeaders, OPENAUTH, RPC } from "../src/env.js";
import { extractBotguardPack, extractWizContext } from "../src/botguardMint.js";
import { buildMi613eParams, parseWrbFr, extractTL } from "../src/protocolLoginZero.js";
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
import { parseAccounts } from "../src/accountParser.js";
import { fetch as ufetch, ProxyAgent, setGlobalDispatcher } from "undici";

setGlobalDispatcher(new ProxyAgent("http://127.0.0.1:7897"));
const EMAIL = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0].email;
const SCRATCH = "C:/Users/93715/AppData/Local/Temp/grok-goal-67a1457cd9bc/implementer";
const emptyFns = [() => {}, () => {}, () => {}, () => {}];
const h = () => {};

// Chrome: mint with pOa program and ret[0] sync path
const browser = await puppeteer.launch({
  headless: "new",
  args: [
    "--disable-blink-features=AutomationControlled",
    "--proxy-server=http://127.0.0.1:7897",
  ],
});
const page = await browser.newPage();
await page.setUserAgent(CHROME_UA);
await page.evaluateOnNewDocument(() => {
  Object.defineProperty(navigator, "webdriver", { get: () => undefined });
});

const authUrl = OPENAUTH.authorizeBase + "po" + Math.random().toString(36).slice(2);
await page.goto(authUrl, { waitUntil: "networkidle2", timeout: 60000 });
const gl = await page.waitForSelector('a[href*="/google/authorize"]', { timeout: 8000 });
await Promise.all([
  page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: 60000 }).catch(() => {}),
  gl.click(),
]);
await page.waitForSelector("#identifierId", { visible: true, timeout: 30000 });
await new Promise((r) => setTimeout(r, 4000));

// activity
await page.evaluate(() => {
  for (let i = 0; i < 50; i++) {
    document.body.dispatchEvent(
      new MouseEvent("mousemove", { clientX: i * 5, clientY: i * 3, bubbles: true })
    );
  }
});

const chrome = await page.evaluate(async () => {
  const html = document.documentElement.innerHTML;
  const pageUrl = location.href;
  const start = html.indexOf("key: 'ds:4'");
  const chunk = html.slice(start, start + 250000);
  const dataPart = chunk.slice(chunk.indexOf("data:") + 5);
  const data = new Function("return (" + dataPart.slice(0, dataPart.indexOf(", sideChannel")) + ")")();
  const uOaProg = data[4][4];
  const pOaProg = uOaProg.startsWith("uOa") ? "pOa" + uOaProg.slice(3) : "pOa" + uOaProg;
  const stripped = uOaProg.startsWith("uOa") || uOaProg.startsWith("pOa") ? uOaProg.slice(3) : uOaProg;
  const bg = window.botguard;
  const emptyFns = [() => {}, () => {}, () => {}, () => {}];
  const h = () => {};

  async function tryMint(label, fn) {
    try {
      return await fn();
    } catch (e) {
      return { label, err: e.message };
    }
  }

  function mintA(prog, label, useRet0) {
    return new Promise((resolve) => {
      const t = setTimeout(() => resolve({ label, err: "timeout" }), 15000);
      let asyncSnap = null;
      const ret = bg.a(
        prog,
        (s) => {
          asyncSnap = s;
        },
        true,
        undefined,
        h,
        [[], []],
        "",
        false,
        emptyFns
      );
      if (useRet0 && Array.isArray(ret) && typeof ret[0] === "function") {
        try {
          // natural may call ret[0]() without cb for string return, or with cb
          const s1 = ret[0]((tok) => {
            /* async path via ret */
          });
          if (typeof s1 === "string" && s1.startsWith("!")) {
            clearTimeout(t);
            return resolve({ label: label + "/ret0-str", len: s1.length, bang: true, token: s1, head: s1.slice(0, 40) });
          }
          // try ret[0] with no args
          try {
            const s2 = ret[0]();
            if (typeof s2 === "string" && s2.startsWith("!")) {
              clearTimeout(t);
              return resolve({ label: label + "/ret0-noarg", len: s2.length, bang: true, token: s2, head: s2.slice(0, 40) });
            }
          } catch {}
        } catch (e) {
          /* fall async */
        }
      }
      setTimeout(() => {
        if (typeof asyncSnap === "function") {
          // pass the 3 extra fns from vm as conf? try natural conf
          asyncSnap(
            (tok) => {
              clearTimeout(t);
              resolve({
                label: label + "/async",
                len: String(tok).length,
                bang: String(tok).startsWith("!"),
                token: String(tok),
                head: String(tok).slice(0, 40),
              });
            },
            [null, null, null, null]
          );
        } else {
          clearTimeout(t);
          resolve({ label, err: "no snap" });
        }
      }, 500);
    });
  }

  function mintPOa_(prog, label) {
    return new Promise((resolve) => {
      const t = setTimeout(() => resolve({ label, err: "timeout" }), 15000);
      if (typeof bg.pOa_ !== "function") {
        clearTimeout(t);
        return resolve({ label, err: "no pOa_" });
      }
      let asyncSnap = null;
      const ret = bg.pOa_(
        prog,
        (s) => {
          asyncSnap = s;
        },
        true,
        undefined,
        h,
        [[], []],
        "",
        false,
        emptyFns
      );
      if (Array.isArray(ret) && typeof ret[0] === "function") {
        try {
          const s = ret[0](() => {});
          if (typeof s === "string" && s.startsWith("!")) {
            clearTimeout(t);
            return resolve({ label: label + "/ret0", len: s.length, bang: true, token: s, head: s.slice(0, 40) });
          }
        } catch {}
      }
      setTimeout(() => {
        if (typeof asyncSnap === "function") {
          asyncSnap((tok) => {
            clearTimeout(t);
            resolve({
              label: label + "/async",
              len: String(tok).length,
              bang: String(tok).startsWith("!"),
              token: String(tok),
              head: String(tok).slice(0, 40),
            });
          }, [null, null, null, null]);
        } else {
          clearTimeout(t);
          resolve({ label, err: "no snap" });
        }
      }, 500);
    });
  }

  // Also: invoke like kB — a then immediately ret[0] after page has been open
  function mintRet0Immediate(prog, label) {
    return new Promise((resolve) => {
      const t = setTimeout(() => resolve({ label, err: "timeout" }), 10000);
      const ret = bg.a(
        prog,
        () => {},
        true,
        undefined,
        h,
        [[], []],
        "",
        false,
        emptyFns
      );
      if (Array.isArray(ret) && typeof ret[0] === "function") {
        // poll ret[0] until long token
        let n = 0;
        const iv = setInterval(() => {
          n++;
          try {
            const s = ret[0](() => {});
            if (typeof s === "string" && s.startsWith("!") && s.length > 2000) {
              clearInterval(iv);
              clearTimeout(t);
              resolve({ label, len: s.length, bang: true, token: s, head: s.slice(0, 40), polls: n });
            } else if (typeof s === "string" && s.startsWith("!") && n >= 20) {
              clearInterval(iv);
              clearTimeout(t);
              resolve({ label: label + "-short", len: s.length, bang: true, token: s, head: s.slice(0, 40), polls: n });
            }
          } catch {}
          if (n > 40) {
            clearInterval(iv);
            clearTimeout(t);
            resolve({ label, err: "poll fail" });
          }
        }, 200);
      } else {
        clearTimeout(t);
        resolve({ label, err: "no ret" });
      }
    });
  }

  const results = [];
  results.push(await mintA(uOaProg, "uOa-a", true));
  results.push(await mintA(pOaProg, "pOa-a", true));
  results.push(await mintPOa_(stripped, "pOa_-stripped"));
  results.push(await mintPOa_(pOaProg, "pOa_-full"));
  results.push(await mintRet0Immediate(pOaProg, "pOa-ret0-poll"));
  results.push(await mintRet0Immediate(uOaProg, "uOa-ret0-poll"));

  // use the SAME snapshot instance that page holds from init?
  // Try bg.bg if function
  results.push({
    label: "keys",
    keys: Object.keys(bg),
    m: bg.m,
  });

  const u = new URL(pageUrl);
  const wiz = {
    at: window.WIZ_global_data?.SNlM0e,
    fSid: String(window.WIZ_global_data?.FdrFJe ?? ""),
    bl: window.WIZ_global_data?.cfb2h,
    dsh: u.searchParams.get("dsh") || window.WIZ_global_data?.Qzxixc,
    rart: u.searchParams.get("rart"),
    continue: u.searchParams.get("continue"),
    client_id: u.searchParams.get("client_id"),
    nonce: u.searchParams.get("nonce"),
    state: u.searchParams.get("state"),
    redirect_uri: u.searchParams.get("redirect_uri"),
  };

  return { results, wiz, pageUrl, htmlLen: html.length };
});

console.log(
  "chrome results",
  chrome.results.map((r) => ({
    label: r.label,
    len: r.len,
    bang: r.bang,
    err: r.err,
    polls: r.polls,
    keys: r.keys,
    m: r.m,
  }))
);

const cookies = await page.cookies();
const cookieStr = cookies.map((c) => c.name + "=" + c.value).join("; ");

for (const r of chrome.results) {
  if (!r.token?.startsWith("!")) continue;
  const miParams = buildMi613eParams({ email: EMAIL, bgToken: r.token, wiz: chrome.wiz });
  const miUrl = batchUrl({
    rpcids: RPC.email,
    sourcePath: RPC.sourceIdentifier,
    fSid: chrome.wiz.fSid,
    bl: chrome.wiz.bl,
    dsh: chrome.wiz.dsh,
    hl: "zh-CN",
  });
  const miBody = batchBody(RPC.email, miParams, chrome.wiz.at);
  const hdr = buildGoogleXhrHeaders({ dsh: chrome.wiz.dsh, cookie: cookieStr });
  hdr["Accept-Language"] = "zh-CN,zh;q=0.9";
  const res = await ufetch(miUrl, { method: "POST", headers: hdr, body: miBody });
  const text = await res.text();
  const TL = extractTL(parseWrbFr(text, RPC.email)?.data);
  console.log("MI", r.label, {
    len: r.len,
    TL: !!TL,
    uicd: text.includes("gf.uicd"),
    pwd: text.includes("challenge/pwd") || text.includes("challenge\\/pwd"),
  });
  if (TL) {
    writeFileSync(SCRATCH + "/POA_SUCCESS.txt", r.label + " " + r.len);
    console.log("SUCCESS", r.label);
    break;
  }
}

await browser.close();
