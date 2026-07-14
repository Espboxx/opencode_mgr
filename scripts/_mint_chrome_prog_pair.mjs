/**
 * Export chrome program+interpreter pair from puppeteer page, mint both in:
 *  A) page.botguard (baseline TL)
 *  B) jsdom with chrome interpreter+program
 *  C) jsdom with undici interpreter+program
 * MI all on undici session.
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
  mintBotguardToken,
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
installProxy(resolveProxy());

// undici session
const jar = new CookieJar();
const authUrl = OPENAUTH.authorizeBase + "cp" + Math.random().toString(36).slice(2);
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
const undiciPack = extractBotguardPack(html);
const wiz = extractWizContext(html, pageUrl);

async function mi(token) {
  if (!token?.startsWith("!")) return { err: "no token" };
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
    hasAAAA: token.includes("AAAA"),
    head: token.slice(0, 40),
  };
}

// chrome: export pack + warm mint
const browser = await puppeteer.launch({
  headless: "new",
  args: [
    "--disable-blink-features=AutomationControlled",
    "--proxy-server=http://127.0.0.1:7897",
  ],
});
let chromePack = null;
let chromeWarm = null;
try {
  const page = await browser.newPage();
  await page.setUserAgent(CHROME_UA);
  const aurl = OPENAUTH.authorizeBase + "cw" + Math.random().toString(36).slice(2);
  await page.goto(aurl, { waitUntil: "networkidle2", timeout: 60000 });
  const gl = await page.waitForSelector('a[href*="/google/authorize"]', {
    timeout: 10000,
  });
  await Promise.all([
    page
      .waitForNavigation({ waitUntil: "domcontentloaded", timeout: 60000 })
      .catch(() => {}),
    gl.click(),
  ]);
  await page.waitForSelector("#identifierId", { timeout: 30000 });
  await page.waitForFunction(() => window.botguard?.a, { timeout: 30000 });
  const chromeHtml = await page.content();
  chromePack = extractBotguardPack(chromeHtml);

  chromeWarm = await page.evaluate(async (program, email) => {
    const el = document.querySelector("#identifierId");
    if (el) {
      el.value = email;
      el.setAttribute("data-initial-value", email);
    }
    const emptyFns = [() => {}, () => {}, () => {}, () => {}];
    const token = await new Promise((resolve) => {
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
    return token;
  }, chromePack.program, acc.email);
} finally {
  await browser.close().catch(() => {});
}

const results = {
  undiciProg: {
    len: undiciPack.program.length,
    head: undiciPack.program.slice(0, 40),
    prefix: undiciPack.program.slice(0, 3),
  },
  chromeProg: {
    len: chromePack.program.length,
    head: chromePack.program.slice(0, 40),
    prefix: chromePack.program.slice(0, 3),
    interpLen: chromePack.interpreter.length,
  },
};

// A chrome warm on undici MI
results.A_chromeWarm = await mi(chromeWarm);

// B jsdom + chrome interpreter + chrome program
{
  const mint = await mintBotguardToken({
    interpreter: chromePack.interpreter,
    program: chromePack.program,
    email: acc.email,
    html,
    pageUrl,
    cookie: jar.header(pageUrl),
  });
  results.B_jsdom_chromePair = {
    bang: mint.bang,
    len: mint.token?.length,
    head: mint.token?.slice(0, 40),
    hasAAAA: mint.token?.includes("AAAA"),
    loadVia: mint.loadVia,
    attempts: mint.attempts?.slice?.(0, 3) || mint.diagnostic,
  };
  if (mint.bang) results.B_mi = await mi(mint.token);
}

// C jsdom + undici pack (shipped path)
{
  const mint = await mintBotguardToken({
    interpreter: undiciPack.interpreter,
    program: undiciPack.program,
    email: acc.email,
    html,
    pageUrl,
    cookie: jar.header(pageUrl),
  });
  results.C_jsdom_undici = {
    bang: mint.bang,
    len: mint.token?.length,
    head: mint.token?.slice(0, 40),
    hasAAAA: mint.token?.includes("AAAA"),
    loadVia: mint.loadVia,
  };
  if (mint.bang) results.C_mi = await mi(mint.token);
}

// D manual jsdom: chrome pair + force UA reads + suppress nothing
{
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
  // Pre-touch navigator like chrome does mid-mint (UA×4)
  try {
    void w.navigator.userAgent;
    void w.navigator.userAgent;
    void w.navigator.userAgent;
    void w.navigator.userAgent;
  } catch {}

  w.eval(chromePack.interpreter);
  let id = w.document.querySelector("#identifierId");
  if (!id) {
    id = w.document.createElement("input");
    id.id = "identifierId";
    id.type = "text";
    w.document.body.appendChild(id);
  }
  id.value = acc.email;
  id.setAttribute("data-initial-value", acc.email);

  // Match chrome element order without extra img: warm with same tags
  for (const tag of ["iframe", "canvas", "span", "a", "iframe", "audio", "video"]) {
    try {
      const el = w.document.createElement(tag);
      if (tag === "canvas") {
        el.width = 300;
        el.height = 150;
        try {
          el.getContext("webgl");
        } catch {}
      }
      if (tag !== "iframe") w.document.body.appendChild(el);
      else {
        // first iframe: append delayed to mimic chrome contentWindow null initially
        // actually append for realm
        w.document.body.appendChild(el);
      }
    } catch {}
  }

  const emptyFns = [() => {}, () => {}, () => {}, () => {}];
  const token = await new Promise((resolve) => {
    const t = setTimeout(() => resolve(null), 18000);
    let snap = null;
    try {
      w.botguard.a(
        chromePack.program,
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
    }, 5000);
  });
  const bang =
    typeof token === "string" && token.startsWith("!") && token.length > 800;
  results.D_manual = {
    bang,
    len: bang ? token.length : 0,
    head: bang ? token.slice(0, 40) : token?.err,
    hasAAAA: bang && token.includes("AAAA"),
  };
  if (bang) results.D_mi = await mi(token);
}

writeFileSync(S + "/mint_chrome_prog_pair.json", JSON.stringify(results, null, 2));
console.log(JSON.stringify(results, null, 2));

const win = [results.B_mi, results.C_mi, results.D_mi].find((x) => x?.TL);
if (win) {
  writeFileSync(
    S + "/mint-accept.json",
    JSON.stringify(
      {
        engine: "jsdom",
        bang: true,
        tokenLen: win.tokenLen,
        tokenHead: win.head,
        TL: true,
        uicd: win.uicd,
        firstAuth: win.firstAuth,
        pwd: win.pwd,
        tlValue: win.tlValue,
        miStatus: win.status,
        ts: Date.now(),
        via: "chrome_prog_pair",
      },
      null,
      2
    )
  );
}
process.exit(win ? 0 : results.A_chromeWarm?.TL ? 2 : 1);
