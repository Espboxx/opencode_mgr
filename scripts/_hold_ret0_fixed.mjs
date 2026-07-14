/**
 * Fixed early wrap: intercept args BEFORE orig call.
 * Capture ret[0] and snap; poll ret[0] after warm-up; MI test.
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
  window.__H = { wraps: 0, calls: [], tokens: [], rets: [] };

  function wrapBg(bg) {
    if (!bg || bg.__H) return bg;
    for (const name of ["a", "uOa_", "pOa_", "EOa_"]) {
      if (typeof bg[name] !== "function") continue;
      const orig = bg[name].bind(bg);
      bg[name] = function (...args) {
        const rec = {
          name,
          t: Date.now(),
          progLen: typeof args[0] === "string" ? args[0].length : 0,
          progHead: typeof args[0] === "string" ? args[0].slice(0, 40) : null,
          prog: typeof args[0] === "string" ? args[0] : null,
        };
        window.__H.calls.push(rec);

        // wrap vm callback BEFORE orig
        if (typeof args[1] === "function") {
          const ocb = args[1];
          args[1] = function (snap, ...rest) {
            if (typeof snap === "function") {
              window.__H.rets.push({ kind: "snap", name, fn: snap, t: Date.now() });
              const proxy = new Proxy(snap, {
                apply(target, thisArg, list) {
                  const [cb, conf] = list;
                  let confJ;
                  try {
                    confJ = JSON.parse(JSON.stringify(conf));
                  } catch {
                    confJ = String(conf);
                  }
                  window.__H.tokens.push({ kind: "snap-call", name, conf: confJ, t: Date.now() });
                  const wcb =
                    typeof cb === "function"
                      ? function (tok) {
                          window.__H.tokens.push({
                            kind: "snap-tok",
                            name,
                            len: String(tok).length,
                            bang: String(tok).startsWith("!"),
                            head: String(tok).slice(0, 40),
                            token: String(tok),
                            t: Date.now(),
                          });
                          return cb.apply(this, arguments);
                        }
                      : cb;
                  return Reflect.apply(target, thisArg, [wcb, conf]);
                },
              });
              return ocb.call(this, proxy, ...rest);
            }
            return ocb.call(this, snap, ...rest);
          };
        }

        const ret = orig(...args);
        if (Array.isArray(ret)) {
          rec.retTypes = ret.map((x) => typeof x);
          if (typeof ret[0] === "function") {
            const r0 = ret[0];
            window.__H.rets.push({ kind: "r0", name, fn: r0, t: Date.now(), prog: rec.prog });
            ret[0] = function (...ra) {
              const s = r0.apply(this, ra);
              if (typeof s === "string") {
                window.__H.tokens.push({
                  kind: "r0-str",
                  name,
                  len: s.length,
                  bang: s.startsWith("!"),
                  head: s.slice(0, 40),
                  token: s,
                  t: Date.now(),
                });
              }
              if (typeof ra[0] === "function") {
                // callback style already handled inside r0
              }
              return s;
            };
          }
        }
        return ret;
      };
    }
    bg.__H = true;
    window.__H.wraps++;
    return bg;
  }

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
  // poll backup
  setInterval(() => {
    try {
      if (window.botguard && !window.botguard.__H) wrapBg(window.botguard);
    } catch {}
  }, 5);
});

const authUrl = OPENAUTH.authorizeBase + "hf" + Math.random().toString(36).slice(2);
await page.goto(authUrl, { waitUntil: "networkidle2", timeout: 60000 });
const gl = await page.waitForSelector('a[href*="/google/authorize"]', { timeout: 8000 });
await Promise.all([
  page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: 60000 }).catch(() => {}),
  gl.click(),
]);
await page.waitForSelector("#identifierId", { visible: true, timeout: 30000 });
await new Promise((r) => setTimeout(r, 3000));

let st = await page.evaluate(() => ({
  wraps: window.__H?.wraps,
  calls: window.__H?.calls?.length,
  rets: window.__H?.rets?.length,
  tokens: window.__H?.tokens?.length,
}));
console.log("pre-submit", st);

// try poll held r0 before submit
const preMint = await page.evaluate(async () => {
  const out = [];
  for (const r of window.__H?.rets || []) {
    if (typeof r.fn !== "function") continue;
    try {
      const s = r.fn(() => {});
      if (typeof s === "string" && s.startsWith("!")) {
        out.push({ kind: r.kind, name: r.name, via: "str", len: s.length, token: s });
      }
    } catch {}
    try {
      const tok = await new Promise((resolve) => {
        const t = setTimeout(() => resolve(null), 3000);
        try {
          r.fn((x) => {
            clearTimeout(t);
            resolve(String(x));
          }, [null, null, null, null]);
        } catch {
          clearTimeout(t);
          resolve(null);
        }
      });
      if (tok?.startsWith("!")) {
        out.push({ kind: r.kind, name: r.name, via: "cb", len: tok.length, token: tok });
      }
    } catch {}
  }
  return out;
});
console.log(
  "preMint",
  preMint.map((x) => ({ kind: x.kind, name: x.name, via: x.via, len: x.len }))
);

// natural submit
await page.type("#identifierId", EMAIL, { delay: 12 });
await page.keyboard.press("Enter");
const pwd = await page.waitForSelector('input[type="password"]', { visible: true, timeout: 45000 });
console.log("pwd", !!pwd);
await new Promise((r) => setTimeout(r, 800));

const after = await page.evaluate(() => ({
  calls: (window.__H?.calls || []).map((c) => ({
    name: c.name,
    progLen: c.progLen,
    progHead: c.progHead,
    retTypes: c.retTypes,
  })),
  tokens: (window.__H?.tokens || []).map((t) => ({
    kind: t.kind,
    name: t.name,
    len: t.len,
    bang: t.bang,
    head: t.head,
    conf: t.conf,
  })),
  retsN: window.__H?.rets?.length,
  fullToks: (window.__H?.tokens || []).filter((t) => t.token?.startsWith("!")).map((t) => t.token),
  progs: (window.__H?.calls || []).map((c) => c.prog).filter(Boolean),
}));

console.log("calls", after.calls);
console.log("tokens", after.tokens);
console.log(
  "fullToks lens",
  after.fullToks.map((t) => t.length)
);

// save programs
after.progs.forEach((p, i) => {
  writeFileSync(SCRATCH + `/hold_prog_${i}.txt`, p);
  console.log("prog", i, p.length, p.slice(0, 40));
});

// ds4 compare
const ds4 = await page.evaluate(() => {
  const html = document.documentElement.innerHTML;
  const start = html.indexOf("key: 'ds:4'");
  const chunk = html.slice(start, start + 250000);
  const dataPart = chunk.slice(chunk.indexOf("data:") + 5);
  const data = new Function("return (" + dataPart.slice(0, dataPart.indexOf(", sideChannel")) + ")")();
  return data[4][4];
});
console.log("ds4", ds4.length, ds4.slice(0, 40));
for (let i = 0; i < after.progs.length; i++) {
  const p = after.progs[i];
  console.log("prog" + i, "eqDs4", p === ds4, "common", (() => {
    let j = 0;
    while (j < p.length && j < ds4.length && p[j] === ds4[j]) j++;
    return j;
  })());
}

// MI with best token from hold
const meta = await page.evaluate(() => {
  const u = new URL(location.href);
  // may be on password page now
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

// For MI we need identifier-page session; cookies still valid
const cookies = await page.cookies();
const cookieStr = cookies.map((c) => c.name + "=" + c.value).join("; ");
const best = after.fullToks.sort((a, b) => b.length - a.length)[0];
console.log("best tok", best?.length);

if (best && meta.wiz.at) {
  // Note: may need identifier-page wiz - try anyway
  const miParams = buildMi613eParams({ email: EMAIL, bgToken: best, wiz: meta.wiz });
  const miUrl = batchUrl({
    rpcids: RPC.email,
    sourcePath: RPC.sourceIdentifier,
    fSid: meta.wiz.fSid,
    bl: meta.wiz.bl,
    dsh: meta.wiz.dsh || "",
    hl: "zh-CN",
  });
  const miBody = batchBody(RPC.email, miParams, meta.wiz.at);
  const hdr = buildGoogleXhrHeaders({ dsh: meta.wiz.dsh, cookie: cookieStr });
  const res = await ufetch(miUrl, { method: "POST", headers: hdr, body: miBody });
  const text = await res.text();
  console.log("MI best-hold-tok", {
    TL: !!extractTL(parseWrbFr(text, RPC.email)?.data),
    uicd: text.includes("gf.uicd"),
    pwd: text.includes("challenge/pwd") || text.includes("challenge\\/pwd"),
    head: text.replace(/\n/g, "|").slice(0, 200),
  });
}

writeFileSync(
  SCRATCH + "/hold_ret0_fixed.json",
  JSON.stringify({ calls: after.calls, tokens: after.tokens, preMint }, null, 2)
);
await browser.close();
