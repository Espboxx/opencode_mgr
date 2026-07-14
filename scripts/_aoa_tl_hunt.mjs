/**
 * Hunt TL with AOa-only programs + conditions from lucky manual_gstatic hit:
 * - set email (no char typing)
 * - snap 6000ms
 * - optional failed gstatic attempt first
 * - prefer AOa pack ranking
 * Fresh session each trial.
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
  extractAccountsSignInUiScriptUrl,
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
import { fetch as ufetch, getGlobalDispatcher } from "undici";

const S =
  "C:/Users/93715/AppData/Local/Temp/grok-goal-01f64fa3363a/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
installProxy(resolveProxy());
const N = Number(process.env.TL_HUNT_N || 8);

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

function listAoaPrograms(html) {
  const out = [];
  for (const key of ["ds:4", "ds:3", "ds:2", "ds:1", "ds:5", "ds:0"]) {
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
              const globalName = node[5] || "botguard";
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
                  globalName,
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

async function trial(i) {
  const jar = new CookieJar();
  const authUrl =
    OPENAUTH.authorizeBase + "ht" + i + Math.random().toString(36).slice(2);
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
  const aoa = listAoaPrograms(html);
  const pack = aoa[0] || (() => {
    const p = extractBotguardPack(html);
    return {
      key: "chosen",
      prefix: p.program.slice(0, 4),
      programLen: p.program.length,
      interpreter: p.interpreter,
      program: p.program,
      globalName: p.globalName || "botguard",
    };
  })();
  const gstaticUrl = extractAccountsSignInUiScriptUrl(html);

  const shell = html.replace(
    /<script\b([^>]*)\bsrc\s*=\s*(["'])[^"']*\2([^>]*)>\s*<\/script>/gi,
    ""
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

  // Lucky path attempted gstatic then fell back (err ib)
  let loadVia = "none";
  let gstaticErr = null;
  if (gstaticUrl) {
    try {
      const res = await ufetch(gstaticUrl, {
        headers: {
          "User-Agent": CHROME_UA,
          Accept: "*/*",
          Referer: pageUrl,
          Cookie: jar.header(pageUrl) || "",
        },
        dispatcher: getGlobalDispatcher(),
      });
      const bundle = await res.text();
      try {
        w.eval(bundle);
        loadVia = "gstatic";
      } catch (e) {
        gstaticErr = String(e.message || e).slice(0, 80);
        loadVia = "gstatic_fail";
      }
    } catch (e) {
      gstaticErr = "fetch:" + e.message;
      loadVia = "gstatic_fetch_fail";
    }
  }
  if (!w.botguard?.a) {
    w.eval(pack.interpreter);
    loadVia =
      loadVia.startsWith("gstatic") ? loadVia + "+interpreter" : "interpreter";
  }
  const bg = w.botguard;
  const keys = bg ? Object.keys(bg) : null;

  let el = w.document.querySelector("#identifierId");
  if (!el) {
    el = w.document.createElement("input");
    el.id = "identifierId";
    el.type = "text";
    w.document.body.appendChild(el);
  }
  // set-value only (lucky path did not type)
  el.value = acc.email;
  el.setAttribute("data-initial-value", acc.email);

  // lucky path had no f on keys — only call f if present
  if (typeof bg?.f === "function") {
    try {
      bg.f(() => {});
    } catch {}
  }

  const emptyFns = [() => {}, () => {}, () => {}, () => {}];
  const tok = await new Promise((resolve) => {
    const t = setTimeout(() => resolve(null), 20000);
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
  return {
    i,
    prefix: pack.prefix,
    programLen: pack.programLen,
    key: pack.key,
    loadVia,
    gstaticErr,
    keys,
    bang: !!tok?.startsWith("!"),
    r52: r52(tok),
    mi: accept,
    len: tok?.length,
    head: tok?.slice?.(0, 40),
  };
}

const results = [];
for (let i = 0; i < N; i++) {
  try {
    const row = await trial(i);
    results.push(row);
    console.log(
      JSON.stringify({
        i,
        prefix: row.prefix,
        bang: row.bang,
        TL: row.mi?.TL,
        uicd: row.mi?.uicd,
        r52: row.r52,
        keys: row.keys,
        loadVia: row.loadVia,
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
            ...row.mi,
            r52: row.r52,
            via: "aoa_tl_hunt:" + i,
            loadVia: row.loadVia,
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
    results.push({ i, err: e.message });
    console.log("err", i, e.message);
  }
}

const out = {
  N,
  tlCount: results.filter((r) => r.mi?.TL).length,
  bangCount: results.filter((r) => r.bang).length,
  results,
};
writeFileSync(S + "/aoa_tl_hunt.json", JSON.stringify(out, null, 2));
// if no TL, write honest latest
if (!results.some((r) => r.mi?.TL)) {
  const last = results.filter((r) => r.bang).pop();
  if (last) {
    writeFileSync(
      S + "/mint-accept.json",
      JSON.stringify(
        {
          engine: "jsdom",
          bang: true,
          tokenLen: last.len,
          hasAAAA: last.r52?.hasAAAA,
          programPrefix: last.prefix,
          ...last.mi,
          r52: last.r52,
          via: "aoa_tl_hunt_no_tl",
          huntN: N,
          ts: Date.now(),
        },
        null,
        2
      )
    );
  }
}
console.log(JSON.stringify({ tlCount: out.tlCount, bangCount: out.bangCount, N }, null, 2));
process.exit(out.tlCount ? 0 : 3);
