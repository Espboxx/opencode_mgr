/**
 * Trace BotGuard register-holder writes without launching Chromium.
 *
 * Input is the ignored live identifier fixture produced by
 * scripts/_probe_live_programs.mjs. Output is structural only: no complete
 * token, cookie, account, or request payload is persisted.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { createFingerprintEnv, CHROME_UA, chromeOtzValue } from "../src/env.js";
import { decodeR52, extractBotguardPack } from "../src/botguardMint.js";

const inputPath =
  process.env.OPENCODE_IDENT_HTML ||
  "research/zero_probe/live_identifier.html";
const outputPath =
  process.env.OPENCODE_R52_TRACE_OUT ||
  "research/zero_probe/r52_holder_trace.json";

const html = readFileSync(inputPath, "utf8");
const pack = extractBotguardPack(html);
const shell = html.replace(
  /<script\b([^>]*)\bsrc\s*=\s*(["'])[^"']*\2([^>]*)>\s*<\/script>/gi,
  ""
);

function patchHolderFactories(source) {
  // Register holders are created with one opaque cursor method plus concat.
  // The variable names and constants rotate between BotGuard builds, but this
  // assignment shape has remained stable across the captured interpreters.
  const pattern =
    /([A-Za-z_$][\w$]*)\.concat=function\(([^)]*)\)\{return([^{}]+)\},([A-Za-z_$][\w$]*)=\1/g;
  let count = 0;
  const patched = source.replace(
    pattern,
    (_match, holder, args, body, destination) => {
      count++;
      const resultVar = args.split(",", 1)[0].trim();
      return (
        holder +
        ".concat=function(" +
        args +
        "){return " +
        resultVar +
        "=(" +
        body +
        "),(typeof " +
        resultVar +
        "==\"number\"&&" +
        resultVar +
        "==" +
        resultVar +
        "&&" +
        resultVar +
        "!==Infinity&&" +
        resultVar +
        "!==-Infinity||Array.isArray(" +
        resultVar +
        ")&&" +
        resultVar +
        ".length>=8&&typeof " +
        resultVar +
        "[0]==\"number\")&&" +
        "((globalThis.__bgHolderRows||(globalThis.__bgHolderRows=[]))" +
        "[globalThis.__bgHolderRows.length]=[" +
        holder +
        "," +
        resultVar +
        "])," +
        resultVar +
        "}," +
        destination +
        "=" +
        holder
      );
    }
  );
  return { patched, count };
}

function decodeTokenBytes(token) {
  if (typeof token !== "string" || !token.startsWith("!")) return null;
  let b64 = token.slice(1).replace(/-/g, "+").replace(/_/g, "/");
  while (b64.length % 4) b64 += "=";
  return Buffer.from(b64, "base64");
}

function commonPrefix(a, b) {
  const n = Math.min(a.length, b.length);
  let i = 0;
  while (i < n && a[i] === b[i]) i++;
  return i;
}

function commonSuffix(a, b) {
  const n = Math.min(a.length, b.length);
  let i = 0;
  while (i < n && a[a.length - 1 - i] === b[b.length - 1 - i]) i++;
  return i;
}

function findR52(bytes) {
  for (let i = 5; i < bytes.length - 5; i++) {
    if (bytes[i] !== 0x52) continue;
    const next =
      ((bytes[i + 1] << 24) |
        (bytes[i + 2] << 16) |
        (bytes[i + 3] << 8) |
        bytes[i + 4]) >>>
      0;
    if (next > 0 && next <= 4000) return i;
  }
  return -1;
}

function numericBytes(value) {
  const isArray = Array.isArray(value);
  const isView = ArrayBuffer.isView(value) && !(value instanceof DataView);
  if ((!isArray && !isView) || value.length < 8) return null;
  const out = new Uint8Array(value.length);
  for (let i = 0; i < value.length; i++) {
    if (!Number.isFinite(value[i])) return null;
    out[i] = value[i] & 255;
  }
  return out;
}

function compactValue(value) {
  if (value == null) return value;
  const type = typeof value;
  if (type === "number" || type === "boolean") return value;
  if (type === "string") {
    return { type: "string", length: value.length, head: value.slice(0, 24) };
  }
  if (type === "function") return { type: "function", name: value.name || "" };
  if (Array.isArray(value)) {
    return {
      type: "array",
      length: value.length,
      head: value.slice(0, 12).map((v) =>
        typeof v === "number" ? v : typeof v
      ),
      tail: value.slice(-12).map((v) =>
        typeof v === "number" ? v : typeof v
      ),
    };
  }
  let keys = [];
  try {
    keys = Reflect.ownKeys(value).map(String).slice(0, 12);
  } catch {
    /* ignore opaque values */
  }
  return {
    type: value?.constructor?.name || "object",
    keys,
  };
}

function collectHolderTrace(root) {
  const state = {
    rows: [],
    holders: [],
    holderIds: new WeakMap(),
    suspended: false,
  };
  const realms = [];
  const seenRealms = new Set();
  const visit = (win, path) => {
    if (!win || seenRealms.has(win)) return;
    seenRealms.add(win);
    realms.push({ win, path });
    let frames = 0;
    try {
      frames = win.frames.length;
    } catch {
      return;
    }
    for (let i = 0; i < frames; i++) {
      try {
        visit(win.frames[i], `${path}.${i}`);
      } catch {
        /* ignore inaccessible realms */
      }
    }
  };
  visit(root, "top");

  for (const { win, path } of realms) {
    let rawRows = [];
    try {
      rawRows = Array.from(win.__bgHolderRows || []);
    } catch {
      continue;
    }
    for (const raw of rawRows) {
      if (!Array.isArray(raw) || !raw[0] || state.rows.length >= 20000) continue;
      const holder = raw[0];
      let id = state.holderIds.get(holder);
      if (id == null) {
        id = state.holders.length + 1;
        state.holderIds.set(holder, id);
        state.holders.push({ id, holder, realm: path, latest: raw[1] });
      } else {
        state.holders[id - 1].latest = raw[1];
      }
      state.rows.push({
        seq: state.rows.length,
        id,
        realm: path,
        result: compactValue(raw[1]),
      });
    }
  }
  return state;
}

function snapshotHolders(state, tokenBytes) {
  state.suspended = true;
  const snapshots = [];
  try {
    for (const { id, holder, latest } of state.holders) {
      const candidates = [];
      const seen = new Set();
      const latestBytes = numericBytes(latest);
      if (latestBytes) {
        seen.add(latest);
        candidates.push({
          key: "<trace-result>",
          depth: -1,
          bytes: latestBytes,
          prefix: commonPrefix(latestBytes, tokenBytes),
          suffix: commonSuffix(latestBytes, tokenBytes),
          r52At: findR52(latestBytes),
        });
      }
      let cursor = holder;
      let depth = 0;
      while (cursor && depth < 8) {
        let keys;
        try {
          keys = Reflect.ownKeys(cursor);
        } catch {
          keys = [];
        }
        for (const rawKey of keys) {
          const key = typeof rawKey === "symbol" ? rawKey.toString() : rawKey;
          let descriptor;
          try {
            descriptor = Object.getOwnPropertyDescriptor(cursor, rawKey);
          } catch {
            continue;
          }
          if (!descriptor) continue;
          let value;
          try {
            if ("value" in descriptor) value = descriptor.value;
            else if (typeof descriptor.get === "function") {
              value = descriptor.get.call(holder);
            } else continue;
          } catch {
            continue;
          }
          const bytes = numericBytes(value);
          if (!bytes || seen.has(value)) continue;
          seen.add(value);
          const prefix = commonPrefix(bytes, tokenBytes);
          const suffix = commonSuffix(bytes, tokenBytes);
          candidates.push({
            key,
            depth,
            bytes,
            prefix,
            suffix,
            r52At: findR52(bytes),
          });
        }
        try {
          cursor = Object.getPrototypeOf(cursor);
        } catch {
          cursor = null;
        }
        depth++;
      }
      for (const candidate of candidates) snapshots.push({ id, ...candidate });
    }
  } finally {
    state.suspended = false;
  }
  return snapshots;
}

async function mintOnce(win, program) {
  const bg = win.botguard;
  if (!bg || typeof bg.a !== "function") throw new Error("botguard.a missing");

  let asyncSnap = null;
  const fSignals = [];
  const captureF = (pollIteration) => {
    bg.f((realm, signals) => {
      let values;
      try {
        values = signals == null ? null : Array.from(signals);
      } catch {
        values = String(signals);
      }
      fSignals.push({
        pollIteration,
        sameWindow: realm === win,
        realmType: realm?.constructor?.name || typeof realm,
        values,
      });
    });
  };
  const emptyFns = [() => {}, () => {}, () => {}, () => {}];
  const ret = bg.a(
    program,
    (snap) => {
      if (typeof snap === "function") asyncSnap = snap;
    },
    true,
    undefined,
    () => {},
    [[], []],
    "",
    false,
    emptyFns
  );

  for (let i = 0; i < 240 && typeof asyncSnap !== "function"; i++) {
    if (typeof bg.f === "function" && (i === 0 || i === 20)) {
      try {
        captureF(i);
      } catch {
        /* keep polling */
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  await new Promise((resolve) => setTimeout(resolve, 1600));

  const token = await new Promise((resolve, reject) => {
    const samples = [];
    const timeout = setTimeout(
      () =>
        reject(
          new Error(
            "token snapshot timeout: " +
              JSON.stringify(samples.slice(-6))
          )
        ),
      16000
    );
    const done = (token) => {
      const value = String(token || "");
      samples.push({ length: value.length, head: value.slice(0, 12) });
      if (!value.startsWith("!")) return;
      clearTimeout(timeout);
      resolve(value);
    };
    try {
      if (typeof asyncSnap === "function") {
        asyncSnap(done, [null, null, null, null]);
      } else if (Array.isArray(ret) && typeof ret[0] === "function") {
        done(ret[0](() => {}));
      } else {
        clearTimeout(timeout);
        reject(new Error("snapshot function missing"));
      }
    } catch (error) {
      clearTimeout(timeout);
      reject(error);
    }
  });
  return { token, fSignals };
}

const { patched, count: patchCount } = patchHolderFactories(pack.interpreter);
if (patchCount < 1) {
  throw new Error("register-holder factory signature not found");
}

const { window } = await createFingerprintEnv({
  url: "https://accounts.google.com/v3/signin/identifier",
  html: shell,
  userAgent: CHROME_UA,
});
window.document.cookie = `OTZ=${chromeOtzValue()}; path=/`;

const input = window.document.querySelector("#identifierId");
if (input) {
  input.value = "protocol-probe@example.com";
  input.setAttribute("data-initial-value", input.value);
}

window.eval(patched);
const mint = await mintOnce(window, pack.program);
const token = mint.token;
const tokenBytes = decodeTokenBytes(token);
if (!tokenBytes) throw new Error("invalid bang token");

const trace = collectHolderTrace(window);
const snapshots = snapshotHolders(trace, tokenBytes);
snapshots.sort(
  (a, b) =>
    b.prefix + b.suffix + (b.r52At >= 0 ? 100 : 0) -
    (a.prefix + a.suffix + (a.r52At >= 0 ? 100 : 0))
);
const target = snapshots[0] || null;
const targetRows = target
  ? trace.rows.filter((row) => row.id === target.id)
  : [];

const result = {
  source: {
    inputPath,
    programPrefix: pack.program.slice(0, 4),
    programLength: pack.program.length,
    interpreterLength: pack.interpreter.length,
    patchCount,
  },
  token: {
    length: token.length,
    bytes: tokenBytes.length,
    r52: decodeR52(token),
    r52AtAnyOffset: findR52(tokenBytes),
  },
  botguardF: mint.fSignals,
  trace: {
    holders: trace.holders.length,
    rows: trace.rows.length,
    sampleRows: trace.rows.slice(-100),
    holderShapes: trace.holders.slice(0, 40).map(({ id, holder, realm }) => {
      const levels = [];
      let cursor = holder;
      for (let depth = 0; cursor && depth < 4; depth++) {
        try {
          levels.push(Reflect.ownKeys(cursor).map(String));
          cursor = Object.getPrototypeOf(cursor);
        } catch {
          break;
        }
      }
      return { id, realm, levels };
    }),
  },
  snapshots: snapshots.slice(0, 30).map((row) => ({
    id: row.id,
    key: row.key,
    depth: row.depth,
    length: row.bytes.length,
    prefix: row.prefix,
    suffix: row.suffix,
    r52At: row.r52At,
  })),
  target: target
    ? {
        id: target.id,
        key: target.key,
        depth: target.depth,
        length: target.bytes.length,
        prefix: target.prefix,
        suffix: target.suffix,
        r52At: target.r52At,
        rowCount: targetRows.length,
        rows: targetRows,
      }
    : null,
};

writeFileSync(outputPath, JSON.stringify(result, null, 2));
console.log(
  JSON.stringify(
    {
      source: result.source,
      token: result.token,
      botguardF: result.botguardF,
      trace: {
        holders: result.trace.holders,
        rows: result.trace.rows,
      },
      target: result.target && {
        id: result.target.id,
        key: result.target.key,
        length: result.target.length,
        prefix: result.target.prefix,
        suffix: result.target.suffix,
        r52At: result.target.r52At,
        rowCount: result.target.rowCount,
      },
      outputPath,
    },
    null,
    2
  )
);
window.close();
