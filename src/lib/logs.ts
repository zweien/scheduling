// src/lib/logs.ts
import db from './db';
import { getCurrentRequestIp, extractIpAddress } from './request-context';
import { buildApiRequestLogPayload, type ApiRequestLogPayloadInput } from './api-request-log';
import type { Log, Action, AccountRole, LogSource } from '@/types';

export interface LogFilters {
  search?: string;
  action?: string;
  source?: LogSource | '';
  operatorUsername?: string;
  startDate?: string;
  endDate?: string;
  limit?: number;
}

interface LogActor {
  username?: string | null;
  role?: AccountRole | null;
}

interface LogContext {
  actor?: LogActor | null;
  ipAddress?: string | null;
  source?: LogSource | null;
  reason?: string | null;
}

function insertLog(action: Action, target: string, oldValue?: string, newValue?: string, context?: LogContext): void {
  db.prepare(`
    INSERT INTO logs (
      action,
      target,
      old_value,
      new_value,
      reason,
      operator_username,
      operator_role,
      ip_address,
      source
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    action,
    target,
    oldValue ?? null,
    newValue ?? null,
    context?.reason ?? null,
    context?.actor?.username ?? null,
    context?.actor?.role ?? null,
    context?.ipAddress ?? null,
    context?.source ?? null
  );
}

function buildLogQuery(filters: LogFilters = {}) {
  const conditions: string[] = [];
  const params: Array<string | number> = [];

  if (filters.search?.trim()) {
    const searchValue = `%${filters.search.trim()}%`;
    conditions.push(`
      (
        logs.action LIKE ?
        OR logs.target LIKE ?
        OR COALESCE(logs.operator_username, '') LIKE ?
        OR COALESCE(logs.ip_address, '') LIKE ?
      )
    `);
    params.push(searchValue, searchValue, searchValue, searchValue);
  }

  if (filters.action?.trim()) {
    conditions.push('logs.action = ?');
    params.push(filters.action.trim());
  }

  if (filters.source?.trim()) {
    conditions.push('logs.source = ?');
    params.push(filters.source.trim());
  }

  if (filters.operatorUsername?.trim()) {
    conditions.push('logs.operator_username = ?');
    params.push(filters.operatorUsername.trim());
  }

  if (filters.startDate?.trim()) {
    conditions.push("DATE(logs.created_at) >= DATE(?)");
    params.push(filters.startDate.trim());
  }

  if (filters.endDate?.trim()) {
    conditions.push("DATE(logs.created_at) <= DATE(?)");
    params.push(filters.endDate.trim());
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  // LIMIT 只接受非负整数：此前任何数值都会被绑定（-1 即无上限），
  // 非数值则整体省略 LIMIT 子句。
  const limitClause = typeof filters.limit === 'number' && Number.isInteger(filters.limit) && filters.limit >= 0
    ? 'LIMIT ?'
    : '';
  if (limitClause) {
    params.push(filters.limit as number);
  }

  // 关联账号取显示名：钉钉账号的用户名是 dingtalk_<前缀> 的机器标识，
  // 日志里只存 operator_username，看不到真实姓名。username 唯一，
  // LEFT JOIN 使已删除账号的历史日志仍能返回（显示名回退为 null）。
  return {
    sql: `
      SELECT logs.*, accounts.display_name AS operator_display_name
      FROM logs
      LEFT JOIN accounts ON accounts.username = logs.operator_username
      ${whereClause}
      ORDER BY logs.created_at DESC, logs.id DESC
      ${limitClause}
    `,
    params,
  };
}

function escapeCsv(value: string | null) {
  const raw = value ?? '';
  // 公式前缀中和：电子表格会把以 =、+、@ 或公式形 - 开头的单元格当公式求值
  // （CSV 注入）。ip_address（客户端可伪造的 X-Forwarded-For 首元素）与
  // operator_username（自助注册用户名）都可能携带攻击者选择的文本。
  const safe = /^[=+@]|^-[0-9+=@]/.test(raw) ? `'${raw}` : raw;
  if (safe.includes('"') || safe.includes(',') || safe.includes('\n')) {
    return `"${safe.replaceAll('"', '""')}"`;
  }

  return safe;
}

export function addLog(
  action: Action,
  target: string,
  oldValue?: string,
  newValue?: string,
  context?: LogContext
): void {
  insertLog(action, target, oldValue, newValue, context);
}

export async function addWebLog(
  action: Action,
  target: string,
  oldValue?: string,
  newValue?: string,
  actor?: LogActor | null,
  reason?: string
) {
  insertLog(action, target, oldValue, newValue, {
    actor,
    ipAddress: await getCurrentRequestIp(),
    source: 'web',
    reason,
  });
}

export function addApiLog(
  action: Action,
  target: string,
  oldValue: string | undefined,
  newValue: string | undefined,
  request: { headers: { get(name: string): string | null } },
  actor?: LogActor | null,
  reason?: string
) {
  insertLog(action, target, oldValue, newValue, {
    actor,
    ipAddress: extractIpAddress(request.headers),
    source: 'api',
    reason,
  });
}

export function addApiRequestLog(
  input: ApiRequestLogPayloadInput,
  request: { headers: { get(name: string): string | null } },
  actor?: LogActor | null
) {
  const payload = buildApiRequestLogPayload(input);

  insertLog(payload.action, payload.target, payload.oldValue, payload.newValue, {
    actor,
    ipAddress: extractIpAddress(request.headers),
    source: 'api',
  });
}

export function getLogs(filters: LogFilters = {}): Log[] {
  const { sql, params } = buildLogQuery(filters);
  return db.prepare(sql).all(...params) as Log[];
}

export function listLogOperators(): Array<{ username: string; displayName: string | null }> {
  return db.prepare(`
    SELECT DISTINCT logs.operator_username AS username, accounts.display_name AS display_name
    FROM logs
    LEFT JOIN accounts ON accounts.username = logs.operator_username
    WHERE logs.operator_username IS NOT NULL AND logs.operator_username != ''
    ORDER BY username ASC
  `).all().map(item => {
    const row = item as { username: string; display_name: string | null };
    return { username: row.username, displayName: row.display_name };
  });
}

export function exportLogsAsJson(logs: Log[]) {
  return JSON.stringify(logs, null, 2);
}

export function exportLogsAsCsv(logs: Log[]) {
  const header = [
    'id',
    'action',
    'target',
    'old_value',
    'new_value',
    'reason',
    'operator_username',
    'operator_display_name',
    'operator_role',
    'ip_address',
    'source',
    'created_at',
  ];

  const rows = logs.map(log => [
    String(log.id),
    escapeCsv(log.action),
    escapeCsv(log.target),
    escapeCsv(log.old_value),
    escapeCsv(log.new_value),
    escapeCsv(log.reason),
    escapeCsv(log.operator_username),
    escapeCsv(log.operator_display_name),
    escapeCsv(log.operator_role),
    escapeCsv(log.ip_address),
    escapeCsv(log.source),
    escapeCsv(log.created_at),
  ].join(','));

  return [header.join(','), ...rows].join('\n');
}
