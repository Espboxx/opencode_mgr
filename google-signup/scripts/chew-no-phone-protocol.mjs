/**
 * Hard-chew: protocol path that avoids phone number + QR (mophone).
 * Scans local BOQ JS + existing captures; writes structured notes + tests inputs.
 */
import {
  readdirSync,
  readFileSync,
  writeFileSync,
  mkdirSync,
  existsSync,
} from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  classifySignupNext,
  isNonMophoneNext,
  buildSubmitPasswordParams,
  buildSubmitBirthdayParams,
  buildBrowserInfoParams,
  GENDER,
} from '../src/lifecycleRpc.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = join(__dirname, '..');
const named = join(root, 'data', 'js', 'named');
const outDir = join(root, 'data', 'js', 'protocol_index');
mkdirSync(outDir, { recursive: true });

function count(t, s) {
  let n = 0;
  let i = 0;
  while ((i = t.indexOf(s, i)) !== -1) {
    n++;
    i += s.length;
  }
  return n;
}

function samples(t, s, n = 2) {
  const out = [];
  let i = 0;
  while ((i = t.indexOf(s, i)) !== -1 && out.length < n) {
    out.push(
      t
        .slice(Math.max(0, i - 50), Math.min(t.length, i + s.length + 90))
        .replace(/\s+/g, ' ')
    );
    i += s.length;
  }
  return out;
}

const needles = [
  'mophone',
  'Mophone',
  'phoneverification',
  'PhoneVerification',
  'idv',
  'skip',
  'Skip',
  'terms',
  'Terms',
  'personalization',
  'recovery',
  'unknownerror',
  'could not create',
  'Verify some info',
  'Scan the QR',
  'phone number',
  'addphone',
  'sms',
  'SMS',
  'without a phone',
  'no phone',
  'optional',
  'browserinfo',
  'botguard',
  'recaptcha',
  'Passwd',
  'ConfirmPassword',
];

const files = existsSync(named)
  ? readdirSync(named).filter((f) => f.endsWith('.js'))
  : [];

const scan = {};
const allPaths = new Set();

for (const f of files) {
  const t = readFileSync(join(named, f), 'utf8');
  const hits = {};
  for (const n of needles) {
    const c = count(t, n);
    if (c) hits[n] = { count: c, samples: samples(t, n, 2) };
  }
  for (const m of t.matchAll(/steps\/signup\/[a-z0-9_/]+/gi)) {
    allPaths.add(m[0]);
  }
  // UI image / step name fragments
  for (const m of t.matchAll(
    /(?:phone|mophone|term|recover|personal|password|username|birthday|error)[a-z0-9_]{0,40}/gi
  )) {
    const s = m[0];
    if (s.length > 4 && s.length < 48) allPaths.add('frag:' + s);
  }
  scan[f] = { size: t.length, hits, hitKeys: Object.keys(hits) };
}

// Captures
const captures = {};
const capFiles = [
  'data/browser_pw/submit_password_success.json',
  'data/browser_pw/ZNd7Td_decoded_shape.json',
  'data/last_run.json',
  'data/chrome_name_capture.json',
];
for (const rel of capFiles) {
  const p = join(root, rel);
  if (existsSync(p)) {
    try {
      captures[rel] = JSON.parse(readFileSync(p, 'utf8'));
    } catch {
      captures[rel] = { parseError: true };
    }
  }
}

// Live observed ZNd7Td outcomes (from this project)
const observedZNd7Td = [
  {
    source: 'browser signup-pw-fresh',
    hadBg: true,
    hadRecaptcha: true,
    next: 'steps/signup/mophoneverification/initial',
    kind: classifySignupNext(
      'steps/signup/mophoneverification/initial'
    ).kind,
    nonMophone: isNonMophoneNext(
      'steps/signup/mophoneverification/initial'
    ),
    note: 'Password accepted; QR phone IDV (not SMS form first)',
  },
  {
    source: 'browser signup-non-mophone-v1',
    hadBg: true,
    hadRecaptcha: true,
    next: 'steps/signup/error/1',
    kind: 'error',
    nonMophone: false,
    note: 'Hard fail after thrash / same ASN risk',
  },
  {
    source: 'pure last_run / run-non-mophone',
    hadBg: true,
    hadRecaptcha: false,
    next: null,
    errorCodes: [13],
    kind: 'wrb_error',
    nonMophone: false,
    note: 'No enterprise token → [13], never reaches phone branch',
  },
];

// Target non-phone next paths (protocol goals — not yet live-captured here)
const targetNextPaths = [
  'steps/signup/terms',
  'steps/signup/termsofservice',
  'steps/signup/personalization',
  'steps/signup/recovery',
  'steps/signup/addrecoveryemail',
  'steps/signup/confirmation',
];

const targetClassified = targetNextPaths.map((p) => ({
  path: p,
  classify: classifySignupNext(p),
  nonMophone: isNonMophoneNext(p),
}));

// Password body shape for no-phone attempt (tokens still required)
const passwordBodyShape = buildSubmitPasswordParams({
  password: 'Example!Pass9',
  bgToken: '<' + 'B'.repeat(40),
  recaptchaToken: '0cAFcWeA_EXAMPLE',
});
const birthdayBodyShape = buildSubmitBirthdayParams({
  year: 1995,
  month: 4,
  day: 18,
  gender: GENDER.male,
  bgToken: '<' + 'A'.repeat(40),
  recaptchaToken: '0cAFcWeA_EXAMPLE',
});
const browserInfoShape = buildBrowserInfoParams({
  screenH: 1080,
  screenW: 1920,
  viewH: 900,
  viewW: 1440,
  dpr: 1,
});

const protocol = {
  title: 'No-phone / no-QR signup protocol (hard-chew)',
  core: {
    decisionRpc: 'ZNd7Td',
    decisionPoint: 'password submit response wrb.fr next path',
    phoneNumberStep: 'NOT a separate client choice after password — server picks',
    qrStep: 'steps/signup/mophoneverification/* is a RESULT of high risk, not a skippable UI option in BOQ',
    clientCannotForceTerms:
      'No skip-phone / skip-mophone rpcid found as plaintext in BOQ; no client flag in ZNd7Td body toggles phone off',
  },
  znd7TdBody: {
    shape: passwordBodyShape,
    slots: {
      0: 'password plaintext',
      '1.0': 'BotGuard angle token <…',
      '1.5': '[recaptchaEnterpriseToken, 1] or null',
    },
    note: 'Empty captcha → often [13]. Valid captcha → still may mophone.',
  },
  prePasswordHygiene: {
    birthday: {
      rpc: 'eOY7Bb',
      shape: birthdayBodyShape,
      needs: ['BG', 'optional captcha'],
    },
    username: { rpc: 'NHJMOd' },
    enterPassword: { rpc: 'dOJftd' },
    browserinfo: {
      endpoint: '…/browserinfo',
      shape: browserInfoShape,
      when: 'on step enter (birthday, password)',
    },
  },
  nextPathTaxonomy: {
    hard_fail: ['steps/signup/error/1', 'wrb [13]'],
    phone_qr: [
      'steps/signup/mophoneverification/initial',
      'steps/signup/mophoneverification/*',
    ],
    phone_sms_or_idv: [
      'steps/signup/*phone*',
      'steps/signup/*idv*',
      'steps/signup/*sms*',
    ],
    no_phone_target: targetNextPaths,
  },
  observed: observedZNd7Td,
  targetClassified,
  boqScan: {
    files: Object.fromEntries(
      Object.entries(scan).map(([f, v]) => [
        f,
        { size: v.size, hitKeys: v.hitKeys },
      ])
    ),
    pathsFoundInJs: [...allPaths].filter((p) => p.startsWith('steps/')).sort(),
    fragsPhoneRelated: [...allPaths]
      .filter((p) => /phone|mophone|sms|idv/i.test(p))
      .sort()
      .slice(0, 40),
    conclusion:
      'BOQ has phone/recovery UI assets and botguard/recaptcha hooks; does NOT expose a client-side skip-phone switch or plaintext ZNd7Td next-path table.',
  },
  noPhoneProtocolSteps: [
    {
      step: 1,
      action: 'Fresh CookieJar + entry redirect (new TL/dsh/GAPS)',
      why: 'stale TL → error/1',
    },
    {
      step: 2,
      action: 'Clean residential exit IP (not DC/VPS ASN thrash)',
      why: 'primary risk lever for mophone vs terms',
    },
    {
      step: 3,
      action: 'E815hb name → ink9M → eOY7Bb with BG (+ captcha if required)',
      why: 'reach username',
    },
    {
      step: 4,
      action: 'NHJMOd unique local-part → dOJftd enter password',
      why: 'hydrate password step',
    },
    {
      step: 5,
      action: 'postBrowserInfo + re-mint BG + recaptcha enterprise action=signup',
      why: 'avoid [13]; present full device+human signals',
    },
    {
      step: 6,
      action: 'ZNd7Td [password,[bg,null,null,null,null,[token,1]]]',
      why: 'server returns next',
    },
    {
      step: 7,
      action: 'Accept only non-mophone next (terms/personalization/recovery/successish)',
      why: 'if mophone/error/[13] → change IP/session, do not reverse QR page',
    },
  ],
  antiPatterns: [
    'Calling QimWOc/gREeLd hoping to skip — those only run AFTER mophone next',
    'Reusing TL across attempts',
    'Pure path without GOOGLE_SIGNUP_RECAPTCHA expecting terms',
    'Looking for skipPhone=true in ZNd7Td body — slot list has no such field',
  ],
};

writeFileSync(join(outDir, 'no_phone_protocol.json'), JSON.stringify(protocol, null, 2));
writeFileSync(join(outDir, 'no_phone_boq_scan.json'), JSON.stringify(scan, null, 2));

const md = `# No-phone / no-QR protocol (local hard-chew)

## 结论一句话

**没有「关掉手机/扫码」的客户端 RPC。**  
免手机 = 让 **\`ZNd7Td\` 的 next** 直接落到 terms/personalization/recovery 等，而不是 \`mophone*\` / \`error/1\` / wrb \`[13]\`。

## 决策点

| 时机 | RPC | 含义 |
|------|-----|------|
| password Next | **ZNd7Td** | **唯一**分叉：next path 由服务端 risk 决定 |
| mophone 页 | QimWOc / gREeLd | 只展示/轮询 QR，**不能回退**成免手机 |

ZNd7Td body（本地 builder 与抓包一致）：

\`\`\`json
${JSON.stringify(passwordBodyShape, null, 2)}
\`\`\`

- 无 captcha slot → 常见 **[13]**（还没资格谈免手机）
- 有 captcha + BG → 可能 **mophone**（高风险）或 **terms/**（低风险）

## 已观测 next（本仓库）

| 来源 | captcha | next | 免手机? |
|------|---------|------|---------|
| browser signup-pw-fresh | yes | \`mophoneverification/initial\` | no |
| browser signup-non-mophone-v1 | yes | \`error/1\` | no |
| pure / no RECAPTCHA | no | null + [13] | no |

**本环境尚未抓到 terms 成功 next**（缺 residential + 干净 IP）。协议形状仍以「next 分类」为准。

## 目标 next（免手机号 / 免扫码）

${targetClassified
  .map(
    (t) =>
      `- \`${t.path}\` → kind=\`${t.classify.kind}\` nonMophone=\`${t.nonMophone}\``
  )
  .join('\n')}

SMS 类 \`*phone*\`（非 mophone）在分类上可算 non-mophone **路径名**，但仍是手机号门，**不是**本目标。

## 客户端必做（协议层）

1. 全新 jar（无旧 GAPS）
2. 干净 residential 出口
3. name → birthday(BG±captcha) → username → password enter
4. **browserinfo** + **password 前 re-mint BG** + **enterprise captcha**
5. ZNd7Td；用 \`classifySignupNext\` / \`isNonMophoneNext\` 判定
6. next ∈ mophone/error/[13] → **换环境重开**，不要啃 QR 页

## BOQ 本地扫描摘要

- 路径明文：\`${[...allPaths].filter((p) => p.startsWith('steps/')).join(', ') || '(almost none — server-driven)'}\`
- passwordview 含：botguard / Passwd / phone UI 资源引用
- **无** plaintext：skipPhone、without phone、ZNd7Td、mophone next 表

## 反模式

${protocol.antiPatterns.map((x) => `- ${x}`).join('\n')}

## 代码挂钩

- \`buildSubmitPasswordParams\` / \`buildSubmitBirthdayParams\`
- \`postBrowserInfo\` / \`buildBrowserInfoParams\`
- \`classifySignupNext\` / \`isNonMophoneNext\`
- \`scripts/run-non-mophone.mjs\` → 捕获 \`passwordSubmit.next\`

## 证据文件

- \`data/js/protocol_index/no_phone_protocol.json\`
- \`data/browser_pw/submit_password_success.json\`
- \`docs/RISK_GATES.md\`
`;

writeFileSync(join(outDir, 'NO_PHONE_PROTOCOL.md'), md);
writeFileSync(join(root, 'docs', 'NO_PHONE_PROTOCOL.md'), md);

console.log('paths in JS', [...allPaths].filter((p) => p.startsWith('steps/')));
console.log(
  'passwordview keys',
  scan['boq_m_passwordview.js']?.hitKeys?.join(',')
);
console.log('target nonMophone', targetClassified.map((t) => t.nonMophone));
console.log('wrote', outDir);
