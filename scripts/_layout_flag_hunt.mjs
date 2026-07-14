/**
 * Hunt which host signal flips BotGuard layout[5][3] from 0→1.
 * Baseline jsdom emits [1,1,null,0]; chrome cold emits [1,1,null,1].
 * Variants: outerHeight 2058, availHeight 1440, screenLeft/Top, focus, etc.
 * Only JSON.stringify probe (proven non-poisoning for bang).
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
    OPENAUTH.authorizeBase + "lf" + Math.random().toString(36).slice(2);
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

function parseFlag(hits) {
  for (const s of hits) {
    const m = s.match(
      /\[9,1,1\.5,\[null,\d+,\d+\],\[null,\d+,\d+\],\[1,1,null,(\d+)\]/
    );
    if (m) return Number(m[1]);
  }
  // looser
  for (const s of hits) {
    const m = s.match(/\[1,1,null,(\d+)\]/);
    if (m) return Number(m[1]);
  }
  return null;
}

/**
 * @param {object} sess
 * @param {{ label: string, apply: (w: any) => void }} variant
 */
async function mintVariant(sess, variant) {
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

  const hits = [];
  const ojs = w.JSON.stringify.bind(w.JSON);
  w.JSON.stringify = function (v, ...a) {
    const s = ojs(v, ...a);
    if (
      hits.length < 20 &&
      (s.startsWith("[9,") || s.includes("2160") || s.includes("[1,1,null"))
    ) {
      hits.push(s.slice(0, 160));
    }
    return s;
  };

  try {
    variant.apply(w);
  } catch (e) {
    return { label: variant.label, err: "apply:" + e.message };
  }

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
    }, 6000);
  });

  const accept = await mi(sess.jar, tok, sess.wiz, sess.pageUrl);
  const flag = parseFlag(hits);
  return {
    label: variant.label,
    flag,
    hits: hits.slice(0, 4),
    bang: !!tok?.startsWith("!"),
    r52: r52(tok),
    mi: accept,
    outer: [w.outerWidth, w.outerHeight, w.innerWidth, w.innerHeight],
    screen: [
      w.screen?.width,
      w.screen?.height,
      w.screen?.availWidth,
      w.screen?.availHeight,
    ],
    hasFocus: (() => {
      try {
        return w.document.hasFocus();
      } catch {
        return null;
      }
    })(),
    screenLeft: w.screenLeft ?? w.screenX,
    screenTop: w.screenTop ?? w.screenY,
  };
}

const def = (label, apply) => ({ label, apply });

const variants = [
  def("baseline", () => {}),
  def("outerH_2058", (w) => {
    Object.defineProperty(w, "outerHeight", {
      configurable: true,
      get: () => 2058,
    });
    Object.defineProperty(w, "outerWidth", {
      configurable: true,
      get: () => 1898,
    });
  }),
  def("availH_1440", (w) => {
    Object.defineProperty(w.screen, "availHeight", {
      configurable: true,
      get: () => 1440,
    });
  }),
  def("outer2058_avail1440", (w) => {
    Object.defineProperty(w, "outerHeight", {
      configurable: true,
      get: () => 2058,
    });
    Object.defineProperty(w, "outerWidth", {
      configurable: true,
      get: () => 1898,
    });
    Object.defineProperty(w.screen, "availHeight", {
      configurable: true,
      get: () => 1440,
    });
  }),
  def("screenLeftTop_nonzero", (w) => {
    Object.defineProperty(w, "screenX", {
      configurable: true,
      get: () => 10,
    });
    Object.defineProperty(w, "screenY", {
      configurable: true,
      get: () => 10,
    });
    Object.defineProperty(w, "screenLeft", {
      configurable: true,
      get: () => 10,
    });
    Object.defineProperty(w, "screenTop", {
      configurable: true,
      get: () => 10,
    });
  }),
  def("outer_chrome_exact", (w) => {
    // chrome cold surface from layout_vector_ab
    Object.defineProperty(w, "outerWidth", {
      configurable: true,
      get: () => 1898,
    });
    Object.defineProperty(w, "outerHeight", {
      configurable: true,
      get: () => 2058,
    });
    Object.defineProperty(w, "innerWidth", {
      configurable: true,
      get: () => 1525,
    });
    Object.defineProperty(w, "innerHeight", {
      configurable: true,
      get: () => 904,
    });
    Object.defineProperty(w.screen, "availHeight", {
      configurable: true,
      get: () => 1440,
    });
    Object.defineProperty(w.screen, "availWidth", {
      configurable: true,
      get: () => 2560,
    });
  }),
  def("chrome_f_present_keys", (w) => {
    // no-op surface; f appears after gstatic load in chrome
  }),
  def("document_activeElement_input", (w) => {
    let el = w.document.querySelector("#identifierId");
    if (!el) {
      el = w.document.createElement("input");
      el.id = "identifierId";
      w.document.body.appendChild(el);
    }
    try {
      el.focus();
    } catch {}
    try {
      Object.defineProperty(w.document, "activeElement", {
        configurable: true,
        get: () => el,
      });
    } catch {}
  }),
  def("visualViewport_scale1", (w) => {
    w.visualViewport = {
      width: 1525,
      height: 904,
      offsetLeft: 0,
      offsetTop: 0,
      pageLeft: 0,
      pageTop: 0,
      scale: 1,
      addEventListener() {},
      removeEventListener() {},
    };
  }),
  def("matchMedia_pointer_fine", (w) => {
    const orig = w.matchMedia?.bind(w);
    w.matchMedia = (q) => {
      const s = String(q);
      if (s.includes("pointer: fine") || s.includes("hover: hover"))
        return {
          matches: true,
          media: q,
          onchange: null,
          addListener() {},
          removeListener() {},
          addEventListener() {},
          removeEventListener() {},
          dispatchEvent() {
            return true;
          },
        };
      return orig ? orig(q) : { matches: false, media: q };
    };
  }),
  def("navigator_webdriver_undefined", (w) => {
    try {
      Object.defineProperty(w.navigator, "webdriver", {
        configurable: true,
        get: () => undefined,
      });
    } catch {}
  }),
  def("combo_chrome_like", (w) => {
    Object.defineProperty(w, "outerWidth", {
      configurable: true,
      get: () => 1898,
    });
    Object.defineProperty(w, "outerHeight", {
      configurable: true,
      get: () => 2058,
    });
    Object.defineProperty(w.screen, "availHeight", {
      configurable: true,
      get: () => 1440,
    });
    try {
      Object.defineProperty(w.navigator, "webdriver", {
        configurable: true,
        get: () => false,
      });
    } catch {}
    let el = w.document.querySelector("#identifierId");
    if (!el) {
      el = w.document.createElement("input");
      el.id = "identifierId";
      w.document.body.appendChild(el);
    }
    try {
      el.focus();
    } catch {}
  }),
];

const results = [];
for (const v of variants) {
  try {
    const sess = await openSession();
    const row = await mintVariant(sess, v);
    results.push(row);
    console.log(
      JSON.stringify({
        label: row.label,
        flag: row.flag,
        TL: row.mi?.TL,
        uicd: row.mi?.uicd,
        AAAA: row.r52?.hasAAAA,
        next: row.r52?.next,
        bang: row.bang,
        hits: row.hits?.[0],
      })
    );
    if (row.mi?.TL) {
      writeFileSync(
        S + "/mint-accept.json",
        JSON.stringify(
          {
            engine: "jsdom",
            bang: true,
            tokenLen: row.r52?.len,
            hasAAAA: row.r52?.hasAAAA,
            programPrefix: sess.pack.program.slice(0, 4),
            loadVia: "interpreter",
            r52: row.r52,
            ...row.mi,
            via: "layout_flag_hunt:" + row.label,
            flag: row.flag,
            outer: row.outer,
            ts: Date.now(),
          },
          null,
          2
        )
      );
      break;
    }
  } catch (e) {
    results.push({ label: v.label, err: e.message });
    console.log("err", v.label, e.message);
  }
}

const out = {
  results: results.map((r) => ({
    label: r.label,
    flag: r.flag,
    TL: r.mi?.TL,
    uicd: r.mi?.uicd,
    AAAA: r.r52?.hasAAAA,
    next: r.r52?.next,
    bang: r.bang,
    hit0: r.hits?.[0],
    outer: r.outer,
    screen: r.screen,
    err: r.err,
  })),
  flag1: results.filter((r) => r.flag === 1).map((r) => r.label),
  tl: results.filter((r) => r.mi?.TL).map((r) => r.label),
};
writeFileSync(S + "/layout_flag_hunt.json", JSON.stringify(out, null, 2));
console.log(JSON.stringify({ flag1: out.flag1, tl: out.tl }, null, 2));
process.exit(out.tl.length ? 0 : 3);
