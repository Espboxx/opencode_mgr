/**
 * Log every canvas getContext / toDataURL / getImageData size during jsdom mint.
 */
import { readFileSync, writeFileSync } from "node:fs";
import {
  CookieJar, resolveProxy, installProxy, jarFetch, absUrl, batchUrl, batchBody, googleBatch,
} from "../src/httpJar.js";
import { extractBotguardPack, extractWizContext } from "../src/botguardMint.js";
import { createFingerprintEnv, OPENAUTH, RPC } from "../src/env.js";
import { assertMiAcceptsToken, buildMi613eParams } from "../src/protocolLoginZero.js";
import { parseAccounts } from "../src/accountParser.js";

const SCRATCH =
  "C:/Users/93715/AppData/Local/Temp/grok-goal-67a1457cd9bc/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
installProxy(resolveProxy());

const jar = new CookieJar();
const authUrl = OPENAUTH.authorizeBase + "cv" + Math.random().toString(36).slice(2);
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
const pack = extractBotguardPack(html);
const cookie = jar.header(pageUrl);

const { window: w } = await createFingerprintEnv({ url: pageUrl });
for (const part of (cookie || "").split(";")) {
  const t = part.trim();
  if (t) try { w.document.cookie = t + "; path=/"; } catch {}
}

const log = [];
const origGC = w.HTMLCanvasElement.prototype.getContext;
w.HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
  log.push({ k: "getContext", type: String(type), w: this.width, h: this.height });
  const ctx = origGC.call(this, type, ...rest);
  if (ctx && String(type).toLowerCase() === "2d") {
    const ogi = ctx.getImageData?.bind(ctx);
    if (ogi) {
      ctx.getImageData = function (sx, sy, sw, sh, ...r) {
        log.push({ k: "getImageData", sx, sy, sw, sh, cw: this.canvas?.width, ch: this.canvas?.height });
        return ogi(sx, sy, sw, sh, ...r);
      };
    }
  }
  if (ctx && String(type).toLowerCase().includes("webgl")) {
    const orp = ctx.readPixels?.bind(ctx);
    if (orp) {
      ctx.readPixels = function (x, y, w0, h0, f, t, p, ...r) {
        log.push({ k: "readPixels", x, y, w: w0, h: h0 });
        return orp(x, y, w0, h0, f, t, p, ...r);
      };
    }
  }
  return ctx;
};
const origTD = w.HTMLCanvasElement.prototype.toDataURL;
w.HTMLCanvasElement.prototype.toDataURL = function (type, ...rest) {
  const r = origTD.call(this, type, ...rest);
  log.push({ k: "toDataURL", type: type || "png", w: this.width, h: this.height, len: r?.length });
  return r;
};

w.eval(pack.interpreter);
const el = w.document.createElement("input");
el.id = "identifierId";
el.type = "text";
w.document.body.appendChild(el);
el.value = acc.email;
el.setAttribute("data-initial-value", acc.email);

const token = await new Promise((resolve) => {
  const t = setTimeout(() => resolve(null), 18000);
  let snap = null;
  w.botguard.a(
    pack.program,
    (s) => { if (typeof s === "function") snap = s; },
    true,
    undefined,
    () => {},
    [[], []],
    "",
    false,
    [() => {}, () => {}, () => {}, () => {}]
  );
  setTimeout(() => {
    if (typeof snap === "function") {
      snap((tok) => { clearTimeout(t); resolve(tok); }, [null, null, null, null]);
    } else {
      clearTimeout(t);
      resolve(null);
    }
  }, 4500);
});

let accept = null;
if (token && String(token).startsWith("!") && token.length > 800) {
  const miParams = buildMi613eParams({ email: acc.email, bgToken: token, wiz });
  const miUrl = batchUrl({
    rpcids: RPC.email,
    sourcePath: RPC.sourceIdentifier,
    fSid: wiz.fSid,
    bl: wiz.bl,
    dsh: wiz.dsh,
    hl: "zh-CN",
  });
  const miBody = batchBody(RPC.email, miParams, wiz.at);
  const miRes = await googleBatch(jar, { url: miUrl, dsh: wiz.dsh, body: miBody, referer: pageUrl });
  accept = assertMiAcceptsToken(await miRes.text());
}

const out = {
  log,
  logN: log.length,
  bang: !!(token && String(token).startsWith("!")),
  tokenLen: token?.length,
  accept,
};
writeFileSync(SCRATCH + "/canvas_ops_mint.json", JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
