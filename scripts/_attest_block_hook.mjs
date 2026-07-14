/**
 * Instrument crypto + canvas + audio during jsdom mint; dump AAAA-region (byte~91+)
 * vs chrome cold same program. Goal: name host ops feeding the 0x52 attestation block.
 */
import { readFileSync, writeFileSync } from "node:fs";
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
import puppeteer from "puppeteer";

const S =
  "C:/Users/93715/AppData/Local/Temp/grok-goal-01f64fa3363a/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
installProxy(resolveProxy());

function decodeBang(tok) {
  if (!tok?.startsWith("!")) return null;
  let b = tok.slice(1).replace(/-/g, "+").replace(/_/g, "/");
  while (b.length % 4) b += "=";
  return Buffer.from(b, "base64");
}

function region(tok) {
  const buf = decodeBang(tok);
  if (!buf) return null;
  return {
    len: tok.length,
    bytes: buf.length,
    hasAAAA: tok.includes("AAAA"),
    head5: buf.subarray(0, 5).toString("hex"),
    sharedProbe: buf.subarray(5, 40).toString("hex"),
    block85: buf.subarray(85, Math.min(160, buf.length)).toString("hex"),
    // length field after 00 00 00 XX 52 pattern
    r52: (() => {
      for (let i = 85; i < Math.min(buf.length - 8, 120); i++) {
        if (buf[i] === 0x52) {
          return {
            at: i,
            prevU32be: buf.readUInt32BE(i - 4),
            nextU32be: buf.readUInt32BE(i + 1),
            hex: buf.subarray(i - 4, i + 20).toString("hex"),
          };
        }
      }
      return null;
    })(),
  };
}

async function mi(jar, tok, wiz, pageUrl) {
  const miParams = buildMi613eParams({
    email: acc.email,
    bgToken: tok,
    wiz,
  });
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
  return assertMiAcceptsToken(await miRes.text());
}

// session
const jar = new CookieJar();
const authUrl = OPENAUTH.authorizeBase + "ab" + Math.random().toString(36).slice(2);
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
const shell = html.replace(
  /<script\b([^>]*)\bsrc\s*=\s*(["'])[^"']*\2([^>]*)>\s*<\/script>/gi,
  ""
);

const { window: w } = await createFingerprintEnv({
  url: pageUrl,
  html: shell,
  userAgent: CHROME_UA,
});
for (const part of (jar.header(pageUrl) || "").split(";")) {
  const t = part.trim();
  if (t)
    try {
      w.document.cookie = t + "; path=/";
    } catch {}
}

const log = {
  grv: 0,
  grvBytes: 0,
  digest: [],
  encrypt: 0,
  sign: 0,
  canvas: [],
  audio: [],
  dateNow: 0,
  perfNow: 0,
  random: 0,
};

// crypto hooks
try {
  const c = w.crypto;
  if (c?.getRandomValues) {
    const og = c.getRandomValues.bind(c);
    c.getRandomValues = function (arr) {
      log.grv++;
      log.grvBytes += arr?.byteLength || arr?.length || 0;
      return og(arr);
    };
  }
  if (c?.subtle) {
    const od = c.subtle.digest?.bind(c.subtle);
    if (od) {
      c.subtle.digest = async function (algo, data) {
        const out = await od(algo, data);
        const u8 = new Uint8Array(data?.byteLength != null ? data : []);
        let sum = 0;
        try {
          const src =
            data instanceof ArrayBuffer
              ? new Uint8Array(data)
              : data?.buffer
                ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength)
                : null;
          if (src) for (let i = 0; i < Math.min(src.length, 2000); i++) sum += src[i];
        } catch {}
        if (log.digest.length < 30)
          log.digest.push({
            algo: String(algo?.name || algo),
            inLen: data?.byteLength ?? data?.length ?? -1,
            outLen: out?.byteLength,
            inSum: sum,
          });
        return out;
      };
    }
    for (const m of ["encrypt", "decrypt", "sign", "verify", "importKey", "exportKey", "generateKey", "deriveBits"]) {
      if (typeof c.subtle[m] === "function") {
        const om = c.subtle[m].bind(c.subtle);
        c.subtle[m] = async function (...a) {
          log[m] = (log[m] || 0) + 1;
          return om(...a);
        };
      }
    }
  }
} catch (e) {
  log.cryptoErr = e.message;
}

// Date / perf / Math.random counters
try {
  const OD = w.Date.now;
  w.Date.now = function now() {
    log.dateNow++;
    return OD.call(w.Date);
  };
} catch {}
try {
  const op = w.performance.now.bind(w.performance);
  w.performance.now = function now() {
    log.perfNow++;
    return op();
  };
} catch {}
try {
  const or = Math.random;
  w.Math.random = function random() {
    log.random++;
    return or();
  };
} catch {}

// canvas
try {
  const HP = w.HTMLCanvasElement.prototype;
  const ogc = HP.getContext;
  HP.getContext = function (type, ...a) {
    const ctx = ogc.call(this, type, ...a);
    const t = String(type || "");
    if (ctx && /2d/i.test(t)) {
      const otd = this.toDataURL.bind(this);
      this.toDataURL = function (...x) {
        const u = otd(...x);
        log.canvas.push({
          op: "toDataURL",
          w: this.width,
          h: this.height,
          len: u.length,
          sum: [...u].reduce((s, c) => s + c.charCodeAt(0), 0),
        });
        return u;
      };
      if (ctx.getImageData) {
        const ogi = ctx.getImageData.bind(ctx);
        ctx.getImageData = function (x, y, ww, hh) {
          const d = ogi(x, y, ww, hh);
          let sum = 0;
          for (let i = 0; i < d.data.length; i++) sum += d.data[i];
          log.canvas.push({
            op: "getImageData",
            w: ww,
            h: hh,
            n: d.data.length,
            sum,
          });
          return d;
        };
      }
    }
    return ctx;
  };
} catch {}

// audio
try {
  const OAC = w.OfflineAudioContext;
  if (OAC) {
    w.OfflineAudioContext = function (...a) {
      const ctx = new OAC(...a);
      log.audio.push({ op: "ctor", a: a.slice(0, 3) });
      const os = ctx.startRendering?.bind(ctx);
      if (os) {
        ctx.startRendering = function () {
          return os().then((buf) => {
            const ch = buf.getChannelData(0);
            let s = 0,
              nz = 0;
            for (let i = 0; i < ch.length; i++) {
              s += Math.abs(ch[i]);
              if (ch[i] !== 0) nz++;
            }
            log.audio.push({
              op: "render",
              len: ch.length,
              absSum: s,
              nonzero: nz,
            });
            return buf;
          });
        };
      }
      return ctx;
    };
    w.OfflineAudioContext.prototype = OAC.prototype;
  }
} catch {}

const el =
  w.document.querySelector("#identifierId") ||
  w.document.createElement("input");
if (!el.id) {
  el.id = "identifierId";
  w.document.body.appendChild(el);
}
el.value = acc.email;
el.setAttribute("data-initial-value", acc.email);

w.eval(pack.interpreter);
const bg = w.botguard;
const emptyFns = [() => {}, () => {}, () => {}, () => {}];
const jTok = await new Promise((resolve) => {
  const t = setTimeout(() => resolve(null), 18000);
  let snap = null;
  bg.a(
    pack.program,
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
  }, 4000);
});

const jMi = jTok?.startsWith("!") ? await mi(jar, jTok, wiz, pageUrl) : null;

// chrome cold same program with lighter counters
const browser = await puppeteer.launch({
  headless: "new",
  args: [
    "--disable-blink-features=AutomationControlled",
    "--proxy-server=http://127.0.0.1:7897",
  ],
});
let cOut = null;
try {
  const page = await browser.newPage();
  await page.setUserAgent(CHROME_UA);
  const aurl = OPENAUTH.authorizeBase + "abc" + Math.random().toString(36).slice(2);
  await page.goto(aurl, { waitUntil: "networkidle2", timeout: 90000 });
  await page.waitForSelector('a[href*="/google/authorize"]', { timeout: 15000 });
  await Promise.all([
    page
      .waitForNavigation({ waitUntil: "domcontentloaded", timeout: 90000 })
      .catch(() => {}),
    page.click('a[href*="/google/authorize"]'),
  ]);
  await page.waitForSelector("#identifierId", { timeout: 60000 });
  for (let i = 0; i < 50; i++) {
    if (await page.evaluate(() => !!(window.botguard && window.botguard.a))) break;
    await new Promise((r) => setTimeout(r, 300));
  }
  cOut = await page.evaluate(
    async (interp, program, email) => {
      try {
        delete window.botguard;
      } catch {
        window.botguard = undefined;
      }
      const log = {
        grv: 0,
        grvBytes: 0,
        digest: [],
        canvas: [],
        audio: [],
        dateNow: 0,
        perfNow: 0,
        random: 0,
      };
      const ogGrv = crypto.getRandomValues.bind(crypto);
      crypto.getRandomValues = function (arr) {
        log.grv++;
        log.grvBytes += arr?.byteLength || arr?.length || 0;
        return ogGrv(arr);
      };
      const od = crypto.subtle.digest.bind(crypto.subtle);
      crypto.subtle.digest = async function (algo, data) {
        const out = await od(algo, data);
        let sum = 0;
        try {
          const src =
            data instanceof ArrayBuffer
              ? new Uint8Array(data)
              : data?.buffer
                ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength)
                : null;
          if (src) for (let i = 0; i < Math.min(src.length, 2000); i++) sum += src[i];
        } catch {}
        if (log.digest.length < 30)
          log.digest.push({
            algo: String(algo?.name || algo),
            inLen: data?.byteLength ?? -1,
            outLen: out?.byteLength,
            inSum: sum,
          });
        return out;
      };
      const OD = Date.now;
      Date.now = function () {
        log.dateNow++;
        return OD();
      };
      const op = performance.now.bind(performance);
      performance.now = function () {
        log.perfNow++;
        return op();
      };
      const or = Math.random;
      Math.random = function () {
        log.random++;
        return or();
      };
      const HP = HTMLCanvasElement.prototype;
      const ogc = HP.getContext;
      HP.getContext = function (type, ...a) {
        const ctx = ogc.call(this, type, ...a);
        if (ctx && /2d/i.test(String(type))) {
          const otd = this.toDataURL.bind(this);
          this.toDataURL = function (...x) {
            const u = otd(...x);
            log.canvas.push({
              op: "toDataURL",
              w: this.width,
              h: this.height,
              len: u.length,
              sum: [...u].reduce((s, c) => s + c.charCodeAt(0), 0),
            });
            return u;
          };
        }
        return ctx;
      };
      eval(interp);
      const bg = window.botguard;
      if (!bg?.a) return { err: "no a", keys: bg && Object.keys(bg) };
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
        }, 4000);
      });
      return { tok, log, keys: Object.keys(bg) };
    },
    pack.interpreter,
    pack.program,
    acc.email
  );
} finally {
  await browser.close().catch(() => {});
}

const cTok = cOut?.tok;
const cMi = cTok?.startsWith("!") ? await mi(jar, cTok, wiz, pageUrl) : null;

const out = {
  programHead: pack.program.slice(0, 40),
  prefix: pack.program.slice(0, 3),
  jsdom: {
    region: region(jTok),
    mi: jMi,
    log: {
      grv: log.grv,
      grvBytes: log.grvBytes,
      digestN: log.digest.length,
      digest: log.digest.slice(0, 12),
      canvas: log.canvas.slice(0, 8),
      audio: log.audio,
      dateNow: log.dateNow,
      perfNow: log.perfNow,
      random: log.random,
      encrypt: log.encrypt,
      sign: log.sign,
      importKey: log.importKey,
      generateKey: log.generateKey,
    },
  },
  chrome: {
    region: region(cTok),
    mi: cMi,
    log: cOut?.log
      ? {
          grv: cOut.log.grv,
          grvBytes: cOut.log.grvBytes,
          digestN: cOut.log.digest.length,
          digest: cOut.log.digest.slice(0, 12),
          canvas: cOut.log.canvas.slice(0, 8),
          audio: cOut.log.audio,
          dateNow: cOut.log.dateNow,
          perfNow: cOut.log.perfNow,
          random: cOut.log.random,
        }
      : cOut,
  },
};
writeFileSync(S + "/attest_block_hook.json", JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
process.exit(jMi?.TL ? 0 : 3);
