/**
 * Mint with exact Chrome natural a() signature:
 * a(program, cb, true, undefined, h, [[],[]], "", false, [fn,fn,fn,fn])
 * And compare token acceptance on MI.
 */
import puppeteer from "puppeteer";
import { writeFileSync, readFileSync } from "node:fs";
import { fetch as ufetch, ProxyAgent, setGlobalDispatcher } from "undici";
import { createFingerprintEnv, CHROME_UA, buildGoogleXhrHeaders, OPENAUTH, RPC } from "../src/env.js";
import { extractBotguardPack, extractWizContext } from "../src/botguardMint.js";
import { buildMi613eParams, parseWrbFr, extractTL } from "../src/protocolLoginZero.js";
import { batchUrl, batchBody, CookieJar, resolveProxy, installProxy, jarFetch, absUrl, googleBatch } from "../src/httpJar.js";
import { parseAccounts } from "../src/accountParser.js";

setGlobalDispatcher(new ProxyAgent("http://127.0.0.1:7897"));
const EMAIL = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0].email;
const SCRATCH = "C:/Users/93715/AppData/Local/Temp/grok-goal-67a1457cd9bc/implementer";

const emptyFns = [() => {}, () => {}, () => {}, () => {}];

// --- Part 1: Chrome mint with natural args ---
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

const authUrl = OPENAUTH.authorizeBase + "na" + Math.random().toString(36).slice(2);
await page.goto(authUrl, { waitUntil: "networkidle2", timeout: 60000 });
const gl = await page.waitForSelector('a[href*="/google/authorize"]', { timeout: 8000 });
await Promise.all([
  page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: 60000 }).catch(() => {}),
  gl.click(),
]);
await page.waitForSelector("#identifierId", { visible: true, timeout: 30000 });
await new Promise((r) => setTimeout(r, 4000));

const chromeMints = await page.evaluate(async () => {
  const html = document.documentElement.innerHTML;
  const pageUrl = location.href;
  const start = html.indexOf("key: 'ds:4'");
  const chunk = html.slice(start, start + 250000);
  const dataPart = chunk.slice(chunk.indexOf("data:") + 5);
  const data = new Function("return (" + dataPart.slice(0, dataPart.indexOf(", sideChannel")) + ")")();
  const program = data[4][4];
  const bg = window.botguard;
  const emptyFns = [() => {}, () => {}, () => {}, () => {}];
  const h = () => {};

  function mint(label, aRest, conf, delay) {
    return new Promise((resolve) => {
      const t = setTimeout(() => resolve({ label, err: "timeout" }), 20000);
      let snap = null;
      try {
        bg.a(
          program,
          (s) => {
            snap = s;
          },
          ...aRest
        );
      } catch (e) {
        clearTimeout(t);
        return resolve({ label, err: e.message });
      }
      setTimeout(() => {
        if (typeof snap !== "function") {
          clearTimeout(t);
          return resolve({ label, err: "no snap" });
        }
        try {
          if (conf === undefined) {
            snap((tok) => {
              clearTimeout(t);
              resolve({ label, len: String(tok).length, bang: String(tok).startsWith("!"), head: String(tok).slice(0, 40), token: String(tok) });
            });
          } else {
            snap((tok) => {
              clearTimeout(t);
              resolve({ label, len: String(tok).length, bang: String(tok).startsWith("!"), head: String(tok).slice(0, 40), token: String(tok) });
            }, conf);
          }
        } catch (e) {
          clearTimeout(t);
          resolve({ label, err: e.message });
        }
      }, delay);
    });
  }

  // activity
  for (let i = 0; i < 40; i++) {
    document.body.dispatchEvent(
      new MouseEvent("mousemove", { clientX: 50 + i * 3, clientY: 80 + i * 2, bubbles: true })
    );
  }

  const variants = [];
  // natural signature
  variants.push(
    await mint(
      "nat-args-null4-4s",
      [true, undefined, h, [[], []], "", false, emptyFns],
      [null, null, null, null],
      4000
    )
  );
  variants.push(
    await mint(
      "nat-args-undef-conf-4s",
      [true, undefined, h, [[], []], "", false, emptyFns],
      undefined,
      4000
    )
  );
  variants.push(
    await mint(
      "old-args-body-true-4s",
      [true, document.body, h, [[], []], "", true, {}],
      [null, null, null, null],
      4000
    )
  );
  variants.push(
    await mint(
      "nat-args-null4-0s",
      [true, undefined, h, [[], []], "", false, emptyFns],
      [null, null, null, null],
      0
    )
  );

  // also try invoking snap with more conf elements
  variants.push(
    await mint(
      "nat-conf-empty-arr",
      [true, undefined, h, [[], []], "", false, emptyFns],
      [],
      3000
    )
  );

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

  return {
    variants: variants.map((v) => ({
      label: v.label,
      len: v.len,
      bang: v.bang,
      err: v.err,
      head: v.head,
      token: v.token,
    })),
    wiz,
    pageUrl,
    html,
  };
});

console.log(
  "chrome variants",
  chromeMints.variants.map((v) => ({ label: v.label, len: v.len, bang: v.bang, err: v.err }))
);

const cookies = await page.cookies();
const cookieStr = cookies.map((c) => c.name + "=" + c.value).join("; ");

// Try each chrome token on MI via undici
for (const v of chromeMints.variants) {
  if (!v.token?.startsWith("!")) continue;
  const miParams = buildMi613eParams({
    email: EMAIL,
    bgToken: v.token,
    wiz: chromeMints.wiz,
  });
  const miUrl = batchUrl({
    rpcids: RPC.email,
    sourcePath: RPC.sourceIdentifier,
    fSid: chromeMints.wiz.fSid,
    bl: chromeMints.wiz.bl,
    dsh: chromeMints.wiz.dsh,
    hl: "zh-CN",
  });
  const miBody = batchBody(RPC.email, miParams, chromeMints.wiz.at);
  const hdr = buildGoogleXhrHeaders({ dsh: chromeMints.wiz.dsh, cookie: cookieStr });
  hdr["Accept-Language"] = "zh-CN,zh;q=0.9";
  const res = await ufetch(miUrl, { method: "POST", headers: hdr, body: miBody });
  const text = await res.text();
  const TL = extractTL(parseWrbFr(text, RPC.email)?.data);
  console.log("MI chrome-" + v.label, {
    len: v.len,
    TL: !!TL,
    uicd: text.includes("gf.uicd"),
    pwd: text.includes("challenge/pwd") || text.includes("challenge\\/pwd"),
  });
  if (TL) {
    writeFileSync(SCRATCH + "/NATURAL_ARGS_SUCCESS.txt", v.label + " " + v.len);
    break;
  }
}

await browser.close();

// --- Part 2: jsdom with natural args ---
installProxy(resolveProxy());
const jar = new CookieJar();
const authUrl2 = OPENAUTH.authorizeBase + "jb" + Math.random().toString(36).slice(2);
let r = await jarFetch(jar, authUrl2);
r = await jarFetch(jar, OPENAUTH.googleAuthorize, { referer: authUrl2 });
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
const { window } = await createFingerprintEnv({ url: pageUrl, userAgent: CHROME_UA });
window.eval(pack.interpreter);
const bg = window.botguard;
const h = () => {};
const efn = [() => {}, () => {}, () => {}, () => {}];

const nodeTok = await new Promise((resolve) => {
  const t = setTimeout(() => resolve(null), 20000);
  let snap = null;
  bg.a(
    pack.program,
    (s) => {
      snap = s;
    },
    true,
    undefined,
    h,
    [[], []],
    "",
    false,
    efn
  );
  // activity 4s
  const body = window.document.body;
  const iv = setInterval(() => {
    try {
      body.dispatchEvent(
        new window.MouseEvent("mousemove", { clientX: Math.random() * 500, clientY: Math.random() * 400, bubbles: true })
      );
    } catch {}
  }, 50);
  setTimeout(() => {
    clearInterval(iv);
    if (typeof snap === "function") {
      snap((tok) => {
        clearTimeout(t);
        resolve(String(tok));
      }, [null, null, null, null]);
    } else {
      clearTimeout(t);
      resolve(null);
    }
  }, 4500);
});

console.log("jsdom natural-args token", nodeTok?.length, nodeTok?.startsWith("!"));
if (nodeTok?.startsWith("!")) {
  const miParams = buildMi613eParams({ email: EMAIL, bgToken: nodeTok, wiz });
  const miUrl = batchUrl({
    rpcids: RPC.email,
    sourcePath: RPC.sourceIdentifier,
    fSid: wiz.fSid,
    bl: wiz.bl,
    dsh: wiz.dsh,
    hl: "zh-CN",
  });
  const miBody = batchBody(RPC.email, miParams, wiz.at);
  const miRes = await googleBatch(jar, { url: miUrl, dsh: wiz.dsh, body: miBody, referer: pageUrl });
  const miText = await miRes.text();
  const TL = extractTL(parseWrbFr(miText, RPC.email)?.data);
  console.log("MI jsdom-natural-args", {
    TL: !!TL,
    uicd: miText.includes("gf.uicd"),
    pwd: miText.includes("challenge/pwd") || miText.includes("challenge\\/pwd"),
    head: miText.replace(/\n/g, "|").slice(0, 200),
  });
}
