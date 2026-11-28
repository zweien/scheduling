import db from './db';
import { DEFAULT_SCHEDULE_DAYS, MAX_SCHEDULE_DAYS, parseDefaultScheduleDays } from './default-schedule-days';

export function getConfigValue(key: string): string | undefined {
  const row = db.prepare('SELECT value FROM config WHERE key = ?').get(key) as { value: string } | undefined;
  return row?.value;
}

export function setConfigValue(key: string, value: string) {
  db.prepare(`
    INSERT INTO config (key, value) VALUES (?, ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value
  `).run(key, value);
}

export function isRegistrationEnabled() {
  return getConfigValue('registration_enabled') === 'true';
}

export function setRegistrationEnabled(enabled: boolean) {
  setConfigValue('registration_enabled', enabled ? 'true' : 'false');
}

/** 账号密码登录开关；默认开启（未写入配置时视为 true） */
export function isPasswordLoginEnabled() {
  return getConfigValue('password_login_enabled') !== 'false';
}

export function setPasswordLoginEnabled(enabled: boolean) {
  setConfigValue('password_login_enabled', enabled ? 'true' : 'false');
}

export function getDefaultScheduleDays() {
  return parseDefaultScheduleDays(getConfigValue('default_schedule_days'));
}

export function setDefaultScheduleDays(days: number) {
  const normalizedDays = Number.parseInt(String(days), 10);
  if (!Number.isFinite(normalizedDays) || normalizedDays < 1 || normalizedDays > MAX_SCHEDULE_DAYS) {
    throw new Error(`默认排班天数必须在 1 到 ${MAX_SCHEDULE_DAYS} 之间`);
  }

  setConfigValue('default_schedule_days', String(normalizedDays || DEFAULT_SCHEDULE_DAYS));
}
