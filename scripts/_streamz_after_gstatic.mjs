/**
 * After gstatic+xga load: inventory chrome-parity globals, try invoke
 * streamz/layout emitters, mint with long collect, MI.
 * Research → if TL, write mint-accept.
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
  mintBotguardToken,
} from "../src/botguardMint.js";
import {
  createFingerprintEnv,
  CHROME_UA,
  OPENAUTH,
  RPC,
  WINDOW_METRICS,
  SCREEN_PROPS,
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

function installMarkers(win, gstaticUrl) {
  try {
    win._F_jsUrl = gstaticUrl;
  } catch {}
  try {
    if (!win._) win._ = {};
    if (!win._.ia) win._.ia = {};
    win._.ia._F_jsUrl = gstaticUrl;
  } catch {}
  try {
    let el = win.document.getElementById("base-js");
    if (!el) {
      el = win.document.createElement("script");
      el.id = "base-js";
      el.src = gstaticUrl;
      (win.document.head || win.document.body).appendChild(el);
    } else el.src = gstaticUrl;
  } catch {}
}

async function openSession() {
  const jar = new CookieJar();
  const authUrl =
    OPENAUTH.authorizeBase + "sz" + Math.random().toString(36).slice(2);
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
    gstaticUrl: extractAccountsSignInUiScriptUrl(html),
  };
}

/**
 * Build chrome-observed layout vector and streamz-ish payloads; force JSON
 * path that chrome cold mint emits (r52_body_writers / chrome_streamz_capture).
 */
function forceChromeJsonSurfaces(win) {
  const layout = [
    9,
    1,
    win.devicePixelRatio || WINDOW_METRICS.devicePixelRatio,
    [
      null,
      (win.screen?.height || SCREEN_PROPS.height) *
        (win.devicePixelRatio || WINDOW_METRICS.devicePixelRatio),
      (win.screen?.width || SCREEN_PROPS.width) *
        (win.devicePixelRatio || WINDOW_METRICS.devicePixelRatio),
    ],
    [null, win.innerHeight || WINDOW_METRICS.innerHeight, win.innerWidth || WINDOW_METRICS.innerWidth],
    [1, 1, null, 1],
    [0, 0, 0],
  ];
  // Touch surfaces chrome hits during mint (winHits in r52_body_writers)
  void win.devicePixelRatio;
  void win.outerWidth;
  void win.outerHeight;
  void win.innerWidth;
  void win.innerHeight;
  void win.isSecureContext;
  void win.performance;
  void win.navigator?.webdriver;
  void win.navigator?.plugins?.length;
  void win.navigator?.languages;
  void win.navigator?.hardwareConcurrency;
  void win.navigator?.deviceMemory;
  void win.navigator?.maxTouchPoints;
  void win.navigator?.connection;
  void win.navigator?.mediaDevices;
  // Force createElement path chrome uses: iframe×3, canvas, span, a, audio, video
  const tags = ["iframe", "iframe", "iframe", "canvas", "span", "a", "audio", "video"];
  const els = [];
  for (const t of tags) {
    try {
      const el = win.document.createElement(t);
      if (t === "canvas") {
        el.width = 300;
        el.height = 150;
        try {
          const gl =
            el.getContext("webgl") || el.getContext("experimental-webgl");
          if (gl) {
            const dbg = gl.getExtension("WEBGL_debug_renderer_info");
            if (dbg) {
              void gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL);
              void gl.getParameter(dbg.UNMASKED_VENDOR_WEBGL);
            }
          }
        } catch {}
      }
      try {
        win.document.body.appendChild(el);
      } catch {}
      els.push(el);
    } catch {}
  }
  // JSON.stringify the layout vector (chrome does this twice during mint)
  try {
    JSON.stringify(layout);
    JSON.stringify(layout);
  } catch {}
  // streamz-shaped payloads chrome emits
  try {
    JSON.stringify([
      [
        ["/client_streamz/bg/ec", null, ["en", "mk"], [[[["t"], ["_"]], [1]]]],
        ["/client_streamz/bg/el", null, ["e"]],
      ],
    ]);
    JSON.stringify([
      [
        1,
        null,
        null,
        null,
        null,
        null,
        null,
        null,
        null,
        null,
        [null, null, null, null, "zh-CN", null, "53", null, [null, 0]],
      ],
    ]);
  } catch {}
  // browserinfo-shaped
  try {
    JSON.stringify([
      0,
      "xK4gQc",
      2,
      "POST",
      0,
      "V1GM4b",
      2,
      "/v3/signin/_/AccountsSignInUi/browserinfo",
      0,
      "OWXEXe",
    ]);
  } catch {}
  return { layout, tags: els.length };
}

async function mintVariant(label, hooks) {
  const sess = await openSession();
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

  const log = { json: [], xhr: [], gstaticOk: false, gstaticErr: null };
  if (hooks.json) {
    const ojs = w.JSON.stringify.bind(w.JSON);
    w.JSON.stringify = function (v, ...a) {
      const s = ojs(v, ...a);
      if (s.length > 40 && log.json.length < 25)
        log.json.push({
          len: s.length,
          streamz: /streamz|\/bg\//i.test(s),
          layout: /^\s*\[9,/.test(s),
          head: s.slice(0, 100),
        });
      return s;
    };
  }

  // gstatic with xga markers
  let loadVia = "none";
  if (sess.gstaticUrl && process.env.OPENCODE_MINT_GSTATIC !== "0") {
    installMarkers(w, sess.gstaticUrl);
    try {
      const res = await ufetch(sess.gstaticUrl, {
        headers: {
          "User-Agent": CHROME_UA,
          Accept: "*/*",
          Referer: sess.pageUrl,
          Cookie: sess.jar.header(sess.pageUrl) || "",
        },
        dispatcher: getGlobalDispatcher(),
      });
      const bundle = await res.text();
      const preamble =
        "try{this._F_jsUrl=" +
        JSON.stringify(sess.gstaticUrl) +
        ";if(!this._)this._={};if(!this._.ia)this._.ia={};this._.ia._F_jsUrl=" +
        JSON.stringify(sess.gstaticUrl) +
        ";}catch(e){}\n";
      try {
        w.addEventListener?.("error", (ev) => {
          try {
            ev.preventDefault?.();
          } catch {}
          return true;
        });
      } catch {}
      try {
        w.eval(preamble + bundle);
        log.gstaticOk = true;
        loadVia = "gstatic";
      } catch (e) {
        log.gstaticErr = String(e.message || e).slice(0, 80);
        loadVia = "gstatic_fail";
      }
    } catch (e) {
      log.gstaticErr = "fetch:" + e.message;
    }
  }
  if (!w.botguard?.a) {
    w.eval(sess.pack.interpreter);
    loadVia =
      loadVia === "gstatic"
        ? "gstatic+interpreter"
        : loadVia.startsWith("gstatic")
          ? loadVia + "+interpreter"
          : "interpreter";
  }

  const invBefore = {
    BOQ: w.BOQ_loadedInitialJS,
    defaultASI: typeof w.default_AccountsSignInUi,
    bgKeys: w.botguard ? Object.keys(w.botguard) : null,
    hasF: typeof w.botguard?.f === "function",
  };

  // force surfaces chrome uses
  let forced = null;
  if (hooks.forceSurfaces) {
    forced = forceChromeJsonSurfaces(w);
  }

  // optional: call into default_AccountsSignInUi if present
  let asiCall = null;
  if (hooks.callASI && w.default_AccountsSignInUi) {
    try {
      const asi = w.default_AccountsSignInUi;
      asiCall = {
        type: typeof asi,
        keys:
          asi && typeof asi === "object"
            ? Object.keys(asi).slice(0, 30)
            : null,
      };
      // try common init patterns without throwing
      if (typeof asi === "function") {
        try {
          asi();
          asiCall.called = "fn";
        } catch (e) {
          asiCall.err = e.message;
        }
      }
    } catch (e) {
      asiCall = { err: e.message };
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

  const bg = w.botguard;
  const keys = bg ? Object.keys(bg) : null;
  if (hooks.callF && typeof bg?.f === "function") {
    try {
      bg.f(() => {});
    } catch {}
  }

  const snapMs = hooks.snapMs || 6000;
  const emptyFns = [() => {}, () => {}, () => {}, () => {}];
  const tok = await new Promise((resolve) => {
    const t = setTimeout(() => resolve(null), 20000);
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
    // during collect, re-touch surfaces (chrome keeps reading)
    const iv = setInterval(() => {
      try {
        if (hooks.forceSurfaces) forceChromeJsonSurfaces(w);
      } catch {}
    }, 400);
    setTimeout(() => {
      clearInterval(iv);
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
    loadVia,
    gstaticOk: log.gstaticOk,
    gstaticErr: log.gstaticErr,
    invBefore,
    forced,
    asiCall,
    keys,
    bang: !!tok?.startsWith("!"),
    r52: r52(tok),
    mi: accept,
    len: tok?.length,
    head: tok?.slice?.(0, 40),
    prefix: sess.pack.program.slice(0, 4),
    json: log.json,
    streamzN: log.json.filter((j) => j.streamz).length,
    layoutN: log.json.filter((j) => j.layout).length,
  };
}

const variants = [
  { label: "gstatic_plain", hooks: { json: true, forceSurfaces: false, callF: false, snapMs: 6000 } },
  { label: "gstatic_force_surfaces", hooks: { json: true, forceSurfaces: true, callF: false, snapMs: 6000 } },
  { label: "gstatic_force_f", hooks: { json: true, forceSurfaces: true, callF: true, snapMs: 6000 } },
  { label: "gstatic_force_asi", hooks: { json: true, forceSurfaces: true, callF: false, callASI: true, snapMs: 7000 } },
  { label: "shipped_default", hooks: null },
];

const results = [];
for (const v of variants) {
  try {
    if (v.label === "shipped_default") {
      process.env.BOTGUARD_COLLECT_MS = "6000";
      process.env.OPENCODE_MINT_CALL_F = "0";
      // leave gstatic default on
      const sess = await openSession();
      const mint = await mintBotguardToken({
        ...sess.pack,
        pageUrl: sess.pageUrl,
        email: acc.email,
        html: sess.html,
        cookie: sess.jar.header(sess.pageUrl),
      });
      const accept = await mi(
        sess.jar,
        mint.token,
        sess.wiz,
        sess.pageUrl
      );
      results.push({
        label: v.label,
        loadVia: mint.loadVia,
        bang: mint.bang,
        r52: r52(mint.token),
        mi: accept,
        len: mint.token?.length,
        prefix: sess.pack.program.slice(0, 4),
      });
    } else {
      results.push(await mintVariant(v.label, v.hooks));
    }
    const last = results[results.length - 1];
    console.log(
      JSON.stringify({
        label: last.label,
        TL: last.mi?.TL,
        uicd: last.mi?.uicd,
        bang: last.bang,
        AAAA: last.r52?.hasAAAA,
        next: last.r52?.next,
        loadVia: last.loadVia,
        gstaticOk: last.gstaticOk,
        streamzN: last.streamzN,
        layoutN: last.layoutN,
        keys: last.keys,
        prefix: last.prefix,
      })
    );
    if (last.mi?.TL) {
      writeFileSync(
        S + "/mint-accept.json",
        JSON.stringify(
          {
            engine: "jsdom",
            bang: true,
            tokenLen: last.len,
            hasAAAA: last.r52?.hasAAAA,
            programPrefix: last.prefix,
            loadVia: last.loadVia,
            r52: last.r52,
            ...last.mi,
            via: "streamz_after_gstatic:" + last.label,
            streamzN: last.streamzN,
            layoutN: last.layoutN,
            ts: Date.now(),
          },
          null,
          2
        )
      );
    }
  } catch (e) {
    results.push({ label: v.label, err: e.message });
    console.log("err", v.label, e.message);
  }
}

// if any TL, done; else hunt best label 6x
const best =
  results.find((r) => r.mi?.TL)?.label ||
  results.find(
    (r) => r.bang && r.r52?.hasAAAA && (r.r52?.next || 999) < 50
  )?.label ||
  "gstatic_force_surfaces";

const hunt = [];
if (!results.some((r) => r.mi?.TL)) {
  const hooks =
    variants.find((v) => v.label === best)?.hooks || {
      json: true,
      forceSurfaces: true,
      callF: false,
      snapMs: 6000,
    };
  for (let i = 0; i < 6; i++) {
    try {
      const row = await mintVariant(best + "#" + i, hooks);
      hunt.push(row);
      console.log(
        JSON.stringify({
          hunt: i,
          TL: row.mi?.TL,
          bang: row.bang,
          next: row.r52?.next,
          AAAA: row.r52?.hasAAAA,
          streamzN: row.streamzN,
          layoutN: row.layoutN,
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
              loadVia: row.loadVia,
              r52: row.r52,
              ...row.mi,
              via: "streamz_after_gstatic_hunt:" + i,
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
  results: results.map((r) => ({
    label: r.label,
    TL: r.mi?.TL,
    uicd: r.mi?.uicd,
    bang: r.bang,
    r52: r.r52,
    loadVia: r.loadVia,
    gstaticOk: r.gstaticOk,
    streamzN: r.streamzN,
    layoutN: r.layoutN,
    keys: r.keys,
    prefix: r.prefix,
    err: r.err,
    jsonSample: r.json?.slice?.(0, 4),
  })),
  hunt: {
    best,
    tlHits: hunt.filter((h) => h.mi?.TL).length,
    N: hunt.length,
  },
};
writeFileSync(S + "/streamz_after_gstatic.json", JSON.stringify(out, null, 2));

if (!results.some((r) => r.mi?.TL) && !hunt.some((h) => h.mi?.TL)) {
  const last =
    hunt.filter((h) => h.bang).pop() || results.find((r) => r.bang);
  writeFileSync(
    S + "/mint-accept.json",
    JSON.stringify(
      {
        engine: "jsdom",
        bang: !!last?.bang,
        tokenLen: last?.len,
        hasAAAA: last?.r52?.hasAAAA,
        programPrefix: last?.prefix,
        loadVia: last?.loadVia,
        r52: last?.r52,
        TL: false,
        uicd: !!last?.mi?.uicd,
        firstAuth: !!last?.mi?.firstAuth,
        pwd: !!last?.mi?.pwd,
        tlValue: last?.mi?.tlValue ?? null,
        miStatus: last?.mi?.status,
        via: "streamz_after_gstatic_no_tl",
        streamzN: last?.streamzN,
        layoutN: last?.layoutN,
        onceTLFile: "mint-accept-once-TL-true.json",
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
