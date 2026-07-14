import { extractCheckCookieUrl } from "../src/protocolLoginZero.js";

// Realistic: wrb payload is a JSON-string containing the URL
const innerObj = [
  null,
  null,
  null,
  null,
  [
    null,
    [
      2,
      [
        null,
        [
          null,
          null,
          "https://accounts.google.com/CheckCookie?continue=https://accounts.google.com/signin/oauth/consent?authuser=0&part=ABC&flowName=GeneralOAuthFlow",
          null,
        ],
      ],
    ],
  ],
];
const body =
  ")]}'\n1538\n" +
  JSON.stringify([
    ["wrb.fr", "B4hajb", JSON.stringify(innerObj), null, null, null, "generic"],
  ]);

const u = extractCheckCookieUrl(body);
console.log("from nested", u);
console.log(
  "ok",
  !!(u && u.includes("CheckCookie") && u.includes("continue=") && u.includes("part=ABC"))
);

// Live-like: the response line has the string already with \\u003d escapes inside
const liveLike =
  `)]}'\n1538\n[["wrb.fr","B4hajb","[null,null,null,null,[null,[2,[null,[null,null,\\"https://accounts.google.com/CheckCookie?continue\\\\u003dhttps://accounts.google.com/signin/oauth/consent?authuser\\\\u003d0\\\\u0026part\\\\u003dXYZ\\\\u0026flowName\\\\u003dGeneralOAuthFlow\\",null]]]]]",null,null,null,"generic"]]`;
const u2 = extractCheckCookieUrl(liveLike);
console.log("from liveLike", u2);
console.log("ok2", !!(u2 && u2.includes("part=XYZ") && u2.includes("authuser=0")));

