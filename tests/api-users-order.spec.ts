import path from 'path';
import { createHash } from 'crypto';
import Database from 'better-sqlite3';
import { expect, test } from 'playwright/test';
import type { APIRequestContext } from 'playwright/test';
import { hashPassword } from '../src/lib/password';

const baseUrl = process.env.PLAYWRIGHT_BASE_URL || 'http://127.0.0.1:3000';
const adminUsername = process.env.PLAYWRIGHT_USERNAME || 'admin';
const userUsername = 'order_user';
// 接口用例不需要浏览器：token 直接写库，分别绑定管理员与普通账号
const adminToken = 'sch_0123456789abcdef0123456789abcdef01';
const userToken = 'sch_fedcba9876543210fedcba9876543210fe';
const db = new Database(path.join(process.cwd(), 'data', 'scheduling.db'));

interface ApiUser {
  id: number;
  name: string;
  isActive: boolean;
  sortOrder: number;
  holidaySortOrder: number;
}

function hashApiToken(token: string) {
  return createHash('sha256').update(token).digest('hex');
}

function resetData() {
  db.prepare('DELETE FROM schedules').run();
  db.prepare('DELETE FROM users').run();
  db.prepare('DELETE FROM logs').run();
  db.prepare('DELETE FROM api_tokens').run();

  const admin = db.prepare('SELECT id FROM accounts WHERE username = ?').get(adminUsername) as { id: number } | undefined;
  if (!admin) {
    throw new Error(`缺少管理员账号 ${adminUsername}，请先启动服务完成数据库初始化`);
  }

  db.prepare('DELETE FROM accounts WHERE username = ?').run(userUsername);
  db.prepare(`
    INSERT INTO accounts (username, display_name, password_hash, role, is_active)
    VALUES (?, ?, ?, ?, 1)
  `).run(userUsername, '调序普通用户', hashPassword('order-user-123'), 'user');
  const user = db.prepare('SELECT id FROM accounts WHERE username = ?').get(userUsername) as { id: number };

  const insertToken = db.prepare(`
    INSERT INTO api_tokens (name, token_hash, token_prefix, account_id)
    VALUES (?, ?, ?, ?)
  `);
  insertToken.run('order-admin-token', hashApiToken(adminToken), adminToken.slice(0, 10), admin.id);
  insertToken.run('order-user-token', hashApiToken(userToken), userToken.slice(0, 10), user.id);

  // 平常顺序与节日顺序刻意不同；赵六已停用
  const insertUser = db.prepare(`
    INSERT INTO users (id, name, sort_order, holiday_sort_order, is_active)
    VALUES (?, ?, ?, ?, ?)
  `);
  insertUser.run(1, '张三', 1, 3, 1);
  insertUser.run(2, '李四', 2, 1, 1);
  insertUser.run(3, '王五', 3, 2, 1);
  insertUser.run(4, '赵六', 4, 4, 0);
}

function authHeaders(token: string) {
  return { Authorization: `Bearer ${token}` };
}

async function patchOrder(request: APIRequestContext, token: string, data: unknown) {
  const response = await request.patch(`${baseUrl}/api/users/order`, {
    headers: { ...authHeaders(token), 'Content-Type': 'application/json' },
    data: data as object,
  });

  return { status: response.status(), body: await response.json() };
}

async function getUsers(request: APIRequestContext): Promise<ApiUser[]> {
  const response = await request.get(`${baseUrl}/api/users`, { headers: authHeaders(adminToken) });
  return response.json() as Promise<ApiUser[]>;
}

/** 当前生效的节日顺序（仅在职值班员） */
async function getHolidayOrder(request: APIRequestContext) {
  const users = await getUsers(request);
  return users
    .filter(user => user.isActive)
    .sort((left, right) => left.holidaySortOrder - right.holidaySortOrder)
    .map(user => user.name);
}

function countReorderLogs() {
  const row = db.prepare("SELECT COUNT(*) as count FROM logs WHERE action = 'reorder_users'").get() as { count: number };
  return row.count;
}

test.beforeEach(() => {
  resetData();
});

test('缺少 Bearer Token 时返回 401', async ({ request }) => {
  const response = await request.patch(`${baseUrl}/api/users/order`, {
    data: { order: 'holiday', userIds: [3, 1, 2] },
  });

  expect(response.status()).toBe(401);
  await expect(response.json()).resolves.toMatchObject({
    error: {
      code: 'UNAUTHORIZED',
    },
  });
});

test('普通用户 Bearer Token 可以读取顺序，但不能调整', async ({ request }) => {
  const readable = await request.get(`${baseUrl}/api/users`, { headers: authHeaders(userToken) });
  expect(readable.status()).toBe(200);

  const result = await patchOrder(request, userToken, { order: 'holiday', userIds: [3, 1, 2] });
  expect(result.status).toBe(403);
  expect(result.body).toMatchObject({
    error: {
      code: 'FORBIDDEN',
    },
  });
  expect(await getHolidayOrder(request)).toEqual(['李四', '王五', '张三']);
});

test('查询人员返回两条顺序的排序字段，数组按平常顺序', async ({ request }) => {
  await expect(getUsers(request)).resolves.toEqual([
    { id: 1, name: '张三', isActive: true, sortOrder: 1, holidaySortOrder: 3 },
    { id: 2, name: '李四', isActive: true, sortOrder: 2, holidaySortOrder: 1 },
    { id: 3, name: '王五', isActive: true, sortOrder: 3, holidaySortOrder: 2 },
    { id: 4, name: '赵六', isActive: false, sortOrder: 4, holidaySortOrder: 4 },
  ]);
});

test('管理员可以整体覆盖节日顺序，平常顺序不受影响', async ({ request }) => {
  const result = await patchOrder(request, adminToken, { order: 'holiday', userIds: [3, 1, 2] });

  expect(result.status).toBe(200);
  expect(result.body).toEqual({
    order: 'holiday',
    users: [{ id: 3, name: '王五' }, { id: 1, name: '张三' }, { id: 2, name: '李四' }],
  });

  const users = await getUsers(request);
  // 节日顺序重排为 1..N：王五、张三、李四，停用的赵六排在最后
  expect(users.map(user => [user.id, user.holidaySortOrder])).toEqual([[1, 2], [2, 3], [3, 1], [4, 4]]);
  expect(users.map(user => [user.id, user.sortOrder])).toEqual([[1, 1], [2, 2], [3, 3], [4, 4]]);
});

test('管理员可以整体覆盖平常顺序，节日顺序不受影响', async ({ request }) => {
  const result = await patchOrder(request, adminToken, { order: 'normal', userIds: [2, 3, 1] });

  expect(result.status).toBe(200);
  expect(result.body).toEqual({
    order: 'normal',
    users: [{ id: 2, name: '李四' }, { id: 3, name: '王五' }, { id: 1, name: '张三' }],
  });

  const users = await getUsers(request);
  expect(users.map(user => user.id)).toEqual([2, 3, 1, 4]);
  expect(users.map(user => user.holidaySortOrder)).toEqual([1, 2, 3, 4]);
});

test('名单不全、重复或包含停用人员时返回 400，顺序不变', async ({ request }) => {
  const missing = await patchOrder(request, adminToken, { order: 'holiday', userIds: [3, 1] });
  expect(missing.status).toBe(400);
  expect(missing.body).toMatchObject({
    error: {
      code: 'INVALID_INPUT',
      message: 'userIds must list every active user exactly once; missing: 李四(2)',
    },
  });

  const duplicated = await patchOrder(request, adminToken, { order: 'holiday', userIds: [3, 1, 2, 2] });
  expect(duplicated.status).toBe(400);
  expect(duplicated.body.error.message).toBe('userIds must not contain duplicates: 李四(2)');

  const inactive = await patchOrder(request, adminToken, { order: 'normal', userIds: [1, 2, 3, 4] });
  expect(inactive.status).toBe(400);
  expect(inactive.body.error.message).toBe('userIds must list every active user exactly once; inactive: 赵六(4)');

  const notArray = await patchOrder(request, adminToken, { order: 'normal', userIds: '1,2,3' });
  expect(notArray.status).toBe(400);
  expect(notArray.body.error.message).toBe('userIds is required and must be an array');

  expect(await getHolidayOrder(request)).toEqual(['李四', '王五', '张三']);
});

test('不存在的 ID 返回 404', async ({ request }) => {
  const result = await patchOrder(request, adminToken, { order: 'holiday', userIds: [3, 1, 99] });

  expect(result.status).toBe(404);
  expect(result.body).toMatchObject({
    error: {
      code: 'NOT_FOUND',
      message: 'User not found: 99',
    },
  });
});

test('order 缺失或非法、请求体不是 JSON 时返回 400', async ({ request }) => {
  const missing = await patchOrder(request, adminToken, { userIds: [3, 1, 2] });
  expect(missing.status).toBe(400);
  expect(missing.body.error.message).toBe('order must be "normal" or "holiday"');

  const invalid = await patchOrder(request, adminToken, { order: 'weekend', userIds: [3, 1, 2] });
  expect(invalid.status).toBe(400);
  expect(invalid.body.error.code).toBe('INVALID_INPUT');

  const malformed = await request.patch(`${baseUrl}/api/users/order`, {
    headers: authHeaders(adminToken),
    data: 'not json',
  });
  expect(malformed.status()).toBe(400);
  expect((await malformed.json()).error.code).toBe('INVALID_INPUT');
});

test('名单与当前顺序相同时返回 200 且不新增业务日志', async ({ request }) => {
  expect(countReorderLogs()).toBe(0);

  const result = await patchOrder(request, adminToken, { order: 'holiday', userIds: [2, 3, 1] });

  expect(result.status).toBe(200);
  expect(result.body.users.map((user: { id: number }) => user.id)).toEqual([2, 3, 1]);
  expect(countReorderLogs()).toBe(0);
});

test('调序成功后写入含前后名单的业务日志与请求日志', async ({ request }) => {
  const result = await patchOrder(request, adminToken, { order: 'holiday', userIds: [3, 1, 2] });
  expect(result.status).toBe(200);

  const log = db.prepare(`
    SELECT target, old_value, new_value, operator_username, operator_role, source
    FROM logs
    WHERE action = 'reorder_users'
    ORDER BY id DESC
    LIMIT 1
  `).get() as {
    target: string;
    old_value: string | null;
    new_value: string | null;
    operator_username: string | null;
    operator_role: string | null;
    source: string | null;
  };

  expect(log).toMatchObject({
    target: '值班员节日顺序',
    old_value: '李四、王五、张三',
    new_value: '王五、张三、李四',
    operator_username: 'token:order-admin-token',
    operator_role: 'admin',
    source: 'api',
  });

  const requestLog = db.prepare(`
    SELECT target, new_value, operator_username
    FROM logs
    WHERE action = 'api_request'
    ORDER BY id DESC
    LIMIT 1
  `).get() as {
    target: string;
    new_value: string | null;
    operator_username: string | null;
  };

  expect(requestLog).toMatchObject({
    target: 'PATCH /api/users/order 200',
    new_value: 'OK',
    operator_username: 'token:order-admin-token',
  });
});

test('调序失败的请求同样写入 api_request 日志', async ({ request }) => {
  const result = await patchOrder(request, userToken, { order: 'holiday', userIds: [3, 1, 2] });
  expect(result.status).toBe(403);

  const requestLog = db.prepare(`
    SELECT target, new_value, operator_role
    FROM logs
    WHERE action = 'api_request'
    ORDER BY id DESC
    LIMIT 1
  `).get() as {
    target: string;
    new_value: string | null;
    operator_role: string | null;
  };

  expect(requestLog).toMatchObject({
    target: 'PATCH /api/users/order 403',
    new_value: 'FORBIDDEN',
    operator_role: 'user',
  });
});
