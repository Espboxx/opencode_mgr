/**
 * A/B: rewrite setTimeout(0) → N ms during mint; measure iframeN + MI TL.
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

async function run(delaySt0) {
  const jar = new CookieJar();
  const auth =
    OPENAUTH.authorizeBase + "st" + Math.random().toString(36).slice(2);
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

  let st0 = 0;
  let iframeN = 0;
  const oST = w.setTimeout.bind(w);
  w.setTimeout = function (cb, ms, ...rest) {
    if (ms === 0 || ms === undefined) {
      st0++;
      if (delaySt0) return oST(cb, delaySt0, ...rest);
    }
    return oST(cb, ms, ...rest);
  };
  const oce = w.document.createElement.bind(w.document);
  w.document.createElement = function (tag, ...rest) {
    const el = oce(tag, ...rest);
    if (String(tag).toLowerCase() === "iframe") iframeN++;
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
    delaySt0,
    st0,
    iframeN,
    bang: !!tok?.startsWith("!"),
    AAAA: !!tok?.includes("AAAA"),
    len: tok?.length,
    TL: mi?.TL,
    uicd: mi?.uicd,
    prefix: pack.program.slice(0, 4),
  };
}

const rows = [];
for (const d of [0, 1, 16, 50]) {
  rows.push(await run(d));
  console.log(JSON.stringify(rows[rows.length - 1]));
}
writeFileSync(S + "/st0_delay_ab.json", JSON.stringify(rows, null, 2));
console.log(JSON.stringify({ rows }, null, 2));
const tl = rows.filter((r) => r.TL).length;
if (tl) {
  writeFileSync(
    S + "/mint-accept.json",
    JSON.stringify(
      {
        engine: "jsdom",
        TL: true,
        via: "st0_delay_ab",
        rows,
        ts: Date.now(),
      },
      null,
      2
    )
  );
}
process.exit(tl ? 0 : 3);
