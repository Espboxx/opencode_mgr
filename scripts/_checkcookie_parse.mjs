const sample = `)]}'  1538 [["wrb.fr","B4hajb","[null,null,null,null,[null,[2,[null,[null,null,\\"https://accounts.google.com/CheckCookie?continue\\\\u003dhttps://accounts.google.com/signin/oauth/con)`;
console.log('has CheckCookie', sample.includes('CheckCookie'));
const contM = sample.match(/https:\/\/accounts\.google\.com\/CheckCookie[^"\\]*/);
console.log('contM', contM && contM[0]);
// unescape path used in code
let u = contM?.[0];
if (u) {
  u = u.replace(/\\u003d/g, '=').replace(/\\u0026/g, '&');
  console.log('unesc', u);
}
// better: match inside escaped JSON
const m2 = sample.match(/https:\\\/\\\/accounts\.google\.com\\\/CheckCookie[^"\\]*/);
console.log('m2', m2);
const m3 = sample.match(/CheckCookie\?continue(?:\\u003d|=)[^"\\]+/);
console.log('m3', m3 && m3[0].slice(0,120));
