/**
 * Dump r52 PREV field bytes (length-delim before 0x52) chrome vs jsdom same program.
 * prev chrome TL ~27-32; jsdom ~48-56. Content of that field is the residual prefix.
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

function dumpTok(tok) {
  if (!tok?.startsWith("!")) return null;
  let b = tok.slice(1).replace(/-/g, "+").replace(/_/g, "/");
  while (b.length % 4) b += "=";
  const buf = Buffer.from(b, "base64");
  const aaaaAt = tok.indexOf("AAAA");
  for (let i = 85; i < 160 && i < buf.length - 8; i++) {
    if (buf[i] !== 0x52) continue;
    const next = buf.readUInt32BE(i + 1);
    if (next <= 0 || next > 4000) continue;
    const prev = buf.readUInt32BE(i - 4);
    // prev is length of the length-delim field; field starts at i-4-prev
    const fieldStart = i - 4 - prev;
    const prevField =
      fieldStart >= 0 && prev > 0 && fieldStart + prev <= buf.length
        ? buf.subarray(fieldStart, fieldStart + prev)
        : null;
    const body = buf.subarray(i + 5, Math.min(i + 5 + next, buf.length));
    // also dump 40B before 0x52 and mid from start
    return {
      at: i,
      prev,
      next,
      bodyLen: Math.max(0, body.length - 6),
      body: body.subarray(6).toString("hex"),
      marker: body.subarray(0, 6).toString("hex"),
      AAAA: tok.includes("AAAA"),
      aaaaAt,
      beforeR: buf.subarray(Math.max(0, i - 20), i).toString("hex"),
      prevFieldHex: prevField ? prevField.toString("hex") : null,
      prevFieldLen: prevField?.length,
      midHex: buf.subarray(0, Math.min(100, fieldStart > 0 ? fieldStart : 100)).toString("hex"),
      around: buf.subarray(Math.max(0, i - 40), Math.min(buf.length, i + 50)).toString("hex"),
      len: tok.length,
      bytes: buf.length,
    };
  }
  return { AAAA: tok.includes("AAAA"), aaaaAt, len: tok.length };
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
  OPENAUTH.authorizeBase + "pf" + Math.random().toString(36).slice(2);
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
    OPENAUTH.authorizeBase + "pfc" + Math.random().toString(36).slice(2);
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

// jsdom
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
      asyncSnap((s) => {
        if (typeof s === "string" && s.startsWith("!")) jTok = s;
        clearTimeout(to);
        resolve();
      }, [null, null, null, null]);
    } catch {
      clearTimeout(to);
      resolve();
    }
  });
}

const cDump = dumpTok(cTok);
const jDump = dumpTok(jTok);

// byte-level prev field compare
let prevCmp = null;
if (cDump?.prevFieldHex && jDump?.prevFieldHex) {
  const cb = Buffer.from(cDump.prevFieldHex, "hex");
  const jb = Buffer.from(jDump.prevFieldHex, "hex");
  let firstDiff = -1;
  const minL = Math.min(cb.length, jb.length);
  for (let i = 0; i < minL; i++) {
    if (cb[i] !== jb[i]) {
      firstDiff = i;
      break;
    }
  }
  prevCmp = {
    cLen: cb.length,
    jLen: jb.length,
    firstDiff,
    cHead: cb.subarray(0, 40).toString("hex"),
    jHead: jb.subarray(0, 40).toString("hex"),
    cOnlyTail:
      jb.length > cb.length
        ? null
        : cb.subarray(Math.min(cb.length, jb.length)).toString("hex"),
    jExtra:
      jb.length > cb.length
        ? jb.subarray(cb.length).toString("hex")
        : jb.length < cb.length
          ? "jsdom shorter"
          : null,
    // if shared prefix
    sharedPrefix: firstDiff < 0 ? minL : firstDiff,
  };
}

const out = {
  programHead: pack.program.slice(0, 40),
  chrome: {
    mi: cTok ? await mi(jar, cTok, wiz, pageUrl) : null,
    dump: cDump,
  },
  jsdom: {
    mi: jTok ? await mi(jar, jTok, wiz, pageUrl) : null,
    dump: jDump,
    fCalls,
  },
  prevCmp,
  midEq: cDump?.midHex && jDump?.midHex ? cDump.midHex === jDump.midHex : null,
};

writeFileSync(S + "/prev_field_ab.json", JSON.stringify(out, null, 2));
console.log(
  JSON.stringify(
    {
      chrome: {
        TL: out.chrome.mi?.TL,
        prev: cDump?.prev,
        bodyLen: cDump?.bodyLen,
        AAAA: cDump?.AAAA,
        aaaaAt: cDump?.aaaaAt,
        prevFieldHex: cDump?.prevFieldHex,
        beforeR: cDump?.beforeR,
      },
      jsdom: {
        TL: out.jsdom.mi?.TL,
        prev: jDump?.prev,
        bodyLen: jDump?.bodyLen,
        AAAA: jDump?.AAAA,
        aaaaAt: jDump?.aaaaAt,
        prevFieldHex: jDump?.prevFieldHex,
        beforeR: jDump?.beforeR,
      },
      prevCmp,
      midEq: out.midEq,
    },
    null,
    2
  )
);
