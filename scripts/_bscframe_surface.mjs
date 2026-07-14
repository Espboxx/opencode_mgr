/**
 * Compare bscframe iframe realm surfaces jsdom vs chrome-devtools reverse.
 * Chrome sample: topIsSelf=false, parentIsTop=true, empty body, separate Date/Fn/Perf,
 * webdriver true (CDP), cookie OTZ, origin accounts.google.com.
 */
import { writeFileSync } from "node:fs";
import { createFingerprintEnv, CHROME_UA } from "../src/env.js";

const S =
  "C:/Users/93715/AppData/Local/Temp/grok-goal-9fa9d0f211cd/implementer";

const { window: w } = await createFingerprintEnv({
  url: "https://accounts.google.com/v3/signin/identifier",
  html: "<!doctype html><html><head></head><body></body></html>",
  userAgent: CHROME_UA,
});

// seed OTZ like chrome
try {
  w.document.cookie = "OTZ=8685782_24_24__24_; path=/; domain=.google.com";
} catch {
  try {
    w.document.cookie = "OTZ=8685782_24_24__24_; path=/";
  } catch {}
}

const f = w.document.createElement("iframe");
let loads = 0;
f.addEventListener("load", () => {
  loads++;
});

const done = new Promise((resolve) => {
  f.addEventListener("load", () => resolve("load"), { once: true });
  setTimeout(() => resolve("timeout"), 2000);
});
f.src = "/_/bscframe";
w.document.body.appendChild(f);
const how = await done;
// allow second load window
await new Promise((r) => setTimeout(r, 100));

let sample = null;
try {
  const cw = f.contentWindow;
  const cd = f.contentDocument;
  sample = {
    how,
    loads,
    href: String(cw?.location?.href || "").slice(0, 100),
    rs: cd?.readyState,
    sameDate: cw?.Date === w.Date,
    sameFn: cw?.Function === w.Function,
    samePerf: cw?.performance === w.performance,
    hasChrome: typeof cw?.chrome,
    webdriver: cw?.navigator?.webdriver,
    ua: String(cw?.navigator?.userAgent || "").slice(0, 60),
    title: cd?.title,
    bodyHTML: String(cd?.body?.innerHTML || "").slice(0, 80),
    docEl: cd?.documentElement?.tagName,
    cookie: String(cd?.cookie || "").slice(0, 60),
    origin: cw?.location?.origin,
    parentIsTop: cw?.parent === w,
    topIsSelf: cw?.top === cw,
    topIsParent: cw?.top === w,
    selfIsWindow: cw?.self === cw,
    framesLen: cw?.frames?.length,
    dateNowType: typeof cw?.Date?.now,
    newDate: (() => {
      try {
        return new cw.Date() instanceof cw.Date;
      } catch (e) {
        return String(e);
      }
    })(),
    // extra probes BG may use
    closed: f.contentWindow?.closed,
    frameElement: (() => {
      try {
        return cw.frameElement === f;
      } catch (e) {
        return String(e);
      }
    })(),
    locationToString: String(cw?.location),
  };
} catch (e) {
  sample = { err: String(e), loads };
}

const chromeRef = {
  href: "https://accounts.google.com/_/bscframe",
  rs: "complete",
  sameDate: false,
  sameFn: false,
  samePerf: false,
  hasChrome: "object",
  webdriver: true,
  title: "",
  bodyHTML: "",
  docEl: "HTML",
  cookieHasOtz: true,
  origin: "https://accounts.google.com",
  parentIsTop: true,
  topIsSelf: false,
  topIsParent: true,
  selfIsWindow: true,
  framesLen: 0,
  dateNowType: "function",
  newDate: true,
  loads: 1,
};

const delta = {};
for (const [k, v] of Object.entries(chromeRef)) {
  if (k === "cookieHasOtz") {
    const ok = /OTZ=/.test(sample?.cookie || "");
    if (!ok) delta.cookie = { chrome: "has OTZ", jsdom: sample?.cookie };
    continue;
  }
  if (sample?.[k] !== v) delta[k] = { chrome: v, jsdom: sample?.[k] };
}

const out = { sample, chromeRef, delta };
writeFileSync(S + "/bscframe_surface.json", JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
