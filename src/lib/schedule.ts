// src/lib/schedule.ts
import { getActiveUsers, getActiveUsersByHolidayOrder } from './users';
import { setSchedule, getSchedulesByDateRange } from './schedules';
import { format, eachDayOfInterval, parseISO, addDays } from 'date-fns';
import { generateScheduleFromDate as doGenerateScheduleFromDate } from './auto-schedule';
import type { AutoScheduleOptions, AutoScheduleStartMode } from '@/types';
import { getDefaultScheduleDays } from './config';
import { assertScheduleDayCount, assertScheduleRange, resolveScheduleEndDate } from './default-schedule-days';
import { getDefaultLeaderId, setLeaderSchedule } from './leader-schedules';
import { isHoliday, yearsOfRange } from './holidays';
import { ensureHolidaysReady } from './holiday-store';

const defaultDeps = {
  getActiveUsers,
  getActiveUsersByHolidayOrder,
  getSchedulesByDateRange,
  setSchedule,
  getDefaultLeaderId,
  setLeaderSchedule,
  isStatutoryHoliday: isHoliday,
};

export async function generateSchedule(
  startDate: string,
  endDate?: string,
  options: AutoScheduleOptions = {}
) {
  const users = defaultDeps.getActiveUsers();
  if (users.length === 0) {
    throw new Error('没有参与值班的人员');
  }
  const holidayUsers = defaultDeps.getActiveUsersByHolidayOrder();
  if (holidayUsers.length === 0) {
    // 与平常顺序全员参与一致，理论上不会走到；防御空列表避免死循环
    throw new Error('没有参与值班的人员');
  }

  const start = parseISO(startDate);
  const resolvedEndDate = resolveScheduleEndDate(startDate, endDate, getDefaultScheduleDays());
  const end = endDate ? parseISO(endDate) : parseISO(resolvedEndDate);

  // 在物化日期数组之前检查上限（date-fns 会静默交换反序区间并全量生成）。
  assertScheduleRange(startDate, endDate ? endDate : resolvedEndDate);

  // 生成前补齐区间年份的放假数据（best-effort：先 DB 后在线拉取，失败回退静态基线）
  await ensureHolidaysReady(yearsOfRange(startDate, endDate ? endDate : resolvedEndDate));

  const holidayDutyDates = new Set(
    (options.holidayDutyDates ?? []).filter(date => isHoliday(date))
  );

  const days = eachDayOfInterval({ start, end });

  const endDateStr = resolvedEndDate;

  // 获取已有手动调整的日期
  const existingSchedules = defaultDeps.getSchedulesByDateRange(startDate, endDateStr);
  const manualDates = new Set(
    existingSchedules.filter(s => s.is_manual).map(s => s.date)
  );

  // 两条轮转线独立推进：平常日走平常顺序，勾选的法定节日走节日顺序
  let normalIndex = 0;
  let holidayIndex = 0;
  const assigned: string[] = [];

  days.forEach(day => {
    const dateStr = format(day, 'yyyy-MM-dd');

    // 跳过已手动调整的日期（不消耗任何轮转位）
    if (manualDates.has(dateStr)) {
      return;
    }

    if (isHoliday(dateStr)) {
      // 未勾选的法定节日：没有值班需求，不写入也不删除已有排班
      if (!holidayDutyDates.has(dateStr)) {
        return;
      }
      const user = holidayUsers[holidayIndex % holidayUsers.length];
      holidayIndex++;
      defaultDeps.setSchedule(dateStr, user.id, false);
      syncDefaultLeader(dateStr);
      assigned.push(`${dateStr}: ${user.name}（节日）`);
      return;
    }

    const user = users[normalIndex % users.length];
    normalIndex++;
    defaultDeps.setSchedule(dateStr, user.id, false);
    syncDefaultLeader(dateStr);
    assigned.push(`${dateStr}: ${user.name}`);
  });

  function syncDefaultLeader(date: string) {
    const defaultLeaderId = defaultDeps.getDefaultLeaderId();
    if (defaultLeaderId) {
      defaultDeps.setLeaderSchedule(date, defaultLeaderId, false);
    }
  }
}

export async function generateScheduleFromDate(
  startDate: string,
  days: number,
  startMode: AutoScheduleStartMode,
  options: AutoScheduleOptions = {}
) {
  // 上限在物化日期数组前检查（动作路径统一经过本包装函数）。
  assertScheduleDayCount(Number.parseInt(String(days), 10));
  const endDate = format(addDays(parseISO(startDate), Number.parseInt(String(days), 10) - 1), 'yyyy-MM-dd');
  await ensureHolidaysReady(yearsOfRange(startDate, endDate));
  return doGenerateScheduleFromDate(startDate, days, startMode, defaultDeps, options);
}
