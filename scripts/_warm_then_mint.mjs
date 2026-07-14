/**
 * Fresh session experiments: what pre-steps make chrome mint tokens accepted?
 * Discovery: mint AFTER natural MI succeeds; mint on fresh fails.
 * Find minimal warm-up without full natural MI if possible.
 */
import puppeteer from "puppeteer";
import { writeFileSync, readFileSync } from "node:fs";
import { fetch as ufetch, ProxyAgent, setGlobalDispatcher } from "undici";
import { CHROME_UA, buildGoogleXhrHeaders, OPENAUTH, RPC } from "../src/env.js";
import { buildMi613eParams, parseWrbFr, extractTL, extractTLFromText } from "../src/protocolLoginZero.js";
import { batchUrl, batchBody } from "../src/httpJar.js";
import { parseAccounts } from "../src/accountParser.js";

setGlobalDispatcher(new ProxyAgent("http://127.0.0.1:7897"));
const SCRATCH = "C:/Users/93715/AppData/Local/Temp/grok-goal-67a1457cd9bc/implementer";
const EMAIL = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0].email;

async function setup() {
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
  const authUrl = OPENAUTH.authorizeBase + "wm" + Math.random().toString(36).slice(2);
  await page.goto(authUrl, { waitUntil: "networkidle2", timeout: 60000 });
  const gl = await page.waitForSelector('a[href*="/google/authorize"]', { timeout: 8000 });
  await Promise.all([
    page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: 60000 }).catch(() => {}),
    gl.click(),
  ]);
  await page.waitForSelector("#identifierId", { visible: true, timeout: 30000 });
  await new Promise((r) => setTimeout(r, 2000));
  return { browser, page };
}

async function wizOf(page) {
  return page.evaluate(() => {
    const u = new URL(location.href);
    return {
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
  });
}

async function mint(page, delay = 3000) {
  return page.evaluate(async (delay) => {
    const html = document.documentElement.innerHTML;
    const start = html.indexOf("key: 'ds:4'");
    const chunk = html.slice(start, start + 250000);
    const dataPart = chunk.slice(chunk.indexOf("data:") + 5);
    const data = new Function("return (" + dataPart.slice(0, dataPart.indexOf(", sideChannel")) + ")")();
    const program = data[4][4];
    const bg = window.botguard;
    const emptyFns = [() => {}, () => {}, () => {}, () => {}];
    return await new Promise((resolve) => {
      const t = setTimeout(() => resolve(null), 20000);
      let snap = null;
      const ret = bg.a(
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
        let best = null;
        if (Array.isArray(ret) && typeof ret[0] === "function") {
          try {
            const s = ret[0](() => {});
            if (typeof s === "string" && s.startsWith("!")) best = s;
          } catch {}
        }
        if (typeof snap === "function") {
          snap((tok) => {
            const s = String(tok);
            if (s.startsWith("!") && (!best || s.length > best.length)) best = s;
            clearTimeout(t);
            resolve(best);
          }, [null, null, null, null]);
        } else {
          clearTimeout(t);
          resolve(best);
        }
      }, delay);
    });
  }, delay);
}

async function mi(label, token, wiz, cookieStr) {
  if (!token?.startsWith("!")) {
    console.log(JSON.stringify({ label, err: "no token" }));
    return false;
  }
  const miParams = buildMi613eParams({ email: EMAIL, bgToken: token, wiz });
  const miUrl = batchUrl({
    rpcids: RPC.email,
    sourcePath: RPC.sourceIdentifier,
    fSid: wiz.fSid,
    bl: wiz.bl,
    dsh: wiz.dsh,
    hl: "zh-CN",
  });
  const miBody = batchBody(RPC.email, miParams, wiz.at);
  const hdr = buildGoogleXhrHeaders({ dsh: wiz.dsh, cookie: cookieStr });
  hdr["Accept-Language"] = "zh-CN,zh;q=0.9";
  const res = await ufetch(miUrl, { method: "POST", headers: hdr, body: miBody });
  const text = await res.text();
  const TL = extractTL(parseWrbFr(text, RPC.email)?.data) || extractTLFromText(text);
  const out = {
    label,
    len: token.length,
    TL: !!TL,
    uicd: text.includes("gf.uicd"),
    firstAuth: text.includes("FIRST_AUTH_FACTOR"),
  };
  console.log(JSON.stringify(out));
  return out;
}

const results = [];

// 1) Type email slowly, focus, then mint (no Enter)
{
  const { browser, page } = await setup();
  await page.click("#identifierId");
  await page.type("#identifierId", EMAIL, { delay: 40 });
  await page.evaluate(() => {
    for (let i = 0; i < 40; i++) {
      document.body.dispatchEvent(
        new MouseEvent("mousemove", { clientX: 50 + i * 8, clientY: 80 + i * 4, bubbles: true })
      );
    }
  });
  await new Promise((r) => setTimeout(r, 2000));
  const wiz = await wizOf(page);
  const tok = await mint(page, 3000);
  const cookies = await page.cookies();
  const cookieStr = cookies.map((c) => c.name + "=" + c.value).join("; ");
  results.push(await mi("1-type-email-then-mint", tok, wiz, cookieStr));
  await browser.close();
}

// 2) browserinfo POST then mint
{
  const { browser, page } = await setup();
  const wiz = await wizOf(page);
  await page.evaluate(async (wiz) => {
    const url =
      "https://accounts.google.com/v3/signin/_/AccountsSignInUi/browserinfo?" +
      new URLSearchParams({
        "f.sid": wiz.fSid,
        bl: wiz.bl,
        hl: "zh-CN",
        dsh: wiz.dsh,
        _reqid: String(100000 + Math.floor(Math.random() * 900000)),
      });
    await fetch(url, {
      method: "POST",
      credentials: "include",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8",
        "X-Same-Domain": "1",
      },
      body: new URLSearchParams({
        "f.req": JSON.stringify([
          9,
          1,
          1.5,
          [null, 1440, 2560],
          [null, 900, 1280],
          [1, 1, null, 1],
          [0, 0, 0],
        ]),
        at: wiz.at,
      }).toString(),
    });
  }, wiz);
  const tok = await mint(page, 3000);
  const cookies = await page.cookies();
  const cookieStr = cookies.map((c) => c.name + "=" + c.value).join("; ");
  results.push(await mi("2-browserinfo-then-mint", tok, wiz, cookieStr));
  await browser.close();
}

// 3) Click Next without valid mint first - let page natural path produce token, capture via CDP only
// (control) already known works

// 4) Double mint: first discard, second use
{
  const { browser, page } = await setup();
  await page.type("#identifierId", EMAIL, { delay: 20 });
  const wiz = await wizOf(page);
  const tok1 = await mint(page, 2000);
  const tok2 = await mint(page, 4000);
  const cookies = await page.cookies();
  const cookieStr = cookies.map((c) => c.name + "=" + c.value).join("; ");
  results.push(await mi("4a-first-mint", tok1, wiz, cookieStr));
  results.push(await mi("4b-second-mint", tok2, wiz, cookieStr));
  await browser.close();
}

// 5) Invoke page's own submit builder: type + click Next, intercept MI and also
//    capture program; then on a NEW session use only... can't get program without submit.

// 6) Natural path but REPLACE token in flight with short mint? 
// Too complex.

// 7) After typing email, call page internal functions if exposed
{
  const { browser, page } = await setup();
  await page.type("#identifierId", EMAIL, { delay: 15 });
  const probe = await page.evaluate(() => {
    const keys = Object.keys(window).filter((k) => /bg|guard|bot|kB|Bka|identity/i.test(k));
    const wizKeys = Object.keys(window.WIZ_global_data || {}).slice(0, 50);
    // look for AF_initDataCallback data
    return { keys, wizKeys: wizKeys.length, hasBotguard: !!window.botguard };
  });
  console.log("page probe", probe);
  const wiz = await wizOf(page);
  // Trigger identifierNext click but block navigation/network for MI? 
  // Instead: evaluate the same code path as Next by dispatching events
  await page.click("#identifierNext").catch(() => page.keyboard.press("Enter"));
  // Wait for either password or a short time
  await Promise.race([
    page.waitForSelector('input[type="password"]', { visible: true, timeout: 20000 }),
    new Promise((r) => setTimeout(r, 5000)),
  ]).catch(() => {});
  const pwd = await page.$('input[type="password"]');
  console.log("7 pwd?", !!pwd);
  // If natural succeeded, mint after
  if (pwd) {
    const tok = await mint(page, 2000);
    const cookies = await page.cookies();
    const cookieStr = cookies.map((c) => c.name + "=" + c.value).join("; ");
    // wiz may be stale; re-read
    const wiz2 = await wizOf(page);
    results.push(await mi("7-after-natural-next", tok, wiz2.dsh ? wiz2 : wiz, cookieStr));
  }
  await browser.close();
}

writeFileSync(SCRATCH + "/warm_then_mint.json", JSON.stringify(results, null, 2));
console.log("DONE", results);
process.exit(results.some((r) => r?.TL) ? 0 : 3);
