/**
 * In Chrome: after page load, find the BotGuard instance created by the page
 * (not a fresh a() call), snap it, measure token, try MI.
 *
 * Also dump how kB stores the snap function.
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
  window.__HOLD = { snaps: [], rets: [], aCalls: 0 };
  // Capture snaps without breaking natural flow: wrap after set
  let store;
  Object.defineProperty(window, "botguard", {
    configurable: true,
    enumerable: true,
    get() {
      return store;
    },
    set(v) {
      if (v && !v.__hold && typeof v.a === "function") {
        const oa = v.a.bind(v);
        v.a = function (...args) {
          window.__HOLD.aCalls++;
          if (typeof args[1] === "function") {
            const ocb = args[1];
            args[1] = function (snap, ...rest) {
              if (typeof snap === "function") {
                window.__HOLD.snaps.push(snap);
              }
              // call original so page works
              return ocb.call(this, snap, ...rest);
            };
          }
          const ret = oa(...args);
          if (Array.isArray(ret)) window.__HOLD.rets.push(ret);
          return ret;
        };
        v.__hold = true;
      }
      store = v;
    },
  });
});

const authUrl = OPENAUTH.authorizeBase + "w" + Math.random().toString(36).slice(2);
await page.goto(authUrl, { waitUntil: "networkidle2", timeout: 60000 });
const gl = await page.waitForSelector('a[href*="/google/authorize"]', { timeout: 8000 });
await Promise.all([
  page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: 60000 }).catch(() => {}),
  gl.click(),
]);
await page.waitForSelector("#identifierId", { visible: true, timeout: 30000 });
await new Promise((r) => setTimeout(r, 5000));

const hold = await page.evaluate(() => ({
  aCalls: window.__HOLD?.aCalls,
  snaps: window.__HOLD?.snaps?.length,
  rets: window.__HOLD?.rets?.length,
  bgKeys: Object.keys(window.botguard || {}),
}));
console.log("hold after 5s", hold);

// Try snap held functions
const fromHold = await page.evaluate(async () => {
  const out = [];
  for (let i = 0; i < (window.__HOLD?.snaps || []).length; i++) {
    const snap = window.__HOLD.snaps[i];
    const tok = await new Promise((resolve) => {
      const t = setTimeout(() => resolve(null), 5000);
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
  }
  // ret[0] poll
  for (let ri = 0; ri < (window.__HOLD?.rets || []).length; ri++) {
    const ret = window.__HOLD.rets[ri];
    if (typeof ret[0] === "function") {
      try {
        const s = ret[0](() => {});
        out.push({
          i: "ret" + ri,
          len: typeof s === "string" ? s.length : -1,
          bang: typeof s === "string" && s.startsWith("!"),
          head: typeof s === "string" ? s.slice(0, 40) : typeof s,
          token: typeof s === "string" ? s : null,
        });
      } catch (e) {
        out.push({ i: "ret" + ri, err: e.message });
      }
    }
  }
  return out;
});
console.log(
  "fromHold",
  fromHold.map((t) => ({ i: t.i, len: t.len, bang: t.bang, err: t.err, head: t.head }))
);

// Search page objects for snapshot-like functions that return ! tokens
const deepSearch = await page.evaluate(async () => {
  const found = [];
  const tryCall = async (fn, path) => {
    if (found.length > 5) return;
    try {
      // try as snap(cb, conf)
      const tok = await new Promise((resolve) => {
        const t = setTimeout(() => resolve(null), 2000);
        try {
          const r = fn((x) => {
            if (typeof x === "string" && x.startsWith("!")) {
              clearTimeout(t);
              resolve(x);
            }
          }, [null, null, null, null]);
          if (typeof r === "string" && r.startsWith("!")) {
            clearTimeout(t);
            resolve(r);
          }
        } catch {
          clearTimeout(t);
          resolve(null);
        }
      });
      if (tok) found.push({ path, len: tok.length, head: tok.slice(0, 40), token: tok });
    } catch {}
  };

  // common google identity paths
  const roots = [window];
  // WIZ components
  try {
    if (window.WIZ_global_data) roots.push(window.WIZ_global_data);
  } catch {}

  // scan botguard only deeply
  const scan = async (obj, path, depth) => {
    if (!obj || depth > 2 || found.length > 5) return;
    let keys;
    try {
      keys = Object.keys(obj);
    } catch {
      return;
    }
    for (const k of keys.slice(0, 40)) {
      let v;
      try {
        v = obj[k];
      } catch {
        continue;
      }
      if (typeof v === "function" && (k.length <= 3 || /snap|token|bg|guard|Fe|VO/i.test(k))) {
        await tryCall(v, path + "." + k);
      } else if (typeof v === "object" && v && depth < 2) {
        await scan(v, path + "." + k, depth + 1);
      }
    }
  };
  await scan(window.botguard, "botguard", 0);

  // Look for closure on global goog / _
  if (window._) {
    const uk = Object.keys(window._).filter((k) => /kB|Bka|bg|Bot/i.test(k)).slice(0, 20);
    found.push({ path: "_.keys", keys: uk });
  }

  return found;
});
console.log("deepSearch", JSON.stringify(deepSearch, null, 2).slice(0, 2000));

// Natural submit — capture token via JSON hook while also saving held snap tokens after
const meta = await page.evaluate(() => {
  const u = new URL(location.href);
  return {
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
  };
});

const cookies = await page.cookies();
const cookieStr = cookies.map((c) => c.name + "=" + c.value).join("; ");

// MI with best held token if any
const best = fromHold.filter((t) => t.token?.startsWith("!")).sort((a, b) => b.len - a.len)[0];
if (best) {
  const miParams = buildMi613eParams({ email: EMAIL, bgToken: best.token, wiz: meta.wiz });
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
  const res = await ufetch(miUrl, { method: "POST", headers: hdr, body: miBody });
  const text = await res.text();
  console.log("MI held-token", {
    len: best.len,
    TL: !!extractTL(parseWrbFr(text, RPC.email)?.data),
    uicd: text.includes("gf.uicd"),
    pwd: text.includes("challenge/pwd") || text.includes("challenge\\/pwd"),
  });
} else {
  console.log("no held token — wrap may have missed page init a()");
}

// Check if page creates botguard AFTER our setter (defineProperty race)
const recheck = await page.evaluate(() => {
  const bg = window.botguard;
  return {
    hasHold: !!bg?.__hold,
    aCalls: window.__HOLD?.aCalls,
    // force page path: look for kB instances on window
    wizKeys: Object.keys(window.WIZ_global_data || {}).filter((k) => k.length < 8).slice(0, 30),
  };
});
console.log("recheck", recheck);

writeFileSync(SCRATCH + "/warm_mint.json", JSON.stringify({ hold, fromHold, deepSearch, recheck }, null, 2));
await browser.close();
