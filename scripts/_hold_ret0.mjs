/**
 * EARLY poll-wrap: capture ret[0] from first botguard.a on page load,
 * wait, call ret[0] for long token, send MI via undici.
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
  window.__HOLD = { wraps: 0, calls: [], rets: [], tokens: [] };

  const wrap = (bg) => {
    if (!bg || typeof bg.a !== "function" || bg.__retHold) return;
    for (const name of ["a", "uOa_", "pOa_", "EOa_"]) {
      if (typeof bg[name] !== "function") continue;
      const orig = bg[name].bind(bg);
      bg[name] = function (...args) {
        const rec = {
          name,
          t: Date.now(),
          progLen: typeof args[0] === "string" ? args[0].length : 0,
          progHead: typeof args[0] === "string" ? args[0].slice(0, 30) : null,
        };
        window.__HOLD.calls.push(rec);
        const ret = orig(...args);
        if (Array.isArray(ret)) {
          rec.retTypes = ret.map((x) => typeof x);
          // keep original functions for page, but also store refs
          window.__HOLD.rets.push({
            name,
            t: Date.now(),
            r0: typeof ret[0] === "function" ? ret[0] : null,
            r1: typeof ret[1] === "function" ? ret[1] : null,
            prog: typeof args[0] === "string" ? args[0] : null,
          });
          // wrap r0 to log when page calls it
          if (typeof ret[0] === "function") {
            const r0 = ret[0];
            ret[0] = function (...ra) {
              const s = r0.apply(this, ra);
              if (typeof s === "string") {
                window.__HOLD.tokens.push({
                  via: name + ".ret0",
                  len: s.length,
                  bang: s.startsWith("!"),
                  head: s.slice(0, 40),
                  token: s,
                  t: Date.now(),
                });
              }
              if (typeof ra[0] === "function") {
                // also if cb style
              }
              return s;
            };
          }
        }
        // capture async snap too
        if (typeof args[1] === "function") {
          const ocb = args[1];
          args[1] = function (snap, ...rest) {
            if (typeof snap === "function") {
              window.__HOLD.rets.push({ name: name + ".snap", t: Date.now(), r0: snap, r1: null });
            }
            return ocb.call(this, snap, ...rest);
          };
        }
        return ret;
      };
    }
    bg.__retHold = true;
    window.__HOLD.wraps++;
  };

  // aggressive poll
  const iv = setInterval(() => {
    try {
      if (window.botguard) wrap(window.botguard);
    } catch {}
  }, 1);
  // also defineProperty trap
  let store;
  try {
    Object.defineProperty(window, "botguard", {
      configurable: true,
      enumerable: true,
      get() {
        return store;
      },
      set(v) {
        store = v;
        wrap(v);
      },
    });
  } catch {}
});

const authUrl = OPENAUTH.authorizeBase + "hr" + Math.random().toString(36).slice(2);
await page.goto(authUrl, { waitUntil: "networkidle2", timeout: 60000 });
const gl = await page.waitForSelector('a[href*="/google/authorize"]', { timeout: 8000 });
await Promise.all([
  page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: 60000 }).catch(() => {}),
  gl.click(),
]);
await page.waitForSelector("#identifierId", { visible: true, timeout: 30000 });

// wait for init a()
for (let i = 0; i < 30; i++) {
  const st = await page.evaluate(() => ({
    wraps: window.__HOLD?.wraps,
    calls: window.__HOLD?.calls?.length,
    rets: window.__HOLD?.rets?.length,
  }));
  console.log("t+" + i + "s", st);
  if (st.calls > 0) break;
  await new Promise((r) => setTimeout(r, 1000));
}

// activity
await page.evaluate(() => {
  for (let i = 0; i < 40; i++) {
    document.body.dispatchEvent(
      new MouseEvent("mousemove", { clientX: 80 + i * 5, clientY: 100 + i * 3, bubbles: true })
    );
  }
});
await new Promise((r) => setTimeout(r, 4000));

// Call held ret0 / snap ourselves
const minted = await page.evaluate(async () => {
  const out = [];
  const rets = window.__HOLD?.rets || [];
  for (let i = 0; i < rets.length; i++) {
    const r = rets[i];
    if (typeof r.r0 !== "function") continue;
    try {
      // try string return
      const s = r.r0(() => {});
      if (typeof s === "string") {
        out.push({ i, name: r.name, via: "ret0-str", len: s.length, bang: s.startsWith("!"), token: s });
      }
    } catch (e) {
      out.push({ i, name: r.name, err: e.message });
    }
    // try as async snap
    try {
      const tok = await new Promise((resolve) => {
        const t = setTimeout(() => resolve(null), 5000);
        try {
          r.r0((x) => {
            clearTimeout(t);
            resolve(String(x));
          }, [null, null, null, null]);
        } catch {
          clearTimeout(t);
          resolve(null);
        }
      });
      if (tok) {
        out.push({
          i,
          name: r.name,
          via: "as-snap",
          len: tok.length,
          bang: tok.startsWith("!"),
          token: tok,
        });
      }
    } catch {}
  }
  return {
    out,
    calls: window.__HOLD?.calls,
    tokensFromPage: (window.__HOLD?.tokens || []).map((t) => ({
      via: t.via,
      len: t.len,
      bang: t.bang,
      head: t.head,
    })),
  };
});

console.log("calls", minted.calls);
console.log(
  "minted",
  minted.out.map((x) => ({ i: x.i, name: x.name, via: x.via, len: x.len, bang: x.bang, err: x.err }))
);
console.log("page tokens", minted.tokensFromPage);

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

const candidates = minted.out.filter((x) => x.token?.startsWith("!")).sort((a, b) => b.len - a.len);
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
  console.log("MI", c.name, c.via, c.len, {
    TL: !!TL,
    uicd: text.includes("gf.uicd"),
    pwd: text.includes("challenge/pwd") || text.includes("challenge\\/pwd"),
  });
  if (TL) {
    writeFileSync(SCRATCH + "/HOLD_RET0_SUCCESS.txt", `${c.name} ${c.via} ${c.len}\n${TL}`);
    break;
  }
}

// If no init calls, natural submit and capture page-produced tokens
if (!candidates.length) {
  console.log("no candidates — natural submit to see ret0 usage");
  await page.type("#identifierId", EMAIL, { delay: 12 });
  await page.keyboard.press("Enter");
  await page.waitForSelector('input[type="password"]', { visible: true, timeout: 45000 });
  const after = await page.evaluate(() => ({
    calls: window.__HOLD?.calls,
    tokens: (window.__HOLD?.tokens || []).map((t) => ({ via: t.via, len: t.len, bang: t.bang, head: t.head, token: t.token })),
    rets: window.__HOLD?.rets?.length,
  }));
  console.log("after submit calls", after.calls);
  console.log(
    "after tokens",
    after.tokens.map((t) => ({ via: t.via, len: t.len, bang: t.bang, head: t.head }))
  );
  writeFileSync(SCRATCH + "/hold_ret0_after.json", JSON.stringify(after, null, 2));
}

writeFileSync(SCRATCH + "/hold_ret0.json", JSON.stringify(minted, null, 2));
await browser.close();
