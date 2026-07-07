// 用 opencode auth cookie 探测常见 dashboard/usage/key API
const AUTH_COOKIE = 'Fe26.2**1088a87c927aaf9cba15b8db5ad69a18532931b5f6d91c352e9b693d94fa2ea2*5MImGXNan6-AdDbT3XHKQQ*oseCYQFKEAvGwwHxPnIINiFZP2iLQiQkCanUPrGp46dLr1F1mRS3eVisVK8vF1TT_FZCKLHXhj3wl49IQzicwSKulsmyOnD9sO4vDc9sMUe0mLIVkrsKdMnfbtrfU3nmplEBiHMRDo_36THnqByOhhFlGvhLdmbTkjQWWRbhKQ2s9U3XuDvHbmzr5HSaighubfR6Bv3hN4F6G8uRDvqMiJk56P6yGDF4L7Mm9OGyPz7PXJTuT0dV9h0x0NlneFdAU4A3O62RZyrWLbY-mc7VqBUtVOe_nlFFmdPhwtwL9PE0WHFh7sCRJtkktwhG_eCB9oAogp1Ph0EsIZLxEOJT-d1vQVeP1Cmjxdp1nvxYUfQ*1814986563760*97067e66cb26a9eebcc076dbd0b13d40615a775be9155978d1cf1a4903e0ca53*clQsj-4YVXcJx4_afehAqv5pZTvOZdV2Dp3sQ5uUvcI';
const headers = {
  'cookie': `auth=${AUTH_COOKIE}; oc_locale=zh`,
  'accept': 'application/json,*/*',
  'user-agent': 'Mozilla/5.0',
};

const paths = [
  'https://opencode.ai/api/usage',
  'https://opencode.ai/api/me',
  'https://opencode.ai/api/account',
  'https://opencode.ai/api/keys',
  'https://opencode.ai/api/user',
  'https://opencode.ai/api/credits',
  'https://opencode.ai/api/quota',
  'https://opencode.ai/api/limits',
  'https://opencode.ai/api/billing',
  'https://opencode.ai/api/session',
  'https://opencode.ai/api/go',
  'https://opencode.ai/api/go/usage',
  'https://opencode.ai/api/go/keys',
  'https://opencode.ai/dashboard',
  'https://opencode.ai/app',
  'https://opencode.ai/account',
  'https://opencode.ai/zh/account',
  'https://opencode.ai/zh/app',
  'https://opencode.ai/zh/dashboard',
];

for (const p of paths) {
  try {
    const r = await fetch(p, { headers, redirect: 'manual' });
    const ct = r.headers.get('content-type') || '';
    const body = (await r.text()).slice(0, 600);
    console.log(`[${r.status}] ${ct.slice(0,30)} ${p}`);
    if (body && !/^<!DOCTYPE|<html/i.test(body)) console.log('   ', body.replace(/\s+/g,' ').slice(0,400));
  } catch (e) { console.log(`[ERR] ${p} ${e.message}`); }
}
