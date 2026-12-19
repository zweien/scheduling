// src/lib/db.ts
import Database from 'better-sqlite3';
import { mkdirSync } from 'fs';
import path from 'path';
import { setInterval as scheduleInterval } from 'node:timers';
import { applyMigrations } from './db/migrations';
import { seedDatabase } from './db/seed';
import { hashPassword } from './password';

const dbPath = path.join(process.cwd(), 'data', 'scheduling.db');
// 构建期收集页面数据时也会求值本模块，全新环境（无 data/ 目录）直接建库会抛错
mkdirSync(path.dirname(dbPath), { recursive: true });
const db = new Database(dbPath);

// 启用 WAL 模式
db.pragma('journal_mode = WAL');
applyMigrations(db);
seedDatabase(db, { hashPassword });

// 审计日志保留期：每次进程启动时清理一次，之后每天一次。pm2 只在部署或
// 崩溃时重启进程，仅靠启动清理无法限制两次部署之间的表增长。created_at
// 由 SQLite CURRENT_TIMESTAMP 写入（UTC "YYYY-MM-DD HH:MM:SS"），文本比较
// 即日期比较。
const LOG_RETENTION_DAYS = 180;
function pruneLogs() {
  db.prepare("DELETE FROM logs WHERE created_at < DATETIME('now', ?)").run(`-${LOG_RETENTION_DAYS} days`);
}
pruneLogs();
scheduleInterval(pruneLogs, 24 * 60 * 60 * 1000).unref();

export default db;
