import path from 'path';
import { createHash } from 'crypto';
import Database from 'better-sqlite3';
import { expect, test } from 'playwright/test';
import { hashPassword } from '../src/lib/password';

const baseUrl = process.env.PLAYWRIGHT_BASE_URL || 'http://127.0.0.1:3000';
const adminUsername = process.env.PLAYWRIGHT_USERNAME || 'admin';
const userUsername = 'holiday_user';
// 接口用例不需要浏览器：token 直接写库，分别绑定管理员与普通账号
const adminToken = 'sch_11112222333344445555666677778888';
const userToken = 'sch_88887777666655554444333322221110';
// 用静态基线之外的年份，保证初始状态确定性（source=none）
const year = 2031;
const db = new Database(path.join(process.cwd(), 'data', 'scheduling.db'));

function hashApiToken(token: string) {
  return createHash('sha256').update(token).digest('hex');
}

function resetData() {
  db.prepare('DELETE FROM holiday_data WHERE year = ?').run(year);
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
  `).run(userUsername, '节假日普通用户', hashPassword('holiday-user-123'), 'user');
  const user = db.prepare('SELECT id FROM accounts WHERE username = ?').get(userUsername) as { id: number };

  const insertToken = db.prepare(`
    INSERT INTO api_tokens (name, token_hash, token_prefix, account_id)
    VALUES (?, ?, ?, ?)
  `);
  insertToken.run('holiday-admin-token', hashApiToken(adminToken), adminToken.slice(0, 10), admin.id);
  insertToken.run('holiday-user-token', hashApiToken(userToken), userToken.slice(0, 10), user.id);
}

function authHeaders(token: string) {
  return { Authorization: `Bearer ${token}` };
}

async function getYear(request: import('playwright/test').APIRequestContext, token = adminToken) {
  const response = await request.get(`${baseUrl}/api/holidays/${year}`, { headers: authHeaders(token) });
  return { status: response.status(), body: await response.json() };
}

async function putYear(request: import('playwright/test').APIRequestContext, token: string, data: unknown, path = `/api/holidays/${year}`) {
  const response = await request.put(`${baseUrl}${path}`, {
    headers: { ...authHeaders(token), 'Content-Type': 'application/json' },
    data: data as object,
  });
  return { status: response.status(), body: await response.json() };
}

async function deleteYear(request: import('playwright/test').APIRequestContext, token = adminToken) {
  const response = await request.delete(`${baseUrl}/api/holidays/${year}`, { headers: authHeaders(token) });
  return { status: response.status(), body: await response.json() };
}

const holidayCnBody = {
  days: [
    { name: '测试节', date: `${year}-01-01`, isOffDay: true },
    { name: '测试节', date: `${year}-01-02`, isOffDay: true },
    { name: '测试节', date: `${year}-01-08`, isOffDay: false },
  ],
};

test.beforeEach(() => {
  resetData();
});

test('缺少 Bearer Token 时返回 401', async ({ request }) => {
  const response = await request.get(`${baseUrl}/api/holidays/${year}`);
  expect(response.status()).toBe(401);
  await expect(response.json()).resolves.toMatchObject({ error: { code: 'UNAUTHORIZED' } });

  const put = await putYear(request, '', holidayCnBody);
  expect(put.status).toBe(401);
});

test('普通用户 token 可以查询，但不能推送或删除', async ({ request }) => {
  const read = await getYear(request, userToken);
  expect(read.status).toBe(200);
  expect(read.body).toMatchObject({ year, source: 'none', count: 0, days: [] });

  const put = await putYear(request, userToken, holidayCnBody);
  expect(put.status).toBe(403);
  expect(put.body).toMatchObject({ error: { code: 'FORBIDDEN' } });

  const del = await deleteYear(request, userToken);
  expect(del.status).toBe(403);
});

test('静态基线年份 GET 返回 static 来源（2027）', async ({ request }) => {
  const response = await request.get(`${baseUrl}/api/holidays/2027`, { headers: authHeaders(adminToken) });
  const body = await response.json();
  expect(response.status()).toBe(200);
  expect(body).toMatchObject({ year: 2027, source: 'static' });
  expect(body.days.some((day: { date: string; isWorkday?: boolean }) => day.date === '2027-01-01' && !day.isWorkday)).toBe(true);
  expect(body.days.some((day: { date: string; isWorkday?: boolean }) => day.date === '2027-01-31' && day.isWorkday)).toBe(true);
});

test('管理员 PUT 推送整年数据后 GET 返回 override，数据落库持久化', async ({ request }) => {
  const put = await putYear(request, adminToken, holidayCnBody);
  expect(put.status).toBe(200);
  expect(put.body).toEqual({ year, source: 'push', count: 3 });

  const read = await getYear(request);
  expect(read.body).toMatchObject({ year, source: 'override', count: 3 });
  expect(read.body.days).toEqual([
    { name: '测试节', date: `${year}-01-01` },
    { name: '测试节', date: `${year}-01-02` },
    { name: '测试节', date: `${year}-01-08`, isWorkday: true },
  ]);

  const row = db.prepare('SELECT days, source FROM holiday_data WHERE year = ?').get(year) as { days: string; source: string };
  expect(row.source).toBe('push');
  expect(JSON.parse(row.days)).toHaveLength(3);
});

test('PUT 接受 holiday-cn 原生 JSON 并写入业务日志', async ({ request }) => {
  const put = await putYear(request, adminToken, holidayCnBody);
  expect(put.status).toBe(200);

  const log = db.prepare(`
    SELECT target, old_value, new_value, operator_username, source
    FROM logs WHERE action = 'update_holidays'
    ORDER BY id DESC LIMIT 1
  `).get() as { target: string; old_value: string; new_value: string; operator_username: string; source: string };
  expect(log).toMatchObject({
    target: `法定节假日 ${year} 年`,
    old_value: '（无）',
    operator_username: 'token:holiday-admin-token',
    source: 'api',
  });
  expect(log.new_value).toContain('3 天');
});

test('PUT 年份不匹配、格式非法时返回 400 且不落库', async ({ request }) => {
  const mismatched = await putYear(request, adminToken, {
    days: [{ name: '测试节', date: '2032-01-01', isOffDay: true }],
  });
  expect(mismatched.status).toBe(400);
  expect(mismatched.body.error.code).toBe('INVALID_INPUT');
  expect(mismatched.body.error.message).toContain('outside');

  const noDays = await putYear(request, adminToken, { days: 'garbage' });
  expect(noDays.status).toBe(400);
  expect(noDays.body.error.code).toBe('INVALID_INPUT');

  const notJson = await request.put(`${baseUrl}/api/holidays/${year}`, {
    headers: authHeaders(adminToken),
    data: 'not json',
  });
  expect(notJson.status()).toBe(400);

  const row = db.prepare('SELECT year FROM holiday_data WHERE year = ?').get(year);
  expect(row).toBeUndefined();
});

test('年份路径非法时返回 400', async ({ request }) => {
  const response = await request.get(`${baseUrl}/api/holidays/20x7`, { headers: authHeaders(adminToken) });
  expect(response.status()).toBe(400);
  expect((await response.json()).error.code).toBe('INVALID_INPUT');
});

test('DELETE 清除持久化数据，GET 回落为 none 并记录日志', async ({ request }) => {
  await putYear(request, adminToken, holidayCnBody);

  const del = await deleteYear(request);
  expect(del.status).toBe(200);
  expect(del.body).toEqual({ year, removed: true, source: 'none' });

  const read = await getYear(request);
  expect(read.body).toMatchObject({ year, source: 'none', count: 0 });

  const log = db.prepare(`
    SELECT target, new_value FROM logs WHERE action = 'update_holidays'
    ORDER BY id DESC LIMIT 1
  `).get() as { target: string; new_value: string };
  expect(log.target).toBe(`法定节假日 ${year} 年`);
  expect(log.new_value).toContain('已清除');
});

test('DELETE 不存在的年份返回 removed=false', async ({ request }) => {
  const del = await deleteYear(request);
  expect(del.status).toBe(200);
  expect(del.body).toEqual({ year, removed: false, source: 'none' });
});
