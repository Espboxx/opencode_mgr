/**
 * A/B outerWidth/outerHeight during mint; r52 size + MI.
 * Uses createFingerprintEnv then overrides outer metrics before interpreter.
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
  "C:/Users/93715/AppData/Local/Temp/grok-goal-01f64fa3363a/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
installProxy(resolveProxy());

function r52(tok) {
  if (!tok?.startsWith("!")) return null;
  let b = tok.slice(1).replace(/-/g, "+").replace(/_/g, "/");
  while (b.length % 4) b += "=";
  const buf = Buffer.from(b, "base64");
  for (let i = 80; i < 140 && i < buf.length - 8; i++) {
    if (buf[i] === 0x52)
      return {
        at: i,
        prev: buf.readUInt32BE(i - 4),
        next: buf.readUInt32BE(i + 1),
        hasAAAA: tok.includes("AAAA"),
        len: tok.length,
      };
  }
  return { hasAAAA: tok?.includes("AAAA"), len: tok?.length };
}

async function session() {
  const jar = new CookieJar();
  const authUrl =
    OPENAUTH.authorizeBase + "oa" + Math.random().toString(36).slice(2);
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

async function mintWithOuter(sess, outer) {
  const shell = sess.html.replace(
    /<script\b([^>]*)\bsrc\s*=\s*(["'])[^"']*\2([^>]*)>\s*<\/script>/gi,
    ""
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
  // override outer after fingerprint
  try {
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
      get: () => outer[2] ?? 1525,
    });
    Object.defineProperty(w, "innerHeight", {
      configurable: true,
      get: () => outer[3] ?? 904,
    });
  } catch {}

  const el =
    w.document.querySelector("#identifierId") ||
    w.document.createElement("input");
  if (!el.id) {
    el.id = "identifierId";
    w.document.body.appendChild(el);
  }
  el.value = acc.email;
  el.setAttribute("data-initial-value", acc.email);
  w.eval(sess.pack.interpreter);
  const bg = w.botguard;
  const emptyFns = [() => {}, () => {}, () => {}, () => {}];
  if (typeof bg?.f === "function") {
    try {
      bg.f(() => {});
    } catch {}
  }
  const tok = await new Promise((resolve) => {
    const t = setTimeout(() => resolve(null), 18000);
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
      emptyFns
    );
    try {
      if (typeof bg.f === "function") bg.f(() => {});
    } catch {}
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
    }, 4500);
  });

  let mi = null;
  if (tok?.startsWith("!")) {
    const p = buildMi613eParams({
      email: acc.email,
      bgToken: tok,
      wiz: sess.wiz,
    });
    const url = batchUrl({
      rpcids: RPC.email,
      sourcePath: RPC.sourceIdentifier,
      fSid: sess.wiz.fSid,
      bl: sess.wiz.bl,
      dsh: sess.wiz.dsh,
      hl: "zh-CN",
    });
    const body = batchBody(RPC.email, p, sess.wiz.at);
    const res = await googleBatch(sess.jar, {
      url,
      dsh: sess.wiz.dsh,
      body,
      referer: sess.pageUrl,
    });
    mi = {
      status: res.status,
      ...assertMiAcceptsToken(await res.text()),
    };
  }
  return {
    outer,
    surface: [w.outerWidth, w.outerHeight, w.innerWidth, w.innerHeight],
    r52: r52(tok),
    mi,
    keys: bg ? Object.keys(bg) : null,
    head: tok?.slice?.(0, 40),
  };
}

const sess = await session();
const variants = [];
for (const outer of [
  [1540, 1054, 1525, 904],
  [1898, 1058, 1525, 904],
  [1898, 2058, 1525, 904],
  [1539, 1054, 1524, 904],
]) {
  variants.push(await mintWithOuter(sess, outer));
}

const out = {
  programPrefix: sess.pack.program.slice(0, 4),
  programLen: sess.pack.program.length,
  variants,
};
writeFileSync(S + "/mint_outer_ab.json", JSON.stringify(out, null, 2));
const win = variants.find((v) => v.mi?.TL);
if (win) {
  writeFileSync(
    S + "/mint-accept.json",
    JSON.stringify(
      {
        engine: "jsdom",
        bang: true,
        ...win.mi,
        r52: win.r52,
        outer: win.outer,
        via: "mint_outer_ab",
        ts: Date.now(),
      },
      null,
      2
    )
  );
}
console.log(JSON.stringify(out, null, 2));
process.exit(win ? 0 : 3);
