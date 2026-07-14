/**
 * Natural Chrome: type email, click Next, observe whether Google accepts
 * BotGuard (pwd challenge vs identifier rejection / captcha).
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

let out = {};
try {
  const page = await browser.newPage();
  await page.setUserAgent(CHROME_UA);
  await page.setViewport({ width: 1525, height: 904, deviceScaleFactor: 1.5 });
  await page.evaluateOnNewDocument(() => {
    Object.defineProperty(navigator, "webdriver", { get: () => undefined });
  });

  const authUrl =
    OPENAUTH.authorizeBase + "nx" + Math.random().toString(36).slice(2);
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
  await page.type("#identifierId", acc.email, { delay: 22 });
  await new Promise((r) => setTimeout(r, 2500));

  // Click Next
  const nextSel = [
    "#identifierNext",
    'button[jsname="LgbsSe"]',
    "#identifierNext button",
    'div[id="identifierNext"]',
  ];
  let clicked = false;
  for (const s of nextSel) {
    const el = await page.$(s);
    if (el) {
      await Promise.all([
        page
          .waitForNavigation({ waitUntil: "networkidle2", timeout: 45000 })
          .catch(() => {}),
        el.click(),
      ]);
      clicked = true;
      break;
    }
  }
  if (!clicked) {
    await page.keyboard.press("Enter");
    await page
      .waitForNavigation({ waitUntil: "networkidle2", timeout: 45000 })
      .catch(() => {});
  }

  await new Promise((r) => setTimeout(r, 3000));

  const snap = await page.evaluate(() => {
    const url = location.href;
    const text = document.body?.innerText?.slice(0, 800) || "";
    const hasPwd =
      !!document.querySelector('input[type="password"]') ||
      /challenge\/pwd|password/i.test(url) ||
      /输入您的密码|Enter your password|密码/i.test(text);
    const hasCaptcha =
      /captcha|recaptcha|unusual traffic|验证/i.test(text) ||
      !!document.querySelector("iframe[src*='recaptcha']");
    const hasErr =
      /找不到您的 Google 帐号|Couldn.t find|Could not find|无法登录|Something went wrong/i.test(
        text
      );
    const stillId = !!document.querySelector("#identifierId");
    return {
      url,
      hasPwd,
      hasCaptcha,
      hasErr,
      stillId,
      title: document.title,
      textHead: text.slice(0, 300),
      bgKeys: window.botguard ? Object.keys(window.botguard) : [],
    };
  });

  out = { method: "chrome-click-next", email: acc.email, clicked, ...snap };
} finally {
  await browser.close().catch(() => {});
}

writeFileSync(S + "/chrome_click_next.json", JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
