# Google lifecycle signup protocol (notes)

Captured LIVE 2026-07-17 via proxy.

## Entry redirect chain

```
GET /signup/v2/webcreateaccount?flowName=GlifWebSignIn&flowEntry=SignUp
  → 302 /signup/v2?...
  → 302 /lifecycle/flows/signup?...&dsh=S-…
  → 200 /lifecycle/steps/signup/name?...&dsh=S-…&TL=AE…
```

Title: “Create your Google Account” / 创建您的 Google 账号  
Module: `identity-account-creation-evolution-ui`  
API base (WIZ `Im6cmf`): `/lifecycle/_/AccountLifecyclePlatformSignupUi`

## WIZ fields (same keys as login)

| key | field |
|-----|--------|
| SNlM0e | `at` |
| FdrFJe | `f.sid` |
| cfb2h | `bl` |
| Qzxixc | `dsh` |

Plus query `TL=` session token on name step.

## BotGuard pack

- AF blob `ds:1` → view **`gaia-consolidated-signup`**
- globalName **`watchbell`** (not `botguard`)
- program ~39k, interpreter ~65k
- Parent `extractBotguardPack` works on full HTML

### Mint result shape (important)

Login purecalc expects `!` bang tokens with R52 framing.  
Signup mint via same `mintBotguardToken` returns **`<%urlsafe…>`** (~2200 chars), **no** `!` prefix / R52.  

Treat as valid **signup attestation** until Google wire format is fully mapped.  
`isSignupTokenShape()` accepts both `!` and `<` forms.

## Name step DOM

- `#firstName`, `#lastName`
- Next control: `#collectNameNext` (`jsname=Njthtb`)

## Residual (next reverse)

1. Map **name submit** RPC on `AccountLifecyclePlatformSignupUi` (obfuscated boq bundle; no plain `batchexecute` string in main chunk).
2. Subsequent steps: username → password → birthday → phone / captcha.
3. Wire real `PhoneProvider` for SMS branch.
4. Confirm whether angle-token must be POSTed raw or transformed.

## Artifacts

Under `google-signup/data/` (gitignored contents):

- `last_signup.html` — last LIVE page
- `last_run.json` — last `runSignup` result
- `signup_full.html` / `signup_ui.js` — research dumps
