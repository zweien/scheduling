import test from 'node:test';
import assert from 'node:assert/strict';

const modulePath = new URL('../src/lib/stats-range.ts', import.meta.url).href;
const load = () => import(`${modulePath}?t=${Date.now()}-${Math.random()}`);

test('显式 start+end 原样透传', async () => {
  const { resolveStatsRange } = await load();
  assert.deepEqual(
    resolveStatsRange({ start: '2026-01-01', end: '2026-12-31' }),
    { start: '2026-01-01', end: '2026-12-31' },
  );
});

test('start+end 优先级高于 year/month', async () => {
  const { resolveStatsRange } = await load();
  assert.deepEqual(
    resolveStatsRange({ start: '2026-03-01', end: '2026-03-31', month: '2026-06', year: '2027' }),
    { start: '2026-03-01', end: '2026-03-31' },
  );
});

test('month=2026-06 解析为整月范围', async () => {
  const { resolveStatsRange } = await load();
  assert.deepEqual(resolveStatsRange({ month: '2026-06' }), { start: '2026-06-01', end: '2026-06-30' });
});

test('month=2024-02（闰年）末尾为 29 日', async () => {
  const { resolveStatsRange } = await load();
  assert.deepEqual(resolveStatsRange({ month: '2024-02' }), { start: '2024-02-01', end: '2024-02-29' });
});

test('month=2026-02（平年）末尾为 28 日', async () => {
  const { resolveStatsRange } = await load();
  assert.deepEqual(resolveStatsRange({ month: '2026-02' }), { start: '2026-02-01', end: '2026-02-28' });
});

test('year=2026 解析为整年范围', async () => {
  const { resolveStatsRange } = await load();
  assert.deepEqual(resolveStatsRange({ year: '2026' }), { start: '2026-01-01', end: '2026-12-31' });
});

test('非法 month（13 月、格式错）返回 null', async () => {
  const { resolveStatsRange } = await load();
  assert.equal(resolveStatsRange({ month: '2026-13' }), null);
  assert.equal(resolveStatsRange({ month: '2026-6' }), null);
  assert.equal(resolveStatsRange({ month: 'abcd' }), null);
});

test('非法 year 返回 null', async () => {
  const { resolveStatsRange } = await load();
  assert.equal(resolveStatsRange({ year: '26' }), null);
  assert.equal(resolveStatsRange({ year: 'abcd' }), null);
});

test('什么参数都没给返回 null', async () => {
  const { resolveStatsRange } = await load();
  assert.equal(resolveStatsRange({}), null);
  assert.equal(resolveStatsRange({ start: '2026-01-01' }), null); // 只有 start 没 end
});

test('holidayYearsForRange：单年查询含相邻年（边界日期存在相邻年份文件里）', async () => {
  const { holidayYearsForRange } = await load();
  assert.deepEqual(holidayYearsForRange('2026-01-01', '2026-12-31'), [2025, 2026, 2027]);
});

test('holidayYearsForRange：跨年查询展开相邻年且去重', async () => {
  const { holidayYearsForRange } = await load();
  assert.deepEqual(holidayYearsForRange('2024-06-01', '2026-06-01'), [2023, 2024, 2025, 2026, 2027]);
});

test('holidayYearsForRange：跨度在上限内（10 年）返回结果', async () => {
  const { holidayYearsForRange } = await load();
  const years = holidayYearsForRange('2020-01-01', '2029-12-31'); // 10 年
  assert.ok(years !== null);
  assert.equal(years[0], 2019);
  assert.equal(years[years.length - 1], 2030);
});

test('holidayYearsForRange：跨度超上限返回 null（防 fan-out 滥用）', async () => {
  const { holidayYearsForRange } = await load();
  assert.equal(holidayYearsForRange('2020-01-01', '2030-12-31'), null); // 11 年
  assert.equal(holidayYearsForRange('0000-01-01', '9999-12-31'), null); // 极端
});

test('holidayYearsForRange：非法年份返回 null', async () => {
  const { holidayYearsForRange } = await load();
  assert.equal(holidayYearsForRange('foo-01-01', '2026-12-31'), null);
});

test('指数形年份不会进入循环（回归：y+1 在 2^53 以上等于 y）', async () => {
  const { holidayYearsForRange, resolveStatsRange } = await load();
  // 若回归，此调用将永不返回并挂死测试进程
  assert.equal(holidayYearsForRange('1e30', '1e30'), null);
  assert.equal(holidayYearsForRange('1E16', '1e16'), null);
  assert.equal(resolveStatsRange({ start: '1e30-01-01', end: '1e30-12-31' }), null);
});

test('start+end 分支只接受日历形状与窗口内的年份', async () => {
  const { resolveStatsRange } = await load();
  assert.equal(resolveStatsRange({ start: '2026-01-01', end: '2026-12-31' })?.start, '2026-01-01');
  assert.equal(resolveStatsRange({ start: 'not-a-date', end: '2026-12-31' }), null);
  assert.equal(resolveStatsRange({ start: '2026-01-01', end: '2026-1-01' }), null);
  assert.equal(resolveStatsRange({ start: '1999-01-01', end: '2000-01-01' }), null);
  assert.equal(resolveStatsRange({ start: '2100-01-01', end: '2101-01-01' }), null);
  // 跨度上限仍然生效（含两端共 11 年 → 拒绝；10 年 → 放行）
  assert.equal(resolveStatsRange({ start: '2026-01-01', end: '2036-01-01' }), null);
  assert.equal(resolveStatsRange({ start: '2026-01-01', end: '2035-12-31' })?.end, '2035-12-31');
});

test('month/year 分支拒绝窗口外的年份', async () => {
  const { resolveStatsRange } = await load();
  assert.equal(resolveStatsRange({ month: '1999-01' }), null);
  assert.equal(resolveStatsRange({ month: '2101-01' }), null);
  assert.equal(resolveStatsRange({ year: '1999' }), null);
  assert.equal(resolveStatsRange({ year: '2101' }), null);
  assert.equal(resolveStatsRange({ year: '2026' })?.start, '2026-01-01');
});
