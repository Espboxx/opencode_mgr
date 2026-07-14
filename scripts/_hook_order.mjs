/**
 * Why jsdom botguard never reads navigator.userAgent / Date.now while chrome does.
 * Compare: install order (hooks BEFORE vs AFTER interpreter eval).
 * Chrome installs botguard via page scripts first, then we hook, then mint.
 * jsdom: we hook, then eval interpreter, then mint — maybe interpreter captures Date.now ref at eval time.
 */
import { readFileSync, writeFileSync } from "node:fs";
import {
  CookieJar, resolveProxy, installProxy, jarFetch, absUrl,
} from "../src/httpJar.js";
import { extractBotguardPack } from "../src/botguardMint.js";
import { createFingerprintEnv, OPENAUTH } from "../src/env.js";
import { parseAccounts } from "../src/accountParser.js";

const SCRATCH =
  "C:/Users/93715/AppData/Local/Temp/grok-goal-67a1457cd9bc/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
installProxy(resolveProxy());

const jar = new CookieJar();
const authUrl = OPENAUTH.authorizeBase + "or" + Math.random().toString(36).slice(2);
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

async function run(order) {
  const { window: w } = await createFingerprintEnv({ url: loc });
  let uaHits = 0;
  let dateHits = 0;
  const installHooks = () => {
    const d = Object.getOwnPropertyDescriptor(w.Navigator.prototype, "userAgent");
    if (d?.get) {
      Object.defineProperty(w.Navigator.prototype, "userAgent", {
        configurable: true,
        enumerable: true,
        get() {
          uaHits++;
          return d.get.call(this);
        },
      });
    }
    const OD = w.Date.now;
    w.Date.now = function () {
      dateHits++;
      return OD();
    };
  };

  if (order === "hook-then-interp") {
    installHooks();
    w.eval(pack.interpreter);
  } else {
    // match chrome: interp first (via page), then hook, then mint
    w.eval(pack.interpreter);
    uaHits = 0;
    dateHits = 0;
    installHooks();
  }

  const el = w.document.createElement("input");
  el.id = "identifierId";
  el.type = "text";
  w.document.body.appendChild(el);
  el.value = acc.email;
  el.setAttribute("data-initial-value", acc.email);

  // reset after typing setup
  uaHits = 0;
  dateHits = 0;

  const token = await new Promise((resolve) => {
    const t = setTimeout(() => resolve(null), 16000);
    let snap = null;
    w.botguard.a(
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
      [() => {}, () => {}, () => {}, () => {}]
    );
    setTimeout(() => {
      if (typeof snap === "function") {
        snap((tok) => {
          clearTimeout(t);
          resolve(tok);
        }, [null, null, null, null]);
      } else {
        clearTimeout(t);
        resolve(null);
      }
    }, 4000);
  });

  return {
    order,
    uaHits,
    dateHits,
    bang: !!(token && String(token).startsWith("!") && token.length > 800),
    tokenLen: token?.length,
  };
}

const a = await run("hook-then-interp");
const b = await run("interp-then-hook");
const out = { a, b };
writeFileSync(SCRATCH + "/hook_order.json", JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
