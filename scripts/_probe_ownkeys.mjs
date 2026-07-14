/**
 * Compare token when minting with expanded ownKeys filter + stack variation.
 * First just dump what BotGuard might see via getOwnPropertyNames during mint.
 */
import { createFingerprintEnv } from "../src/env.js";
import { extractBotguardPack, mintBotguardToken } from "../src/botguardMint.js";
import { readFileSync, writeFileSync } from "node:fs";
import {
  CookieJar, resolveProxy, installProxy, jarFetch, absUrl, batchUrl, batchBody, googleBatch,
} from "../src/httpJar.js";
import { extractWizContext } from "../src/botguardMint.js";
import { assertMiAcceptsToken, buildMi613eParams } from "../src/protocolLoginZero.js";
import { OPENAUTH, RPC } from "../src/env.js";
import { parseAccounts } from "../src/accountParser.js";

// Quick: list remaining underscore props after fingerprint
const { window: w } = await createFingerprintEnv({});
const under = Object.getOwnPropertyNames(w).filter(n => n.startsWith("_") || n.startsWith("__"));
const reflectUnder = Reflect.ownKeys(w).filter(k => typeof k === "string" && (k.startsWith("_") || k.startsWith("__")));
console.log("own under", under.length, under.slice(0, 40));
console.log("reflect under", reflectUnder.length, reflectUnder.slice(0, 40));
// symbols?
const syms = Reflect.ownKeys(w).filter(k => typeof k === "symbol").map(s => String(s));
console.log("symbols", syms.slice(0, 20));
