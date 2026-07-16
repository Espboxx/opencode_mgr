import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  generateEcdhPair,
  aesGcmSeal,
  aesGcmOpen,
  ecdhSharedBits,
  ecdhSharedRaw,
  exportPrivatePacked,
  importPrivatePacked,
  hkdfAesGcmKey,
  sealHostDigest,
  sealSecureBox,
  openSecureBox,
  estimatePlaintextLenForAfterR52,
  concatBytes,
  ECDH_P256,
  SECUREBOX_VERSION,
  SECUREBOX_SALT,
  INFO_P256,
  SECUREBOX_OVERHEAD,
} from '../src/bgEcdhSeal.js';
import { webcrypto } from 'node:crypto';

test('generateEcdhPair exports 65-byte uncompressed public key', async () => {
  const { publicRaw, privateJwk } = await generateEcdhPair();
  assert.equal(publicRaw.byteLength, 65);
  assert.equal(publicRaw[0], 0x04);
  assert.equal(privateJwk.kty, 'EC');
  assert.equal(privateJwk.crv, 'P-256');
});

test('aesGcmSeal/open roundtrip', async () => {
  const key = webcrypto.getRandomValues(new Uint8Array(32));
  const plain = new TextEncoder().encode('host-digest-vector-test');
  const { blob } = await aesGcmSeal(key, plain);
  const open = await aesGcmOpen(key, blob);
  assert.equal(Buffer.from(open).toString(), 'host-digest-vector-test');
});

test('ecdhSharedBits is symmetric', async () => {
  const a = await generateEcdhPair();
  const b = await generateEcdhPair();
  const ab = await ecdhSharedBits(a.pair.privateKey, b.publicRaw);
  const ba = await ecdhSharedBits(b.pair.privateKey, a.publicRaw);
  assert.equal(ab.byteLength, 32);
  assert.deepEqual(Buffer.from(ab), Buffer.from(ba));
});

test('export/import private packed is 97 bytes and usable', async () => {
  const { pair, publicRaw } = await generateEcdhPair();
  const packed = await exportPrivatePacked(pair.privateKey);
  assert.equal(packed.byteLength, 97);
  assert.equal(packed[32], 0x04);
  const peer = await generateEcdhPair();
  const raw1 = await ecdhSharedRaw(pair.privateKey, peer.publicRaw);
  const raw2 = await ecdhSharedRaw(packed, peer.publicRaw);
  assert.equal(raw1.byteLength, 32);
  assert.deepEqual(Buffer.from(raw1), Buffer.from(raw2));
  // re-import path
  const re = await importPrivatePacked(packed);
  const raw3 = await ecdhSharedRaw(re, peer.publicRaw);
  assert.deepEqual(Buffer.from(raw1), Buffer.from(raw3));
  void publicRaw;
});

test('hkdfAesGcmKey derives AES-128 key from SECUREBOX constants', async () => {
  const ikm = webcrypto.getRandomValues(new Uint8Array(32));
  const key = await hkdfAesGcmKey(ikm, SECUREBOX_SALT, INFO_P256, 128);
  const raw = new Uint8Array(await webcrypto.subtle.exportKey('raw', key));
  assert.equal(raw.byteLength, 16);
  // salt = SECUREBOX || [2,0]
  assert.equal(SECUREBOX_SALT.byteLength, 9 + 2);
  assert.equal(Buffer.from(SECUREBOX_SALT.subarray(0, 9)).toString(), 'SECUREBOX');
  assert.deepEqual(Buffer.from(SECUREBOX_VERSION), Buffer.from([2, 0]));
});

test('sealSecureBox / openSecureBox roundtrip (Google KDF)', async () => {
  const server = await generateEcdhPair();
  const plain = new TextEncoder().encode('bg-host-digest-vector-1667');
  const aad = new TextEncoder().encode('aad-test');
  const sharedInfo = new Uint8Array([1, 2, 3]);
  const sealed = await sealSecureBox(plain, {
    peerPublicRaw: server.publicRaw,
    sharedInfo,
    aad,
  });
  // VERSION || pub65 || iv12 || ct+tag
  assert.equal(sealed.pack[0], 2);
  assert.equal(sealed.pack[1], 0);
  assert.equal(sealed.packLen, SECUREBOX_OVERHEAD + plain.byteLength);
  assert.equal(sealed.publicRaw.byteLength, 65);

  const opened = await openSecureBox(server.pair.privateKey, sealed.pack, {
    sharedInfo,
    aad,
  });
  assert.equal(Buffer.from(opened).toString(), 'bg-host-digest-vector-1667');
});

test('sealSecureBox empty sharedInfo/aad still roundtrips', async () => {
  const server = await generateEcdhPair();
  const plain = new Uint8Array(100).fill(0xab);
  const sealed = await sealSecureBox(plain, { peerPublicRaw: server.publicRaw });
  const opened = await openSecureBox(server.pair.privateKey, sealed.pack);
  assert.deepEqual(Buffer.from(opened), Buffer.from(plain));
});

test('sealHostDigest with peer uses SecureBox framing', async () => {
  const server = await generateEcdhPair();
  const plain = new Uint8Array(50);
  const sealed = await sealHostDigest(plain, { peerPublicRaw: server.publicRaw });
  assert.equal(sealed.pack[0], 2);
  assert.equal(sealed.packLen, SECUREBOX_OVERHEAD + 50);
  assert.equal(sealed.demo, undefined);
});

test('sealHostDigest without peer is demo scaffold with VERSION', async () => {
  const sealed = await sealHostDigest(new Uint8Array(100));
  assert.equal(sealed.demo, true);
  assert.equal(sealed.pack[0], 2);
  assert.equal(sealed.packLen, SECUREBOX_OVERHEAD + 100);
});

test('estimatePlaintextLenForAfterR52 chrome band', () => {
  // chrome afterR52 ~1762 → plain ~1667 with overhead 95
  const n = estimatePlaintextLenForAfterR52(1762);
  assert.equal(n, 1762 - SECUREBOX_OVERHEAD);
  assert.ok(n > 1600 && n < 1700);
  assert.equal(SECUREBOX_OVERHEAD, 95);
});

test('ECDH_P256 matches Google namedCurve', () => {
  assert.equal(ECDH_P256.name, 'ECDH');
  assert.equal(ECDH_P256.namedCurve, 'P-256');
});

test('concatBytes joins parts', () => {
  const c = concatBytes(new Uint8Array([1, 2]), new Uint8Array([3]));
  assert.deepEqual(Buffer.from(c), Buffer.from([1, 2, 3]));
});
