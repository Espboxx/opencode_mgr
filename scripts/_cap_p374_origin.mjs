/**
 * Capture how Chrome builds MI613e p37[4] — hook btoa / JSON.stringify / fetch.
 */
import puppeteer from "puppeteer";
import { writeFileSync } from "node:fs";

const SCRATCH = "C:/Users/93715/AppData/Local/Temp/grok-goal-67a1457cd9bc/implementer";
const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const EMAIL = "vincentsinhadedo@rogurgaonkvs.in";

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
  window.__P374 = { btoa: [], stringify: [], xhr: null };

  const ob = btoa.bind(window);
  window.btoa = (x) => {
    const r = ob(x);
    if (r.length >= 80 && r.length <= 100) {
      window.__P374.btoa.push({ len: r.length, r, xin: String(x).slice(0, 80) });
    }
    return r;
  };

  const os = JSON.stringify.bind(JSON);
  JSON.stringify = function (v, ...rest) {
    const s = os(v, ...rest);
    // look for 88-char B-prefixed base64 in output
    if (typeof s === "string" && s.includes("identity-signin-identifier")) {
      const m = s.match(/"(B[A-Za-z0-9+/]{80,95}={0,2})"/);
      if (m) {
        window.__P374.stringify.push({
          match: m[1],
          sample: s.slice(0, 200),
          keys: v && typeof v === "object" ? Object.keys(v).slice(0, 20) : typeof v,
        });
        // try walk for exact field
        const walk = (n, path) => {
          if (!n || window.__P374.foundPath) return;
          if (typeof n === "string" && n === m[1]) {
            window.__P374.foundPath = path;
            return;
          }
          if (Array.isArray(n)) {
            for (let i = 0; i < n.length; i++) walk(n[i], path + "[" + i + "]");
          } else if (typeof n === "object") {
            for (const k of Object.keys(n)) walk(n[k], path + "." + k);
          }
        };
        walk(v, "root");
      }
    }
    return s;
  };
});

const client = await page.createCDPSession();
await client.send("Fetch.enable", {
  patterns: [{ urlPattern: "*batchexecute*", requestStage: "Request" }],
});

let captured = null;
client.on("Fetch.requestPaused", async (ev) => {
  const { requestId, request } = ev;
  const post = request.postData || "";
  if (post.includes("MI613e") && !captured) {
    const inner = JSON.parse(JSON.parse(new URLSearchParams(post).get("f.req"))[0][0][1]);
    captured = {
      p374: inner[37]?.[4],
      dsh: inner[37]?.[0],
      tokenHead: String(inner[37]?.[2]?.[0]?.[1] || "").slice(0, 40),
      cookies: request.headers.cookie || request.headers.Cookie,
      headers: request.headers,
    };
    writeFileSync(SCRATCH + "/p374_live_capture.json", JSON.stringify(captured, null, 2));
    console.log("MI p37[4]", captured.p374);
  }
  await client.send("Fetch.continueRequest", { requestId });
});

const authUrl =
  "https://auth.opencode.ai/authorize?client_id=app&redirect_uri=" +
  encodeURIComponent("https://opencode.ai/auth/callback") +
  "&response_type=code&state=t" +
  Math.random().toString(36).slice(2);
await page.goto(authUrl, { waitUntil: "networkidle2", timeout: 60000 });
const gl = await page.waitForSelector('a[href*="/google/authorize"]', { timeout: 8000 });
await Promise.all([
  page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: 60000 }).catch(() => {}),
  gl.click(),
]);
await page.waitForSelector("#identifierId", { visible: true, timeout: 30000 });
await new Promise((r) => setTimeout(r, 2000));

// probe before submit
const pre = await page.evaluate(() => {
  const out = { btoa: window.__P374?.btoa?.slice(-10), bgKeys: Object.keys(window.botguard || {}) };
  // scan WIZ_global_data
  try {
    out.wizKeys = Object.keys(window.WIZ_global_data || {}).slice(0, 40);
  } catch {}
  // search for 88-char in various globals
  const found = [];
  const scan = (obj, path, depth) => {
    if (depth > 2 || !obj || found.length > 15) return;
    try {
      for (const k of Object.keys(obj)) {
        let v;
        try {
          v = obj[k];
        } catch {
          continue;
        }
        if (typeof v === "string" && v.length >= 84 && v.length <= 92 && /^[A-Za-z0-9+/=]+$/.test(v)) {
          found.push({ path: path + "." + k, len: v.length, v: v.slice(0, 40) });
        }
      }
    } catch {}
  };
  scan(window, "window", 0);
  scan(window.botguard || {}, "botguard", 0);
  scan(window.WIZ_global_data || {}, "WIZ", 0);
  out.found = found;
  return out;
});
console.log("pre", JSON.stringify(pre, null, 2));

await page.type("#identifierId", EMAIL, { delay: 15 });
await page.keyboard.press("Enter");
await page.waitForSelector('input[type="password"]', { visible: true, timeout: 45000 }).catch(() => {});
await new Promise((r) => setTimeout(r, 1500));

const post = await page.evaluate(() => ({
  btoa: window.__P374?.btoa,
  stringify: window.__P374?.stringify,
  foundPath: window.__P374?.foundPath,
}));
writeFileSync(SCRATCH + "/p374_hooks.json", JSON.stringify({ pre, post, captured }, null, 2));
console.log("hooks", JSON.stringify(post, null, 2));
console.log("captured", captured);
await browser.close();
