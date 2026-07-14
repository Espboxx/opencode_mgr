/**
 * Same page program: mint inside Chrome AFTER stripping to jsdom-like signals
 * (if possible) vs pure jsdom — find which host property flips TL.
 *
 * Iteration: poison Chrome isTrusted to false for synthetic events and remint.
 */
import { readFileSync, writeFileSync } from "node:fs";
import puppeteer from "puppeteer";
import {
  CookieJar,
  resolveProxy,
  installProxy,
  batchUrl,
  batchBody,
  googleBatch,
} from "../src/httpJar.js";
import {
  buildMi613eParams,
  assertMiAcceptsToken,
} from "../src/protocolLoginZero.js";
import { CHROME_UA, OPENAUTH, RPC } from "../src/env.js";
import { parseAccounts } from "../src/accountParser.js";

const SCRATCH =
  "C:/Users/93715/AppData/Local/Temp/grok-goal-67a1457cd9bc/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
installProxy(resolveProxy());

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

const authUrl = OPENAUTH.authorizeBase + "ip" + Math.random().toString(36).slice(2);
await page.goto(authUrl, { waitUntil: "networkidle2", timeout: 60000 });
const gl = await page.waitForSelector('a[href*="/google/authorize"]', { timeout: 10000 });
await Promise.all([
  page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: 60000 }).catch(() => {}),
  gl.click(),
]);
await page.waitForSelector("#identifierId", { visible: true, timeout: 30000 });
await page.waitForFunction(
  () => window.botguard && typeof window.botguard.a === "function",
  { timeout: 30000 }
);
await new Promise((r) => setTimeout(r, 1500));

async function typeEmail() {
  await page.click("#identifierId", { clickCount: 3 });
  await page.keyboard.press("Backspace");
  await page.type("#identifierId", acc.email, { delay: 14 });
  await new Promise((r) => setTimeout(r, 800));
}

async function mintOnce(label, preHook) {
  if (preHook) await page.evaluate(preHook);
  await typeEmail();
  const mint = await page.evaluate(async () => {
    const html = document.documentElement.innerHTML;
    const start = html.indexOf("key: 'ds:4'");
    const chunk = html.slice(start, start + 250000);
    const dataPart = chunk.slice(chunk.indexOf("data:") + 5);
    const data = new Function(
      "return (" + dataPart.slice(0, dataPart.indexOf(", sideChannel")) + ")"
    )();
    const program = data[4][4];
    const bg = window.botguard;
    const emptyFns = [() => {}, () => {}, () => {}, () => {}];
    const el = document.querySelector("#identifierId");
    const token = await new Promise((resolve) => {
      const t = setTimeout(() => resolve(null), 15000);
      let snap = null;
      bg.a(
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
          snap((tok) => {
            clearTimeout(t);
            resolve(String(tok));
          }, [null, null, null, null]);
        } else {
          clearTimeout(t);
          resolve(null);
        }
      }, 2800);
    });
    const u = new URL(location.href);
    const W = window.WIZ_global_data || {};
    return {
      token,
      value: el?.value,
      dataInitial: el?.getAttribute("data-initial-value"),
      pageUrl: location.href,
      wiz: {
        at: W.SNlM0e,
        fSid: String(W.FdrFJe ?? ""),
        bl: W.cfb2h,
        dsh: u.searchParams.get("dsh") || W.Qzxixc,
        rart: u.searchParams.get("rart"),
        continue: u.searchParams.get("continue"),
        client_id: u.searchParams.get("client_id"),
        nonce: u.searchParams.get("nonce"),
        state: u.searchParams.get("state"),
        redirect_uri: u.searchParams.get("redirect_uri"),
        pageUrl: location.href,
      },
    };
  });
  const cookies = await page.cookies("https://accounts.google.com");
  return { label, mint, cookies };
}

// 1) natural
const natural = await mintOnce("natural-type");
// 2) set value only without real key events (jsdom-like) — reload field
await page.evaluate(() => {
  const el = document.querySelector("#identifierId");
  if (el) {
    el.value = "";
    el.setAttribute("data-initial-value", "");
  }
});
const setOnly = await mintOnce("set-value-data-initial", () => {
  // no-op pre; typing still uses page.type below — override after type? 
});
// Actually re-do set-value path properly
await page.evaluate((email) => {
  const el = document.querySelector("#identifierId");
  el.value = email;
  el.setAttribute("data-initial-value", email);
  el.dispatchEvent(new Event("input", { bubbles: true }));
}, acc.email);
const setMint = await page.evaluate(async () => {
  const html = document.documentElement.innerHTML;
  const start = html.indexOf("key: 'ds:4'");
  const chunk = html.slice(start, start + 250000);
  const dataPart = chunk.slice(chunk.indexOf("data:") + 5);
  const data = new Function(
    "return (" + dataPart.slice(0, dataPart.indexOf(", sideChannel")) + ")"
  )();
  const program = data[4][4];
  const bg = window.botguard;
  const emptyFns = [() => {}, () => {}, () => {}, () => {}];
  return await new Promise((resolve) => {
    const t = setTimeout(() => resolve(null), 15000);
    let snap = null;
    bg.a(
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
        snap((tok) => {
          clearTimeout(t);
          resolve(String(tok));
        }, [null, null, null, null]);
      } else {
        clearTimeout(t);
        resolve(null);
      }
    }, 2800);
  });
});

await browser.close();
await new Promise((r) => setTimeout(r, 1500));

async function mi(token, wiz, cookies, label) {
  if (!token?.startsWith?.("!")) return { label, mint: false };
  const jar = new CookieJar();
  for (const c of cookies) {
    jar.setRaw(
      `${c.name}=${c.value}; Domain=${c.domain}; Path=${c.path || "/"}`,
      (c.domain || "").replace(/^\./, "")
    );
  }
  let last;
  for (let i = 0; i < 3; i++) {
    try {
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
        referer: wiz.pageUrl,
      });
      const miText = await miRes.text();
      return { label, ...assertMiAcceptsToken(miText), len: token.length };
    } catch (e) {
      last = e;
      await new Promise((r) => setTimeout(r, 1000 * (i + 1)));
    }
  }
  return { label, error: last?.message };
}

const results = [
  await mi(natural.mint.token, natural.mint.wiz, natural.cookies, "natural-type"),
  await mi(setMint, natural.mint.wiz, natural.cookies, "set-value-only"),
];
console.log(JSON.stringify(results, null, 2));
writeFileSync(SCRATCH + "/chrome_type_vs_set.json", JSON.stringify(results, null, 2));
process.exit(results.some((r) => r.TL) ? 0 : 1);
