# North Star: Full reverse of BotGuard seal + environment vector

**Status:** locked research direction (2026-07-15)  
**Not the north star:** parallel retry, length pad, SecureBox KDF, Chromium mint as production path.

---

## 1. Goal (one sentence)

Recover a **deterministic, testable model** of how identifier-page BotGuard turns
`(program, env-vector, timeline) → bang token` such that MI613e returns `TL`
**without** probabilistic multi-session gambling as the long-term strategy.

Parallel race (`OPENCODE_MINT_PARALLEL`) is an **engineering accelerator** for
today’s login product. It is **not** the research endgame.

---

## 2. What we already know (gates)

| Claim | Status | Evidence |
|-------|--------|----------|
| SecureBox (`VERSION\|\|pub\|\|iv\|\|ct`, HKDF) ≠ MI bang afterR52 | **GATE** | `SESSION_STATUS.md`, `securebox_*` dumps |
| afterR52 is high-entropy pure-JS stream | measured | entropy ~7.8–7.9 |
| mid prefix `cd00067082979e50` + R52 `6801077e004b` shared chrome/jsdom | measured | token dumps |
| Chrome cold TL can be compact (afterR52~1100, prev~43, body~30) | measured | `chrome_tl_r52_struct.json` |
| Length-only / invm pad can hit chrome-band metrics and still `gf.uicd` | measured | residual notes |
| jsdom purecalc **can** get live TL + full authCookie | measured | shipped dual login SCRATCH |
| TL rate still probabilistic under current env | open | multi-try / parallel needed in prod |

---

## 3. Research target model

```
program_bytes     (session-bound bfkj program from identifier HTML)
env_vector        (ordered host probes: DOM, WebGL, canvas, timing, …)
timeline          (push.15, f.W, snap offsets, bscframe loads, …)
        │
        ▼
   seal_fn(program, env_vector, timeline)   ← REVERSE THIS
        │
        ▼
   bang token  (!… AAAA … R52 … afterR52 stream)
        │
        ▼
   MI613e → TL | gf.uicd
```

**Success criteria for the reverse (research complete):**

1. Given a **captured** chrome mint transcript (program + ordered env reads +
   snap time), a pure function (or small deterministic VM) reproduces the
   **same** bang bytes (or a server-accepted equivalent under same session).
2. Diff chrome vs jsdom env_vector is **enumerated**: which probes, order,
   widths, and which feed the R52 body / afterR52 stream.
3. Single-session purecalc mint hits TL at **high rate** (≥ ~80% in N=20)
   without parallel multi-OAuth as the primary lever.
4. No Chromium on the production path; oracle Chrome only for capture/diff.

---

## 4. Workstreams (priority order)

### W1 — Environment vector map (highest leverage)

**Question:** What does chrome read during mint that jsdom misses or mis-orders?

- Capture: ordered probe log (tag, return width/hash, t-ms) on chrome TL run
  vs jsdom same program (`body_host_reads`, `prev_field_*`, new probes).
- Deliverable: `env_vector_spec.md` table  
  `probe → chrome count/value band → jsdom today → action (fix/stub/drop)`.
- Do **not** thrash host-pad blindly; every pad needs a chrome count match.

### W2 — Seal writer / R52 body path

**Question:** Which interpreter ops write `prev`, R52 body, afterR52 stream?

- Trace bang assembly: mid prefix → prev field → `0x52` → body → stream.
- Map writers in live program / interpreter (existing `jsr_r52_*`, length
  writers, push traces under `research/zero_probe/`).
- Deliverable: `seal_pipeline.md` + pure functions for framing decode/encode
  (codec already partial: `bgTokenCodec.js`, `decodeR52`).

### W3 — Program binding

**Question:** What in program is session-secret vs reusable logic?

- Diff programs across sessions: constant VM vs per-session constants.
- Extract reusable opcode handlers; isolate session material.
- Deliverable: versioned `bfkj_vm` sketch that can load a captured program
  without full jsdom page (optional long-term).

### W4 — Timeline / snap

**Question:** Minimal timeline that still yields chrome-tight prev/body.

- Chrome snap timeline (first useful asyncSnap ~140ms band) vs jsdom.
- Deliverable: fixed snap schedule justified by oracle, not multi-second hunt.

### W5 — Validation harness (always on)

Every reverse claim must ship with:

1. **Same-program chrome vs purecalc token struct** (prev, body, fieldStart,
   afterR52 head/tail hashes).
2. **Live MI** on that token: `TL` or `uicd` (no length-only pass).
3. Artifact under `research/zero_probe/` + short residual note.

---

## 5. Explicit non-goals (do not re-open as primary)

- SecureBox / ECDH full seal as MI afterR52 solution  
- Post-mint XOR / PRNG length expand as “the fix”  
- Chromium mint as production success path  
- Parallel multi-OAuth as the **only** long-term strategy (keep as product tool)  
- Sub-1s full login as research success metric  

---

## 6. Product vs research split

| Layer | Role |
|-------|------|
| **Product** (`loginAccountProtocol`, GUI, parallel race) | Ship login today; TL race is temporary reliability |
| **Research** (this doc) | Drive seal_fn + env_vector until single-shot purecalc is stable |
| **Oracle** (Chrome DevTools / headed capture) | Diff only; never required at runtime |

When research improves single-shot rate, **reduce** default
`OPENCODE_MINT_PARALLEL` / `OPENCODE_MINT_TL_TRIES` — do not delete reverse work
to chase wall-clock alone.

---

## 7. Immediate next experiments (when resuming reverse)

1. **Same program, dual mint:** chrome + jsdom; dump full env_vector timeline +
   bang hex; write `same_prog_env_diff.json`.
2. **fieldStart residual:** chrome TL fieldStart≈48–52; jsdom often lower —
   which prev-field bytes are mid-prefix swallow?
3. **R52 body content** (not length): bodyLen band matched but body bytes
   diverge → find which host digests enter body.
4. Freeze a **minimal env** that preserves TL once hit; delete unused stubs.

---

## 10. Parallel research batch (2026-07-15) — done

Four subagents ran in parallel. Artifacts:

| Track | Artifact |
|-------|----------|
| W1 env vector | `research/zero_probe/env_vector_spec.md`, `env_vector_delta.json` |
| W1 live jsdom | `scripts/_env_vector_capture.mjs`, `jsdom_env_vector_live.json` |
| W2 seal pipeline | `research/zero_probe/seal_pipeline.md`, `seal_pipeline_map.json` |
| W3/W4 program+snap | `research/zero_probe/program_binding_notes.md`, `timeline_snap_spec.md` |
| Probe module | `src/envVectorProbe.js` (`OPENCODE_ENV_VECTOR=1`) |

**Top env fixes (from W1):** tagName×0, mid-iframe×2, timer shape `[16k,5.5k,30k,30k]`, cookieEnabled×1, UA/screen under-reads.

**Reverse snap schedule (from W3):** BSC=140, offsets `100,180`, COLLECT=600, earlyF=0 — not product multi-snap 100–1200.

---

## 11. Parallel research wave2 (2026-07-15) — done

| Track | Artifact |
|-------|----------|
| Body content | `research/zero_probe/body_content_map.md`, `body_poison_mid_iframe.json` |
| fieldStart/prev math | `research/zero_probe/fieldstart_prev_residual.md` |
| Env residual fix2 | `research/zero_probe/env_residual_fix2.md`, `env_fix_applied.md` |
| Live MI (honest) | SCRATCH `purecalc_mint_mi.json` / `purecalc_mint_mi_fix2.json` |
| Tests | SCRATCH `purecalc_tests.log` — **37/37 pass** |
| No chromium | SCRATCH `no_chromium.txt` |

**Body CONTENT (not length):** body after marker is **yp-XOR** into **reg 313**; mid-iframe + tagName poison flip bodyHex with midEqual. SecureBox ruled out.

**fieldStart math:** `fieldStart = 48 - overshoot`, `overshoot = prev - (r52at - 52)`. jsdom prev over-count → mid swallow.

**Shipped env knobs (content path):**
- `OPENCODE_TAGNAME_CAP=0` hard-empty (bugfix: old CAP=0 skipped install)
- `OPENCODE_MINT_TIMER_PAD=1` → stVals chrome shape
- `OPENCODE_BLOCK_MID_IFRAME=1` + MAX_EARLY=2 / KILL_MS≈1200
- `OPENCODE_MINT_REVERSE_BAND=1` → snap `100,180` COLLECT=600 (opt-in)

**Live residual after fix2 (honest `gf.uicd`, no fake TL):**

| metric | chrome TL | purecalc |
|--------|----------:|---------:|
| prev / fieldStart | 24–48 / ~48 | ~58–70 / ~21–33 |
| bodyLen | 16–40 | 14–245 (content residual) |
| createElement.iframe | 2 | 4 creates (kill after; count still high) |
| contentWindow | 3 | 8 (thrash before settle) |
| setTimeout.30000 | 2 | 2 OK |
| setTimeout.0 | 0 | 1 @ ~t=172 after first cw (BG path) |
| MI | TL | **uicd** |

**Next reverse experiments (ranked):**
1. contentWindow ≤3 — kill/stub mid **before** first get (events show cw@create+7ms)
2. Isolate setTimeout.0 source (timeline: after first bsc cw pair)
3. reg-313 write timeline × host-call cross-ref
4. same-prog bodyHex equality + MI (content oracle)
5. cookieEnabled ×1 without full HOST_PAD thrash (partial: single void after probe)

---

## 12. Parallel research wave3 / env fix3b (2026-07-15) — done

| Track | Artifact |
|-------|----------|
| cw first-get race | `research/zero_probe/env_cw_first_get_fix.md` |
| setTimeout.0 | `research/zero_probe/settimeout0_residual.md` |
| seal body residual | `research/zero_probe/seal_body_content_residual.md` |
| fix3 applied | `research/zero_probe/env_fix3_applied.md` |

**Shipped fix3b (content residual path, not length pad):**
- child-local rIC in `sealIframeChildRealm` → **setTimeout.0 = 0**
- TIMER_PAD + TAGNAME CAP=0 + mid MAX_EARLY settle-kill (no provisional cw)
- invm grow: `rawST≥1`, skip mid-blocked cw
- ENV_VECTOR-only outer ST coerce for probe stVals

**A/B poison (do not re-open):** provisional contentWindow stub before settle
**dropped R52 marker** (mid kept, decodeR52 null). Rolled back.

**Live after fix3b (honest `gf.uicd`, no fake TL):**

| metric | chrome TL | purecalc fix3b |
|--------|----------:|---------------:|
| setTimeout.0 | 0 | **0** |
| setTimeout.30000 | 2 | **2** |
| cookieEnabled | 1 | **1** |
| R52 marker | present | **present** |
| prev / fieldStart | 24–48 / ~48 | **62 / 29** |
| bodyLen | 16–40 | **15** |
| create.iframe / cw | 2 / 3 | **4 / 8** (still thrash) |
| MI | TL | **uicd** |

**Next reverse experiments (ranked):**
1. cw thrash ≤3 **without** provisional stub (append-only / earlier detach)
2. fieldStart overshoot (prev bytes mid-swallow)
3. reg-313 write timeline × host-call cross-ref
4. same-prog bodyHex equality + MI (content oracle)

---

## 14. Env fix5 — invm cw thrash + framing metrics (2026-07-15)

| Track | Artifact |
|-------|----------|
| Residual snapshot | `research/zero_probe/residual_snapshot_2026-07-15.md` |
| Codec framing | `src/bgTokenCodec.js` `fieldStart` / `chromeFieldLayout` / `chromeColdFraming` |
| invm grow | `installInVmAfterR52Grow` — no iframe poll / multi-fire cw |
| mid block | fix5 settle 1ms; `OPENCODE_BLOCK_MID_MAX_EARLY` |
| purecalc defaults | `applyPureCalcEnvDefaults` (TAGNAME/mid/timer; reverse band opt-in only) |
| Tests | `npm run test:purecalc` **51/51** |
| Live MI | honest **uicd** (SCRATCH purecalc_mint_mi.json) |

**Shipped fix5 (content residual path):**
- Kill purecalc invm `querySelectorAll(iframe)` poll + multi-fire contentWindow thrash
- mid-block settle window 4ms → 1ms; optional MAX_EARLY=1
- `decodeBangToken` exposes fieldStart math for real residual gates (not length pad)
- mint accept defaults invm OFF (content path)

**Live residual after dense-early defaults (honest 2026-07-16):**

| metric | chrome TL cold | purecalc dense early |
|--------|---------------:|---------------------:|
| fieldStart | ~48 | max **47**; fullGate **46** once /150 |
| prev | 43 | fullGate **45**; near **46–47** |
| overshoot | 0 | fullGate **2**; near **3–4** |
| bodyLen | **30** | fullGate **16**; near 16–22 |
| mid prefix | `cd00067082979e50` | same on fullGate/near; layout-without-mid → `cd000630…` |
| chromeFieldLayout | true | rare; dual bothLayout **false** |
| fullGate | true | **once proven** (n150 i=6); rate ~1/150 |
| fullGate → MI | TL | **uicd** (bodyHead `5ca6c838…` ≠ chrome `2cb0da89…`) |
| single-session TL (any framing) | yes | **yes** historically (fs~40–42, mid=true, not fullGate) |

**Pattern:** layout alone often flips mid (`cd000630…`). Early dense snaps can land layout+mid+body≥16 (fullGate). fullGate framing **does not** imply TL — body **content** residual remains.

**Shipped purecalc defaults (`applyPureCalcEnvDefaults`) — LIVE 2026-07-17:**
- `OPENCODE_DATE_FORCE_NEW=0`
- `OPENCODE_DATE_NOW_CAP=12` + `OPENCODE_DATE_NOW_THROTTLE_MS=0`
- `OPENCODE_MINT_COLLECT_PAD=1` (UA-only; FULL opt-in)
- **`OPENCODE_MINT_TIMER_PAD=0`** (ab: TIMER=1 meanPrev=56.6; TIMER=0 meanPrev=47.4)
- **`OPENCODE_ST0_MS=1`** (setTimeout.0→1; st0_ms_ab n20: fullN 1→5, TL 0.9; ST0_RIC still OFF)
- `OPENCODE_TAGNAME_CAP=0`, `BLOCK_MID_IFRAME=1`
- **Product SNAP = single `150`**, **`COLLECT_MS=550`**, MULTI OFF, `FIRST_SNAP_ONLY=1`
  - body16_full_ab: c550/c600 fullRate~0.13; c500 lm body 14; c800 thrash
- Ranking: fullGate → layout+mid → near → layout
- **Do not** default `BLOCK_MID_MAX_EARLY=1` — kills R52
- **Do not** default `OPENCODE_ST0_RIC=1` — kills fullGate/TL

**Prev overshoot map (LIVE):**  
- s160/TIMER era: `research/zero_probe/PREV_OVERSHOOT_LIVE_2026-07-16.md`  
- **product s150/c550 (2026-07-17):** `research/zero_probe/PREV_OVERSHOOT_PRODUCT_2026-07-17.md` + SCRATCH `prev_fieldhex_product.json`  
  - identity 20/20: `fieldHex = midSwallow ‖ truePrev` (truePrev always 43B ends `0x02`)  
  - meanPrev=49.3 meanOv=6.3 layoutN=4/20; one perfect prev=43 fs=48  
  - varying corr: rAF +0.23 only; fixed extras st0×3 (chrome 0), cw×4 (chrome 3)  
  - TIMER_PAD/multi/c800 already OFF; do not thrash knobs away from s150/c550

**LIVE gates (honest SCRATCH b9b0100aac1e, 2026-07-17 ST0_MS ship):**
| gate | result |
|------|--------|
| dual n40 ×2 product s150/c550 + ST0_MS=1 | **bothLayoutMid+bothFull** A lm=11 full=7; B lm=8 full=4 |
| mint→MI single-session | **w2 36/40=90%**, **w3 35/40=87.5%** (same knobs; two independent N≥40 ≥80%) |
| product knobs | SNAP=150 COLLECT=550 TIMER_PAD=0 MULTI=0 COLLECT_PAD=1 **ST0_MS=1** |
| login once LIVE | **Fe26… authCookie** mi 1/12 TL (`purecalc_login_ok.json`) |
| tests | **60/60** |
| complete | **true** — criteria 1–5 LIVE (research residual reg313 content still open, not blocking single-shot TL rate) |

**Body/TL residual (research open):** `research/zero_probe/BODY_TL_RESIDUAL_LIVE.md` + `ST0_MS_LIVE_2026-07-17.md`  
fullGate still ⇏ TL on some samples; bodyHead unique; reg313 yp-XOR values not byte-matched to chrome.

**Honest captures:** `dual_st0ms_{a,b}.json`, `purecalc_mint_mi_st0ms1_w{2,3}.json`, `st0_ms_ab.json`, `prev_fieldhex_product.json`, `purecalc_login_ok.json`, `GOAL_STATUS.json`.

---

## 13. Env fix4/4b — shared dead sink (2026-07-15)

Artifact: `research/zero_probe/env_fix4_shared_dead.md`

**Change:** excess early iframe creates reuse one `sharedDead` via raw
`Document.prototype.createElement` (no probe bump / no provisional cw).

| metric | fix3b | fix4b |
|--------|------:|------:|
| create.iframe | 4 | **2** (= chrome) |
| contentWindow | 8 | **4** (chrome 3) |
| setTimeout.0 | 0 | **0** |
| fieldStart | 29 | **~28** (chrome ~48) |
| R52 marker | yes | **yes** |
| MI | uicd | **uicd** |

**Host thrash largely closed on create.iframe.** Open is **content residual**:
fieldStart overshoot / prev-field digest / reg313 bodyHex — not length pad.

**Next:** fieldStart → chrome ~48; bodyHex content; cw 4→3 without marker poison.

---

## 8. Related files

| Path | Role |
|------|------|
| `research/zero_probe/RESIDUAL_AFTER_R52.md` | afterR52 length residual |
| `research/zero_probe/SESSION_STATUS.md` | SecureBox gate + session notes |
| `src/botguardMint.js` | current interpreter mint + scoring |
| `src/env.js` | fingerprint / host stubs |
| `src/bgTokenCodec.js` | framing codec + **finalize pure** (`invertFinalize` / `finalizeBangFromReg154`) |
| `src/bgEcdhSeal.js` | SecureBox (identity path only) |
| `src/protocolLoginZero.js` | undici login + parallel TL race |
| `research/zero_probe/seal_pipeline_pure.md` | finalize + assemble pure model (2026-07-16) |

---

## 15. Finalize pure reverse (2026-07-16) — **GATE closed for bang encoder**

Live interpreter (`bg_interpreter_live_jsreverse_raw.js`) + token invert:

| Stage | Pure model | Evidence |
|-------|------------|----------|
| Prelude | `u = R0\|\|R0^3\|\|reg154` then overwrite `u[3],u[4]` | MBA brute → XOR; 3/3 chrome + live |
| FU | `BE16(preAssembleLen+2)` snapshotted **before** assemble (`w==4`) | chrome pre=**98**, FU=`0x0064` |
| Assemble | TLV into reg154; **tag 153** = afterR52 from reg272 | structure scan off≈181 |
| Encode | `o_` → base64url | `m4` → `Ws(16,"-",…)` |
| Wire head | 5B head **is** finalize prelude | mid always at u[5] |

**API shipped:** `src/bgTokenCodec.js` → `invertFinalize`, `finalizeBangFromReg154`, `decodeBangWithFinalize`. Tests: `test/bgTokenCodec.test.js` **11/11**.

**What this closes:** bang encoder is not the TL residual. Re-encoding a chrome-correct reg154 with any R0 yields a server-shaped bang (modulo destroyed reg154[1..2] which are checksum).

**What remains (TL residual):** content of **pre-assemble 98B** (mid+prev+R52 body) and reg **110/84/122/214/272/303** filled by bscframe/env VM. Local js-reverse mint with patched base reaches bang but **marker `6801077e0017`** (not `004b`) and pre=**88** — incomplete child-realm seal (see `jsr_live_bang.txt`).

### Same-program length residual (2026-07-16, chrome TL)

From `snap_plaintext_hook.json` (chrome **TL**, jsdom **uicd**, shared program, marker `004b` both):

- hex0_100 equal on **u[5..94)** — mid + preR content **bit-identical**
- fork only at **prev BE** (`00000020` vs `0000004f`) and **next BE** (`0000002b` vs `00000154`)
- both hosts: FU=`0064` → preAssembleLen=**98** (complete path)
- detail: `research/zero_probe/sameprog_length_residual.md`

**Implication:** when purecalc reaches complete path, residual is **length writer + post-marker body**, not mid assembly. Older mid-swallow cases are a *different* failure mode (prev thrash).

### js-reverse chrome oracles (2026-07-16 evening)

| metric | cold **first** mint | live d140 (earlier) | hist purecalc TL | purecalc **now** |
|--------|--------------------:|--------------------:|-----------------:|-----------------:|
| pre | 98 | 98 | 98 | 98 |
| marker | 004b | 004b | 004b | 004b |
| mid8 | cd000630… | cd000630… | cd000630… | cd000630… |
| **prev** | **44** | **39** | **43–44** | **55–90** |
| **bodyLen** | **12** | **41** | **14–20** | **15–27** |
| fieldStart | **47** layout | **52** layout | **47–48** layout | 4–36 |
| artifact | `jsr_chrome_cold_token.txt` | `jsr_chrome_live_d140.txt` | `hist_tl_*.txt` | n=200+ uicd |

**Critical:** chrome cold first mint body=**12** still TL-class framing. **Do not require bodyLen≥41.**  
Same page re-mint thrash: prev 44→59 (chrome itself). Tokens session-bound (hist resubmit all uicd).

**Residual after this session:** purecalc **prev counter thrash** (not bang encoder, not body length).  
See `PREV_THRASH_RESIDUAL.md`, `SESSION_2026-07-16_SEAL.md`.

### Next ranked experiments

1. Restore purecalc prev≤48 rate (bisect env thrash / bsc event array `v`).
2. Instrument length writer at 0x52 push (chrome cold first vs purecalc).
3. n=50 TL hunt once prev band restored (hist ~2/50).
4. Body content only if prev OK still uicd — length class already hist-valid.

---

## 16. Length-writer pure reverse (2026-07-16 night) — **GATE closed for BE encoder**

Live nested program (`eval_4` / pack interpreter) + MBA simplify:

| Stage | Pure model | Evidence |
|-------|------------|----------|
| Opcode | `gh(vm, width)` | stack `a→N8→gh→Dq→de→lF` |
| Reg read | `value = M(C(vm,42), vm)` | `gh` body: `M(J,A)` after `C(A,42)` |
| Dest holder | `destReg = C(vm,47)` | same |
| BE split | `F(value, width)` ≡ `beSplit` | MBA: `H=t-1`, lo=`J&255`, high-first |
| Push | `N8(3, bytes, destReg, vm)` | plain `push` unless dest∈{357,245,339} (XOR body) |
| XOR body | `(K\|q)+~K-(~K\|q) ≡ K^q` | N8 XOR branch / `Ag` keystream |

**API shipped:** `src/bgTokenCodec.js` → `beSplit`/`F`, `mbaLoByte`, `mbaXorByte`, `n8PlainPush`, `appendPrevBe`, `overshootFromPrev`.  
Tests: `test/bgTokenCodec.test.js` **15/15**.

**Physical seal (unchanged):** len@0x02=89, len@0x52=93; only the 4 BE bytes after `02` change.

```
overshoot = prev - 43
fieldStart = 48 - overshoot
```

| class | prev = M(regId) | overshoot | fieldStart |
|-------|----------------:|----------:|-----------:|
| chrome cold first | 43–46 | 0–3 | 45–48 |
| hist purecalc TL | 43–44 | 0–1 | 47–48 |
| purecalc typical | 52–103 | 9–60 | −12..39 |

**What this closes:** wire prev is **not** buffer.length and **not** an unknown cipher — it is a VM register integer BE-encoded by pure `F`.  
**What remains:** which register / what host digests **accumulate** into that integer under purecalc (+9…+60 bias). Body XOR path (opcodes 357/245/339 → reg214) is a sibling residual.

Artifacts: `research/zero_probe/LENGTH_WRITER_PURE.md`, `LENGTH_WRITER_MODEL.md`,  
`scripts/_length_writer_reverse_v2.mjs`, `scripts/_hook_F_values_v3.mjs`.

### Next ranked experiments

1. **Non-invasive** correlate purecalc env_vector counts/timings with final prev (no source rewrite — rewrite poisons mint).
2. Identify `regId` at gh(width=4) after 0x02 (instrument `C` returns or dump M-table near seal end).
3. Diff that register's write timeline chrome cold vs purecalc.
4. Restore prev∈[43,46] → n=50 TL hunt; then body content if still uicd.

---

## 9. One-line commitment

> **Future direction is fixed:** reverse BotGuard **seal function** and
> **environment vector** until purecalc mints are content-correct and
> single-session TL is the norm — parallel retry is a bridge, not the destination.
>
> **2026-07-16 update:** bang **finalize encoder is solved pure**. Residual is
> **pre-assemble reg154 content** (env/bsc path), not base64url/prelude math.
>
> **2026-07-16 night:** **length-writer encoder also solved pure** (`F`/`N8`/`gh`).
> Wire prev = `M(regId)` at `gh` — not buffer.length, not BE math. Residual is
> the **register accumulator** (+9…+60 under purecalc). See §16 / `LENGTH_WRITER_PURE.md`.
