/**
 * Deep signal compare: what chrome vs jsdom actually produce for
 * canvas pixels, audio hash, webgl readPixels during classic FP draws.
 * Then mint jsdom and MI.
 */
import { readFileSync, writeFileSync } from "node:fs";
import puppeteer from "puppeteer";
import {
  CookieJar, resolveProxy, installProxy, jarFetch, absUrl, batchUrl, batchBody, googleBatch,
} from "../src/httpJar.js";
import {
  extractBotguardPack, extractWizContext, mintBotguardToken,
} from "../src/botguardMint.js";
import { createFingerprintEnv, OPENAUTH, RPC, CHROME_UA } from "../src/env.js";
import { assertMiAcceptsToken, buildMi613eParams } from "../src/protocolLoginZero.js";
import { parseAccounts } from "../src/accountParser.js";

const SCRATCH =
  "C:/Users/93715/AppData/Local/Temp/grok-goal-67a1457cd9bc/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
installProxy(resolveProxy());

const FP_DRAW = `
(() => {
  const out = {};
  // canvas 2d classic
  const c = document.createElement("canvas");
  c.width = 220; c.height = 30;
  const x = c.getContext("2d");
  x.textBaseline = "top";
  x.font = "14px 'Arial'";
  x.fillStyle = "#f60";
  x.fillRect(125, 1, 62, 20);
  x.fillStyle = "#069";
  x.fillText("Cwm fjordbank glyphs vext quiz, \\uD83D\\uDE03", 2, 15);
  x.fillStyle = "rgba(102, 204, 0, 0.7)";
  x.fillText("Cwm fjordbank glyphs vext quiz, \\uD83D\\uDE03", 4, 17);
  out.canvasData = c.toDataURL();
  out.canvasLen = out.canvasData.length;
  try {
    const img = x.getImageData(0, 0, 220, 30);
    let sum = 0, nz = 0;
    for (let i = 0; i < img.data.length; i++) {
      sum = (sum + img.data[i]) >>> 0;
      if (img.data[i]) nz++;
    }
    out.imageData = { sum, nz, len: img.data.length, sample: Array.from(img.data.slice(0, 16)) };
  } catch (e) {
    out.imageData = { err: e.message };
  }
  // webgl
  const cg = document.createElement("canvas");
  cg.width = 300; cg.height = 150;
  const gl = cg.getContext("webgl") || cg.getContext("experimental-webgl");
  if (gl) {
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    out.gl = {
      vendor: gl.getParameter(0x1f00),
      renderer: gl.getParameter(0x1f01),
      unmasked: ext ? gl.getParameter(0x9246) : null,
      depth: gl.getParameter(0x0d56),
      samples: gl.getParameter(0x80a9),
      viewport: Array.from(gl.getParameter(0x0d3a) || []),
      frag: gl.getParameter(0x8dfd),
      extsN: gl.getSupportedExtensions()?.length,
    };
    gl.clearColor(0.2, 0.4, 0.6, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    const px = new Uint8Array(4);
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    out.gl.readPixels = Array.from(px);
    // draw a triangle if possible for more signal
    try {
      const vs = gl.createShader(gl.VERTEX_SHADER);
      gl.shaderSource(vs, "attribute vec2 p;void main(){gl_Position=vec4(p,0,1);}");
      gl.compileShader(vs);
      const fs = gl.createShader(gl.FRAGMENT_SHADER);
      gl.shaderSource(fs, "void main(){gl_FragColor=vec4(0.1,0.2,0.3,1);}");
      gl.compileShader(fs);
      const prog = gl.createProgram();
      gl.attachShader(prog, vs);
      gl.attachShader(prog, fs);
      gl.linkProgram(prog);
      gl.useProgram(prog);
      const buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-0.5,-0.5,0.5,-0.5,0,0.5]), gl.STATIC_DRAW);
      const loc = gl.getAttribLocation(prog, "p");
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      const px2 = new Uint8Array(4);
      gl.readPixels(150, 75, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px2);
      out.gl.triPixels = Array.from(px2);
    } catch (e) {
      out.gl.triErr = e.message;
    }
  } else out.gl = null;
  // audio
  try {
    const AC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    if (AC) {
      const ac = new AC(1, 44100, 44100);
      const osc = ac.createOscillator();
      const comp = ac.createDynamicsCompressor();
      osc.type = "triangle";
      osc.frequency.value = 10000;
      osc.connect(comp);
      comp.connect(ac.destination);
      osc.start(0);
      // sync render if available
      out.audio = { sampleRate: ac.sampleRate, state: ac.state };
    } else out.audio = { err: "no OAC" };
  } catch (e) {
    out.audio = { err: e.message };
  }
  out.perfNow = performance.now();
  out.dpr = devicePixelRatio;
  out.hw = navigator.hardwareConcurrency;
  out.langs = [...navigator.languages];
  return out;
})()
`;

// chrome
const browser = await puppeteer.launch({
  headless: true,
  args: ["--no-sandbox", "--proxy-server=http://127.0.0.1:7897"],
});
let chromeFp;
try {
  const page = await browser.newPage();
  await page.setUserAgent(CHROME_UA);
  await page.goto("about:blank");
  chromeFp = await page.evaluate(FP_DRAW);
} finally {
  await browser.close().catch(() => {});
}

// jsdom
const { window: w } = await createFingerprintEnv({});
const jsdomFp = w.eval(FP_DRAW);

const diff = {
  canvasLen: { c: chromeFp.canvasLen, j: jsdomFp.canvasLen, same: chromeFp.canvasLen === jsdomFp.canvasLen },
  canvasHeadSame: chromeFp.canvasData?.slice(0, 80) === jsdomFp.canvasData?.slice(0, 80),
  imageData: { c: chromeFp.imageData, j: jsdomFp.imageData },
  gl: {
    c: chromeFp.gl,
    j: jsdomFp.gl,
    readPixelsSame: JSON.stringify(chromeFp.gl?.readPixels) === JSON.stringify(jsdomFp.gl?.readPixels),
    triSame: JSON.stringify(chromeFp.gl?.triPixels) === JSON.stringify(jsdomFp.gl?.triPixels),
  },
  audio: { c: chromeFp.audio, j: jsdomFp.audio },
};

writeFileSync(SCRATCH + "/fp_deep_compare.json", JSON.stringify(diff, null, 2));
console.log(JSON.stringify(diff, null, 2));

// still run mint accept baseline for evidence freshness
const jar = new CookieJar();
const authUrl = OPENAUTH.authorizeBase + "fp" + Math.random().toString(36).slice(2);
let r = await jarFetch(jar, authUrl);
r = await jarFetch(jar, OPENAUTH.googleAuthorize, { referer: authUrl });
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
const wiz = extractWizContext(html, pageUrl);
const pack = extractBotguardPack(html);
const mint = await mintBotguardToken({
  ...pack,
  email: acc.email,
  html,
  pageUrl,
  cookie: jar.header(pageUrl),
});
let accept = { TL: false };
if (mint.bang) {
  const miParams = buildMi613eParams({ email: acc.email, bgToken: mint.token, wiz });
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
  accept = assertMiAcceptsToken(await miRes.text());
}
writeFileSync(
  SCRATCH + "/mint-accept.json",
  JSON.stringify(
    {
      engine: "jsdom",
      bang: mint.bang,
      tokenLen: mint.token?.length,
      tokenHead: mint.token?.slice(0, 48),
      ...accept,
      fpDeep: {
        canvasLenSame: diff.canvasLen.same,
        readPixelsSame: diff.gl.readPixelsSame,
        triSame: diff.gl.triSame,
      },
      ts: Date.now(),
    },
    null,
    2
  )
);
console.log("mint", { bang: mint.bang, ...accept });
process.exit(accept.TL ? 0 : 1);
