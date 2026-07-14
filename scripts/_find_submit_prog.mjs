/**
 * At natural email submit, capture:
 * - program passed to bg.a
 * - all uOa strings in HTML / WIZ / globals
 * - whether program equals any of them
 */
import puppeteer from "puppeteer";
import { writeFileSync } from "node:fs";
import { CHROME_UA, OPENAUTH } from "../src/env.js";

const SCRATCH = "C:/Users/93715/AppData/Local/Temp/grok-goal-67a1457cd9bc/implementer";
const EMAIL = "vincentsinhadedo@rogurgaonkvs.in";

const browser = await puppeteer.launch({
  headless: "new",
  args: [
    "--disable-blink-features=AutomationControlled",
    "--proxy-server=http://127.0.0.1:7897",
  ],
});
const page = await browser.newPage();
await page.setUserAgent(CHROME_UA);
await page.evaluateOnNewDocument(() => {
  Object.defineProperty(navigator, "webdriver", { get: () => undefined });
});

const authUrl = OPENAUTH.authorizeBase + "fp" + Math.random().toString(36).slice(2);
await page.goto(authUrl, { waitUntil: "networkidle2", timeout: 60000 });
const gl = await page.waitForSelector('a[href*="/google/authorize"]', { timeout: 8000 });
await Promise.all([
  page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: 60000 }).catch(() => {}),
  gl.click(),
]);
await page.waitForSelector("#identifierId", { visible: true, timeout: 30000 });
await new Promise((r) => setTimeout(r, 2000));

const result = await page.evaluate(async (email) => {
  const out = { progs: [], sources: [], tokens: [] };

  // extract ds:4
  const html0 = document.documentElement.innerHTML;
  const start = html0.indexOf("key: 'ds:4'");
  const chunk = html0.slice(start, start + 250000);
  const dataPart = chunk.slice(chunk.indexOf("data:") + 5);
  const data = new Function("return (" + dataPart.slice(0, dataPart.indexOf(", sideChannel")) + ")")();
  const ds4 = data[4][4];
  out.ds4Len = ds4.length;
  out.ds4Head = ds4.slice(0, 40);
  out.ds4Hash = data[4][3];
  out.pack7 = data[4][7];

  // scan HTML for all long uOa/pOa
  const re = /(?:uOa|pOa|EOa)[A-Za-z0-9+/_-]{200,}/g;
  const found = new Set();
  let m;
  while ((m = re.exec(html0)) && found.size < 20) found.add(m[0]);
  out.htmlProgs = [...found].map((p) => ({ len: p.length, head: p.slice(0, 30), eqDs4: p === ds4 }));

  // wrap botguard
  const bg = window.botguard;
  for (const name of ["a", "uOa_", "pOa_", "EOa_"]) {
    if (typeof bg[name] !== "function") continue;
    const orig = bg[name].bind(bg);
    bg[name] = function (...args) {
      if (typeof args[0] === "string" && args[0].length > 1000) {
        const p = args[0];
        out.progs.push({
          name,
          len: p.length,
          head: p.slice(0, 40),
          eqDs4: p === ds4,
          inHtml: html0.includes(p.slice(0, 80)),
          // store full for first
        });
        if (!out.firstProg) out.firstProg = p;
      }
      // wrap ret0
      const ret = orig(...args);
      if (Array.isArray(ret) && typeof ret[0] === "function") {
        const r0 = ret[0];
        ret[0] = function (...ra) {
          const s = r0.apply(this, ra);
          if (typeof s === "string" && s.startsWith("!")) {
            out.tokens.push({ via: name + ".r0", len: s.length, head: s.slice(0, 40), token: s });
          }
          return s;
        };
      }
      if (typeof args[1] === "function") {
        const ocb = args[1];
        args[1] = function (snap, ...rest) {
          if (typeof snap === "function") {
            const os = snap;
            return ocb.call(
              this,
              function (cb, conf) {
                return os.call(this, function (tok) {
                  if (String(tok).startsWith("!")) {
                    out.tokens.push({
                      via: name + ".snap",
                      len: String(tok).length,
                      head: String(tok).slice(0, 40),
                      token: String(tok),
                    });
                  }
                  return cb.apply(this, arguments);
                }, conf);
              },
              ...rest
            );
          }
          return ocb.call(this, snap, ...rest);
        };
      }
      return ret;
    };
  }

  // scan window for string programs
  const scan = (obj, path, depth) => {
    if (!obj || depth > 2 || out.sources.length > 30) return;
    try {
      for (const k of Object.keys(obj)) {
        let v;
        try {
          v = obj[k];
        } catch {
          continue;
        }
        if (typeof v === "string" && v.length > 5000 && /^(uOa|pOa|EOa)/.test(v)) {
          out.sources.push({
            path: path + "." + k,
            len: v.length,
            head: v.slice(0, 30),
            eqDs4: v === ds4,
          });
        }
      }
    } catch {}
  };
  scan(window, "window", 0);
  scan(window.botguard || {}, "bg", 0);
  scan(window.WIZ_global_data || {}, "WIZ", 0);

  // trigger submit
  const input = document.querySelector("#identifierId");
  input.value = email;
  input.dispatchEvent(new Event("input", { bubbles: true }));
  // click next button
  const btn =
    document.querySelector("#identifierNext") ||
    document.querySelector('button[type="button"]') ||
    document.querySelector('[jsname="LgbsSe"]');
  if (btn) btn.click();
  else {
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, keyCode: 13 }));
    input.form?.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
  }

  await new Promise((r) => setTimeout(r, 4000));
  out.pwdVisible = !!document.querySelector('input[type="password"]');
  out.htmlAfterHasFirst = out.firstProg ? document.documentElement.innerHTML.includes(out.firstProg.slice(0, 60)) : null;
  return out;
}, EMAIL);

writeFileSync(SCRATCH + "/find_submit_prog.json", JSON.stringify({
  ...result,
  firstProg: result.firstProg ? result.firstProg.slice(0, 100) + "..." : null,
  tokens: result.tokens?.map((t) => ({ via: t.via, len: t.len, head: t.head })),
}, null, 2));
if (result.firstProg) writeFileSync(SCRATCH + "/submit_prog_full.txt", result.firstProg);
writeFileSync(SCRATCH + "/ds4_same_session.txt", await page.evaluate(() => {
  const html = document.documentElement.innerHTML;
  const start = html.indexOf("key: 'ds:4'");
  const chunk = html.slice(start, start + 250000);
  const dataPart = chunk.slice(chunk.indexOf("data:") + 5);
  const data = new Function("return (" + dataPart.slice(0, dataPart.indexOf(", sideChannel")) + ")")();
  return data[4][4];
}));

console.log(JSON.stringify({
  ds4Len: result.ds4Len,
  htmlProgs: result.htmlProgs,
  progs: result.progs,
  sources: result.sources,
  tokens: result.tokens?.map((t) => ({ via: t.via, len: t.len, head: t.head })),
  pwdVisible: result.pwdVisible,
  firstEqDs4: result.firstProg === (await page.evaluate(() => {
    // re-read - may have navigated
    return null;
  })),
}, null, 2));

// compare files
const { readFileSync } = await import("node:fs");
const sub = readFileSync(SCRATCH + "/submit_prog_full.txt", "utf8");
const d4 = readFileSync(SCRATCH + "/ds4_same_session.txt", "utf8");
console.log("submit vs ds4 eq", sub === d4, "lens", sub.length, d4.length);
console.log("submit in ds4?", d4.includes(sub.slice(10, 50)));
console.log("ds4 in submit?", sub.includes(d4.slice(10, 50)));

await browser.close();
