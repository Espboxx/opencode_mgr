/**
 * Count createElement during single asyncSnap — chrome vs jsdom same program.
 * Double host-collect (×2 canvas/span/a/iframe/audio/video) is body-bloat suspect.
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
  createFingerprintEnv,
  CHROME_UA,
  OPENAUTH,
  RPC,
} from "../src/env.js";
import {
  assertMiAcceptsToken,
  buildMi613eParams,
} from "../src/protocolLoginZero.js";
import { parseAccounts } from "../src/accountParser.js";

const S =
  process.env.OPENCODE_SCRATCH ||
  "C:/Users/93715/AppData/Local/Temp/grok-goal-449fced5b757/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
installProxy(resolveProxy());
process.env.OPENCODE_BSC_LOAD_MS = "140";
process.env.OPENCODE_BLOCK_MID_IFRAME = "1";
process.env.OPENCODE_MINT_LAYOUT_EMIT = "0";

function r52(tok) {
  if (!tok?.startsWith("!")) return null;
  let b = tok.slice(1).replace(/-/g, "+").replace(/_/g, "/");
  while (b.length % 4) b += "=";
  const buf = Buffer.from(b, "base64");
  for (let i = 85; i < 140 && i < buf.length - 8; i++) {
    if (buf[i] !== 0x52) continue;
    const next = buf.readUInt32BE(i + 1);
    if (next <= 0 || next > 4000) continue;
    const p = buf.subarray(i + 5, Math.min(i + 5 + next, buf.length));
    return {
      prev: buf.readUInt32BE(i - 4),
      next,
      bodyLen: Math.max(0, p.length - 6),
      body: p.subarray(6).toString("hex"),
      marker: p.subarray(0, 6).toString("hex"),
      AAAA: tok.includes("AAAA"),
      beforeR: buf.subarray(i - 16, i).toString("hex"),
      len: tok.length,
    };
  }
  return null;
}

async function mi(jar, tok, wiz, pageUrl) {
  if (!tok?.startsWith("!")) return { err: "no bang" };
  const p = buildMi613eParams({ email: acc.email, bgToken: tok, wiz });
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
  return { status: res.status, ...assertMiAcceptsToken(await res.text()) };
}

const jar = new CookieJar();
const auth =
  OPENAUTH.authorizeBase + "sc" + Math.random().toString(36).slice(2);
let r = await jarFetch(jar, auth);
r = await jarFetch(jar, OPENAUTH.googleAuthorize, { referer: auth });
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

const browser = await puppeteer.launch({
  headless: "new",
  args: [
    "--disable-blink-features=AutomationControlled",
    "--proxy-server=http://127.0.0.1:7897",
  ],
});
let chromeOut = null;
try {
  const page = await browser.newPage();
  await page.setUserAgent(CHROME_UA);
  await page.setViewport({ width: 1525, height: 904, deviceScaleFactor: 1.5 });
  const aurl =
    OPENAUTH.authorizeBase + "scc" + Math.random().toString(36).slice(2);
  await page.goto(aurl, { waitUntil: "networkidle2", timeout: 90000 });
  await page.waitForSelector('a[href*="/google/authorize"]', {
    timeout: 15000,
  });
  await Promise.all([
    page
      .waitForNavigation({ waitUntil: "domcontentloaded", timeout: 90000 })
      .catch(() => {}),
    page.click('a[href*="/google/authorize"]'),
  ]);
  await page.waitForSelector("#identifierId", { timeout: 60000 });
  for (let i = 0; i < 50; i++) {
    if (await page.evaluate(() => !!(window.botguard && window.botguard.a)))
      break;
    await new Promise((res) => setTimeout(res, 300));
  }

  chromeOut = await page.evaluate(
    async (interp, program, email) => {
      const t0 = Date.now();
      let inSnap = false;
      const creates = [];
      const reads = [];
      const oce = document.createElement.bind(document);
      document.createElement = function (tag, ...a) {
        const el = oce(tag, ...a);
        const tn = String(tag).toLowerCase();
        if (inSnap) {
          creates.push({ t: Date.now() - t0, tag: tn });
          if (["span", "a", "canvas", "iframe", "audio", "video"].includes(tn)) {
            // measure after append via MutationObserver-ish: patch appendChild
            const probe = () => {
              try {
                const r = el.getBoundingClientRect();
                const cs = getComputedStyle(el);
                reads.push({
                  t: Date.now() - t0,
                  tag: tn,
                  text: String(el.textContent || "").slice(0, 20),
                  codes: [...String(el.textContent || "")]
                    .slice(0, 4)
                    .map((c) => c.codePointAt(0)),
                  connected: el.isConnected,
                  ow: el.offsetWidth,
                  oh: el.offsetHeight,
                  gbcr: [r.width, r.height],
                  font: (cs.font || "").slice(0, 50),
                  fontSize: cs.fontSize,
                  fontFamily: (cs.fontFamily || "").slice(0, 40),
                  display: cs.display,
                  pos: cs.position,
                  parent: el.parentNode?.nodeName,
                });
              } catch (e) {
                reads.push({ err: String(e.message), tag: tn });
              }
            };
            // probe on next style/text mutation
            const obs = new MutationObserver(() => {
              probe();
            });
            try {
              obs.observe(el, {
                attributes: true,
                childList: true,
                characterData: true,
                subtree: true,
              });
            } catch {
              /* ignore */
            }
            queueMicrotask(probe);
            setTimeout(() => {
              probe();
              try {
                obs.disconnect();
              } catch {
                /* ignore */
              }
            }, 0);
            setTimeout(probe, 5);
          }
        }
        return el;
      };

      if (!window.botguard?.a) eval(interp);
      const bg = window.botguard;
      const el = document.querySelector("#identifierId");
      if (el) {
        el.value = email;
        el.setAttribute("data-initial-value", email);
      }
      try {
        bg.f(() => {});
        bg.f(() => {});
      } catch {
        /* ignore */
      }
      let asyncSnap = null;
      bg.a(
        program,
        (s) => {
          if (typeof s === "function") asyncSnap = s;
        },
        true,
        undefined,
        () => {},
        [[], []],
        "",
        false,
        [() => {}, () => {}, () => {}, () => {}]
      );
      await new Promise((res) => setTimeout(res, 140));
      let tok = null;
      if (typeof asyncSnap === "function") {
        await new Promise((resolve) => {
          const to = setTimeout(resolve, 500);
          try {
            inSnap = true;
            asyncSnap((s) => {
              if (typeof s === "string" && s.startsWith("!")) tok = s;
              inSnap = false;
              clearTimeout(to);
              resolve();
            }, [null, null, null, null]);
          } catch {
            inSnap = false;
            clearTimeout(to);
            resolve();
          }
        });
      }
      // wait mutation probes
      await new Promise((res) => setTimeout(res, 30));
      return { tok, creates, reads, t: Date.now() - t0 };
    },
    pack.interpreter,
    pack.program,
    acc.email
  );
} finally {
  await browser.close().catch(() => {});
}

// jsdom
let htmlOpt = html.replace(
  /<script\b([^>]*)\bsrc\s*=\s*(["'])([^"']*)\2([^>]*)>\s*<\/script>/gi,
  (full, pre, q, src, post) => {
    const attrs = String(pre) + String(post);
    if (/\bid\s*=\s*["']base-js["']/i.test(attrs)) {
      return (
        "<script" +
        pre +
        ' id="base-js" data-src=' +
        q +
        src +
        q +
        post +
        "></script>"
      );
    }
    return "";
  }
);
const { window } = await createFingerprintEnv({
  url: pageUrl,
  userAgent: CHROME_UA,
  html: htmlOpt,
});
for (const part of (jar.header(pageUrl) || "").split(";")) {
  const t = part.trim();
  if (t)
    try {
      window.document.cookie = t + "; path=/";
    } catch {
      /* ignore */
    }
}

const t0 = Date.now();
let inSnap = false;
const creates = [];
const reads = [];
const oce = window.document.createElement.bind(window.document);
window.document.createElement = function (tag, ...a) {
  const el = oce(tag, ...a);
  const tn = String(tag).toLowerCase();
  if (inSnap) {
    creates.push({ t: Date.now() - t0, tag: tn });
    if (["span", "a", "canvas", "iframe", "audio", "video"].includes(tn)) {
      const probe = () => {
        try {
          const r = el.getBoundingClientRect();
          let font = "";
          let fontSize = "";
          let fontFamily = "";
          let display = "";
          let pos = "";
          try {
            const cs = window.getComputedStyle?.(el);
            font = (cs?.font || "").slice?.(0, 50);
            fontSize = cs?.fontSize;
            fontFamily = (cs?.fontFamily || "").slice?.(0, 40);
            display = cs?.display;
            pos = cs?.position;
          } catch {
            /* ignore */
          }
          reads.push({
            t: Date.now() - t0,
            tag: tn,
            text: String(el.textContent || "").slice(0, 20),
            codes: [...String(el.textContent || "")]
              .slice(0, 4)
              .map((c) => c.codePointAt(0)),
            connected: el.isConnected,
            ow: el.offsetWidth,
            oh: el.offsetHeight,
            gbcr: [r.width, r.height],
            font,
            fontSize,
            fontFamily,
            display,
            pos,
            parent: el.parentNode?.nodeName,
            styleFont: String(el.style?.font || "").slice(0, 50),
            styleFs: String(el.style?.fontSize || ""),
            stylePos: String(el.style?.position || ""),
          });
        } catch (e) {
          reads.push({ err: String(e.message), tag: tn });
        }
      };
      queueMicrotask(probe);
      setTimeout(probe, 0);
      setTimeout(probe, 5);
    }
  }
  return el;
};

window.eval(pack.interpreter);
const bg = window.botguard;
let id = window.document.querySelector("#identifierId");
if (!id) {
  id = window.document.createElement("input");
  id.id = "identifierId";
  id.type = "text";
  window.document.body.appendChild(id);
}
id.value = acc.email;
id.setAttribute("data-initial-value", acc.email);

let fCalls = 0;
const callF = () => {
  if (fCalls >= 2 || typeof bg.f !== "function") return;
  try {
    bg.f(() => {});
    fCalls++;
  } catch {
    /* ignore */
  }
};
let polls = 0;
const pollF = () => {
  polls++;
  if (typeof bg.f === "function") {
    callF();
    setTimeout(callF, 1);
    return;
  }
  if (polls < 50) setTimeout(pollF, 0);
};
Promise.resolve().then(pollF);

let asyncSnap = null;
bg.a(
  pack.program,
  (s) => {
    if (typeof s === "function") asyncSnap = s;
  },
  true,
  undefined,
  () => {},
  [[], []],
  "",
  false,
  [() => {}, () => {}, () => {}, () => {}]
);

await new Promise((res) => setTimeout(res, 200));
let jTok = null;
if (typeof asyncSnap === "function") {
  await new Promise((resolve) => {
    const to = setTimeout(resolve, 800);
    try {
      inSnap = true;
      asyncSnap((s) => {
        if (typeof s === "string" && s.startsWith("!")) jTok = s;
        inSnap = false;
        clearTimeout(to);
        resolve();
      }, [null, null, null, null]);
    } catch {
      inSnap = false;
      clearTimeout(to);
      resolve();
    }
  });
}
await new Promise((res) => setTimeout(res, 30));

const cTok = chromeOut?.tok;
const out = {
  chrome: {
    mi: cTok ? await mi(jar, cTok, wiz, pageUrl) : null,
    r52: r52(cTok),
    creates: chromeOut?.creates,
    createCount: chromeOut?.creates?.length,
    tags: (chromeOut?.creates || []).map((x) => x.tag),
    reads: chromeOut?.reads,
  },
  jsdom: {
    mi: jTok ? await mi(jar, jTok, wiz, pageUrl) : null,
    r52: r52(jTok),
    creates,
    createCount: creates.length,
    tags: creates.map((x) => x.tag),
    reads,
    fCalls,
  },
};

writeFileSync(S + "/snap_create_count.json", JSON.stringify(out, null, 2));
console.log(
  JSON.stringify(
    {
      chrome: {
        TL: out.chrome.mi?.TL,
        r52: out.chrome.r52 && {
          bodyLen: out.chrome.r52.bodyLen,
          prev: out.chrome.r52.prev,
          AAAA: out.chrome.r52.AAAA,
        },
        createCount: out.chrome.createCount,
        tags: out.chrome.tags,
        spanReads: (out.chrome.reads || []).filter((x) => x.tag === "span"),
      },
      jsdom: {
        TL: out.jsdom.mi?.TL,
        r52: out.jsdom.r52 && {
          bodyLen: out.jsdom.r52.bodyLen,
          prev: out.jsdom.r52.prev,
          AAAA: out.jsdom.r52.AAAA,
        },
        createCount: out.jsdom.createCount,
        tags: out.jsdom.tags,
        spanReads: (out.jsdom.reads || []).filter((x) => x.tag === "span"),
      },
    },
    null,
    2
  )
);
