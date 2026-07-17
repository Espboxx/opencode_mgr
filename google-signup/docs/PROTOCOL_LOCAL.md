# Local JS hard-chew notes

Generated: 2026-07-17T03:40:23.572Z

## Inventory (`data/js/named/`)

| file | bytes |
|------|------:|
| `boq_m_base.js` | 1041236 |
| `boq_m_birthdaygenderview.js` | 1648782 |
| `boq_m_nameview.js` | 1597595 |
| `boq_m_nameview_excm.js` | 1597595 |
| `boq_m_passwordview.js` | 1620060 |
| `boq_m_unknownerrorview.js` | 1580275 |
| `boq_m_usernameview.js` | 1803713 |
| `boq_nameview.css` | 814262 |
| `boq_signup_ui_main.js` | 1041236 |
| `recaptcha_enterprise_loader.js` | 1066 |
| `recaptcha_enterprise_render.js` | 1159 |
| `recaptcha__en.js` | 891014 |
| `selfie_worker_fdwm.js` | 41184 |

**Total ~13.7 MB**

## What we got

| asset | role |
|-------|------|
| `boq_m_*.js` | AccountLifecyclePlatformSignupUi view bundles (name/birthday/username/password/error) |
| `boq_signup_ui_main.js` | main BOQ pack (same family as base) |
| `recaptcha__en.js` + loaders | enterprise recaptcha runtime (release `A7KpaEASfhDcK0nXxgQEyyYv`) |
| `selfie_worker_fdwm.js` | selfie face worker (IDV residual) |
| HTML WIZ | sitekey `6Lf-_ekqAAAAAO4AXrJISaHw4_bW76NcfwhLN7Is`, bl `boq_identity-account-creation-evolution-ui_20260715.02_p0`, api `/lifecycle/_/AccountLifecyclePlatformSignupUi` |

## Hard facts from local chew

1. **rpcids are NOT in BOQ plaintext**  
   Full strings `ZNd7Td` / `eOY7Bb` / `E815hb` / `NHJMOd` / `dOJftd` — **0 hits** as complete tokens in view JS.  
   Protocol tables still come from **Chrome network capture**, not UI string search.

2. **BotGuard is in the client**  
   passwordview contains `_.mc("botguard")` / `_.ea.botguard` mint hooks.  
   Sample: `)};Nba=function(){var a=_.vb(Mba);_.mc("botguard");var b=_.ea.botguard;new Promise(function(c){Lba(b,String(a),function(`

3. **reCAPTCHA enterprise is fully local now**  
   Loader + `recaptcha__en.js` (~891KB). Sitekey lives in HTML `ecWwgb` = `6Lf-_ekqAAAAAO4AXrJISaHw4_bW76NcfwhLN7Is`.

4. **Step machine is server-driven**  
   Client does not embed a full plaintext path graph; server `wrb.fr` returns `steps/signup/…` and UI navigates.

5. **mophone view chunk URL guess failed**  
   `m=mophoneverificationview` returned error HTML — view name may differ; capture remains source of truth for phone QR step.

## Protocol map (unchanged, now backed by local assets)

```
name E815hb
  → birthdaygender eOY7Bb  [BG + optional captcha]
  → username NHJMOd
  → password dOJftd (enter) / ZNd7Td (submit)  [BG + captcha required]
  → next ∈ { mophoneverification/*, terms/*, error/1, … }
```

ZNd7Td body (from live capture, not from JS strings):

```
[ password, [ bgAngleToken, null, null, null, null, [ recaptchaToken, 1 ] ] ]
```

## Next reverse targets (local)

1. In `boq_m_passwordview.js`: walk from `botguard` call → request builder that posts password step.
2. In `recaptcha__en.js` + page hooks: `execute({action:'signup'})` → token shape `0cAFcWeA…`.
3. Keep using Chrome capture for rpcid ↔ step binding; JS is for **token mint**, not rpcid discovery.

## Files

- `data/js/named/*` — downloaded assets
- `data/js/protocol_index/chew_notes.json` — machine-readable
- `data/js/protocol_index/symbol_hits.json` — keyword index
- `data/js/_download_manifest.json` — fetch log
