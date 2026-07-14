/**
 * A/B: after first bscframe, block additional createElement('iframe') until late
 * phase (or entirely). Measure r52 next + MI TL.
 * Research only — if TL, port minimal fix to env/mint.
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

const S =
  process.env.OPENCODE_SCRATCH ||
  "C:/Users/93715/AppData/Local/Temp/grok-goal-449fced5b757/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
process.env.OPENCODE_BSC_BLANK_FAIL = "0";
process.env.OPENCODE_MINT_CALL_F = "0";
installProxy(resolveProxy());

function r52(tok) {
  if (!tok?.startsWith("!")) return null;
  let b = tok.slice(1).replace(/-/g, "+").replace(/_/g, "/");
  while (b.length % 4) b += "=";
  const buf = Buffer.from(b, "base64");
  for (let i = 85; i < 130 && i < buf.length - 8; i++) {
    if (buf[i] === 0x52) {
      return {
        prev: buf.readUInt32BE(i - 4),
        next: buf.readUInt32BE(i + 1),
        hasAAAA: tok.includes("AAAA"),
        len: tok.length,
        bodyHex: buf.subarray(i + 5, i + 5 + 24).toString("hex"),
      };
    }
  }
  return { hasAAAA: tok?.includes("AAAA"), len: tok?.length };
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

async function run(mode) {
  const jar = new CookieJar();
  const auth =
    OPENAUTH.authorizeBase + "bmi" + Math.random().toString(36).slice(2);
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

  let iframeN = 0;
  let blocked = 0;
  let bscDone = false;
  const t0 = Date.now();
  const oce = w.document.createElement.bind(w.document);
  w.document.createElement = function (tag, ...rest) {
    const t = String(tag).toLowerCase();
    if (t === "iframe") {
      // modes:
      // baseline: allow all
      // block_mid: after first iframe, block until 2000ms
      // block_after_bsc: block all iframes after first bsc src set
      // max2: allow only 2 iframes total
      if (mode === "max2" && iframeN >= 2) {
        blocked++;
        // return a dummy detached iframe that never loads
        const el = oce(tag, ...rest);
        el.style.display = "none";
        return el;
      }
      if (mode === "block_mid" && iframeN >= 1 && Date.now() - t0 < 2000) {
        blocked++;
        const el = oce(tag, ...rest);
        // prevent append by overriding appendChild on element? harder.
        // Instead mark and remove if appended
        const obs = new w.MutationObserver(() => {
          try {
            if (el.parentNode) el.parentNode.removeChild(el);
          } catch {
            /* ignore */
          }
        });
        try {
          obs.observe(w.document.documentElement, {
            childList: true,
            subtree: true,
          });
        } catch {
          /* ignore */
        }
        setTimeout(() => obs.disconnect(), 3000);
        iframeN++;
        return el;
      }
      if (mode === "block_after_first" && iframeN >= 1) {
        blocked++;
        const el = oce(tag, ...rest);
        try {
          Object.defineProperty(el, "src", {
            configurable: true,
            set() {},
            get() {
              return "";
            },
          });
        } catch {
          /* ignore */
        }
        iframeN++;
        return el;
      }
      iframeN++;
    }
    return oce(tag, ...rest);
  };

  // also force bg.f like chrome early W delivery
  w.eval(pack.interpreter);
  const bg = w.botguard;
  const el = w.document.querySelector("#identifierId");
  if (el) {
    el.value = acc.email;
    el.setAttribute("data-initial-value", acc.email);
  }

  const empty = [() => {}, () => {}, () => {}, () => {}];
  let fCalled = false;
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
      "",
      false,
      empty
    );

    if (mode === "early_f" || mode === "early_f_max2") {
      // call f shortly after a, like chrome t=1
      setTimeout(() => {
        try {
          if (typeof bg.f === "function") {
            bg.f(() => {});
            fCalled = true;
          }
        } catch {
          /* ignore */
        }
      }, 5);
    }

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

  let miRes = null;
  if (tok?.startsWith("!")) {
    miRes = await mi(jar, tok, wiz, pageUrl);
  }
  return {
    mode,
    bang: !!tok?.startsWith("!"),
    AAAA: !!tok?.includes("AAAA"),
    len: tok?.length,
    iframeN,
    blocked,
    fCalled,
    r52: r52(tok),
    TL: miRes?.TL,
    uicd: miRes?.uicd,
    prefix: pack.program.slice(0, 4),
  };
}

const modes = [
  "baseline",
  "block_mid",
  "block_after_first",
  "max2",
  "early_f",
  "early_f_max2",
];
const rows = [];
for (const m of modes) {
  try {
    const row = await run(m);
    rows.push(row);
    console.log(JSON.stringify(row));
    if (row.TL) {
      writeFileSync(
        S + "/mint-accept.json",
        JSON.stringify(
          {
            engine: "jsdom",
            TL: true,
            uicd: false,
            via: "block_mid_iframe:" + m,
            row,
            ts: Date.now(),
          },
          null,
          2
        )
      );
      break;
    }
  } catch (e) {
    rows.push({ mode: m, err: e.message.slice(0, 200) });
    console.log("err", m, e.message.slice(0, 120));
  }
}
writeFileSync(S + "/block_mid_iframe.json", JSON.stringify(rows, null, 2));
console.log(JSON.stringify({ tl: rows.filter((r) => r.TL).length, N: rows.length }));
process.exit(rows.some((r) => r.TL) ? 0 : 3);
