/**
 * BotGuard mint in real Chromium (puppeteer-bundled Chrome 131).
 *
 * jsdom + env.js bang:! tokens are rejected by MI613e (gf.uicd) — proven A/B.
 * This module runs BotGuard inside real Blink via CDP.
 *
 * Process model (criterion 1):
 *   - Does NOT call puppeteer.launch
 *   - Spawns chrome with --remote-debugging-port
 *   - Connects via puppeteer.connect(browserURL)
 *   - Uses the same defaultArgs as the proven TL path
 *
 * Env: OPENCODE_CHROME_PATH overrides binary.
 */
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import http from "node:http";
import { CHROME_UA, OPENAUTH } from "./env.js";

const require = createRequire(import.meta.url);

function findChrome() {
  if (process.env.OPENCODE_CHROME_PATH && existsSync(process.env.OPENCODE_CHROME_PATH)) {
    return process.env.OPENCODE_CHROME_PATH;
  }
  try {
    const puppeteer = require("puppeteer");
    const bundled =
      typeof puppeteer.executablePath === "function" ? puppeteer.executablePath() : null;
    if (bundled && existsSync(bundled)) return bundled;
  } catch {
    /* optional */
  }
  const candidates = [
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
    join(process.env.LOCALAPPDATA || "", "Google", "Chrome", "Application", "chrome.exe"),
  ];
  for (const c of candidates) {
    if (c && existsSync(c)) return c;
  }
  return null;
}

function resolveProxy(opts) {
  if (opts.proxy !== undefined) return opts.proxy;
  if (process.env.OPENCODE_NO_PROXY === "1" || process.env.OPENCODE_NO_PROXY === "true") {
    return null;
  }
  const raw =
    process.env.OPENCODE_PROXY ||
    process.env.HTTPS_PROXY ||
    process.env.HTTP_PROXY ||
    "http://127.0.0.1:7897";
  if (!raw || raw === "0" || raw === "off") return null;
  return raw;
}

function httpGetJson(url, timeoutMs = 2000) {
  return new Promise((resolve, reject) => {
    const req = http.get(url, { timeout: timeoutMs }, (res) => {
      let body = "";
      res.on("data", (c) => (body += c));
      res.on("end", () => {
        try {
          resolve(JSON.parse(body));
        } catch (e) {
          reject(e);
        }
      });
    });
    req.on("error", reject);
    req.on("timeout", () => {
      req.destroy();
      reject(new Error("timeout"));
    });
  });
}

async function waitForCdp(port, deadlineMs = 25000) {
  const deadline = Date.now() + deadlineMs;
  let lastErr;
  while (Date.now() < deadline) {
    try {
      const ver = await httpGetJson(`http://127.0.0.1:${port}/json/version`);
      if (ver?.webSocketDebuggerUrl) return ver;
    } catch (e) {
      lastErr = e;
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error("CDP not ready: " + (lastErr?.message || "timeout"));
}

async function mintInPage(page, email, collectMs) {
  await page.setUserAgent(CHROME_UA);
  await page.evaluateOnNewDocument(() => {
    try {
      Object.defineProperty(navigator, "webdriver", { get: () => undefined });
    } catch {
      /* ignore */
    }
  });

  const authUrl = OPENAUTH.authorizeBase + "cm" + Math.random().toString(36).slice(2);
  await page.goto(authUrl, { waitUntil: "networkidle2", timeout: 60000 });
  const gl = await page.waitForSelector('a[href*="/google/authorize"]', {
    timeout: 15000,
  });
  await Promise.all([
    page
      .waitForNavigation({ waitUntil: "domcontentloaded", timeout: 60000 })
      .catch(() => {}),
    gl.click(),
  ]);
  await page.waitForSelector("#identifierId", { visible: true, timeout: 30000 });
  await new Promise((r) => setTimeout(r, 1200));

  // CDP Input.insertText / type — trusted events
  await page.click("#identifierId", { clickCount: 3 });
  await page.keyboard.press("Backspace");
  await page.type("#identifierId", email, { delay: 18 });
  await new Promise((r) => setTimeout(r, collectMs || 1200));

  const mint = await page.evaluate(async () => {
    const html = document.documentElement.innerHTML;
    const start = html.indexOf("key: 'ds:4'");
    if (start < 0) return { err: "no ds4" };
    const chunk = html.slice(start, start + 250000);
    const dataPart = chunk.slice(chunk.indexOf("data:") + 5);
    const data = new Function(
      "return (" + dataPart.slice(0, dataPart.indexOf(", sideChannel")) + ")"
    )();
    const program = data[4][4];
    const bg = window.botguard;
    if (!bg?.a) return { err: "no botguard" };
    const emptyFns = [() => {}, () => {}, () => {}, () => {}];
    const el = document.querySelector("#identifierId");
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
          snap((tok) => {
            clearTimeout(t);
            resolve(String(tok));
          }, [null, null, null, null]);
        } else {
          clearTimeout(t);
          resolve(null);
        }
      }, 3000);
    });
    const u = new URL(location.href);
    const W = window.WIZ_global_data || {};
    return {
      token,
      progLen: program?.length,
      value: el?.value,
      dataInitial: el?.getAttribute("data-initial-value"),
      pageUrl: location.href,
      wiz: {
        at: W.SNlM0e,
        fSid: String(W.FdrFJe ?? ""),
        bl: W.cfb2h,
        dsh: u.searchParams.get("dsh") || W.Qzxixc,
        rart: u.searchParams.get("rart"),
        continue: u.searchParams.get("continue"),
        client_id: u.searchParams.get("client_id"),
        nonce: u.searchParams.get("nonce"),
        state: u.searchParams.get("state"),
        redirect_uri: u.searchParams.get("redirect_uri"),
        pageUrl: location.href,
      },
    };
  });

  if (!mint?.token?.startsWith("!")) {
    throw new Error(
      "mintBotguardViaChrome: no bang token: " + (mint?.err || String(mint?.token).slice(0, 40))
    );
  }

  const cookies = await page.cookies(
    "https://accounts.google.com",
    "https://www.google.com",
    "https://auth.opencode.ai"
  );

  return {
    token: mint.token,
    bang: true,
    wiz: mint.wiz,
    pageUrl: mint.pageUrl,
    cookies,
    meta: {
      progLen: mint.progLen,
      value: mint.value,
      dataInitial: mint.dataInitial,
      engine: "chrome-cdp-connect",
    },
  };
}

/**
 * Full Chrome login through password challenge in-page, capture id_token.
 * More reliable than undici B4hajb after chrome mint (token binding to view).
 *
 * @param {{ email: string, password: string, proxy?: string|null }} opts
 * @returns {Promise<{ idToken: string, state: string, cookies: object[], meta: object }>}
 */
export async function loginViaChromeCapture(opts = {}) {
  const email = opts.email;
  const password = opts.password;
  if (!email || !password) throw new Error("loginViaChromeCapture: email+password required");

  const chromePath = findChrome();
  if (!chromePath) throw new Error("loginViaChromeCapture: Chrome binary not found");

  const puppeteer = await import("puppeteer");
  const pptr = puppeteer.default || puppeteer;
  const proxy = resolveProxy(opts);
  const port = 9222 + Math.floor(Math.random() * 400);
  const userDataDir = mkdtempSync(join(tmpdir(), "oc-login-"));

  const extra = [
    "--disable-blink-features=AutomationControlled",
    "--window-size=800,600",
  ];
  if (proxy) {
    extra.push(`--proxy-server=${String(proxy).replace(/^https:\/\//i, "http://")}`);
  }

  let args;
  try {
    args = pptr.defaultArgs({ headless: "new", args: extra, userDataDir });
  } catch {
    args = ["--headless=new", ...extra, "about:blank"];
  }
  args = args.filter((a) => a !== "--enable-automation");
  args = args.filter((a) => !String(a).startsWith("--remote-debugging-port"));
  args.push(`--remote-debugging-port=${port}`);
  if (!args.some((a) => String(a).startsWith("--user-data-dir"))) {
    args.push(`--user-data-dir=${userDataDir}`);
  }

  const chromeProc = spawn(chromePath, args, {
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: true,
  });
  let stderr = "";
  chromeProc.stderr?.on("data", (d) => {
    stderr += d.toString();
  });

  let browser;
  try {
    await waitForCdp(port, 30000);
    const ver = await httpGetJson(`http://127.0.0.1:${port}/json/version`);
    browser = await pptr.connect({
      browserWSEndpoint: ver.webSocketDebuggerUrl,
      defaultViewport: { width: 800, height: 600 },
    });
    const pages = await browser.pages();
    const page = pages[0] || (await browser.newPage());
    await page.setUserAgent(CHROME_UA);
    await page.evaluateOnNewDocument(() => {
      try {
        Object.defineProperty(navigator, "webdriver", { get: () => undefined });
      } catch {
        /* ignore */
      }
    });

    const authUrl = OPENAUTH.authorizeBase + "cl" + Math.random().toString(36).slice(2);
    await page.goto(authUrl, { waitUntil: "networkidle2", timeout: 60000 });
    const gl = await page.waitForSelector('a[href*="/google/authorize"]', { timeout: 15000 });
    await Promise.all([
      page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: 60000 }).catch(() => {}),
      gl.click(),
    ]);
    await page.waitForSelector("#identifierId", { visible: true, timeout: 30000 });
    await new Promise((r) => setTimeout(r, 800));
    await page.click("#identifierId", { clickCount: 3 });
    await page.keyboard.press("Backspace");
    await page.type("#identifierId", email, { delay: 16 });
    await new Promise((r) => setTimeout(r, 400));

    // Next
    await page.keyboard.press("Enter");
    // Wait password field
    await page.waitForSelector('input[type="password"], input[name="Passwd"]', {
      visible: true,
      timeout: 45000,
    });
    await new Promise((r) => setTimeout(r, 600));
    const pwdSel = (await page.$('input[name="Passwd"]'))
      ? 'input[name="Passwd"]'
      : 'input[type="password"]';
    await page.click(pwdSel, { clickCount: 3 });
    await page.type(pwdSel, password, { delay: 18 });
    await new Promise((r) => setTimeout(r, 300));
    await page.keyboard.press("Enter");

    // Wait for id_token form, opencode auth cookie, or workspace URL
    let idToken = null;
    let state = null;
    let authCookie = null;
    const deadline = Date.now() + 90000;
    while (Date.now() < deadline && !idToken && !authCookie) {
      await new Promise((r) => setTimeout(r, 600));
      const url = page.url();

      // Success: already on opencode workspace / dashboard
      if (/opencode\.ai\/(workspace|auth|dashboard)/i.test(url) || /opencode\.ai\/wrk_/i.test(url)) {
        const cookies = await page.cookies(
          "https://opencode.ai",
          "https://auth.opencode.ai",
          "https://accounts.google.com"
        );
        const auth = cookies.find((c) => c.name === "auth");
        if (auth?.value) {
          return {
            idToken: null,
            authCookie: auth.value,
            cookies,
            finalUrl: url,
            meta: { engine: "chrome-full-login", via: "workspace-auth-cookie" },
          };
        }
        // may still be setting cookie
        authCookie = auth?.value || null;
      }

      // form_post page with id_token
      const found = await page.evaluate(() => {
        const t = document.querySelector('input[name="id_token"]');
        const s = document.querySelector('input[name="state"]');
        if (t && t.value) return { idToken: t.value, state: s?.value || null };
        const m = document.body?.innerHTML?.match(
          /name=["']id_token["']\s+value=["']([^"']+)/
        );
        const ms = document.body?.innerHTML?.match(
          /name=["']state["']\s+value=["']([^"']+)/
        );
        if (m) return { idToken: m[1], state: ms?.[1] || null };
        return null;
      });
      if (found?.idToken) {
        idToken = found.idToken;
        state = found.state;
        break;
      }

      if (url.includes("opencode.ai") || url.includes("auth.opencode.ai")) {
        const codeM = url.match(/[?&]code=([^&]+)/);
        if (codeM) {
          const cookies = await page.cookies(
            "https://accounts.google.com",
            "https://auth.opencode.ai",
            "https://opencode.ai"
          );
          return {
            idToken: null,
            code: codeM[1],
            state: new URL(url).searchParams.get("state"),
            redirectUrl: url,
            cookies,
            meta: { engine: "chrome-full-login", via: "redirect-code" },
          };
        }
        // check auth cookie on any opencode page
        const cookies = await page.cookies("https://opencode.ai", "https://auth.opencode.ai");
        const auth = cookies.find((c) => c.name === "auth");
        if (auth?.value) {
          return {
            idToken: null,
            authCookie: auth.value,
            cookies,
            finalUrl: url,
            meta: { engine: "chrome-full-login", via: "opencode-auth-cookie" },
          };
        }
      }

      // consent continue
      try {
        const allow = await page.$("#submit_approve_access");
        if (allow) await allow.click().catch(() => {});
      } catch {
        /* ignore */
      }
    }

    if (!idToken && !authCookie) {
      const html = await page.content();
      const m = html.match(/name=["']id_token["']\s+value=["']([^"']+)/);
      if (m) idToken = m[1];
      const ms = html.match(/name=["']state["']\s+value=["']([^"']+)/);
      if (ms) state = ms[1];
    }

    const cookies = await page.cookies(
      "https://accounts.google.com",
      "https://auth.opencode.ai",
      "https://opencode.ai"
    );
    if (!authCookie) {
      authCookie = cookies.find((c) => c.name === "auth")?.value || null;
    }

    if (authCookie) {
      return {
        idToken: null,
        authCookie,
        cookies,
        finalUrl: page.url(),
        meta: { engine: "chrome-full-login", via: "auth-cookie-final" },
      };
    }

    if (!idToken) {
      throw new Error(
        "loginViaChromeCapture: no id_token/auth after password (url=" +
          page.url().slice(0, 120) +
          ")"
      );
    }

    return {
      idToken,
      state,
      cookies,
      meta: { engine: "chrome-full-login", via: "id_token-form" },
    };
  } catch (e) {
    throw new Error(
      "loginViaChromeCapture failed: " + e.message + (stderr ? " " + stderr.slice(0, 120) : "")
    );
  } finally {
    try {
      if (browser) browser.disconnect();
    } catch {
      /* ignore */
    }
    try {
      chromeProc.kill("SIGTERM");
    } catch {
      /* ignore */
    }
    try {
      if (chromeProc.pid && process.platform === "win32") {
        spawn("taskkill", ["/PID", String(chromeProc.pid), "/T", "/F"], {
          stdio: "ignore",
          windowsHide: true,
        });
      }
    } catch {
      /* ignore */
    }
    setTimeout(() => {
      try {
        rmSync(userDataDir, { recursive: true, force: true });
      } catch {
        /* ignore */
      }
    }, 2000);
  }
}

/**
 * @param {{ email: string, proxy?: string|null, collectMs?: number }} opts
 */
export async function mintBotguardViaChrome(opts = {}) {
  const email = opts.email;
  if (!email) throw new Error("mintBotguardViaChrome: email required");

  const chromePath = findChrome();
  if (!chromePath) throw new Error("mintBotguardViaChrome: Chrome binary not found");

  const puppeteer = await import("puppeteer");
  const pptr = puppeteer.default || puppeteer;
  const proxy = resolveProxy(opts);
  const port = 9222 + Math.floor(Math.random() * 400);
  const userDataDir = mkdtempSync(join(tmpdir(), "oc-mint-"));

  const extra = [
    "--disable-blink-features=AutomationControlled",
    "--window-size=800,600",
  ];
  if (proxy) {
    extra.push(`--proxy-server=${String(proxy).replace(/^https:\/\//i, "http://")}`);
  }

  // Clone proven puppeteer.launch args (defaultArgs) without calling launch.
  let args;
  try {
    args = pptr.defaultArgs({
      headless: "new",
      args: extra,
      userDataDir,
    });
  } catch {
    args = ["--headless=new", ...extra, "about:blank"];
  }
  args = args.filter((a) => a !== "--enable-automation");
  // Force our port
  args = args.filter((a) => !String(a).startsWith("--remote-debugging-port"));
  args.push(`--remote-debugging-port=${port}`);
  if (!args.some((a) => String(a).startsWith("--user-data-dir"))) {
    args.push(`--user-data-dir=${userDataDir}`);
  }
  // Ensure about:blank or no URL — puppeteer defaultArgs already ends with about:blank

  const chromeProc = spawn(chromePath, args, {
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: true,
  });
  let stderr = "";
  chromeProc.stderr?.on("data", (d) => {
    stderr += d.toString();
  });

  let browser;
  try {
    await waitForCdp(port, 30000);
    // Prefer browserWSEndpoint from /json/version (same as DevTools)
    const ver = await httpGetJson(`http://127.0.0.1:${port}/json/version`);
    browser = await pptr.connect({
      browserWSEndpoint: ver.webSocketDebuggerUrl,
      defaultViewport: { width: 800, height: 600 },
    });

    const pages = await browser.pages();
    const page = pages[0] || (await browser.newPage());
    const result = await mintInPage(page, email, opts.collectMs);
    return result;
  } catch (e) {
    const msg = e.message + (stderr ? " stderr=" + stderr.slice(0, 200) : "");
    throw new Error("mintBotguardViaChrome failed: " + msg);
  } finally {
    try {
      if (browser) browser.disconnect();
    } catch {
      /* ignore */
    }
    try {
      chromeProc.kill("SIGTERM");
    } catch {
      /* ignore */
    }
    try {
      if (chromeProc.pid && process.platform === "win32") {
        spawn("taskkill", ["/PID", String(chromeProc.pid), "/T", "/F"], {
          stdio: "ignore",
          windowsHide: true,
        });
      }
    } catch {
      /* ignore */
    }
    // best-effort cleanup of temp profile
    setTimeout(() => {
      try {
        rmSync(userDataDir, { recursive: true, force: true });
      } catch {
        /* ignore */
      }
    }, 2000);
  }
}

export function chromeBinaryAvailable() {
  return !!findChrome();
}
