import type Database from 'better-sqlite3';

type SeedDependencies = {
  hashPassword?: (password: string) => string;
};

// 历史默认密码：仅用于开发/测试环境的全新数据库，生产环境严禁使用
// （该值曾发布在 README/CLAUDE/GEMINI 与测试基座中，必须保持可识别以便拒绝）。
const LEGACY_DEFAULT_PASSWORD = '123456';
const MIN_INITIAL_PASSWORD_LENGTH = 12;

function resolveInitialAdminPassword(database: Database.Database): string {
  if (process.env.NODE_ENV !== 'production') {
    // 开发/测试：沿用数据库里已有的共享密码，或历史默认值。
    const legacy = database.prepare('SELECT value FROM config WHERE key = ?').get('password') as { value: string } | undefined;
    return legacy?.value || LEGACY_DEFAULT_PASSWORD;
  }

  // 生产：第一个管理员必须由运维通过环境变量提供，缺失或过短直接启动失败
  // （与 SESSION_SECRET 缺失时的处理一致）。
  const supplied = process.env.ADMIN_INITIAL_PASSWORD ?? '';
  if (supplied.length < MIN_INITIAL_PASSWORD_LENGTH) {
    throw new Error(`生产环境必须通过环境变量 ADMIN_INITIAL_PASSWORD（至少 ${MIN_INITIAL_PASSWORD_LENGTH} 个字符）设置初始管理员密码`);
  }
  if (supplied === LEGACY_DEFAULT_PASSWORD) {
    throw new Error('ADMIN_INITIAL_PASSWORD 不能使用历史默认密码');
  }
  return supplied;
}

function ensureConfigValue(database: Database.Database, key: string, value: string) {
  database.prepare('INSERT OR IGNORE INTO config (key, value) VALUES (?, ?)').run(key, value);
}

export function ensureDefaultAdminAccount(database: Database.Database, initialPassword: string, dependencies: SeedDependencies = {}) {
  const hashPassword = dependencies.hashPassword ?? ((password: string) => password);
  database.prepare(`
    INSERT OR IGNORE INTO accounts (username, display_name, password_hash, role, is_active)
    VALUES (?, ?, ?, 'admin', 1)
  `).run('admin', '管理员', hashPassword(initialPassword));
}

export function seedDatabase(database: Database.Database, dependencies: SeedDependencies = {}) {
  const hasAdmin = !!database.prepare('SELECT 1 FROM accounts WHERE username = ?').get('admin');

  // 遗留共享密码配置：只在开发/测试或管理员已存在时写入，避免把默认值
  // 塞进一个即将在生产环境初始化的数据库。
  if (!hasAdmin && process.env.NODE_ENV !== 'production') {
    ensureConfigValue(database, 'password', LEGACY_DEFAULT_PASSWORD);
  }
  ensureConfigValue(database, 'registration_enabled', 'false');
  ensureConfigValue(database, 'password_login_enabled', 'true');
  ensureConfigValue(database, 'default_schedule_days', '21');

  if (hasAdmin) {
    return;
  }

  ensureDefaultAdminAccount(database, resolveInitialAdminPassword(database), dependencies);
}
