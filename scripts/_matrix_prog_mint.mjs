import puppeteer from "puppeteer";
import { writeFileSync, readFileSync } from "node:fs";
import { fetch as ufetch, ProxyAgent, setGlobalDispatcher } from "undici";
import {
  CHROME_UA,
  buildGoogleXhrHeaders,
  OPENAUTH,
  RPC,
  createFingerprintEnv,
} from "../src/env.js";
import { buildMi613eParams, parseWrbFr, extractTL } from "../src/protocolLoginZero.js";
import { batchUrl, batchBody } from "../src/httpJar.js";
import { parseAccounts } from "../src/accountParser.js";
import { extractBotguardPack } from "../src/botguardMint.js";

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

const authUrl = OPENAUTH.authorizeBase + "x" + Math.random().toString(36).slice(2);
await page.goto(authUrl, { waitUntil: "networkidle2", timeout: 60000 });
const gl = await page.waitForSelector('a[href*="/google/authorize"]', { timeout: 8000 });
await Promise.all([
  page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: 60000 }).catch(() => {}),
  gl.click(),
]);
await page.waitForSelector("#identifierId", { visible: true, timeout: 30000 });
await new Promise((r) => setTimeout(r, 2000));

await page.evaluate(() => {
  window.__P = [];
  const bg = window.botguard;
  const oa = bg.a.bind(bg);
  bg.a = function (...args) {
    if (typeof args[0] === "string" && args[0].length > 5000) window.__P.push(args[0]);
    return oa(...args);
  };
});

const ds4 = await page.evaluate(() => {
  const html = document.documentElement.innerHTML;
  const start = html.indexOf("key: 'ds:4'");
  const chunk = html.slice(start, start + 250000);
  const dataPart = chunk.slice(chunk.indexOf("data:") + 5);
  const data = new Function("return (" + dataPart.slice(0, dataPart.indexOf(", sideChannel")) + ")")();
  return data[4][4];
});
const html = await page.content();
const pageUrl = page.url();
const wiz = await page.evaluate(() => {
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

await page.type("#identifierId", EMAIL, { delay: 12 });
await page.keyboard.press("Enter");
await page.waitForSelector('input[type="password"]', { visible: true, timeout: 45000 });
const submitProg = await page.evaluate(() => window.__P[0]);
console.log("ds4", ds4.length, "submit", submitProg?.length, "eq", ds4 === submitProg);
writeFileSync(SCRATCH + "/submit_prog_live.txt", submitProg || "");
writeFileSync(SCRATCH + "/ds4_live.txt", ds4);
const cookies = await page.cookies();
const cookieStr = cookies.map((c) => c.name + "=" + c.value).join("; ");

async function mintInPage(prog, delay) {
  return page.evaluate(
    async (prog, delay) => {
      const bg = window.botguard;
      const emptyFns = [() => {}, () => {}, () => {}, () => {}];
      return await new Promise((resolve) => {
        const t = setTimeout(() => resolve(null), 20000);
        let snap = null;
        let ret;
        try {
          ret = bg.a(
            prog,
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
          return resolve(null);
        }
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
    },
    prog,
    delay
  );
}

async function tryMi(label, token) {
  if (!token?.startsWith("!")) return console.log(label, "no tok");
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
  const TL = extractTL(parseWrbFr(text, RPC.email)?.data);
  const out = {
    len: token.length,
    TL: !!TL,
    uicd: text.includes("gf.uicd"),
    pwd: text.includes("challenge/pwd") || text.includes("challenge\\/pwd"),
  };
  console.log(label, out);
  return out;
}

const results = {};
const tokSub = await mintInPage(submitProg, 3000);
console.log("mint submitProg", tokSub?.length);
results.chromeSubmit = await tryMi("chrome+submitProg", tokSub);

const tokDs4 = await mintInPage(ds4, 3000);
console.log("mint ds4", tokDs4?.length);
results.chromeDs4 = await tryMi("chrome+ds4", tokDs4);

// jsdom submit prog
const pack = extractBotguardPack(html);
const { window } = await createFingerprintEnv({ url: pageUrl, userAgent: CHROME_UA });
window.eval(pack.interpreter);
const bg = window.botguard;
const emptyFns = [() => {}, () => {}, () => {}, () => {}];
const jsTok = await new Promise((resolve) => {
  const t = setTimeout(() => resolve(null), 20000);
  let snap = null;
  bg.a(
    submitProg,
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
    if (typeof snap === "function")
      snap((tok) => {
        clearTimeout(t);
        resolve(String(tok));
      }, [null, null, null, null]);
    else {
      clearTimeout(t);
      resolve(null);
    }
  }, 5000);
});
console.log("jsdom submitProg", jsTok?.length, jsTok?.startsWith("!"));
results.jsdomSubmit = await tryMi("jsdom+submitProg", jsTok);

const jsTok2 = await new Promise((resolve) => {
  const t = setTimeout(() => resolve(null), 20000);
  let snap = null;
  bg.a(
    ds4,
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
    if (typeof snap === "function")
      snap((tok) => {
        clearTimeout(t);
        resolve(String(tok));
      }, [null, null, null, null]);
    else {
      clearTimeout(t);
      resolve(null);
    }
  }, 5000);
});
console.log("jsdom ds4", jsTok2?.length, jsTok2?.startsWith("!"));
results.jsdomDs4 = await tryMi("jsdom+ds4", jsTok2);

writeFileSync(SCRATCH + "/matrix_prog_mint.json", JSON.stringify(results, null, 2));
await browser.close();
const any = Object.values(results).some((r) => r?.TL);
process.exit(any ? 0 : 3);
