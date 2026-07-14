/**
 * During jsdom mint, log process/Error.stack/Function leaks that BG might hash.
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
  "C:/Users/93715/AppData/Local/Temp/grok-goal-449fced5b757/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
installProxy(resolveProxy());

async function session() {
  const jar = new CookieJar();
  const authUrl =
    OPENAUTH.authorizeBase + "hl" + Math.random().toString(36).slice(2);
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
    pack: extractBotguardPack(html),
    wiz: extractWizContext(html, pageUrl),
  };
}

const { jar, html, pageUrl, pack, wiz } = await session();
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

// Snapshot host surface BEFORE mint
const pre = {
  typeofProcess: w.eval("typeof process"),
  processVal: (() => {
    try {
      return w.eval("typeof process!=='undefined'?String(process):'none'");
    } catch (e) {
      return "err:" + e.message;
    }
  })(),
  errorStack: (() => {
    try {
      return w.eval("String((new Error('t')).stack)").slice(0, 400);
    } catch (e) {
      return e.message;
    }
  })(),
  fnToString: (() => {
    try {
      return w.eval("Function.prototype.toString.call(Function.prototype.toString)");
    } catch (e) {
      return e.message;
    }
  })(),
  dateToString: (() => {
    try {
      return w.eval("Function.prototype.toString.call(Date)");
    } catch (e) {
      return e.message;
    }
  })(),
  setTimeoutToString: (() => {
    try {
      return w.eval("Function.prototype.toString.call(setTimeout)").slice(0, 120);
    } catch (e) {
      return e.message;
    }
  })(),
  rIC: w.eval("typeof requestIdleCallback"),
  worker: w.eval("typeof Worker"),
  sharedWorker: w.eval("typeof SharedWorker"),
  offscreen: w.eval("typeof OffscreenCanvas"),
  atomics: w.eval("typeof Atomics"),
  webassembly: w.eval("typeof WebAssembly"),
  performanceNow: w.eval("typeof performance.now"),
  perfEntries: (() => {
    try {
      return w.eval(
        "performance.getEntriesByType('navigation').map(e=>({type:e.type,dur:e.duration,ts:e.transferSize,dec:e.decodedBodySize,proto:e.nextHopProtocol}))"
      );
    } catch (e) {
      return e.message;
    }
  })(),
};

// Hook Error constructor to log stacks BG creates
const stacks = [];
const OrigError = w.Error;
function HookError(...args) {
  const e = Reflect.construct(OrigError, args, new.target || HookError);
  try {
    const s = String(e.stack || "");
    if (stacks.length < 30 && /node_modules|opencodego|file:|D:\\\\|\\\\code\\\\/i.test(s)) {
      stacks.push(s.slice(0, 300));
    }
  } catch {
    /* ignore */
  }
  return e;
}
HookError.prototype = OrigError.prototype;
Object.setPrototypeOf(HookError, OrigError);
// Don't replace if scrub already wraps - just sample via prepareStackTrace
try {
  const prev = w.Error.prepareStackTrace;
  w.Error.prepareStackTrace = function (err, sites) {
    try {
      const s =
        typeof prev === "function"
          ? prev(err, sites)
          : String(err) + "\n" + sites.map((x) => " at " + x).join("\n");
      if (
        stacks.length < 20 &&
        /node_modules|opencodego|file:|\\\\code\\\\/i.test(String(s))
      ) {
        stacks.push(String(s).slice(0, 300));
      }
      return s;
    } catch {
      return String(err);
    }
  };
} catch {
  /* ignore */
}

w.eval(pack.interpreter);
const bg = w.botguard;
const el = w.document.querySelector("#identifierId");
if (el) {
  el.value = acc.email;
  el.setAttribute("data-initial-value", acc.email);
}

const emptyFns = [() => {}, () => {}, () => {}, () => {}];
const tok = await new Promise((resolve) => {
  const t = setTimeout(() => resolve(null), 14000);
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

// post surface
const post = {
  typeofProcess: w.eval("typeof process"),
  errorStackSample: w.eval("String((new Error('post')).stack)").slice(0, 400),
  keys: Object.keys(bg || {}),
};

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
const miRes = await googleBatch(jar, {
  url,
  dsh: wiz.dsh,
  body,
  referer: pageUrl,
});
const accept = assertMiAcceptsToken(await miRes.text());

const out = {
  pre,
  post,
  leakStacks: stacks,
  bang: tok?.startsWith("!"),
  len: tok?.length,
  AAAA: tok?.includes("AAAA"),
  mi: accept,
};
writeFileSync(S + "/probe_host_leaks_mint.json", JSON.stringify(out, null, 2));
console.log(
  JSON.stringify(
    {
      mi: accept,
      bang: out.bang,
      AAAA: out.AAAA,
      typeofProcess: pre.typeofProcess,
      errorStackHead: pre.errorStack?.slice(0, 200),
      postErrorHead: post.errorStackSample?.slice(0, 200),
      leakN: stacks.length,
      leakSample: stacks[0]?.slice(0, 200),
      perfEntries: pre.perfEntries,
      fnToString: pre.fnToString,
      setTimeoutToString: pre.setTimeoutToString,
    },
    null,
    2
  )
);
