const body = `<!DOCTYPE html><head><title>x</title><meta http-equiv="refresh" content="0; url='https://accounts.google.com/signin/oauth/consent?authuser=0&part=ABC'"></head>`;
const metaR =
  body.match(/content=["'][^"']*url=['"]([^'"]+)['"]/i) ||
  body.match(/url=['"](https?:\/\/[^'"]+)['"]/i);
console.log("match", metaR && metaR[1]);
