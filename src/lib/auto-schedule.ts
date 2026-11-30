import { addDays, eachDayOfInterval, format, parseISO, subDays } from 'date-fns';

type AutoScheduleStartMode = 'continue' | 'from_first';

type AutoScheduleUser = {
  id: number;
  name: string;
};

type AutoScheduleSchedule = {
  date: string;
  user_id: number;
};

type AutoScheduleDeps = {
  /** 平常顺序（平常日轮转依据） */
  getActiveUsers: () => AutoScheduleUser[];
  /** 节日顺序（仅法定节日值班日轮转使用；缺省回退平常顺序） */
  getActiveUsersByHolidayOrder?: () => AutoScheduleUser[];
  getSchedulesByDateRange: (startDate: string, endDate: string) => AutoScheduleSchedule[];
  setSchedule: (date: string, userId: number, isManual?: boolean) => void;
  getDefaultLeaderId?: () => number | null;
  setLeaderSchedule?: (date: string, leaderId: number, isManual?: boolean) => void;
  /** 法定节日判定（国务院放假区间内全部天；缺省视为无法定节日，保持旧语义） */
  isStatutoryHoliday?: (date: string) => boolean;
};

export interface AutoScheduleOptions {
  /** 需要安排值班员的法定节日（勾选结果；未勾选的节日不排且不消耗轮转位） */
  holidayDutyDates?: string[];
}

type AutoScheduledItem = {
  date: string;
  userId: number;
  userName: string;
  /** 该日按哪条顺序轮转 */
  orderType: 'normal' | 'holiday';
};

export function generateScheduleFromDate(
  startDate: string,
  days: number,
  startMode: AutoScheduleStartMode,
  deps: AutoScheduleDeps,
  options: AutoScheduleOptions = {}
) {
  const normalizedDays = Number.parseInt(String(days), 10);
  if (!Number.isFinite(normalizedDays) || normalizedDays < 1) {
    throw new Error('连续天数必须大于等于 1');
  }

  const users = deps.getActiveUsers();
  if (users.length === 0) {
    throw new Error('没有参与值班的人员');
  }

  const isStatutoryHoliday = deps.isStatutoryHoliday ?? (() => false);
  const holidayUsers = deps.getActiveUsersByHolidayOrder?.() ?? users;
  const holidayDutyDates = new Set(
    (options.holidayDutyDates ?? []).filter(date => isStatutoryHoliday(date))
  );

  const start = parseISO(startDate);
  const end = addDays(start, normalizedDays - 1);
  const endDate = format(end, 'yyyy-MM-dd');
  const existingSchedules = deps.getSchedulesByDateRange(startDate, endDate);
  if (existingSchedules.length > 0) {
    throw new Error('所选范围内已有排班');
  }

  // 两条轮转线各自独立接力：平常线看最近一个平常日的值班人，节日线看最近一个法定节日的值班人
  let normalStartIndex = 0;
  let holidayStartIndex = 0;
  if (startMode === 'continue') {
    const previousDate = format(subDays(start, 1), 'yyyy-MM-dd');
    const previousSchedules = deps.getSchedulesByDateRange('0001-01-01', previousDate);
    let lastNormalSchedule: AutoScheduleSchedule | undefined;
    let lastHolidaySchedule: AutoScheduleSchedule | undefined;
    for (const schedule of previousSchedules) {
      if (isStatutoryHoliday(schedule.date)) {
        lastHolidaySchedule = schedule;
      } else {
        lastNormalSchedule = schedule;
      }
    }

    if (lastNormalSchedule) {
      const previousIndex = users.findIndex(user => user.id === lastNormalSchedule.user_id);
      if (previousIndex >= 0) {
        normalStartIndex = (previousIndex + 1) % users.length;
      }
    }

    if (lastHolidaySchedule && holidayUsers.length > 0) {
      const previousIndex = holidayUsers.findIndex(user => user.id === lastHolidaySchedule.user_id);
      if (previousIndex >= 0) {
        holidayStartIndex = (previousIndex + 1) % holidayUsers.length;
      }
    }
  }

  let normalIndex = normalStartIndex;
  let holidayIndex = holidayStartIndex;

  const assigned: AutoScheduledItem[] = [];
  eachDayOfInterval({ start, end }).forEach(day => {
    const date = format(day, 'yyyy-MM-dd');

    if (isStatutoryHoliday(date)) {
      // 未勾选的法定节日：没有值班需求，不写入也不消耗轮转位
      if (!holidayDutyDates.has(date) || holidayUsers.length === 0) {
        return;
      }
      const user = holidayUsers[holidayIndex % holidayUsers.length];
      holidayIndex++;
      deps.setSchedule(date, user.id, false);
      syncDefaultLeader(date);
      assigned.push({ date, userId: user.id, userName: user.name, orderType: 'holiday' });
      return;
    }

    const user = users[normalIndex % users.length];
    normalIndex++;
    deps.setSchedule(date, user.id, false);
    syncDefaultLeader(date);
    assigned.push({ date, userId: user.id, userName: user.name, orderType: 'normal' });
  });

  const holidayDays = assigned.filter(item => item.orderType === 'holiday').length;

  return {
    startDate,
    endDate,
    days: normalizedDays,
    startMode,
    assigned,
    holidayDays,
  };

  function syncDefaultLeader(date: string) {
    const defaultLeaderId = deps.getDefaultLeaderId?.();
    if (defaultLeaderId && deps.setLeaderSchedule) {
      deps.setLeaderSchedule(date, defaultLeaderId, false);
    }
  }
}
