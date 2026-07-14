import { createFingerprintEnv } from "../src/env.js";
const { window: w } = await createFingerprintEnv({});
const r = w.eval(`(() => ({
  keyboard: typeof navigator.keyboard,
  keyboardKeys: navigator.keyboard ? Object.keys(navigator.keyboard) : null,
  userActivation: typeof navigator.userActivation,
  uaKeys: navigator.userActivation ? Object.keys(navigator.userActivation) : null,
  isActive: navigator.userActivation?.isActive,
  hasBeenActive: navigator.userActivation?.hasBeenActive,
  availLeft: screen.availLeft,
  availTop: screen.availTop,
  mediaDevices: typeof navigator.mediaDevices,
  mdKeys: navigator.mediaDevices ? Object.keys(navigator.mediaDevices) : null,
  orientation: screen.orientation && { type: screen.orientation.type, angle: screen.orientation.angle },
}))()`);
console.log(JSON.stringify(r, null, 2));
