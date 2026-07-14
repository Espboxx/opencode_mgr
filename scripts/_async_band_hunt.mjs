/**
 * Dense asyncSnap-only sampling 150-900ms after a() to catch bodyLen 26-48 band.
 * No ret0 (avoids double host-collect thrash). f after push.15.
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
process.env.OPENCODE_BSC_LOAD_MS = "140";
process.env.OPENCODE_BLOCK_MID_IFRAME = "1";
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
      bodyLen: Math.max(0, p.length - 6),
      body: p.subarray(6).toString("hex"),
      marker: p.subarray(0, 6).toString("hex"),
      AAAA: tok.includes("AAAA"),
      beforeR: buf.subarray(i - 16, i).toString("hex"),
      len: tok.length,
      tok,
    };
  }
  return null;
}

async function open() {
  const jar = new CookieJar();
  const auth =
    OPENAUTH.authorizeBase + "ab" + Math.random().toString(36).slice(2);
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
    wiz: extractWizContext(html, pageUrl),
    pack: extractBotguardPack(html),
  };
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

async function oneRun(runI) {
  const sess = await open();
  let htmlOpt = sess.html.replace(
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

  const { window } = await createFingerprintEnv({
    url: sess.pageUrl,
    userAgent: CHROME_UA,
    html: htmlOpt,
  });
  for (const part of (sess.jar.header(sess.pageUrl) || "").split(";")) {
    const t = part.trim();
    if (t)
      try {
        window.document.cookie = t + "; path=/";
      } catch {
        /* ignore */
      }
  }

  const hostNow = Date.now.bind(Date);
  const t0 = hostNow();
  let iframeN = 0;
  let bscSeen = false;
  let hostCollectN = 0;
  const oce = window.document.createElement.bind(window.document);
  window.document.createElement = function (tag, ...rest) {
    const el = oce(tag, ...rest);
    const tn = String(tag).toLowerCase();
    if (tn === "canvas") hostCollectN++;
    if (tn === "iframe") {
      iframeN++;
      if (bscSeen && iframeN >= 2 && hostNow() - t0 < 800 && iframeN < 3) {
        el.__fpMidBlocked = true;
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
        setTimeout(() => {
          try {
            if (el.parentNode) el.parentNode.removeChild(el);
          } catch {
            /* ignore */
          }
        }, 0);
      }
    }
    return el;
  };
  try {
    const proto = window.HTMLIFrameElement?.prototype;
    const desc = proto && Object.getOwnPropertyDescriptor(proto, "src");
    if (desc?.set) {
      const os = desc.set;
      Object.defineProperty(proto, "src", {
        configurable: true,
        enumerable: true,
        get: desc.get,
        set(v) {
          if (/bscframe/i.test(String(v ?? ""))) bscSeen = true;
          if (this.__fpMidBlocked) return;
          return os.call(this, v);
        },
      });
    }
  } catch {
    /* ignore */
  }

  try {
    window.setTimeout(() => {}, 16000);
    window.setTimeout(() => {}, 3000);
    window.setTimeout(() => {}, 5500);
    window.setTimeout(() => {}, 30000);
  } catch {
    /* ignore */
  }

  window.eval(sess.pack.interpreter);
  const bg = window.botguard;
  let id = window.document.querySelector("#identifierId");
  if (!id) {
    id = window.document.createElement("input");
    id.id = "identifierId";
    id.type = "text";
    window.document.body.appendChild(id);
  }
  id.value = acc.email;
  id.setAttribute("data-initial-value", acc.email);

  let fCalls = 0;
  let saw15 = false;
  const nLog = [];
  const ap = window.Array.prototype.push;
  window.Array.prototype.push = function (...args) {
    const r = ap.apply(this, args);
    try {
      if (!saw15 && args[0] === 15 && typeof bg.f === "function") {
        saw15 = true;
        Promise.resolve().then(() => {
          const callF = () => {
            if (fCalls >= 2) return;
            try {
              const of = bg.f.bind(bg);
              bg.f = function (...a) {
                if (typeof a[0] === "function") {
                  const W = a[0];
                  a[0] = function (q, n, ...rest) {
                    nLog.push(
                      Array.isArray(n)
                        ? n
                            .slice(0, 8)
                            .map((x) =>
                              typeof x === "number" ? Math.round(x) : typeof x
                            )
                        : null
                    );
                    return W(q, n, ...rest);
                  };
                }
                return of(...a);
              };
              bg.f(() => {});
              fCalls++;
            } catch {
              /* ignore */
            }
          };
          callF();
          setTimeout(callF, 1);
        });
      }
    } catch {
      /* ignore */
    }
    return r;
  };

  let asyncSnap = null;
  const empty = [() => {}, () => {}, () => {}, () => {}];
  bg.a(
    sess.pack.program,
    (s) => {
      if (typeof s === "function") asyncSnap = s;
    },
    true,
    undefined,
    () => {},
    [[], []],
    "",
    false,
    empty
  );

  // Wait for f.W (bsc ~140 + f)
  await new Promise((r) => setTimeout(r, 200));

  const timeline = [];
  const bandHits = [];
  // Dense 20ms from 200 to 900ms — catch shrink 250→9 window
  for (let ms = 200; ms <= 900; ms += 20) {
    const wait = ms - (timeline.length ? timeline[timeline.length - 1].t : 200);
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    const t = hostNow() - t0;
    if (typeof asyncSnap !== "function") {
      timeline.push({ t, err: "no asyncSnap" });
      continue;
    }
    const hc0 = hostCollectN;
    let tok = null;
    await new Promise((resolve) => {
      const to = setTimeout(resolve, 60);
      try {
        asyncSnap((s) => {
          if (typeof s === "string" && s.startsWith("!")) tok = s;
          clearTimeout(to);
          resolve();
        }, [null, null, null, null]);
      } catch {
        clearTimeout(to);
        resolve();
      }
    });
    const rr = r52(tok);
    const row = {
      t,
      bodyLen: rr?.bodyLen,
      prev: rr?.prev,
      next: rr?.next,
      AAAA: rr?.AAAA,
      marker: rr?.marker,
      hostCollectDelta: hostCollectN - hc0,
      bang: !!tok,
    };
    timeline.push(row);
    if (rr && rr.bodyLen >= 24 && rr.bodyLen <= 48 && rr.AAAA) {
      const miRes = await mi(sess.jar, tok, sess.wiz, sess.pageUrl);
      bandHits.push({
        runI,
        ...row,
        body: rr.body.slice(0, 80),
        TL: miRes.TL,
        uicd: miRes.uicd,
        firstAuth: miRes.firstAuth,
        tlValue: miRes.tlValue,
      });
      console.log("BAND", JSON.stringify(bandHits[bandHits.length - 1]));
      if (miRes.TL) return { runI, TL: true, bandHits, timeline, nLog, fCalls };
    }
    if (timeline.length <= 5 || timeline.length % 5 === 0) {
      console.log(JSON.stringify(row));
    }
  }
  return { runI, TL: false, bandHits, timeline, nLog, fCalls, saw15 };
}

const all = [];
let anyTL = false;
for (let i = 0; i < 4; i++) {
  try {
    const r = await oneRun(i);
    all.push(r);
    if (r.TL) {
      anyTL = true;
      break;
    }
  } catch (e) {
    all.push({ runI: i, err: String(e.message || e).slice(0, 120) });
    console.log("ERR", e.message);
  }
}

const bands = all.flatMap((r) => r.bandHits || []);
writeFileSync(
  S + "/async_band_hunt.json",
  JSON.stringify({ anyTL, bands, all }, null, 2)
);
writeFileSync(
  S + "/mint-accept.json",
  JSON.stringify(
    {
      engine: "jsdom",
      TL: anyTL,
      uicd: !anyTL,
      bands,
      via: "async_band_hunt_200_900ms",
      ts: Date.now(),
    },
    null,
    2
  )
);
writeFileSync(
  S + "/VERIFICATION_STATUS.json",
  JSON.stringify(
    {
      mintAcceptTL: anyTL,
      bandHits: bands.length,
      bands: bands.map((b) => ({
        t: b.t,
        bodyLen: b.bodyLen,
        prev: b.prev,
        TL: b.TL,
      })),
      residual: anyTL
        ? "closed"
        : "async shrink 250→9 too fast; band 26-48 empty or still uicd",
      c3: anyTL ? "pass" : "fail",
      ts: Date.now(),
    },
    null,
    2
  )
);
console.log(
  JSON.stringify(
    {
      anyTL,
      bandN: bands.length,
      sample: all[0]?.timeline?.filter(
        (_, i) => i < 8 || i % 4 === 0
      ),
    },
    null,
    2
  )
);
