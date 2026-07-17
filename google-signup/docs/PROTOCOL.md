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

## Name submit (Chrome capture 2026-07-17) — DONE

Click Next on name step →

```
POST /lifecycle/_/AccountLifecyclePlatformSignupUi/data/batchexecute
  ?rpcids=E815hb
  &source-path=/lifecycle/steps/signup/name
  &f.sid=…&bl=…&hl=en&TL=…&dsh=…&_reqid=…&rt=c

Body:
  f.req=[[["E815hb","[\"Alex\",\"Rivera\",null,null,null,[],null,1]",null,"generic"]]]
  &at=<SNlM0e>

Headers:
  content-type: application/x-www-form-urlencoded;charset=UTF-8
  x-same-domain: 1
  x-goog-ext-278367001-jspb: ["GlifWebSignIn"]
  x-goog-ext-391502476-jspb: ["<dsh>"]

Response wrb.fr:
  [[[[ "steps/signup/birthdaygender" ]]]]
```

**No BotGuard token in name body.** Mint remains optional for this hop.

Also seen:
- `MjyMj` probe with opaque flags (optional)
- `ink9M` empty params when entering birthdaygender (`generic` = `"1"`)

## Residual (next reverse)

1. Birthday/gender submit RPC (click Next on birthdaygender) — capture params
2. Username / password steps
3. Phone / captcha branches
4. Wire real `PhoneProvider`

## Artifacts

Under `google-signup/data/` (gitignored contents):

- `last_signup.html` — last LIVE page
- `last_run.json` — last `runSignup` result
- `signup_full.html` / `signup_ui.js` — research dumps
