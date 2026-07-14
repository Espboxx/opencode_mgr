/**
 * AOa/EOa only + outer 1898 path (createFingerprintEnv, set-email, snap 6s).
 * Prefer small r52; MI each. No gstatic (stable). N sessions.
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
  WINDOW_METRICS,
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
const N = Number(process.env.AOA_N || 8);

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
      };
  }
  return { hasAAAA: tok?.includes("AAAA"), len: tok?.length };
}

function listAoa(html) {
  const out = [];
  for (const key of ["ds:4", "ds:3", "ds:2", "ds:1"]) {
    const marker = "key: '" + key + "'";
    let idx = 0;
    while (true) {
      const start = html.indexOf(marker, idx);
      if (start < 0) break;
      const chunk = html.slice(start, start + 300000);
      const dataStart = chunk.indexOf("data:");
      if (dataStart < 0) {
        idx = start + 5;
        continue;
      }
      const dataPart = chunk.slice(dataStart + 5);
      const end = dataPart.indexOf(", sideChannel");
      if (end <= 0) {
        idx = start + 5;
        continue;
      }
      try {
        const data = Function("return (" + dataPart.slice(0, end) + ")")();
        const walk = (node) => {
          if (!node) return;
          if (Array.isArray(node)) {
            if (node[0] === "bfkj") {
              const interpreter = node[1]?.[5];
              const program = node[4];
              if (
                typeof interpreter === "string" &&
                typeof program === "string" &&
                program.length > 500 &&
                (program.startsWith("AOa") || program.startsWith("EOa"))
              ) {
                out.push({
                  key,
                  prefix: program.slice(0, 4),
                  programLen: program.length,
                  interpreter,
                  program,
                });
              }
            }
            for (const c of node) walk(c);
          }
        };
        walk(data);
      } catch {
        /* next */
      }
      idx = start + 5;
    }
  }
  out.sort((a, b) => {
    const pr = (p) => (p.startsWith("AOa") ? 2 : 1);
    return pr(b.prefix) - pr(a.prefix) || b.programLen - a.programLen;
  });
  return out;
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

const rows = [];
for (let i = 0; i < N; i++) {
  try {
    const jar = new CookieJar();
    const authUrl =
      OPENAUTH.authorizeBase + "ao" + i + Math.random().toString(36).slice(2);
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
    const aoa = listAoa(html);
    const pack = aoa[0] || (() => {
      const p = extractBotguardPack(html);
      return {
        prefix: p.program.slice(0, 4),
        programLen: p.program.length,
        interpreter: p.interpreter,
        program: p.program,
        key: "chosen",
      };
    })();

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

    w.eval(pack.interpreter);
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
      const t = setTimeout(() => resolve(null), 18000);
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
      }, 6000);
    });

    const accept = await mi(jar, tok, wiz, pageUrl);
    const row = {
      i,
      prefix: pack.prefix,
      programLen: pack.programLen,
      outer: [w.outerWidth, w.outerHeight],
      WINDOW_METRICS,
      keys: bg ? Object.keys(bg) : null,
      bang: !!tok?.startsWith("!"),
      r52: r52(tok),
      mi: accept,
      len: tok?.length,
      head: tok?.slice?.(0, 40),
    };
    rows.push(row);
    console.log(
      JSON.stringify({
        i,
        prefix: row.prefix,
        TL: row.mi?.TL,
        AAAA: row.r52?.hasAAAA,
        next: row.r52?.next,
        outer: row.outer,
        keys: row.keys,
      })
    );
    if (row.mi?.TL) {
      writeFileSync(
        S + "/mint-accept.json",
        JSON.stringify(
          {
            engine: "jsdom",
            bang: true,
            tokenLen: row.len,
            hasAAAA: row.r52?.hasAAAA,
            programPrefix: row.prefix,
            loadVia: "interpreter",
            r52: row.r52,
            ...row.mi,
            via: "aoa_outer_mint#" + i,
            outer: row.outer,
            keys: row.keys,
            ts: Date.now(),
          },
          null,
          2
        )
      );
      break;
    }
  } catch (e) {
    rows.push({ i, err: e.message });
    console.log("err", i, e.message);
  }
}

const tl = rows.filter((r) => r.mi?.TL).length;
const small = rows.filter((r) => r.r52?.hasAAAA && (r.r52?.next || 999) < 80);
if (!tl) {
  const best =
    small[small.length - 1] || rows.filter((r) => r.bang).pop();
  writeFileSync(
    S + "/mint-accept.json",
    JSON.stringify(
      {
        engine: "jsdom",
        bang: !!best?.bang,
        tokenLen: best?.len,
        hasAAAA: best?.r52?.hasAAAA,
        programPrefix: best?.prefix,
        loadVia: "interpreter",
        r52: best?.r52,
        ...best?.mi,
        miStatus: best?.mi?.status,
        via: "aoa_outer_mint_0of" + rows.length,
        smallR52Count: small.length,
        outer: WINDOW_METRICS,
        onceTLFile: "mint-accept-once-TL-true.json",
        ts: Date.now(),
      },
      null,
      2
    )
  );
}
writeFileSync(
  S + "/aoa_outer_mint.json",
  JSON.stringify({ tl, N: rows.length, smallR52: small.length, rows }, null, 2)
);
console.log(
  JSON.stringify({ tl, N: rows.length, smallR52: small.length }, null, 2)
);
process.exit(tl ? 0 : 3);
