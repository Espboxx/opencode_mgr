import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseResources, mapDashboard } from '../src/opencodeClient.js';

function res(v) { return { p:0, s:0, f:0, v }; }

test('parseResources 按结构归类各资源', () => {
  const hydr = {
    a: res('alice@example.com'),
    b: res([{ id:'wrk_1', name:'Default', slug:null }]),
    c: res({ isAdmin:true, isBeta:false }),
    d: res({ mine:true, useBalance:false, region:['us','eu','sg'],
      rollingUsage:{status:'ok',resetInSec:12401,usagePercent:5},
      weeklyUsage:{status:'ok',resetInSec:449302,usagePercent:13},
      monthlyUsage:{status:'ok',resetInSec:2478840,usagePercent:11} }),
    e: res({ customerID:'cus_x', balance:0, paymentMethodLast4:'9709',
      // lite 非空(空对象 {}) = 有 Go 订阅；null = 无订阅
      lite:{}, liteSubscriptionID:'sub_1', subscription:null, subscriptionPlan:null }),
    f: res([{ id:'key_1', name:'Default API Key', key:'sk-xxx', keyDisplay:'sk-xxx...yyy', timeUsed:null, email:'alice@example.com' }]),
    g: res({ unrelated:'noise' }),
  };
  const r = parseResources(hydr);
  assert.equal(r.email, 'alice@example.com');
  assert.equal(r.workspaces.length, 1);
  assert.equal(r.workspaces[0].id, 'wrk_1');
  assert.equal(r.billing.balance, 0);
  assert.equal(r.billing.lite != null, true); // 有订阅
  assert.equal(r.keys.length, 1);
  assert.equal(r.keys[0].keyDisplay, 'sk-xxx...yyy');
  assert.equal(r.goLimits.rollingUsage.usagePercent, 5);
  assert.equal(r.session.isAdmin, true);
});

test('parseResources 空对象返回全 null/空数组', () => {
  const r = parseResources({});
  assert.equal(r.email, null);
  assert.deepEqual(r.workspaces, []);
  assert.equal(r.goLimits, null);
  assert.equal(r.billing, null);
  assert.deepEqual(r.keys, []);
  assert.equal(r.session, null);
});

test('parseResources 无订阅账号 billing.lite 为 null', () => {
  // 实测 jbo596033@gmail.com（无 Go 订阅）的 billing 对象结构
  const hydr = {
    e: res({ customerID:null, balance:0, monthlyLimit:null, monthlyUsage:null,
      subscription:null, subscriptionPlan:null, lite:null, liteSubscriptionID:null }),
  };
  const r = parseResources(hydr);
  assert.equal(r.billing.lite, null); // 无订阅信号
  assert.equal(r.billing.balance, 0);
  assert.equal(r.goLimits, null); // 无订阅账号无 rollingUsage 资源
});

test('mapDashboard 映射 limits 与 keys', () => {
  const raw = {
    email: 'a@b.c',
    billing: { customerID:'cus_x', balance:500, lite:{}, liteSubscriptionID:'sub_1' },
    goLimits: { rollingUsage:{status:'ok',resetInSec:1,usagePercent:5},
      weeklyUsage:{status:'ok',resetInSec:2,usagePercent:13},
      monthlyUsage:{status:'ok',resetInSec:3,usagePercent:11} },
    keys: [{ id:'k1', name:'n', key:'sk-x', keyDisplay:'sk-x..y', timeUsed:null, email:'a@b.c' }],
    workspaces: [], session: null,
  };
  const d = mapDashboard(raw);
  assert.equal(d.email, 'a@b.c');
  assert.equal(d.balance, 500);
  assert.equal(d.subscribed, true); // 有订阅
  assert.equal(d.limits.fiveHour.usedPercent, 5);
  assert.equal(d.limits.fiveHour.resetInSec, 1);
  assert.equal(d.limits.week.usedPercent, 13);
  assert.equal(d.limits.month.usedPercent, 11);
  assert.equal(d.keys[0].id, 'k1');
  assert.equal(d.keys[0].keyDisplay, 'sk-x..y');
});

test('mapDashboard 缺 goLimits 时 limits 全 null', () => {
  const d = mapDashboard({ email:null, billing:null, goLimits:null, keys:[], workspaces:[], session:null });
  assert.equal(d.limits.fiveHour, null);
  assert.equal(d.limits.week, null);
  assert.equal(d.limits.month, null);
  assert.equal(d.subscribed, false); // 无 billing → 无订阅
  assert.deepEqual(d.keys, []);
});

test('mapDashboard 无订阅账号 subscribed=false', () => {
  const d = mapDashboard({
    email:'x@y.z',
    billing: { customerID:null, balance:0, lite:null },
    goLimits: null, keys: [], workspaces: [], session: null,
  });
  assert.equal(d.subscribed, false);
  assert.equal(d.balance, 0);
  assert.equal(d.limits.fiveHour, null);
  assert.equal(d.referral.availableCount, 0);
});

test('extractReferral 解析可用/已用邀请奖励', async () => {
  const { extractReferral } = await import('../src/opencodeClient.js');
  const html = `
    $R[28]($R[14],$R[39]={referralCode:"R90EZ2QM9J",hasReferral:!0,rewardAmount:500,rewards:$R[40]=[
      $R[41]={id:"ref_01A",source:"inviter",status:"applied",email:"a@x.com",amount:500,timeCreated:$R[42]=new Date("2026-07-24T09:34:07.000Z"),timeApplied:$R[43]=new Date("2026-07-24T09:34:14.000Z")},
      $R[44]={id:"ref_01B",source:"invitee",status:"available",email:"b@x.com",amount:500,timeCreated:$R[45]=new Date("2026-07-24T09:30:07.000Z"),timeApplied:null}
    ]});
  `;
  const referral = extractReferral(html);
  assert.equal(referral.code, 'R90EZ2QM9J');
  assert.equal(referral.rewardAmount, 500);
  assert.equal(referral.hasReferral, true);
  assert.equal(referral.rewards.length, 2);
  assert.equal(referral.availableCount, 1);
  assert.equal(referral.availableAmount, 500);
  assert.equal(referral.rewards[1].status, 'available');
  assert.equal(referral.rewards[1].email, 'b@x.com');
  assert.equal(referral.rewards[0].timeApplied, '2026-07-24T09:34:14.000Z');
});

test('extractReferral 空 rewards 返回 available=0', async () => {
  const { extractReferral } = await import('../src/opencodeClient.js');
  const referral = extractReferral(
    '{referralCode:"C7K2DXAEDV",hasReferral:!1,rewardAmount:500,rewards:$R[39]=[]}'
  );
  assert.equal(referral.code, 'C7K2DXAEDV');
  assert.equal(referral.hasReferral, false);
  assert.equal(referral.availableCount, 0);
  assert.equal(referral.availableAmount, 0);
  assert.deepEqual(referral.rewards, []);
});

test('parseResources 识别 referral 资源', () => {
  const hydr = {
    r: res({
      referralCode: 'ABC',
      hasReferral: true,
      rewardAmount: 500,
      rewards: [
        {
          id: 'ref_1',
          source: 'invitee',
          status: 'available',
          email: 'x@y.z',
          amount: 500,
          timeCreated: '2026-07-24T00:00:00.000Z',
          timeApplied: null,
        },
      ],
    }),
  };
  const r = parseResources(hydr);
  assert.equal(r.referral.referralCode, 'ABC');
  const d = mapDashboard(r);
  assert.equal(d.referral.availableCount, 1);
  assert.equal(d.referral.availableAmount, 500);
});

test('encodeSolidServerArgs 编码字符串参数数组', async () => {
  const { encodeSolidServerArgs } = await import('../src/opencodeClient.js');
  assert.deepEqual(encodeSolidServerArgs(['wrk_1', 'ref_1']), {
    t: {
      t: 9,
      i: 0,
      l: 2,
      a: [
        { t: 1, s: 'wrk_1' },
        { t: 1, s: 'ref_1' },
      ],
      o: 0,
    },
    f: 31,
    m: [],
  });
});

test('GUI shows invite reward column and apply action', async () => {
  const { readFileSync } = await import('node:fs');
  const html = readFileSync(new URL('../renderer/index.html', import.meta.url), 'utf8');
  const app = readFileSync(new URL('../renderer/app.js', import.meta.url), 'utf8');
  const preload = readFileSync(new URL('../src/preload.js', import.meta.url), 'utf8');
  assert.match(html, /邀请奖励/);
  assert.ok(app.includes('fmtInviteReward'));
  assert.ok(app.includes("data-act=\"apply-invite\""));
  assert.ok(app.includes('applyInviteRewards'));
  assert.ok(preload.includes('applyInviteRewards'));
  assert.ok(preload.includes('apply-invite-rewards'));
});
