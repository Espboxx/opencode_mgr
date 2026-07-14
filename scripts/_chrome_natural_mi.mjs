/**
 * Natural Chrome mint: load AccountsSignInUi fully, type email, snap botguard
 * via live window.botguard — then undici MI. Proves whether Chrome still gets TL
 * on this account/program era.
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
import { extractBotguardPack, extractWizContext } from "../src/botguardMint.js";
import {
  assertMiAcceptsToken,
  buildMi613eParams,
} from "../src/protocolLoginZero.js";
import { CHROME_UA, OPENAUTH, RPC } from "../src/env.js";
import { parseAccounts } from "../src/accountParser.js";

const S =
  "C:/Users/93715/AppData/Local/Temp/grok-goal-449fced5b757/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
installProxy(resolveProxy());

function analyze(tok) {
  if (!tok?.startsWith("!")) return { err: "no bang", head: String(tok).slice(0, 40) };
  let b = tok.slice(1).replace(/-/g, "+").replace(/_/g, "/");
  while (b.length % 4) b += "=";
  const buf = Buffer.from(b, "base64");
  for (let i = 85; i < 130 && i < buf.length - 8; i++) {
    if (buf[i] === 0x52) {
      return {
        len: tok.length,
        hasAAAA: tok.includes("AAAA"),
        r52: {
          at: i,
          prev: buf.readUInt32BE(i - 4),
          next: buf[i + 1],
        },
      };
    }
  }
  return { len: tok.length, hasAAAA: tok.includes("AAAA") };
}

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
    OPENAUTH.authorizeBase + "nat" + Math.random().toString(36).slice(2);
  await page.goto(authUrl, { waitUntil: "networkidle2", timeout: 90000 });
  await page.waitForSelector('a[href*="/google/authorize"]', { timeout: 15000 });
  await Promise.all([
    page
      .waitForNavigation({ waitUntil: "domcontentloaded", timeout: 90000 })
      .catch(() => {}),
    page.click('a[href*="/google/authorize"]'),
  ]);
  await page.waitForSelector("#identifierId", { visible: true, timeout: 60000 });

  // Wait natural botguard from AccountsSignInUi
  for (let i = 0; i < 60; i++) {
    const ok = await page.evaluate(
      () => !!(window.botguard && typeof window.botguard.a === "function")
    );
    if (ok) break;
    await new Promise((r) => setTimeout(r, 300));
  }

  await page.click("#identifierId", { clickCount: 3 });
  await page.keyboard.press("Backspace");
  await page.type("#identifierId", acc.email, { delay: 18 });
  await new Promise((r) => setTimeout(r, 1500));

  const mint = await page.evaluate(async () => {
    const html = document.documentElement.innerHTML;
    // find longest bfkj program
    let best = null;
    for (const key of ["ds:4", "ds:3", "ds:2"]) {
      const marker = "key: '" + key + "'";
      let idx = 0;
      while (true) {
        const start = html.indexOf(marker, idx);
        if (start < 0) break;
        const chunk = html.slice(start, start + 300000);
        const dataStart = chunk.indexOf("data:");
        if (dataStart < 0) {
          idx = start + 5;
          continue;
        }
        const dataPart = chunk.slice(dataStart + 5);
        const end = dataPart.indexOf(", sideChannel");
        if (end <= 0) {
          idx = start + 5;
          continue;
        }
        try {
          const data = new Function(
            "return (" + dataPart.slice(0, end) + ")"
          )();
          const walk = (node) => {
            if (!node) return;
            if (Array.isArray(node)) {
              if (node[0] === "bfkj" && typeof node[4] === "string" && node[4].length > 500) {
                if (!best || node[4].length > best.program.length) {
                  best = {
                    program: node[4],
                    prefix: node[4].slice(0, 4),
                    len: node[4].length,
                    key,
                  };
                }
              }
              for (const c of node) walk(c);
            }
          };
          walk(data);
        } catch {
          /* next */
        }
        idx = start + 5;
      }
    }
    if (!best) return { err: "no program" };
    const bg = window.botguard;
    if (!bg?.a) return { err: "no botguard.a", keys: Object.keys(window).filter((k) => /bot|bg/i.test(k)) };

    const emptyFns = [() => {}, () => {}, () => {}, () => {}];
    const token = await new Promise((resolve) => {
      const t = setTimeout(() => resolve(null), 16000);
      let snap = null;
      try {
        bg.a(
          best.program,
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
        resolve({ err: e.message });
        return;
      }
      setTimeout(() => {
        if (typeof snap === "function") {
          snap((t2) => {
            clearTimeout(t);
            resolve(String(t2));
          }, [null, null, null, null]);
        } else clearTimeout(t), resolve(null);
      }, 5500);
    });

    return {
      token,
      prefix: best.prefix,
      programLen: best.len,
      keys: Object.keys(bg),
      pageUrl: location.href,
      cookie: document.cookie,
    };
  });

  // Also grab HTML for wiz via undici jar path for MI
  const jar = new CookieJar();
  // seed cookies from page
  const cookies = await page.cookies();
  for (const c of cookies) {
    try {
      jar.set(
        c.name + "=" + c.value,
        "https://" + (c.domain || "accounts.google.com").replace(/^\./, "")
      );
    } catch {
      /* ignore */
    }
  }

  const pageUrl = mint.pageUrl || (await page.url());
  const html = await page.content();
  const wiz = extractWizContext(html, pageUrl);
  const pack = extractBotguardPack(html);

  let mi = { err: "no token" };
  if (typeof mint.token === "string" && mint.token.startsWith("!")) {
    const p = buildMi613eParams({
      email: acc.email,
      bgToken: mint.token,
      wiz,
    });
    const url = batchUrl({
      rpcids: RPC.email,
      sourcePath: RPC.sourceIdentifier,
      fSid: wiz.fSid,
      bl: wiz.bl,
      dsh: wiz.dsh,
      hl: "zh-CN",
    });
    const body = batchBody(RPC.email, p, wiz.at);
    const res = await googleBatch(jar, {
      url,
      dsh: wiz.dsh,
      body,
      referer: pageUrl,
    });
    mi = { status: res.status, ...assertMiAcceptsToken(await res.text()) };
  }

  out = {
    method: "chrome-natural-botguard",
    mint: {
      err: mint.err,
      prefix: mint.prefix || pack.program?.slice(0, 4),
      programLen: mint.programLen || pack.program?.length,
      keys: mint.keys,
      tok: analyze(mint.token),
      tokenHead: typeof mint.token === "string" ? mint.token.slice(0, 40) : null,
    },
    mi,
  };
} finally {
  await browser.close().catch(() => {});
}

writeFileSync(S + "/chrome_natural_mi.json", JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
