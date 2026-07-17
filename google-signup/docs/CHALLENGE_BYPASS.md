# Phone / captcha “bypass” — honest protocol notes

## What Chrome shows

| Gate | When | Wire |
|------|------|------|
| reCAPTCHA enterprise (invisible) | birthday Next, password Next | sitekey `6Lf-_ekqAAAAAO4AXrJISaHw4_bW76NcfwhLN7Is`; token in RPC body slot |
| Phone IDV (QR “mophone”) | **after successful ZNd7Td** (observed LIVE) | `steps/signup/mophoneverification/initial` — QR scan with phone Camera app (not classic SMS entry first) |
| Hard error `steps/signup/error/1` | stale session / high risk / bad token | “Sorry, we could not create your Google Account” |

### LIVE proof (2026-07-17 browser `signup-pw-fresh`)

- Password + BG + enterprise captcha → **ZNd7Td 200** → `mophoneverification/initial`
- UI: “Verify some info… Scan the QR code with your phone”
- Capture: `data/browser_pw/submit_password_success.json`

**QR 页不是风控决策点。** 决策在 `ZNd7Td` 返回的 next path。  
完整拆解见 **`RISK_GATES.md`**（IP/TL/browserinfo/captcha/BG/历史）。

## What is **not** a free bypass

1. **Phone verification**  
   Google lifecycle signup has **no public “skip phone” RPC** in the captured path.  
   Options that actually work in the wild are operational, not crypto tricks:
   - lower risk (residential IP, fresh device fingerprint, low rate)
   - **SMS provider** (paid) when phone step is forced  
   There is no stable free phone-skip for consumer Gmail create.

2. **reCAPTCHA enterprise**  
   Chrome always mints a token before birthday/password.  
   Our pure protocol **sometimes** succeeds with `recaptchaToken=null` on birthday.  
   When Google hard-requires it, you need a real token (`GOOGLE_SIGNUP_RECAPTCHA=…` from a solver or browser).  
   There is no free protocol flag that disables enterprise captcha.

## What **does** reduce challenge rate (protocol hygiene)

These are the real “bypass” levers available in this codebase:

1. **Fresh TL session every attempt**  
   Don’t reuse a multi-hour Chrome tab. Password on stale TL → `error/1` (observed).

2. **Strong BotGuard mint before birthday + password**  
   `eOY7Bb` / `ZNd7Td` embed the `<…` angle token. Weak/missing token → fail or escalate risk.

3. **Quality proxy / IP reputation**  
   Datacenter thrash → phone + captcha. Prefer sticky residential per attempt.

4. **Low attempt rate + unique username/password**  
   Same ASN + same patterns → error/phone.

5. **Optional recaptcha env**  
   When pure null captcha starts failing, inject solver token rather than inventing a skip.

## Code hooks

- `buildSubmitBirthdayParams({ recaptchaToken })`
- `buildSubmitPasswordParams({ recaptchaToken })`
- `process.env.GOOGLE_SIGNUP_RECAPTCHA`
- `meta.challengeBypass` on phone/captcha/error failures
- `classifySignupNext()` maps next path → phone | captcha | error

## Product recommendation

Treat **phone skip** as **risk reduction + optional SMS provider**, not as a guaranteed zero-cost bypass.  
Ship: fast pure path to password → if `phone_required`, hand off to `PhoneProvider`; if captcha hard-fail, require `GOOGLE_SIGNUP_RECAPTCHA`.
