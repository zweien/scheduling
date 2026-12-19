import type Database from 'better-sqlite3';

type Migration = {
  version: string;
  up: (database: Database.Database) => void;
};

function ensureMigrationsTable(database: Database.Database) {
  database.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version TEXT PRIMARY KEY,
      applied_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);
}

function addColumnIfMissing(database: Database.Database, tableName: string, columnName: string, definition: string) {
  const columns = database
    .prepare(`PRAGMA table_info(${tableName})`)
    .all() as Array<{ name: string }>;

  if (columns.some(column => column.name === columnName)) {
    return;
  }

  try {
    database.exec(`ALTER TABLE ${tableName} ADD COLUMN ${columnName} ${definition}`);
  } catch (error) {
    if (error instanceof Error && error.message.includes(`duplicate column name: ${columnName}`)) {
      return;
    }

    throw error;
  }
}

export const MIGRATIONS: Migration[] = [
  {
    version: '014_holiday_data',
    up(database) {
      // 节假日数据持久化：接口推送/在线拉取的整年数据按年存 JSON，重启后仍生效
      database.exec(`
        CREATE TABLE IF NOT EXISTS holiday_data (
          year INTEGER PRIMARY KEY,
          days TEXT NOT NULL,
          source TEXT NOT NULL DEFAULT 'push',
          updated_at TEXT DEFAULT CURRENT_TIMESTAMP
        );
      `);
    },
  },
  {
    version: '013_users_holiday_sort_order',
    up(database) {
      // 节日顺序：仅法定节日值班日轮转使用；存量人员先用平常顺序初始化
      addColumnIfMissing(database, 'users', 'holiday_sort_order', 'INTEGER');
      database.exec('UPDATE users SET holiday_sort_order = sort_order WHERE holiday_sort_order IS NULL');
    },
  },
  {
    version: '012_users_avatar_initial',
    up(database) {
      addColumnIfMissing(database, 'users', 'avatar_initial', "TEXT NOT NULL DEFAULT ''");
    },
  },
  {
    version: '011_game_scores',
    up(database) {
      database.exec(`
        CREATE TABLE IF NOT EXISTS game_scores (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          player_name TEXT NOT NULL,
          score INTEGER NOT NULL,
          max_combo INTEGER NOT NULL DEFAULT 0,
          created_at TEXT DEFAULT CURRENT_TIMESTAMP
        );

        CREATE INDEX IF NOT EXISTS idx_game_scores_score ON game_scores(score DESC);
      `);
    },
  },
  {
    version: '010_dingtalk_accounts',
    up(database) {
      addColumnIfMissing(database, 'accounts', 'dingtalk_open_id', 'TEXT');
      addColumnIfMissing(database, 'accounts', 'dingtalk_union_id', 'TEXT');
      addColumnIfMissing(database, 'accounts', 'dingtalk_nick', 'TEXT');
      addColumnIfMissing(database, 'accounts', 'auth_provider', "TEXT NOT NULL DEFAULT 'local'");

      database.exec(`
        CREATE UNIQUE INDEX IF NOT EXISTS idx_accounts_dingtalk_open_id
          ON accounts(dingtalk_open_id)
          WHERE dingtalk_open_id IS NOT NULL
      `);
    },
  },
  {
    version: '009_date_notes',
    up(database) {
      // 创建日期备注表
      database.exec(`
        CREATE TABLE IF NOT EXISTS date_notes (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          date TEXT NOT NULL UNIQUE,
          content TEXT NOT NULL,
          created_at TEXT DEFAULT CURRENT_TIMESTAMP,
          updated_at TEXT DEFAULT CURRENT_TIMESTAMP
        );

        CREATE INDEX IF NOT EXISTS idx_date_notes_date ON date_notes(date);
      `);
    },
  },

  {
    version: '001_initial_schema',
    up(database) {
      database.exec(`
        CREATE TABLE IF NOT EXISTS users (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          name TEXT NOT NULL,
          sort_order INTEGER NOT NULL,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );

        CREATE TABLE IF NOT EXISTS schedules (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          date TEXT NOT NULL UNIQUE,
          user_id INTEGER NOT NULL,
          is_manual INTEGER DEFAULT 0,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          FOREIGN KEY (user_id) REFERENCES users(id)
        );

        CREATE TABLE IF NOT EXISTS logs (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          action TEXT NOT NULL,
          target TEXT NOT NULL,
          old_value TEXT,
          new_value TEXT,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );

        CREATE TABLE IF NOT EXISTS config (
          key TEXT PRIMARY KEY,
          value TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS api_tokens (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          name TEXT NOT NULL,
          token_hash TEXT NOT NULL UNIQUE,
          token_prefix TEXT NOT NULL,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          last_used_at DATETIME,
          disabled_at DATETIME
        );

        CREATE TABLE IF NOT EXISTS accounts (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          username TEXT NOT NULL UNIQUE,
          display_name TEXT NOT NULL,
          password_hash TEXT NOT NULL,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );
      `);
    },
  },
  {
    version: '002_users_profile_fields',
    up(database) {
      addColumnIfMissing(database, 'users', 'organization', "TEXT NOT NULL DEFAULT 'W'");
      addColumnIfMissing(database, 'users', 'category', "TEXT NOT NULL DEFAULT 'W'");
      addColumnIfMissing(database, 'users', 'notes', "TEXT DEFAULT ''");
      addColumnIfMissing(database, 'users', 'is_active', 'INTEGER DEFAULT 1');
    },
  },
  {
    version: '003_accounts_fields',
    up(database) {
      addColumnIfMissing(database, 'accounts', 'role', "TEXT NOT NULL DEFAULT 'user'");
      addColumnIfMissing(database, 'accounts', 'is_active', 'INTEGER DEFAULT 1');
    },
  },
  {
    version: '004_logs_audit_fields',
    up(database) {
      addColumnIfMissing(database, 'logs', 'operator_username', 'TEXT');
      addColumnIfMissing(database, 'logs', 'operator_role', 'TEXT');
      addColumnIfMissing(database, 'logs', 'ip_address', 'TEXT');
      addColumnIfMissing(database, 'logs', 'source', 'TEXT');
    },
  },
  {
    version: '005_api_tokens_account_binding',
    up(database) {
      addColumnIfMissing(database, 'api_tokens', 'account_id', 'INTEGER');
    },
  },
  {
    version: '006_schedule_adjustment_reason',
    up(database) {
      addColumnIfMissing(database, 'schedules', 'original_user_id', 'INTEGER');
      addColumnIfMissing(database, 'schedules', 'adjust_reason', 'TEXT');
      addColumnIfMissing(database, 'logs', 'reason', 'TEXT');

      database.prepare(`
        UPDATE schedules
        SET original_user_id = user_id
        WHERE original_user_id IS NULL
      `).run();
    },
  },
  {
    version: '007_config_options',
    up(database) {
      // 创建 config_options 表
      database.exec(`
        CREATE TABLE IF NOT EXISTS config_options (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          type TEXT NOT NULL,
          value TEXT NOT NULL,
          label TEXT NOT NULL,
          sort_order INTEGER DEFAULT 0,
          created_at TEXT DEFAULT CURRENT_TIMESTAMP
        );

        CREATE UNIQUE INDEX IF NOT EXISTS idx_config_options_type_value
          ON config_options(type, value);
      `);

      // 初始化默认数据 - organization
      const insertOrg = database.prepare(`
        INSERT OR IGNORE INTO config_options (type, value, label, sort_order)
        VALUES ('organization', ?, ?, ?)
      `);
      insertOrg.run('W', 'W', 1);
      insertOrg.run('X', 'X', 2);
      insertOrg.run('Z', 'Z', 3);

      // 初始化默认数据 - category
      const insertCat = database.prepare(`
        INSERT OR IGNORE INTO config_options (type, value, label, sort_order)
        VALUES ('category', ?, ?, ?)
      `);
      insertCat.run('J', 'J', 1);
      insertCat.run('W', 'W', 2);
    },
  },
  {
    version: '008_duty_leaders',
    up(database) {
      // 创建 leaders 表
      database.exec(`
        CREATE TABLE IF NOT EXISTS leaders (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          name TEXT NOT NULL UNIQUE,
          sort_order INTEGER NOT NULL,
          is_active INTEGER DEFAULT 1,
          created_at TEXT DEFAULT CURRENT_TIMESTAMP
        );
      `);

      // 创建 leader_schedules 表
      database.exec(`
        CREATE TABLE IF NOT EXISTS leader_schedules (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          date TEXT NOT NULL UNIQUE,
          leader_id INTEGER NOT NULL,
          is_manual INTEGER DEFAULT 0,
          created_at TEXT DEFAULT CURRENT_TIMESTAMP,
          FOREIGN KEY (leader_id) REFERENCES leaders(id) ON DELETE CASCADE
        );

        CREATE INDEX IF NOT EXISTS idx_leader_schedules_date ON leader_schedules(date);
      `);

      // 添加默认值班领导配置项
      database.prepare(`
        INSERT OR IGNORE INTO config (key, value) VALUES ('default_leader_id', '')
      `).run();
    },
  },
];

export function applyMigrations(database: Database.Database) {
  ensureMigrationsTable(database);

  // 部署构建期间线上应用与 next build 的多个进程会同时打开同一个库执行迁移，
  // better-sqlite3 默认遇锁立即抛 database is locked；等待窗口让并发进程串行化
  database.pragma('busy_timeout = 5000');

  const applied = new Set(
    (database.prepare('SELECT version FROM schema_migrations ORDER BY version').all() as Array<{ version: string }>)
      .map(row => row.version)
  );

  // 数组里新迁移习惯性插在最前面，必须按版本号排序后执行，
  // 否则全新数据库会先跑 010/011 而此时 accounts 等表还未由 001 创建
  const pending = [...MIGRATIONS]
    .sort((a, b) => a.version.localeCompare(b.version))
    .filter(migration => !applied.has(migration.version));

  for (const migration of pending) {
    // BEGIN IMMEDIATE 从一开始就拿写锁：版本复核在锁内进行，并发进程
    // 即使在读取 applied 之后才轮到执行，也不会重复应用同一个迁移
    const transaction = database.transaction(() => {
      const appliedNow = new Set(
        (database.prepare('SELECT version FROM schema_migrations').all() as Array<{ version: string }>)
          .map(row => row.version)
      );
      if (appliedNow.has(migration.version)) {
        return;
      }
      migration.up(database);
      database.prepare('INSERT OR IGNORE INTO schema_migrations (version) VALUES (?)').run(migration.version);
    });

    transaction.immediate();
  }
}
