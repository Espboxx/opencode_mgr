/**
 * Same-program chrome vs jsdom: full bang token wire walk + field table.
 * Goal: prove where 31B blob sits and which field lengths diverge.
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
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
installProxy(resolveProxy());
process.env.OPENCODE_BSC_LOAD_MS = "140";
process.env.OPENCODE_BLOCK_MID_IFRAME = "1";
process.env.OPENCODE_MINT_LAYOUT_EMIT = "0";
process.env.OPENCODE_MINT_HOST_PAD = "0";
process.env.OPENCODE_MINT_TIMER_PAD = "0";

function decodeBang(tok) {
  if (!tok?.startsWith("!")) return null;
  let b = tok.slice(1).replace(/-/g, "+").replace(/_/g, "/");
  while (b.length % 4) b += "=";
  return Buffer.from(b, "base64");
}

function findR52(buf) {
  for (let i = 80; i < 160 && i < buf.length - 8; i++) {
    if (buf[i] !== 0x52) continue;
    const next = buf.readUInt32BE(i + 1);
    if (next <= 0 || next > 4000) continue;
    const prev = buf.readUInt32BE(i - 4);
    return { at: i, prev, next };
  }
  return null;
}

/**
 * Heuristic walk: look for BE length prefixes (4-byte big-endian 1..400)
 * followed by payload, and 0x52 markers.
 */
function walkWire(buf) {
  const hits = [];
  // fixed head dump
  hits.push({ kind: "head", at: 0, hex: buf.subarray(0, 48).toString("hex") });

  // scan for 0x02 00 00 00 LL pattern (common before 0x52) and BE lengths
  for (let i = 0; i < Math.min(buf.length - 8, 200); i++) {
    // BE length field candidate
    const be = buf.readUInt32BE(i);
    if (be >= 4 && be <= 400 && i + 4 + be <= buf.length) {
      const after = buf[i + 4];
      // interesting if followed by known markers or high-entropy
      const payload = buf.subarray(i + 4, i + 4 + Math.min(be, 40));
      const nextByte = i + 4 + be < buf.length ? buf[i + 4 + be] : null;
      if (
        buf[i - 1] === 0x02 ||
        be === 28 ||
        be === 29 ||
        be === 30 ||
        be === 31 ||
        be === 59 ||
        be === 56 ||
        be === 57 ||
        nextByte === 0x52 ||
        payload[0] === 0x68
      ) {
        hits.push({
          kind: "BE",
          at: i,
          len: be,
          payloadHead: payload.toString("hex"),
          nextByte,
          before1: i > 0 ? buf[i - 1] : null,
        });
      }
    }
    if (buf[i] === 0x52) {
      const next = buf.readUInt32BE(i + 1);
      if (next > 0 && next < 4000) {
        hits.push({
          kind: "R52",
          at: i,
          next,
          prevBE: i >= 4 ? buf.readUInt32BE(i - 4) : null,
          marker: buf.subarray(i + 5, i + 11).toString("hex"),
          bodyHead: buf
            .subarray(i + 11, i + 11 + Math.min(24, next - 6))
            .toString("hex"),
        });
      }
    }
  }

  // locate 31B blob if present
  const BLOB =
    "852b6f84790b27949b6f77dfd096aed5174f93808c1e15445cae3cd7d2c6b7";
  // also search any 31-byte window ending just before prev field
  const r52 = findR52(buf);
  let blobInfo = null;
  if (r52) {
    const prevStart = r52.at - 4 - r52.prev;
    const prevField =
      prevStart >= 0
        ? buf.subarray(prevStart, prevStart + r52.prev)
        : null;
    // search blob in full token
    const full = buf.toString("hex");
    // chrome-style: 31B immediately before BE prev
    const beforePrev = buf.subarray(
      Math.max(0, r52.at - 4 - 31),
      r52.at - 4
    );
    blobInfo = {
      r52,
      prevFieldHex: prevField?.toString("hex"),
      beforePrev31: beforePrev.toString("hex"),
      beforePrevEqBlob: beforePrev.toString("hex") === BLOB,
      prevStartsWithBlob: prevField
        ?.subarray(0, 31)
        .toString("hex")
        .startsWith(BLOB.slice(0, 20)),
      // mid shared region (bytes 5..37 often)
      mid5_40: buf.subarray(5, 40).toString("hex"),
      mid40_80: buf.subarray(40, 80).toString("hex"),
      mid80_r52: buf.subarray(80, r52.at).toString("hex"),
    };
  }
  return {
    bytes: buf.length,
    AAAA: null, // filled by caller
    hits: hits.slice(0, 40),
    blobInfo,
    hex0_120: buf.subarray(0, 120).toString("hex"),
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
  return { status: res.status, ...assertMiAcceptsToken(await res.text()) };
}

const jar = new CookieJar();
const auth =
  OPENAUTH.authorizeBase + "wf" + Math.random().toString(36).slice(2);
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
const pack = extractBotguardPack(html);
const wiz = extractWizContext(html, pageUrl);

// ---- chrome ----
const browser = await puppeteer.launch({
  headless: "new",
  args: [
    "--disable-blink-features=AutomationControlled",
    "--proxy-server=http://127.0.0.1:7897",
  ],
});
let cTok = null;
try {
  const page = await browser.newPage();
  await page.setUserAgent(CHROME_UA);
  await page.setViewport({ width: 1525, height: 904, deviceScaleFactor: 1.5 });
  const aurl =
    OPENAUTH.authorizeBase + "wfc" + Math.random().toString(36).slice(2);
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
    await new Promise((res) => setTimeout(res, 300));
  }
  cTok = await page.evaluate(
    async (interp, program, email) => {
      if (!window.botguard?.a) eval(interp);
      const bg = window.botguard;
      const el = document.querySelector("#identifierId");
      if (el) {
        el.value = email;
        el.setAttribute("data-initial-value", email);
      }
      try {
        bg.f(() => {});
        bg.f(() => {});
      } catch {
        /* ignore */
      }
      let asyncSnap = null;
      bg.a(
        program,
        (s) => {
          if (typeof s === "function") asyncSnap = s;
        },
        true,
        undefined,
        () => {},
        [[], []],
        "",
        false,
        [() => {}, () => {}, () => {}, () => {}]
      );
      await new Promise((res) => setTimeout(res, 140));
      let tok = null;
      if (typeof asyncSnap === "function") {
        await new Promise((resolve) => {
          const to = setTimeout(resolve, 400);
          try {
            asyncSnap((s) => {
              if (typeof s === "string" && s.startsWith("!")) tok = s;
              clearTimeout(to);
              resolve();
            }, [null, null, null, null]);
          } catch {
            clearTimeout(to);
            resolve();
          }
        });
      }
      return tok;
    },
    pack.interpreter,
    pack.program,
    acc.email
  );
} finally {
  await browser.close().catch(() => {});
}

// ---- jsdom ----
let htmlOpt = html.replace(
  /<script\b([^>]*)\bsrc\s*=\s*(["'])([^"']*)\2([^>]*)>\s*<\/script>/gi,
  (full, pre, q, src, post) => {
    const attrs = String(pre) + String(post);
    if (/\bid\s*=\s*["']base-js["']/i.test(attrs)) {
      return (
        "<script" +
        pre +
        ' id="base-js" data-src=' +
        q +
        src +
        q +
        post +
        "></script>"
      );
    }
    return "";
  }
);
const { window } = await createFingerprintEnv({
  url: pageUrl,
  userAgent: CHROME_UA,
  html: htmlOpt,
});
for (const part of (jar.header(pageUrl) || "").split(";")) {
  const t = part.trim();
  if (t)
    try {
      window.document.cookie = t + "; path=/";
    } catch {
      /* ignore */
    }
}

// Instrument Uint8Array / DataView writes during snap for 0x52 / BE lengths
const writes = [];
let inSnap = false;
try {
  const ODV = window.DataView;
  if (ODV) {
    const wrap = (name) => {
      const orig = ODV.prototype[name];
      if (typeof orig !== "function") return;
      ODV.prototype[name] = function (...args) {
        if (inSnap && writes.length < 80) {
          writes.push({
            t: Date.now(),
            op: name,
            off: args[0],
            v: typeof args[1] === "number" ? args[1] : typeof args[1],
          });
        }
        return orig.apply(this, args);
      };
    };
    wrap("setUint32");
    wrap("setUint8");
    wrap("setUint16");
  }
} catch {
  /* ignore */
}

window.eval(pack.interpreter);
const bg = window.botguard;
let id = window.document.querySelector("#identifierId");
if (!id) {
  id = window.document.createElement("input");
  id.id = "identifierId";
  id.type = "text";
  window.document.body.appendChild(id);
}
id.value = acc.email;
id.setAttribute("data-initial-value", acc.email);

let fCalls = 0;
const callF = () => {
  if (fCalls >= 2 || typeof bg.f !== "function") return;
  try {
    bg.f(() => {});
    fCalls++;
  } catch {
    /* ignore */
  }
};
let polls = 0;
const pollF = () => {
  polls++;
  if (typeof bg.f === "function") {
    callF();
    setTimeout(callF, 1);
    return;
  }
  if (polls < 50) setTimeout(pollF, 0);
};
Promise.resolve().then(pollF);

let asyncSnap = null;
bg.a(
  pack.program,
  (s) => {
    if (typeof s === "function") asyncSnap = s;
  },
  true,
  undefined,
  () => {},
  [[], []],
  "",
  false,
  [() => {}, () => {}, () => {}, () => {}]
);

await new Promise((res) => setTimeout(res, 200));
let jTok = null;
if (typeof asyncSnap === "function") {
  await new Promise((resolve) => {
    const to = setTimeout(resolve, 800);
    try {
      inSnap = true;
      asyncSnap((s) => {
        if (typeof s === "string" && s.startsWith("!")) jTok = s;
        inSnap = false;
        clearTimeout(to);
        resolve();
      }, [null, null, null, null]);
    } catch {
      inSnap = false;
      clearTimeout(to);
      resolve();
    }
  });
}

const cBuf = decodeBang(cTok);
const jBuf = decodeBang(jTok);
const cWalk = cBuf ? walkWire(cBuf) : null;
const jWalk = jBuf ? walkWire(jBuf) : null;
if (cWalk) cWalk.AAAA = cTok?.includes("AAAA");
if (jWalk) jWalk.AAAA = jTok?.includes("AAAA");

// byte-align compare from shared mid marker "cd000670"
function alignCompare(a, b) {
  if (!a || !b) return null;
  const ah = a.toString("hex");
  const bh = b.toString("hex");
  const marker = "cd000670";
  const ai = ah.indexOf(marker);
  const bi = bh.indexOf(marker);
  if (ai < 0 || bi < 0) return { err: "no marker" };
  const as = a.subarray(ai / 2);
  const bs = b.subarray(bi / 2);
  let firstDiff = -1;
  const n = Math.min(as.length, bs.length);
  for (let i = 0; i < n; i++) {
    if (as[i] !== bs[i]) {
      firstDiff = i;
      break;
    }
  }
  return {
    alignAt: { chrome: ai / 2, jsdom: bi / 2 },
    firstDiff,
    sharedLen: firstDiff < 0 ? n : firstDiff,
    chromeAtDiff: firstDiff >= 0 ? as.subarray(firstDiff, firstDiff + 48).toString("hex") : null,
    jsdomAtDiff: firstDiff >= 0 ? bs.subarray(firstDiff, firstDiff + 48).toString("hex") : null,
    chromeLenFromAlign: as.length,
    jsdomLenFromAlign: bs.length,
  };
}

const out = {
  programHead: pack.program.slice(0, 40),
  chrome: {
    mi: cTok ? await mi(jar, cTok, wiz, pageUrl) : null,
    walk: cWalk,
    aaaaAt: cTok?.indexOf("AAAA"),
  },
  jsdom: {
    mi: jTok ? await mi(jar, jTok, wiz, pageUrl) : null,
    walk: jWalk,
    aaaaAt: jTok?.indexOf("AAAA"),
    fCalls,
    writes: writes.slice(0, 40),
  },
  align: alignCompare(cBuf, jBuf),
};

writeFileSync(S + "/wire_field_walk.json", JSON.stringify(out, null, 2));
console.log(
  JSON.stringify(
    {
      chrome: {
        TL: out.chrome.mi?.TL,
        AAAA: cWalk?.AAAA,
        r52: cWalk?.blobInfo?.r52,
        beforePrev31: cWalk?.blobInfo?.beforePrev31,
        beforePrevEqBlob: cWalk?.blobInfo?.beforePrevEqBlob,
        mid80_r52: cWalk?.blobInfo?.mid80_r52,
        BEs: (cWalk?.hits || []).filter((h) => h.kind === "BE"),
      },
      jsdom: {
        TL: out.jsdom.mi?.TL,
        AAAA: jWalk?.AAAA,
        r52: jWalk?.blobInfo?.r52,
        beforePrev31: jWalk?.blobInfo?.beforePrev31,
        prevStartsWithBlob: jWalk?.blobInfo?.prevStartsWithBlob,
        mid80_r52: jWalk?.blobInfo?.mid80_r52,
        BEs: (jWalk?.hits || []).filter((h) => h.kind === "BE"),
      },
      align: out.align,
    },
    null,
    2
  )
);
