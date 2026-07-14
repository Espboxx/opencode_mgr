import { readFileSync, writeFileSync } from "node:fs";
import { createFingerprintEnv, CHROME_UA } from "../src/env.js";
import { extractBotguardPack } from "../src/botguardMint.js";

const SCRATCH = "C:/Users/93715/AppData/Local/Temp/grok-goal-67a1457cd9bc/implementer";
const html = readFileSync(SCRATCH + "/ident_fresh.html", "utf8");
const pack = extractBotguardPack(html);
console.log("program len", pack.program.length);

const { window } = await createFingerprintEnv({
  url: "https://accounts.google.com/v3/signin/identifier",
  userAgent: CHROME_UA,
});
window.eval(pack.interpreter);
const bg = window.botguard;
const body = window.document.body;

function mint(label, aArgs, conf) {
  return new Promise((resolve) => {
    const t = setTimeout(() => resolve({ label, err: "timeout" }), 15000);
    try {
      const ret = bg.a(
        ...aArgs.slice(0, 1),
        function (asyncSnap) {
          if (typeof asyncSnap === "function") {
            try {
              if (arguments.length > 1) {
                // log extra vm args
              }
              const call =
                conf === undefined
                  ? () =>
                      asyncSnap((tok) => {
                        clearTimeout(t);
                        resolve({
                          label,
                          len: String(tok).length,
                          bang: String(tok).startsWith("!"),
                          head: String(tok).slice(0, 50),
                        });
                      })
                  : () =>
                      asyncSnap((tok) => {
                        clearTimeout(t);
                        resolve({
                          label,
                          len: String(tok).length,
                          bang: String(tok).startsWith("!"),
                          head: String(tok).slice(0, 50),
                        });
                      }, conf);
              call();
            } catch (e) {
              clearTimeout(t);
              resolve({ label, err: e.message });
            }
          }
        },
        ...aArgs.slice(1)
      );
      if (Array.isArray(ret)) {
        // ignore sync
      }
    } catch (e) {
      clearTimeout(t);
      resolve({ label, err: e.message });
    }
  });
}

const results = [];

// variants of a() trailing args
const aVariants = [
  ["std", [true, body, () => {}, [[], []]]],
  ["undef-el", [true, undefined, () => {}, [[], []]]],
  ["null-el", [true, null, () => {}, [[], []]]],
  ["9args", [true, undefined, () => {}, [[], []], "", true, {}]],
  ["9args-body", [true, body, () => {}, [[], []], "", true, {}]],
  ["false-run", [false, body, () => {}, [[], []]]],
];

for (const [label, rest] of aVariants) {
  const r = await mint(
    label,
    [pack.program, null /* placeholder replaced */, ...rest],
    [null, null, null, null]
  );
  // fix: mint uses aArgs[0]=program and rest after callback
  results.push(r);
  console.log(r);
}

// re-do properly
async function mint2(label, restAfterProg, conf) {
  return new Promise((resolve) => {
    const t = setTimeout(() => resolve({ label, err: "timeout" }), 15000);
    try {
      bg.a(
        pack.program,
        function (asyncSnap) {
          if (typeof asyncSnap !== "function") return;
          try {
            const cb = (tok) => {
              clearTimeout(t);
              resolve({
                label,
                len: String(tok).length,
                bang: String(tok).startsWith("!"),
                head: String(tok).slice(0, 50),
              });
            };
            if (conf === undefined) asyncSnap(cb);
            else asyncSnap(cb, conf);
          } catch (e) {
            clearTimeout(t);
            resolve({ label, err: e.message });
          }
        },
        ...restAfterProg
      );
    } catch (e) {
      clearTimeout(t);
      resolve({ label, err: e.message });
    }
  });
}

const out = [];
const rests = [
  ["std", [true, body, () => {}, [[], []]]],
  ["undef-el", [true, undefined, () => {}, [[], []]]],
  ["9args", [true, undefined, () => {}, [[], []], "", true, {}]],
  ["9args-obj", [true, undefined, () => {}, [[], []], "identity-signin-identifier", true, null]],
];
const confs = {
  null4: [null, null, null, null],
  empty: [],
  undef: undefined,
  null: null,
  five: [null, null, null, null, null],
};

for (const [rl, rest] of rests) {
  for (const [cl, conf] of Object.entries(confs)) {
    const r = await mint2(rl + "/" + cl, rest, conf);
    out.push(r);
    console.log(JSON.stringify(r));
  }
}

// Also try after "user interaction" simulation
body.dispatchEvent(new window.Event("click", { bubbles: true }));
window.document.dispatchEvent(new window.Event("mousemove", { bubbles: true }));
const rAct = await mint2("after-click", [true, body, () => {}, [[], []]], [null, null, null, null]);
out.push(rAct);
console.log("after-click", rAct);

writeFileSync(SCRATCH + "/long_token_try.json", JSON.stringify(out, null, 2));
