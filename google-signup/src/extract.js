/**
 * Extract WIZ + BotGuard pack from lifecycle signup HTML.
 */

/**
 * @param {string} html
 * @param {string} [pageUrl]
 */
export function extractSignupWiz(html, pageUrl = '') {
  const at = (html.match(/"SNlM0e":"([^"]+)"/) || [])[1];
  const fSid = (html.match(/"FdrFJe":"([^"]+)"/) || [])[1];
  const bl = (html.match(/"cfb2h":"([^"]+)"/) || [])[1];
  const dshHtml = (html.match(/"Qzxixc":"([^"]+)"/) || [])[1];
  const im6 = (html.match(/"Im6cmf":"([^"]+)"/) || [])[1];
  const mue = (html.match(/"MUE6Ne":"([^"]+)"/) || [])[1];
  let dsh = dshHtml;
  let TL;
  try {
    const u = new URL(pageUrl);
    dsh = u.searchParams.get('dsh') || dsh;
    TL = u.searchParams.get('TL') || undefined;
  } catch {
    /* ignore */
  }
  if (!TL) {
    const m = html.match(/[?&]TL=([A-Za-z0-9_-]+)/);
    if (m) TL = m[1];
  }
  return {
    at,
    fSid: fSid != null ? String(fSid) : undefined,
    bl,
    dsh,
    TL,
    apiBase: im6 || '/lifecycle/_/AccountLifecyclePlatformSignupUi',
    module: mue || 'identity-account-creation-evolution-ui',
    pageUrl,
  };
}

/**
 * Prefer parent extractBotguardPack; fallback local walk for ds:1 bfkj.
 * @param {string} html
 */
export async function extractSignupBgPack(html) {
  try {
    const { extractBotguardPack } = await import(
      new URL('../../src/botguardMint.js', import.meta.url).href
    );
    const pack = extractBotguardPack(html);
    return {
      ok: true,
      view: pack.view,
      globalName: pack.globalName || 'watchbell',
      program: pack.program,
      interpreter: pack.interpreter,
      via: 'parent-extractBotguardPack',
    };
  } catch (e) {
    // local minimal walk
    try {
      const marker = "key: 'ds:1'";
      const start = html.indexOf(marker);
      if (start < 0) throw new Error('no ds:1');
      const chunk = html.slice(start, start + 400000);
      const dataStart = chunk.indexOf('data:');
      const end = chunk.indexOf(', sideChannel', dataStart);
      if (dataStart < 0 || end < 0) throw new Error('no data blob');
      const data = Function('return (' + chunk.slice(dataStart + 5, end) + ')')();
      // [null,null,null,"gaia-consolidated-signup",["bfkj",[...],...,program,globalName]]
      const view = data?.[3];
      const bfkj = data?.[4];
      if (!Array.isArray(bfkj) || bfkj[0] !== 'bfkj')
        throw new Error('no bfkj node');
      const interpreter = bfkj[1]?.[5];
      const program = bfkj[4];
      const globalName = bfkj[5] || 'watchbell';
      if (typeof interpreter !== 'string' || typeof program !== 'string')
        throw new Error('bad bfkj shape');
      return {
        ok: true,
        view: String(view || 'gaia-consolidated-signup'),
        globalName,
        program,
        interpreter,
        via: 'local-ds1-walk',
      };
    } catch (e2) {
      return {
        ok: false,
        err: String(e2.message || e2),
        parentErr: String(e.message || e),
      };
    }
  }
}

/**
 * Signup mint tokens often start with '<' not '!' (login bang).
 * @param {string|null|undefined} token
 */
export function isSignupTokenShape(token) {
  if (!token || typeof token !== 'string') return false;
  if (token.startsWith('!') && token.length >= 800) return true;
  // observed LIVE purecalc signup: '<' + ~2200 url-safe chars, no R52 bang framing
  if (token.startsWith('<') && token.length >= 400) return true;
  return false;
}

/**
 * Detect name-step fields present on lifecycle signup HTML.
 * @param {string} html
 */
export function detectNameStep(html) {
  return {
    hasFirstName: /id=["']firstName["']|name=["']firstName["']/.test(html),
    hasLastName: /id=["']lastName["']|name=["']lastName["']/.test(html),
    hasCollectNameNext: /id=["']collectNameNext["']/.test(html),
    title: (html.match(/<title[^>]*>([^<]+)/i) || [])[1] || null,
  };
}
