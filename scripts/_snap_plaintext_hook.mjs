/**
 * During first asyncSnap, capture large arrays / JSON / TE.encode / btoa inputs
 * that may be the body plaintext before encryption. Same program chrome+jsdom.
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import puppeteer from "puppeteer-core";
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
const CHROME =
  process.env.CHROME_PATH ||
  "C:/Program Files/Google/Chrome/Application/chrome.exe";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
installProxy(resolveProxy());
process.env.OPENCODE_BSC_LOAD_MS = "140";
process.env.OPENCODE_BLOCK_MID_IFRAME = "1";
process.env.OPENCODE_MINT_LAYOUT_EMIT = "0";
process.env.OPENCODE_MINT_HOST_PAD = "0";
process.env.OPENCODE_MINT_TIMER_PAD = "0";

function r52(tok) {
  if (!tok?.startsWith("!")) return null;
  let b = tok.slice(1).replace(/-/g, "+").replace(/_/g, "/");
  while (b.length % 4) b += "=";
  const buf = Buffer.from(b, "base64");
  for (let i = 85; i < 140 && i < buf.length - 8; i++) {
    if (buf[i] !== 0x52) continue;
    const next = buf.readUInt32BE(i + 1);
    if (next <= 0 || next > 4000) continue;
    return {
      prev: buf.readUInt32BE(i - 4),
      next,
      bodyLen: Math.max(0, next - 6),
      marker: buf.subarray(i + 5, i + 11).toString("hex"),
      AAAA: tok.includes("AAAA"),
      beforeR: buf.subarray(i - 16, i).toString("hex"),
      len: tok.length,
      bytes: buf.length,
      hex0_100: buf.subarray(0, 100).toString("hex"),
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

/** Browser-side hook source */
const HOOK_SRC = `
function installPlainHooks(win) {
  const log = { json: [], te: [], btoa: [], arr: [], u8: [], join: [], str: [] };
  let on = false;
  const push = (k, o) => {
    if (!on) return;
    if (log[k].length < 60) log[k].push(o);
  };
  try {
    const oj = win.JSON.stringify;
    win.JSON.stringify = function (v, ...a) {
      const s = oj.call(this, v, ...a);
      if (on && s && s.length > 20 && s.length < 8000) {
        push("json", { len: s.length, head: s.slice(0, 120) });
      }
      return s;
    };
  } catch {}
  try {
    const TE = win.TextEncoder;
    if (TE) {
      const oe = TE.prototype.encode;
      TE.prototype.encode = function (s) {
        const r = oe.call(this, s);
        if (on && r && r.length > 16 && r.length < 8000) {
          push("te", {
            len: r.length,
            head: Array.from(r.slice(0, 24)),
            sHead: String(s || "").slice(0, 80),
          });
        }
        return r;
      };
    }
  } catch {}
  try {
    const ob = win.btoa.bind(win);
    win.btoa = function (s) {
      if (on && s && s.length > 8 && s.length < 4000) {
        push("btoa", { len: s.length, head: String(s).slice(0, 40) });
      }
      return ob(s);
    };
  } catch {}
  try {
    const oa = win.Array.prototype.join;
    win.Array.prototype.join = function (sep) {
      const r = oa.call(this, sep);
      if (on && this.length > 10 && r.length > 40 && r.length < 8000) {
        push("join", {
          n: this.length,
          len: r.length,
          head: r.slice(0, 80),
          sample: this.slice(0, 12).map((x) =>
            typeof x === "number" ? x : typeof x
          ),
        });
      }
      return r;
    };
  } catch {}
  try {
    const oset = win.Uint8Array?.prototype?.set;
    if (oset) {
      win.Uint8Array.prototype.set = function (arr, off) {
        if (on && arr && arr.length > 20 && arr.length < 4000) {
          push("u8", {
            len: arr.length,
            off: off || 0,
            head: Array.from(arr).slice(0, 16),
            destLen: this.length,
          });
        }
        return oset.call(this, arr, off);
      };
    }
  } catch {}
  // capture large number arrays pushed
  try {
    const op = win.Array.prototype.push;
    win.Array.prototype.push = function (...args) {
      const r = op.apply(this, args);
      if (
        on &&
        this.length > 30 &&
        this.length < 500 &&
        typeof this[0] === "number"
      ) {
        push("arr", {
          n: this.length,
          head: this.slice(0, 20),
          tail: this.slice(-8),
        });
      }
      return r;
    };
  } catch {}
  return {
    setOn(v) {
      on = !!v;
    },
    log,
  };
}
`;

const jar = new CookieJar();
const auth =
  OPENAUTH.authorizeBase + "pl" + Math.random().toString(36).slice(2);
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

// ---- chrome ----
const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: "new",
  args: [
    "--disable-blink-features=AutomationControlled",
    "--proxy-server=http://127.0.0.1:7897",
  ],
});
let chromeOut = null;
try {
  const page = await browser.newPage();
  await page.setUserAgent(CHROME_UA);
  await page.setViewport({ width: 1525, height: 904, deviceScaleFactor: 1.5 });
  const aurl =
    OPENAUTH.authorizeBase + "plc" + Math.random().toString(36).slice(2);
  await page.goto(aurl, { waitUntil: "networkidle2", timeout: 90000 });
  await page.waitForSelector('a[href*="/google/authorize"]', {
    timeout: 15000,
  });
  await Promise.all([
    page
      .waitForNavigation({ waitUntil: "domcontentloaded", timeout: 90000 })
      .catch(() => {}),
    page.click('a[href*="/google/authorize"]'),
  ]);
  await page.waitForSelector("#identifierId", { timeout: 60000 });
  for (let i = 0; i < 50; i++) {
    if (await page.evaluate(() => !!(window.botguard && window.botguard.a)))
      break;
    await new Promise((res) => setTimeout(res, 300));
  }

  chromeOut = await page.evaluate(
    async (interp, program, email, hookSrc) => {
      eval(hookSrc);
      const hooks = installPlainHooks(window);
      if (!window.botguard?.a) eval(interp);
      const bg = window.botguard;
      const el = document.querySelector("#identifierId");
      if (el) {
        el.value = email;
        el.setAttribute("data-initial-value", email);
      }
      try {
        bg.f(() => {});
        bg.f(() => {});
      } catch {}
      let asyncSnap = null;
      bg.a(
        program,
        (s) => {
          if (typeof s === "function") asyncSnap = s;
        },
        true,
        undefined,
        () => {},
        [[], []],
        "",
        false,
        [() => {}, () => {}, () => {}, () => {}]
      );
      await new Promise((res) => setTimeout(res, 140));
      let tok = null;
      if (typeof asyncSnap === "function") {
        await new Promise((resolve) => {
          const to = setTimeout(resolve, 500);
          try {
            hooks.setOn(true);
            asyncSnap((s) => {
              if (typeof s === "string" && s.startsWith("!")) tok = s;
              hooks.setOn(false);
              clearTimeout(to);
              resolve();
            }, [null, null, null, null]);
          } catch {
            hooks.setOn(false);
            clearTimeout(to);
            resolve();
          }
        });
      }
      // summarize log
      const L = hooks.log;
      return {
        tok,
        counts: {
          json: L.json.length,
          te: L.te.length,
          btoa: L.btoa.length,
          arr: L.arr.length,
          u8: L.u8.length,
          join: L.join.length,
        },
        json: L.json.slice(0, 15),
        te: L.te.slice(0, 10),
        btoa: L.btoa.slice(0, 10),
        arr: L.arr.slice(0, 10),
        u8: L.u8.slice(0, 15),
        join: L.join.slice(0, 10),
      };
    },
    pack.interpreter,
    pack.program,
    acc.email,
    HOOK_SRC
  );
} finally {
  await browser.close().catch(() => {});
}

// ---- jsdom ----
let htmlOpt = html.replace(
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
  url: pageUrl,
  userAgent: CHROME_UA,
  html: htmlOpt,
});
for (const part of (jar.header(pageUrl) || "").split(";")) {
  const t = part.trim();
  if (t)
    try {
      window.document.cookie = t + "; path=/";
    } catch {
      /* ignore */
    }
}

// install hooks in jsdom
const log = { json: [], te: [], btoa: [], arr: [], u8: [], join: [] };
let on = false;
const push = (k, o) => {
  if (!on) return;
  if (log[k].length < 60) log[k].push(o);
};
try {
  const oj = window.JSON.stringify.bind(window.JSON);
  window.JSON.stringify = function (v, ...a) {
    const s = oj(v, ...a);
    if (on && s && s.length > 20 && s.length < 8000) {
      push("json", { len: s.length, head: s.slice(0, 120) });
    }
    return s;
  };
} catch {
  /* ignore */
}
try {
  const TE = window.TextEncoder;
  if (TE) {
    const oe = TE.prototype.encode;
    TE.prototype.encode = function (s) {
      const r = oe.call(this, s);
      if (on && r && r.length > 16 && r.length < 8000) {
        push("te", {
          len: r.length,
          head: Array.from(r.slice(0, 24)),
          sHead: String(s || "").slice(0, 80),
        });
      }
      return r;
    };
  }
} catch {
  /* ignore */
}
try {
  const ob = window.btoa.bind(window);
  window.btoa = function (s) {
    if (on && s && s.length > 8 && s.length < 4000) {
      push("btoa", { len: s.length, head: String(s).slice(0, 40) });
    }
    return ob(s);
  };
} catch {
  /* ignore */
}
try {
  const oa = window.Array.prototype.join;
  window.Array.prototype.join = function (sep) {
    const r = oa.call(this, sep);
    if (on && this.length > 10 && r.length > 40 && r.length < 8000) {
      push("join", {
        n: this.length,
        len: r.length,
        head: r.slice(0, 80),
        sample: this.slice(0, 12).map((x) =>
          typeof x === "number" ? x : typeof x
        ),
      });
    }
    return r;
  };
} catch {
  /* ignore */
}
try {
  const oset = window.Uint8Array?.prototype?.set;
  if (oset) {
    window.Uint8Array.prototype.set = function (arr, off) {
      if (on && arr && arr.length > 20 && arr.length < 4000) {
        push("u8", {
          len: arr.length,
          off: off || 0,
          head: Array.from(arr).slice(0, 16),
          destLen: this.length,
        });
      }
      return oset.call(this, arr, off);
    };
  }
} catch {
  /* ignore */
}
try {
  const op = window.Array.prototype.push;
  window.Array.prototype.push = function (...args) {
    const r = op.apply(this, args);
    if (
      on &&
      this.length > 30 &&
      this.length < 500 &&
      typeof this[0] === "number"
    ) {
      push("arr", {
        n: this.length,
        head: this.slice(0, 20),
        tail: this.slice(-8),
      });
    }
    return r;
  };
} catch {
  /* ignore */
}

window.eval(pack.interpreter);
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
const callF = () => {
  if (fCalls >= 2 || typeof bg.f !== "function") return;
  try {
    bg.f(() => {});
    fCalls++;
  } catch {
    /* ignore */
  }
};
let polls = 0;
const pollF = () => {
  polls++;
  if (typeof bg.f === "function") {
    callF();
    setTimeout(callF, 1);
    return;
  }
  if (polls < 50) setTimeout(pollF, 0);
};
Promise.resolve().then(pollF);

let asyncSnap = null;
bg.a(
  pack.program,
  (s) => {
    if (typeof s === "function") asyncSnap = s;
  },
  true,
  undefined,
  () => {},
  [[], []],
  "",
  false,
  [() => {}, () => {}, () => {}, () => {}]
);

await new Promise((res) => setTimeout(res, 200));
let jTok = null;
if (typeof asyncSnap === "function") {
  await new Promise((resolve) => {
    const to = setTimeout(resolve, 800);
    try {
      on = true;
      asyncSnap((s) => {
        if (typeof s === "string" && s.startsWith("!")) jTok = s;
        on = false;
        clearTimeout(to);
        resolve();
      }, [null, null, null, null]);
    } catch {
      on = false;
      clearTimeout(to);
      resolve();
    }
  });
}

const cTok = chromeOut?.tok;
const out = {
  programHead: pack.program.slice(0, 40),
  chrome: {
    mi: cTok ? await mi(jar, cTok, wiz, pageUrl) : null,
    r52: r52(cTok),
    counts: chromeOut?.counts,
    json: chromeOut?.json,
    te: chromeOut?.te,
    btoa: chromeOut?.btoa,
    arr: chromeOut?.arr,
    u8: chromeOut?.u8,
    join: chromeOut?.join,
  },
  jsdom: {
    mi: jTok ? await mi(jar, jTok, wiz, pageUrl) : null,
    r52: r52(jTok),
    counts: {
      json: log.json.length,
      te: log.te.length,
      btoa: log.btoa.length,
      arr: log.arr.length,
      u8: log.u8.length,
      join: log.join.length,
    },
    json: log.json.slice(0, 15),
    te: log.te.slice(0, 10),
    btoa: log.btoa.slice(0, 10),
    arr: log.arr.slice(0, 10),
    u8: log.u8.slice(0, 15),
    join: log.join.slice(0, 10),
    fCalls,
  },
};

mkdirSync(S, { recursive: true });
writeFileSync(S + "/snap_plaintext_hook.json", JSON.stringify(out, null, 2));
console.log(
  JSON.stringify(
    {
      chrome: {
        TL: out.chrome.mi?.TL,
        r52: out.chrome.r52 && {
          bodyLen: out.chrome.r52.bodyLen,
          prev: out.chrome.r52.prev,
          AAAA: out.chrome.r52.AAAA,
        },
        counts: out.chrome.counts,
        json: out.chrome.json,
        te: out.chrome.te,
        u8: out.chrome.u8,
        arr: out.chrome.arr,
        join: out.chrome.join,
      },
      jsdom: {
        TL: out.jsdom.mi?.TL,
        r52: out.jsdom.r52 && {
          bodyLen: out.jsdom.r52.bodyLen,
          prev: out.jsdom.r52.prev,
          AAAA: out.jsdom.r52.AAAA,
        },
        counts: out.jsdom.counts,
        json: out.jsdom.json,
        te: out.jsdom.te,
        u8: out.jsdom.u8,
        arr: out.jsdom.arr,
        join: out.jsdom.join,
      },
    },
    null,
    2
  )
);
