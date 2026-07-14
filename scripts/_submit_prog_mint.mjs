/**
 * Capture submit-time program, mint with it in Chrome VM + jsdom, test MI TL.
 */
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
import { extractBotguardPack, extractWizContext } from "../src/botguardMint.js";
import {
  CookieJar,
  resolveProxy,
  installProxy,
  jarFetch,
  absUrl,
  googleBatch,
} from "../src/httpJar.js";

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

const authUrl = OPENAUTH.authorizeBase + "sp" + Math.random().toString(36).slice(2);
await page.goto(authUrl, { waitUntil: "networkidle2", timeout: 60000 });
const gl = await page.waitForSelector('a[href*="/google/authorize"]', { timeout: 8000 });
await Promise.all([
  page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: 60000 }).catch(() => {}),
  gl.click(),
]);
await page.waitForSelector("#identifierId", { visible: true, timeout: 30000 });
await new Promise((r) => setTimeout(r, 2000));

// late wrap
await page.evaluate(() => {
  window.__CAP = { progs: [], tokens: [] };
  const bg = window.botguard;
  for (const name of ["a", "uOa_", "EOa_", "pOa_"]) {
    if (typeof bg[name] !== "function") continue;
    const orig = bg[name].bind(bg);
    bg[name] = function (...args) {
      if (typeof args[0] === "string" && args[0].length > 5000) {
        window.__CAP.progs.push({ name, prog: args[0], len: args[0].length });
      }
      const ret = orig(...args);
      if (Array.isArray(ret) && typeof ret[0] === "function") {
        const r0 = ret[0];
        ret[0] = function (...ra) {
          const s = r0.apply(this, ra);
          if (typeof s === "string" && s.startsWith("!")) {
            window.__CAP.tokens.push({ via: name + ".r0", token: s, len: s.length });
          }
          return s;
        };
      }
      return ret;
    };
  }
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
await new Promise((r) => setTimeout(r, 500));

const cap = await page.evaluate(() => ({
  progs: (window.__CAP?.progs || []).map((p) => ({ name: p.name, len: p.len, head: p.prog.slice(0, 30) })),
  fullProg: window.__CAP?.progs?.[0]?.prog,
  tokens: (window.__CAP?.tokens || []).map((t) => ({ via: t.via, len: t.len, head: t.token.slice(0, 40) })),
  fullToks: (window.__CAP?.tokens || []).map((t) => t.token),
}));
console.log("captured progs", cap.progs);
console.log("captured toks", cap.tokens);
const submitProg = cap.fullProg;
if (!submitProg) {
  console.log("no submit prog");
  await browser.close();
  process.exit(2);
}
writeFileSync(SCRATCH + "/submit_prog_live.txt", submitProg);
writeFileSync(SCRATCH + "/ds4_live.txt", ds4);
console.log("ds4", ds4.length, "submit", submitProg.length, "eq", ds4 === submitProg);

const cookies = await page.cookies();
const cookieStr = cookies.map((c) => c.name + "=" + c.value).join("; ");

async function tryMi(label, token) {
  if (!token?.startsWith("!")) return console.log(label, "no token");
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
  console.log(label, {
    len: token.length,
    TL: !!TL,
    uicd: text.includes("gf.uicd"),
    pwd: text.includes("challenge/pwd") || text.includes("challenge\\/pwd"),
  });
  return !!TL;
}

// A: natural tokens from page if any
for (const t of cap.fullToks || []) {
  if (await tryMi("A-natural-page-tok", t)) {
    writeFileSync(SCRATCH + "/SUCCESS_PATH.txt", "natural page token");
  }
}

// B: Chrome VM mint with SUBMIT program
const chromeSubmitMint = await page.evaluate(async (prog) => {
  const bg = window.botguard;
  // get unwrapped? our wrap still works
  const emptyFns = [() => {}, () => {}, () => {}, () => {}];
  return await new Promise((resolve) => {
    const t = setTimeout(() => resolve(null), 15000);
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
      return resolve({ err: e.message });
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
          resolve({ token: best, len: best?.length });
        }, [null, null, null, null]);
      } else {
        clearTimeout(t);
        resolve({ token: best, len: best?.length });
      }
    }, 3000);
  });
}, submitProg);
console.log("B chrome+submitProg", chromeSubmitMint?.len, chromeSubmitMint?.token?.slice?.(0, 40));
if (chromeSubmitMint?.token) {
  await tryMi("B-chrome-submitProg", chromeSubmitMint.token);
}

// C: Chrome VM mint with DS4 program (control)
const chromeDs4Mint = await page.evaluate(async (prog) => {
  const bg = window.botguard;
  const emptyFns = [() => {}, () => {}, () => {}, () => {}];
  return await new Promise((resolve) => {
    const t = setTimeout(() => resolve(null), 15000);
    let snap = null;
    const ret = bg.a(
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
          resolve({ token: best, len: best?.length });
        }, [null, null, null, null]);
      } else {
        clearTimeout(t);
        resolve({ token: best, len: best?.length });
      }
    }, 3000);
  });
}, ds4);
console.log("C chrome+ds4", chromeDs4Mint?.len);
if (chromeDs4Mint?.token) await tryMi("C-chrome-ds4", chromeDs4Mint.token);

await browser.close();

// D: jsdom + submit program
installProxy(resolveProxy());
const jar = new CookieJar();
// need fresh session for fair test - use cookies from chrome? try chrome cookies with jsdom token
const pack = extractBotguardPack(html);
const { window } = await createFingerprintEnv({ url: pageUrl, userAgent: CHROME_UA });
window.eval(pack.interpreter);
const bg = window.botguard;
const emptyFns = [() => {}, () => {}, () => {}, () => {}];
const jsdomTok = await new Promise((resolve) => {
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
  const body = window.document.body;
  const iv = setInterval(() => {
    try {
      body.dispatchEvent(
        new window.MouseEvent("mousemove", {
          clientX: Math.random() * 400,
          clientY: Math.random() * 300,
          bubbles: true,
        })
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
    } else clearTimeout(t), resolve(null);
  }, 5000);
});
console.log("D jsdom+submitProg", jsdomTok?.length, jsdomTok?.startsWith("!"), jsdomTok?.slice(0, 40));
if (jsdomTok?.startsWith("!")) {
  // use chrome cookies + wiz
  const miParams = buildMi613eParams({ email: EMAIL, bgToken: jsdomTok, wiz });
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
  const res = await ufetch(miUrl, { method: "POST", headers: hdr, body: miBody });
  const text = await res.text();
  console.log("D MI jsdom+submitProg+chromeCookies", {
    TL: !!extractTL(parseWrbFr(text, RPC.email)?.data),
    uicd: text.includes("gf.uicd"),
    pwd: text.includes("challenge/pwd") || text.includes("challenge\\/pwd"),
  });
}

// E: jsdom + ds4 (control)
const jsdomDs4 = await new Promise((resolve) => {
  const { window: w2 } = await createFingerprintEnv({ url: pageUrl, userAgent: CHROME_UA });
  // can't await inside like this - fix below
  resolve(null);
});
