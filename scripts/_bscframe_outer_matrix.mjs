/**
 * After bscframe load ship: matrix outer variants + iframe readyState inventory.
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

function r52(tok) {
  if (!tok?.startsWith("!")) return null;
  let b = tok.slice(1).replace(/-/g, "+").replace(/_/g, "/");
  while (b.length % 4) b += "=";
  const buf = Buffer.from(b, "base64");
  for (let i = 85; i < 130 && i < buf.length - 8; i++) {
    if (buf[i] === 0x52)
      return {
        at: i,
        prev: buf.readUInt32BE(i - 4),
        next: buf.readUInt32BE(i + 1),
        hasAAAA: tok.includes("AAAA"),
        len: tok.length,
        bodyHex: buf
          .subarray(i + 5, Math.min(i + 45, buf.length))
          .toString("hex"),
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

async function open() {
  const jar = new CookieJar();
  const authUrl =
    OPENAUTH.authorizeBase + "bm" + Math.random().toString(36).slice(2);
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
    wiz: extractWizContext(html, pageUrl),
    pack: extractBotguardPack(html),
  };
}

async function mint(sess, outer) {
  const shell = sess.html.replace(
    /<script\b([^>]*)\bsrc\s*=\s*(["'])([^"']*)\2([^>]*)>\s*<\/script>/gi,
    (full, pre, q, src, post) => {
      const attrs = String(pre) + String(post);
      if (/\bid\s*=\s*["']base-js["']/i.test(attrs)) return full;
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
      } catch {}
  }
  Object.defineProperty(w, "outerWidth", {
    configurable: true,
    get: () => outer[0],
  });
  Object.defineProperty(w, "outerHeight", {
    configurable: true,
    get: () => outer[1],
  });
  Object.defineProperty(w, "innerWidth", {
    configurable: true,
    get: () => outer[2],
  });
  Object.defineProperty(w, "innerHeight", {
    configurable: true,
    get: () => outer[3],
  });
  try {
    Object.defineProperty(w.screen, "availHeight", {
      configurable: true,
      get: () => 1440,
    });
  } catch {}

  w.eval(sess.pack.interpreter);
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
  const tok = await new Promise((resolve) => {
    const t = setTimeout(() => resolve(null), 16000);
    let snap = null;
    try {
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
  await new Promise((r) => setTimeout(r, 50));
  const iframes = [...w.document.querySelectorAll("iframe")].map((f) => ({
    src: String(f.src || "").slice(0, 80),
    rs: (() => {
      try {
        return f.contentWindow.document.readyState;
      } catch (e) {
        return e.message;
      }
    })(),
    href: (() => {
      try {
        return String(f.contentWindow.location.href).slice(0, 80);
      } catch (e) {
        return e.message;
      }
    })(),
  }));
  const accept = await mi(sess.jar, tok, sess.wiz, sess.pageUrl);
  return {
    outer,
    bang: !!tok?.startsWith("!"),
    r52: r52(tok),
    mi: accept,
    iframes,
    keys: bg ? Object.keys(bg) : null,
  };
}

const sess = await open();
const rows = [];
for (const o of [
  [1540, 1054, 1525, 904],
  [1898, 1058, 1525, 904],
  [1898, 2058, 1525, 904],
]) {
  const row = await mint(sess, o);
  rows.push(row);
  console.log(
    JSON.stringify({
      outer: o,
      TL: row.mi?.TL,
      uicd: row.mi?.uicd,
      next: row.r52?.next,
      AAAA: row.r52?.hasAAAA,
      bang: row.bang,
      iframes: row.iframes,
    })
  );
}

writeFileSync(S + "/bscframe_outer_matrix.json", JSON.stringify(rows, null, 2));
const tl = rows.find((r) => r.mi?.TL);
if (tl) {
  writeFileSync(
    S + "/mint-accept.json",
    JSON.stringify(
      {
        engine: "jsdom",
        bang: true,
        ...tl.mi,
        r52: tl.r52,
        via: "bscframe_outer_matrix",
        outer: tl.outer,
        ts: Date.now(),
      },
      null,
      2
    )
  );
}
process.exit(tl ? 0 : 3);
