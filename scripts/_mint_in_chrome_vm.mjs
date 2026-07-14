/**
 * CRITICAL EXPERIMENT:
 * Use REAL Chrome botguard VM (page.evaluate) with REAL ds:4 program
 * from the same page, delayed snap — does THAT token get MI TL via undici?
 *
 * If YES → zero path needs better env only (signals).
 * If NO  → need submit-time program or page-bound warm state, not just env.
 */
import puppeteer from "puppeteer";
import { writeFileSync, readFileSync } from "node:fs";
import { fetch as ufetch, ProxyAgent, setGlobalDispatcher } from "undici";
import { CHROME_UA, buildGoogleXhrHeaders, OPENAUTH, RPC } from "../src/env.js";
import { buildMi613eParams, parseWrbFr, extractTL } from "../src/protocolLoginZero.js";
import { batchUrl, batchBody } from "../src/httpJar.js";
import { parseAccounts } from "../src/accountParser.js";

setGlobalDispatcher(new ProxyAgent("http://127.0.0.1:7897"));
const SCRATCH = "C:/Users/93715/AppData/Local/Temp/grok-goal-67a1457cd9bc/implementer";
const EMAIL = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0].email;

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

const authUrl = OPENAUTH.authorizeBase + "cv" + Math.random().toString(36).slice(2);
await page.goto(authUrl, { waitUntil: "networkidle2", timeout: 60000 });
const gl = await page.waitForSelector('a[href*="/google/authorize"]', { timeout: 8000 });
await Promise.all([
  page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: 60000 }).catch(() => {}),
  gl.click(),
]);
await page.waitForSelector("#identifierId", { visible: true, timeout: 30000 });
await new Promise((r) => setTimeout(r, 2000));

// Activity like user
await page.evaluate(() => {
  for (let i = 0; i < 50; i++) {
    document.body.dispatchEvent(
      new MouseEvent("mousemove", { clientX: 100 + i * 3, clientY: 120 + i * 2, bubbles: true })
    );
  }
});
await new Promise((r) => setTimeout(r, 3000));

const mint = await page.evaluate(async () => {
  const html = document.documentElement.innerHTML;
  const pageUrl = location.href;
  const start = html.indexOf("key: 'ds:4'");
  const chunk = html.slice(start, start + 250000);
  const dataPart = chunk.slice(chunk.indexOf("data:") + 5);
  const data = new Function("return (" + dataPart.slice(0, dataPart.indexOf(", sideChannel")) + ")")();
  const program = data[4][4];
  const bg = window.botguard;
  const emptyFns = [() => {}, () => {}, () => {}, () => {}];

  // Mint with ds4 program, natural signature, delay 4s
  const token = await new Promise((resolve) => {
    const t = setTimeout(() => resolve(null), 20000);
    let snap = null;
    let ret = null;
    try {
      ret = bg.a(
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
    // activity during wait
    const iv = setInterval(() => {
      document.body.dispatchEvent(
        new MouseEvent("mousemove", {
          clientX: Math.random() * 500,
          clientY: Math.random() * 400,
          bubbles: true,
        })
      );
    }, 50);
    setTimeout(() => {
      clearInterval(iv);
      let best = null;
      // try ret0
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
          resolve({ token: best, via: "async+ret0", progLen: program.length, progHead: program.slice(0, 20) });
        }, [null, null, null, null]);
      } else {
        clearTimeout(t);
        resolve({ token: best, via: "ret0-only", progLen: program.length });
      }
    }, 4000);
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
  return { mint: token, wiz, pageUrl };
});

console.log("chrome-vm mint", {
  len: mint.mint?.token?.length,
  bang: mint.mint?.token?.startsWith("!"),
  via: mint.mint?.via,
  progLen: mint.mint?.progLen,
  err: mint.mint?.err,
  head: mint.mint?.token?.slice(0, 40),
});

const cookies = await page.cookies();
const cookieStr = cookies.map((c) => c.name + "=" + c.value).join("; ");

if (mint.mint?.token?.startsWith("!")) {
  const miParams = buildMi613eParams({
    email: EMAIL,
    bgToken: mint.mint.token,
    wiz: mint.wiz,
  });
  const miUrl = batchUrl({
    rpcids: RPC.email,
    sourcePath: RPC.sourceIdentifier,
    fSid: mint.wiz.fSid,
    bl: mint.wiz.bl,
    dsh: mint.wiz.dsh,
    hl: "zh-CN",
  });
  const miBody = batchBody(RPC.email, miParams, mint.wiz.at);
  const hdr = buildGoogleXhrHeaders({ dsh: mint.wiz.dsh, cookie: cookieStr });
  hdr["Accept-Language"] = "zh-CN,zh;q=0.9";
  const res = await ufetch(miUrl, { method: "POST", headers: hdr, body: miBody });
  const text = await res.text();
  const TL = extractTL(parseWrbFr(text, RPC.email)?.data);
  console.log("MI chrome-vm ds4-token", {
    TL: !!TL,
    TLVal: TL?.slice(0, 40),
    uicd: text.includes("gf.uicd"),
    pwd: text.includes("challenge/pwd") || text.includes("challenge\\/pwd"),
    head: text.replace(/\n/g, "|").slice(0, 200),
  });
  writeFileSync(
    SCRATCH + "/chrome_vm_mint.json",
    JSON.stringify(
      {
        len: mint.mint.token.length,
        TL: !!TL,
        via: mint.mint.via,
        progLen: mint.mint.progLen,
      },
      null,
      2
    )
  );
  if (TL) {
    console.log("SUCCESS: chrome VM + ds4 program token accepted");
    await browser.close();
    process.exit(0);
  }
}

// Control: natural submit token for same session
const client = await page.createCDPSession();
await client.send("Fetch.enable", {
  patterns: [{ urlPattern: "*batchexecute*", requestStage: "Request" }],
});
let miCap = null;
client.on("Fetch.requestPaused", async (ev) => {
  const post = ev.request.postData || "";
  if (post.includes("MI613e") && !miCap) {
    const inner = JSON.parse(JSON.parse(new URLSearchParams(post).get("f.req"))[0][0][1]);
    miCap = { token: inner[37][2][0][1], len: inner[37][2][0][1].length };
  }
  await client.send("Fetch.continueRequest", { requestId: ev.requestId });
});
await page.type("#identifierId", EMAIL, { delay: 10 });
await page.keyboard.press("Enter");
await page.waitForSelector('input[type="password"]', { visible: true, timeout: 45000 });
console.log("natural control token", miCap);

await browser.close();
process.exit(3);
