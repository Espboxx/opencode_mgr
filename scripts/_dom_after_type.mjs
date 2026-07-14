/**
 * Compare DOM/input state after type-full-email vs set-value in Chrome.
 */
import puppeteer from "puppeteer";
import { writeFileSync, readFileSync } from "node:fs";
import { CHROME_UA, OPENAUTH } from "../src/env.js";
import { parseAccounts } from "../src/accountParser.js";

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
  const authUrl = OPENAUTH.authorizeBase + "ds" + Math.random().toString(36).slice(2);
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

function snapDom() {
  const el = document.querySelector("#identifierId");
  if (!el) return { err: "no input" };
  return {
    value: el.value,
    valueLen: el.value.length,
    type: el.type,
    name: el.name,
    id: el.id,
    autocomplete: el.autocomplete,
    selectionStart: el.selectionStart,
    selectionEnd: el.selectionEnd,
    selectionDirection: el.selectionDirection,
    active: document.activeElement === el,
    activeTag: document.activeElement?.tagName,
    activeId: document.activeElement?.id,
    defaultValue: el.defaultValue,
    readOnly: el.readOnly,
    disabled: el.disabled,
    required: el.required,
    validity: el.validity
      ? {
          valid: el.validity.valid,
          valueMissing: el.validity.valueMissing,
          typeMismatch: el.validity.typeMismatch,
        }
      : null,
    className: el.className,
    ariaInvalid: el.getAttribute("aria-invalid"),
    ariaLabel: el.getAttribute("aria-label"),
    formAction: el.form?.action?.slice?.(0, 80),
    // Polymer/Lit host?
    hasValueProp: "value" in el,
    // check surrounding Google form state
    jsname: el.getAttribute("jsname"),
    dataInitial: el.getAttribute("data-initial-value"),
  };
}

const results = {};

// A: type full
{
  const { browser, page } = await open();
  await page.type("#identifierId", EMAIL, { delay: 15 });
  results.type = await page.evaluate(snapDom);
  await browser.close();
}

// B: set value
{
  const { browser, page } = await open();
  await page.evaluate((email) => {
    const el = document.querySelector("#identifierId");
    el.value = email;
  }, EMAIL);
  results.setValue = await page.evaluate(snapDom);
  await browser.close();
}

// C: set value + focus + setSelectionRange to end
{
  const { browser, page } = await open();
  await page.evaluate((email) => {
    const el = document.querySelector("#identifierId");
    el.focus();
    el.value = email;
    el.setSelectionRange(email.length, email.length);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  }, EMAIL);
  results.setValueSelect = await page.evaluate(snapDom);
  await browser.close();
}

// D: CDP Input.insertText
{
  const { browser, page } = await open();
  await page.click("#identifierId");
  await page.keyboard.type(EMAIL, { delay: 15 });
  results.keyboardType = await page.evaluate(snapDom);
  await browser.close();
}

console.log(JSON.stringify(results, null, 2));
writeFileSync(SCRATCH + "/dom_after_type.json", JSON.stringify(results, null, 2));

// Diff type vs setValue
const diffs = {};
for (const k of Object.keys(results.type || {})) {
  if (JSON.stringify(results.type[k]) !== JSON.stringify(results.setValue?.[k])) {
    diffs[k] = { type: results.type[k], setValue: results.setValue?.[k] };
  }
}
console.log("DIFF type vs setValue", diffs);
