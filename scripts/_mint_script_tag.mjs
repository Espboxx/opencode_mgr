/**
 * Load interpreter via <script> text injection instead of window.eval,
 * so Error stacks / sourceURL look more like real page script tags.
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
  assertMiAcceptsToken,
  buildMi613eParams,
} from "../src/protocolLoginZero.js";
import {
  createFingerprintEnv,
  OPENAUTH,
  RPC,
  CHROME_UA,
} from "../src/env.js";
import { parseAccounts } from "../src/accountParser.js";

const S = "C:/Users/93715/AppData/Local/Temp/grok-goal-01f64fa3363a/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
installProxy(resolveProxy());

const jar = new CookieJar();
const authUrl = OPENAUTH.authorizeBase + "st" + Math.random().toString(36).slice(2);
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
  if (t) try { w.document.cookie = t + "; path=/"; } catch {}
}

// Inject interpreter as script element with sourceURL
const script = w.document.createElement("script");
script.textContent =
  pack.interpreter +
  "\n//# sourceURL=https://www.gstatic.com/_/mss/boq-identity/_/js/k=boq-identity.AccountsSignInUi.en.x/am=AAA/d=1/rs=A:botguard.js\n";
try {
  w.document.head.appendChild(script);
} catch (e) {
  w.eval(pack.interpreter);
}

// Also try Function with sourceURL
if (!w.botguard?.a) {
  try {
    w.eval(
      pack.interpreter +
        "\n//# sourceURL=https://www.gstatic.com/_/mss/boq-identity/botguard.js\n"
    );
  } catch (e) {
    console.log("eval fail", e.message);
  }
}

let id = w.document.querySelector("#identifierId");
if (!id) {
  id = w.document.createElement("input");
  id.id = "identifierId";
  w.document.body.appendChild(id);
}
for (let i = 0; i < acc.email.length; i++) {
  id.value = acc.email.slice(0, i + 1);
  id.setAttribute("data-initial-value", id.value);
  try {
    id.dispatchEvent(new w.Event("input", { bubbles: true }));
  } catch {}
  await new Promise((r) => setTimeout(r, 10));
}
id.value = acc.email;
id.setAttribute("data-initial-value", acc.email);

const bg = w.botguard;
const emptyFns = [() => {}, () => {}, () => {}, () => {}];
const token = await new Promise((resolve) => {
  if (!bg?.a) return resolve({ err: "no a", keys: Object.keys(bg || {}) });
  const t = setTimeout(() => resolve({ err: "timeout" }), 18000);
  let snap = null;
  const ret = bg.a(
    pack.program,
    (s) => {
      if (typeof s === "function") snap = s;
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
    if (Array.isArray(ret) && typeof ret[0] === "function") {
      try {
        const s = ret[0](() => {});
        if (typeof s === "string" && s.startsWith("!") && s.length > 800) {
          clearTimeout(t);
          return resolve({ token: s, via: "ret0", len: s.length });
        }
      } catch {}
    }
    if (typeof snap === "function") {
      snap((tok) => {
        clearTimeout(t);
        resolve({
          token: String(tok),
          via: "async",
          len: String(tok).length,
          bang: String(tok).startsWith("!") && String(tok).length > 800,
        });
      }, [null, null, null, null]);
    } else {
      clearTimeout(t);
      resolve({ err: "no snap" });
    }
  }, 5000);
});

const out = {
  hasBg: typeof bg?.a,
  bgKeys: Object.keys(bg || {}),
  mint: token,
  stackSample: (() => {
    try {
      return String(new w.Error("x").stack).slice(0, 200);
    } catch (e) {
      return e.message;
    }
  })(),
};

if (token?.token?.startsWith?.("!") || token?.bang) {
  const tok = token.token;
  const miParams = buildMi613eParams({
    email: acc.email,
    bgToken: tok,
    wiz,
  });
  const miUrl = batchUrl({
    rpcids: RPC.email,
    sourcePath: RPC.sourceIdentifier,
    fSid: wiz.fSid,
    bl: wiz.bl,
    dsh: wiz.dsh,
    hl: "zh-CN",
  });
  const miBody = batchBody(RPC.email, miParams, wiz.at);
  const miRes = await googleBatch(jar, {
    url: miUrl,
    dsh: wiz.dsh,
    body: miBody,
    referer: pageUrl,
  });
  const text = await miRes.text();
  out.mi = {
    ...assertMiAcceptsToken(text),
    status: miRes.status,
    engine: "jsdom",
  };
  const accept = {
    engine: "jsdom",
    bang: true,
    tokenLen: tok.length,
    tokenHead: tok.slice(0, 48),
    ...out.mi,
    miStatus: miRes.status,
    ts: Date.now(),
    via: "script_tag_sourceURL",
  };
  writeFileSync(S + "/mint-accept-script-tag.json", JSON.stringify(accept, null, 2));
  if (out.mi.TL) {
    writeFileSync(S + "/mint-accept.json", JSON.stringify(accept, null, 2));
  }
}

writeFileSync(S + "/mint_script_tag.json", JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
process.exit(out.mi?.TL ? 0 : 1);
