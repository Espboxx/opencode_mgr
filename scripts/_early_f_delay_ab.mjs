/**
 * A/B delay from push.15 → bg.f. Chrome n has 15 with ~140ms stamp;
 * f.W delivers full n. Measure bodyLen / MI.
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
installProxy(resolveProxy());
process.env.OPENCODE_BSC_BLANK_FAIL = "0";
process.env.OPENCODE_MINT_LAYOUT_EMIT = "0";

function r52(tok) {
  if (!tok?.startsWith("!")) return null;
  let b = tok.slice(1).replace(/-/g, "+").replace(/_/g, "/");
  while (b.length % 4) b += "=";
  const buf = Buffer.from(b, "base64");
  for (let i = 85; i < 140 && i < buf.length - 8; i++) {
    if (buf[i] !== 0x52) continue;
    const next = buf.readUInt32BE(i + 1);
    if (next <= 0 || next > 4000) continue;
    const p = buf.subarray(i + 5, Math.min(i + 5 + next, buf.length));
    return {
      prev: buf.readUInt32BE(i - 4),
      next,
      AAAA: tok.includes("AAAA"),
      len: tok.length,
      bodyLen: Math.max(0, p.length - 6),
      body: p.subarray(6).toString("hex"),
      marker: p.subarray(0, 6).toString("hex"),
    };
  }
  return null;
}

async function mi(jar, tok, wiz, pageUrl) {
  if (!tok?.startsWith("!")) return { err: "no" };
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
  return assertMiAcceptsToken(await res.text());
}

async function session() {
  const jar = new CookieJar();
  const auth =
    OPENAUTH.authorizeBase + "df" + Math.random().toString(36).slice(2);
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
  return {
    jar,
    html,
    pageUrl,
    pack: extractBotguardPack(html),
    wiz: extractWizContext(html, pageUrl),
  };
}

async function mintDelay(delayMs, snapMs) {
  const sess = await session();
  const shell = sess.html.replace(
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
    url: sess.pageUrl,
    html: shell,
    userAgent: CHROME_UA,
  });
  for (const part of (sess.jar.header(sess.pageUrl) || "").split(";")) {
    const t = part.trim();
    if (t)
      try {
        w.document.cookie = t + "; path=/";
      } catch {
        /* ignore */
      }
  }
  w.eval(sess.pack.interpreter);
  const bg = w.botguard;
  const el = w.document.querySelector("#identifierId");
  if (el) {
    el.value = acc.email;
    el.setAttribute("data-initial-value", acc.email);
  }
  let fCalled = false;
  let nSample = null;
  let t15 = null;
  const t0 = Date.now();
  const callF = () => {
    if (fCalled || typeof bg.f !== "function") return;
    try {
      if (!bg.f.__h) {
        const of = bg.f.bind(bg);
        bg.f = function (...a) {
          if (typeof a[0] === "function") {
            const W = a[0];
            a[0] = function (q, n, ...r) {
              if (Array.isArray(n)) nSample = n.slice(0, 8);
              return W(q, n, ...r);
            };
          }
          return of(...a);
        };
        bg.f.__h = true;
      }
      bg.f(() => {});
      fCalled = true;
    } catch {
      /* ignore */
    }
  };
  const ap = w.Array.prototype.push;
  w.Array.prototype.push = function (...args) {
    const r = ap.apply(this, args);
    if (args[0] === 15) {
      t15 = Date.now() - t0;
      setTimeout(callF, delayMs);
    }
    return r;
  };
  const empty = [() => {}, () => {}, () => {}, () => {}];
  const tok = await new Promise((resolve) => {
    const t = setTimeout(() => resolve(null), 14000);
    let snap = null;
    bg.a(
      sess.pack.program,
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
    }, snapMs);
  });
  const accept = await mi(sess.jar, tok, sess.wiz, sess.pageUrl);
  return {
    delayMs,
    snapMs,
    fCalled,
    t15,
    nSample,
    r52: r52(tok),
    TL: accept.TL,
    uicd: accept.uicd,
    prefix: sess.pack.program.slice(0, 4),
  };
}

const rows = [];
const combos = [
  [0, 1200],
  [40, 1200],
  [100, 1200],
  [140, 1500],
  [200, 1500],
  [0, 5500],
  [140, 5500],
];
for (const [d, s] of combos) {
  try {
    const row = await mintDelay(d, s);
    rows.push(row);
    console.log(
      JSON.stringify({
        delayMs: row.delayMs,
        snapMs: row.snapMs,
        fCalled: row.fCalled,
        t15: row.t15,
        nSample: row.nSample,
        prev: row.r52?.prev,
        next: row.r52?.next,
        bodyLen: row.r52?.bodyLen,
        AAAA: row.r52?.AAAA,
        TL: row.TL,
      })
    );
    if (row.TL) {
      writeFileSync(
        S + "/mint-accept.json",
        JSON.stringify(
          {
            engine: "jsdom",
            TL: true,
            via: "early_f_delay_ab",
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
    rows.push({ delayMs: d, snapMs: s, err: String(e.message || e) });
    console.log(JSON.stringify(rows[rows.length - 1]));
  }
}
writeFileSync(S + "/early_f_delay_ab.json", JSON.stringify(rows, null, 2));
process.exit(rows.some((r) => r.TL) ? 0 : 3);
