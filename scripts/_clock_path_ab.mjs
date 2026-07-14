/**
 * Force jsdom BotGuard onto Date.now path (like Chrome) by removing/poisoning
 * performance.now, then mint + MI.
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

async function runVariant(name, patch) {
  const jar = new CookieJar();
  const authUrl = OPENAUTH.authorizeBase + "pv" + Math.random().toString(36).slice(2);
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
  const wiz = extractWizContext(html, pageUrl);
  const pack = extractBotguardPack(html);
  const cookie = jar.header(pageUrl);

  const { window: w } = await createFingerprintEnv({ url: pageUrl });
  for (const part of (cookie || "").split(";")) {
    const t = part.trim();
    if (t) try { w.document.cookie = t + "; path=/"; } catch {}
  }

  const counts = { DateNow: 0, perfNow: 0 };
  patch(w, counts);

  w.eval(pack.interpreter);
  const el = w.document.createElement("input");
  el.id = "identifierId";
  el.type = "text";
  w.document.body.appendChild(el);
  el.value = acc.email;
  el.setAttribute("data-initial-value", acc.email);

  counts.DateNow = 0;
  counts.perfNow = 0;

  const token = await new Promise((resolve) => {
    const t = setTimeout(() => resolve(null), 18000);
    let snap = null;
    try {
      w.botguard.a(
        pack.program,
        (s) => { if (typeof s === "function") snap = s; },
        true, undefined, () => {}, [[], []], "", false,
        [() => {}, () => {}, () => {}, () => {}]
      );
    } catch (e) {
      clearTimeout(t);
      return resolve({ err: e.message });
    }
    setTimeout(() => {
      if (typeof snap === "function") {
        snap((tok) => { clearTimeout(t); resolve(tok); }, [null, null, null, null]);
      } else { clearTimeout(t); resolve(null); }
    }, 4500);
  });

  const bang = !!(token && typeof token === "string" && token.startsWith("!") && token.length > 800);
  let accept = { TL: false, uicd: null };
  if (bang) {
    const miParams = buildMi613eParams({ email: acc.email, bgToken: token, wiz });
    const miUrl = batchUrl({
      rpcids: RPC.email, sourcePath: RPC.sourceIdentifier,
      fSid: wiz.fSid, bl: wiz.bl, dsh: wiz.dsh, hl: "zh-CN",
    });
    const miBody = batchBody(RPC.email, miParams, wiz.at);
    const miRes = await googleBatch(jar, {
      url: miUrl, dsh: wiz.dsh, body: miBody, referer: pageUrl,
    });
    accept = assertMiAcceptsToken(await miRes.text());
  }
  return {
    name,
    counts,
    bang,
    tokenLen: typeof token === "string" ? token.length : 0,
    err: token?.err,
    ...accept,
  };
}

const variants = [];

// A) baseline
variants.push(
  await runVariant("baseline", (w, counts) => {
    const OD = w.Date.now;
    w.Date.now = function () { counts.DateNow++; return OD(); };
    const pn = w.performance.now.bind(w.performance);
    w.performance.now = function () { counts.perfNow++; return pn(); };
  })
);

// B) performance.now deleted — force Date path
variants.push(
  await runVariant("no_perf_now", (w, counts) => {
    const OD = w.Date.now;
    w.Date.now = function () { counts.DateNow++; return OD(); };
    try { delete w.performance.now; } catch {}
    try {
      Object.defineProperty(w.performance, "now", {
        configurable: true,
        get() {
          counts.perfNow++;
          throw new TypeError("Illegal invocation");
        },
      });
    } catch {
      w.performance.now = undefined;
    }
  })
);

// C) performance.now aliases Date.now delta (integer ms like Date)
variants.push(
  await runVariant("perf_equals_date", (w, counts) => {
    const OD = w.Date.now;
    const t0 = OD();
    w.Date.now = function () { counts.DateNow++; return OD(); };
    w.performance.now = function () {
      counts.perfNow++;
      return OD() - t0; // integer ms, no fraction
    };
  })
);

// D) performance missing entirely
variants.push(
  await runVariant("no_performance", (w, counts) => {
    const OD = w.Date.now;
    w.Date.now = function () { counts.DateNow++; return OD(); };
    try { delete w.performance; } catch { w.performance = undefined; }
  })
);

writeFileSync(SCRATCH + "/clock_path_ab.json", JSON.stringify(variants, null, 2));
console.log(JSON.stringify(variants, null, 2));
const any = variants.find((v) => v.TL);
process.exit(any ? 0 : 1);
