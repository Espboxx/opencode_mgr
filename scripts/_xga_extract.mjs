/**
 * Extract xga / Error("ib") check from AccountsSignInUi gstatic bundle
 * and try minimal patches so eval completes in jsdom.
 */
import { readFileSync, writeFileSync } from "node:fs";
import {
  CookieJar,
  resolveProxy,
  installProxy,
  jarFetch,
  absUrl,
} from "../src/httpJar.js";
import { extractAccountsSignInUiScriptUrl } from "../src/botguardMint.js";
import {
  createFingerprintEnv,
  CHROME_UA,
  OPENAUTH,
} from "../src/env.js";
import { fetch as ufetch, getGlobalDispatcher } from "undici";

const S =
  "C:/Users/93715/AppData/Local/Temp/grok-goal-01f64fa3363a/implementer";
installProxy(resolveProxy());

const jar = new CookieJar();
const authUrl =
  OPENAUTH.authorizeBase + "xg" + Math.random().toString(36).slice(2);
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
const gstaticUrl = extractAccountsSignInUiScriptUrl(html);
if (!gstaticUrl) {
  console.log("no gstatic url");
  process.exit(2);
}

const res = await ufetch(gstaticUrl, {
  headers: {
    "User-Agent": CHROME_UA,
    Accept: "*/*",
    Referer: pageUrl,
    Cookie: jar.header(pageUrl) || "",
  },
  dispatcher: getGlobalDispatcher(),
});
const bundle = await res.text();

// locate Error("ib") and surrounding function
const ibIdx = bundle.indexOf('Error("ib")');
const ibIdx2 = bundle.indexOf("Error('ib')");
const hit = ibIdx >= 0 ? ibIdx : ibIdx2;
const around =
  hit >= 0
    ? bundle.slice(Math.max(0, hit - 400), hit + 200)
    : null;

// find xga=function or xga= definition nearby
const xgaDefs = [];
for (const re of [
  /xga\s*=\s*function\s*\([^)]*\)\s*\{[^}]{0,500}\}/g,
  /xga\s*=\s*\([^)]*\)\s*=>\s*[^;]{0,200}/g,
  /function\s+xga\s*\([^)]*\)\s*\{[\s\S]{0,800}?Error\(["']ib["']\)[\s\S]{0,200}?\}/g,
]) {
  const m = bundle.match(re);
  if (m) xgaDefs.push(...m.slice(0, 3));
}

// broader: text around "if(!xga"
const ifx = bundle.indexOf("if(!xga");
const ifx2 = bundle.indexOf("if(!xga(");
const ifAround =
  ifx >= 0
    ? bundle.slice(Math.max(0, ifx - 100), ifx + 300)
    : ifx2 >= 0
      ? bundle.slice(Math.max(0, ifx2 - 100), ifx2 + 300)
      : null;

// find Trusted Types usage near ib
const ttRefs = [];
for (const pat of [
  "trustedTypes",
  "TrustedHTML",
  "TrustedScript",
  "createPolicy",
  "isHTML",
  "isScript",
]) {
  let i = 0;
  let c = 0;
  while (c < 3 && i < bundle.length) {
    const j = bundle.indexOf(pat, i);
    if (j < 0) break;
    if (Math.abs(j - hit) < 5000 || hit < 0) {
      ttRefs.push({ pat, at: j, snip: bundle.slice(j, j + 80) });
      c++;
    }
    i = j + pat.length;
  }
}

// Patch strategies
const patches = [];

// P1: replace throw Error("ib") with no-op return
{
  let p = bundle;
  p = p.replace(/if\(!xga\(([^)]*)\)\)throw Error\(["']ib["']\);/g, "if(!xga($1)){/*ib*/};");
  p = p.replace(/if\(!xga\(([^)]*)\)\)throw Error\(["']ib["']\)/g, "if(!xga($1)){/*ib*/}");
  // broader throw Error("ib")
  p = p.replace(/throw Error\(["']ib["']\);/g, "/*throw ib*/;");
  p = p.replace(/throw Error\(["']ib["']\)/g, "/*throw ib*/null");
  patches.push({ name: "strip_throw_ib", code: p, changed: p !== bundle });
}

// P2: force xga = function(){return true}
{
  let p = bundle;
  // prepend override after first function scope is hard; instead replace xga definition start
  if (p.includes("xga=function")) {
    p = p.replace(
      /xga\s*=\s*function\s*\([^)]*\)\s*\{/,
      "xga=function(){return true;/*orig*/function __xga_dead(){"
    );
    // might break parse — also try simpler
  }
  // safer: inject at top
  p = "var xga=function(){return true;};\n" + bundle;
  patches.push({ name: "prepend_xga_true", code: p, changed: true });
}

// P3: strip throw only (minimal)
{
  let p = bundle.replace(/throw Error\(["']ib["']\);?/g, ";");
  patches.push({ name: "strip_throw_only", code: p, changed: p !== bundle });
}

const shell = html.replace(
  /<script\b([^>]*)\bsrc\s*=\s*(["'])[^"']*\2([^>]*)>\s*<\/script>/gi,
  ""
);

const results = [];
for (const pat of patches) {
  const { window: w } = await createFingerprintEnv({
    url: pageUrl,
    html: shell,
    userAgent: CHROME_UA,
  });
  // chrome-like trustedTypes isHTML always true for strings
  try {
    w.trustedTypes = {
      createPolicy: (name, rules = {}) => ({
        name,
        createHTML: rules.createHTML || ((s) => s),
        createScript: rules.createScript || ((s) => s),
        createScriptURL: rules.createScriptURL || ((s) => s),
      }),
      defaultPolicy: null,
      isHTML: () => true,
      isScript: () => true,
      isScriptURL: () => true,
      getAttributeType: () => null,
      getPropertyType: () => null,
      emptyHTML: "",
      emptyScript: "",
    };
  } catch {}

  let evalOk = false;
  let err = null;
  try {
    w.eval(pat.code);
    evalOk = true;
  } catch (e) {
    err = String(e.message || e).slice(0, 120);
  }
  results.push({
    name: pat.name,
    changed: pat.changed,
    evalOk,
    err,
    botguard: w.botguard ? Object.keys(w.botguard) : null,
    hasA: typeof w.botguard?.a === "function",
    BOQ: w.BOQ_loadedInitialJS,
    defaultASI: typeof w.default_AccountsSignInUi,
    // sample extra globals
    extra: Object.getOwnPropertyNames(w).filter((k) =>
      /BOQ|default_|Accounts|botguard|WIZ|AF_/i.test(k)
    ),
  });
  console.log(JSON.stringify(results[results.length - 1]));
}

const out = {
  gstaticUrl: gstaticUrl.slice(0, 120),
  bundleLen: bundle.length,
  ibAround: around,
  ifAround,
  xgaDefs: xgaDefs.slice(0, 5),
  ttRefs: ttRefs.slice(0, 10),
  results,
};
writeFileSync(S + "/xga_extract.json", JSON.stringify(out, null, 2));
// also save a small extract for reading
writeFileSync(
  S + "/xga_ib_around.txt",
  String(around || "") + "\n\n---\n\n" + String(ifAround || "")
);
console.log(
  JSON.stringify(
    {
      bundleLen: bundle.length,
      hasIb: hit >= 0,
      patchOk: results.filter((r) => r.evalOk).map((r) => r.name),
      patchHasA: results.filter((r) => r.hasA).map((r) => r.name),
    },
    null,
    2
  )
);
process.exit(results.some((r) => r.evalOk && r.hasA) ? 0 : 1);
