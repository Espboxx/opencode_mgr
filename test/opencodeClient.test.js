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
});
