import test from 'node:test';
import assert from 'node:assert/strict';

const modulePath = new URL('../src/lib/default-schedule-days.ts', import.meta.url).href;

async function loadModule() {
  return import(`${modulePath}?t=${Date.now()}-${Math.random()}`);
}

test('缺少配置时回退到 21 天', async () => {
  const { DEFAULT_SCHEDULE_DAYS, parseDefaultScheduleDays } = await loadModule();

  assert.equal(DEFAULT_SCHEDULE_DAYS, 21);
  assert.equal(parseDefaultScheduleDays(undefined), 21);
  assert.equal(parseDefaultScheduleDays(''), 21);
});

test('非法配置回退到 21 天，合法配置返回最新值', async () => {
  const { parseDefaultScheduleDays } = await loadModule();

  assert.equal(parseDefaultScheduleDays('0'), 21);
  assert.equal(parseDefaultScheduleDays('-3'), 21);
  assert.equal(parseDefaultScheduleDays('abc'), 21);
  assert.equal(parseDefaultScheduleDays('14'), 14);
  assert.equal(parseDefaultScheduleDays(7), 7);
});

test('未传结束日期时按默认排班天数推导结束日期', async () => {
  const { resolveScheduleEndDate } = await loadModule();

  assert.equal(resolveScheduleEndDate('2026-04-01', undefined, 5), '2026-04-05');
});

test('显式传入结束日期时保持手动值不变', async () => {
  const { resolveScheduleEndDate } = await loadModule();

  assert.equal(resolveScheduleEndDate('2026-04-01', '2026-04-09', 5), '2026-04-09');
});

test('单次生成天数上限（必修项：生成在单进程内逐日同步写库）', async () => {
  const { assertScheduleDayCount, assertScheduleRange, MAX_SCHEDULE_DAYS } = await loadModule();
  assert.equal(MAX_SCHEDULE_DAYS, 366);
  assert.throws(() => assertScheduleDayCount(0), /不能超过/);
  assert.throws(() => assertScheduleDayCount(367), /不能超过/);
  assert.throws(() => assertScheduleDayCount(Number.NaN));
  assert.doesNotThrow(() => assertScheduleDayCount(366));
  assert.doesNotThrow(() => assertScheduleRange('2026-01-01', '2026-12-31'));
  assert.throws(() => assertScheduleRange('2026-01-01', '2027-01-02'), /不能超过/);
  assert.throws(() => assertScheduleRange('2026-12-31', '2026-01-01'), /开始日期不能晚于结束日期/);
  assert.throws(() => assertScheduleRange('not-a-date', '2026-02-01'), /日期格式不正确/);
});

test('parseDefaultScheduleDays 拒绝超上限的默认天数', async () => {
  const { parseDefaultScheduleDays, DEFAULT_SCHEDULE_DAYS } = await loadModule();
  assert.equal(parseDefaultScheduleDays(5000000), DEFAULT_SCHEDULE_DAYS);
  assert.equal(parseDefaultScheduleDays('1.9'), DEFAULT_SCHEDULE_DAYS);
  assert.equal(parseDefaultScheduleDays(30), 30);
});
