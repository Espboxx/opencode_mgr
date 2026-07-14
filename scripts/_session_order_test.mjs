/**
 * Test whether MI acceptance depends on session order:
 * A) Fresh session + chrome mint → MI
 * B) Natural MI first (success), then chrome mint → MI again  
 * C) Natural token undici replay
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

async function openIdentifier() {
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
  const authUrl = OPENAUTH.authorizeBase + "so" + Math.random().toString(36).slice(2);
  await page.goto(authUrl, { waitUntil: "networkidle2", timeout: 60000 });
  const gl = await page.waitForSelector('a[href*="/google/authorize"]', { timeout: 8000 });
  await Promise.all([
    page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: 60000 }).catch(() => {}),
    gl.click(),
  ]);
  await page.waitForSelector("#identifierId", { visible: true, timeout: 30000 });
  await new Promise((r) => setTimeout(r, 2500));
  return { browser, page };
}

async function getWiz(page) {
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

async function chromeMint(page, delay = 3000) {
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
            resolve({ token: best, progLen: program.length });
          }, [null, null, null, null]);
        } else {
          clearTimeout(t);
          resolve({ token: best, progLen: program.length });
        }
      }, delay);
    });
  }, delay);
}

async function tryMi(label, token, wiz, cookieStr) {
  if (!token?.startsWith("!")) {
    console.log(label, "no token");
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
    pwd: text.includes("challenge/pwd") || text.includes("challenge\\/pwd"),
    firstAuth: text.includes("FIRST_AUTH_FACTOR"),
  };
  console.log(JSON.stringify(out));
  return out;
}

const results = [];

// A) Fresh: mint then MI (no natural submit)
{
  const { browser, page } = await openIdentifier();
  const wiz = await getWiz(page);
  const mint = await chromeMint(page, 3000);
  const cookies = await page.cookies();
  const cookieStr = cookies.map((c) => c.name + "=" + c.value).join("; ");
  console.log("A mint", mint?.token?.length, mint?.progLen);
  results.push(await tryMi("A-fresh-mint-MI", mint?.token, wiz, cookieStr));
  await browser.close();
}

// B) Natural submit first, capture token, undici replay; then mint again + MI
{
  const { browser, page } = await openIdentifier();
  const client = await page.createCDPSession();
  await client.send("Fetch.enable", {
    patterns: [{ urlPattern: "*batchexecute*", requestStage: "Request" }],
  });
  let miCap = null;
  client.on("Fetch.requestPaused", async (ev) => {
    const post = ev.request.postData || "";
    if (post.includes("MI613e") && !miCap) {
      const inner = JSON.parse(JSON.parse(new URLSearchParams(post).get("f.req"))[0][0][1]);
      miCap = {
        token: inner[37][2][0][1],
        post,
        url: ev.request.url,
        headers: ev.request.headers,
        inner,
      };
    }
    await client.send("Fetch.continueRequest", { requestId: ev.requestId });
  });

  const wizBefore = await getWiz(page);
  await page.type("#identifierId", EMAIL, { delay: 15 });
  await page.keyboard.press("Enter");
  await page.waitForSelector('input[type="password"]', { visible: true, timeout: 45000 });
  await new Promise((r) => setTimeout(r, 500));

  const cookies = await page.cookies();
  const cookieStr = cookies.map((c) => c.name + "=" + c.value).join("; ");
  console.log("B natural token", miCap?.token?.length, "pwd shown");

  // B1 exact undici replay
  if (miCap) {
    const hdr = buildGoogleXhrHeaders({
      dsh: wizBefore.dsh,
      cookie: cookieStr,
    });
    hdr["Accept-Language"] = "zh-CN,zh;q=0.9";
    for (const [k, v] of Object.entries(miCap.headers || {})) {
      if (/^x-|^content-type$/i.test(k)) hdr[k] = v;
    }
    hdr.Cookie = cookieStr;
    const res = await ufetch(miCap.url, { method: "POST", headers: hdr, body: miCap.post });
    const text = await res.text();
    const TL = extractTLFromText(text);
    const out = {
      label: "B1-exact-replay",
      TL: !!TL,
      uicd: text.includes("gf.uicd"),
      pwd: text.includes("challenge/pwd") || text.includes("challenge\\/pwd"),
      firstAuth: text.includes("FIRST_AUTH_FACTOR"),
      head: text.replace(/\n/g, "|").slice(0, 120),
    };
    console.log(JSON.stringify(out));
    results.push(out);

    // B2 rebuild with natural token
    const pairs = miCap.inner[37][3][1][6];
    const map = Object.fromEntries(pairs);
    const wiz = {
      dsh: miCap.inner[37][0],
      rart: miCap.inner[37][3][0][0],
      continue: miCap.inner[37][3][0][4],
      client_id: miCap.inner[37][3][0][7],
      nonce: map.nonce,
      state: map.state,
      redirect_uri: map.redirect_uri,
      at: new URLSearchParams(miCap.post).get("at"),
      fSid: new URL(miCap.url).searchParams.get("f.sid"),
      bl: new URL(miCap.url).searchParams.get("bl"),
    };
    results.push(await tryMi("B2-rebuild-natural", miCap.token, wiz, cookieStr));

    // B3 mint after natural success + MI
    const mint2 = await chromeMint(page, 3000);
    console.log("B3 mint after natural", mint2?.token?.length);
    results.push(await tryMi("B3-mint-after-natural", mint2?.token, wiz, cookieStr));
  }

  await browser.close();
}

// C) Fresh again after cooldown - mint only
{
  await new Promise((r) => setTimeout(r, 2000));
  const { browser, page } = await openIdentifier();
  const wiz = await getWiz(page);
  // longer collect + activity
  await page.evaluate(() => {
    for (let i = 0; i < 50; i++) {
      document.body.dispatchEvent(
        new MouseEvent("mousemove", { clientX: i * 5, clientY: i * 3, bubbles: true })
      );
    }
  });
  const mint = await chromeMint(page, 5000);
  const cookies = await page.cookies();
  const cookieStr = cookies.map((c) => c.name + "=" + c.value).join("; ");
  console.log("C mint", mint?.token?.length);
  results.push(await tryMi("C-fresh-long-mint", mint?.token, wiz, cookieStr));
  await browser.close();
}

writeFileSync(SCRATCH + "/session_order_test.json", JSON.stringify(results, null, 2));
console.log("SUMMARY", results);
const any = results.some((r) => r?.TL);
process.exit(any ? 0 : 3);
