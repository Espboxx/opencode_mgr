import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  applyChromeFingerprint,
  createFingerprintEnv,
  buildGoogleXhrHeaders,
  chromeIdConsistencyHeader,
  googExtDshHeader,
  SYSTEM_FONTS,
  MEDIA_QUERIES,
  CHROME_UA,
  chromeOtzValue,
  OPENAUTH,
  RPC,
} from '../src/env.js';

test('env.js exports substantial Chrome fingerprint tables', () => {
  assert.ok(SYSTEM_FONTS.length >= 40, 'fonts table large');
  assert.ok(MEDIA_QUERIES.length >= 15, 'media queries large');
  assert.ok(CHROME_UA.includes('Chrome/150'));
  assert.equal(RPC.email, 'MI613e');
  assert.equal(RPC.password, 'B4hajb');
  assert.ok(OPENAUTH.googleClientId.includes('apps.googleusercontent.com'));
});

test('createFingerprintEnv applies navigator/chrome surfaces', async () => {
  const { window } = await createFingerprintEnv();
  assert.equal(window.__FINGERPRINT_APPLIED__, true);
  assert.equal(window.document.referrer, 'https://www.google.com/');
  assert.equal(window.navigator.userAgent, CHROME_UA);
  assert.equal(window.navigator.webdriver, false);
  assert.equal(window.navigator.platform, 'Win32');
  assert.ok(window.navigator.plugins?.length >= 5);
  assert.equal(typeof window.navigator.plugins[Symbol.iterator], 'function');
  assert.equal(window.navigator.plugins['PDF Viewer']?.name, 'PDF Viewer');
  assert.equal(typeof window.navigator.mimeTypes[Symbol.iterator], 'function');
  assert.equal(window.navigator.mimeTypes['application/pdf']?.type, 'application/pdf');
  assert.equal(typeof Object.getOwnPropertyDescriptor(window, 'screen')?.get, 'function');
  assert.equal(Object.getOwnPropertyDescriptor(window.navigator, 'plugins'), undefined);
  assert.equal(Object.getOwnPropertyDescriptor(window.navigator, 'mimeTypes'), undefined);
  assert.equal(typeof Object.getOwnPropertyDescriptor(Object.getPrototypeOf(window.navigator), 'plugins')?.get, 'function');
  assert.equal(typeof window.chrome.loadTimes, 'function');
  assert.equal(Object.getOwnPropertyDescriptor(window, 'chrome')?.configurable, false);
  assert.equal(typeof window.chrome.csi, 'function');
  assert.equal(Object.isExtensible(window.chrome), true);
  window.chrome.__botguardRuntimeProbe = 1;
  assert.equal(window.chrome.__botguardRuntimeProbe, 1);
  delete window.chrome.__botguardRuntimeProbe;
  // Live headless Chrome reports userAgentData with empty brands[]
  assert.ok(window.navigator.userAgentData != null);
  assert.equal(Object.prototype.toString.call(window.navigator.userAgentData), '[object NavigatorUAData]');
  assert.deepEqual(Object.keys(window.navigator.userAgentData), []);
  assert.equal(typeof Object.getOwnPropertyDescriptor(Object.getPrototypeOf(window.navigator.userAgentData), 'brands')?.get, 'function');
  assert.match(
    Function.prototype.toString.call(
      Object.getOwnPropertyDescriptor(Object.getPrototypeOf(window.navigator.userAgentData), 'brands').get
    ),
    /function get brands\(\) \{ \[native code\] \}/
  );
  assert.ok(Array.isArray(window.navigator.userAgentData.brands));
  assert.equal(typeof window.navigator.userAgentData.getHighEntropyValues, 'function');
  const audio = new window.AudioContext();
  assert.equal(audio.baseLatency, 0.01);
  assert.equal(audio.outputLatency, 0);
  await audio.close?.();
  const hdr = buildGoogleXhrHeaders({ dsh: 'S1:2', cookie: 'a=1' });
  assert.ok(hdr['x-goog-ext-278367001-jspb']);
  assert.ok(hdr['x-goog-ext-391502476-jspb'].includes('S1:2'));
  assert.equal(hdr['Accept-Language'], undefined);
  assert.equal(hdr.Cookie, 'a=1; OTZ=' + chromeOtzValue());
  assert.ok(hdr['X-Chrome-ID-Consistency-Request'].includes('device_id='));
  assert.ok(chromeIdConsistencyHeader().includes('version=1'));
  assert.equal(googExtDshHeader('S9:9'), '["S9:9","lso"]');
});

test('canvas fixture is limited to the captured 220x30 surface', async () => {
  const { window } = await createFingerprintEnv();
  const canvas = window.document.createElement('canvas');
  canvas.getContext('2d');
  const blank = canvas.toDataURL();
  canvas.width = 220;
  canvas.height = 30;
  canvas.getContext('2d');
  const classic = canvas.toDataURL();
  assert.notEqual(blank.length, classic.length);
  assert.ok(classic.length > blank.length);
});

test('applyChromeFingerprint requires window with navigator', async () => {
  const { window } = await createFingerprintEnv();
  applyChromeFingerprint(window);
  assert.equal(window.__FINGERPRINT_APPLIED__, true);
});

test('layout metrics give non-zero span offsetWidth (font-probe path)', async () => {
  // path_c_dim_values: chrome font branch uses span.offsetWidth; jsdom default 0
  // forced screen.avail* residual. env.js installChromeLayoutMetrics must win
  // over HTMLElement.prototype.offsetWidth.
  const { window } = await createFingerprintEnv();
  const span = window.document.createElement('span');
  span.style.cssText = 'position:absolute;left:-9999px;font:72px monospace';
  span.textContent = 'mmmmmmmmmmlli';
  window.document.body.appendChild(span);
  assert.ok(span.offsetWidth > 0, 'offsetWidth must be non-zero, got ' + span.offsetWidth);
  assert.ok(span.offsetHeight > 0, 'offsetHeight must be non-zero');
  // classic probe at 72px monospace matches chrome fixture (~468)
  assert.ok(
    span.offsetWidth > 400 && span.offsetWidth < 600,
    '72px monospace probe width chrome-like, got ' + span.offsetWidth
  );
  assert.equal(window.outerHeight, 1057);
  assert.equal(window.screen.availHeight, 1392);
  assert.equal(window.devicePixelRatio, 1.5);
});

test('default span X uses 16px chrome metrics not 72px bloat', async () => {
  // screen_branch_trace: BG probes "X" with no font size → chrome ow≈9–11, oh≈18–23.
  // Prior bug: resolveFontSize fell back to 72 → ow≈56 poisoned body digest.
  const { window } = await createFingerprintEnv();
  const span = window.document.createElement('span');
  span.textContent = 'X';
  span.style.cssText =
    'display:inline !important;visibility:hidden !important;float:none !important;clear:none !important;border:0 !important;margin:6px !important';
  window.document.body.appendChild(span);
  assert.ok(span.offsetWidth > 0 && span.offsetWidth < 20, 'X width, got ' + span.offsetWidth);
  assert.ok(span.offsetHeight > 0 && span.offsetHeight < 30, 'X height, got ' + span.offsetHeight);
  const cs = window.getComputedStyle(span);
  assert.equal(cs.fontSize, '16px');
  assert.ok(!/depends on user agent|medium/i.test(cs.fontFamily + cs.fontSize));
});

test('requestIdleCallback is present so BG does not fall back to setTimeout(0)', async () => {
  // hook_bg_timeout_m: BG uses requestIdleCallback when available, else setTimeout(K,0).
  // path_c residual: jsdom stVals ends with 0; chrome uses idle/gstatic 30000 path.
  const { window } = await createFingerprintEnv();
  assert.equal(typeof window.requestIdleCallback, 'function');
  assert.equal(typeof window.cancelIdleCallback, 'function');
  const fired = await new Promise((resolve) => {
    const id = window.requestIdleCallback(
      (deadline) => {
        resolve({
          id,
          hasDeadline: !!deadline,
          timeRemaining: typeof deadline?.timeRemaining,
        });
      },
      { timeout: 4 }
    );
    setTimeout(() => resolve({ id, timedOut: true }), 200);
  });
  assert.ok(fired.id != null);
  assert.equal(fired.timedOut, undefined);
  assert.equal(fired.timeRemaining, 'function');
});

test('bscframe keeps hidden-frame geometry and frame identity', async () => {
  const { window } = await createFingerprintEnv({
    url: 'https://accounts.google.com/v3/signin/identifier',
  });
  const iframe = window.document.createElement('iframe');
  iframe.style.display = 'none';
  window.document.body.appendChild(iframe);
  iframe.src = '/_/bscframe';
  await new Promise((resolve) => setTimeout(resolve, 300));

  const child = iframe.contentWindow;
  assert.equal(child.location.href, 'https://accounts.google.com/_/bscframe');
  assert.equal(child.document.referrer, 'https://accounts.google.com/');
  // settimeout0_residual: child must have rIC so BG idle ternary never falls
  // through to setTimeout(fn,0) on the bsc realm.
  assert.equal(
    typeof child.requestIdleCallback,
    'function',
    'bsc child requestIdleCallback (mirrored from parent)'
  );
  assert.equal(
    typeof window.requestIdleCallback,
    'function',
    'parent requestIdleCallback'
  );
  assert.deepEqual([child.innerWidth, child.innerHeight], [0, 0]);
  assert.equal(child.frameElement, iframe);
  assert.equal(child.length, 0);
  assert.ok(child.navigator.userAgentData);
  assert.deepEqual(child.navigator.userAgentData.brands, window.navigator.userAgentData.brands);
  for (const key of ['userAgent', 'platform', 'languages', 'webdriver', 'hardwareConcurrency', 'userAgentData']) {
    assert.equal(Object.getOwnPropertyDescriptor(child.navigator, key), undefined);
    assert.equal(typeof Object.getOwnPropertyDescriptor(Object.getPrototypeOf(child.navigator), key)?.get, 'function');
  }
  assert.equal(Object.getOwnPropertyDescriptor(child.navigator, 'plugins'), undefined);
  assert.equal(Object.getOwnPropertyDescriptor(child.navigator, 'mimeTypes'), undefined);
  assert.notEqual(child.chrome, window.chrome);
  assert.deepEqual(Object.getOwnPropertyNames(child.chrome).sort(), [
    'csi',
    'loadTimes',
  ]);
  assert.equal(Object.isExtensible(child.chrome), true);
  assert.notEqual(child.performance, window.performance);
  for (const key of ['memory', 'now', 'timeOrigin', 'timing', 'navigation']) {
    assert.equal(
      Object.getOwnPropertyDescriptor(child.performance, key),
      undefined,
      `performance.${key} must be inherited from the prototype`
    );
    assert.ok(
      Object.getOwnPropertyDescriptor(Object.getPrototypeOf(child.performance), key),
      `performance.${key} must exist on the prototype`
    );
  }
  assert.deepEqual(Object.getOwnPropertyNames(child.performance.memory), []);
  assert.deepEqual(Object.getOwnPropertyNames(child.performance.timing), []);
  assert.deepEqual(Object.getOwnPropertyNames(child.performance.navigation), []);
  assert.equal(child.performance.eventCounts.size, 36);
  assert.equal(child.performance.interactionCount, 0);
  assert.equal(child.performance.onresourcetimingbufferfull, null);
  const navigationEntry = child.performance.getEntriesByType('navigation')[0];
  const resourceEntry = child.performance.getEntriesByType('resource')[0];
  assert.deepEqual(Object.getOwnPropertyNames(navigationEntry), []);
  assert.deepEqual(Object.getOwnPropertyNames(resourceEntry), []);
  assert.equal(navigationEntry.constructor.name, 'PerformanceNavigationTiming');
  assert.equal(resourceEntry.constructor.name, 'PerformanceResourceTiming');
  assert.equal(Object.prototype.toString.call(navigationEntry), '[object PerformanceNavigationTiming]');
  assert.equal(Object.prototype.toString.call(resourceEntry), '[object PerformanceResourceTiming]');
  assert.deepEqual(Object.getOwnPropertyNames(Object.getPrototypeOf(child.performance)), [
    'timeOrigin',
    'onresourcetimingbufferfull',
    'clearMarks',
    'clearMeasures',
    'clearResourceTimings',
    'getEntries',
    'getEntriesByName',
    'getEntriesByType',
    'mark',
    'measure',
    'setResourceTimingBufferSize',
    'toJSON',
    'now',
    'constructor',
    'timing',
    'navigation',
    'memory',
    'eventCounts',
    'interactionCount',
  ]);
  const nowValues = Array.from({ length: 20 }, () => child.performance.now());
  for (const value of [child.performance.timeOrigin, ...nowValues]) {
    assert.ok(
      Math.abs(value * 10 - Math.round(value * 10)) < 0.000001,
      'bscframe performance clock must use Chrome 0.1ms precision'
    );
  }
  assert.match(
    child.Function.prototype.toString.call(child.performance.now),
    /\[native code\]/
  );
  // jsdom Window.close can throw when no browsing context is attached
  // (pre-existing; not part of seal residual). Guard so geometry assertions above stand.
  try {
    window.close();
  } catch {
    /* ignore */
  }
});
