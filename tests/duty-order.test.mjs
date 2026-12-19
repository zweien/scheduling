import test from 'node:test';
import assert from 'node:assert/strict';

const dutyOrderModulePath = new URL('../src/lib/duty-order.ts', import.meta.url).href;

async function loadDutyOrderModule() {
  return import(`${dutyOrderModulePath}?t=${Date.now()}-${Math.random()}`);
}

// 平常顺序与节日顺序刻意不同；赵六已停用
function createUsers() {
  return [
    { id: 1, name: '张三', sort_order: 1, holiday_sort_order: 3, is_active: true },
    { id: 2, name: '李四', sort_order: 2, holiday_sort_order: 1, is_active: true },
    { id: 3, name: '王五', sort_order: 3, holiday_sort_order: 2, is_active: true },
    { id: 4, name: '赵六', sort_order: 4, holiday_sort_order: 4, is_active: false },
  ];
}

test('order 只接受 normal 与 holiday', async () => {
  const { parseDutyOrderType } = await loadDutyOrderModule();

  assert.equal(parseDutyOrderType('normal'), 'normal');
  assert.equal(parseDutyOrderType('holiday'), 'holiday');
  assert.equal(parseDutyOrderType('weekend'), null);
  assert.equal(parseDutyOrderType(undefined), null);
});

test('按节日顺序排列时以 holiday_sort_order 为准，同序号依次看平常顺序与 id', async () => {
  const { sortUsersByDutyOrder } = await loadDutyOrderModule();
  const users = createUsers();

  assert.deepEqual(
    sortUsersByDutyOrder('normal', users).map(user => user.name),
    ['张三', '李四', '王五', '赵六']
  );
  assert.deepEqual(
    sortUsersByDutyOrder('holiday', users).map(user => user.name),
    ['李四', '王五', '张三', '赵六']
  );
});

test('节日顺序为空值时回退平常顺序', async () => {
  const { sortUsersByDutyOrder } = await loadDutyOrderModule();
  const users = [
    { id: 1, name: '张三', sort_order: 5, holiday_sort_order: null, is_active: true },
    { id: 2, name: '李四', sort_order: 1, holiday_sort_order: 3, is_active: true },
  ];

  assert.deepEqual(
    sortUsersByDutyOrder('holiday', users).map(user => user.name),
    ['李四', '张三']
  );
});

test('生效的轮转顺序只含在职值班员', async () => {
  const { getActiveUsersInDutyOrder } = await loadDutyOrderModule();

  assert.deepEqual(
    getActiveUsersInDutyOrder('holiday', createUsers()).map(user => user.id),
    [2, 3, 1]
  );
});

test('写入名单为在职名单在前、停用人员按原相对顺序沉底', async () => {
  const { resolveDutyOrderUserIds } = await loadDutyOrderModule();
  const users = createUsers();
  users.push({ id: 5, name: '孙七', sort_order: 5, holiday_sort_order: 1, is_active: false });

  assert.deepEqual(resolveDutyOrderUserIds('normal', users, [3, 1, 2]), [3, 1, 2, 4, 5]);
  assert.deepEqual(resolveDutyOrderUserIds('holiday', users, [3, 1, 2]), [3, 1, 2, 5, 4]);
});

test('名单恰好是在职人员全体时通过', async () => {
  const { validateDutyOrderUserIds } = await loadDutyOrderModule();

  assert.deepEqual(validateDutyOrderUserIds([3, 1, 2], createUsers()), { ok: true, userIds: [3, 1, 2] });
});

test('没有在职人员时允许空名单', async () => {
  const { validateDutyOrderUserIds } = await loadDutyOrderModule();
  const users = [{ id: 4, name: '赵六', sort_order: 4, holiday_sort_order: 4, is_active: false }];

  assert.deepEqual(validateDutyOrderUserIds([], users), { ok: true, userIds: [] });
});

test('userIds 不是数组时返回 400', async () => {
  const { validateDutyOrderUserIds } = await loadDutyOrderModule();

  for (const input of [undefined, null, '1,2,3', { id: 1 }]) {
    const result = validateDutyOrderUserIds(input, createUsers());
    assert.equal(result.ok, false);
    assert.equal(result.status, 400);
    assert.equal(result.code, 'INVALID_INPUT');
  }
});

test('userIds 含非整数时返回 400', async () => {
  const { validateDutyOrderUserIds } = await loadDutyOrderModule();

  for (const input of [[1, '2', 3], [1, 2.5, 3], [1, 0, 3], [1, null, 3], [1, true, 3]]) {
    const result = validateDutyOrderUserIds(input, createUsers());
    assert.equal(result.ok, false);
    assert.equal(result.status, 400);
    assert.equal(result.code, 'INVALID_INPUT');
  }
});

test('不存在的 ID 返回 404 并列出 ID', async () => {
  const { validateDutyOrderUserIds } = await loadDutyOrderModule();

  assert.deepEqual(validateDutyOrderUserIds([1, 2, 99], createUsers()), {
    ok: false,
    status: 404,
    code: 'NOT_FOUND',
    message: 'User not found: 99',
  });
});

test('重复 ID 返回 400 并点名人员', async () => {
  const { validateDutyOrderUserIds } = await loadDutyOrderModule();

  const result = validateDutyOrderUserIds([1, 2, 2, 3], createUsers());
  assert.equal(result.ok, false);
  assert.equal(result.status, 400);
  assert.equal(result.message, 'userIds must not contain duplicates: 李四(2)');
});

test('包含停用人员或漏掉在职人员时返回 400 并分别点名', async () => {
  const { validateDutyOrderUserIds } = await loadDutyOrderModule();

  const inactive = validateDutyOrderUserIds([1, 2, 3, 4], createUsers());
  assert.equal(inactive.ok, false);
  assert.equal(inactive.status, 400);
  assert.equal(inactive.message, 'userIds must list every active user exactly once; inactive: 赵六(4)');

  const missing = validateDutyOrderUserIds([1, 3], createUsers());
  assert.equal(missing.ok, false);
  assert.equal(missing.message, 'userIds must list every active user exactly once; missing: 李四(2)');

  const both = validateDutyOrderUserIds([1, 3, 4], createUsers());
  assert.equal(
    both.message,
    'userIds must list every active user exactly once; missing: 李四(2); inactive: 赵六(4)'
  );
});

test('有在职人员时空名单视为漏掉全体', async () => {
  const { validateDutyOrderUserIds } = await loadDutyOrderModule();

  const result = validateDutyOrderUserIds([], createUsers());
  assert.equal(result.ok, false);
  assert.equal(result.status, 400);
  assert.equal(result.message, 'userIds must list every active user exactly once; missing: 张三(1); 李四(2); 王五(3)');
});

test('日志名单用顿号连接姓名，空名单为空串', async () => {
  const { formatDutyOrderNames } = await loadDutyOrderModule();

  assert.equal(formatDutyOrderNames(createUsers().slice(0, 3)), '张三、李四、王五');
  assert.equal(formatDutyOrderNames([]), '');
});
