/**
 * Critical path-C with SAME undici program:
 * 1) mint in chrome page.botguard with undici program
 * 2) mint in jsdom with same program+interpreter
 * 3) MI both on undici session
 * Also dump loadTimes/csi/canvasSum after env apply.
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

const jar = new CookieJar();
const authUrl = OPENAUTH.authorizeBase + "sp" + Math.random().toString(36).slice(2);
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

// env surface selfcheck
const { window: w } = await createFingerprintEnv({
  url: pageUrl,
  userAgent: CHROME_UA,
});
const c2 = w.document.createElement("canvas");
c2.width = 220;
c2.height = 30;
const ctx = c2.getContext("2d");
ctx.fillStyle = "#f60";
ctx.fillRect(125, 1, 62, 20);
ctx.fillStyle = "#069";
ctx.fillText("Cwm fjordbank glyphs vext quiz, 😃", 2, 15);
const id = ctx.getImageData(0, 0, 220, 30);
let canvasSum = 0;
for (let i = 0; i < id.data.length; i++) canvasSum += id.data[i];
const surface = {
  canvasSum,
  dataUrlLen: c2.toDataURL().length,
  loadTimes: w.chrome.loadTimes(),
  csi: w.chrome.csi(),
  setTimeoutHead: Function.prototype.toString.call(w.setTimeout).slice(0, 80),
};

// jsdom mint
const mintJ = await mintBotguardToken({
  interpreter: pack.interpreter,
  program: pack.program,
  email: acc.email,
  html,
  pageUrl,
  cookie: jar.header(pageUrl),
});

// chrome mint with same program
const browser = await puppeteer.launch({
  headless: "new",
  args: [
    "--disable-blink-features=AutomationControlled",
    "--proxy-server=http://127.0.0.1:7897",
  ],
});
let mintC = null;
try {
  const page = await browser.newPage();
  await page.setUserAgent(CHROME_UA);
  const aurl = OPENAUTH.authorizeBase + "sc" + Math.random().toString(36).slice(2);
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
  await page.type("#identifierId", acc.email, { delay: 8 });
  await new Promise((r) => setTimeout(r, 300));
  mintC = await page.evaluate(async (program, email) => {
    const el = document.querySelector("#identifierId");
    if (el) {
      el.value = email;
      el.setAttribute("data-initial-value", email);
    }
    const emptyFns = [() => {}, () => {}, () => {}, () => {}];
    return await new Promise((resolve) => {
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
      }, 4500);
    });
  }, pack.program, acc.email);
} finally {
  await browser.close().catch(() => {});
}

const out = {
  programLen: pack.program.length,
  programHead: pack.program.slice(0, 40),
  prefix: pack.program.slice(0, 3),
  surface,
  jsdom: {
    bang: mintJ.bang,
    len: mintJ.token?.length,
    head: mintJ.token?.slice(0, 40),
    hasAAAA: mintJ.token?.includes("AAAA"),
  },
  chrome: {
    bang: !!(mintC && mintC[0] === "!"),
    len: mintC?.length,
    head: mintC?.slice(0, 40),
    hasAAAA: !!(mintC && mintC.includes("AAAA")),
  },
  mi: {},
};

if (mintJ.bang) out.mi.jsdom = await mi(mintJ.token);
if (mintC?.startsWith("!")) out.mi.chrome_undici = await mi(mintC);

if (out.mi.jsdom?.TL) {
  writeFileSync(
    S + "/mint-accept.json",
    JSON.stringify(
      {
        engine: "jsdom",
        bang: true,
        tokenLen: mintJ.token.length,
        tokenHead: mintJ.token.slice(0, 48),
        ...out.mi.jsdom,
        miStatus: out.mi.jsdom.status,
        ts: Date.now(),
        via: "same_prog_canvas_loadtimes",
      },
      null,
      2
    )
  );
}

writeFileSync(S + "/same_prog_mi.json", JSON.stringify(out, null, 2));
// also refresh path_c
writeFileSync(
  S + "/path_c_oracle.json",
  JSON.stringify(
    {
      ts: Date.now(),
      jsdom: {
        bang: out.jsdom.bang,
        len: out.jsdom.len,
        head: out.jsdom.head,
        packLen: pack.program.length,
        mi: out.mi.jsdom,
      },
      chrome: {
        bang: out.chrome.bang,
        len: out.chrome.len,
        head: out.chrome.head,
        programLen: pack.program.length,
        mi_on_undici_session: out.mi.chrome_undici,
      },
      conclusion: out.mi.chrome_undici?.TL
        ? "host residual confirmed"
        : "chrome also failed or pending",
    },
    null,
    2
  )
);

console.log(JSON.stringify(out, null, 2));
process.exit(out.mi.jsdom?.TL ? 0 : 1);
