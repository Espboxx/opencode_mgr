/**
 * Error.stack samples during same-program mint (chrome cold vs jsdom).
 * Passive: wrap Error constructor only if needed; prefer sampling via throw.
 * Research: does BG read stacks that leak node paths under jsdom?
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
        next: buf.readUInt32BE(i + 1),
        hasAAAA: tok.includes("AAAA"),
        len: tok.length,
        bodyHex: buf.subarray(i + 5, i + 37).toString("hex"),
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

const jar = new CookieJar();
const authUrl =
  OPENAUTH.authorizeBase + "st" + Math.random().toString(36).slice(2);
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

// chrome: sample stack by wrapping Error.stack getter lightly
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
  await page.setViewport({ width: 1525, height: 904, deviceScaleFactor: 1.5 });
  const aurl =
    OPENAUTH.authorizeBase + "stc" + Math.random().toString(36).slice(2);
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
    await new Promise((r) => setTimeout(r, 300));
  }
  cOut = await page.evaluate(
    async (interp, program, email) => {
      const stacks = [];
      let stackReads = 0;
      try {
        const desc = Object.getOwnPropertyDescriptor(Error.prototype, "stack");
        if (desc?.get) {
          const og = desc.get;
          Object.defineProperty(Error.prototype, "stack", {
            configurable: true,
            enumerable: desc.enumerable,
            get: function () {
              stackReads++;
              const s = og.call(this);
              if (stacks.length < 8 && typeof s === "string")
                stacks.push(s.split("\n").slice(0, 6).map((x) => x.trim()));
              return s;
            },
          });
        }
      } catch (e) {
        return { err: "stack wrap: " + e.message };
      }
      try {
        delete window.botguard;
      } catch {
        window.botguard = undefined;
      }
      eval(interp);
      const bg = window.botguard;
      if (!bg?.a) return { err: "no a", stackReads, stacks };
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
        }, 5500);
      });
      // also sample a fresh Error after mint
      let postStack = null;
      try {
        throw new Error("post");
      } catch (e) {
        postStack = String(e.stack)
          .split("\n")
          .slice(0, 8)
          .map((x) => x.trim());
      }
      return {
        tok,
        keys: Object.keys(bg),
        stackReads,
        stacks,
        postStack,
        outer: [outerWidth, outerHeight],
      };
    },
    pack.interpreter,
    pack.program,
    acc.email
  );
} finally {
  await browser.close().catch(() => {});
}

// jsdom
const shell = html.replace(
  /<script\b([^>]*)\bsrc\s*=\s*(["'])([^"']*)\2([^>]*)>\s*<\/script>/gi,
  (full, pre, q, src, post) => {
    const attrs = String(pre) + String(post);
    if (/\bid\s*=\s*["']base-js["']/i.test(attrs)) return full;
    return "";
  }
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
const cOuter = cOut?.outer || [1898, 1058];
Object.defineProperty(w, "outerWidth", {
  configurable: true,
  get: () => cOuter[0],
});
Object.defineProperty(w, "outerHeight", {
  configurable: true,
  get: () => cOuter[1],
});

const jStacks = [];
let jStackReads = 0;
try {
  const Err = w.Error;
  const desc = Object.getOwnPropertyDescriptor(Err.prototype, "stack");
  if (desc?.get) {
    const og = desc.get;
    Object.defineProperty(Err.prototype, "stack", {
      configurable: true,
      enumerable: desc.enumerable,
      get: function () {
        jStackReads++;
        const s = og.call(this);
        if (jStacks.length < 8 && typeof s === "string")
          jStacks.push(s.split("\n").slice(0, 6).map((x) => x.trim()));
        return s;
      },
    });
  }
} catch {}

w.eval(pack.interpreter);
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
const jTok = await new Promise((resolve) => {
  const t = setTimeout(() => resolve(null), 16000);
  let snap = null;
  try {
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
  }, 5500);
});
let jPost = null;
try {
  throw new w.Error("post");
} catch (e) {
  jPost = String(e.stack)
    .split("\n")
    .slice(0, 8)
    .map((x) => x.trim());
}

const cR = r52(cOut?.tok);
const jR = r52(jTok);
const cMi = await mi(jar, cOut?.tok, wiz, pageUrl);
const jMi = await mi(jar, jTok, wiz, pageUrl);

const leakNode = (stacks) =>
  (stacks || []).some((s) =>
    s.some(
      (line) =>
        /node_modules|node:internal|opencodego_mgr|\\\\code\\\\|file:\/\/\//i.test(
          line
        )
    )
  );

const out = {
  programHead: pack.program.slice(0, 40),
  prefix: pack.program.slice(0, 4),
  chrome: {
    bang: !!cOut?.tok?.startsWith("!"),
    r52: cR,
    mi: cMi,
    stackReads: cOut?.stackReads,
    stacks: cOut?.stacks,
    postStack: cOut?.postStack,
    outer: cOut?.outer,
  },
  jsdom: {
    bang: !!jTok?.startsWith("!"),
    r52: jR,
    mi: jMi,
    stackReads: jStackReads,
    stacks: jStacks,
    postStack: jPost,
  },
  leaks: {
    chromeNodePaths: leakNode(cOut?.stacks),
    jsdomNodePaths: leakNode(jStacks),
    jsdomPostLeak: leakNode([jPost || []]),
  },
  sharedMid: cR?.midHex && jR?.midHex ? cR.midHex === jR.midHex : null,
};
writeFileSync(S + "/stack_mint_ab.json", JSON.stringify(out, null, 2));
console.log(
  JSON.stringify(
    {
      chromeTL: cMi?.TL,
      jsdomTL: jMi?.TL,
      cStackReads: cOut?.stackReads,
      jStackReads,
      cStacks: cOut?.stacks,
      jStacks,
      jPost,
      leaks: out.leaks,
      cNext: cR?.next,
      jNext: jR?.next,
      sharedMid: out.sharedMid,
    },
    null,
    2
  )
);
process.exit(jMi?.TL ? 0 : 3);
