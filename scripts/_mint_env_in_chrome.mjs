/**
 * Apply our env.js fingerprint ON TOP of real Chrome, then mint with
 * undici/chrome program. If still TL → residual is NOT our env surfaces.
 * If becomes uicd → our env wrappers break attestation.
 */
import { readFileSync, writeFileSync } from "node:fs";
import puppeteer from "puppeteer";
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
  applyChromeFingerprint,
  OPENAUTH,
  RPC,
  CHROME_UA,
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

// undici session for MI + program
const jar = new CookieJar();
const authUrl = OPENAUTH.authorizeBase + "ec" + Math.random().toString(36).slice(2);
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

async function mi(token, j, w, purl) {
  const miParams = buildMi613eParams({
    email: acc.email,
    bgToken: token,
    wiz: w,
  });
  const miUrl = batchUrl({
    rpcids: RPC.email,
    sourcePath: RPC.sourceIdentifier,
    fSid: w.fSid,
    bl: w.bl,
    dsh: w.dsh,
    hl: "zh-CN",
  });
  const miBody = batchBody(RPC.email, miParams, w.at);
  const miRes = await googleBatch(j, {
    url: miUrl,
    dsh: w.dsh,
    body: miBody,
    referer: purl,
  });
  return {
    ...assertMiAcceptsToken(await miRes.text()),
    status: miRes.status,
    tokenLen: token.length,
    head: token.slice(0, 40),
    hasAAAA: token.includes("AAAA"),
  };
}

const browser = await puppeteer.launch({
  headless: "new",
  args: [
    "--disable-blink-features=AutomationControlled",
    "--proxy-server=http://127.0.0.1:7897",
  ],
});
const results = { undiciProg: pack.program.slice(0, 40), variants: [] };

try {
  const page = await browser.newPage();
  await page.setUserAgent(CHROME_UA);
  const aurl = OPENAUTH.authorizeBase + "ev" + Math.random().toString(36).slice(2);
  await page.goto(aurl, { waitUntil: "networkidle2", timeout: 90000 });
  await page.waitForSelector('a[href*="/google/authorize"]', { timeout: 15000 });
  await Promise.all([
    page
      .waitForNavigation({ waitUntil: "domcontentloaded", timeout: 90000 })
      .catch(() => {}),
    page.click('a[href*="/google/authorize"]'),
  ]);
  await page.waitForSelector("#identifierId", { timeout: 60000 });
  for (let i = 0; i < 40; i++) {
    if (await page.evaluate(() => !!(window.botguard && window.botguard.a))) break;
    await new Promise((r) => setTimeout(r, 400));
  }
  const cPageUrl = page.url();
  const cHtml = await page.content();
  const cPack = extractBotguardPack(cHtml);
  const cWiz = extractWizContext(cHtml, cPageUrl);

  async function mintOnPage(label, beforeMint) {
    if (beforeMint) await beforeMint(page);
    await page.evaluate((email) => {
      const el = document.querySelector("#identifierId");
      if (el) {
        el.value = email;
        el.setAttribute("data-initial-value", email);
      }
    }, acc.email);
    const token = await page.evaluate(async (program) => {
      const emptyFns = [() => {}, () => {}, () => {}, () => {}];
      return await new Promise((resolve) => {
        const t = setTimeout(() => resolve(null), 16000);
        let snap = null;
        try {
          window.botguard.a(
            program,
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
        } catch (e) {
          clearTimeout(t);
          return resolve(null);
        }
        setTimeout(() => {
          if (typeof snap === "function") {
            snap(
              (tok) => {
                clearTimeout(t);
                resolve(String(tok));
              },
              [null, null, null, null]
            );
          } else {
            clearTimeout(t);
            resolve(null);
          }
        }, 4000);
      });
    }, cPack.program);
    const bang = !!(token && token.startsWith("!") && token.length > 800);
    const cJar = new CookieJar();
    for (const c of await page.cookies()) {
      cJar.setRaw(
        `${c.name}=${c.value}; Domain=${c.domain}; Path=${c.path || "/"}`,
        (c.domain || "accounts.google.com").replace(/^\./, "")
      );
    }
    let accept = null;
    if (bang) {
      accept = await mi(token, cJar, cWiz, cPageUrl);
      // also undici
      accept.undici = await mi(token, jar, wiz, pageUrl);
    }
    return {
      label,
      bang,
      len: token?.length,
      head: token?.slice(0, 40),
      hasAAAA: !!(token && token.includes("AAAA")),
      mi: accept,
    };
  }

  // 1 baseline warm
  results.variants.push(await mintOnPage("baseline_warm", null));

  // 2 apply our fingerprint via expose + evaluate of key patches
  // We cannot import applyChromeFingerprint into page; inject surface patches that match env.js
  results.variants.push(
    await mintOnPage("env_surfaces_poison", async (p) => {
      await p.evaluate(() => {
        // Match our CONNECTION_INFO / mediaDevices / performance.memory patches
        try {
          Object.defineProperty(Navigator.prototype, "connection", {
            configurable: true,
            get() {
              return {
                effectiveType: "3g",
                rtt: 350,
                downlink: 0.45,
                saveData: false,
                addEventListener() {},
                removeEventListener() {},
              };
            },
          });
        } catch {}
        try {
          Object.defineProperty(navigator, "mediaDevices", {
            configurable: true,
            get() {
              return {
                enumerateDevices: async () => [
                  { deviceId: "", kind: "audiooutput", label: "", groupId: "" },
                ],
                getUserMedia: async () => {
                  throw new Error("Permission denied");
                },
                addEventListener() {},
                removeEventListener() {},
              };
            },
          });
        } catch {}
        try {
          Object.defineProperty(performance, "memory", {
            configurable: true,
            get() {
              return {
                jsHeapSizeLimit: 4395630592,
                totalJSHeapSize: 35000000,
                usedJSHeapSize: 18000000,
              };
            },
          });
        } catch {}
        // Date.now-backed performance.now (our env path)
        try {
          const t0 = Date.now();
          performance.now = function now() {
            return Math.floor((Date.now() - t0) * 10) / 10;
          };
        } catch {}
        // Closure-ish setTimeout already present on page — leave it
      });
    })
  );

  // 3 cold reeval + undici program (known TL) then poison
  results.variants.push(
    await mintOnPage("cold_undici_prog", async (p) => {
      await p.evaluate(
        (interp, undiciProg) => {
          try {
            delete window.botguard;
          } catch {
            window.botguard = undefined;
          }
          eval(interp);
          window.__undiciProg = undiciProg;
        },
        cPack.interpreter,
        pack.program
      );
      // override mint to use undici program - reimplement via evaluate
    })
  );

  // Fix variant 3 properly: custom mint with undici program after cold
  {
    await page.evaluate((interp) => {
      try {
        delete window.botguard;
      } catch {
        window.botguard = undefined;
      }
      eval(interp);
    }, cPack.interpreter);
    await page.evaluate((email) => {
      const el = document.querySelector("#identifierId");
      if (el) {
        el.value = email;
        el.setAttribute("data-initial-value", email);
      }
    }, acc.email);
    const token = await page.evaluate(async (program) => {
      const emptyFns = [() => {}, () => {}, () => {}, () => {}];
      return await new Promise((resolve) => {
        const t = setTimeout(() => resolve(null), 16000);
        let snap = null;
        botguard.a(
          program,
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
        setTimeout(() => {
          if (typeof snap === "function") {
            snap(
              (tok) => {
                clearTimeout(t);
                resolve(String(tok));
              },
              [null, null, null, null]
            );
          } else {
            clearTimeout(t);
            resolve(null);
          }
        }, 4000);
      });
    }, pack.program);
    const bang = !!(token && token.startsWith("!") && token.length > 800);
    const cJar = new CookieJar();
    for (const c of await page.cookies()) {
      cJar.setRaw(
        `${c.name}=${c.value}; Domain=${c.domain}; Path=${c.path || "/"}`,
        (c.domain || "accounts.google.com").replace(/^\./, "")
      );
    }
    let accept = null;
    if (bang) {
      accept = await mi(token, cJar, cWiz, cPageUrl);
      accept.undici = await mi(token, jar, wiz, pageUrl);
    }
    results.variants.push({
      label: "cold_plus_undici_prog",
      bang,
      len: token?.length,
      head: token?.slice(0, 40),
      hasAAAA: !!(token && token.includes("AAAA")),
      mi: accept,
    });
  }

  // 4 cold + undici prog + our env surface poison
  {
    await page.evaluate((interp) => {
      try {
        delete window.botguard;
      } catch {
        window.botguard = undefined;
      }
      eval(interp);
    }, cPack.interpreter);
    await page.evaluate(() => {
      try {
        Object.defineProperty(Navigator.prototype, "connection", {
          configurable: true,
          get() {
            return {
              effectiveType: "3g",
              rtt: 350,
              downlink: 0.45,
              saveData: false,
              addEventListener() {},
              removeEventListener() {},
            };
          },
        });
      } catch {}
      try {
        Object.defineProperty(navigator, "mediaDevices", {
          configurable: true,
          get() {
            return {
              enumerateDevices: async () => [
                { deviceId: "", kind: "audiooutput", label: "", groupId: "" },
              ],
              getUserMedia: async () => {
                throw new Error("Permission denied");
              },
              addEventListener() {},
              removeEventListener() {},
            };
          },
        });
      } catch {}
      try {
        Object.defineProperty(performance, "memory", {
          configurable: true,
          get() {
            return {
              jsHeapSizeLimit: 4395630592,
              totalJSHeapSize: 35000000,
              usedJSHeapSize: 18000000,
            };
          },
        });
      } catch {}
      try {
        const t0 = Date.now();
        performance.now = function now() {
          return Math.floor((Date.now() - t0) * 10) / 10;
        };
      } catch {}
      // seal Function.prototype.constructor like env
      try {
        const WF = function Function(...args) {
          const body = args[args.length - 1];
          const params = args.slice(0, -1);
          return eval(
            "(function(" +
              params.join(",") +
              "){\n" +
              String(body ?? "") +
              "\n})"
          );
        };
        Object.defineProperty(Function.prototype, "constructor", {
          configurable: true,
          value: WF,
        });
      } catch {}
    });
    await page.evaluate((email) => {
      const el = document.querySelector("#identifierId");
      if (el) {
        el.value = email;
        el.setAttribute("data-initial-value", email);
      }
    }, acc.email);
    const token = await page.evaluate(async (program) => {
      const emptyFns = [() => {}, () => {}, () => {}, () => {}];
      return await new Promise((resolve) => {
        const t = setTimeout(() => resolve(null), 16000);
        let snap = null;
        botguard.a(
          program,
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
        setTimeout(() => {
          if (typeof snap === "function") {
            snap(
              (tok) => {
                clearTimeout(t);
                resolve(String(tok));
              },
              [null, null, null, null]
            );
          } else {
            clearTimeout(t);
            resolve(null);
          }
        }, 4000);
      });
    }, pack.program);
    const bang = !!(token && token.startsWith("!") && token.length > 800);
    const cJar = new CookieJar();
    for (const c of await page.cookies()) {
      cJar.setRaw(
        `${c.name}=${c.value}; Domain=${c.domain}; Path=${c.path || "/"}`,
        (c.domain || "accounts.google.com").replace(/^\./, "")
      );
    }
    let accept = null;
    if (bang) {
      accept = await mi(token, cJar, cWiz, cPageUrl);
      accept.undici = await mi(token, jar, wiz, pageUrl);
    }
    results.variants.push({
      label: "cold_undici_prog_plus_env_poison",
      bang,
      len: token?.length,
      head: token?.slice(0, 40),
      hasAAAA: !!(token && token.includes("AAAA")),
      mi: accept,
    });
  }
} finally {
  await browser.close().catch(() => {});
}

writeFileSync(S + "/mint_env_in_chrome.json", JSON.stringify(results, null, 2));
console.log(JSON.stringify(results, null, 2));

// Interpretation helper
const baseline = results.variants.find((v) => v.label === "baseline_warm");
const poison = results.variants.find((v) => v.label === "env_surfaces_poison");
const cold = results.variants.find((v) => v.label === "cold_plus_undici_prog");
const coldPoison = results.variants.find(
  (v) => v.label === "cold_undici_prog_plus_env_poison"
);
const summary = {
  baselineTL: baseline?.mi?.TL ?? baseline?.mi?.undici?.TL,
  poisonTL: poison?.mi?.TL ?? poison?.mi?.undici?.TL,
  coldUndiciTL: cold?.mi?.TL ?? cold?.mi?.undici?.TL,
  coldPoisonTL: coldPoison?.mi?.TL ?? coldPoison?.mi?.undici?.TL,
  conclusion: null,
};
if (summary.baselineTL && summary.poisonTL === false) {
  summary.conclusion = "env surface poison breaks Blink TL — fix env wrappers";
} else if (summary.baselineTL && summary.poisonTL) {
  summary.conclusion =
    "env surfaces OK on Blink — residual is jsdom host not our env values";
} else if (summary.coldUndiciTL && summary.coldPoisonTL === false) {
  summary.conclusion = "env poison breaks cold path — find which patch";
} else if (summary.coldUndiciTL && summary.coldPoisonTL) {
  summary.conclusion =
    "env poison OK; residual is jsdom/Node realm vs Blink";
} else {
  summary.conclusion = "inconclusive — check variants";
}
results.summary = summary;
writeFileSync(S + "/mint_env_in_chrome.json", JSON.stringify(results, null, 2));
console.log("SUMMARY", JSON.stringify(summary, null, 2));
process.exit(
  summary.poisonTL === false || summary.coldPoisonTL === false ? 0 : 1
);
