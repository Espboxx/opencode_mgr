/**
 * Chrome: wipe page botguard, re-eval ds interpreter only, mint, MI.
 * Isolates whether warm gstatic init is required for TL.
 */
import { readFileSync, writeFileSync } from "node:fs";
import puppeteer from "puppeteer";
import {
  CookieJar,
  resolveProxy,
  installProxy,
  batchUrl,
  batchBody,
  googleBatch,
} from "../src/httpJar.js";
import { extractBotguardPack, extractWizContext } from "../src/botguardMint.js";
import {
  buildMi613eParams,
  assertMiAcceptsToken,
} from "../src/protocolLoginZero.js";
import { CHROME_UA, OPENAUTH, RPC } from "../src/env.js";
import { parseAccounts } from "../src/accountParser.js";

const S =
  "C:/Users/93715/AppData/Local/Temp/grok-goal-01f64fa3363a/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
installProxy(resolveProxy());

const browser = await puppeteer.launch({
  headless: "new",
  args: [
    "--disable-blink-features=AutomationControlled",
    "--proxy-server=http://127.0.0.1:7897",
  ],
});
const page = await browser.newPage();
await page.setUserAgent(CHROME_UA);
const authUrl = OPENAUTH.authorizeBase + "ci" + Math.random().toString(36).slice(2);
await page.goto(authUrl, { waitUntil: "networkidle2", timeout: 60000 });
const gl = await page.waitForSelector('a[href*="/google/authorize"]', {
  timeout: 10000,
});
await Promise.all([
  page
    .waitForNavigation({ waitUntil: "domcontentloaded", timeout: 60000 })
    .catch(() => {}),
  gl.click(),
]);
await page.waitForSelector("#identifierId", { timeout: 30000 });
await page.waitForFunction(() => window.botguard?.a, { timeout: 30000 });
const pageUrl = page.url();
const html = await page.content();
const pack = extractBotguardPack(html);
const wiz = extractWizContext(html, pageUrl);

// Warm mint first (baseline TL expected)
const warm = await page.evaluate(async (program, email) => {
  const el = document.querySelector("#identifierId");
  if (el) {
    el.value = email;
    el.setAttribute("data-initial-value", email);
  }
  const emptyFns = [() => {}, () => {}, () => {}, () => {}];
  const token = await new Promise((resolve) => {
    const t = setTimeout(() => resolve(null), 16000);
    let snap = null;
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
    }, 3500);
  });
  return {
    bang: !!(token && token[0] === "!"),
    len: token?.length,
    head: token?.slice(0, 48),
    hasAAAA: !!(token && token.includes("AAAA")),
    token,
  };
}, pack.program, acc.email);

// Cold: wipe + re-eval interpreter
const cold = await page.evaluate(async (interp, program, email) => {
  try {
    delete window.botguard;
  } catch {
    window.botguard = undefined;
  }
  // eslint-disable-next-line no-eval
  eval(interp);
  const bg = window.botguard;
  if (!bg?.a) {
    return {
      err: "no a after reeval",
      keys: Object.keys(window).filter((k) => /bot|guard/i.test(k)),
    };
  }
  const el = document.querySelector("#identifierId");
  if (el) {
    el.value = email;
    el.setAttribute("data-initial-value", email);
  }
  const emptyFns = [() => {}, () => {}, () => {}, () => {}];
  const token = await new Promise((resolve) => {
    const t = setTimeout(() => resolve(null), 16000);
    let snap = null;
    bg.a(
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
  return {
    bang: !!(token && token[0] === "!"),
    len: token?.length,
    head: token?.slice(0, 48),
    hasAAAA: !!(token && token.includes("AAAA")),
    token,
    bgKeys: Object.keys(bg),
  };
}, pack.interpreter, pack.program, acc.email);

const jar = new CookieJar();
const cookies = await page.cookies();
for (const c of cookies) {
  jar.setRaw(
    `${c.name}=${c.value}; Domain=${c.domain}; Path=${c.path || "/"}`,
    (c.domain || "accounts.google.com").replace(/^\./, "")
  );
}

async function mi(token) {
  const miParams = buildMi613eParams({
    email: acc.email,
    bgToken: token,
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
  return { ...assertMiAcceptsToken(await miRes.text()), status: miRes.status };
}

const out = {
  programLen: pack.program.length,
  programHead: pack.program.slice(0, 40),
  warm: {
    bang: warm.bang,
    len: warm.len,
    head: warm.head,
    hasAAAA: warm.hasAAAA,
  },
  cold: {
    bang: cold.bang,
    len: cold.len,
    head: cold.head,
    hasAAAA: cold.hasAAAA,
    err: cold.err,
    bgKeys: cold.bgKeys,
  },
};
if (warm.bang) out.warmMi = await mi(warm.token);
if (cold.bang) out.coldMi = await mi(cold.token);

await browser.close();
writeFileSync(S + "/chrome_cold_reeval.json", JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
process.exit(out.coldMi?.TL || out.warmMi?.TL ? 0 : 1);
