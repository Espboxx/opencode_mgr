/**
 * Capture page-init botguard.a call (program + snap), wait, then snap for long token.
 * This is how natural submit gets ~2400 tokens — reusing warmed VM.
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

// EARLY: capture every bg.a invocation's program + hold snap refs
await page.evaluateOnNewDocument(() => {
  Object.defineProperty(navigator, "webdriver", { get: () => undefined });
  window.__INIT = { calls: [], snaps: [] };

  const wrap = (bg) => {
    if (!bg || bg.__cap) return bg;
    const oa = bg.a?.bind(bg);
    if (typeof oa === "function") {
      bg.a = function (...args) {
        const entry = {
          t: Date.now(),
          progHead: typeof args[0] === "string" ? args[0].slice(0, 20) : typeof args[0],
          progLen: typeof args[0] === "string" ? args[0].length : 0,
          progPrefix: typeof args[0] === "string" ? args[0].slice(0, 3) : null,
          a2: args[2],
          a3: args[3] === undefined ? "u" : args[3] === null ? "n" : typeof args[3],
          a7: args[7],
        };
        window.__INIT.calls.push(entry);
        // save full program first call
        if (typeof args[0] === "string" && !window.__INIT.prog) {
          window.__INIT.prog = args[0];
        }
        if (typeof args[1] === "function") {
          const ocb = args[1];
          args[1] = function (snap, ...rest) {
            if (typeof snap === "function") {
              window.__INIT.snaps.push(snap);
              entry.gotSnap = true;
            }
            return ocb.call(this, snap, ...rest);
          };
        }
        const ret = oa(...args);
        if (Array.isArray(ret)) {
          entry.retTypes = ret.map((x) => typeof x);
          window.__INIT.lastRet = ret;
        }
        return ret;
      };
    }
    // wrap pOa_
    if (typeof bg.pOa_ === "function") {
      const op = bg.pOa_.bind(bg);
      bg.pOa_ = function (...args) {
        window.__INIT.calls.push({
          t: Date.now(),
          via: "pOa_",
          progLen: typeof args[0] === "string" ? args[0].length : 0,
          progHead: typeof args[0] === "string" ? args[0].slice(0, 20) : null,
        });
        if (typeof args[0] === "string" && !window.__INIT.pOaProg) {
          window.__INIT.pOaProg = args[0];
        }
        if (typeof args[1] === "function") {
          const ocb = args[1];
          args[1] = function (snap, ...rest) {
            if (typeof snap === "function") window.__INIT.snaps.push(snap);
            return ocb.call(this, snap, ...rest);
          };
        }
        return op(...args);
      };
    }
    bg.__cap = true;
    return bg;
  };

  let store;
  Object.defineProperty(window, "botguard", {
    configurable: true,
    enumerable: true,
    get() {
      return store;
    },
    set(v) {
      store = wrap(v);
    },
  });
});

const authUrl = OPENAUTH.authorizeBase + "is" + Math.random().toString(36).slice(2);
await page.goto(authUrl, { waitUntil: "networkidle2", timeout: 60000 });
const gl = await page.waitForSelector('a[href*="/google/authorize"]', { timeout: 8000 });
await Promise.all([
  page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: 60000 }).catch(() => {}),
  gl.click(),
]);
await page.waitForSelector("#identifierId", { visible: true, timeout: 30000 });

// wait for init a() 
await new Promise((r) => setTimeout(r, 2000));
let status = await page.evaluate(() => ({
  calls: window.__INIT?.calls?.length,
  snaps: window.__INIT?.snaps?.length,
  progLen: window.__INIT?.prog?.length,
  progHead: window.__INIT?.prog?.slice(0, 30),
  pOaLen: window.__INIT?.pOaProg?.length,
  callDetail: window.__INIT?.calls,
}));
console.log("after 2s", JSON.stringify(status, null, 2));

// more wait + activity
await page.evaluate(() => {
  for (let i = 0; i < 30; i++) {
    document.body.dispatchEvent(
      new MouseEvent("mousemove", { clientX: 100 + i * 4, clientY: 150 + i * 2, bubbles: true })
    );
  }
});
await new Promise((r) => setTimeout(r, 4000));

// snap all held snaps
const tokens = await page.evaluate(async () => {
  const out = [];
  const snaps = window.__INIT?.snaps || [];
  for (let i = 0; i < snaps.length; i++) {
    const snap = snaps[i];
    try {
      const tok = await new Promise((resolve) => {
        const t = setTimeout(() => resolve(null), 8000);
        try {
          snap((x) => {
            clearTimeout(t);
            resolve(String(x));
          }, [null, null, null, null]);
        } catch (e) {
          clearTimeout(t);
          resolve("ERR:" + e.message);
        }
      });
      out.push({ i, len: tok?.length, bang: tok?.startsWith("!"), head: tok?.slice(0, 40), token: tok });
    } catch (e) {
      out.push({ i, err: e.message });
    }
  }
  // also try lastRet[0]
  if (window.__INIT?.lastRet?.[0]) {
    try {
      const s = window.__INIT.lastRet[0](() => {});
      out.push({
        i: "ret0",
        len: typeof s === "string" ? s.length : -1,
        bang: typeof s === "string" && s.startsWith("!"),
        head: typeof s === "string" ? s.slice(0, 40) : typeof s,
        token: typeof s === "string" ? s : null,
      });
    } catch (e) {
      out.push({ i: "ret0", err: e.message });
    }
  }
  return out;
});
console.log(
  "tokens from init snaps",
  tokens.map((t) => ({ i: t.i, len: t.len, bang: t.bang, err: t.err, head: t.head }))
);

// Get wiz + cookies + try best token on MI
const meta = await page.evaluate(() => {
  const u = new URL(location.href);
  return {
    pageUrl: location.href,
    wiz: {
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
    },
    prog: window.__INIT?.prog,
    pOaProg: window.__INIT?.pOaProg,
  };
});

const cookies = await page.cookies();
const cookieStr = cookies.map((c) => c.name + "=" + c.value).join("; ");

const candidates = tokens.filter((t) => t.token?.startsWith("!")).sort((a, b) => b.len - a.len);
for (const c of candidates) {
  const miParams = buildMi613eParams({ email: EMAIL, bgToken: c.token, wiz: meta.wiz });
  const miUrl = batchUrl({
    rpcids: RPC.email,
    sourcePath: RPC.sourceIdentifier,
    fSid: meta.wiz.fSid,
    bl: meta.wiz.bl,
    dsh: meta.wiz.dsh,
    hl: "zh-CN",
  });
  const miBody = batchBody(RPC.email, miParams, meta.wiz.at);
  const hdr = buildGoogleXhrHeaders({ dsh: meta.wiz.dsh, cookie: cookieStr });
  hdr["Accept-Language"] = "zh-CN,zh;q=0.9";
  const res = await ufetch(miUrl, { method: "POST", headers: hdr, body: miBody });
  const text = await res.text();
  const TL = extractTL(parseWrbFr(text, RPC.email)?.data);
  console.log("MI init-snap", c.i, c.len, {
    TL: !!TL,
    uicd: text.includes("gf.uicd"),
    pwd: text.includes("challenge/pwd") || text.includes("challenge\\/pwd"),
  });
  if (TL) {
    writeFileSync(SCRATCH + "/INIT_SNAP_SUCCESS.txt", String(c.len));
    break;
  }
}

// save programs for comparison
if (meta.prog) writeFileSync(SCRATCH + "/init_prog.txt", meta.prog);
if (meta.pOaProg) writeFileSync(SCRATCH + "/init_poa_prog.txt", meta.pOaProg);

// Also natural submit after and compare
await page.type("#identifierId", EMAIL, { delay: 12 });
await page.keyboard.press("Enter");
await page.waitForSelector('input[type="password"]', { visible: true, timeout: 45000 }).catch(() => null);
const after = await page.evaluate(() => ({
  calls: window.__INIT?.calls?.length,
  snaps: window.__INIT?.snaps?.length,
  callDetail: window.__INIT?.calls?.slice(-5),
}));
console.log("after natural submit", JSON.stringify(after, null, 2));

await browser.close();
