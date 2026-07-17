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

## Birthday/gender submit (Chrome 2026-07-17) — DONE

```
POST .../batchexecute?rpcids=eOY7Bb&source-path=/lifecycle/steps/signup/birthdaygender&...

inner:
[
  [1998, 6, 15],          // year, month, day
  1,                      // gender (1=male)
  null, null, null, null,
  [null, null, "https://accounts.google.com/ManageAccount?nc=1"],
  [
    "<…bgToken…>",         // signup mint angle token REQUIRED
    null, null, null, null,
    ["0cAFcWeA…", 1]      // reCAPTCHA enterprise — chrome sends it;
                          // LIVE pure protocol succeeded with null slot once
  ]
]

Response next: steps/signup/username
```

Also: recaptcha enterprise sitekey `6Lf-_ekqAAAAAO4AXrJISaHw4_bW76NcfwhLN7Is` (invisible).

## Username submit (Chrome) — DONE

```
rpcids=NHJMOd
inner: ["alexrivera48291", 1, 0, null, [null,null,null,null,0,211026], 0, 40]
→ steps/signup/password
```

Enter password step: `dOJftd` with mostly nulls (page load).

## Password submit (Chrome 2026-07-17) — captured

```
rpcids=ZNd7Td
source-path=/lifecycle/steps/signup/password
inner: [ "password", [ "<bgToken>", null, null, null, null, [ "0cAFcWeA…recaptcha", 1 ] ] ]
```

Stale multi-hour session returned `steps/signup/error/1` (“could not create”).  
Fresh pure protocol path should re-mint BG before this hop.

## Residual

1. LIVE password on **fresh** session → map next (phone / terms / success)
2. PhoneProvider when `phone_required`
3. Optional reCAPTCHA solver via `GOOGLE_SIGNUP_RECAPTCHA`

See `CHALLENGE_BYPASS.md` for phone/captcha strategy (no free magic skip).

## Artifacts

Under `google-signup/data/` (gitignored contents):

- `last_signup.html` — last LIVE page
- `last_run.json` — last `runSignup` result
- `signup_full.html` / `signup_ui.js` — research dumps
