/**
 * Capture exact bg.a arguments + ret[0]/async snap timing in Chrome natural path
 * vs our manual mint. Also try minting with document.body vs undefined.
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
  window.__A = [];
});

// Early wrap via CDP binding - evaluateOnNewDocument with poll
await page.evaluateOnNewDocument(() => {
  const wrap = () => {
    const bg = window.botguard;
    if (!bg || bg.__aw) return !!bg;
    if (typeof bg.a !== "function") return false;
    const oa = bg.a.bind(bg);
    bg.a = function (...args) {
      const rec = {
        t: Date.now(),
        n: args.length,
        types: args.map((a) => (a === null ? "null" : a === undefined ? "undefined" : typeof a)),
        a2: args[2],
        a3: args[3] === undefined ? "u" : args[3] === null ? "n" : args[3]?.nodeName || typeof args[3],
        a6: args[6],
        a7: args[7],
        a8len: Array.isArray(args[8]) ? args[8].length : typeof args[8],
        progLen: typeof args[0] === "string" ? args[0].length : 0,
        progHead: typeof args[0] === "string" ? args[0].slice(0, 20) : null,
        stack: (new Error().stack || "").split("\n").slice(1, 8),
      };
      window.__A.push(rec);
      // wrap snap
      if (typeof args[1] === "function") {
        const ocb = args[1];
        args[1] = function (snap, ...rest) {
          rec.gotSnap = typeof snap;
          rec.restN = rest.length;
          if (typeof snap === "function") {
            const os = snap;
            return ocb.call(
              this,
              function (cb, conf) {
                rec.snapConf = (() => {
                  try {
                    return JSON.parse(JSON.stringify(conf));
                  } catch {
                    return String(conf);
                  }
                })();
                rec.snapAt = Date.now();
                return os.call(this, function (tok) {
                  rec.tokLen = String(tok).length;
                  rec.tokBang = String(tok).startsWith("!");
                  rec.tokHead = String(tok).slice(0, 40);
                  rec.tok = String(tok);
                  return cb.apply(this, arguments);
                }, conf);
              },
              ...rest
            );
          }
          return ocb.call(this, snap, ...rest);
        };
      }
      const ret = oa(...args);
      if (Array.isArray(ret)) {
        rec.retTypes = ret.map((x) => typeof x);
        if (typeof ret[0] === "function") {
          const r0 = ret[0];
          ret[0] = function (...ra) {
            const s = r0.apply(this, ra);
            if (typeof s === "string") {
              rec.r0Len = s.length;
              rec.r0Bang = s.startsWith("!");
              rec.r0Head = s.slice(0, 40);
              rec.r0 = s;
            }
            return s;
          };
        }
      }
      return ret;
    };
    bg.__aw = true;
    return true;
  };
  const iv = setInterval(() => {
    if (wrap()) clearInterval(iv);
  }, 5);
});

const authUrl = OPENAUTH.authorizeBase + "cm" + Math.random().toString(36).slice(2);
await page.goto(authUrl, { waitUntil: "networkidle2", timeout: 60000 });
const gl = await page.waitForSelector('a[href*="/google/authorize"]', { timeout: 8000 });
await Promise.all([
  page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: 60000 }).catch(() => {}),
  gl.click(),
]);
await page.waitForSelector("#identifierId", { visible: true, timeout: 30000 });
await new Promise((r) => setTimeout(r, 2500));

// Manual mint variants BEFORE natural submit
const manuals = await page.evaluate(async () => {
  const html = document.documentElement.innerHTML;
  const start = html.indexOf("key: 'ds:4'");
  const chunk = html.slice(start, start + 250000);
  const dataPart = chunk.slice(chunk.indexOf("data:") + 5);
  const data = new Function("return (" + dataPart.slice(0, dataPart.indexOf(", sideChannel")) + ")")();
  const program = data[4][4];
  const bg = window.botguard;
  // force wrap if needed
  if (!bg.__aw) {
    /* already wrapped via early */
  }
  const emptyFns = [() => {}, () => {}, () => {}, () => {}];

  async function mint(label, aArgs, delay) {
    return new Promise((resolve) => {
      const t = setTimeout(() => resolve({ label, err: "timeout" }), 12000);
      let snap = null;
      let ret;
      try {
        ret = bg.a(
          program,
          (s) => {
            snap = s;
          },
          ...aArgs
        );
      } catch (e) {
        clearTimeout(t);
        return resolve({ label, err: e.message });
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
            resolve({ label, len: best?.length, bang: best?.startsWith("!"), token: best });
          }, [null, null, null, null]);
        } else {
          clearTimeout(t);
          resolve({ label, len: best?.length, bang: best?.startsWith("!"), token: best });
        }
      }, delay);
    });
  }

  const out = [];
  out.push(await mint("undef-el-false", [true, undefined, () => {}, [[], []], "", false, emptyFns], 2500));
  out.push(await mint("body-el-true", [true, document.body, () => {}, [[], []], "", true, {}], 2500));
  out.push(await mint("body-el-false", [true, document.body, () => {}, [[], []], "", false, emptyFns], 2500));
  out.push(await mint("null-el-false", [true, null, () => {}, [[], []], "", false, emptyFns], 2500));
  return { out, programLen: program.length, aLog: window.__A };
});

console.log(
  "manual mints",
  manuals.out.map((m) => ({ label: m.label, len: m.len, bang: m.bang, err: m.err }))
);
console.log("a calls so far", manuals.aLog?.length);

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
const cookies = await page.cookies();
const cookieStr = cookies.map((c) => c.name + "=" + c.value).join("; ");

async function tryMi(label, token) {
  if (!token?.startsWith("!")) return;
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
  const TL = !!extractTL(parseWrbFr(text, RPC.email)?.data);
  console.log("MI", label, {
    len: token.length,
    TL,
    uicd: text.includes("gf.uicd"),
    pwd: text.includes("challenge/pwd") || text.includes("challenge\\/pwd"),
  });
  return TL;
}

for (const m of manuals.out) {
  if (m.token) await tryMi(m.label, m.token);
}

// Natural submit
await page.type("#identifierId", EMAIL, { delay: 12 });
await page.keyboard.press("Enter");
await page.waitForSelector('input[type="password"]', { visible: true, timeout: 45000 });
await new Promise((r) => setTimeout(r, 800));

const after = await page.evaluate(() => window.__A);
console.log(
  "all a() calls",
  after.map((a) => ({
    progLen: a.progLen,
    a3: a.a3,
    a7: a.a7,
    tokLen: a.tokLen || a.r0Len,
    bang: a.tokBang || a.r0Bang,
    snapConf: a.snapConf,
  }))
);
writeFileSync(SCRATCH + "/compare_mint_args.json", JSON.stringify({ manuals: manuals.out.map((m)=>({label:m.label,len:m.len,bang:m.bang})), after }, null, 2));

// Try natural token if captured
const natTok = after.map((a) => a.tok || a.r0).filter((t) => t?.startsWith("!")).sort((a, b) => b.length - a.length)[0];
if (natTok) {
  console.log("natural token len", natTok.length);
  await tryMi("natural", natTok);
}

await browser.close();
