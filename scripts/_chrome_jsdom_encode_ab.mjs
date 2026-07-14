/**
 * Same-session program: Chrome cold mint vs jsdom mint.
 * Fix cookie seeding (setRaw). Capture full R52 framing + MI accept.
 * Also sample host read order on both sides during mint.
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
  process.env.OPENCODE_SCRATCH ||
  "C:/Users/93715/AppData/Local/Temp/grok-goal-449fced5b757/implementer";
const OUT = "research/zero_probe/encode_ab_" + Date.now() + ".json";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
installProxy(resolveProxy());

function decodeR52(tok) {
  if (!tok?.startsWith("!")) return null;
  let b = tok.slice(1).replace(/-/g, "+").replace(/_/g, "/");
  while (b.length % 4) b += "=";
  const buf = Buffer.from(b, "base64");
  for (let i = 80; i < 160 && i < buf.length - 8; i++) {
    if (buf[i] !== 0x52) continue;
    const next = buf.readUInt32BE(i + 1);
    if (next <= 0 || next > 4000) continue;
    const prev = buf.readUInt32BE(i - 4);
    if (prev <= 0 || prev > 500) continue;
    const field = buf.subarray(Math.max(0, i - 4 - prev), i - 4);
    const payload = buf.subarray(i + 5, Math.min(i + 5 + next, buf.length));
    return {
      at: i,
      prev,
      next,
      bodyLen: Math.max(0, payload.length - 6),
      marker: payload.subarray(0, 6).toString("hex"),
      bodyHex: payload.subarray(6).toString("hex").slice(0, 64),
      fieldHex: field.toString("hex"),
      fieldTail: field[field.length - 1],
      midHex: buf.subarray(5, 48).toString("hex"),
      headHex: buf.subarray(0, 5).toString("hex"),
      preRHex: buf.subarray(48, i).toString("hex"),
      AAAA: tok.includes("AAAA"),
      len: tok.length,
      bytes: buf.length,
    };
  }
  return null;
}

async function openSession() {
  const jar = new CookieJar();
  const auth =
    OPENAUTH.authorizeBase + "enc" + Math.random().toString(36).slice(2);
  let r = await jarFetch(jar, auth);
  r = await jarFetch(jar, OPENAUTH.googleAuthorize, { referer: auth });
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
    pack: extractBotguardPack(html),
    wiz: extractWizContext(html, pageUrl),
  };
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
  const text = await res.text();
  return { status: res.status, ...assertMiAcceptsToken(text), respLen: text.length };
}

async function chromeColdMint(sess) {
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
      width: 1527,
      height: 960,
      deviceScaleFactor: 1.5,
    });
    await page.evaluateOnNewDocument(() => {
      Object.defineProperty(navigator, "webdriver", {
        get: () => undefined,
      });
    });
    await page.goto("about:blank");

    const mint = await page.evaluate(
      async (interp, program, email) => {
        const hits = [];
        const bump = (k) => {
          if (hits.length < 400) hits.push(k);
        };
        // light host hit log
        try {
          const navKeys = [
            "userAgent",
            "languages",
            "hardwareConcurrency",
            "deviceMemory",
            "webdriver",
            "plugins",
            "mimeTypes",
            "connection",
            "mediaDevices",
          ];
          for (const k of navKeys) {
            try {
              const d = Object.getOwnPropertyDescriptor(
                Navigator.prototype,
                k
              );
              if (d?.get) {
                const og = d.get;
                Object.defineProperty(Navigator.prototype, k, {
                  configurable: true,
                  enumerable: true,
                  get() {
                    bump("nav." + k);
                    return og.call(this);
                  },
                });
              }
            } catch {}
          }
          for (const k of [
            "devicePixelRatio",
            "outerWidth",
            "outerHeight",
            "innerWidth",
            "innerHeight",
            "chrome",
            "performance",
          ]) {
            try {
              const d = Object.getOwnPropertyDescriptor(window, k);
              if (d?.get) {
                const og = d.get.bind(window);
                Object.defineProperty(window, k, {
                  configurable: true,
                  enumerable: true,
                  get() {
                    bump("win." + k);
                    return og();
                  },
                });
              } else if (k in window) {
                let v = window[k];
                Object.defineProperty(window, k, {
                  configurable: true,
                  enumerable: true,
                  get() {
                    bump("win." + k);
                    return v;
                  },
                  set(x) {
                    v = x;
                  },
                });
              }
            } catch {}
          }
          // document probes
          for (const k of ["readyState", "body", "documentElement", "hidden"]) {
            try {
              const d = Object.getOwnPropertyDescriptor(Document.prototype, k);
              if (d?.get) {
                const og = d.get;
                Object.defineProperty(Document.prototype, k, {
                  configurable: true,
                  enumerable: true,
                  get() {
                    bump("doc." + k);
                    return og.call(this);
                  },
                });
              }
            } catch {}
          }
        } catch {}

        const el = document.createElement("input");
        el.id = "identifierId";
        el.type = "email";
        document.body.appendChild(el);
        el.value = email;
        el.setAttribute("data-initial-value", email);

        // encode-path: watch Uint8Array writes that set 0x52
        const writes = [];
        const wrapU8 = (proto, name) => {
          const orig = proto[name];
          if (typeof orig !== "function") return;
          proto[name] = function (...args) {
            const r = orig.apply(this, args);
            try {
              if (this instanceof Uint8Array && this.length > 80 && this.length < 4000) {
                // scan for 0x52 with plausible next
                for (let i = 80; i < Math.min(160, this.length - 8); i++) {
                  if (this[i] === 0x52) {
                    const next =
                      (this[i + 1] << 24) |
                      (this[i + 2] << 16) |
                      (this[i + 3] << 8) |
                      this[i + 4];
                    if (next > 0 && next < 500) {
                      const prev =
                        (this[i - 4] << 24) |
                        (this[i - 3] << 16) |
                        (this[i - 2] << 8) |
                        this[i - 1];
                      if (writes.length < 30) {
                        writes.push({
                          via: name,
                          at: i,
                          prev: prev >>> 0,
                          next: next >>> 0,
                          len: this.length,
                          t: performance.now(),
                        });
                      }
                    }
                  }
                }
              }
            } catch {}
            return r;
          };
        };
        try {
          wrapU8(Uint8Array.prototype, "set");
          wrapU8(Uint8Array.prototype, "fill");
        } catch {}

        try {
          (0, eval)(interp);
        } catch (e) {
          return { err: "interp " + e.message };
        }
        if (!window.botguard?.a) return { err: "no a" };

        const empty = [() => {}, () => {}, () => {}, () => {}];
        const nLog = [];
        let snap = null;
        let fCalls = 0;
        const token = await new Promise((resolve) => {
          const t = setTimeout(() => resolve(null), 14000);
          try {
            window.botguard.a(
              program,
              (s) => {
                if (typeof s === "function") snap = s;
              },
              true,
              undefined,
              () => {},
              [[], []],
              "",
              false,
              empty
            );
          } catch (e) {
            clearTimeout(t);
            resolve({ err: e.message });
            return;
          }
          // call f like shipped early-f
          const callF = () => {
            if (typeof window.botguard.f === "function" && fCalls < 2) {
              try {
                window.botguard.f((...a) => {
                  if (Array.isArray(a[0]) || Array.isArray(a)) {
                    const sample = a[0] || a;
                    if (Array.isArray(sample))
                      nLog.push({ t: performance.now(), sample: sample.slice(0, 6) });
                  }
                });
                fCalls++;
              } catch {}
            }
          };
          Promise.resolve().then(callF);
          setTimeout(callF, 40);
          setTimeout(callF, 100);
          // snap ~ after push.15 window (~150-300ms) and backup
          const doSnap = (via) => {
            if (typeof snap !== "function") return;
            try {
              snap(
                (tok) => {
                  clearTimeout(t);
                  resolve({ tok: String(tok), via, fCalls });
                },
                [null, null, null, null]
              );
            } catch (e) {
              /* ignore */
            }
          };
          setTimeout(() => doSnap("t200"), 200);
          setTimeout(() => doSnap("t400"), 400);
          setTimeout(() => doSnap("t1200"), 1200);
          setTimeout(() => {
            if (typeof snap === "function") doSnap("t3000");
            else {
              clearTimeout(t);
              resolve(null);
            }
          }, 3000);
        });

        const order = [];
        const seen = new Set();
        for (const h of hits) {
          if (!seen.has(h)) {
            seen.add(h);
            order.push(h);
          }
        }
        const counts = {};
        for (const h of hits) counts[h] = (counts[h] || 0) + 1;

        return {
          token: typeof token === "object" ? token?.tok : token,
          via: typeof token === "object" ? token?.via : null,
          fCalls,
          err: typeof token === "object" ? token?.err : null,
          nLog: nLog.slice(0, 8),
          order: order.slice(0, 40),
          counts,
          hitN: hits.length,
          writes: writes.slice(0, 20),
        };
      },
      sess.pack.interpreter,
      sess.pack.program,
      acc.email
    );

    return mint;
  } finally {
    await browser.close().catch(() => {});
  }
}

async function jsdomMint(sess) {
  const hits = [];
  const bump = (k) => {
    if (hits.length < 400) hits.push(k);
  };

  // Use shipped mint path for token quality, plus a parallel instrumented path for hits
  const m = await mintBotguardToken({
    html: sess.html,
    pageUrl: sess.pageUrl,
    email: acc.email,
    jar: sess.jar,
    program: sess.pack.program,
    interpreter: sess.pack.interpreter,
  });

  // second env for host-order sample only
  const shell = sess.html.replace(
    /<script\b([^>]*)\bsrc\s*=\s*(["'])[^"']*\2([^>]*)>\s*<\/script>/gi,
    ""
  );
  const { window: w } = await createFingerprintEnv({
    url: sess.pageUrl,
    html: shell,
    userAgent: CHROME_UA,
  });
  try {
    const NavProto =
      (w.Navigator && w.Navigator.prototype) ||
      Object.getPrototypeOf(w.navigator);
    for (const k of [
      "userAgent",
      "languages",
      "hardwareConcurrency",
      "deviceMemory",
      "webdriver",
      "plugins",
      "mimeTypes",
      "connection",
      "mediaDevices",
    ]) {
      try {
        const d =
          Object.getOwnPropertyDescriptor(NavProto, k) ||
          Object.getOwnPropertyDescriptor(w.navigator, k);
        if (d?.get) {
          const og = d.get;
          Object.defineProperty(NavProto, k, {
            configurable: true,
            enumerable: true,
            get() {
              bump("nav." + k);
              return og.call(this);
            },
          });
        }
      } catch {}
    }
    for (const k of [
      "devicePixelRatio",
      "outerWidth",
      "outerHeight",
      "innerWidth",
      "innerHeight",
      "chrome",
      "performance",
    ]) {
      try {
        let v = w[k];
        Object.defineProperty(w, k, {
          configurable: true,
          enumerable: true,
          get() {
            bump("win." + k);
            return v;
          },
          set(x) {
            v = x;
          },
        });
      } catch {}
    }
    for (const k of ["readyState", "body", "documentElement", "hidden"]) {
      try {
        const d = Object.getOwnPropertyDescriptor(
          w.Document?.prototype || Object.getPrototypeOf(w.document),
          k
        );
        if (d?.get) {
          const og = d.get;
          Object.defineProperty(Object.getPrototypeOf(w.document), k, {
            configurable: true,
            enumerable: true,
            get() {
              bump("doc." + k);
              return og.call(this);
            },
          });
        }
      } catch {}
    }
    hits.length = 0;
    w.eval(sess.pack.interpreter);
    let id = w.document.querySelector("#identifierId");
    if (!id) {
      id = w.document.createElement("input");
      id.id = "identifierId";
      id.type = "email";
      w.document.body.appendChild(id);
    }
    id.value = acc.email;
    id.setAttribute("data-initial-value", acc.email);
    if (w.botguard?.a) {
      const empty = [() => {}, () => {}, () => {}, () => {}];
      await new Promise((resolve) => {
        const t = setTimeout(resolve, 2500);
        try {
          let snap = null;
          w.botguard.a(
            sess.pack.program,
            (s) => {
              if (typeof s === "function") snap = s;
            },
            true,
            undefined,
            () => {},
            [[], []],
            "",
            false,
            empty
          );
          setTimeout(() => {
            try {
              if (typeof w.botguard.f === "function") w.botguard.f(() => {});
            } catch {}
          }, 40);
          setTimeout(() => {
            try {
              if (typeof snap === "function")
                snap(() => {
                  clearTimeout(t);
                  resolve();
                }, [null, null, null, null]);
              else {
                clearTimeout(t);
                resolve();
              }
            } catch {
              clearTimeout(t);
              resolve();
            }
          }, 400);
        } catch {
          clearTimeout(t);
          resolve();
        }
      });
    }
  } catch {}

  const order = [];
  const seen = new Set();
  for (const h of hits) {
    if (!seen.has(h)) {
      seen.add(h);
      order.push(h);
    }
  }
  const counts = {};
  for (const h of hits) counts[h] = (counts[h] || 0) + 1;

  return {
    token: m.token || m.full,
    bang: m.bang,
    order: order.slice(0, 40),
    counts,
    hitN: hits.length,
    meta: m.diagnostic || null,
  };
}

const sess = await openSession();
console.log(
  JSON.stringify({
    pfx: sess.pack.program?.slice(0, 6),
    plen: sess.pack.program?.length,
    page: sess.pageUrl.slice(0, 80),
  })
);

const chrome = await chromeColdMint(sess);
const chromeTok =
  typeof chrome.token === "string"
    ? chrome.token
    : chrome.token?.tok || null;
const chromeR = decodeR52(chromeTok);
const chromeMi = await mi(sess.jar, chromeTok, sess.wiz, sess.pageUrl);

// fresh session for jsdom so MI session matches mint cookies
const sess2 = await openSession();
// force same program if possible
if (sess.pack.program) sess2.pack.program = sess.pack.program;
if (sess.pack.interpreter) sess2.pack.interpreter = sess.pack.interpreter;
const jsdom = await jsdomMint(sess2);
const jsdomR = decodeR52(jsdom.token);
const jsdomMi = await mi(sess2.jar, jsdom.token, sess2.wiz, sess2.pageUrl);

const preREq =
  chromeR && jsdomR
    ? chromeR.preRHex?.slice(0, -8) === jsdomR.preRHex?.slice(0, -8)
    : null;
const midEq = chromeR && jsdomR ? chromeR.midHex === jsdomR.midHex : null;

const out = {
  program: {
    pfx: sess.pack.program?.slice(0, 8),
    len: sess.pack.program?.length,
  },
  chrome: {
    err: chrome.err,
    via: chrome.via,
    fCalls: chrome.fCalls,
    r52: chromeR,
    mi: chromeMi,
    order: chrome.order,
    counts: chrome.counts,
    hitN: chrome.hitN,
    writes: chrome.writes,
    nLog: chrome.nLog,
    tokenHead: chromeTok?.slice(0, 32),
  },
  jsdom: {
    bang: jsdom.bang,
    r52: jsdomR,
    mi: jsdomMi,
    order: jsdom.order,
    counts: jsdom.counts,
    hitN: jsdom.hitN,
    tokenHead: jsdom.token?.slice(0, 32),
  },
  diff: {
    midEq,
    preRWithoutBeEq: preREq,
    prev: { chrome: chromeR?.prev, jsdom: jsdomR?.prev },
    bodyLen: { chrome: chromeR?.bodyLen, jsdom: jsdomR?.bodyLen },
    TL: { chrome: chromeMi.TL, jsdom: jsdomMi.TL },
    missingInJsdom: (chrome.order || []).filter(
      (k) => !(jsdom.order || []).includes(k)
    ),
    extraInJsdom: (jsdom.order || []).filter(
      (k) => !(chrome.order || []).includes(k)
    ),
  },
};

writeFileSync(OUT, JSON.stringify(out, null, 2));
writeFileSync(S + "/encode_ab_latest.json", JSON.stringify(out, null, 2));
console.log(JSON.stringify(out.diff, null, 2));
console.log(
  JSON.stringify({
    chrome: {
      prev: chromeR?.prev,
      body: chromeR?.bodyLen,
      TL: chromeMi.TL,
      status: chromeMi.status,
    },
    jsdom: {
      prev: jsdomR?.prev,
      body: jsdomR?.bodyLen,
      TL: jsdomMi.TL,
      status: jsdomMi.status,
    },
    missing: out.diff.missingInJsdom,
    extra: out.diff.extraInJsdom,
  })
);
process.exit(chromeMi.TL || jsdomMi.TL ? 0 : 3);
