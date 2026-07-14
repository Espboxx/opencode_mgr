/**
 * Capture full pOa program used by natural submit (not ds:4 uOa).
 * Then mint with that program in jsdom and try MI.
 */
import puppeteer from "puppeteer";
import { writeFileSync, readFileSync } from "node:fs";
import { fetch as ufetch, ProxyAgent, setGlobalDispatcher } from "undici";
import {
  createFingerprintEnv,
  CHROME_UA,
  buildGoogleXhrHeaders,
  OPENAUTH,
  RPC,
} from "../src/env.js";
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

const authUrl = OPENAUTH.authorizeBase + "pp" + Math.random().toString(36).slice(2);
await page.goto(authUrl, { waitUntil: "networkidle2", timeout: 60000 });
const gl = await page.waitForSelector('a[href*="/google/authorize"]', { timeout: 8000 });
await Promise.all([
  page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: 60000 }).catch(() => {}),
  gl.click(),
]);
await page.waitForSelector("#identifierId", { visible: true, timeout: 30000 });
await new Promise((r) => setTimeout(r, 2000));

// wrap live bg before submit
await page.evaluate(() => {
  window.__CAP = { progs: [], toks: [] };
  const bg = window.botguard;
  for (const name of ["a", "pOa_", "uOa_", "EOa_", "bg"]) {
    if (typeof bg[name] !== "function") continue;
    const orig = bg[name].bind(bg);
    bg[name] = function (...args) {
      if (typeof args[0] === "string") {
        window.__CAP.progs.push({
          name,
          len: args[0].length,
          head: args[0].slice(0, 40),
          prefix: args[0].slice(0, 3),
          prog: args[0],
        });
      }
      if (typeof args[1] === "function") {
        const ocb = args[1];
        args[1] = function (snap, ...rest) {
          if (typeof snap === "function") {
            const os = snap;
            args_snap = function (cb, conf) {
              return os.call(
                this,
                function (tok) {
                  window.__CAP.toks.push({
                    name,
                    len: String(tok).length,
                    bang: String(tok).startsWith("!"),
                    token: String(tok),
                  });
                  return cb.apply(this, arguments);
                },
                conf
              );
            };
            var args_snap;
            return ocb.call(this, function (cb, conf) {
              return os.call(
                this,
                function (tok) {
                  window.__CAP.toks.push({
                    name,
                    len: String(tok).length,
                    bang: String(tok).startsWith("!"),
                    head: String(tok).slice(0, 40),
                    token: String(tok),
                  });
                  return cb.apply(this, arguments);
                },
                conf
              );
            }, ...rest);
          }
          return ocb.call(this, snap, ...rest);
        };
      }
      const ret = orig(...args);
      if (Array.isArray(ret) && typeof ret[0] === "function") {
        const r0 = ret[0];
        ret[0] = function (cb) {
          const s = r0.call(this, function (tok) {
            window.__CAP.toks.push({
              name: name + ".ret0cb",
              len: String(tok).length,
              bang: String(tok).startsWith("!"),
              token: String(tok),
            });
            if (cb) return cb.apply(this, arguments);
          });
          if (typeof s === "string") {
            window.__CAP.toks.push({
              name: name + ".ret0",
              len: s.length,
              bang: s.startsWith("!"),
              token: s,
            });
          }
          return s;
        };
      }
      return ret;
    };
  }
});

await page.type("#identifierId", EMAIL, { delay: 15 });
await page.keyboard.press("Enter");
await page.waitForSelector('input[type="password"]', { visible: true, timeout: 45000 });
await new Promise((r) => setTimeout(r, 1000));

const cap = await page.evaluate(() => ({
  progs: (window.__CAP?.progs || []).map((p) => ({
    name: p.name,
    len: p.len,
    head: p.head,
    prefix: p.prefix,
  })),
  toks: (window.__CAP?.toks || []).map((t) => ({
    name: t.name,
    len: t.len,
    bang: t.bang,
    head: t.token?.slice(0, 40),
  })),
  // full programs
  fullProgs: (window.__CAP?.progs || []).map((p) => p.prog),
  fullToks: (window.__CAP?.toks || []).map((t) => t.token),
  wiz: (() => {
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
  })(),
  pageUrl: location.href,
  html: document.documentElement.innerHTML,
}));

console.log("progs", cap.progs);
console.log("toks", cap.toks);

if (cap.fullProgs[0]) {
  writeFileSync(SCRATCH + "/natural_prog.txt", cap.fullProgs[0]);
  console.log("saved prog0", cap.fullProgs[0].length, cap.fullProgs[0].slice(0, 20));
}
if (cap.fullProgs[1]) {
  writeFileSync(SCRATCH + "/natural_prog1.txt", cap.fullProgs[1]);
  console.log("saved prog1", cap.fullProgs[1].length, cap.fullProgs[1].slice(0, 20));
}

// Compare to ds:4
const pack = extractBotguardPack(cap.html);
console.log("ds4 prog", pack.program.length, pack.program.slice(0, 20));
console.log(
  "same as natural0?",
  cap.fullProgs[0] === pack.program,
  "same as pOa transform?",
  cap.fullProgs[0] === "pOa" + pack.program.slice(3)
);

// Use best natural token with chrome cookies for baseline
const cookies = await page.cookies();
const cookieStr = cookies.map((c) => c.name + "=" + c.value).join("; ");
const bestTok = cap.fullToks.filter((t) => t?.startsWith("!")).sort((a, b) => b.length - a.length)[0];
console.log("best natural tok", bestTok?.length);

if (bestTok) {
  const miParams = buildMi613eParams({ email: EMAIL, bgToken: bestTok, wiz: cap.wiz });
  const miUrl = batchUrl({
    rpcids: RPC.email,
    sourcePath: RPC.sourceIdentifier,
    fSid: cap.wiz.fSid,
    bl: cap.wiz.bl,
    dsh: cap.wiz.dsh,
    hl: "zh-CN",
  });
  const miBody = batchBody(RPC.email, miParams, cap.wiz.at);
  const hdr = buildGoogleXhrHeaders({ dsh: cap.wiz.dsh, cookie: cookieStr });
  const res = await ufetch(miUrl, { method: "POST", headers: hdr, body: miBody });
  const text = await res.text();
  console.log("MI natural-token-undici", {
    TL: !!extractTL(parseWrbFr(text, RPC.email)?.data),
    uicd: text.includes("gf.uicd"),
    pwd: text.includes("challenge/pwd") || text.includes("challenge\\/pwd"),
  });
}

await browser.close();

// jsdom mint with natural program
if (cap.fullProgs[0]) {
  installProxy(resolveProxy());
  const jar = new CookieJar();
  const authUrl2 = OPENAUTH.authorizeBase + "jp" + Math.random().toString(36).slice(2);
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
  const livePack = extractBotguardPack(html);
  const wiz = extractWizContext(html, pageUrl);

  // Use live interpreter + NATURAL program from other session? program is session-bound
  // Better: use live program but with pOa prefix if natural used pOa
  const natProg = cap.fullProgs[0];
  const tryProgs = [
    ["live-uOa", livePack.program],
    ["live-pOa", livePack.program.startsWith("uOa") ? "pOa" + livePack.program.slice(3) : livePack.program],
    ["nat-prog", natProg],
  ];

  for (const [label, prog] of tryProgs) {
    const { window } = await createFingerprintEnv({ url: pageUrl, userAgent: CHROME_UA });
    window.eval(livePack.interpreter);
    const bg = window.botguard;
    const emptyFns = [() => {}, () => {}, () => {}, () => {}];
    const token = await new Promise((resolve) => {
      const t = setTimeout(() => resolve(null), 20000);
      let snap = null;
      // use pOa_ if available and label has pOa
      const method = label.includes("pOa") && typeof bg.pOa_ === "function" ? "pOa_" : "a";
      const fn = bg[method].bind(bg);
      const progArg = method === "pOa_" && prog.startsWith("pOa") ? prog.slice(3) : prog;
      fn(
        progArg,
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
        } else {
          clearTimeout(t);
          resolve(null);
        }
      }, 5000);
    });
    console.log("jsdom", label, token?.length, token?.startsWith("!"));
    if (!token?.startsWith("!")) continue;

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
    const miRes = await googleBatch(jar, {
      url: miUrl,
      dsh: wiz.dsh,
      body: miBody,
      referer: pageUrl,
    });
    const miText = await miRes.text();
    const TL = extractTL(parseWrbFr(miText, RPC.email)?.data);
    console.log("MI jsdom", label, {
      TL: !!TL,
      uicd: miText.includes("gf.uicd"),
      pwd: miText.includes("challenge/pwd") || miText.includes("challenge\\/pwd"),
    });
    if (TL) {
      writeFileSync(SCRATCH + "/JSDOM_POA_SUCCESS.txt", label);
      break;
    }
  }
}
