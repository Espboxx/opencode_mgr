/**
 * Natural Chrome Next click; capture batchexecute MI613e request body
 * (contains accepted BotGuard token) via CDP Network.
 */
import { readFileSync, writeFileSync } from "node:fs";
import puppeteer from "puppeteer";
import { CHROME_UA, OPENAUTH } from "../src/env.js";
import { parseAccounts } from "../src/accountParser.js";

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

const batches = [];
let out = {};
try {
  const page = await browser.newPage();
  await page.setUserAgent(CHROME_UA);
  await page.setViewport({ width: 1525, height: 904, deviceScaleFactor: 1.5 });
  await page.evaluateOnNewDocument(() => {
    Object.defineProperty(navigator, "webdriver", { get: () => undefined });
  });

  // CDP network
  const client = await page.createCDPSession();
  await client.send("Network.enable");
  client.on("Network.requestWillBeSent", (params) => {
    const u = params.request?.url || "";
    if (!/batchexecute/i.test(u)) return;
    const post = params.request.postData || "";
    const isMi = /MI613e/.test(post) || /MI613e/.test(u);
    const isB4 = /B4hajb/.test(post) || /B4hajb/.test(u);
    if (!isMi && !isB4 && !/AccountsSignInUi/i.test(u)) return;
    // extract bang token from post body
    let token = null;
    const m = post.match(/!(?:[A-Za-z0-9_\-]{20,})/);
    if (m) token = m[0].slice(0, 80);
    // longer search for ! token
    const m2 = post.match(/!([A-Za-z0-9_\-]{100,})/);
    if (m2) token = "!" + m2[1];
    batches.push({
      url: u.slice(0, 200),
      isMi,
      isB4,
      postLen: post.length,
      tokenLen: token?.length,
      tokenHead: token?.slice(0, 48),
      hasAAAA: token?.includes("AAAA"),
      postHead: post.slice(0, 200),
      // store full post if MI
      post: isMi ? post : post.slice(0, 500),
    });
  });

  const authUrl =
    OPENAUTH.authorizeBase + "nm" + Math.random().toString(36).slice(2);
  await page.goto(authUrl, { waitUntil: "networkidle2", timeout: 90000 });
  await page.waitForSelector('a[href*="/google/authorize"]', { timeout: 15000 });
  await Promise.all([
    page
      .waitForNavigation({ waitUntil: "networkidle2", timeout: 90000 })
      .catch(() => {}),
    page.click('a[href*="/google/authorize"]'),
  ]);
  await page.waitForSelector("#identifierId", { visible: true, timeout: 60000 });
  for (let i = 0; i < 60; i++) {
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
  await new Promise((r) => setTimeout(r, 2500));

  const next =
    (await page.$("#identifierNext")) ||
    (await page.$("#identifierNext button"));
  if (next) {
    await Promise.all([
      page
        .waitForNavigation({ waitUntil: "networkidle2", timeout: 45000 })
        .catch(() => {}),
      next.click(),
    ]);
  } else {
    await page.keyboard.press("Enter");
    await page
      .waitForNavigation({ waitUntil: "networkidle2", timeout: 45000 })
      .catch(() => {});
  }
  await new Promise((r) => setTimeout(r, 3000));

  const pageSnap = await page.evaluate(() => ({
    url: location.href,
    hasPwd:
      !!document.querySelector('input[type="password"]') ||
      /challenge\/pwd/i.test(location.href),
    textHead: (document.body?.innerText || "").slice(0, 250),
  }));

  // Parse MI response from network responses if any
  out = {
    method: "chrome-capture-mi-network",
    email: acc.email,
    page: pageSnap,
    batchesN: batches.length,
    batches: batches.map((b) => ({
      isMi: b.isMi,
      isB4: b.isB4,
      url: b.url,
      postLen: b.postLen,
      tokenLen: b.tokenLen,
      tokenHead: b.tokenHead,
      hasAAAA: b.hasAAAA,
    })),
    miPosts: batches.filter((b) => b.isMi),
  };

  // save full MI post for offline analysis
  if (out.miPosts[0]?.post) {
    writeFileSync(S + "/chrome_mi_post_raw.txt", out.miPosts[0].post);
  }
} finally {
  await browser.close().catch(() => {});
}

writeFileSync(S + "/chrome_capture_mi_network.json", JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
