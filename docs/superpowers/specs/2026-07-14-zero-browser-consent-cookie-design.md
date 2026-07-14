# Zero-Browser Consent Cookie Design

## Objective

Make the zero-browser Google OAuth path preserve browser-equivalent cookie and navigation semantics from `CheckCookie` through regional `SetSID` and consent. The immediate success criterion is replacing the current consent `401 malformed` response with the browser-observed redirect/consent chain.

BotGuard token acceptance is a separate problem. This change must not alter `src/env.js`, token minting, or MI613e/B4hajb payload construction.

## Confirmed Root Cause

Chrome keeps cookies with the same name on `.google.com` and `.google.com.vn` as separate records. The current `CookieJar` stores one record per cookie name, so regional SetSID cookies replace the corresponding `.google.com` cookies. Those regional records are then ineligible for the `.com` consent request, leaving the request without the SID family.

The protocol path also rewrites `accounts.google.com.vn` to `accounts.google.com`, despite Chrome navigating through the regional SetSID endpoint. Navigation headers are inaccurate because every request with a referer is labeled `sec-fetch-site: same-origin`.

An A/B replay against the same consent URL produced:

- Browser cookie header: `302 ServiceLogin`
- Current CookieJar header: `401 malformed`

## Design

### Cookie Storage

`CookieJar` will store records by a composite key containing cookie name, normalized domain, and path. Host-only cookies and domain cookies remain distinct. Receiving a regional cookie must not remove a same-named `.google.com` cookie.

Cookie selection will use normal domain matching:

- Host-only cookie: exact request host only.
- Domain cookie: exact domain or subdomain suffix.
- Path: request path must match the cookie path prefix.
- OpenAuth cookies must never be sent to Google, and Google cookies must not be sent to OpenAuth.

The existing broad rule that treats any Google cookie domain as valid for any Google host will be removed.

### Redirect Handling

The zero-browser flow will preserve the host supplied by Google redirects, including `accounts.google.com.vn/accounts/SetSID`. `forceAccountsGoogleCom` will no longer be applied to post-password redirect targets or referers.

The SetSID HTML meta refresh may legitimately return to `accounts.google.com/signin/oauth/consent`; that URL will be followed as returned after existing HTML entity and JavaScript escape decoding.

### Navigation Headers

`jarFetch` will derive `sec-fetch-site` from the request URL and referer origins:

- no referer: `none`
- same origin: `same-origin`
- same registrable site: `same-site`
- different site: `cross-site`

Referers in the post-auth chain will use browser-observed navigation semantics. A meta refresh from regional SetSID sends the regional origin as referer. HTTP redirects preserve the initiating document referer rather than replacing it with every redirect URL.

### Error Handling and Diagnostics

Existing hop metadata will remain. When the chain still ends without an `id_token`, diagnostics must retain status, URL, referer, and cookie count without logging cookie values.

No retries will be added for HTTP 401. A malformed consent response is deterministic for a given request and must remain visible as a protocol error.

## Test Strategy

Tests will be added before implementation and observed failing for the expected reasons.

1. Store same-name cookies for `.google.com` and `.google.com.vn` simultaneously.
2. Send only the domain-appropriate value to each host.
3. Preserve host-only cookies separately from domain cookies.
4. Ensure OpenAuth cookies never leak to Google.
5. Classify same-origin, same-site, and cross-site navigation correctly.
6. Preserve a regional SetSID URL instead of rewriting it to `.com`.
7. Replay the captured cookie-domain shape locally and assert the consent header retains the `.google.com` SID family.

After unit tests pass, run the real zero-browser login with enough mint attempts to reach B4hajb. The consent fix is verified only if post-auth hops advance past the former 401 malformed point. Full success additionally requires an `id_token` and final `auth` cookie.

## Scope Boundaries

- No browser or CDP fallback is introduced into zero mode.
- No account/session persistence changes.
- No BotGuard fingerprint changes in this phase.
- No new cookie dependency unless the composite-key implementation proves insufficient during tests.
