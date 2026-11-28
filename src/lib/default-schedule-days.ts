import { addDays, differenceInCalendarDays, format, isValid, parseISO } from 'date-fns';

export const DEFAULT_SCHEDULE_DAYS = 21;

// 单次排班生成最多写入的天数：生成在单进程内逐日同步写库（约 24 微秒/天，
// 线性阻塞事件循环并逐日持久化），必须在物化日期数组前拒绝超大范围。
export const MAX_SCHEDULE_DAYS = 366;

export function parseDefaultScheduleDays(value: string | number | undefined | null) {
  // 只接受整数字面量：Number.parseInt 会把 '1.9' 静默截断为 1。
  const raw = String(value ?? '');
  if (!/^\d+$/.test(raw)) {
    return DEFAULT_SCHEDULE_DAYS;
  }
  const normalized = Number.parseInt(raw, 10);
  if (!Number.isSafeInteger(normalized) || normalized < 1 || normalized > MAX_SCHEDULE_DAYS) {
    return DEFAULT_SCHEDULE_DAYS;
  }

  return normalized;
}

export function assertScheduleDayCount(days: number) {
  if (!Number.isFinite(days) || days < 1 || days > MAX_SCHEDULE_DAYS) {
    throw new Error(`单次生成不能超过 ${MAX_SCHEDULE_DAYS} 天`);
  }
}

export function assertScheduleRange(startDate: string, endDate: string) {
  const start = parseISO(startDate);
  const end = parseISO(endDate);
  if (!isValid(start) || !isValid(end)) {
    throw new Error('日期格式不正确');
  }
  if (end < start) {
    throw new Error('开始日期不能晚于结束日期');
  }
  const dayCount = differenceInCalendarDays(end, start) + 1;
  if (dayCount > MAX_SCHEDULE_DAYS) {
    throw new Error(`单次生成不能超过 ${MAX_SCHEDULE_DAYS} 天`);
  }
}

export function resolveScheduleEndDate(startDate: string, endDate: string | undefined, defaultDays: number) {
  if (endDate) {
    return endDate;
  }

  const start = parseISO(startDate);
  return format(addDays(start, parseDefaultScheduleDays(defaultDays) - 1), 'yyyy-MM-dd');
}
