import { createFingerprintEnv, CHROME_UA } from "../src/env.js";

const { window } = await createFingerprintEnv({
  url: "https://accounts.google.com/",
  userAgent: CHROME_UA,
  html: "<html><body></body></html>",
});
const n = window.navigator;
const dump = {
  connection: n.connection
    ? {
        effectiveType: n.connection.effectiveType,
        rtt: n.connection.rtt,
        downlink: n.connection.downlink,
        saveData: n.connection.saveData,
      }
    : null,
  mediaDevices: !!n.mediaDevices,
  userAgentData: n.userAgentData
    ? {
        brands: n.userAgentData.brands,
        mobile: n.userAgentData.mobile,
        platform: n.userAgentData.platform,
      }
    : null,
  plugins: n.plugins?.length,
  mimeTypes: n.mimeTypes?.length,
  pdfViewerEnabled: n.pdfViewerEnabled,
  webdriver: n.webdriver,
  hardwareConcurrency: n.hardwareConcurrency,
  deviceMemory: n.deviceMemory,
  maxTouchPoints: n.maxTouchPoints,
  languages: [...(n.languages || [])],
  language: n.language,
  platform: n.platform,
  vendor: n.vendor,
};
console.log(JSON.stringify(dump, null, 2));
const a = window.document.createElement("audio");
const v = window.document.createElement("video");
console.log(
  JSON.stringify(
    {
      audio: {
        mp4: a.canPlayType("audio/mp4"),
        mpeg: a.canPlayType("audio/mpeg"),
        ogg: a.canPlayType('audio/ogg; codecs="vorbis"'),
      },
      video: {
        mp4: v.canPlayType('video/mp4; codecs="avc1.42E01E"'),
        webm: v.canPlayType('video/webm; codecs="vp8, vorbis"'),
      },
    },
    null,
    2
  )
);
