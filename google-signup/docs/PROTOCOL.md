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
inner: ["jordanblake91734", 1, 0, null, [null,null,null,null,0,20208], 0, 40]
→ steps/signup/password
```

Enter password step `dOJftd` (page load) returns confirmation:
```
[true, true, false, "Jordan", true, "jordanblake91734"]
```

## Password submit (Chrome LIVE 2026-07-17) — SUCCESS

Fresh isolated session `signup-pw-fresh`:

```
POST batchexecute?rpcids=ZNd7Td&source-path=/lifecycle/steps/signup/password
  &f.sid=…&bl=…&TL=…&dsh=…&_reqid=…&rt=c

Body f.req:
  [[["ZNd7Td","[\"PASSWORD\",[\"<bgAngleToken>\",null,null,null,null,[\"0cAFcWeA…recaptcha\",1]]]",null,"generic"]]]
  &at=<SNlM0e>

Pre-flight (same click):
  POST recaptcha/enterprise/reload?k=6Lf-_ekqAAAAAO4AXrJISaHw4_bW76NcfwhLN7Is
  → rresp token 0cAFcWeA… (action=signup)

Response wrb.fr (HTTP 200):
  [[[[ "steps/signup/mophoneverification/initial" ]]]]
```

**Result:** password hop accepted. Next is **mobile QR phone verification**, not `error/1`.

| Field | Live value notes |
|-------|------------------|
| password | plaintext in slot 0 |
| bg | `<pmp…` angle token (~2k), mint on password page |
| recaptcha | enterprise `0cAFcWeA…` + flag `1` in slot `[1][5]` |
| sitekey | `6Lf-_ekqAAAAAO4AXrJISaHw4_bW76NcfwhLN7Is` |
| next | `steps/signup/mophoneverification/initial` |

Stale multi-hour session previously returned `steps/signup/error/1`.  
Without recaptcha token pure path often gets wrb error `[13]`.

### Full RPC chain (this session)

| order | rpcid | path | role |
|------:|-------|------|------|
| 1 | MjyMj | name | page probe |
| 2 | E815hb | name | submit name |
| 3 | ink9M | birthdaygender | enter |
| 4 | eOY7Bb | birthdaygender | submit DOB+gender (+ captcha) |
| 5 | xdYwpe | username | enter |
| 6 | NHJMOd | username | submit local-part → password |
| 7 | dOJftd | password | enter / hydrate |
| 8 | **ZNd7Td** | password | **submit password → phone** |
| 9 | QimWOc / gREeLd | mophoneverification | phone QR page |

## Residual

1. ~~LIVE password on fresh session~~ **DONE** → next = `mophoneverification/initial` (QR)
2. **No-phone / no-QR path** = ZNd7Td next ∈ terms/personalization/recovery (server risk), **not** a skip RPC — see `docs/NO_PHONE_PROTOCOL.md`
3. reCAPTCHA solver or browser-mint token via `GOOGLE_SIGNUP_RECAPTCHA` for pure path

Helpers: `isNoPhoneNoQrNext`, `classifyPasswordOutcome` in `lifecycleRpc.js`.  
See `CHALLENGE_BYPASS.md` / `RISK_GATES.md`.  
Capture dump: `data/browser_pw/submit_password_success.json`

## Artifacts

Under `google-signup/data/` (gitignored contents):

- `last_signup.html` — last LIVE page
- `last_run.json` — last `runSignup` result
- `browser_pw/submit_password_success.json` — LIVE ZNd7Td success
- `signup_full.html` / `signup_ui.js` — research dumps
- `js/named/` — **downloaded BOQ views + recaptcha + BG program** (~13.7MB)
- `js/protocol_index/` — local hard-chew index (`chew_notes.json`, `PROTOCOL_LOCAL.md`)

See **`docs/PROTOCOL_LOCAL.md`** for offline reverse notes (rpcids not in BOQ plaintext; BG/recaptcha are).
