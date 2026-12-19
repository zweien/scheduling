import path from 'path';
import Database from 'better-sqlite3';
import { expect, test } from '@playwright/test';

const baseUrl = process.env.PLAYWRIGHT_BASE_URL || 'http://127.0.0.1:3000';
const username = process.env.PLAYWRIGHT_USERNAME || 'admin';
const password = process.env.PLAYWRIGHT_PASSWORD || '123456';
const db = new Database(path.join(process.cwd(), 'data', 'scheduling.db'));

function addColumnIfMissing(tableName: string, columnName: string, definition: string) {
  const columns = db.prepare(`PRAGMA table_info(${tableName})`).all() as Array<{ name: string }>;
  if (columns.some(column => column.name === columnName)) {
    return;
  }

  db.exec(`ALTER TABLE ${tableName} ADD COLUMN ${columnName} ${definition}`);
}

function ensureUsersSchema() {
  addColumnIfMissing('users', 'is_active', 'INTEGER DEFAULT 1');
  addColumnIfMissing('users', 'organization', "TEXT NOT NULL DEFAULT 'W'");
  addColumnIfMissing('users', 'category', "TEXT NOT NULL DEFAULT 'W'");
  addColumnIfMissing('users', 'notes', "TEXT DEFAULT ''");
}

function seedUsers() {
  ensureUsersSchema();
  db.prepare('DELETE FROM schedules').run();
  db.prepare('DELETE FROM users').run();
  db.prepare('DELETE FROM logs').run();

  const insertUser = db.prepare(`
    INSERT INTO users (id, name, sort_order, holiday_sort_order, is_active, organization, category, notes)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);
  // 节日顺序与平常顺序刻意不同：李四、张三、王五
  insertUser.run(1, '张三', 1, 2, 1, 'W', 'J', '一组');
  insertUser.run(2, '李四', 2, 1, 1, 'X', 'W', '二组');
  insertUser.run(3, '王五', 3, 3, 0, 'Z', 'J', '后备');
}

async function login(page: import('@playwright/test').Page) {
  await page.goto(baseUrl);
  await page.getByLabel('用户名').fill(username);
  await page.getByLabel('登录密码').fill(password);
  await page.getByRole('button', { name: '登录系统' }).click();
  await page.waitForURL('**/dashboard');
}

// 两个页签都是原生 HTML5 拖拽：合成 dragstart / drop 事件比模拟鼠标拖动稳定
async function dragOnto(page: import('@playwright/test').Page, sourceTestId: string, targetTestId: string) {
  // 名单由 Server Action 异步加载，先等两端的卡片渲染出来
  await expect(page.getByTestId(sourceTestId)).toBeVisible();
  await expect(page.getByTestId(targetTestId)).toBeVisible();

  await page.evaluate(([sourceId, targetId]) => {
    const source = document.querySelector(`[data-testid="${sourceId}"]`);
    const target = document.querySelector(`[data-testid="${targetId}"]`);
    if (!(source instanceof HTMLElement) || !(target instanceof HTMLElement)) {
      throw new Error(`找不到拖拽元素：${sourceId} / ${targetId}`);
    }

    const dataTransfer = new DataTransfer();
    source.dispatchEvent(new DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer }));
    target.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer }));
    source.dispatchEvent(new DragEvent('dragend', { bubbles: true, cancelable: true, dataTransfer }));
  }, [sourceTestId, targetTestId] as const);
}

function latestReorderLog() {
  return db.prepare(`
    SELECT target, old_value, new_value, operator_username, source
    FROM logs
    WHERE action = 'reorder_users'
    ORDER BY id DESC
    LIMIT 1
  `).get() as {
    target: string;
    old_value: string | null;
    new_value: string | null;
    operator_username: string | null;
    source: string | null;
  };
}

test.beforeEach(() => {
  seedUsers();
});

test('管理员可进入值班人员页面并按条件筛选检索', async ({ page }) => {
  await login(page);

  const header = page.locator('header');
  await expect(header.getByRole('link', { name: '值班人员', exact: true })).toBeVisible();
  await expect(header.getByRole('link', { name: '账号管理', exact: true })).toBeVisible();

  await page.goto(`${baseUrl}/dashboard/users`);
  await expect(page.getByRole('heading', { name: '值班人员管理' })).toBeVisible();

  await page.locator('#duty-user-organization').selectOption('X');
  await expect(page.getByText('李四')).toBeVisible();
  await expect(page.getByText('张三')).toHaveCount(0);

  await page.locator('#duty-user-organization').selectOption('');
  await page.locator('#duty-user-category').selectOption('J');
  await expect(page.getByText('张三')).toBeVisible();
  await expect(page.getByText('王五')).toBeVisible();
  await expect(page.getByText('李四')).toHaveCount(0);

  await page.locator('#duty-user-category').selectOption('');
  await page.getByPlaceholder('搜索姓名或备注').fill('后备');
  await expect(page.getByText('王五')).toBeVisible();
  await expect(page.getByText('张三')).toHaveCount(0);
});

test('管理员可全选并批量删除值班人员，筛选变化会清空已选项', async ({ page }) => {
  await login(page);
  await page.goto(`${baseUrl}/dashboard/users`);

  const selectAllButton = page.getByRole('button', { name: '全选当前列表' });
  const batchDeleteButton = page.getByRole('button', { name: '删除选中人员' });
  await expect(batchDeleteButton).toBeDisabled();

  await selectAllButton.click();
  await expect(batchDeleteButton).toBeEnabled();
  await expect(batchDeleteButton).toContainText('删除选中人员 (3)');

  await page.locator('#duty-user-organization').selectOption('X');
  await expect(batchDeleteButton).toBeDisabled();
  await expect(batchDeleteButton).toContainText('删除选中人员');

  await selectAllButton.click();
  await expect(batchDeleteButton).toContainText('删除选中人员 (1)');

  let confirmMessage = '';
  page.on('dialog', async dialog => {
    confirmMessage = dialog.message();
    await dialog.accept();
  });

  await batchDeleteButton.click();

  expect(confirmMessage).toContain('确认删除选中的 1 名值班人员吗？');
  await expect(page.getByText('李四')).toHaveCount(0);

  const deletedUser = db.prepare('SELECT COUNT(*) AS count FROM users WHERE name = ?')
    .get('李四') as { count: number };
  expect(deletedUser.count).toBe(0);
});

test('管理员在已选状态下停用当前筛选用户后，选中状态会自动清空', async ({ page }) => {
  await login(page);
  await page.goto(`${baseUrl}/dashboard/users`);

  await page.locator('#duty-user-status').selectOption('active');

  const zhangsanCard = page.locator('section.space-y-3 > div').filter({
    has: page.getByText('张三', { exact: true }),
  }).first();

  await zhangsanCard.getByLabel('选择值班人员 张三').check();
  await expect(page.getByText('已选中 1 人')).toBeVisible();

  await zhangsanCard.getByRole('button', { name: '停用' }).click();

  await expect(page.getByText('张三', { exact: true })).toHaveCount(0);
  await expect(page.getByText('已选中 0 人')).toBeVisible();
  await expect(page.locator('input[type="checkbox"]:checked')).toHaveCount(0);
  await expect(page.getByRole('button', { name: '删除选中人员' })).toBeDisabled();
});

test('管理员在默认状态下可看到排序手柄与当前顺序', async ({ page }) => {
  await login(page);
  await page.goto(`${baseUrl}/dashboard/users`);

  await expect(page.getByRole('button', { name: '拖拽排序 张三' })).toBeVisible();
  await expect(page.getByRole('button', { name: '拖拽排序 李四' })).toBeVisible();
  await expect(page.getByRole('button', { name: '拖拽排序 王五' })).toBeVisible();

  const cards = page.locator('[data-testid="duty-user-card-name"]');
  await expect(cards.nth(0)).toHaveText('张三');
  await expect(cards.nth(1)).toHaveText('李四');
  await expect(cards.nth(2)).toHaveText('王五');
});

test('管理员筛选值班人员后会禁用排序并显示提示', async ({ page }) => {
  await login(page);
  await page.goto(`${baseUrl}/dashboard/users`);

  await page.getByPlaceholder('搜索姓名或备注').fill('张');

  await expect(page.getByText('请清空筛选条件后再调整顺序')).toBeVisible();
  await expect(page.getByRole('button', { name: '拖拽排序 张三' })).toHaveCount(0);
});

test('管理员拖拽平常顺序后保存，并在日志中记录前后名单', async ({ page }) => {
  await login(page);
  await page.goto(`${baseUrl}/dashboard/users`);

  // 把李四拖到张三前面
  await dragOnto(page, 'duty-user-card-2', 'duty-user-card-1');

  await expect
    .poll(() => db.prepare('SELECT sort_order FROM users WHERE id = 2').get())
    .toEqual({ sort_order: 1 });
  // 日志只记在职名单（生效的轮转顺序），不含停用的王五
  expect(latestReorderLog()).toMatchObject({
    target: '人员排序',
    old_value: '张三、李四',
    new_value: '李四、张三',
    operator_username: username,
    source: 'web',
  });

  await page.reload();
  const cards = page.locator('[data-testid="duty-user-card-name"]');
  await expect(cards).toHaveText(['李四', '张三', '王五']);
});

test('管理员拖拽节日顺序后保存，并在日志中记录前后名单', async ({ page }) => {
  await login(page);
  await page.goto(`${baseUrl}/dashboard/users`);
  await page.getByRole('tab', { name: '节日顺序' }).click();

  const names = page.locator('[data-testid^="duty-user-holiday-"] span.font-medium');
  await expect(names).toHaveText(['李四', '张三', '王五']);

  // 把张三拖到李四前面
  await dragOnto(page, 'duty-user-holiday-1', 'duty-user-holiday-2');

  await expect
    .poll(() => db.prepare('SELECT holiday_sort_order FROM users WHERE id = 1').get())
    .toEqual({ holiday_sort_order: 1 });
  expect(latestReorderLog()).toMatchObject({
    target: '值班员节日顺序',
    old_value: '李四、张三',
    new_value: '张三、李四',
    operator_username: username,
    source: 'web',
  });
  // 平常顺序不受影响
  expect(db.prepare('SELECT sort_order FROM users WHERE id = 1').get()).toEqual({ sort_order: 1 });

  await page.reload();
  await page.getByRole('tab', { name: '节日顺序' }).click();
  await expect(names).toHaveText(['张三', '李四', '王五']);
});

test('姓名搜索命中后会高亮匹配片段，清空后恢复普通显示', async ({ page }) => {
  await login(page);
  await page.goto(`${baseUrl}/dashboard/users`);

  await page.getByPlaceholder('搜索姓名或备注').fill('张');

  const highlightedMark = page.locator('mark').filter({ hasText: '张' });
  await expect(highlightedMark).toHaveCount(1);
  await expect(page.getByTestId('duty-user-card-name').first()).toContainText('张三');

  await page.getByPlaceholder('搜索姓名或备注').fill('   ');
  await expect(page.locator('mark')).toHaveCount(0);
});
