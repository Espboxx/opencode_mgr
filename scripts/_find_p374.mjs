import { readFileSync, existsSync } from "node:fs";

const post = readFileSync("src/fixtures/mi613e_template.post.txt", "utf8");
const live = JSON.parse(JSON.parse(new URLSearchParams(post).get("f.req"))[0][0][1]);
const v = live[37][4];
console.log("p37[4]", v, "len", v.length);

for (const f of [
  "C:/Users/93715/AppData/Local/Temp/grok-goal-67a1457cd9bc/implementer/ident.html",
  "C:/Users/93715/AppData/Local/Temp/grok-goal-67a1457cd9bc/implementer/ident_fresh.html",
]) {
  if (!existsSync(f)) continue;
  const html = readFileSync(f, "utf8");
  console.log(f.split("/").pop(), "contains", html.includes(v), "head", html.includes(v.slice(0, 24)));
  // ds:2
  const ds2 = html.match(/key: 'ds:2'[\s\S]{0,200}?data:(\[[\s\S]*?\]), sideChannel/);
  if (ds2) {
    const data = Function("return (" + ds2[1] + ")")();
    console.log("  ds2[0] len", String(data[0]).length, "eq p37[4]?", data[0] === v);
    console.log("  ds2", String(data[0]).slice(0, 40));
  }
}

// Compare to ds:2 program length 168 - p37[4] is 88
// Maybe derived from botguard init differently
console.log("base64?", /^[A-Za-z0-9+/]+=*$/.test(v));
