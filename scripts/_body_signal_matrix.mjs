/**
 * Matrix host signals that differ chrome TL vs jsdom uicd on same program.
 * Focus: outerHeight 2058 (chrome cold), no-f, AOa program, canvas DOM presence.
 * Passive mint (no createElement wrap). MI each.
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
  "C:/Users/93715/AppData/Local/Temp/grok-goal-01f64fa3363a/implementer";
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
        bodyHex: buf.subarray(i + 5, Math.min(i + 37, buf.length)).toString("hex"),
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
                program.length > 500
              ) {
                const prefix = program.slice(0, 3);
                const rank =
                  prefix === "AOa"
                    ? 100
                    : prefix === "EOa"
                      ? 95
                      : prefix === "pOa"
                        ? 90
                        : 10;
                out.push({
                  key,
                  prefix: program.slice(0, 4),
                  rank,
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
  out.sort((a, b) => b.rank - a.rank || b.programLen - a.programLen);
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

async function openSession() {
  const jar = new CookieJar();
  const authUrl =
    OPENAUTH.authorizeBase + "bs" + Math.random().toString(36).slice(2);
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
    packs: listAoa(html),
    chosen: extractBotguardPack(html),
  };
}

/**
 * @param {object} sess
 * @param {{
 *   outer: [number, number, number, number],
 *   forceAoa: boolean,
 *   stripF: boolean,
 *   preseedDom: boolean,
 *   snapMs: number,
 *   label: string,
 * }} opts
 */
async function mintVariant(sess, opts) {
  const {
    outer,
    forceAoa,
    stripF,
    preseedDom,
    snapMs,
    label,
  } = opts;

  const pack =
    forceAoa && sess.packs[0]
      ? sess.packs[0]
      : {
          prefix: sess.chosen.program.slice(0, 4),
          programLen: sess.chosen.program.length,
          interpreter: sess.chosen.interpreter,
          program: sess.chosen.program,
        };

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

  // override outer (chrome cold path_c used 1898x2058)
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
      get: () => outer[2],
    });
    Object.defineProperty(w, "innerHeight", {
      configurable: true,
      get: () => outer[3],
    });
  } catch {}

  // preseed DOM chrome creates during mint (iframe/canvas/span/a/audio/video)
  if (preseedDom) {
    for (const t of [
      "iframe",
      "iframe",
      "iframe",
      "canvas",
      "span",
      "a",
      "audio",
      "video",
    ]) {
      try {
        const el = w.document.createElement(t);
        if (t === "canvas") {
          el.width = 300;
          el.height = 150;
        }
        w.document.body.appendChild(el);
      } catch {}
    }
  }

  w.eval(pack.interpreter);
  const bg = w.botguard;
  if (stripF && bg && "f" in bg) {
    try {
      delete bg.f;
    } catch {
      try {
        bg.f = undefined;
      } catch {}
    }
  }

  let el = w.document.querySelector("#identifierId");
  if (!el) {
    el = w.document.createElement("input");
    el.id = "identifierId";
    el.type = "text";
    w.document.body.appendChild(el);
  }
  el.value = acc.email;
  el.setAttribute("data-initial-value", acc.email);

  const keys = bg ? Object.keys(bg) : null;
  const emptyFns = [() => {}, () => {}, () => {}, () => {}];
  const tok = await new Promise((resolve) => {
    const t = setTimeout(() => resolve(null), Math.max(18000, snapMs + 12000));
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
    }, snapMs);
  });

  const accept = await mi(sess.jar, tok, sess.wiz, sess.pageUrl);
  return {
    label,
    prefix: pack.prefix,
    programLen: pack.programLen,
    outer: [w.outerWidth, w.outerHeight, w.innerWidth, w.innerHeight],
    keys,
    bang: !!tok?.startsWith("!"),
    r52: r52(tok),
    mi: accept,
    len: tok?.length,
    head: tok?.slice?.(0, 40),
    stripF,
    preseedDom,
    forceAoa,
  };
}

// one session reused for matrix speed, then fresh for best
const sess = await openSession();
const matrix = [
  {
    label: "baseline_1898x1058",
    outer: [1898, 1058, 1525, 904],
    forceAoa: true,
    stripF: false,
    preseedDom: false,
    snapMs: 6000,
  },
  {
    label: "chrome_outer_2058",
    outer: [1898, 2058, 1525, 904],
    forceAoa: true,
    stripF: false,
    preseedDom: false,
    snapMs: 6000,
  },
  {
    label: "chrome_outer_no_f",
    outer: [1898, 2058, 1525, 904],
    forceAoa: true,
    stripF: true,
    preseedDom: false,
    snapMs: 6000,
  },
  {
    label: "chrome_outer_preseed",
    outer: [1898, 2058, 1525, 904],
    forceAoa: true,
    stripF: true,
    preseedDom: true,
    snapMs: 6000,
  },
  {
    label: "live_headed_1540",
    outer: [1540, 1054, 1525, 904],
    forceAoa: true,
    stripF: true,
    preseedDom: true,
    snapMs: 6000,
  },
  {
    label: "chrome_outer_long",
    outer: [1898, 2058, 1525, 904],
    forceAoa: true,
    stripF: true,
    preseedDom: true,
    snapMs: 8000,
  },
];

const results = [];
for (const m of matrix) {
  try {
    // fresh session each for independence
    const s = await openSession();
    const row = await mintVariant(s, m);
    results.push(row);
    console.log(
      JSON.stringify({
        label: row.label,
        TL: row.mi?.TL,
        uicd: row.mi?.uicd,
        AAAA: row.r52?.hasAAAA,
        next: row.r52?.next,
        outer: row.outer,
        keys: row.keys,
        prefix: row.prefix,
        bang: row.bang,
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
            via: "body_signal_matrix:" + row.label,
            outer: row.outer,
            keys: row.keys,
            stripF: row.stripF,
            preseedDom: row.preseedDom,
            ts: Date.now(),
          },
          null,
          2
        )
      );
    }
  } catch (e) {
    results.push({ label: m.label, err: e.message });
    console.log("err", m.label, e.message);
  }
}

// hunt best: prefer TL else smallest r52 next with AAAA
const best =
  results.find((r) => r.mi?.TL) ||
  results
    .filter((r) => r.bang && r.r52?.hasAAAA)
    .sort((a, b) => (a.r52?.next || 999) - (b.r52?.next || 999))[0];

const hunt = [];
if (!results.some((r) => r.mi?.TL) && best) {
  const def = matrix.find((m) => m.label === best.label) || matrix[2];
  for (let i = 0; i < 8; i++) {
    try {
      const s = await openSession();
      const row = await mintVariant(s, {
        ...def,
        label: def.label + "#" + i,
      });
      hunt.push(row);
      console.log(
        JSON.stringify({
          hunt: i,
          TL: row.mi?.TL,
          AAAA: row.r52?.hasAAAA,
          next: row.r52?.next,
          prefix: row.prefix,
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
              via: "body_signal_hunt:" + def.label + ":" + i,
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
      hunt.push({ i, err: e.message });
    }
  }
}

const out = {
  matrix: results.map((r) => ({
    label: r.label,
    TL: r.mi?.TL,
    uicd: r.mi?.uicd,
    AAAA: r.r52?.hasAAAA,
    next: r.r52?.next,
    bodyHex: r.r52?.bodyHex,
    outer: r.outer,
    keys: r.keys,
    prefix: r.prefix,
    bang: r.bang,
    err: r.err,
  })),
  hunt: {
    best: best?.label,
    tlHits: hunt.filter((h) => h.mi?.TL).length,
    N: hunt.length,
  },
};
writeFileSync(S + "/body_signal_matrix.json", JSON.stringify(out, null, 2));

if (!results.some((r) => r.mi?.TL) && !hunt.some((h) => h.mi?.TL)) {
  const pick =
    hunt.filter((h) => h.bang).pop() ||
    results
      .filter((r) => r.bang && r.r52?.hasAAAA)
      .sort((a, b) => (a.r52?.next || 999) - (b.r52?.next || 999))[0];
  writeFileSync(
    S + "/mint-accept.json",
    JSON.stringify(
      {
        engine: "jsdom",
        bang: !!pick?.bang,
        tokenLen: pick?.len,
        hasAAAA: pick?.r52?.hasAAAA,
        programPrefix: pick?.prefix,
        loadVia: "interpreter",
        r52: pick?.r52,
        ...pick?.mi,
        miStatus: pick?.mi?.status,
        via: "body_signal_matrix_no_tl",
        bestLabel: best?.label,
        outer: pick?.outer,
        onceTLFile: "mint-accept-once-TL-true.json",
        residual: "0x52 body host digest",
        ts: Date.now(),
      },
      null,
      2
    )
  );
}

console.log(
  JSON.stringify(
    {
      matrixTL: results.filter((r) => r.mi?.TL).map((r) => r.label),
      hunt: out.hunt,
    },
    null,
    2
  )
);
process.exit(
  results.some((r) => r.mi?.TL) || hunt.some((h) => h.mi?.TL) ? 0 : 3
);
