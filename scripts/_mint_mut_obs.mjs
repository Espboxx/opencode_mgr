/**
 * Non-invasive MutationObserver + post-mint inventory.
 * Does NOT wrap createElement/Date/crypto (those poison bang).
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
        midHex: buf.subarray(5, 48).toString("hex"),
        bodyHex: buf.subarray(i + 5, Math.min(i + 45, buf.length)).toString("hex"),
      };
  }
  return { hasAAAA: tok?.includes("AAAA"), len: tok?.length };
}

const jar = new CookieJar();
const authUrl =
  OPENAUTH.authorizeBase + "mo" + Math.random().toString(36).slice(2);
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

const added = [];
const counts = {};
try {
  const mo = new w.MutationObserver((muts) => {
    for (const m of muts) {
      for (const n of m.addedNodes || []) {
        const tag = n.tagName?.toLowerCase?.() || n.nodeName;
        if (!tag || tag === "#text" || tag === "#comment") continue;
        counts[tag] = (counts[tag] || 0) + 1;
        if (added.length < 50) added.push(tag);
      }
    }
  });
  mo.observe(w.document.documentElement, {
    childList: true,
    subtree: true,
  });
} catch (e) {
  counts._moErr = e.message;
}

const el =
  w.document.querySelector("#identifierId") ||
  w.document.createElement("input");
if (!el.id) {
  el.id = "identifierId";
  w.document.body.appendChild(el);
}
el.value = acc.email;
el.setAttribute("data-initial-value", acc.email);

// inventory before
const beforeTags = {};
for (const n of w.document.querySelectorAll("*")) {
  const t = n.tagName.toLowerCase();
  beforeTags[t] = (beforeTags[t] || 0) + 1;
}

w.eval(pack.interpreter);
const bg = w.botguard;
const emptyFns = [() => {}, () => {}, () => {}, () => {}];
if (typeof bg?.f === "function") {
  try {
    bg.f(() => {});
  } catch {}
}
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
  try {
    if (typeof bg.f === "function") bg.f(() => {});
  } catch {}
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
  }, 4500);
});

const afterTags = {};
for (const n of w.document.querySelectorAll("*")) {
  const t = n.tagName.toLowerCase();
  afterTags[t] = (afterTags[t] || 0) + 1;
}
const delta = {};
for (const t of new Set([...Object.keys(beforeTags), ...Object.keys(afterTags)])) {
  const d = (afterTags[t] || 0) - (beforeTags[t] || 0);
  if (d) delta[t] = d;
}

// canvases / media inventory
const canvases = [...w.document.querySelectorAll("canvas")].map((c) => ({
  w: c.width,
  h: c.height,
}));
const media = {
  audio: w.document.querySelectorAll("audio").length,
  video: w.document.querySelectorAll("video").length,
  iframe: w.document.querySelectorAll("iframe").length,
  span: w.document.querySelectorAll("span").length,
  a: w.document.querySelectorAll("a").length,
  script: w.document.querySelectorAll("script").length,
};

// layout vector chrome shape
const layoutChromeShape = [
  9,
  1,
  w.devicePixelRatio,
  [null, SCREEN_PROPS.height * w.devicePixelRatio, SCREEN_PROPS.width * w.devicePixelRatio],
  [null, w.innerHeight, w.innerWidth],
  [1, 1, null, 1],
  [0, 0, 0],
];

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
  mi = {
    status: res.status,
    ...assertMiAcceptsToken(await res.text()),
  };
}

// shipped path too
process.env.BOTGUARD_COLLECT_MS = "4500";
const shipped = await mintBotguardToken({
  ...pack,
  pageUrl,
  email: acc.email,
  html,
  cookie: jar.header(pageUrl),
});
let sMi = null;
if (shipped.token?.startsWith("!")) {
  const p = buildMi613eParams({
    email: acc.email,
    bgToken: shipped.token,
    wiz,
  });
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
  sMi = {
    status: res.status,
    ...assertMiAcceptsToken(await res.text()),
  };
}

const out = {
  programPrefix: pack.program.slice(0, 4),
  programLen: pack.program.length,
  keys: bg ? Object.keys(bg) : null,
  surface: {
    dpr: w.devicePixelRatio,
    outer: [w.outerWidth, w.outerHeight, w.innerWidth, w.innerHeight],
    screen: [w.screen.width, w.screen.height],
    WINDOW_METRICS,
  },
  layoutChromeShape,
  layoutChromeObserved:
    "[9,1,1.5,[null,2160,3840],[null,904,1525],[1,1,null,1],[0,0,0]]",
  mut: { added, counts, delta, media, canvases },
  manual: { bang: !!tok?.startsWith("!"), r52: r52(tok), mi },
  shipped: {
    bang: shipped.bang,
    r52: r52(shipped.token),
    mi: sMi,
    len: shipped.token?.length,
  },
};
writeFileSync(S + "/mint_mut_obs.json", JSON.stringify(out, null, 2));
writeFileSync(
  S + "/mint-accept.json",
  JSON.stringify(
    {
      engine: "jsdom",
      bang: !!shipped.bang,
      tokenLen: shipped.token?.length,
      hasAAAA: String(shipped.token || "").includes("AAAA"),
      r52: r52(shipped.token),
      ...sMi,
      miStatus: sMi?.status,
      via: "mint_mut_obs_shipped",
      programPrefix: pack.program.slice(0, 4),
      ts: Date.now(),
    },
    null,
    2
  )
);
console.log(JSON.stringify(out, null, 2));
process.exit(sMi?.TL || mi?.TL ? 0 : 3);
