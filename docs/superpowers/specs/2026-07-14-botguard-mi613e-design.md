# BotGuard MI613e Stability Design

## Objective

Make the shipped `zero` login path reliably obtain a Google MI613e `TL` without launching Chromium or using CDP at runtime. `js-reverse`/Chrome is allowed only as an analysis oracle.

## Evidence Baseline

- Six fresh jsdom mint attempts produced bang tokens and the same R52 marker, but all six MI613e calls returned `gf.uicd` and no `TL`.
- jsdom R52 body lengths were 23, 26, 28, 29, 29, and 30 bytes.
- A real Chrome MI613e request produced an accepted token with a 36-byte R52 body.
- The shared marker and valid bang framing show that the BotGuard interpreter and base64 framing are functioning; the missing data is inside the host-signal digest, not the outer token transport.
- The latest live zero-browser login ran for roughly five minutes and stopped before B4hajb with `MI613E_NO_TL_BOTGUARD_REJECTED`.

## Scope Boundary

This phase changes only BotGuard host-environment emulation and its tests. It must not change:

- CookieJar, consent redirects, or post-auth navigation already merged to `master`.
- MI613e/B4hajb payload templates or request headers.
- The zero-browser rule: no `puppeteer`, Chromium process, CDP, or browser service in the shipped path.
- Account/session persistence or UI behavior.

## Candidate Approaches

### A. Signal-Differential Reverse (Recommended)

Run the exact BotGuard program against one fresh session in Chrome and jsdom. Capture only API names, normalized scalar values, lengths, and R52 write offsets. Use `js-reverse` breakpoints/evaluation to inspect the Chrome path and a local trace wrapper for jsdom. Change one signal group at a time and submit MI613e after each candidate.

This preserves the existing architecture and produces evidence that a host signal affects acceptance before changing production code.

### B. Browser-Value Fixture Injection

Copy accepted Chrome values into `env.js` as constants. This is faster to prototype but session-, version-, and program-sensitive; it risks making the token look internally inconsistent and is not a stable solution.

### C. Alternate JavaScript Runtime

Move interpreter execution to another pure JS runtime such as isolated-vm or QuickJS. This changes execution semantics without proving which host signal is missing and expands the dependency/runtime surface.

Approach A is selected.

## Architecture

### Research Oracle

Research-only scripts will:

1. Open one fresh OAuth identifier session.
2. Capture the Chrome request body and accepted MI613e response through `js-reverse`.
3. Run the same program and session inputs through `mintBotguardToken`.
4. Emit sanitized JSON containing signal names, scalar type/length/hash, token R52 length, and MI classification. No Cookie, password, full token, or account identifier is written.

### Signal Groups

Candidates are tested in isolated groups, in this order:

1. iframe/realm and navigation timing
2. layout and font metrics
3. canvas/image data and WebGL
4. Audio and media capability
5. navigator/client hints and device properties
6. function/native-integrity and event-loop behavior

The order follows the observed R52 length gap and the existing `env.js` surface boundaries. A group is accepted only when its single-variable A/B result changes MI613e classification or closes the R52 length gap.

### Production Change Gate

No production edit is made from a trace difference alone. A candidate must pass:

- one fresh Chrome/jsdom differential showing the candidate signal is absent or malformed in jsdom;
- one jsdom A/B showing the candidate increases R52 body length toward 36 bytes;
- one live MI613e response returning `TL` with `uicd=false`.

## Stability Criteria

After a candidate passes the production gate:

- 20 fresh OAuth sessions must yield at least 18 accepted MI613e `TL` responses;
- the complete zero-browser login must obtain an `auth` cookie in 5 consecutive non-challenge attempts;
- any CAPTCHA or Google challenge is recorded separately and does not count as a token failure.

The retry count may be used to collect the 20-session sample, but a low-probability success hidden behind retries is not considered stable.

## Failure Handling

- If a candidate does not change MI613e classification, revert that candidate and record the negative result.
- After three independent signal groups fail, stop changing `env.js` and reassess whether the jsdom architecture can satisfy BotGuard.
- Preserve sanitized traces and exact commands; never persist raw network captures or credentials.

## Test Strategy

- Unit tests cover token R52 parsing, normalized trace records, candidate gating, and no-sensitive-output rules.
- Differential probes run against one captured Chrome token and one jsdom token without asserting token values.
- MI613e acceptance is tested with a fresh live session after each candidate.
- Full `npm test` must remain green, with unavailable external HTML fixtures explicitly skipped rather than failed.
