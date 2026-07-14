/**
 * Isolate which user interaction makes chrome mint tokens accepted by MI.
 */
import puppeteer from "puppeteer";
import { readFileSync, writeFileSync } from "node:fs";
import { fetch as ufetch, ProxyAgent, setGlobalDispatcher } from "undici";
import { CHROME_UA, buildGoogleXhrHeaders, OPENAUTH, RPC } from "../src/env.js";
import {
  buildMi613eParams,
  parseWrbFr,
  extractTL,
  extractTLFromText,
} from "../src/protocolLoginZero.js";
import { batchUrl, batchBody } from "../src/httpJar.js";
import { parseAccounts } from "../src/accountParser.js";

setGlobalDispatcher(new ProxyAgent("http://127.0.0.1:7897"));
const SCRATCH = "C:/Users/93715/AppData/Local/Temp/grok-goal-67a1457cd9bc/implementer";
const EMAIL = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0].email;

async function open() {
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
  const authUrl = OPENAUTH.authorizeBase + "iq" + Math.random().toString(36).slice(2);
  await page.goto(authUrl, { waitUntil: "networkidle2", timeout: 60000 });
  const gl = await page.waitForSelector('a[href*="/google/authorize"]', { timeout: 8000 });
  await Promise.all([
    page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: 60000 }).catch(() => {}),
    gl.click(),
  ]);
  await page.waitForSelector("#identifierId", { visible: true, timeout: 30000 });
  await new Promise((r) => setTimeout(r, 2000));
  return { browser, page };
}

async function wizOf(page) {
  return page.evaluate(() => {
    const u = new URL(location.href);
    return {
      at: window.WIZ_global_data?.SNlM0e,
      fSid: String(window.WIZ_global_data?.FdrFJe ?? ""),
      bl: window.WIZ_global_data?.cfb2h,
      dsh: u.searchParams.get("dsh") || window.WIZ_global_data?.Qzxixc,
      rart: u.searchParams.get("rart"),
      continue: u.searchParams.get("continue"),
      client_id: u.searchParams.get("client_id"),
      nonce: u.searchParams.get("nonce"),
      state: u.searchParams.get("state"),
      redirect_uri: u.searchParams.get("redirect_uri"),
    };
  });
}

async function mint(page) {
  return page.evaluate(async () => {
    const html = document.documentElement.innerHTML;
    const start = html.indexOf("key: 'ds:4'");
    const chunk = html.slice(start, start + 250000);
    const dataPart = chunk.slice(chunk.indexOf("data:") + 5);
    const data = new Function(
      "return (" + dataPart.slice(0, dataPart.indexOf(", sideChannel")) + ")"
    )();
    const program = data[4][4];
    const bg = window.botguard;
    const emptyFns = [() => {}, () => {}, () => {}, () => {}];
    return await new Promise((resolve) => {
      const t = setTimeout(() => resolve(null), 15000);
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
          snap((tok) => {
            clearTimeout(t);
            resolve(String(tok));
          }, [null, null, null, null]);
        } else {
          clearTimeout(t);
          resolve(null);
        }
      }, 2500);
    });
  });
}

async function mi(label, token, wiz, cookieStr) {
  if (!token?.startsWith("!")) {
    console.log(JSON.stringify({ label, err: "no token" }));
    return { label, TL: false };
  }
  const miParams = buildMi613eParams({ email: EMAIL, bgToken: token, wiz });
  const miUrl = batchUrl({
    rpcids: RPC.email,
    sourcePath: RPC.sourceIdentifier,
    fSid: wiz.fSid,
    bl: wiz.bl,
    dsh: wiz.dsh,
    hl: "zh-CN",
  });
  const miBody = batchBody(RPC.email, miParams, wiz.at);
  const hdr = buildGoogleXhrHeaders({ dsh: wiz.dsh, cookie: cookieStr });
  hdr["Accept-Language"] = "zh-CN,zh;q=0.9";
  const res = await ufetch(miUrl, { method: "POST", headers: hdr, body: miBody });
  const text = await res.text();
  const TL = extractTL(parseWrbFr(text, RPC.email)?.data) || extractTLFromText(text);
  const out = {
    label,
    len: token.length,
    TL: !!TL,
    uicd: text.includes("gf.uicd"),
    firstAuth: text.includes("FIRST_AUTH_FACTOR"),
  };
  console.log(JSON.stringify(out));
  return out;
}

const results = [];

const cases = [
  {
    name: "set-value-only",
    act: async (page) => {
      await page.evaluate((email) => {
        document.querySelector("#identifierId").value = email;
      }, EMAIL);
    },
  },
  {
    name: "set-value+input",
    act: async (page) => {
      await page.evaluate((email) => {
        const el = document.querySelector("#identifierId");
        el.focus();
        el.value = email;
        el.dispatchEvent(new Event("input", { bubbles: true }));
        el.dispatchEvent(new Event("change", { bubbles: true }));
      }, EMAIL);
    },
  },
  {
    name: "focus-only",
    act: async (page) => {
      await page.click("#identifierId");
    },
  },
  {
    name: "type-one-char",
    act: async (page) => {
      await page.type("#identifierId", "a", { delay: 40 });
    },
  },
  {
    name: "type-full-email",
    act: async (page) => {
      await page.type("#identifierId", EMAIL, { delay: 15 });
    },
  },
  {
    name: "wait-5s-only",
    act: async () => {
      await new Promise((r) => setTimeout(r, 5000));
    },
  },
  {
    name: "mousemove-only",
    act: async (page) => {
      await page.evaluate(() => {
        for (let i = 0; i < 60; i++) {
          document.body.dispatchEvent(
            new MouseEvent("mousemove", {
              clientX: 20 + i * 6,
              clientY: 40 + i * 3,
              bubbles: true,
            })
          );
        }
      });
    },
  },
  {
    name: "focus+mousemove",
    act: async (page) => {
      await page.click("#identifierId");
      await page.evaluate(() => {
        for (let i = 0; i < 40; i++) {
          document.body.dispatchEvent(
            new MouseEvent("mousemove", {
              clientX: 20 + i * 6,
              clientY: 40 + i * 3,
              bubbles: true,
            })
          );
        }
      });
    },
  },
];

for (const c of cases) {
  const { browser, page } = await open();
  try {
    await c.act(page);
    const wiz = await wizOf(page);
    const tok = await mint(page);
    const cookieStr = (await page.cookies()).map((x) => x.name + "=" + x.value).join("; ");
    results.push(await mi(c.name, tok, wiz, cookieStr));
  } catch (e) {
    results.push({ label: c.name, err: e.message });
    console.log(JSON.stringify({ label: c.name, err: e.message }));
  }
  await browser.close();
  await new Promise((r) => setTimeout(r, 800));
}

writeFileSync(SCRATCH + "/interaction_mint.json", JSON.stringify(results, null, 2));
console.log("SUMMARY", results.map((r) => r.label + ":" + r.TL));
process.exit(results.some((r) => r.TL) ? 0 : 3);
