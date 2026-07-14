/**
 * Block createElement('script') / append of external scripts during jsdom mint.
 * chrome cold injects 0 scripts and TL; jsdom injects 9 gstatic and uicd.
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
        bodyHex: buf
          .subarray(i + 5, Math.min(i + 37, buf.length))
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
    pack: extractBotguardPack(html),
  };
}

async function mint(sess, label, blockMode) {
  // blockMode: 'none' | 'block_external' | 'block_all_script' | 'noop_src'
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
  Object.defineProperty(w, "outerHeight", {
    configurable: true,
    get: () => 2058,
  });
  Object.defineProperty(w, "outerWidth", {
    configurable: true,
    get: () => 1898,
  });

  const blocked = [];
  const allowed = [];
  if (blockMode !== "none") {
    const doc = w.document;
    const origCreate = doc.createElement.bind(doc);
    doc.createElement = function (tag, ...rest) {
      const el = origCreate(tag, ...rest);
      if (String(tag).toLowerCase() === "script") {
        // intercept src setter
        let _src = "";
        try {
          Object.defineProperty(el, "src", {
            configurable: true,
            enumerable: true,
            get() {
              return _src;
            },
            set(v) {
              _src = String(v || "");
              if (
                blockMode === "block_external" ||
                blockMode === "block_all_script" ||
                blockMode === "noop_src"
              ) {
                if (_src && /gstatic|google|accounts/i.test(_src)) {
                  blocked.push({ op: "src", src: _src.slice(0, 120) });
                  if (blockMode !== "noop_src") {
                    // leave empty so load fails silent
                    _src = "";
                    return;
                  }
                  // noop_src: set about:blank
                  _src = "about:blank";
                }
              }
            },
          });
        } catch {}
      }
      return el;
    };

    // also intercept appendChild/insertBefore for script nodes
    const wrapAppend = (proto, name) => {
      const orig = proto[name];
      if (typeof orig !== "function") return;
      proto[name] = function (node, ...rest) {
        try {
          if (
            node &&
            node.tagName &&
            String(node.tagName).toLowerCase() === "script"
          ) {
            const src = node.src || node.getAttribute?.("src") || "";
            const textLen = (node.textContent || "").length;
            if (blockMode === "block_all_script") {
              blocked.push({
                op: name,
                src: String(src).slice(0, 100),
                textLen,
              });
              // don't append
              return node;
            }
            if (
              blockMode === "block_external" &&
              src &&
              /gstatic|google/i.test(src)
            ) {
              blocked.push({
                op: name + ":ext",
                src: String(src).slice(0, 100),
              });
              return node;
            }
            allowed.push({
              op: name,
              src: String(src).slice(0, 80),
              textLen,
            });
          }
        } catch {}
        return orig.call(this, node, ...rest);
      };
    };
    wrapAppend(w.Node.prototype, "appendChild");
    wrapAppend(w.Node.prototype, "insertBefore");
  }

  const tags = {};
  try {
    const mo = new w.MutationObserver((muts) => {
      for (const m of muts) {
        for (const n of m.addedNodes || []) {
          const tag = n.tagName?.toLowerCase?.();
          if (tag) tags[tag] = (tags[tag] || 0) + 1;
        }
      }
    });
    mo.observe(w.document.documentElement, { childList: true, subtree: true });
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
    }, 6000);
  });
  const accept = await mi(sess.jar, tok, sess.wiz, sess.pageUrl);
  return {
    label,
    blockMode,
    bang: !!tok?.startsWith("!"),
    r52: r52(tok),
    mi: accept,
    tags,
    blockedN: blocked.length,
    blocked: blocked.slice(0, 12),
    allowed: allowed.slice(0, 8),
    keys: bg ? Object.keys(bg) : null,
  };
}

const rows = [];
for (const [label, mode] of [
  ["baseline", "none"],
  ["block_external", "block_external"],
  ["block_all_script", "block_all_script"],
  ["noop_src", "noop_src"],
]) {
  try {
    const sess = await open();
    const row = await mint(sess, label, mode);
    rows.push(row);
    console.log(
      JSON.stringify({
        label: row.label,
        TL: row.mi?.TL,
        uicd: row.mi?.uicd,
        AAAA: row.r52?.hasAAAA,
        next: row.r52?.next,
        bang: row.bang,
        tags: row.tags,
        blockedN: row.blockedN,
        blocked0: row.blocked?.[0],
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
            loadVia: "interpreter",
            r52: row.r52,
            ...row.mi,
            via: "block_script_mint:" + label,
            tags: row.tags,
            blockedN: row.blockedN,
            ts: Date.now(),
          },
          null,
          2
        )
      );
      break;
    }
  } catch (e) {
    rows.push({ label, err: e.message });
    console.log("err", label, e.message);
  }
}

writeFileSync(
  S + "/block_script_mint.json",
  JSON.stringify(
    {
      rows: rows.map((r) => ({
        label: r.label,
        TL: r.mi?.TL,
        uicd: r.mi?.uicd,
        next: r.r52?.next,
        AAAA: r.r52?.hasAAAA,
        bang: r.bang,
        tags: r.tags,
        blockedN: r.blockedN,
        blocked: r.blocked,
        err: r.err,
      })),
      tl: rows.filter((r) => r.mi?.TL).map((r) => r.label),
    },
    null,
    2
  )
);
console.log(
  JSON.stringify(
    { tl: rows.filter((r) => r.mi?.TL).map((r) => r.label) },
    null,
    2
  )
);
process.exit(rows.some((r) => r.mi?.TL) ? 0 : 3);
