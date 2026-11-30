import test from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';

const autoScheduleModulePath = new URL('../src/lib/auto-schedule.ts', import.meta.url).href;
const migrationsModulePath = new URL('../src/lib/db/migrations.ts', import.meta.url).href;

async function loadAutoScheduleModule() {
  return import(`${autoScheduleModulePath}?t=${Date.now()}-${Math.random()}`);
}

async function loadMigrationsModule() {
  return import(`${migrationsModulePath}?t=${Date.now()}-${Math.random()}`);
}

function createDependencies(overrides = {}) {
  const users = [
    { id: 1, name: '张三', sort_order: 1, is_active: true },
    { id: 2, name: '李四', sort_order: 2, is_active: true },
    { id: 3, name: '王五', sort_order: 3, is_active: true },
  ];
  // 节日顺序刻意与平常顺序不同，证明两条轮转线互不影响
  const holidayUsers = [
    { id: 2, name: '李四', holiday_sort_order: 1, is_active: true },
    { id: 3, name: '王五', holiday_sort_order: 2, is_active: true },
    { id: 1, name: '张三', holiday_sort_order: 3, is_active: true },
  ];
  const schedules = new Map();
  const writes = [];

  return {
    getActiveUsers() {
      return users;
    },
    getActiveUsersByHolidayOrder() {
      return holidayUsers;
    },
    getSchedulesByDateRange(startDate, endDate) {
      return [...schedules.values()]
        .filter(schedule => schedule.date >= startDate && schedule.date <= endDate)
        .sort((left, right) => left.date.localeCompare(right.date));
    },
    setSchedule(date, userId, isManual) {
      const user = users.find(item => item.id === userId);
      writes.push({ date, userId, isManual });
      schedules.set(date, { date, user_id: userId, user });
    },
    schedules,
    writes,
    users,
    holidayUsers,
    ...overrides,
  };
}

test('勾选的法定节日按节日顺序轮转，未勾选节日不排且不消耗平常轮转位', async () => {
  const { generateScheduleFromDate } = await loadAutoScheduleModule();
  const deps = createDependencies({
    isStatutoryHoliday(date) {
      return date === '2026-03-18' || date === '2026-03-20';
    },
  });

  const result = generateScheduleFromDate('2026-03-17', 5, 'from_first', deps, {
    holidayDutyDates: ['2026-03-18'],
  });

  assert.deepEqual(deps.writes.map(write => `${write.date}:${write.userId}`), [
    '2026-03-17:1', // 平常顺序第 1 位
    '2026-03-18:2', // 勾选节日 → 节日顺序第 1 位（李四）
    '2026-03-19:2', // 平常顺序继续：李四
    // 2026-03-20 未勾选 → 不写入、不消耗任何轮转位
    '2026-03-21:3', // 平常顺序继续：王五
  ]);
  assert.equal(result.holidayDays, 1);
  assert.equal(result.assigned.find(item => item.date === '2026-03-20'), undefined);
});

test('勾选结果中的非法定节日日期会被忽略，按平常日排班', async () => {
  const { generateScheduleFromDate } = await loadAutoScheduleModule();
  const deps = createDependencies({
    isStatutoryHoliday(date) {
      return date === '2026-03-18';
    },
  });

  generateScheduleFromDate('2026-03-17', 3, 'from_first', deps, {
    holidayDutyDates: ['2026-03-18', '2026-03-19'], // 03-19 不是法定节日
  });

  assert.deepEqual(deps.writes.map(write => `${write.date}:${write.userId}`), [
    '2026-03-17:1', // 平常
    '2026-03-18:2', // 节日顺序第 1 位
    '2026-03-19:2', // 平常（勾选被忽略）
  ]);
});

test('continue 模式两条轮转线各自接力', async () => {
  const { generateScheduleFromDate } = await loadAutoScheduleModule();
  const deps = createDependencies({
    isStatutoryHoliday(date) {
      return date === '2026-03-12' || date === '2026-03-16';
    },
  });

  // 起始日之前：03-10 是平常日（王五），03-12 是法定节日（张三）
  deps.schedules.set('2026-03-10', { date: '2026-03-10', user_id: 3 });
  deps.schedules.set('2026-03-12', { date: '2026-03-12', user_id: 1 });

  generateScheduleFromDate('2026-03-16', 2, 'continue', deps, {
    holidayDutyDates: ['2026-03-16'],
  });

  // 平常线：王五(3) 的下一位是张三(1)；节日线：节日顺序中张三的下一位是李四(2)
  assert.deepEqual(deps.writes.map(write => `${write.date}:${write.userId}`), [
    '2026-03-16:2',
    '2026-03-17:1',
  ]);
});

test('未注入节日顺序列表时回退平常顺序', async () => {
  const { generateScheduleFromDate } = await loadAutoScheduleModule();
  const deps = createDependencies({
    isStatutoryHoliday(date) {
      return date === '2026-03-18';
    },
  });
  delete deps.getActiveUsersByHolidayOrder;
  Object.defineProperty(deps, 'getActiveUsersByHolidayOrder', { value: undefined });

  generateScheduleFromDate('2026-03-17', 3, 'from_first', deps, {
    holidayDutyDates: ['2026-03-18'],
  });

  assert.deepEqual(deps.writes.map(write => `${write.date}:${write.userId}`), [
    '2026-03-17:1', // 平常顺序
    '2026-03-18:1', // 节日回退到平常顺序：张三
    '2026-03-19:2', // 平常顺序
  ]);
});

test('013 迁移为存量人员回填节日顺序（初始等于平常顺序）', async () => {
  const { applyMigrations } = await loadMigrationsModule();
  const database = new Database(':memory:');

  // 模拟 012 之前的旧库：users 表只有基础列 + 资料列
  database.exec(`
    CREATE TABLE users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      sort_order INTEGER NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
    INSERT INTO users (name, sort_order) VALUES ('张三', 3), ('李四', 1), ('王五', 2);
  `);

  applyMigrations(database);

  const rows = database
    .prepare('SELECT name, sort_order, holiday_sort_order FROM users ORDER BY name')
    .all();

  assert.deepEqual(rows, [
    { name: '张三', sort_order: 3, holiday_sort_order: 3 },
    { name: '李四', sort_order: 1, holiday_sort_order: 1 },
    { name: '王五', sort_order: 2, holiday_sort_order: 2 },
  ]);
});
