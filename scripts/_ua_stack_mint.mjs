/**
 * js-reverse runtime: stack-sample navigator.userAgent hits during same-program mint.
 * chrome cold TL baseline ~4 UA hits; jsdom thrash ~389 — find call sites.
 * Call-through only (return real UA).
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
import { extractBotguardPack, extractWizContext } from "../src/botguardMint.js";
import {
  createFingerprintEnv,
  CHROME_UA,
  OPENAUTH,
  RPC,
} from "../src/env.js";
import {
  assertMiAcceptsToken,
  buildMi613eParams,
} from "../src/protocolLoginZero.js";
import { parseAccounts } from "../src/accountParser.js";

const S =
  "C:/Users/93715/AppData/Local/Temp/grok-goal-9fa9d0f211cd/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
installProxy(resolveProxy());

function r52(tok) {
  if (!tok?.startsWith("!")) return null;
  let b = tok.slice(1).replace(/-/g, "+").replace(/_/g, "/");
  while (b.length % 4) b += "=";
  const buf = Buffer.from(b, "base64");
  for (let i = 85; i < 130 && i < buf.length - 8; i++) {
    if (buf[i] === 0x52)
      return {
        at: i,
        prev: buf.readUInt32BE(i - 4),
        next: buf.readUInt32BE(i + 1),
        hasAAAA: tok.includes("AAAA"),
        len: tok.length,
        bodyHex: buf
          .subarray(i + 5, Math.min(i + 37, buf.length))
          .toString("hex"),
        midHex: buf.subarray(5, 48).toString("hex"),
      };
  }
  return null;
}

async function mi(jar, tok, wiz, pageUrl) {
  if (!tok?.startsWith("!")) return { err: "no bang" };
  const p = buildMi613eParams({ email: acc.email, bgToken: tok, wiz });
  const url = batchUrl({
    rpcids: RPC.email,
    sourcePath: RPC.sourceIdentifier,
    fSid: wiz.fSid,
    bl: wiz.bl,
    dsh: wiz.dsh,
    hl: "zh-CN",
  });
  const body = batchBody(RPC.email, p, wiz.at);
  const res = await googleBatch(jar, {
    url,
    dsh: wiz.dsh,
    body,
    referer: pageUrl,
  });
  return { status: res.status, ...assertMiAcceptsToken(await res.text()) };
}

function installUaProbe(win) {
  const state = {
    hits: 0,
    stacks: [],
    appVersion: 0,
    platform: 0,
    vendor: 0,
    dateNow: 0,
  };
  try {
    const OD = win.Date.now.bind(win.Date);
    win.Date.now = function now() {
      state.dateNow++;
      return OD();
    };
  } catch {}
  const wrapNav = (key, bucket) => {
    try {
      const proto = win.Navigator?.prototype || Object.getPrototypeOf(win.navigator);
      const d = Object.getOwnPropertyDescriptor(proto, key);
      if (!d?.get) return;
      const og = d.get;
      Object.defineProperty(proto, key, {
        configurable: true,
        enumerable: true,
        get: function () {
          state[bucket] = (state[bucket] || 0) + 1;
          if (key === "userAgent") {
            state.hits++;
            if (state.stacks.length < 12) {
              try {
                throw new Error("ua");
              } catch (e) {
                state.stacks.push(
                  String(e.stack)
                    .split("\n")
                    .slice(0, 12)
                    .map((x) => x.trim())
                );
              }
            }
          }
          return og.call(this);
        },
      });
    } catch {}
  };
  wrapNav("userAgent", "hits");
  wrapNav("appVersion", "appVersion");
  wrapNav("platform", "platform");
  wrapNav("vendor", "vendor");
  return state;
}

async function open() {
  const jar = new CookieJar();
  const authUrl =
    OPENAUTH.authorizeBase + "us" + Math.random().toString(36).slice(2);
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
  return {
    jar,
    html,
    pageUrl,
    wiz: extractWizContext(html, pageUrl),
    pack: extractBotguardPack(html),
  };
}

async function mintJsdom(sess) {
  const shell = sess.html.replace(
    /<script\b([^>]*)\bsrc\s*=\s*(["'])([^"']*)\2([^>]*)>\s*<\/script>/gi,
    (full, pre, q, src, post) => {
      const attrs = String(pre) + String(post);
      if (/\bid\s*=\s*["']base-js["']/i.test(attrs)) return full;
      return "";
    }
  );
  const { window: w } = await createFingerprintEnv({
    url: sess.pageUrl,
    html: shell,
    userAgent: CHROME_UA,
  });
  for (const part of (sess.jar.header(sess.pageUrl) || "").split(";")) {
    const t = part.trim();
    if (t)
      try {
        w.document.cookie = t + "; path=/";
      } catch {}
  }
  Object.defineProperty(w, "outerHeight", {
    configurable: true,
    get: () => 2058,
  });
  Object.defineProperty(w, "outerWidth", {
    configurable: true,
    get: () => 1898,
  });
  const state = installUaProbe(w);
  // prove Date construct hits Date.now after fix
  let constructHits = 0;
  const before = state.dateNow;
  new w.Date();
  constructHits = state.dateNow - before;

  w.eval(sess.pack.interpreter);
  const bg = w.botguard;
  let el = w.document.querySelector("#identifierId");
  if (!el) {
    el = w.document.createElement("input");
    el.id = "identifierId";
    el.type = "text";
    w.document.body.appendChild(el);
  }
  el.value = acc.email;
  el.setAttribute("data-initial-value", acc.email);
  const emptyFns = [() => {}, () => {}, () => {}, () => {}];
  const tok = await new Promise((resolve) => {
    const t = setTimeout(() => resolve(null), 16000);
    let snap = null;
    try {
      bg.a(
        sess.pack.program,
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
      return resolve("ERR:" + e.message);
    }
    setTimeout(() => {
      if (typeof snap === "function") {
        snap((t2) => {
          clearTimeout(t);
          resolve(String(t2));
        }, [null, null, null, null]);
      } else {
        clearTimeout(t);
        resolve(null);
      }
    }, 6000);
  });
  const accept = await mi(sess.jar, tok, sess.wiz, sess.pageUrl);
  return {
    bang: !!tok?.startsWith("!"),
    r52: r52(tok),
    mi: accept,
    state,
    constructHits,
    keys: bg ? Object.keys(bg) : null,
  };
}

async function mintChrome(sess) {
  const browser = await puppeteer.launch({
    headless: "new",
    args: [
      "--disable-blink-features=AutomationControlled",
      "--proxy-server=http://127.0.0.1:7897",
    ],
  });
  try {
    const page = await browser.newPage();
    await page.setUserAgent(CHROME_UA);
    await page.setViewport({
      width: 1525,
      height: 904,
      deviceScaleFactor: 1.5,
    });
    const aurl =
      OPENAUTH.authorizeBase + "usc" + Math.random().toString(36).slice(2);
    await page.goto(aurl, { waitUntil: "networkidle2", timeout: 90000 });
    await page.waitForSelector('a[href*="/google/authorize"]', {
      timeout: 15000,
    });
    await Promise.all([
      page
        .waitForNavigation({ waitUntil: "domcontentloaded", timeout: 90000 })
        .catch(() => {}),
      page.click('a[href*="/google/authorize"]'),
    ]);
    await page.waitForSelector("#identifierId", { timeout: 60000 });
    for (let i = 0; i < 50; i++) {
      if (await page.evaluate(() => !!(window.botguard && window.botguard.a)))
        break;
      await new Promise((r) => setTimeout(r, 300));
    }
    const out = await page.evaluate(
      async (interp, program, email) => {
        const state = {
          hits: 0,
          stacks: [],
          appVersion: 0,
          platform: 0,
          vendor: 0,
          dateNow: 0,
        };
        try {
          const OD = Date.now.bind(Date);
          Date.now = function now() {
            state.dateNow++;
            return OD();
          };
        } catch {}
        const wrapNav = (key, bucket) => {
          try {
            const d = Object.getOwnPropertyDescriptor(Navigator.prototype, key);
            if (!d?.get) return;
            const og = d.get;
            Object.defineProperty(Navigator.prototype, key, {
              configurable: true,
              enumerable: true,
              get: function () {
                state[bucket] = (state[bucket] || 0) + 1;
                if (key === "userAgent") {
                  state.hits++;
                  if (state.stacks.length < 12) {
                    try {
                      throw new Error("ua");
                    } catch (e) {
                      state.stacks.push(
                        String(e.stack)
                          .split("\n")
                          .slice(0, 12)
                          .map((x) => x.trim())
                      );
                    }
                  }
                }
                return og.call(this);
              },
            });
          } catch {}
        };
        wrapNav("userAgent", "hits");
        wrapNav("appVersion", "appVersion");
        wrapNav("platform", "platform");
        wrapNav("vendor", "vendor");

        try {
          delete window.botguard;
        } catch {
          window.botguard = undefined;
        }
        eval(interp);
        const bg = window.botguard;
        if (!bg?.a) return { err: "no a", state };
        const el = document.querySelector("#identifierId");
        if (el) {
          el.value = email;
          el.setAttribute("data-initial-value", email);
        }
        const emptyFns = [() => {}, () => {}, () => {}, () => {}];
        const tok = await new Promise((resolve) => {
          const t = setTimeout(() => resolve(null), 16000);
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
              snap((t2) => {
                clearTimeout(t);
                resolve(String(t2));
              }, [null, null, null, null]);
            } else {
              clearTimeout(t);
              resolve(null);
            }
          }, 6000);
        });
        return { tok, keys: Object.keys(bg), state };
      },
      sess.pack.interpreter,
      sess.pack.program,
      acc.email
    );
    const accept = await mi(sess.jar, out.tok, sess.wiz, sess.pageUrl);
    return {
      bang: !!out.tok?.startsWith("!"),
      r52: r52(out.tok),
      mi: accept,
      state: out.state,
      keys: out.keys,
      err: out.err,
    };
  } finally {
    await browser.close().catch(() => {});
  }
}

const sess = await open();
const j = await mintJsdom(sess);
const c = await mintChrome(sess);

const out = {
  programHead: sess.pack.program.slice(0, 40),
  prefix: sess.pack.program.slice(0, 4),
  jsdom: j,
  chrome: c,
  sharedMid:
    j.r52?.midHex && c.r52?.midHex ? j.r52.midHex === c.r52.midHex : null,
  delta: {
    ua: { j: j.state?.hits, c: c.state?.hits },
    dateNow: { j: j.state?.dateNow, c: c.state?.dateNow },
    appVersion: { j: j.state?.appVersion, c: c.state?.appVersion },
  },
};
writeFileSync(S + "/ua_stack_mint.json", JSON.stringify(out, null, 2));
console.log(
  JSON.stringify(
    {
      jTL: j.mi?.TL,
      cTL: c.mi?.TL,
      jBang: j.bang,
      cBang: c.bang,
      jUA: j.state?.hits,
      cUA: c.state?.hits,
      jDate: j.state?.dateNow,
      cDate: c.state?.dateNow,
      constructHits: j.constructHits,
      jNext: j.r52?.next,
      cNext: c.r52?.next,
      jStack0: j.state?.stacks?.[0],
      cStack0: c.state?.stacks?.[0],
      jApp: j.state?.appVersion,
      cApp: c.state?.appVersion,
    },
    null,
    2
  )
);
process.exit(j.mi?.TL ? 0 : 3);
