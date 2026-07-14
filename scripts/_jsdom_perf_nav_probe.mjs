/**
 * Dump jsdom performance/nav/csi vs chrome-devtools live reverse.
 * Capture stack of the single performance.now hit during mint.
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

const jar = new CookieJar();
const authUrl =
  OPENAUTH.authorizeBase + "thp" + Math.random().toString(36).slice(2);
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

const nav = w.performance?.getEntriesByType?.("navigation")?.[0];
const navDump = nav
  ? {
      type: nav.type,
      duration: nav.duration,
      transferSize: nav.transferSize,
      encodedBodySize: nav.encodedBodySize,
      decodedBodySize: nav.decodedBodySize,
      nextHopProtocol: nav.nextHopProtocol,
      redirectCount: nav.redirectCount,
      startTime: nav.startTime,
      fetchStart: nav.fetchStart,
      responseEnd: nav.responseEnd,
      domComplete: nav.domComplete,
      loadEventEnd: nav.loadEventEnd,
      name: String(nav.name || "").slice(0, 120),
    }
  : null;

let loadTimesVal = null;
try {
  const lt = w.chrome?.loadTimes?.();
  if (lt) {
    loadTimesVal = {
      requestTime: lt.requestTime,
      startLoadTime: lt.startLoadTime,
      commitLoadTime: lt.commitLoadTime,
      finishDocumentLoadTime: lt.finishDocumentLoadTime,
      finishLoadTime: lt.finishLoadTime,
      firstPaintTime: lt.firstPaintTime,
      navigationType: lt.navigationType,
      wasFetchedViaSpdy: lt.wasFetchedViaSpdy,
      connectionInfo: lt.connectionInfo,
    };
  }
} catch (e) {
  loadTimesVal = String(e);
}

let csiVal = null;
try {
  csiVal = w.chrome?.csi?.();
} catch (e) {
  csiVal = String(e);
}

const surf = {
  timeOrigin: w.performance?.timeOrigin,
  now: w.performance?.now?.(),
  nav: navDump,
  resourceN: w.performance?.getEntriesByType?.("resource")?.length,
  chromeCsi: typeof w.chrome?.csi,
  chromeLoadTimes: typeof w.chrome?.loadTimes,
  csiVal,
  loadTimesVal,
  webdriver: w.navigator.webdriver,
  hw: w.navigator.hardwareConcurrency,
  dm: w.navigator.deviceMemory,
  outer: [w.outerWidth, w.outerHeight, w.innerWidth, w.innerHeight],
  screen: [
    w.screen.width,
    w.screen.height,
    w.screen.availWidth,
    w.screen.availHeight,
  ],
  dpr: w.devicePixelRatio,
  memory: w.performance?.memory
    ? {
        jsHeapSizeLimit: w.performance.memory.jsHeapSizeLimit,
        totalJSHeapSize: w.performance.memory.totalJSHeapSize,
        usedJSHeapSize: w.performance.memory.usedJSHeapSize,
      }
    : null,
};

const perfStacks = [];
let perfCalls = 0;
try {
  const op = w.performance.now.bind(w.performance);
  w.performance.now = function now() {
    perfCalls++;
    if (perfStacks.length < 5) {
      try {
        throw new Error("perf");
      } catch (e) {
        perfStacks.push(
          String(e.stack)
            .split("\n")
            .map((s) => s.trim())
            .slice(0, 10)
        );
      }
    }
    return op();
  };
} catch {}

// also getEntriesByType stack
const getEntriesStacks = [];
try {
  const oge = w.performance.getEntriesByType.bind(w.performance);
  w.performance.getEntriesByType = function getEntriesByType(t) {
    if (getEntriesStacks.length < 3) {
      try {
        throw new Error("getEntries");
      } catch (e) {
        getEntriesStacks.push({
          type: t,
          stack: String(e.stack)
            .split("\n")
            .map((s) => s.trim())
            .slice(0, 8),
        });
      }
    }
    return oge(t);
  };
} catch {}

w.eval(pack.interpreter);
const bg = w.botguard;
let el = w.document.querySelector("#identifierId");
if (!el) {
  el = w.document.createElement("input");
  el.id = "identifierId";
  w.document.body.appendChild(el);
}
el.value = acc.email;
el.setAttribute("data-initial-value", acc.email);
perfCalls = 0;
perfStacks.length = 0;
getEntriesStacks.length = 0;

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

const p = buildMi613eParams({ email: acc.email, bgToken: jTok, wiz });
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
const mi = { status: res.status, ...assertMiAcceptsToken(await res.text()) };

// chrome live nav from reverse session
const chromeLiveNav = {
  type: "reload",
  duration: 18407.5,
  transferSize: 177321,
  decodedBodySize: 1252071,
  nextHopProtocol: "h2",
  redirectCount: 0,
};

const out = {
  surf,
  mi,
  bang: jTok?.startsWith?.("!"),
  tokLen: jTok?.length,
  perfCalls,
  perfStacks,
  getEntriesStacks,
  chromeLiveNav,
  navDelta: navDump
    ? {
        type: { chrome: chromeLiveNav.type, jsdom: navDump.type },
        duration: { chrome: chromeLiveNav.duration, jsdom: navDump.duration },
        transferSize: {
          chrome: chromeLiveNav.transferSize,
          jsdom: navDump.transferSize,
        },
        nextHopProtocol: {
          chrome: chromeLiveNav.nextHopProtocol,
          jsdom: navDump.nextHopProtocol,
        },
      }
    : { err: "no nav entry" },
};

writeFileSync(S + "/jsdom_perf_nav_probe.json", JSON.stringify(out, null, 2));
console.log(
  JSON.stringify(
    {
      mi,
      perfCalls,
      perfStacks,
      getEntriesStacks,
      nav: navDump,
      navDelta: out.navDelta,
      loadTimes: loadTimesVal,
      csi: csiVal,
      memory: surf.memory,
    },
    null,
    2
  )
);
