const raw =
  "https://accounts.google.com/signin/oauth/consent?authuser=0&part=ABC&flowName=GeneralOAuthFlow&as=S287050836:1783995548362345&client_id=cid.apps.googleusercontent.com&requestPath=/signin/oauth/consent&rapt=XXX#";
const u = new URL(raw);
console.log("href", u.href);
console.log("same", u.href === raw);
console.log("as", u.searchParams.get("as"));
console.log("requestPath", u.searchParams.get("requestPath"));
// absUrl simulation
const base = "https://accounts.google.com/accounts/SetSID?ssdc=1";
const next = new URL(raw, base).href;
console.log("abs", next);
console.log("abs same raw", next === raw);
