# Zero-Browser Consent Cookie Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Preserve browser-equivalent Google cookie domains and navigation semantics so the zero-browser OAuth path advances past consent `401 malformed`.

**Architecture:** `src/httpJar.js` owns cookie storage, URL matching, and Fetch Metadata classification. `src/protocolLoginZero.js` owns the post-password navigation state machine and will follow Google-provided regional SetSID hosts without rewriting them. BotGuard minting remains unchanged and is evaluated only after the consent fix is verified.

**Tech Stack:** Node.js ES modules, `undici`, built-in `node:test`, existing zero-browser diagnostic scripts.

## Global Constraints

- Zero mode must not start Chromium or connect through CDP.
- Do not modify `src/env.js`, `src/botguardMint.js`, MI613e payloads, or B4hajb payloads in this plan.
- Do not add a cookie dependency.
- Never log cookie values, passwords, or full tokens.
- Preserve unrelated dirty-worktree changes.

---

### Task 1: Domain-Correct Cookie Storage

**Files:**
- Modify: `src/httpJar.js:7-108`
- Modify: `test/botguardMint.test.js:209-216`

**Interfaces:**
- Consumes: `CookieJar.setRaw(raw: string, host: string)`, `CookieJar.header(url: string, opts?: object)`
- Produces: cookie records `{name, value, domain, path, hostOnly}` stored under a composite key; existing `get(name)` and `entries()` remain compatible.

- [ ] **Step 1: Write failing domain-isolation tests**

Add tests that express the browser behavior:

```js
test('CookieJar keeps same-name cookies isolated by domain', () => {
  const jar = new CookieJar();
  jar.setRaw('SID=com-value; Domain=.google.com; Path=/', 'accounts.google.com');
  jar.setRaw('SID=vn-value; Domain=.google.com.vn; Path=/', 'accounts.google.com.vn');

  assert.match(jar.header('https://accounts.google.com/signin/oauth/consent'), /SID=com-value/);
  assert.doesNotMatch(jar.header('https://accounts.google.com/signin/oauth/consent'), /vn-value/);
  assert.match(jar.header('https://accounts.google.com.vn/accounts/SetSID'), /SID=vn-value/);
  assert.doesNotMatch(jar.header('https://accounts.google.com.vn/accounts/SetSID'), /com-value/);
  assert.equal(jar.entries().filter((c) => c.name === 'SID').length, 2);
});

test('CookieJar distinguishes host-only and domain cookies', () => {
  const jar = new CookieJar();
  jar.setRaw('LSID=host; Path=/', 'accounts.google.com');
  jar.setRaw('LSID=domain; Domain=.google.com; Path=/', 'accounts.google.com');

  assert.match(jar.header('https://accounts.google.com/'), /LSID=host/);
  assert.match(jar.header('https://accounts.google.com/'), /LSID=domain/);
  assert.doesNotMatch(jar.header('https://mail.google.com/'), /LSID=host/);
  assert.match(jar.header('https://mail.google.com/'), /LSID=domain/);
});

test('CookieJar does not leak OpenAuth cookies to Google', () => {
  const jar = new CookieJar();
  jar.setRaw('authorization=secret; Domain=auth.opencode.ai; Path=/', 'auth.opencode.ai');
  assert.equal(jar.header('https://accounts.google.com/'), '');
});
```

- [ ] **Step 2: Run tests and verify RED**

Run: `node --test --test-name-pattern="CookieJar" test/botguardMint.test.js`

Expected: domain-isolation and host-only tests fail because records are keyed only by name and Google domains are broadly cross-matched.

- [ ] **Step 3: Implement composite cookie keys and strict matching**

Update `setRaw` to track whether a Domain attribute was present, normalize domains to lowercase, and store by a composite key:

```js
let domain = String(host || '').toLowerCase();
let hostOnly = true;
let path = '/';
for (const attr of parts.slice(1)) {
  const low = attr.toLowerCase();
  if (low.startsWith('domain=')) {
    domain = attr.slice(7).replace(/^\./, '').toLowerCase();
    hostOnly = false;
  } else if (low.startsWith('path=')) {
    path = attr.slice(5) || '/';
  }
}
const key = [name, domain, path, hostOnly ? 'H' : 'D'].join('\t');
this.m.set(key, { name, value, domain, path, hostOnly });
```

Replace broad Google matching with strict host matching:

```js
const host = u.hostname.toLowerCase();
const hostOk = c.hostOnly
  ? host === c.domain
  : host === c.domain || host.endsWith('.' + c.domain);
```

Collect every matching record rather than deduplicating solely by name. Sort by descending path length before serializing to match browser precedence.

- [ ] **Step 4: Run focused and regression tests**

Run: `node --test --test-name-pattern="CookieJar" test/botguardMint.test.js`

Expected: all CookieJar tests pass.

Run: `node --test test/zeroBrowserEntry.test.js test/botguardMint.test.js`

Expected: protocol tests pass except the three pre-existing scratch-fixture tests when their external `ident.html` file is unavailable; no new failures.

- [ ] **Step 5: Commit Task 1**

```bash
git add src/httpJar.js test/botguardMint.test.js
git commit -m "fix: preserve Google cookies by domain"
```

### Task 2: Browser-Equivalent Navigation Metadata

**Files:**
- Modify: `src/httpJar.js:133-183`
- Modify: `test/botguardMint.test.js`

**Interfaces:**
- Produces: `classifyFetchSite(url: string, referer?: string): 'none'|'same-origin'|'same-site'|'cross-site'`
- Consumed by: `jarFetch` when building `sec-fetch-site`.

- [ ] **Step 1: Write failing Fetch Metadata tests**

Import `classifyFetchSite` and add:

```js
test('classifyFetchSite matches navigation origin relationships', () => {
  assert.equal(classifyFetchSite('https://accounts.google.com/x'), 'none');
  assert.equal(
    classifyFetchSite('https://accounts.google.com/x', 'https://accounts.google.com/y'),
    'same-origin'
  );
  assert.equal(
    classifyFetchSite('https://mail.google.com/x', 'https://accounts.google.com/y'),
    'same-site'
  );
  assert.equal(
    classifyFetchSite('https://accounts.google.com.vn/x', 'https://accounts.google.com/y'),
    'cross-site'
  );
});
```

- [ ] **Step 2: Run test and verify RED**

Run: `node --test --test-name-pattern="classifyFetchSite" test/botguardMint.test.js`

Expected: FAIL because `classifyFetchSite` is not exported.

- [ ] **Step 3: Implement site classification and wire jarFetch**

Add a small URL helper in `src/httpJar.js`:

```js
function siteKey(hostname) {
  const labels = hostname.toLowerCase().split('.').filter(Boolean);
  return labels.slice(-2).join('.');
}

export function classifyFetchSite(url, referer) {
  if (!referer) return 'none';
  const target = new URL(url);
  const source = new URL(referer);
  if (target.origin === source.origin) return 'same-origin';
  if (siteKey(target.hostname) === siteKey(source.hostname)) return 'same-site';
  return 'cross-site';
}
```

Replace `opts.referer ? 'same-origin' : 'none'` with `classifyFetchSite(url, opts.referer)`.

- [ ] **Step 4: Run focused and regression tests**

Run: `node --test --test-name-pattern="classifyFetchSite|CookieJar" test/botguardMint.test.js`

Expected: all selected tests pass.

Run: `node --test test/zeroBrowserEntry.test.js test/botguardMint.test.js`

Expected: no new failures beyond unavailable external scratch fixtures.

- [ ] **Step 5: Commit Task 2**

```bash
git add src/httpJar.js test/botguardMint.test.js
git commit -m "fix: classify Google navigation fetch metadata"
```

### Task 3: Preserve Regional SetSID Redirects

**Files:**
- Modify: `src/protocolLoginZero.js:13-19, 946-1082`
- Modify: `test/zeroBrowserEntry.test.js`

**Interfaces:**
- Consumes: `absUrl`, `jarFetch`, strict `CookieJar`, `classifyFetchSite` through `jarFetch`.
- Produces: post-auth hop state that preserves the Google-supplied URL and a browser-equivalent initiating-document referer.

- [ ] **Step 1: Write failing source-boundary regression test**

Add:

```js
test('zero-browser post-auth flow preserves regional Google hosts', () => {
  assert.ok(!zero.includes('forceAccountsGoogleCom'), 'zero path must not rewrite regional SetSID');
  assert.ok(!zero.includes('Never fetch SetSID/consent on regional TLD'));
});
```

- [ ] **Step 2: Run test and verify RED**

Run: `node --test --test-name-pattern="preserves regional Google hosts" test/zeroBrowserEntry.test.js`

Expected: FAIL because `protocolLoginZero.js` imports and calls `forceAccountsGoogleCom`.

- [ ] **Step 3: Remove host rewriting and preserve navigation referer**

Remove the `forceAccountsGoogleCom` import and calls from the post-auth loop. Resolve redirect locations with `absUrl(u, location)` unchanged.

Initialize the navigation referer to the password page origin:

```js
let prevReferer = new URL(pwdReferer || pageUrl).origin + '/';
```

For HTTP redirects, keep `prevReferer` unchanged. For SetSID HTML meta refresh, set it to the initiating document origin before following the decoded target:

```js
prevReferer = new URL(u).origin + '/';
u = absUrl(u, next).replace(/#.*$/, '');
```

Delete the branch that rewrites a successful regional response back to `.com`. Keep the existing 200/401 HTML parsing, redirect following, form submission, and diagnostics.

- [ ] **Step 4: Run zero-path regression tests**

Run: `node --test test/zeroBrowserEntry.test.js`

Expected: all zero-path tests pass.

Run: `node --test --test-name-pattern="CookieJar|classifyFetchSite|regional Google" test/botguardMint.test.js test/zeroBrowserEntry.test.js`

Expected: all selected tests pass.

- [ ] **Step 5: Commit Task 3**

```bash
git add src/protocolLoginZero.js test/zeroBrowserEntry.test.js
git commit -m "fix: follow regional Google SetSID redirects"
```

### Task 4: Verification Against Captured and Live Flows

**Files:**
- Read: `research/mcp_req_50.json`, `research/mcp_req_51.json`, `research/mcp_req_54.json`
- Generated diagnostic output: `research/mint_accept_once.json`, scratch hop output when `OPENCODE_SCRATCH` is set

**Interfaces:**
- Consumes: completed Tasks 1-3.
- Produces: verification evidence only; no production API changes.

- [ ] **Step 1: Replay captured domain shape locally**

Seed the updated `CookieJar` with the `.google.com` request cookies and `.google.com.vn` SetSID cookies from the MCP captures. Assert or print only cookie names and verify the `.com` consent header retains `SID`, `HSID`, `SSID`, `APISID`, `SAPISID`, `NID`, `__Secure-1PSID`, and `__Secure-3PSID` from the `.com` scope.

Expected: the consent header includes the complete `.com` SID family and excludes regional values.

- [ ] **Step 2: Run the complete test suite**

Run: `npm test`

Expected: all repository-owned tests pass. If the three scratch-dependent BotGuard tests fail, report them separately as pre-existing fixture coupling and run all non-scratch tests to establish no regression.

- [ ] **Step 3: Run one live zero-browser login**

Run:

```powershell
$env:OPENCODE_SCRATCH='D:\code\opencodego_mgr\research'
$env:OPENCODE_LOGIN_NO_FALLBACK='1'
node scripts/_login_fiyaz_once.mjs
```

Expected consent-fix evidence: after B4hajb, hop metadata no longer terminates at `401@.../signin/oauth/consent`; it advances through regional SetSID and ServiceLogin/InteractiveLogin. Full success is `ok: true` with an auth cookie.

- [ ] **Step 4: Classify the residual result**

If the run never obtains MI `TL`, record it as the separate BotGuard blocker and do not weaken the consent conclusion. If it reaches consent but still gets 401, compare its cookie names, referer origin, and `sec-fetch-site` against MCP requests 50/51/54 before any additional code change.

- [ ] **Step 5: Commit verification-only changes if any**

Do not commit raw MCP captures, cookies, tokens, or generated scratch output. Commit only sanitized tests or documentation created during verification.
