import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mapPool } from '../src/processUtil.js';

test('mapPool 保持顺序并尊重并发上限', async () => {
  const active = { n: 0, max: 0 };
  const items = [1, 2, 3, 4, 5];
  const out = await mapPool(items, 2, async (x) => {
    active.n++;
    active.max = Math.max(active.max, active.n);
    await new Promise((r) => setTimeout(r, 20));
    active.n--;
    return x * 10;
  });
  assert.deepEqual(out, [10, 20, 30, 40, 50]);
  assert.ok(active.max <= 2, `max concurrency was ${active.max}`);
  assert.ok(active.max >= 2, 'should use concurrency');
});

test('mapPool 空数组返回空', async () => {
  assert.deepEqual(await mapPool([], 3, async (x) => x), []);
});

test('mapPool concurrency 至少为 1', async () => {
  const out = await mapPool([1, 2], 0, async (x) => x + 1);
  assert.deepEqual(out, [2, 3]);
});
