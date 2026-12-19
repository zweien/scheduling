// src/lib/holidays.ts
// 中国法定节假日数据，每年更新一次
// 静态基线数据来源：国务院办公厅关于2026年、2027年部分节假日安排的通知
// 本文件会被客户端组件（CalendarView）打包引用，必须保持无 Node 依赖；
// 服务端的 DB 持久化见 holiday-store.ts

export interface HolidayInfo {
  name: string;
  date: string;       // 假期日期（含调休延伸的日期）
  isWorkday?: boolean; // 调休补班日
}

/** holiday-cn 数据源的原始条目形状 */
interface HolidayCnDay {
  name: string;
  date: string;
  isOffDay: boolean; // true=放假，false=调休补班
}

const holidays: HolidayInfo[] = [
  // === 2025 年 ===
  // 元旦
  { name: '元旦', date: '2025-01-01' },

  // 春节
  { name: '春节', date: '2025-01-28' },
  { name: '春节', date: '2025-01-29' },
  { name: '春节', date: '2025-01-30' },
  { name: '春节', date: '2025-01-31' },
  { name: '春节', date: '2025-02-01' },
  { name: '春节', date: '2025-02-02' },
  { name: '春节', date: '2025-02-03' },
  { name: '春节', date: '2025-02-04' },
  { name: '春节', date: '2025-01-26', isWorkday: true },
  { name: '春节', date: '2025-02-08', isWorkday: true },

  // 清明节
  { name: '清明节', date: '2025-04-04' },
  { name: '清明节', date: '2025-04-05' },
  { name: '清明节', date: '2025-04-06' },

  // 劳动节
  { name: '劳动节', date: '2025-05-01' },
  { name: '劳动节', date: '2025-05-02' },
  { name: '劳动节', date: '2025-05-03' },
  { name: '劳动节', date: '2025-05-04' },
  { name: '劳动节', date: '2025-05-05' },
  { name: '劳动节', date: '2025-04-27', isWorkday: true },

  // 端午节
  { name: '端午节', date: '2025-05-31' },
  { name: '端午节', date: '2025-06-01' },
  { name: '端午节', date: '2025-06-02' },

  // 中秋节 + 国庆节
  { name: '中秋节', date: '2025-10-01' },
  { name: '国庆节', date: '2025-10-02' },
  { name: '国庆节', date: '2025-10-03' },
  { name: '国庆节', date: '2025-10-04' },
  { name: '国庆节', date: '2025-10-05' },
  { name: '国庆节', date: '2025-10-06' },
  { name: '国庆节', date: '2025-10-07' },
  { name: '国庆节', date: '2025-10-08' },
  { name: '国庆节', date: '2025-09-28', isWorkday: true },
  { name: '国庆节', date: '2025-10-11', isWorkday: true },

  // === 2026 年 ===
  // 元旦：1月1日至3日放假调休，共3天。1月4日（周日）补班
  { name: '元旦', date: '2026-01-01' },
  { name: '元旦', date: '2026-01-02' },
  { name: '元旦', date: '2026-01-03' },
  { name: '元旦', date: '2026-01-04', isWorkday: true },

  // 春节：2月15日至23日放假调休，共9天。2月14日、2月28日补班
  { name: '春节', date: '2026-02-15' },
  { name: '春节', date: '2026-02-16' },
  { name: '春节', date: '2026-02-17' },
  { name: '春节', date: '2026-02-18' },
  { name: '春节', date: '2026-02-19' },
  { name: '春节', date: '2026-02-20' },
  { name: '春节', date: '2026-02-21' },
  { name: '春节', date: '2026-02-22' },
  { name: '春节', date: '2026-02-23' },
  { name: '春节', date: '2026-02-14', isWorkday: true },
  { name: '春节', date: '2026-02-28', isWorkday: true },

  // 清明节：4月4日至6日放假，共3天
  { name: '清明节', date: '2026-04-04' },
  { name: '清明节', date: '2026-04-05' },
  { name: '清明节', date: '2026-04-06' },

  // 劳动节：5月1日至5月5日放假调休，共5天。5月9日（周六）补班
  { name: '劳动节', date: '2026-05-01' },
  { name: '劳动节', date: '2026-05-02' },
  { name: '劳动节', date: '2026-05-03' },
  { name: '劳动节', date: '2026-05-04' },
  { name: '劳动节', date: '2026-05-05' },
  { name: '劳动节', date: '2026-05-09', isWorkday: true },

  // 端午节：6月19日至21日放假，共3天
  { name: '端午节', date: '2026-06-19' },
  { name: '端午节', date: '2026-06-20' },
  { name: '端午节', date: '2026-06-21' },

  // 中秋节：9月25日至27日放假，共3天
  { name: '中秋节', date: '2026-09-25' },
  { name: '中秋节', date: '2026-09-26' },
  { name: '中秋节', date: '2026-09-27' },

  // 国庆节：10月1日至7日放假调休，共7天。9月20日（周日）、10月10日（周六）补班
  { name: '国庆节', date: '2026-10-01' },
  { name: '国庆节', date: '2026-10-02' },
  { name: '国庆节', date: '2026-10-03' },
  { name: '国庆节', date: '2026-10-04' },
  { name: '国庆节', date: '2026-10-05' },
  { name: '国庆节', date: '2026-10-06' },
  { name: '国庆节', date: '2026-10-07' },
  { name: '国庆节', date: '2026-09-20', isWorkday: true },
  { name: '国庆节', date: '2026-10-10', isWorkday: true },

  // === 2027 年 ===
  // 元旦：1月1日至3日放假，共3天
  { name: '元旦', date: '2027-01-01' },
  { name: '元旦', date: '2027-01-02' },
  { name: '元旦', date: '2027-01-03' },

  // 春节：2月5日至13日放假调休，共9天。1月31日（周日）、2月14日（周日）补班
  { name: '春节', date: '2027-02-05' },
  { name: '春节', date: '2027-02-06' },
  { name: '春节', date: '2027-02-07' },
  { name: '春节', date: '2027-02-08' },
  { name: '春节', date: '2027-02-09' },
  { name: '春节', date: '2027-02-10' },
  { name: '春节', date: '2027-02-11' },
  { name: '春节', date: '2027-02-12' },
  { name: '春节', date: '2027-02-13' },
  { name: '春节', date: '2027-01-31', isWorkday: true },
  { name: '春节', date: '2027-02-14', isWorkday: true },

  // 清明节：4月3日至5日放假，共3天
  { name: '清明节', date: '2027-04-03' },
  { name: '清明节', date: '2027-04-04' },
  { name: '清明节', date: '2027-04-05' },

  // 劳动节：5月1日至5日放假调休，共5天。5月8日（周六）补班
  { name: '劳动节', date: '2027-05-01' },
  { name: '劳动节', date: '2027-05-02' },
  { name: '劳动节', date: '2027-05-03' },
  { name: '劳动节', date: '2027-05-04' },
  { name: '劳动节', date: '2027-05-05' },
  { name: '劳动节', date: '2027-05-08', isWorkday: true },

  // 端午节：6月9日放假，共1天
  { name: '端午节', date: '2027-06-09' },

  // 中秋节：9月15日放假，共1天
  { name: '中秋节', date: '2027-09-15' },

  // 国庆节：10月1日至7日放假调休，共7天。9月26日（周日）、10月9日（周六）补班
  { name: '国庆节', date: '2027-10-01' },
  { name: '国庆节', date: '2027-10-02' },
  { name: '国庆节', date: '2027-10-03' },
  { name: '国庆节', date: '2027-10-04' },
  { name: '国庆节', date: '2027-10-05' },
  { name: '国庆节', date: '2027-10-06' },
  { name: '国庆节', date: '2027-10-07' },
  { name: '国庆节', date: '2027-09-26', isWorkday: true },
  { name: '国庆节', date: '2027-10-09', isWorkday: true },
];

// 按日期索引的 Map，快速查询
const holidayMap = new Map<string, HolidayInfo>();
for (const h of holidays) {
  holidayMap.set(h.date, h);
}

// --- 动态节假日（运行时覆盖静态基线：在线拉取 + DB 推送覆盖，持久化见 holiday-store.ts） ---
// 在线数据源：NateScarlet/holiday-cn（基于国务院办公厅通知，MIT 协议）
// cdn.jsdelivr.net 在部分网络（如国内 VPS）不可达，按序回退到镜像源
export const HOLIDAY_CN_BASES = [
  'https://cdn.jsdelivr.net/gh/NateScarlet/holiday-cn@master',
  'https://fastly.jsdelivr.net/gh/NateScarlet/holiday-cn@master',
  'https://gcore.jsdelivr.net/gh/NateScarlet/holiday-cn@master',
  'https://testingcf.jsdelivr.net/gh/NateScarlet/holiday-cn@master',
];

const dynamicHolidayMap = new Map<string, HolidayInfo>();
const loadedYears = new Set<number>();
/** 每年动态条目的日期索引，支持按年整体替换/清除 */
const dynamicYearDates = new Map<number, string[]>();
/** 该年动态数据的来源：push=接口推送，fetch=在线拉取 */
const dynamicYearSources = new Map<number, 'push' | 'fetch'>();
/** 拉取失败年份的冷却表：避免每个请求都重试不可达的网络（10 分钟后允许重试） */
const fetchFailedAt = new Map<number, number>();
const FETCH_RETRY_COOLDOWN_MS = 10 * 60 * 1000;

/** 把 holiday-cn 的 days 数组解析为 HolidayInfo[]（纯函数，便于单元测试） */
export function parseHolidayCnDays(days: unknown): HolidayInfo[] {
  if (!Array.isArray(days)) return [];
  const result: HolidayInfo[] = [];
  for (const d of days) {
    if (!d || typeof d !== 'object') continue;
    const day = d as HolidayCnDay;
    if (
      typeof day.name !== 'string' ||
      typeof day.date !== 'string' ||
      typeof day.isOffDay !== 'boolean' ||
      !/^\d{4}-\d{2}-\d{2}$/.test(day.date)
    ) {
      continue;
    }
    result.push(day.isOffDay ? { name: day.name, date: day.date } : { name: day.name, date: day.date, isWorkday: true });
  }
  return result;
}

/** 从单个镜像源拉取某一年的法定节假日（best-effort：失败返回 null，不抛错） */
export async function fetchHolidaysFromBase(base: string, year: number, timeoutMs = 3000): Promise<HolidayInfo[] | null> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const res = await fetch(`${base}/${year}.json`, { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) return null;
    const json = (await res.json()) as { days?: unknown };
    const days = parseHolidayCnDays(json.days);
    return days.length > 0 ? days : null;
  } catch {
    return null;
  }
}

export interface HolidayFetchResult {
  days: HolidayInfo[];
  source: string; // 命中的镜像源 host
}

/** 多源依次拉取某一年的法定节假日（首个成功即返回；全部失败返回 null） */
export async function fetchHolidaysForYear(year: number, timeoutMs = 3000): Promise<HolidayFetchResult | null> {
  for (const base of HOLIDAY_CN_BASES) {
    const days = await fetchHolidaysFromBase(base, year, timeoutMs);
    if (days) {
      return { days, source: new URL(base).host };
    }
  }
  return null;
}

/**
 * 用一份完整年份的节假日数据覆盖内存缓存（接口推送与在线拉取共用的入口）。
 * 该年份随后被标记为已加载：ensureHolidaysLoaded 不会再对它发起网络拉取，
 * 因此推送的数据不会被后续自动拉取覆盖；要重新拉取请先 clearDynamicHolidayYear。
 */
export function applyHolidayDays(year: number, days: HolidayInfo[], source: 'push' | 'fetch' = 'push'): void {
  clearDynamicHolidayYear(year);
  const dates: string[] = [];
  for (const day of days) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day.date)) continue;
    dynamicHolidayMap.set(day.date, day);
    dates.push(day.date);
  }
  dynamicYearDates.set(year, dates);
  dynamicYearSources.set(year, source);
  loadedYears.add(year);
  fetchFailedAt.delete(year);
}

/** 清除某一年的动态数据并解除“已加载”标记（下一次 ensureHolidaysLoaded 会重新拉取） */
export function clearDynamicHolidayYear(year: number): void {
  for (const date of dynamicYearDates.get(year) ?? []) {
    dynamicHolidayMap.delete(date);
  }
  dynamicYearDates.delete(year);
  dynamicYearSources.delete(year);
  loadedYears.delete(year);
}

export type HolidayYearSource = 'override' | 'fetched' | 'static' | 'none';

/** 某一年当前生效的完整节假日数据（动态优先、回退静态基线），供查询接口展示 */
export function getHolidayDaysForYear(year: number): { source: HolidayYearSource; days: HolidayInfo[] } {
  const dates = dynamicYearDates.get(year);
  if (dates && dates.length > 0) {
    const days = dates
      .map(date => dynamicHolidayMap.get(date))
      .filter((day): day is HolidayInfo => Boolean(day))
      .sort((a, b) => a.date.localeCompare(b.date));
    return { source: dynamicYearSources.get(year) === 'fetch' ? 'fetched' : 'override', days };
  }
  const prefix = `${year}-`;
  const days = [...holidayMap.entries()]
    .filter(([date]) => date.startsWith(prefix))
    .map(([, day]) => day)
    .sort((a, b) => a.date.localeCompare(b.date));
  return { source: days.length > 0 ? 'static' : 'none', days };
}

/** 确保给定年份的节假日已加载到动态缓存（best-effort；失败年份进入冷却期，避免每个请求都重试不可达网络） */
export async function ensureHolidaysLoaded(years: number[]): Promise<void> {
  const now = Date.now();
  const missing = years.filter(year => {
    if (loadedYears.has(year)) return false;
    const failedAt = fetchFailedAt.get(year) ?? 0;
    return now - failedAt > FETCH_RETRY_COOLDOWN_MS;
  });
  if (missing.length === 0) return;
  await Promise.all(
    missing.map(async year => {
      const result = await fetchHolidaysForYear(year);
      if (!result) {
        fetchFailedAt.set(year, Date.now()); // 进入冷却期，到期后下次请求重试
        return;
      }
      applyHolidayDays(year, result.days, 'fetch');
    }),
  );
}

/** 查询某日期是否为法定节假日（优先动态拉取数据，回退到静态基线） */
export function getHolidayInfo(date: string): HolidayInfo | undefined {
  return dynamicHolidayMap.get(date) ?? holidayMap.get(date);
}

/** 判断某日期是否为法定节假日（非补班日；优先动态拉取数据，回退静态基线） */
export function isHoliday(date: string): boolean {
  const info = getHolidayInfo(date);
  return info !== undefined && !info.isWorkday;
}

/** 判断某日期是否为调休补班日（优先动态拉取数据，回退静态基线） */
export function isAdjustedWorkday(date: string): boolean {
  return getHolidayInfo(date)?.isWorkday === true;
}

/** 判断某日期是否为休息日（非工作日）= 法定节假日 + 普通周末 - 调休补班日 */
export function isRestDay(date: string): boolean {
  // 调休补班日 → 工作日
  if (isAdjustedWorkday(date)) return false;
  // 法定节假日 → 休息日
  if (isHoliday(date)) return true;
  // 普通周末（周六日）→ 休息日
  const d = new Date(date + 'T00:00:00');
  const day = d.getDay();
  return day === 0 || day === 6;
}

/** 获取节假日名称（优先动态拉取数据，回退静态基线） */
export function getHolidayName(date: string): string | undefined {
  return getHolidayInfo(date)?.name;
}

/** 区间覆盖的年份列表（含首尾，去重升序），供 ensureHolidaysLoaded 使用 */
export function yearsOfRange(startDate: string, endDate: string): number[] {
  const startYear = Number.parseInt(startDate.slice(0, 4), 10);
  const endYear = Number.parseInt(endDate.slice(0, 4), 10);
  if (!Number.isFinite(startYear) || !Number.isFinite(endYear) || startYear > endYear) {
    return [];
  }
  const years: number[] = [];
  for (let year = startYear; year <= endYear; year++) {
    years.push(year);
  }
  return years;
}

/** 从日期列表中筛选出休息日值班日期 */
export function filterRestDayDates(dates: string[]): string[] {
  return dates.filter(d => isRestDay(d));
}

/** 统计休息日（节假日+周末）值班次数 */
export function countRestDayDuty(dates: string[]): number {
  return dates.filter(d => isRestDay(d)).length;
}
