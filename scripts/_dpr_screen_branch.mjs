/**
 * Same-program chrome vs jsdom: Screen.prototype + Window dpr wraps,
 * offsetWidth values on spans, bodyHex after 0x52.
 * Research only — does not change default zero path.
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
  process.env.OPENCODE_SCRATCH ||
  "C:/Users/93715/AppData/Local/Temp/grok-goal-449fced5b757/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
process.env.OPENCODE_BSC_BLANK_FAIL = "0";
installProxy(resolveProxy());

function analyze(tok) {
  if (!tok?.startsWith("!")) return { err: "no bang" };
  let b = tok.slice(1).replace(/-/g, "+").replace(/_/g, "/");
  while (b.length % 4) b += "=";
  const buf = Buffer.from(b, "base64");
  for (let i = 85; i < 130 && i < buf.length - 8; i++) {
    if (buf[i] === 0x52) {
      return {
        len: tok.length,
        bytes: buf.length,
        hasAAAA: tok.includes("AAAA"),
        r52: {
          at: i,
          prev: buf.readUInt32BE(i - 4),
          next: buf.readUInt32BE(i + 1),
          bodyHex: buf.subarray(i + 5, Math.min(i + 53, buf.length)).toString("hex"),
          midHex: buf.subarray(5, 48).toString("hex"),
        },
      };
    }
  }
  return { len: tok.length, hasAAAA: tok.includes("AAAA") };
}

async function mi(jar, tok, wiz, pageUrl) {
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

const instrumentSrc = `
async function mintBranch(interp, program, email) {
  const log = [];
  const hostNow = Date.now.bind(Date);
  const t0 = hostNow();
  const push = (k, v) => {
    if (log.length < 250) log.push({ t: hostNow() - t0, k, v });
  };
  const wrapProtoGet = (proto, key, label) => {
    try {
      const d = Object.getOwnPropertyDescriptor(proto, key);
      if (!d || !d.get) return false;
      const g = d.get;
      Object.defineProperty(proto, key, {
        configurable: true,
        enumerable: d.enumerable,
        get: function () {
          const v = g.call(this);
          push(label || key, v);
          return v;
        },
      });
      return true;
    } catch (e) {
      return false;
    }
  };
  wrapProtoGet(Window.prototype, "devicePixelRatio", "dpr");
  wrapProtoGet(Window.prototype, "innerWidth", "innerWidth");
  wrapProtoGet(Window.prototype, "innerHeight", "innerHeight");
  wrapProtoGet(Window.prototype, "outerWidth", "outerWidth");
  wrapProtoGet(Window.prototype, "outerHeight", "outerHeight");
  // also own dpr (env defines own getter)
  try {
    const d = Object.getOwnPropertyDescriptor(window, "devicePixelRatio");
    if (d && d.get) {
      const g = d.get.bind(window);
      Object.defineProperty(window, "devicePixelRatio", {
        configurable: true,
        enumerable: true,
        get() {
          const v = g();
          push("dpr", v);
          return v;
        },
      });
    }
  } catch {}
  if (typeof Screen !== "undefined" && Screen.prototype) {
    for (const k of [
      "width",
      "height",
      "availWidth",
      "availHeight",
      "colorDepth",
      "pixelDepth",
      "availLeft",
      "availTop",
    ]) {
      wrapProtoGet(Screen.prototype, k, "screen." + k);
    }
  }
  for (const k of ["width", "height", "availWidth", "availHeight"]) {
    try {
      const d = Object.getOwnPropertyDescriptor(screen, k);
      if (d && d.get) {
        const g = d.get.bind(screen);
        Object.defineProperty(screen, k, {
          configurable: true,
          enumerable: true,
          get() {
            const v = g();
            push("screen." + k, v);
            return v;
          },
        });
      }
    } catch {}
  }
  try {
    if (window.visualViewport) {
      const p = Object.getPrototypeOf(visualViewport);
      wrapProtoGet(p, "scale", "vv.scale");
      wrapProtoGet(p, "width", "vv.width");
      wrapProtoGet(p, "height", "vv.height");
      try {
        const d = Object.getOwnPropertyDescriptor(visualViewport, "scale");
        if (d?.get) {
          const g = d.get.bind(visualViewport);
          Object.defineProperty(visualViewport, "scale", {
            configurable: true,
            enumerable: true,
            get() {
              const v = g();
              push("vv.scale", v);
              return v;
            },
          });
        }
      } catch {}
    }
  } catch {}

  // offsetWidth on HTMLElement
  try {
    const protos = [HTMLElement.prototype, Element.prototype];
    if (typeof HTMLSpanElement !== "undefined")
      protos.push(HTMLSpanElement.prototype);
    for (const proto of protos) {
      const d = Object.getOwnPropertyDescriptor(proto, "offsetWidth");
      if (!d?.get || d.get.__fpOwHook) continue;
      const g = d.get;
      const get = function () {
        const v = g.call(this);
        const tag = String(this.tagName || "").toLowerCase();
        if (tag === "span" || tag === "div") {
          push("offsetWidth", {
            tag,
            v,
            text: String(this.textContent || "").slice(0, 24),
            style: String(this.getAttribute("style") || "").slice(0, 100),
          });
        }
        return v;
      };
      get.__fpOwHook = true;
      Object.defineProperty(proto, "offsetWidth", {
        configurable: true,
        enumerable: true,
        get,
      });
    }
  } catch {}

  const OD = Date.now.bind(Date);
  Date.now = function now() {
    push("Date.now", 1);
    return OD();
  };
  const MR = Math.random.bind(Math);
  Math.random = function random() {
    push("Math.random", 1);
    return MR();
  };
  const createTags = {};
  const oce = document.createElement.bind(document);
  document.createElement = function (tag, ...rest) {
    const t = String(tag).toLowerCase();
    createTags[t] = (createTags[t] || 0) + 1;
    push("createElement", t);
    return oce(tag, ...rest);
  };
  const stVals = [];
  try {
    const oST = setTimeout.bind(window);
    window.setTimeout = function (cb, ms, ...r) {
      if (stVals.length < 12) stVals.push(ms);
      push("setTimeout", ms);
      return oST(cb, ms, ...r);
    };
  } catch {}

  log.length = 0;
  for (const k of Object.keys(createTags)) delete createTags[k];
  stVals.length = 0;

  eval(interp);
  const bg = window.botguard;
  if (!bg?.a) return { err: "no a", log };
  const el = document.querySelector("#identifierId");
  if (el) {
    el.value = email;
    el.setAttribute("data-initial-value", email);
  }
  log.length = 0;
  for (const k of Object.keys(createTags)) delete createTags[k];
  stVals.length = 0;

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
        snap(
          (t2) => {
            clearTimeout(t);
            resolve(String(t2));
          },
          [null, null, null, null]
        );
      } else {
        clearTimeout(t);
        resolve(null);
      }
    }, 5500);
  });

  const count = (k) => log.filter((e) => e.k === k).length;
  const vals = (k) => log.filter((e) => e.k === k).map((e) => e.v);
  return {
    tok,
    createTags,
    stVals,
    counts: {
      dpr: count("dpr"),
      screenW: count("screen.width"),
      screenH: count("screen.height"),
      screenAw: count("screen.availWidth"),
      screenAh: count("screen.availHeight"),
      vv: count("vv.scale"),
      Date: count("Date.now"),
      Math: count("Math.random"),
      st: count("setTimeout"),
      ow: count("offsetWidth"),
    },
    dprVals: vals("dpr"),
    screenW: vals("screen.width"),
    ow: vals("offsetWidth").slice(0, 20),
    creates: vals("createElement"),
    outer: [outerWidth, outerHeight, innerWidth, innerHeight],
    dpr: devicePixelRatio,
    screen: [screen.width, screen.height, screen.availWidth, screen.availHeight],
    log: log.slice(0, 80),
  };
}
`;

const jar = new CookieJar();
const authUrl =
  OPENAUTH.authorizeBase + "dsb" + Math.random().toString(36).slice(2);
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
    OPENAUTH.authorizeBase + "dsbc" + Math.random().toString(36).slice(2);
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
    await new Promise((rr) => setTimeout(rr, 300));
  }
  cOut = await page.evaluate(
    new Function(
      "interp",
      "program",
      "email",
      instrumentSrc + "\nreturn mintBranch(interp, program, email);"
    ),
    pack.interpreter,
    pack.program,
    acc.email
  );
} finally {
  await browser.close().catch(() => {});
}

const shell = html.replace(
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
    } catch {
      /* ignore */
    }
}
const co = cOut?.outer || [1898, 2058, 1525, 904];
Object.defineProperty(w, "outerWidth", {
  configurable: true,
  get: () => co[0],
});
Object.defineProperty(w, "outerHeight", {
  configurable: true,
  get: () => co[1],
});
Object.defineProperty(w, "innerWidth", {
  configurable: true,
  get: () => co[2] ?? 1525,
});
Object.defineProperty(w, "innerHeight", {
  configurable: true,
  get: () => co[3] ?? 904,
});

const mintFn = new w.Function(
  "interp",
  "program",
  "email",
  instrumentSrc + "\nreturn mintBranch(interp, program, email);"
);
const jOut = await mintFn(pack.interpreter, pack.program, acc.email);

const cA = analyze(cOut?.tok);
const jA = analyze(jOut?.tok);
const cMi = await mi(jar, cOut?.tok, wiz, pageUrl);
const jMi = await mi(jar, jOut?.tok, wiz, pageUrl);

const out = {
  programHead: pack.program.slice(0, 40),
  chrome: {
    mi: cMi,
    tok: cA,
    counts: cOut?.counts,
    createTags: cOut?.createTags,
    stVals: cOut?.stVals,
    dprVals: cOut?.dprVals,
    screenW: cOut?.screenW,
    ow: cOut?.ow,
    creates: cOut?.creates,
    outer: cOut?.outer,
    dpr: cOut?.dpr,
    screen: cOut?.screen,
  },
  jsdom: {
    mi: jMi,
    tok: jA,
    counts: jOut?.counts,
    createTags: jOut?.createTags,
    stVals: jOut?.stVals,
    dprVals: jOut?.dprVals,
    screenW: jOut?.screenW,
    ow: jOut?.ow,
    creates: jOut?.creates,
    outer: jOut?.outer,
    dpr: jOut?.dpr,
    screen: jOut?.screen,
  },
  sharedMid: cA?.r52?.midHex && cA.r52.midHex === jA?.r52?.midHex,
  bodyEqual: cA?.r52?.bodyHex && cA.r52.bodyHex === jA?.r52?.bodyHex,
};
writeFileSync(S + "/dpr_screen_branch.json", JSON.stringify(out, null, 2));
console.log(
  JSON.stringify(
    {
      chrome: {
        TL: cMi.TL,
        AAAA: cA.hasAAAA,
        counts: cOut?.counts,
        tags: cOut?.createTags,
        st: cOut?.stVals,
        ow: cOut?.ow,
        creates: cOut?.creates,
      },
      jsdom: {
        TL: jMi.TL,
        AAAA: jA.hasAAAA,
        counts: jOut?.counts,
        tags: jOut?.createTags,
        st: jOut?.stVals,
        ow: jOut?.ow,
        creates: jOut?.creates,
      },
      sharedMid: out.sharedMid,
      bodyEqual: out.bodyEqual,
      cBody: cA?.r52?.bodyHex?.slice(0, 48),
      jBody: jA?.r52?.bodyHex?.slice(0, 48),
    },
    null,
    2
  )
);
