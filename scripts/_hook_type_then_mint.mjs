/**
 * While typing full email then minting (known TL=true path), log ALL botguard
 * method calls and any passEvent / snapshot side channels.
 */
import puppeteer from "puppeteer";
import { writeFileSync, readFileSync } from "node:fs";
import { fetch as ufetch, ProxyAgent, setGlobalDispatcher } from "undici";
import { CHROME_UA, buildGoogleXhrHeaders, OPENAUTH, RPC } from "../src/env.js";
import {
  buildMi613eParams,
  parseWrbFr,
  extractTL,
  extractTLFromText,
} from "../src/protocolLoginZero.js";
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
  window.__BGLOG = [];
  const push = (o) => {
    if (window.__BGLOG.length < 3000) window.__BGLOG.push({ t: Date.now(), ...o });
  };

  const wrapBg = (bg) => {
    if (!bg || bg.__logged) return bg;
    for (const name of Object.keys(bg)) {
      if (typeof bg[name] !== "function") continue;
      const orig = bg[name].bind(bg);
      bg[name] = function (...args) {
        push({
          fn: name,
          n: args.length,
          types: args.map((a) =>
            a == null ? String(a) : typeof a === "string" ? "str" + a.length : typeof a
          ),
          a0head: typeof args[0] === "string" ? args[0].slice(0, 40) : undefined,
          stack: (new Error().stack || "").split("\n").slice(2, 10),
        });
        if (typeof args[1] === "function" && (name === "a" || name.endsWith("_"))) {
          const ocb = args[1];
          args[1] = function (snap, ...rest) {
            push({ fn: name + ".vm", snap: typeof snap, rest: rest.length });
            if (typeof snap === "function") {
              const os = snap;
              return ocb.call(
                this,
                function (cb, conf) {
                  push({
                    fn: name + ".snap",
                    conf: (() => {
                      try {
                        return JSON.stringify(conf);
                      } catch {
                        return "?";
                      }
                    })(),
                  });
                  return os.call(this, function (tok) {
                    push({
                      fn: name + ".tok",
                      len: String(tok).length,
                      bang: String(tok).startsWith("!"),
                      head: String(tok).slice(0, 40),
                    });
                    return cb.apply(this, arguments);
                  }, conf);
                },
                ...rest
              );
            }
            return ocb.call(this, snap, ...rest);
          };
        }
        const ret = orig(...args);
        if (Array.isArray(ret)) {
          push({ fn: name + ".ret", types: ret.map((x) => typeof x) });
          for (let i = 0; i < ret.length; i++) {
            if (typeof ret[i] === "function") {
              const rf = ret[i];
              ret[i] = function (...ra) {
                const s = rf.apply(this, ra);
                if (typeof s === "string") {
                  push({
                    fn: name + ".ret" + i,
                    len: s.length,
                    bang: s.startsWith("!"),
                    head: s.slice(0, 40),
                  });
                }
                return s;
              };
            }
          }
        }
        return ret;
      };
    }
    bg.__logged = true;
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
      store = wrapBg(v);
    },
  });
  setInterval(() => {
    try {
      if (window.botguard && !window.botguard.__logged) wrapBg(window.botguard);
    } catch {}
  }, 10);
});

const authUrl = OPENAUTH.authorizeBase + "ht" + Math.random().toString(36).slice(2);
await page.goto(authUrl, { waitUntil: "networkidle2", timeout: 60000 });
const gl = await page.waitForSelector('a[href*="/google/authorize"]', { timeout: 8000 });
await Promise.all([
  page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: 60000 }).catch(() => {}),
  gl.click(),
]);
await page.waitForSelector("#identifierId", { visible: true, timeout: 30000 });
await new Promise((r) => setTimeout(r, 2000));

const pre = await page.evaluate(() => ({
  logN: window.__BGLOG?.length,
  bg: !!window.botguard,
  logged: window.botguard?.__logged,
}));
console.log("pre", pre);

// Type full email (the gate)
await page.type("#identifierId", EMAIL, { delay: 15 });
const mid = await page.evaluate(() =>
  (window.__BGLOG || []).map((e) => ({ fn: e.fn, n: e.n, types: e.types, a0head: e.a0head }))
);
console.log("during/after type bg calls", mid.length, JSON.stringify(mid.slice(0, 20)));

// Mint
const mint = await page.evaluate(async () => {
  const html = document.documentElement.innerHTML;
  const start = html.indexOf("key: 'ds:4'");
  const chunk = html.slice(start, start + 250000);
  const dataPart = chunk.slice(chunk.indexOf("data:") + 5);
  const data = new Function(
    "return (" + dataPart.slice(0, dataPart.indexOf(", sideChannel")) + ")"
  )();
  const program = data[4][4];
  const bg = window.botguard;
  const emptyFns = [() => {}, () => {}, () => {}, () => {}];
  const before = window.__BGLOG.length;
  const token = await new Promise((resolve) => {
    const t = setTimeout(() => resolve(null), 15000);
    let snap = null;
    bg.a(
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
        snap((tok) => {
          clearTimeout(t);
          resolve(String(tok));
        }, [null, null, null, null]);
      } else {
        clearTimeout(t);
        resolve(null);
      }
    }, 2500);
  });
  return {
    token,
    email: document.querySelector("#identifierId")?.value,
    newLogs: window.__BGLOG.slice(before),
  };
});

console.log("mint", mint.token?.length, mint.email);
console.log(
  "mint logs",
  mint.newLogs?.map((e) => ({ fn: e.fn, n: e.n, len: e.len, bang: e.bang, head: e.head }))
);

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

if (mint.token?.startsWith("!")) {
  const miParams = buildMi613eParams({ email: EMAIL, bgToken: mint.token, wiz });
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
  const TL = extractTL(parseWrbFr(text, RPC.email)?.data) || extractTLFromText(text);
  console.log("MI", {
    TL: !!TL,
    uicd: text.includes("gf.uicd"),
    firstAuth: text.includes("FIRST_AUTH_FACTOR"),
  });
}

const fullLog = await page.evaluate(() => window.__BGLOG);
writeFileSync(SCRATCH + "/hook_type_then_mint.json", JSON.stringify(fullLog, null, 2));
console.log("total bg log events", fullLog.length);
await browser.close();
