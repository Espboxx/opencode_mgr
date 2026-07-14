/**
 * Full in-page Chrome: natural botguard mint + same-page fetch batchexecute MI613e.
 * Avoids undici cookie/session mismatch (prior natural got MI 400).
 */
import { readFileSync, writeFileSync } from "node:fs";
import puppeteer from "puppeteer";
import { CHROME_UA, OPENAUTH, RPC } from "../src/env.js";
import { parseAccounts } from "../src/accountParser.js";
import { buildMi613eParams, assertMiAcceptsToken } from "../src/protocolLoginZero.js";
import { extractWizContext, extractBotguardPack } from "../src/botguardMint.js";

const S =
  "C:/Users/93715/AppData/Local/Temp/grok-goal-449fced5b757/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];

const browser = await puppeteer.launch({
  headless: "new",
  args: [
    "--disable-blink-features=AutomationControlled",
    "--proxy-server=http://127.0.0.1:7897",
  ],
});

let out = {};
try {
  const page = await browser.newPage();
  await page.setUserAgent(CHROME_UA);
  await page.setViewport({ width: 1525, height: 904, deviceScaleFactor: 1.5 });
  await page.evaluateOnNewDocument(() => {
    Object.defineProperty(navigator, "webdriver", { get: () => undefined });
  });

  const authUrl =
    OPENAUTH.authorizeBase + "ipm" + Math.random().toString(36).slice(2);
  await page.goto(authUrl, { waitUntil: "networkidle2", timeout: 90000 });
  await page.waitForSelector('a[href*="/google/authorize"]', { timeout: 15000 });
  await Promise.all([
    page
      .waitForNavigation({ waitUntil: "networkidle2", timeout: 90000 })
      .catch(() => {}),
    page.click('a[href*="/google/authorize"]'),
  ]);
  await page.waitForSelector("#identifierId", { visible: true, timeout: 60000 });

  for (let i = 0; i < 80; i++) {
    if (
      await page.evaluate(
        () => !!(window.botguard && typeof window.botguard.a === "function")
      )
    )
      break;
    await new Promise((r) => setTimeout(r, 250));
  }

  await page.click("#identifierId", { clickCount: 3 });
  await page.keyboard.press("Backspace");
  await page.type("#identifierId", acc.email, { delay: 20 });
  await new Promise((r) => setTimeout(r, 2000));

  // Extract wiz + pack from page HTML in node
  const html = await page.content();
  const pageUrl = page.url();
  const wiz = extractWizContext(html, pageUrl);
  const pack = extractBotguardPack(html);

  const result = await page.evaluate(
    async (email, program, rpcEmail, fSid, bl, dsh, at, sourcePath) => {
      const bg = window.botguard;
      if (!bg?.a) return { err: "no bg.a" };

      const emptyFns = [() => {}, () => {}, () => {}, () => {}];
      const token = await new Promise((resolve) => {
        const t = setTimeout(() => resolve(null), 18000);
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
            snap((t2) => {
              clearTimeout(t);
              resolve(String(t2));
            }, [null, null, null, null]);
          } else {
            clearTimeout(t);
            resolve(null);
          }
        }, 6000);
      });

      if (!token || !String(token).startsWith("!")) {
        return { err: "no bang", token: String(token).slice(0, 80) };
      }

      // Build MI body similar to buildMi613eParams (simplified deep patch hard —
      // use form that page would send: call batchexecute with minimal structure
      // by reading from a live submit if possible)
      // Instead: use WIZ_global_data if present
      const req = [
        [
          [
            rpcEmail,
            // placeholder — filled by node-built params string
            null,
            null,
            "generic",
          ],
        ],
      ];

      return {
        token,
        tokenLen: token.length,
        hasAAAA: token.includes("AAAA"),
        prefix: program.slice(0, 4),
        programLen: program.length,
        fSid,
        bl,
        dsh,
        at: at ? at.slice(0, 20) : null,
        bgKeys: Object.keys(bg),
      };
    },
    acc.email,
    pack.program,
    RPC.email,
    wiz.fSid,
    wiz.bl,
    wiz.dsh,
    wiz.at,
    RPC.sourceIdentifier
  );

  // Build real MI params in node, post via page.fetch (same cookies)
  const miParams = buildMi613eParams({
    email: acc.email,
    bgToken: result.token,
    wiz,
  });
  const miUrl =
    "https://accounts.google.com/_/AccountsSignInUi/data/batchexecute?" +
    new URLSearchParams({
      rpcids: RPC.email,
      "source-path": RPC.sourceIdentifier,
      "f.sid": wiz.fSid || "",
      bl: wiz.bl || "",
      hl: "zh-CN",
      "soc-app": "1",
      "soc-platform": "1",
      "soc-device": "1",
      _reqid: String(100000 + Math.floor(Math.random() * 900000)),
      rt: "c",
    }).toString();

  // batchBody shape
  const body =
    "f.req=" +
    encodeURIComponent(JSON.stringify([[ [RPC.email, JSON.stringify(miParams), null, "generic"] ]])) +
    "&";
  if (wiz.at) {
    // append at
  }
  const bodyFull =
    "f.req=" +
    encodeURIComponent(
      JSON.stringify([[[RPC.email, JSON.stringify(miParams), null, "generic"]]])
    ) +
    (wiz.at ? "&at=" + encodeURIComponent(wiz.at) : "") +
    "&";

  const miRes = await page.evaluate(
    async (url, body, dsh) => {
      const res = await fetch(url, {
        method: "POST",
        credentials: "include",
        headers: {
          "content-type": "application/x-www-form-urlencoded;charset=UTF-8",
          "x-same-domain": "1",
          ...(dsh
            ? { "x-goog-ext-391502476-jspb": JSON.stringify([dsh, "lso"]) }
            : {}),
        },
        body,
      });
      const text = await res.text();
      return { status: res.status, text: text.slice(0, 2500) };
    },
    miUrl,
    bodyFull,
    wiz.dsh
  );

  const accept = assertMiAcceptsToken(miRes.text);
  out = {
    method: "chrome-inpage-mi",
    mint: {
      prefix: result.prefix,
      programLen: result.programLen,
      tokenLen: result.tokenLen,
      hasAAAA: result.hasAAAA,
      bgKeys: result.bgKeys,
      err: result.err,
    },
    mi: { status: miRes.status, ...accept, head: miRes.text.slice(0, 300) },
  };
} finally {
  await browser.close().catch(() => {});
}

writeFileSync(S + "/chrome_inpage_mi.json", JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
