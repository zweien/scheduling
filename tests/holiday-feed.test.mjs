import test from 'node:test';
import assert from 'node:assert/strict';

const modulePath = new URL('../src/lib/holidays.ts', import.meta.url).href;
const load = () => import(`${modulePath}?t=${Date.now()}-${Math.random()}`);

test('isOffDay=true 解析为法定节假日（不带 isWorkday）', async () => {
  const { parseHolidayCnDays } = await load();
  const r = parseHolidayCnDays([{ name: '元旦', date: '2026-01-01', isOffDay: true }]);
  assert.deepEqual(r, [{ name: '元旦', date: '2026-01-01' }]);
});

test('isOffDay=false 解析为调休补班（isWorkday=true）', async () => {
  const { parseHolidayCnDays } = await load();
  const r = parseHolidayCnDays([{ name: '元旦', date: '2026-01-04', isOffDay: false }]);
  assert.deepEqual(r, [{ name: '元旦', date: '2026-01-04', isWorkday: true }]);
});

test('跳过字段缺失或日期格式错误的条目', async () => {
  const { parseHolidayCnDays } = await load();
  const r = parseHolidayCnDays([
    { name: '元旦', date: '2026-01-01', isOffDay: true },
    { name: '坏日期', date: 'not-a-date', isOffDay: true },
    { name: '缺isOffDay', date: '2026-01-02' },
    { date: '2026-01-03', isOffDay: true },
    'garbage',
    null,
  ]);
  assert.deepEqual(r, [{ name: '元旦', date: '2026-01-01' }]);
});

test('真实 holiday-cn 2026 片段：元旦假期 + 补班解析正确', async () => {
  const { parseHolidayCnDays } = await load();
  const r = parseHolidayCnDays([
    { name: '元旦', date: '2026-01-01', isOffDay: true },
    { name: '元旦', date: '2026-01-02', isOffDay: true },
    { name: '元旦', date: '2026-01-03', isOffDay: true },
    { name: '元旦', date: '2026-01-04', isOffDay: false },
  ]);
  assert.equal(r.length, 4);
  assert.equal(r[0].isWorkday, undefined); // 假期
  assert.equal(r[3].isWorkday, true);      // 补班
});

test('静态基线包含 2027 年：34 天（含 5 个补班日），元日/春节判定正确', async () => {
  const { getHolidayDaysForYear, isHoliday, isAdjustedWorkday } = await load();
  const { source, days } = getHolidayDaysForYear(2027);
  assert.equal(source, 'static');
  assert.equal(days.length, 34);
  assert.equal(days.filter(day => day.isWorkday).length, 5);
  assert.equal(isHoliday('2027-01-01'), true);        // 元旦
  assert.equal(isHoliday('2027-02-05'), true);        // 春节除夕
  assert.equal(isHoliday('2027-02-13'), true);        // 春节末尾
  assert.equal(isAdjustedWorkday('2027-01-31'), true); // 春节补班
  assert.equal(isHoliday('2027-01-31'), false);        // 补班日不是假期
  assert.equal(isHoliday('2027-03-10'), false);        // 平常日
});

test('applyHolidayDays 推送后 source=override，且不影响其他年份', async () => {
  const { applyHolidayDays, getHolidayDaysForYear } = await load();
  applyHolidayDays(2027, [{ name: '测试节', date: '2027-06-01' }], 'push');
  const r2027 = getHolidayDaysForYear(2027);
  assert.equal(r2027.source, 'override');
  assert.deepEqual(r2027.days, [{ name: '测试节', date: '2027-06-01' }]);
  const r2026 = getHolidayDaysForYear(2026);
  assert.equal(r2026.source, 'static'); // 其他年份不受影响
});

test('applyHolidayDays 二次覆盖同一年只保留最新数据', async () => {
  const { applyHolidayDays, getHolidayDaysForYear } = await load();
  applyHolidayDays(2027, [{ name: '旧节', date: '2027-06-01' }], 'push');
  applyHolidayDays(2027, [{ name: '新节', date: '2027-06-02' }], 'fetch');
  const r = getHolidayDaysForYear(2027);
  assert.deepEqual(r.days, [{ name: '新节', date: '2027-06-02' }]);
  assert.equal(r.source, 'fetched');
});

test('clearDynamicHolidayYear 清除后回退静态基线，动态条目不残留', async () => {
  const { applyHolidayDays, clearDynamicHolidayYear, getHolidayDaysForYear } = await load();
  applyHolidayDays(2027, [{ name: '测试节', date: '2027-06-01' }], 'push');
  clearDynamicHolidayYear(2027);
  const r = getHolidayDaysForYear(2027);
  assert.equal(r.source, 'static');
  assert.ok(r.days.some(day => day.date === '2027-01-01'));
  assert.ok(!r.days.some(day => day.date === '2027-06-01'));
});

test('动态数据按日期覆盖静态基线的判定（isHoliday / isAdjustedWorkday / getHolidayName）', async () => {
  const { applyHolidayDays, isHoliday, isAdjustedWorkday, getHolidayName } = await load();
  // 静态基线里 2027-05-08 是劳动节补班日，推送数据把它改成假期
  applyHolidayDays(2027, [{ name: '劳动节', date: '2027-05-08' }], 'push');
  assert.equal(isHoliday('2027-05-08'), true);
  assert.equal(isAdjustedWorkday('2027-05-08'), false);
  assert.equal(getHolidayName('2027-05-08'), '劳动节');
});

test('无数据年份返回 source=none', async () => {
  const { getHolidayDaysForYear } = await load();
  const r = getHolidayDaysForYear(2099);
  assert.equal(r.source, 'none');
  assert.deepEqual(r.days, []);
});
