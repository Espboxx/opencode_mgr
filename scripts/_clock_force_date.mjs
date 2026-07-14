/**
 * Force BotGuard onto Date.now like Chrome by making performance.now throw
 * AFTER interpreter install but BEFORE a() — and also try binding Date.now
 * into performance.timeOrigin path.
 *
 * Key insight from probes: chrome mint Date.now x7 perf x0; jsdom Date 0 perf 1900.
 * If we can flip jsdom to Date-path, token may change acceptance.
 */
import { readFileSync, writeFileSync } from "node:fs";
import {
  CookieJar, resolveProxy, installProxy, jarFetch, absUrl, batchUrl, batchBody, googleBatch,
} from "../src/httpJar.js";
import { extractBotguardPack, extractWizContext } from "../src/botguardMint.js";
import { createFingerprintEnv, OPENAUTH, RPC } from "../src/env.js";
import { assertMiAcceptsToken, buildMi613eParams } from "../src/protocolLoginZero.js";
import { parseAccounts } from "../src/accountParser.js";

const SCRATCH =
  "C:/Users/93715/AppData/Local/Temp/grok-goal-67a1457cd9bc/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
installProxy(resolveProxy());

async function session() {
  const jar = new CookieJar();
  const authUrl = OPENAUTH.authorizeBase + "cp" + Math.random().toString(36).slice(2);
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
    cookie: jar.header(pageUrl),
  };
}

async function mi(jar, wiz, pageUrl, token) {
  const miParams = buildMi613eParams({ email: acc.email, bgToken: token, wiz });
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
  return { status: miRes.status, ...assertMiAcceptsToken(await miRes.text()) };
}

async function mintWithPatch(name, patchFn) {
  const s = await session();
  const { window: w } = await createFingerprintEnv({ url: s.pageUrl });
  for (const part of (s.cookie || "").split(";")) {
    const t = part.trim();
    if (t) try { w.document.cookie = t + "; path=/"; } catch {}
  }

  const counts = { DateNow: 0, perfNow: 0, DateCtor: 0 };

  // Always instrument Date.now at host level AND window
  const wrapDate = () => {
    const OD = w.Date.now.bind(w.Date);
    const orig = w.Date;
    function D(...a) {
      counts.DateCtor++;
      if (new.target) return Reflect.construct(orig, a, new.target);
      return orig(...a);
    }
    D.now = function now() {
      counts.DateNow++;
      return OD();
    };
    D.parse = orig.parse;
    D.UTC = orig.UTC;
    D.prototype = orig.prototype;
    Object.setPrototypeOf(D, orig);
    w.Date = D;
    // also host if shared
    try {
      const HD = Date.now;
      Date.now = function now() {
        counts.DateNow++;
        return HD();
      };
    } catch {}
  };

  wrapDate();
  w.eval(s.pack.interpreter);

  // Patch AFTER interpreter so BG's internal refs to performance.now still go through our property
  if (patchFn) patchFn(w, counts);

  const el = w.document.createElement("input");
  el.id = "identifierId";
  el.type = "text";
  w.document.body.appendChild(el);
  el.value = acc.email;
  el.setAttribute("data-initial-value", acc.email);

  counts.DateNow = 0;
  counts.perfNow = 0;
  counts.DateCtor = 0;

  const token = await new Promise((resolve) => {
    const t = setTimeout(() => resolve(null), 18000);
    let snap = null;
    try {
      w.botguard.a(
        s.pack.program,
        (x) => {
          if (typeof x === "function") snap = x;
        },
        true,
        undefined,
        () => {},
        [[], []],
        "",
        false,
        [() => {}, () => {}, () => {}, () => {}]
      );
    } catch (e) {
      clearTimeout(t);
      return resolve({ err: e.message });
    }
    setTimeout(() => {
      if (typeof snap === "function") {
        snap((tok) => {
          clearTimeout(t);
          resolve(tok);
        }, [null, null, null, null]);
      } else {
        clearTimeout(t);
        resolve(null);
      }
    }, 4500);
  });

  const bang =
    typeof token === "string" && token.startsWith("!") && token.length > 800;
  let accept = { TL: false, uicd: null };
  if (bang) accept = await mi(s.jar, s.wiz, s.pageUrl, token);

  return {
    name,
    counts,
    bang,
    tokenLen: bang ? token.length : 0,
    err: token?.err,
    ...accept,
  };
}

const results = [];

// 1 baseline
results.push(
  await mintWithPatch("baseline", (w, counts) => {
    const pn = w.performance.now.bind(w.performance);
    w.performance.now = function now() {
      counts.perfNow++;
      return pn();
    };
  })
);

// 2 performance.now redirects to Date.now delta (integer ms) — still property access
results.push(
  await mintWithPatch("perf_via_date_ms", (w, counts) => {
    const t0 = w.Date.now();
    w.performance.now = function now() {
      counts.perfNow++;
      // Call Date.now so chrome-like clock source is used
      return w.Date.now() - t0;
    };
  })
);

// 3 Make performance.now a getter that uses Date — and mark native later
results.push(
  await mintWithPatch("perf_getter_date", (w, counts) => {
    const t0 = Date.now();
    Object.defineProperty(w.performance, "now", {
      configurable: true,
      enumerable: true,
      writable: true,
      value: function now() {
        counts.perfNow++;
        counts.DateNow++; // attribute to Date path
        return Date.now() - t0;
      },
    });
  })
);

// 4 Delete performance entirely after eval — may throw mid-mint or use Date
results.push(
  await mintWithPatch("delete_performance_after_eval", (w, counts) => {
    try {
      delete w.performance;
    } catch {
      w.performance = undefined;
    }
  })
);

// 5 Replace Performance prototype now if exists
results.push(
  await mintWithPatch("proto_perf_date", (w, counts) => {
    const t0 = Date.now();
    const Perf = w.Performance || (w.performance && w.performance.constructor);
    if (Perf?.prototype) {
      Object.defineProperty(Perf.prototype, "now", {
        configurable: true,
        enumerable: true,
        value: function now() {
          counts.perfNow++;
          return Date.now() - t0;
        },
      });
    }
    w.performance.now = function now() {
      counts.perfNow++;
      return Date.now() - t0;
    };
  })
);

writeFileSync(SCRATCH + "/clock_force_date.json", JSON.stringify(results, null, 2));
console.log(JSON.stringify(results, null, 2));

// If any TL, write mint-accept
const win = results.find((r) => r.TL);
if (win) {
  writeFileSync(
    SCRATCH + "/mint-accept.json",
    JSON.stringify(
      {
        engine: "jsdom",
        bang: true,
        tokenLen: win.tokenLen,
        TL: true,
        uicd: win.uicd,
        firstAuth: win.firstAuth,
        pwd: win.pwd,
        tlValue: win.tlValue,
        via: win.name,
        ts: Date.now(),
      },
      null,
      2
    )
  );
}
process.exit(win ? 0 : 1);
