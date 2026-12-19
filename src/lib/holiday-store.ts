// src/lib/holiday-store.ts
// 节假日数据的服务端持久化层：DB(holiday_data 表) ↔ holidays.ts 内存缓存。
// 仅限服务端引用（依赖 better-sqlite3），不要从客户端组件导入；
// holidays.ts 本身保持无 Node 依赖（被 CalendarView 打包进客户端）。
import db from './db';
import {
  applyHolidayDays,
  clearDynamicHolidayYear,
  ensureHolidaysLoaded,
  fetchHolidaysFromBase,
  HOLIDAY_CN_BASES,
  type HolidayInfo,
} from './holidays';

interface HolidayDataRow {
  year: number;
  days: string;
  source: string;
}

export interface StoredHolidayYear {
  year: number;
  days: HolidayInfo[];
  source: string;
}

export interface HolidayFetchAttempt {
  source: string;
  ok: boolean;
  detail: string;
}

export type RefreshHolidayYearResult =
  | { ok: true; days: HolidayInfo[]; source: string; attempts: HolidayFetchAttempt[] }
  | { ok: false; attempts: HolidayFetchAttempt[] };

/** 把 DB 中已保存的年份载入内存缓存并标记为已加载（同步，无网络请求） */
export function loadHolidaysFromDb(years: number[]): number[] {
  const loaded: number[] = [];
  const select = db.prepare('SELECT year, days, source FROM holiday_data WHERE year = ?');
  for (const year of years) {
    const row = select.get(year) as HolidayDataRow | undefined;
    if (!row) continue;
    try {
      const days = JSON.parse(row.days) as HolidayInfo[];
      if (Array.isArray(days) && days.length > 0) {
        applyHolidayDays(year, days, row.source === 'fetch' ? 'fetch' : 'push');
        loaded.push(year);
      }
    } catch {
      // 单行数据损坏：视为未加载，不影响其他年份
    }
  }
  return loaded;
}

/**
 * 服务端统一的节假日就绪入口（替代直接调用 ensureHolidaysLoaded）：
 * 1. 先载入 DB 中已保存的年份（这些年份被标记为已加载，不会再触发网络拉取）
 * 2. 缺失的年份再走多源在线拉取
 */
export async function ensureHolidaysReady(years: number[]): Promise<void> {
  if (years.length === 0) return;
  loadHolidaysFromDb(years);
  await ensureHolidaysLoaded(years);
}

/** 读取 DB 中某一年已保存的数据（不做内存同步，供日志前后值/回显使用） */
export function getHolidayYearFromDb(year: number): StoredHolidayYear | null {
  const row = db.prepare('SELECT year, days, source FROM holiday_data WHERE year = ?').get(year) as HolidayDataRow | undefined;
  if (!row) return null;
  try {
    const days = JSON.parse(row.days) as HolidayInfo[];
    if (!Array.isArray(days)) return null;
    return { year: row.year, days, source: row.source };
  } catch {
    return null;
  }
}

/** 保存/覆盖某一年的节假日数据：写 DB + 同步内存缓存 */
export function upsertHolidayYear(year: number, days: HolidayInfo[], source: 'push' | 'fetch'): void {
  db.prepare(`
    INSERT INTO holiday_data (year, days, source, updated_at)
    VALUES (?, ?, ?, CURRENT_TIMESTAMP)
    ON CONFLICT(year) DO UPDATE SET
      days = excluded.days,
      source = excluded.source,
      updated_at = CURRENT_TIMESTAMP
  `).run(year, JSON.stringify(days), source);
  applyHolidayDays(year, days, source);
}

/** 删除某一年的持久化数据并清除内存缓存（回退到静态基线；返回是否存在过） */
export function deleteHolidayYear(year: number): boolean {
  const result = db.prepare('DELETE FROM holiday_data WHERE year = ?').run(year);
  clearDynamicHolidayYear(year);
  return result.changes > 0;
}

/**
 * 从镜像源强制刷新某一年的数据（多源依次尝试，全部失败返回各源明细）。
 * 成功时数据落 DB（source='fetch'），之后重启也不依赖网络。
 */
export async function refreshHolidayYear(year: number): Promise<RefreshHolidayYearResult> {
  const attempts: HolidayFetchAttempt[] = [];
  for (const base of HOLIDAY_CN_BASES) {
    const host = new URL(base).host;
    const days = await fetchHolidaysFromBase(base, year);
    if (days) {
      attempts.push({ source: host, ok: true, detail: `${days.length} 天` });
      upsertHolidayYear(year, days, 'fetch');
      return { ok: true, days, source: host, attempts };
    }
    attempts.push({ source: host, ok: false, detail: '拉取失败（网络不可达、超时或数据为空）' });
  }
  return { ok: false, attempts };
}
