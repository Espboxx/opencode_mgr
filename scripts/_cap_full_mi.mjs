/**
 * Capture full successful MI613e body from natural Chrome submit,
 * then immediately replay that exact body via undici + in-page.
 */
import puppeteer from "puppeteer";
import { writeFileSync } from "node:fs";
import { fetch as ufetch, ProxyAgent, setGlobalDispatcher } from "undici";
import { buildGoogleXhrHeaders, CHROME_UA } from "../src/env.js";

setGlobalDispatcher(new ProxyAgent("http://127.0.0.1:7897"));

const SCRATCH = "C:/Users/93715/AppData/Local/Temp/grok-goal-67a1457cd9bc/implementer";
const UA = CHROME_UA;
const EMAIL = "vincentsinhadedo@rogurgaonkvs.in";

const browser = await puppeteer.launch({
  headless: "new",
  args: [
    "--disable-blink-features=AutomationControlled",
    "--proxy-server=http://127.0.0.1:7897",
  ],
});
const page = await browser.newPage();
await page.setUserAgent(UA);
await page.evaluateOnNewDocument(() => {
  Object.defineProperty(navigator, "webdriver", { get: () => undefined });
});

const client = await page.createCDPSession();
await client.send("Fetch.enable", {
  patterns: [
    { urlPattern: "*batchexecute*", requestStage: "Request" },
    { urlPattern: "*batchexecute*", requestStage: "Response" },
  ],
});

const captures = [];
client.on("Fetch.requestPaused", async (ev) => {
  const { requestId, request, responseStatusCode, responseHeaders } = ev;
  const post = request.postData || "";
  if (post.includes("MI613e")) {
    if (responseStatusCode == null) {
      // request stage
      captures.push({
        stage: "req",
        url: request.url,
        post,
        headers: request.headers,
      });
      writeFileSync(SCRATCH + "/full_mi_post.txt", post);
      writeFileSync(SCRATCH + "/full_mi_url.txt", request.url);
      writeFileSync(SCRATCH + "/full_mi_headers.json", JSON.stringify(request.headers, null, 2));
      await client.send("Fetch.continueRequest", { requestId });
    } else {
      // response stage
      try {
        const body = await client.send("Fetch.getResponseBody", { requestId });
        const text = body.base64Encoded
          ? Buffer.from(body.body, "base64").toString("utf8")
          : body.body;
        captures.push({
          stage: "res",
          status: responseStatusCode,
          hasTL: text.includes('"TL"'),
          uicd: text.includes("gf.uicd"),
          head: text.slice(0, 600),
        });
        writeFileSync(SCRATCH + "/full_mi_res.txt", text);
        console.log("MI response TL?", text.includes('"TL"'), "uicd", text.includes("gf.uicd"));
      } catch (e) {
        console.log("get body err", e.message);
      }
      await client.send("Fetch.continueRequest", { requestId });
    }
  } else {
    await client.send("Fetch.continueRequest", { requestId });
  }
});

const authUrl =
  "https://auth.opencode.ai/authorize?client_id=app&redirect_uri=" +
  encodeURIComponent("https://opencode.ai/auth/callback") +
  "&response_type=code&state=f" +
  Math.random().toString(36).slice(2);
await page.goto(authUrl, { waitUntil: "networkidle2", timeout: 60000 });
const gl = await page.waitForSelector('a[href*="/google/authorize"]', { timeout: 8000 });
await Promise.all([
  page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: 60000 }).catch(() => {}),
  gl.click(),
]);
await page.waitForSelector("#identifierId", { visible: true, timeout: 30000 });
await new Promise((r) => setTimeout(r, 2000));
await page.type("#identifierId", EMAIL, { delay: 12 });
await page.keyboard.press("Enter");
await page.waitForSelector('input[type="password"]', { visible: true, timeout: 45000 });
await new Promise((r) => setTimeout(r, 1000));

const req = captures.find((c) => c.stage === "req");
const res = captures.find((c) => c.stage === "res");
console.log("captured req", !!req, "postLen", req?.post?.length, "res", res);

if (req) {
  // parse inner for comparison
  const inner = JSON.parse(JSON.parse(new URLSearchParams(req.post).get("f.req"))[0][0][1]);
  writeFileSync(SCRATCH + "/full_mi_inner.json", JSON.stringify(inner, null, 2));
  console.log("inner[1]", inner[1]);
  console.log("p21", inner[21], "p23", inner[23]);
  console.log("p37[0]", inner[37]?.[0]);
  console.log("p37[2][0][0]", inner[37]?.[2]?.[0]?.[0]);
  console.log("token len", inner[37]?.[2]?.[0]?.[1]?.length, "bang", String(inner[37]?.[2]?.[0]?.[1]).startsWith("!"));
  console.log("p37[4]", inner[37]?.[4]?.slice?.(0, 40));
  console.log("p37[3] structure lens", inner[37]?.[3]?.map?.((x) => (Array.isArray(x) ? x.length : typeof x)));

  // Replay exact post via undici with same cookies
  const cookies = await page.cookies();
  const cookieStr = cookies.map((c) => c.name + "=" + c.value).join("; ");
  const dsh = inner[37][0];
  const hdr = buildGoogleXhrHeaders({ dsh, cookie: cookieStr });
  hdr["Accept-Language"] = "zh-CN,zh;q=0.9";
  // use exact chrome headers if present
  for (const [k, v] of Object.entries(req.headers)) {
    if (/^x-|^content-type$|^accept/i.test(k)) hdr[k] = v;
  }
  hdr.Cookie = cookieStr;
  hdr.Referer = "https://accounts.google.com/";
  hdr.Origin = "https://accounts.google.com/";
  hdr["User-Agent"] = UA;

  const undiciRes = await ufetch(req.url, { method: "POST", headers: hdr, body: req.post });
  const undiciText = await undiciRes.text();
  console.log("replay undici exact body", {
    status: undiciRes.status,
    hasTL: undiciText.includes('"TL"'),
    uicd: undiciText.includes("gf.uicd"),
    head: undiciText.replace(/\n/g, "|").slice(0, 300),
  });

  // in-page exact body replay
  const inPage = await page.evaluate(
    async ({ url, body }) => {
      const res = await fetch(url, {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8",
          "X-Same-Domain": "1",
        },
        body,
      });
      const text = await res.text();
      return { status: res.status, hasTL: text.includes('"TL"'), uicd: text.includes("gf.uicd"), head: text.slice(0, 400) };
    },
    { url: req.url, body: req.post }
  );
  console.log("replay in-page exact body", inPage);
}

writeFileSync(SCRATCH + "/full_mi_captures.json", JSON.stringify(captures.map((c) => ({ ...c, post: c.post?.slice?.(0, 100), headers: undefined })), null, 2));
await browser.close();
