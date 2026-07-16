/**
 * Env-vector probe for BotGuard seal reverse (docs/BOTGUARD_SEAL_REVERSE.md W1).
 *
 * Install AFTER createFingerprintEnv / host caps, BEFORE interpreter eval.
 * Opt-in: OPENCODE_ENV_VECTOR=1 or installEnvVectorProbe(win, { force: true }).
 *
 * Counts host API hits during mint so chrome vs jsdom can be diffed.
 * Does not claim to fix TL — research instrumentation only.
 */

/**
 * @param {object} win jsdom or browser window
 * @param {{ force?: boolean }} [opts]
 * @returns {{ counts: Record<string, number>, tags: Record<string, number>, stVals: number[], events: object[], snapshot: () => object, dispose: () => void } | null}
 */
export function installEnvVectorProbe(win, opts = {}) {
  const on =
    opts.force === true ||
    process.env.OPENCODE_ENV_VECTOR === "1" ||
    process.env.OPENCODE_ENV_VECTOR === "true";
  if (!on || !win) return null;
  if (win.__fpEnvVector) return win.__fpEnvVector;

  const counts = Object.create(null);
  const tags = Object.create(null);
  const stVals = [];
  const events = [];
  // Capture raw Date.now BEFORE wrapping — bump must not re-enter the hook.
  const rawNow = Date.now.bind(Date);
  const t0 = rawNow();
  const bump = (k) => {
    counts[k] = (counts[k] || 0) + 1;
    if (events.length < 400) {
      events.push({ t: rawNow() - t0, k });
    }
  };

  const wrapGet = (obj, key, label) => {
    try {
      const d = Object.getOwnPropertyDescriptor(obj, key);
      if (!d?.get) return false;
      const g = d.get;
      Object.defineProperty(obj, key, {
        configurable: true,
        enumerable: d.enumerable !== false,
        get: function () {
          bump(label || key);
          return g.call(this);
        },
      });
      return true;
    } catch {
      return false;
    }
  };

  const wrapFn = (obj, key, label) => {
    try {
      const o = obj[key];
      if (typeof o !== "function" || o.__fpEnvV) return false;
      const w = function (...a) {
        bump(label || key);
        return o.apply(this, a);
      };
      w.__fpEnvV = true;
      try {
        Object.defineProperty(obj, key, {
          configurable: true,
          writable: true,
          value: w,
        });
      } catch {
        obj[key] = w;
      }
      return true;
    } catch {
      return false;
    }
  };

  // Window geometry
  for (const k of [
    "devicePixelRatio",
    "innerWidth",
    "innerHeight",
    "outerWidth",
    "outerHeight",
    "screenX",
    "screenY",
  ]) {
    wrapGet(win, k, "win." + k);
    try {
      wrapGet(win.Window?.prototype, k, "win." + k);
    } catch {
      /* ignore */
    }
  }

  // Screen
  try {
    const Screen = win.Screen;
    if (Screen?.prototype) {
      for (const k of [
        "width",
        "height",
        "availWidth",
        "availHeight",
        "colorDepth",
        "pixelDepth",
        "availLeft",
        "availTop",
      ]) {
        wrapGet(Screen.prototype, k, "screen." + k);
      }
    }
  } catch {
    /* ignore */
  }

  // Navigator
  try {
    const np = win.Navigator?.prototype;
    if (np) {
      for (const k of [
        "userAgent",
        "language",
        "languages",
        "platform",
        "hardwareConcurrency",
        "deviceMemory",
        "maxTouchPoints",
        "cookieEnabled",
        "webdriver",
        "plugins",
        "mimeTypes",
      ]) {
        wrapGet(np, k, "nav." + k);
      }
    }
  } catch {
    /* ignore */
  }

  // visualViewport
  try {
    const vv = win.visualViewport;
    if (vv) {
      const p = Object.getPrototypeOf(vv);
      for (const k of [
        "scale",
        "width",
        "height",
        "offsetLeft",
        "offsetTop",
        "pageLeft",
        "pageTop",
      ]) {
        wrapGet(p, k, "vv." + k);
        wrapGet(vv, k, "vv." + k);
      }
    }
  } catch {
    /* ignore */
  }

  // Date / Math / performance — wrap WINDOW realm (jsdom eval uses win.Date/Math).
  // Host Date/Math are a different object; wrapping them double-counts node noise
  // and misses BotGuard's actual seal digests (env_vector_one: Math.random=0,
  // Date.now=40 host thrash while win.Date.now is CAP'd separately).
  try {
    const WDate = win.Date;
    if (WDate && typeof WDate.now === "function" && !WDate.now.__fpEnvV) {
      const oNow = WDate.now.bind(WDate);
      const wNow = function now() {
        bump("Date.now");
        return oNow();
      };
      wNow.__fpEnvV = true;
      WDate.now = wNow;
    }
  } catch {
    /* ignore */
  }
  try {
    const WMath = win.Math;
    if (WMath && typeof WMath.random === "function" && !WMath.random.__fpEnvV) {
      const oR = WMath.random.bind(WMath);
      const wR = function random() {
        bump("Math.random");
        return oR();
      };
      wR.__fpEnvV = true;
      WMath.random = wR;
    }
  } catch {
    /* ignore */
  }
  try {
    if (win.performance?.now) {
      const OP = win.performance.now.bind(win.performance);
      win.performance.now = function now() {
        bump("performance.now");
        return OP();
      };
    }
  } catch {
    /* ignore */
  }
  try {
    if (win.performance?.getEntriesByType) {
      const OGE = win.performance.getEntriesByType.bind(win.performance);
      win.performance.getEntriesByType = function (t) {
        bump("getEntriesByType." + t);
        return OGE(t);
      };
    }
  } catch {
    /* ignore */
  }

  // document.getElementsByTagName
  try {
    const proto = win.Document?.prototype;
    if (proto?.getElementsByTagName) {
      const orig = proto.getElementsByTagName;
      if (!orig.__fpEnvV) {
        const w = function (...a) {
          bump("doc.getElementsByTagName");
          bump("doc.getElementsByTagName." + String(a[0] || "").toLowerCase());
          return orig.apply(this, a);
        };
        w.__fpEnvV = true;
        proto.getElementsByTagName = w;
      }
    }
  } catch {
    /* ignore */
  }

  // createElement + iframe contentWindow
  try {
    const doc = win.document;
    const oce = doc.createElement.bind(doc);
    doc.createElement = function (tag, ...rest) {
      const t = String(tag).toLowerCase();
      tags[t] = (tags[t] || 0) + 1;
      bump("createElement." + t);
      const el = oce(tag, ...rest);
      if (t === "iframe") {
        try {
          const desc = Object.getOwnPropertyDescriptor(
            win.HTMLIFrameElement?.prototype || el,
            "contentWindow"
          );
          if (desc?.get && !desc.get.__fpEnvV) {
            const g = desc.get;
            const ng = function () {
              bump("iframe.contentWindow");
              return g.call(this);
            };
            ng.__fpEnvV = true;
            Object.defineProperty(el, "contentWindow", {
              configurable: true,
              get: ng,
            });
          }
        } catch {
          /* ignore */
        }
      }
      if (t === "canvas") {
        try {
          const og = el.getContext?.bind(el);
          if (og && !el.getContext.__fpEnvV) {
            el.getContext = function (type, ...a) {
              bump("getContext." + String(type || ""));
              const ctx = og(type, ...a);
              if (ctx && /webgl/i.test(String(type || ""))) {
                try {
                  const oge = ctx.getExtension?.bind(ctx);
                  if (oge) {
                    ctx.getExtension = function (n) {
                      bump("gl.getExtension." + n);
                      return oge(n);
                    };
                  }
                  const ogp = ctx.getParameter?.bind(ctx);
                  if (ogp) {
                    ctx.getParameter = function (p) {
                      bump("gl.getParameter");
                      return ogp(p);
                    };
                  }
                } catch {
                  /* ignore */
                }
              }
              return ctx;
            };
            el.getContext.__fpEnvV = true;
          }
        } catch {
          /* ignore */
        }
      }
      return el;
    };
  } catch {
    /* ignore */
  }

  // timers
  try {
    const oST = win.setTimeout.bind(win);
    win.setTimeout = function (cb, ms, ...r) {
      if (stVals.length < 20) stVals.push(ms);
      bump("setTimeout." + String(ms));
      return oST(cb, ms, ...r);
    };
  } catch {
    /* ignore */
  }
  try {
    const oRAF = win.requestAnimationFrame.bind(win);
    win.requestAnimationFrame = function (cb) {
      bump("rAF");
      return oRAF(cb);
    };
  } catch {
    /* ignore */
  }

  // Function#toString
  try {
    const OF = Function.prototype.toString;
    if (!OF.__fpEnvV) {
      Function.prototype.toString = function () {
        bump("Function.toString");
        return OF.call(this);
      };
      Function.prototype.toString.__fpEnvV = true;
    }
  } catch {
    /* ignore */
  }

  const api = {
    counts,
    tags,
    stVals,
    events,
    snapshot() {
      return {
        counts: { ...counts },
        tags: { ...tags },
        stVals: stVals.slice(),
        events: events.slice(0, 200),
        ms: rawNow() - t0,
      };
    },
    dispose() {
      try {
        delete win.__fpEnvVector;
      } catch {
        /* ignore */
      }
    },
  };
  win.__fpEnvVector = api;
  return api;
}

/**
 * Diff two count maps → { key: { a, b } } where a≠b.
 * @param {Record<string, number>} a
 * @param {Record<string, number>} b
 */
export function diffEnvCounts(a = {}, b = {}) {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  const delta = {};
  for (const k of [...keys].sort()) {
    const x = a[k] || 0;
    const y = b[k] || 0;
    if (x !== y) delta[k] = { a: x, b: y };
  }
  return delta;
}
