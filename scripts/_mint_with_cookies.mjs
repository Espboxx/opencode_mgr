/**
 * Test: mint in jsdom with session cookies + natural a() signature + multi-strategy.
 * Then MI with same jar.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { createFingerprintEnv, CHROME_UA } from "../src/env.js";
import { extractBotguardPack, extractWizContext } from "../src/botguardMint.js";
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
import { buildMi613eParams, parseWrbFr, extractTL } from "../src/protocolLoginZero.js";
import { OPENAUTH, RPC } from "../src/env.js";
import { parseAccounts } from "../src/accountParser.js";

const SCRATCH = "C:/Users/93715/AppData/Local/Temp/grok-goal-67a1457cd9bc/implementer";
const EMAIL = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0].email;
const COLLECT = Number(process.env.BOTGUARD_COLLECT_MS || 5000);

installProxy(resolveProxy());
const jar = new CookieJar();
const authUrl = OPENAUTH.authorizeBase + "mc" + Math.random().toString(36).slice(2);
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
const cookieStr = jar.header(pageUrl);
console.log("cookies", cookieStr);
console.log("prog", pack.program.length, pack.program.slice(0, 20));

async function mintStrategy(label, fn) {
  const { window } = await createFingerprintEnv({ url: pageUrl, userAgent: CHROME_UA });
  // inject cookies into document
  try {
    for (const part of cookieStr.split("; ")) {
      if (part) window.document.cookie = part + "; path=/; domain=.google.com";
    }
    // also set without domain
    for (const part of cookieStr.split("; ")) {
      if (part) window.document.cookie = part + "; path=/";
    }
  } catch {}
  // inject minimal form + WIZ-like globals from page
  try {
    window.WIZ_global_data = window.WIZ_global_data || {};
    const at = (html.match(/"SNlM0e":"([^"]+)"/) || [])[1];
    const fSid = (html.match(/"FdrFJe":"([^"]+)"/) || [])[1];
    if (at) window.WIZ_global_data.SNlM0e = at;
    if (fSid) window.WIZ_global_data.FdrFJe = fSid;
  } catch {}

  window.eval(pack.interpreter);
  const bg = window.botguard;
  if (!bg?.a) return { label, err: "no a" };

  // activity
  const body = window.document.body;
  const input = window.document.createElement("input");
  input.id = "identifierId";
  input.type = "email";
  body.appendChild(input);
  const iv = setInterval(() => {
    try {
      body.dispatchEvent(
        new window.MouseEvent("mousemove", {
          clientX: Math.random() * 800,
          clientY: Math.random() * 600,
          bubbles: true,
        })
      );
      input.value = EMAIL.slice(0, 3 + ((Math.random() * 10) | 0));
      input.dispatchEvent(new window.Event("input", { bubbles: true }));
      void window.performance.now();
      void window.navigator.userAgent;
      void window.screen.width;
      // touch canvas
      const c = window.document.createElement("canvas");
      c.width = 16;
      c.height = 16;
      const ctx = c.getContext("2d");
      if (ctx) {
        ctx.fillStyle = "#123456";
        ctx.fillRect(0, 0, 16, 16);
        c.toDataURL();
      }
    } catch {}
  }, 40);

  try {
    const token = await fn(bg, window, body);
    clearInterval(iv);
    return {
      label,
      len: token?.length,
      bang: token?.startsWith("!"),
      head: token?.slice(0, 40),
      token,
    };
  } catch (e) {
    clearInterval(iv);
    return { label, err: e.message };
  }
}

const emptyFns = [() => {}, () => {}, () => {}, () => {}];
const h = () => {};
const prog = pack.program;
const stripped = prog.startsWith("uOa") || prog.startsWith("pOa") ? prog.slice(3) : prog;
const pOaProg = "pOa" + stripped;

const strategies = [
  [
    "nat-a-delay",
    async (bg, win, body) =>
      new Promise((resolve, reject) => {
        const t = setTimeout(() => reject(new Error("timeout")), COLLECT + 12000);
        let snap = null;
        bg.a(
          prog,
          (s) => {
            snap = s;
          },
          true,
          undefined,
          h,
          [[], []],
          "",
          false,
          emptyFns
        );
        setTimeout(() => {
          if (typeof snap !== "function") {
            clearTimeout(t);
            return reject(new Error("no snap"));
          }
          snap((tok) => {
            clearTimeout(t);
            resolve(String(tok));
          }, [null, null, null, null]);
        }, COLLECT);
      }),
  ],
  [
    "nat-a-body-true",
    async (bg, win, body) =>
      new Promise((resolve, reject) => {
        const t = setTimeout(() => reject(new Error("timeout")), COLLECT + 12000);
        let snap = null;
        bg.a(
          prog,
          (s) => {
            snap = s;
          },
          true,
          body,
          h,
          [[], []],
          "",
          true,
          {}
        );
        setTimeout(() => {
          if (typeof snap !== "function") {
            clearTimeout(t);
            return reject(new Error("no snap"));
          }
          snap((tok) => {
            clearTimeout(t);
            resolve(String(tok));
          }, [null, null, null, null]);
        }, COLLECT);
      }),
  ],
  [
    "pOa-a-delay",
    async (bg) =>
      new Promise((resolve, reject) => {
        const t = setTimeout(() => reject(new Error("timeout")), COLLECT + 12000);
        let snap = null;
        bg.a(
          pOaProg,
          (s) => {
            snap = s;
          },
          true,
          undefined,
          h,
          [[], []],
          "",
          false,
          emptyFns
        );
        setTimeout(() => {
          if (typeof snap !== "function") {
            clearTimeout(t);
            return reject(new Error("no snap"));
          }
          snap((tok) => {
            clearTimeout(t);
            resolve(String(tok));
          }, [null, null, null, null]);
        }, COLLECT);
      }),
  ],
  [
    "uOa_-delay",
    async (bg) =>
      new Promise((resolve, reject) => {
        if (typeof bg.uOa_ !== "function") return reject(new Error("no uOa_"));
        const t = setTimeout(() => reject(new Error("timeout")), COLLECT + 12000);
        let snap = null;
        bg.uOa_(
          stripped,
          (s) => {
            snap = s;
          },
          true,
          undefined,
          h,
          [[], []],
          "",
          false,
          emptyFns
        );
        setTimeout(() => {
          if (typeof snap !== "function") {
            clearTimeout(t);
            return reject(new Error("no snap"));
          }
          snap((tok) => {
            clearTimeout(t);
            resolve(String(tok));
          }, [null, null, null, null]);
        }, COLLECT);
      }),
  ],
  [
    "ret0-poll",
    async (bg) =>
      new Promise((resolve, reject) => {
        const t = setTimeout(() => reject(new Error("timeout")), COLLECT + 15000);
        const ret = bg.a(
          prog,
          () => {},
          true,
          undefined,
          h,
          [[], []],
          "",
          false,
          emptyFns
        );
        if (!Array.isArray(ret) || typeof ret[0] !== "function") {
          clearTimeout(t);
          return reject(new Error("no ret0"));
        }
        let best = null;
        let n = 0;
        const iv = setInterval(() => {
          n++;
          try {
            const s = ret[0](() => {});
            if (typeof s === "string" && s.startsWith("!")) {
              if (!best || s.length > best.length) best = s;
              if (s.length > 2200 || n > 30) {
                clearInterval(iv);
                clearTimeout(t);
                resolve(best);
              }
            }
          } catch {}
          if (n > 40) {
            clearInterval(iv);
            clearTimeout(t);
            if (best) resolve(best);
            else reject(new Error("poll fail"));
          }
        }, 200);
      }),
  ],
];

const results = [];
for (const [label, fn] of strategies) {
  const r = await mintStrategy(label, fn);
  results.push(r);
  console.log(JSON.stringify({ label: r.label, len: r.len, bang: r.bang, err: r.err, head: r.head }));
}

const best = results.filter((x) => x.bang).sort((a, b) => b.len - a.len)[0];
console.log("BEST", best?.label, best?.len);

if (best?.token) {
  // browserinfo
  try {
    const biUrl =
      "https://accounts.google.com" +
      RPC.browserInfoPath +
      "?" +
      new URLSearchParams({
        "f.sid": wiz.fSid,
        bl: wiz.bl,
        hl: "zh-CN",
        dsh: wiz.dsh,
        _reqid: String(100000 + Math.floor(Math.random() * 900000)),
      });
    await jarFetch(jar, biUrl, {
      method: "POST",
      contentType: "application/x-www-form-urlencoded;charset=UTF-8",
      origin: "https://accounts.google.com",
      referer: pageUrl,
      body: new URLSearchParams({
        "f.req": JSON.stringify([
          9,
          1,
          1.5,
          [null, 1080, 1920],
          [null, 900, 1400],
          [1, 1, null, 1],
          [0, 0, 0],
        ]),
        at: wiz.at,
      }).toString(),
      headers: { "x-same-domain": "1" },
    });
  } catch {}

  const miParams = buildMi613eParams({ email: EMAIL, bgToken: best.token, wiz });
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
  writeFileSync(SCRATCH + "/mint_cookies_mi.txt", miText);
  const TL = extractTL(parseWrbFr(miText, RPC.email)?.data);
  console.log("MI", {
    strategy: best.label,
    len: best.len,
    TL: !!TL,
    TLVal: TL?.slice(0, 40),
    uicd: miText.includes("gf.uicd"),
    pwd: miText.includes("challenge/pwd") || miText.includes("challenge\\/pwd"),
    head: miText.replace(/\n/g, "|").slice(0, 250),
  });
  writeFileSync(
    SCRATCH + "/mint_cookies.json",
    JSON.stringify(
      { results: results.map((x) => ({ label: x.label, len: x.len, bang: x.bang, err: x.err })), best: best.label, TL: !!TL },
      null,
      2
    )
  );
  process.exit(TL ? 0 : 3);
}
process.exit(2);
