/**
 * After bscframe load, snapshot child realm vs parent (chrome-like expectations).
 * Also compare whether delaying setTimeout(0) from M removes extra iframe.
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
  process.env.OPENCODE_SCRATCH ||
  "C:/Users/93715/AppData/Local/Temp/grok-goal-449fced5b757/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
process.env.OPENCODE_BSC_BLANK_FAIL = "0";
installProxy(resolveProxy());

const DELAY_ST0 = process.env.OPENCODE_DELAY_ST0 === "1";
const ST0_MS = Number(process.env.OPENCODE_ST0_MS || "1");

async function run(label, opts = {}) {
  const jar = new CookieJar();
  const authUrl =
    OPENAUTH.authorizeBase + "crp" + Math.random().toString(36).slice(2);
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
  Object.defineProperty(w, "outerWidth", {
    configurable: true,
    get: () => 1898,
  });
  Object.defineProperty(w, "outerHeight", {
    configurable: true,
    get: () => 2058,
  });

  const log = [];
  const t0 = Date.now();
  const mark = (k, v) => log.push({ t: Date.now() - t0, k, v });
  let childSnap = null;

  if (opts.delaySt0) {
    const oST = w.setTimeout.bind(w);
    w.setTimeout = function (cb, ms, ...rest) {
      if (ms === 0 || ms === undefined) {
        mark("setTimeout0→delay", { to: opts.st0Ms });
        return oST(cb, opts.st0Ms, ...rest);
      }
      return oST(cb, ms, ...rest);
    };
  }

  // snapshot child on first bsc load
  try {
    const desc = Object.getOwnPropertyDescriptor(
      w.HTMLIFrameElement.prototype,
      "src"
    );
    if (desc?.set) {
      const os = desc.set;
      Object.defineProperty(w.HTMLIFrameElement.prototype, "src", {
        configurable: true,
        enumerable: true,
        get: desc.get,
        set(v) {
          const r = os.call(this, v);
          if (/bscframe/i.test(String(v))) {
            this.addEventListener(
              "load",
              () => {
                try {
                  const cw = this.contentWindow;
                  childSnap = {
                    href: String(cw?.location?.href || "").slice(0, 80),
                    ua: String(cw?.navigator?.userAgent || "").slice(0, 80),
                    sameFn: cw?.Function === w.Function,
                    sameDate: cw?.Date === w.Date,
                    sealed: !!cw?.__fpIframeSealed,
                    webdriver: cw?.navigator?.webdriver,
                    pluginsLen: cw?.navigator?.plugins?.length,
                    readyState: cw?.document?.readyState,
                    hasChrome: typeof cw?.chrome === "object",
                    dpr: cw?.devicePixelRatio,
                  };
                  mark("childSnap", childSnap);
                } catch (e) {
                  mark("childSnap.err", e.message);
                }
              },
              true
            );
          }
          return r;
        },
      });
    }
  } catch {
    /* ignore */
  }

  let iframeN = 0;
  const oce = w.document.createElement.bind(w.document);
  w.document.createElement = function (tag, ...rest) {
    const el = oce(tag, ...rest);
    if (String(tag).toLowerCase() === "iframe") {
      mark("iframe", { n: iframeN++ });
    }
    return el;
  };

  w.eval(pack.interpreter);
  const bg = w.botguard;
  const el = w.document.querySelector("#identifierId");
  if (el) {
    el.value = acc.email;
    el.setAttribute("data-initial-value", acc.email);
  }
  const empty = [() => {}, () => {}, () => {}, () => {}];
  // Try non-empty delay as 7th arg if requested
  const delayArg = opts.aDelay !== undefined ? opts.aDelay : "";
  const tok = await new Promise((resolve) => {
    const t = setTimeout(() => resolve(null), 16000);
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
      delayArg,
      false,
      empty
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

  let mi = null;
  if (tok?.startsWith("!")) {
    const p = buildMi613eParams({
      email: acc.email,
      bgToken: tok,
      wiz,
    });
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
    mi = {
      status: res.status,
      ...assertMiAcceptsToken(await res.text()),
    };
  }

  return {
    label,
    bang: !!tok?.startsWith("!"),
    AAAA: !!tok?.includes("AAAA"),
    len: tok?.length,
    iframeN,
    childSnap,
    mi,
    delaySt0: !!opts.delaySt0,
    aDelay: delayArg,
  };
}

const rows = [];
rows.push(await run("baseline", {}));
rows.push(await run("st0_to_1", { delaySt0: true, st0Ms: 1 }));
rows.push(await run("st0_to_16", { delaySt0: true, st0Ms: 16 }));
// 7th arg as number 1 instead of ""
rows.push(await run("aDelay_1", { aDelay: 1 }));
rows.push(await run("aDelay_30000", { aDelay: 30000 }));

writeFileSync(S + "/child_realm_probe.json", JSON.stringify(rows, null, 2));
console.log(
  JSON.stringify(
    rows.map((r) => ({
      label: r.label,
      bang: r.bang,
      AAAA: r.AAAA,
      len: r.len,
      iframeN: r.iframeN,
      TL: r.mi?.TL,
      uicd: r.mi?.uicd,
      child: r.childSnap,
    })),
    null,
    2
  )
);
