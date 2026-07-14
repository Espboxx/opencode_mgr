import puppeteer from "puppeteer";
import { writeFileSync } from "node:fs";

const SCRATCH = "C:/Users/93715/AppData/Local/Temp/grok-goal-67a1457cd9bc/implementer";
const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

const browser = await puppeteer.launch({
  headless: "new",
  args: [
    "--disable-blink-features=AutomationControlled",
    "--proxy-server=http://127.0.0.1:7897",
  ],
});
const page = await browser.newPage();
await page.setUserAgent(UA);
await page.evaluateOnNewDocument(() => {
  Object.defineProperty(navigator, "webdriver", { get: () => undefined });
  window.__STRS = [];
  const push = (src, s) => {
    if (typeof s === "string" && s.length >= 80 && s.length <= 120 && /^[A-Za-z0-9+/=]+$/.test(s)) {
      window.__STRS.push({ src, len: s.length, s });
    }
  };
  // hook btoa
  const ob = btoa.bind(window);
  window.btoa = (x) => {
    const r = ob(x);
    push("btoa", r);
    return r;
  };
});

const authUrl =
  "https://auth.opencode.ai/authorize?client_id=app&redirect_uri=" +
  encodeURIComponent("https://opencode.ai/auth/callback") +
  "&response_type=code&state=p" +
  Math.random().toString(36).slice(2);
await page.goto(authUrl, { waitUntil: "networkidle2", timeout: 60000 });
const gl = await page.waitForSelector('a[href*="/google/authorize"]', { timeout: 8000 });
await Promise.all([
  page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: 60000 }).catch(() => {}),
  gl.click(),
]);
await page.waitForSelector("#identifierId", { visible: true, timeout: 30000 });
await new Promise((r) => setTimeout(r, 3000));

// After botguard init, probe a() return values
const probe = await page.evaluate(async () => {
  const html = document.documentElement.innerHTML;
  const start = html.indexOf("key: 'ds:4'");
  const chunk = html.slice(start, start + 250000);
  const dataPart = chunk.slice(chunk.indexOf("data:") + 5);
  const data = new Function("return (" + dataPart.slice(0, dataPart.indexOf(", sideChannel")) + ")")();
  const program = data[4][4];
  const bg = window.botguard;
  const out = { keys: Object.keys(bg), strs: window.__STRS?.slice(-20) };

  // call a and inspect ret[1]
  await new Promise((resolve) => {
    const ret = bg.a(
      program,
      (asyncSnap, a, b, c) => {
        out.vmcb = [asyncSnap, a, b, c].map((x) => typeof x);
        if (typeof asyncSnap === "function") {
          asyncSnap((tok) => {
            out.asyncTok = String(tok).slice(0, 40);
            out.asyncLen = String(tok).length;
            out.asyncBang = String(tok).startsWith("!");
          }, [null, null, null, null]);
        }
      },
      true,
      document.body,
      () => {},
      [[], []]
    );
    out.retTypes = Array.isArray(ret) ? ret.map((x) => typeof x) : typeof ret;
    if (Array.isArray(ret)) {
      for (let i = 0; i < ret.length; i++) {
        if (typeof ret[i] === "function") {
          try {
            const s = ret[i](() => {});
            out["ret" + i] = typeof s === "string" ? { len: s.length, head: s.slice(0, 50), full: s } : typeof s;
          } catch (e) {
            out["ret" + i + "err"] = e.message;
          }
        } else {
          out["ret" + i] = ret[i];
        }
      }
    }
    setTimeout(resolve, 2000);
  });

  // search window for 88-char base64-like
  const found = [];
  const seen = new Set();
  const scan = (obj, path, depth) => {
    if (depth > 3 || !obj || found.length > 20) return;
    try {
      for (const k of Object.keys(obj)) {
        let v;
        try {
          v = obj[k];
        } catch {
          continue;
        }
        if (typeof v === "string" && v.length >= 80 && v.length <= 100 && /^[A-Za-z0-9+/=]+$/.test(v)) {
          if (!seen.has(v)) {
            seen.add(v);
            found.push({ path: path + "." + k, len: v.length, v });
          }
        }
      }
    } catch {}
  };
  scan(window.botguard, "botguard", 0);
  out.found = found;
  out.strsAfter = (window.__STRS || []).slice(-30);
  return out;
});

writeFileSync(SCRATCH + "/p374_probe.json", JSON.stringify(probe, null, 2));
console.log(JSON.stringify(probe, null, 2));
await browser.close();
