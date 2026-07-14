import { createFingerprintEnv, CHROME_UA } from "../src/env.js";
import { extractBotguardPack } from "../src/botguardMint.js";
import { CookieJar, resolveProxy, installProxy, jarFetch, absUrl } from "../src/httpJar.js";
import { OPENAUTH } from "../src/env.js";

installProxy(resolveProxy());
const jar = new CookieJar();
const authUrl = OPENAUTH.authorizeBase + "u2" + Math.random().toString(36).slice(2);
let r = await jarFetch(jar, authUrl);
r = await jarFetch(jar, OPENAUTH.googleAuthorize, { referer: authUrl });
let loc = absUrl(OPENAUTH.googleAuthorize, r.headers.get("location"));
r = await jarFetch(jar, loc);
loc = absUrl(loc, r.headers.get("location"));
while (loc && r.status >= 300 && r.status < 400) {
  r = await jarFetch(jar, loc);
  const n = absUrl(loc, r.headers.get("location"));
  if (!n) break;
  loc = n;
}
const html = await r.text();
const pack = extractBotguardPack(html);
const { window: w } = await createFingerprintEnv({ url: loc });

// Put Proxy on navigator to catch ALL gets including internal
let hits = 0;
const realNav = w.navigator;
const proxied = new Proxy(realNav, {
  get(t, p, r) {
    if (p === "userAgent") hits++;
    const v = Reflect.get(t, p, r);
    return typeof v === "function" ? v.bind(t) : v;
  },
});
// Can't replace window.navigator easily if non-configurable — try
try {
  Object.defineProperty(w, "navigator", {
    configurable: true,
    enumerable: true,
    get() { return proxied; },
  });
} catch (e) {
  console.log("cannot redefine navigator", e.message);
}

// Also wrap own getter
const d = Object.getOwnPropertyDescriptor(realNav, "userAgent");
let getterHits = 0;
if (d?.get) {
  Object.defineProperty(realNav, "userAgent", {
    configurable: true,
    enumerable: true,
    get() {
      getterHits++;
      return d.get.call(this);
    },
  });
}

// Direct reads
console.log("direct", realNav.userAgent.slice(0, 40), "getterHits", getterHits);

w.eval(pack.interpreter);
const el = w.document.createElement("input");
el.id = "identifierId";
el.type = "text";
w.document.body.appendChild(el);
el.value = "test@example.com";
el.setAttribute("data-initial-value", el.value);

await new Promise((resolve) => {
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
      snap(() => resolve(), [null, null, null, null]);
    } else resolve();
  }, 4000);
});

// How does chrome resolve UA? Check if BotGuard uses navigator['userAgent'] vs .userAgent
const viaEval = w.eval(`(() => {
  let n = 0;
  const nav = navigator;
  const d = Object.getOwnPropertyDescriptor(nav, 'userAgent');
  // try alternate access patterns
  const patterns = {
    dot: nav.userAgent,
    bracket: nav['userAgent'],
    reflect: Reflect.get(nav, 'userAgent'),
    // ClientHints
    uad: nav.userAgentData ? JSON.stringify(nav.userAgentData.brands||[]) : null,
  };
  return { patterns, desc: d ? { get: !!d.get, cfg: d.configurable } : null };
})()`);

console.log(JSON.stringify({
  proxyHits: hits,
  getterHits,
  viaEval,
  CHROME_UA: CHROME_UA.slice(0, 40),
}, null, 2));
