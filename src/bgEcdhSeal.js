/**
 * Pure-calc reimplementation of Google Accounts SecureBox seal
 * (live_ecdh_module.js / mcp_script_175.js — _.FY / _.JY / _.Doc / Ooc path).
 *
 * Wire pack (P-256 path):
 *   VERSION(2) || ephemeralPubRaw(65) || iv(12) || ciphertext||tag
 *
 * KDF (confirmed 2026-07-15):
 *   1) generateKey(ECDH P-256, deriveKey)
 *   2) exportKey(raw) public → 65B uncompressed
 *   3) Doc/uoc: export jwk priv → pack d||0x04||x||y (97B internal)
 *   4) Ooc/Foc: ECDH deriveKey → AES-GCM-256 raw export (shared IKM, 32B)
 *   5) Moc/Doc: HKDF-SHA-256(
 *        ikm = shared||sharedInfo,
 *        salt = "SECUREBOX" || VERSION,
 *        info = "P256 HKDF-SHA-256 AES-128-GCM",
 *        length = 128  → AES-GCM-128 key
 *      )
 *   6) AES-GCM encrypt: iv=12 random, tagLength=128, additionalData=aad
 *   7) pack = VERSION || pub || iv || ct+tag
 *
 * GATE (2026-07-15 chrome TL mint capture):
 *   Identifier mint calls generateKey+exportKey only — NO subtle.encrypt,
 *   NO deriveKey/HKDF, NO SECUREBOX salt. Bang afterR52 has no VERSION||pub
 *   framing and does not embed the exported 65B pub. SecureBox is the
 *   accounts recovery/session path (OLc / _.PY.Gwa), NOT BotGuard afterR52.
 *   afterR52 residual remains pure-JS inside the bfkj interpreter.
 */

import { webcrypto } from "node:crypto";

const subtle = webcrypto.subtle;

/** ECDH P-256 params (_.Coc / _.toc) */
export const ECDH_P256 = { name: "ECDH", namedCurve: "P-256" };

/** AES-GCM-128 params after HKDF (Poc / Goc) */
export const AES_GCM_128 = { name: "AES-GCM", length: 128, tagLength: 128 };

/** SecureBox version prefix [2, 0] */
export const SECUREBOX_VERSION = new Uint8Array([2, 0]);

const te = new TextEncoder();

/** salt = "SECUREBOX" || VERSION */
export const SECUREBOX_SALT = concatBytes(
  te.encode("SECUREBOX"),
  SECUREBOX_VERSION
);

/** HKDF info strings from Bpc / spc */
export const INFO_P256 = te.encode("P256 HKDF-SHA-256 AES-128-GCM");
export const INFO_SHARED = te.encode("SHARED HKDF-SHA-256 AES-128-GCM");

/** Concat Uint8Array / ArrayBuffer views (Google _.BY / _.FY concat) */
export function concatBytes(...parts) {
  let n = 0;
  const arrs = parts.map((p) => {
    const u =
      p instanceof Uint8Array
        ? p
        : p instanceof ArrayBuffer
          ? new Uint8Array(p)
          : new Uint8Array(p);
    n += u.byteLength;
    return u;
  });
  const out = new Uint8Array(n);
  let o = 0;
  for (const u of arrs) {
    out.set(u, o);
    o += u.byteLength;
  }
  return out;
}

/**
 * Generate ephemeral ECDH P-256 keypair; export public raw + private jwk
 * (matches chrome subtle timeline: generateKey + exportKey raw + jwk).
 */
export async function generateEcdhPair() {
  const pair = await subtle.generateKey(ECDH_P256, true, [
    "deriveKey",
    "deriveBits",
  ]);
  const publicRaw = new Uint8Array(await subtle.exportKey("raw", pair.publicKey));
  const privateJwk = await subtle.exportKey("jwk", pair.privateKey);
  return {
    pair,
    publicRaw,
    privateJwk,
    publicRawLen: publicRaw.byteLength, // uncompressed P-256: 65
  };
}

/**
 * Doc / uoc: jwk private → packed bytes d(32) || 0x04 || x(32) || y(32) = 97.
 * Used as internal private-key transport before Noc re-import.
 */
export async function exportPrivatePacked(privateKey) {
  const jwk = await subtle.exportKey("jwk", privateKey);
  const d = b64urlToBytes(jwk.d);
  const x = b64urlToBytes(jwk.x);
  const y = b64urlToBytes(jwk.y);
  return concatBytes(d, new Uint8Array([4]), x, y);
}

/**
 * Noc: packed private (97B) → CryptoKey for deriveKey.
 */
export async function importPrivatePacked(packed) {
  const b = packed instanceof Uint8Array ? packed : new Uint8Array(packed);
  if (b.byteLength < 97) throw new Error("private packed too short");
  const d = b.subarray(0, 32);
  const x = b.subarray(33, 65); // skip 0x04 at [32]
  const y = b.subarray(65, 97);
  const jwk = {
    kty: "EC",
    crv: "P-256",
    ext: true,
    d: bytesToB64url(d),
    x: bytesToB64url(x),
    y: bytesToB64url(y),
  };
  return subtle.importKey("jwk", jwk, ECDH_P256, true, ["deriveKey"]);
}

/**
 * Ooc / Foc: ECDH shared → raw AES-GCM-256 key material (32 bytes IKM).
 * peerPublicRaw: uncompressed 65B (0x04||x||y).
 * privatePackedOrKey: 97B packed or CryptoKey.
 */
export async function ecdhSharedRaw(privatePackedOrKey, peerPublicRaw) {
  const privKey =
    privatePackedOrKey instanceof CryptoKey
      ? privatePackedOrKey
      : await importPrivatePacked(privatePackedOrKey);
  const peer = await subtle.importKey(
    "raw",
    peerPublicRaw,
    ECDH_P256,
    false,
    []
  );
  const aesKey = await subtle.deriveKey(
    { name: "ECDH", public: peer },
    privKey,
    { name: "AES-GCM", length: 256 },
    true,
    ["encrypt", "decrypt"]
  );
  return new Uint8Array(await subtle.exportKey("raw", aesKey));
}

/**
 * Moc / _.Doc: HKDF-SHA-256 → AES-GCM CryptoKey.
 * @param {Uint8Array} ikm  shared || sharedInfo
 * @param {Uint8Array} salt  SECUREBOX_SALT
 * @param {Uint8Array} info  INFO_P256 or INFO_SHARED
 * @param {number} [lengthBits=128]
 */
export async function hkdfAesGcmKey(ikm, salt, info, lengthBits = 128) {
  const base = await subtle.importKey("raw", ikm, "HKDF", false, ["deriveKey"]);
  return subtle.deriveKey(
    { name: "HKDF", salt, info, hash: { name: "SHA-256" } },
    base,
    { name: "AES-GCM", length: lengthBits },
    true,
    ["encrypt", "decrypt"]
  );
}

/**
 * ECDH deriveBits → 256-bit shared secret (raw). Kept for tests / probes.
 */
export async function ecdhSharedBits(privateKey, peerPublicRaw) {
  const peer = await subtle.importKey(
    "raw",
    peerPublicRaw,
    ECDH_P256,
    false,
    []
  );
  const bits = await subtle.deriveBits(
    { name: "ECDH", public: peer },
    privateKey,
    256
  );
  return new Uint8Array(bits);
}

/**
 * Simple AES-GCM seal with random 12-byte IV (Joc-style, no SecureBox framing).
 * Uses raw key bytes; for AES-128 pass 16B, AES-256 pass 32B.
 *
 * @param {Buffer|Uint8Array} aesKey
 * @param {Buffer|Uint8Array} plaintext
 * @param {Buffer|Uint8Array} [aad]
 */
export async function aesGcmSeal(aesKey, plaintext, aad) {
  const key = await subtle.importKey("raw", aesKey, { name: "AES-GCM" }, false, [
    "encrypt",
  ]);
  const iv = webcrypto.getRandomValues(new Uint8Array(12));
  const params = aad
    ? { name: "AES-GCM", iv, additionalData: aad, tagLength: 128 }
    : { name: "AES-GCM", iv, tagLength: 128 };
  const ct = new Uint8Array(await subtle.encrypt(params, key, plaintext));
  const out = new Uint8Array(iv.length + ct.length);
  out.set(iv, 0);
  out.set(ct, iv.length);
  return { iv, ciphertext: ct, blob: out };
}

/**
 * AES-GCM open (inverse of aesGcmSeal).
 */
export async function aesGcmOpen(aesKey, blob, aad) {
  const u8 = blob instanceof Uint8Array ? blob : new Uint8Array(blob);
  const iv = u8.subarray(0, 12);
  const ct = u8.subarray(12);
  const key = await subtle.importKey("raw", aesKey, { name: "AES-GCM" }, false, [
    "decrypt",
  ]);
  const params = aad
    ? { name: "AES-GCM", iv, additionalData: aad, tagLength: 128 }
    : { name: "AES-GCM", iv, tagLength: 128 };
  return new Uint8Array(await subtle.decrypt(params, key, ct));
}

/**
 * Full SecureBox seal matching _.FY / _.JY (P-256 path):
 *
 *   peerPublicRaw required (server ECDH public).
 *   sharedInfo (b): optional bytes concatenated onto ECDH shared IKM.
 *   aad (c): AES-GCM additionalData.
 *   plaintext (d): host digest.
 *
 * @param {Buffer|Uint8Array} plaintext
 * @param {{
 *   peerPublicRaw: Uint8Array,
 *   sharedInfo?: Uint8Array,
 *   aad?: Uint8Array,
 * }} opts
 */
export async function sealSecureBox(plaintext, opts) {
  if (!opts?.peerPublicRaw || opts.peerPublicRaw.byteLength !== 65) {
    throw new Error("peerPublicRaw must be 65-byte uncompressed P-256 public key");
  }
  const sharedInfo =
    opts.sharedInfo != null
      ? opts.sharedInfo instanceof Uint8Array
        ? opts.sharedInfo
        : new Uint8Array(opts.sharedInfo)
      : new Uint8Array(0);
  const aad =
    opts.aad != null
      ? opts.aad instanceof Uint8Array
        ? opts.aad
        : new Uint8Array(opts.aad)
      : new Uint8Array(0);

  const { pair, publicRaw } = await generateEcdhPair();
  const sharedRaw = await ecdhSharedRaw(pair.privateKey, opts.peerPublicRaw);
  const ikm = concatBytes(sharedRaw, sharedInfo);
  const aesKey = await hkdfAesGcmKey(ikm, SECUREBOX_SALT, INFO_P256, 128);

  const iv = webcrypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(
    await subtle.encrypt(
      {
        name: "AES-GCM",
        iv,
        additionalData: aad,
        tagLength: 128,
      },
      aesKey,
      plaintext
    )
  );

  const pack = concatBytes(SECUREBOX_VERSION, publicRaw, iv, ct);
  return {
    pack,
    publicRaw,
    iv,
    ciphertextLen: ct.length,
    packLen: pack.length,
    version: SECUREBOX_VERSION,
    _sharedRaw: sharedRaw,
    _ikm: ikm,
  };
}

/**
 * SecureBox open (inverse of sealSecureBox) — needs recipient private key
 * as CryptoKey or 97B packed form matching Doc export.
 *
 * @param {CryptoKey|Uint8Array} privatePackedOrKey recipient private
 * @param {Uint8Array} pack VERSION||pub||iv||ct
 * @param {{ sharedInfo?: Uint8Array, aad?: Uint8Array }} [opts]
 */
export async function openSecureBox(privatePackedOrKey, pack, opts = {}) {
  const u8 = pack instanceof Uint8Array ? pack : new Uint8Array(pack);
  if (u8.byteLength < 2 + 65 + 12 + 16) throw new Error("pack too short");
  if (u8[0] !== SECUREBOX_VERSION[0] || u8[1] !== SECUREBOX_VERSION[1]) {
    throw new Error("bad SecureBox VERSION");
  }
  let o = 2;
  const ephemeralPub = u8.subarray(o, o + 65);
  o += 65;
  const iv = u8.subarray(o, o + 12);
  o += 12;
  const ct = u8.subarray(o);

  const sharedInfo =
    opts.sharedInfo != null
      ? opts.sharedInfo instanceof Uint8Array
        ? opts.sharedInfo
        : new Uint8Array(opts.sharedInfo)
      : new Uint8Array(0);
  const aad =
    opts.aad != null
      ? opts.aad instanceof Uint8Array
        ? opts.aad
        : new Uint8Array(opts.aad)
      : new Uint8Array(0);

  const sharedRaw = await ecdhSharedRaw(privatePackedOrKey, ephemeralPub);
  const ikm = concatBytes(sharedRaw, sharedInfo);
  const aesKey = await hkdfAesGcmKey(ikm, SECUREBOX_SALT, INFO_P256, 128);
  return new Uint8Array(
    await subtle.decrypt(
      {
        name: "AES-GCM",
        iv,
        additionalData: aad,
        tagLength: 128,
      },
      aesKey,
      ct
    )
  );
}

/**
 * Experimental seal without peer (demo only — random AES, SecureBox framing).
 * Prefer sealSecureBox when peer public is known.
 *
 * @param {Buffer|Uint8Array} plaintext
 * @param {{ peerPublicRaw?: Uint8Array, aad?: Uint8Array, sharedInfo?: Uint8Array, kdf?: string }} [opts]
 */
export async function sealHostDigest(plaintext, opts = {}) {
  if (opts.peerPublicRaw) {
    return sealSecureBox(plaintext, {
      peerPublicRaw: opts.peerPublicRaw,
      sharedInfo: opts.sharedInfo,
      aad: opts.aad,
    });
  }
  // No peer: scaffold only — random AES-128 + VERSION||fakePub||iv||ct
  const { publicRaw } = await generateEcdhPair();
  const aesKeyBytes = webcrypto.getRandomValues(new Uint8Array(16));
  const sealed = await aesGcmSeal(aesKeyBytes, plaintext, opts.aad);
  const pack = concatBytes(SECUREBOX_VERSION, publicRaw, sealed.blob);
  return {
    pack,
    publicRaw,
    iv: sealed.iv,
    ciphertextLen: sealed.ciphertext.length,
    packLen: pack.length,
    _aesKeyBytes: aesKeyBytes,
    demo: true,
  };
}

/**
 * Compare seal pack length to chrome afterR52 (~1750–1762).
 * SecureBox overhead: VERSION(2)+pub(65)+iv(12)+tag(16) = 95.
 * Host plaintext length is the free variable pure-calc must recover.
 */
export function estimatePlaintextLenForAfterR52(
  afterR52Target = 1750,
  overhead = 2 + 65 + 12 + 16
) {
  return Math.max(0, afterR52Target - overhead);
}

/** SecureBox fixed overhead bytes */
export const SECUREBOX_OVERHEAD = 2 + 65 + 12 + 16; // 95

// ── base64url helpers (Google _.fc / _.dc style, no padding) ──

function b64urlToBytes(s) {
  let b = String(s).replace(/-/g, "+").replace(/_/g, "/");
  while (b.length % 4) b += "=";
  return new Uint8Array(Buffer.from(b, "base64"));
}

function bytesToB64url(u8) {
  return Buffer.from(u8)
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}
