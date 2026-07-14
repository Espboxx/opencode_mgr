/**
 * Force generate_204 success + count onload/onerror; also dump first diverging
 * host reads that might flip chrome streamz path vs jsdom bloated r52.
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

function decodeBang(tok) {
  if (!tok?.startsWith("!")) return null;
  let b = tok.slice(1).replace(/-/g, "+").replace(/_/g, "/");
  while (b.length % 4) b += "=";
  return Buffer.from(b, "base64");
}
function r52(tok) {
  const buf = decodeBang(tok);
  if (!buf) return null;
  for (let i = 80; i < 130 && i < buf.length - 8; i++) {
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

const jar = new CookieJar();
const authUrl = OPENAUTH.authorizeBase + "i2" + Math.random().toString(36).slice(2);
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
const pack = extractBotguardPack(html);
const wiz = extractWizContext(html, pageUrl);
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

const log = {
  img: [],
  dateNow: 0,
  json: [],
  onload: 0,
  onerror: 0,
};

// Intercept Image src: fire load for generate_204 / google beacons
try {
  const Img = w.HTMLImageElement || w.Image;
  const proto = Img?.prototype || w.HTMLImageElement?.prototype;
  const desc = Object.getOwnPropertyDescriptor(proto, "src");
  if (desc?.set) {
    Object.defineProperty(proto, "src", {
      configurable: true,
      enumerable: true,
      get: desc.get,
      set(v) {
        const s = String(v);
        log.img.push(s.slice(0, 140));
        desc.set.call(this, v);
        // synthesize load for google 204 / pixel endpoints
        if (
          /generate_204|\/gen_204|google\.com\/.*\.gif|csi=|bg\/|botguard/i.test(
            s
          ) ||
          s.startsWith("/") ||
          s.includes("accounts.google")
        ) {
          queueMicrotask(() => {
            try {
              Object.defineProperty(this, "complete", {
                value: true,
                configurable: true,
              });
              Object.defineProperty(this, "naturalWidth", {
                value: 1,
                configurable: true,
              });
              Object.defineProperty(this, "naturalHeight", {
                value: 1,
                configurable: true,
              });
              this.dispatchEvent(new w.Event("load"));
              if (typeof this.onload === "function") this.onload();
              log.onload++;
            } catch (e) {
              log.onerror++;
            }
          });
        }
        return v;
      },
    });
  }
} catch (e) {
  log.imgHookErr = e.message;
}

// Also Image constructor
try {
  const OI = w.Image;
  w.Image = function Image(w0, h0) {
    const img = w.document.createElement("img");
    if (w0) img.width = w0;
    if (h0) img.height = h0;
    return img;
  };
} catch {}

try {
  const OD = w.Date.now.bind(w.Date);
  w.Date.now = function now() {
    log.dateNow++;
    return OD();
  };
} catch {}

try {
  const ojs = w.JSON.stringify.bind(w.JSON);
  w.JSON.stringify = function (v, ...a) {
    const s = ojs(v, ...a);
    if (s.length > 80 && log.json.length < 12)
      log.json.push({ len: s.length, head: s.slice(0, 100) });
    return s;
  };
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
w.eval(pack.interpreter);
const bg = w.botguard;
const emptyFns = [() => {}, () => {}, () => {}, () => {}];
const tok = await new Promise((resolve) => {
  const t = setTimeout(() => resolve(null), 18000);
  let snap = null;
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
  }, 5000);
});

let mi = null;
if (tok?.startsWith("!")) {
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
  mi = assertMiAcceptsToken(await res.text());
}

const out = {
  programHead: pack.program.slice(0, 40),
  r52: r52(tok),
  mi,
  log,
};
writeFileSync(S + "/img204_branch.json", JSON.stringify(out, null, 2));
if (mi?.TL) {
  writeFileSync(
    S + "/mint-accept.json",
    JSON.stringify(
      {
        engine: "jsdom",
        bang: true,
        tokenLen: tok.length,
        hasAAAA: String(tok).includes("AAAA"),
        ...mi,
        via: "img204_branch",
        ts: Date.now(),
      },
      null,
      2
    )
  );
}
console.log(JSON.stringify(out, null, 2));
process.exit(mi?.TL ? 0 : 3);
