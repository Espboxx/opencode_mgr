/**
 * Research-only: natural Chrome email+password; capture full B4hajb POST + response.
 */
import { readFileSync, writeFileSync } from "node:fs";
import puppeteer from "puppeteer";
import { CHROME_UA, OPENAUTH } from "../src/env.js";
import { parseAccounts } from "../src/accountParser.js";

const S =
  process.env.OPENCODE_SCRATCH ||
  "C:/Users/93715/AppData/Local/Temp/grok-goal-449fced5b757/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[1];

const browser = await puppeteer.launch({
  headless: "new",
  args: [
    "--disable-blink-features=AutomationControlled",
    "--proxy-server=http://127.0.0.1:7897",
    "--window-size=1525,904",
  ],
  defaultViewport: { width: 1525, height: 904, deviceScaleFactor: 1.5 },
});

const batches = [];
try {
  const page = await browser.newPage();
  await page.setUserAgent(CHROME_UA);
  await page.evaluateOnNewDocument(() => {
    Object.defineProperty(navigator, "webdriver", { get: () => undefined });
  });

  const client = await page.createCDPSession();
  await client.send("Network.enable");
  const pending = new Map();
  client.on("Network.requestWillBeSent", (params) => {
    const u = params.request?.url || "";
    if (!/batchexecute/i.test(u)) return;
    const post = params.request.postData || "";
    const isMi = /MI613e/.test(post) || /MI613e/.test(u);
    const isB4 = /B4hajb/.test(post) || /B4hajb/.test(u);
    if (!isMi && !isB4) return;
    const entry = {
      requestId: params.requestId,
      url: u,
      isMi,
      isB4,
      postLen: post.length,
      post,
      headers: params.request.headers || {},
    };
    batches.push(entry);
    pending.set(params.requestId, entry);
  });
  client.on("Network.responseReceived", (params) => {
    const e = pending.get(params.requestId);
    if (!e) return;
    e.status = params.response?.status;
  });
  client.on("Network.loadingFinished", async (params) => {
    const e = pending.get(params.requestId);
    if (!e) return;
    try {
      const body = await client.send("Network.getResponseBody", {
        requestId: params.requestId,
      });
      e.respBody = body.base64Encoded
        ? Buffer.from(body.body, "base64").toString("utf8")
        : body.body;
      e.respLen = e.respBody?.length;
    } catch {
      e.respErr = true;
    }
  });

  const authUrl =
    OPENAUTH.authorizeBase + "cb" + Math.random().toString(36).slice(2);
  await page.goto(authUrl, { waitUntil: "domcontentloaded", timeout: 90000 });
  await page.waitForSelector('a[href*="/google/authorize"]', { timeout: 20000 });
  await Promise.all([
    page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: 90000 }).catch(() => {}),
    page.click('a[href*="/google/authorize"]'),
  ]);
  await page.waitForSelector("#identifierId", { visible: true, timeout: 60000 });
  await new Promise((r) => setTimeout(r, 2000));

  await page.click("#identifierId", { clickCount: 3 });
  await page.type("#identifierId", acc.email, { delay: 20 });
  await new Promise((r) => setTimeout(r, 300));
  await page.keyboard.press("Enter");
  await new Promise((r) => setTimeout(r, 4000));

  // poll for pwd / captcha / still identifier
  let state = null;
  for (let i = 0; i < 30; i++) {
    state = await page.evaluate(() => ({
      url: location.href,
      hasPwd: !!(
        document.querySelector('input[type="password"]') ||
        document.querySelector('input[name="Passwd"]')
      ),
      hasId: !!document.querySelector("#identifierId"),
      text: (document.body?.innerText || "").replace(/\s+/g, " ").slice(0, 300),
    }));
    console.log("poll", i, state.hasPwd, state.url.slice(0, 80));
    if (state.hasPwd) break;
    // try click next if still on identifier
    if (state.hasId && i === 5) {
      await page.evaluate(() => {
        const btns = [...document.querySelectorAll("button")];
        const n = btns.find((b) => /下一步|Next|继续/i.test(b.textContent || ""));
        if (n) n.click();
      });
    }
    await new Promise((r) => setTimeout(r, 1000));
  }

  writeFileSync(S + "/chrome_after_email.html", await page.content());
  console.log("after email", JSON.stringify(state));

  if (!state?.hasPwd) {
    const out = {
      ok: false,
      stage: "no-pwd",
      state,
      miN: batches.filter((b) => b.isMi).length,
      batches: batches.map(summarize),
    };
    writeFileSync(S + "/chrome_b4_capture.json", JSON.stringify(out, null, 2));
    // still save MI if any
    const mi = batches.find((b) => b.isMi);
    if (mi?.post) writeFileSync(S + "/chrome_mi_post_full.txt", mi.post);
    if (mi?.respBody) writeFileSync(S + "/chrome_mi_resp_full.txt", mi.respBody);
    process.exit(2);
  }

  const pwdSel = (await page.$('input[name="Passwd"]'))
    ? 'input[name="Passwd"]'
    : 'input[type="password"]';
  await page.click(pwdSel, { clickCount: 3 });
  await page.type(pwdSel, acc.password, { delay: 25 });
  await new Promise((r) => setTimeout(r, 400));
  await page.keyboard.press("Enter");
  await new Promise((r) => setTimeout(r, 5000));

  for (let i = 0; i < 40; i++) {
    if (batches.some((b) => b.isB4 && b.respBody)) break;
    await new Promise((r) => setTimeout(r, 250));
  }

  const after = await page.evaluate(() => ({
    url: location.href,
    hasIdToken: !!document.querySelector('input[name="id_token"]'),
    text: (document.body?.innerText || "").replace(/\s+/g, " ").slice(0, 300),
  }));
  console.log("after pwd", JSON.stringify(after));

  const mi = batches.filter((b) => b.isMi);
  const b4 = batches.filter((b) => b.isB4);

  let b4Decoded = null;
  if (b4[0]?.post) {
    try {
      const usp = new URLSearchParams(b4[0].post);
      const freq = usp.get("f.req");
      const at = usp.get("at");
      const outer = JSON.parse(freq);
      const rpc = outer[0][0][0];
      const inner = JSON.parse(outer[0][0][1]);
      const kv = {};
      const walk = (n) => {
        if (!Array.isArray(n)) return;
        if (n.length === 2 && typeof n[0] === "string")
          kv[n[0]] = typeof n[1] === "string" ? n[1].slice(0, 60) : n[1];
        for (const x of n) walk(x);
      };
      walk(inner);
      b4Decoded = {
        atHead: at?.slice(0, 40),
        atLen: at?.length,
        rpc,
        innerLen: inner.length,
        p0: inner[0],
        p1: inner[1],
        p3: inner[3],
        p6view: inner[6]?.[2],
        p8view: inner[8]?.[0]?.[0],
        p8tokLen: String(inner[8]?.[0]?.[1] || "").length,
        p8AAAA: String(inner[8]?.[0]?.[1] || "").includes("AAAA"),
        kv,
        urlQs: Object.fromEntries(new URL(b4[0].url).searchParams),
      };
      writeFileSync(S + "/chrome_b4_inner.json", JSON.stringify(inner, null, 2));
      writeFileSync(S + "/chrome_b4_post_raw.txt", b4[0].post);
      if (b4[0].respBody) writeFileSync(S + "/chrome_b4_resp_raw.txt", b4[0].respBody);
    } catch (e) {
      b4Decoded = { err: e.message };
    }
  }
  if (mi[0]?.post) writeFileSync(S + "/chrome_mi_post_full.txt", mi[0].post);
  if (mi[0]?.respBody) writeFileSync(S + "/chrome_mi_resp_full.txt", mi[0].respBody);

  const out = {
    ok: after.hasIdToken || /opencode|auth\.opencode/i.test(after.url),
    email: acc.email,
    afterEmail: state,
    afterPwd: after,
    miN: mi.length,
    b4N: b4.length,
    mi: mi.map(summarize),
    b4: b4.map(summarize),
    b4Decoded,
  };
  writeFileSync(S + "/chrome_b4_capture.json", JSON.stringify(out, null, 2));
  console.log(JSON.stringify({ ok: out.ok, miN: out.miN, b4N: out.b4N, b4Decoded }, null, 2));
  process.exit(out.ok || b4.length ? 0 : 1);
} catch (e) {
  writeFileSync(
    S + "/chrome_b4_capture.json",
    JSON.stringify({ ok: false, err: String(e.stack || e) }, null, 2)
  );
  console.error(e);
  process.exit(1);
} finally {
  await browser.close().catch(() => {});
}

function summarize(b) {
  return {
    isMi: b.isMi,
    isB4: b.isB4,
    status: b.status,
    postLen: b.postLen,
    respLen: b.respLen,
    url: b.url?.slice(0, 200),
    hasAAAA: /AAAA/.test(b.post || ""),
    hasId: /id_token/.test(b.respBody || ""),
    empty3: /null,null,null,\[3\]/.test(b.respBody || ""),
    respHead: (b.respBody || "").slice(0, 200).replace(/\n/g, "|"),
    referer: b.headers?.referer || b.headers?.Referer,
  };
}
