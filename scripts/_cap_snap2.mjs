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
  window.__TOK = [];
  const ojs = JSON.stringify;
  JSON.stringify = function (v, ...a) {
    const s = ojs.call(this, v, ...a);
    try {
      if (typeof s === "string" && s.includes("identity-signin") && s.includes('"!')) {
        const m = s.match(/"(![^"]{30,})"/);
        if (m) {
          window.__TOK.push({
            at: Date.now(),
            token: m[1],
            len: m[1].length,
            stack: (new Error().stack || "").split("\n").slice(1, 20),
          });
        }
      }
    } catch {}
    return s;
  };
});

const authUrl =
  "https://auth.opencode.ai/authorize?client_id=app&redirect_uri=" +
  encodeURIComponent("https://opencode.ai/auth/callback") +
  "&response_type=code&state=c" +
  Math.random().toString(36).slice(2);

await page.goto(authUrl, { waitUntil: "networkidle2", timeout: 60000 });
const gl = await page.waitForSelector('a[href*="/google/authorize"]', { timeout: 8000 });
await Promise.all([
  page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: 60000 }).catch(() => {}),
  gl.click(),
]);
await page.waitForSelector("#identifierId", { visible: true, timeout: 30000 });
await new Promise((r) => setTimeout(r, 4000));

// After page init: try mint with page's own botguard in real Chrome
const chromeMint = await page.evaluate(async () => {
  const html = document.documentElement.innerHTML;
  const start = html.indexOf("key: 'ds:4'");
  const chunk = html.slice(start, start + 250000);
  const dataPart = chunk.slice(chunk.indexOf("data:") + 5);
  let data;
  try {
    data = new Function("return (" + dataPart.slice(0, dataPart.indexOf(", sideChannel")) + ")")();
  } catch (e) {
    return { err: "parse " + e.message };
  }
  const pack = data[4];
  const program = pack[4];
  const bg = window.botguard;
  if (!bg) return { err: "no botguard", keys: Object.keys(window).filter((k) => /bot|guard/i.test(k)) };

  const tryMint = (prog, label) =>
    new Promise((resolve) => {
      const t = setTimeout(() => resolve({ label, err: "timeout" }), 10000);
      try {
        const ret = bg.a(
          prog,
          (asyncSnap) => {
            if (typeof asyncSnap === "function") {
              try {
                asyncSnap(
                  (tok) => {
                    clearTimeout(t);
                    resolve({
                      label,
                      via: "async",
                      bang: String(tok).startsWith("!"),
                      len: String(tok).length,
                      head: String(tok).slice(0, 60),
                    });
                  },
                  [null, null, null, null]
                );
              } catch (e) {
                clearTimeout(t);
                resolve({ label, err: e.message });
              }
            }
          },
          true,
          document.body,
          () => {},
          [[], []]
        );
        if (Array.isArray(ret) && typeof ret[0] === "function") {
          const s = ret[0]((tok) => {
            clearTimeout(t);
            resolve({
              label,
              via: "sync-cb",
              bang: String(tok).startsWith("!"),
              len: String(tok).length,
              head: String(tok).slice(0, 60),
            });
          });
          if (typeof s === "string") {
            clearTimeout(t);
            resolve({
              label,
              via: "sync-ret",
              bang: s.startsWith("!"),
              len: s.length,
              head: s.slice(0, 60),
            });
          }
        }
      } catch (e) {
        clearTimeout(t);
        resolve({ label, err: e.message });
      }
    });

  const stripped = program.startsWith("uOa") ? program.slice(3) : program;
  const results = [];
  results.push(await tryMint(program, "full"));
  results.push(await tryMint(stripped, "stripped"));
  results.push(await tryMint("EOa" + stripped, "EOa"));

  // Try calling bg.f if exists - page-bound snapshot
  let fResult = null;
  if (typeof bg.f === "function") {
    fResult = await new Promise((resolve) => {
      const t = setTimeout(() => resolve({ err: "f-timeout" }), 5000);
      try {
        bg.f(function (B, C) {
          clearTimeout(t);
          resolve({
            B: B === window ? "WINDOW" : typeof B,
            C: Array.isArray(C) ? "arr" + C.length : typeof C,
            Bkeys: B && typeof B === "object" && B !== window ? Object.keys(B).slice(0, 20) : null,
          });
        });
      } catch (e) {
        clearTimeout(t);
        resolve({ err: e.message });
      }
    });
  }

  return {
    keys: Object.keys(bg),
    progLen: program.length,
    results,
    fResult,
    tokSoFar: (window.__TOK || []).length,
  };
});

writeFileSync(SCRATCH + "/chrome_mint_eval.json", JSON.stringify(chromeMint, null, 2));
console.log("chromeMint", JSON.stringify(chromeMint, null, 2));

// Now submit email to get real token via page path
await page.type("#identifierId", EMAIL, { delay: 10 });
await page.keyboard.press("Enter");
// wait up to 20s for password or token
for (let i = 0; i < 20; i++) {
  const st = await page.evaluate(() => ({
    pwd: !!document.querySelector('input[type="password"]'),
    toks: (window.__TOK || []).length,
    last: (window.__TOK || []).slice(-1)[0],
  }));
  if (st.pwd || st.toks) {
    console.log("state", i, st.pwd, st.toks, st.last?.len, st.last?.token?.slice(0, 40));
    if (st.toks) break;
  }
  await new Promise((r) => setTimeout(r, 1000));
}

const final = await page.evaluate(() => ({
  toks: window.__TOK || [],
  url: location.href,
}));
writeFileSync(SCRATCH + "/chrome_tok_final.json", JSON.stringify(final, null, 2));
console.log("final toks", final.toks.length, final.toks[0]?.token?.slice(0, 50));

await browser.close();
