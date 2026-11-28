// src/lib/stats-range.ts
// 纯函数：把 stats 端点的多种时间参数归一化为 [start, end] 日期范围。
// 不依赖任何第三方库，便于单元测试（含闰年 2 月末尾的边界）。

export interface StatsRangeInput {
  start?: string | null;
  end?: string | null;
  year?: string | null;
  month?: string | null;
}

export interface ResolvedRange {
  start: string;
  end: string;
}

/** 查询跨度上限（含），用于防止超大区间触发海量节假日拉取（fan-out 滥用） */
export const MAX_STATS_SPAN_YEARS = 10;

/** 统计端点服务的日历年窗口：节假日数据源没有此窗口之外的年份文件。 */
export const MIN_STATS_YEAR = 2000;
export const MAX_STATS_YEAR = 2100;

/** 日历形状的 start/end 参数（与 month/year 分支保持同样的严格度）。 */
const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * 解析时间范围参数，优先级：start+end > month > year。
 * 返回 null 表示参数缺失或非法（调用方应回 400）。
 */
export function resolveStatsRange(input: StatsRangeInput): ResolvedRange | null {
  const { start, end, year, month } = input;

  if (start && end) {
    // 与 month/year 分支一致：只接受日历形状的输入。
    // 此前该分支原样放行任意字符串，`1e30` 这类指数形年份会进入
    // holidayYearsForRange 的不终止循环（y+1 在 2^53 以上等于 y）。
    if (!DATE_PATTERN.test(start) || !DATE_PATTERN.test(end)) return null;
    const startYear = Number(start.slice(0, 4));
    const endYear = Number(end.slice(0, 4));
    if (startYear > endYear) return null;
    if (startYear < MIN_STATS_YEAR || endYear > MAX_STATS_YEAR) return null;
    if (endYear - startYear + 1 > MAX_STATS_SPAN_YEARS) return null;
    return { start, end };
  }

  if (month) {
    const m = /^(\d{4})-(\d{2})$/.exec(month);
    if (!m) return null;
    const yearNum = Number(m[1]);
    const monthNum = Number(m[2]);
    if (monthNum < 1 || monthNum > 12) return null;
    if (yearNum < MIN_STATS_YEAR || yearNum > MAX_STATS_YEAR) return null;
    // day=0 取上月最后一天 → 即本月最后一天（自动处理闰年）
    const lastDay = new Date(yearNum, monthNum, 0).getDate();
    return {
      start: `${m[1]}-${m[2]}-01`,
      end: `${m[1]}-${m[2]}-${String(lastDay).padStart(2, '0')}`,
    };
  }

  if (year) {
    if (!/^\d{4}$/.test(year)) return null;
    const yearNum = Number(year);
    if (yearNum < MIN_STATS_YEAR || yearNum > MAX_STATS_YEAR) return null;
    return { start: `${year}-01-01`, end: `${year}-12-31` };
  }

  return null;
}

/**
 * 计算某个 [start, end] 区间需要预加载节假日的年份列表。
 *
 * - 返回 [startYear-1 .. endYear+1]：holiday-cn 会把跨年边界的日期
 *   （如 2011-12-31）存进相邻年份文件（2012.json），需多加载相邻年。
 * - 只接受安全整数日历年：Number() 会接受 `1e30` 这类指数形字符串，
 *   而双精度浮点在 2^53 及以上无法表示 +1（y+1 === y），此前的
 *   `y++` 循环因此永不终止，单个请求即可挂死整个进程。
 * - 跨度超过 MAX_STATS_SPAN_YEARS 返回 null。
 */
export function holidayYearsForRange(start: string, end: string): number[] | null {
  const startYear = Number(start.slice(0, 4));
  const endYear = Number(end.slice(0, 4));
  if (!Number.isSafeInteger(startYear) || !Number.isSafeInteger(endYear)) return null;
  if (startYear < MIN_STATS_YEAR || endYear > MAX_STATS_YEAR || startYear > endYear) return null;
  if (endYear - startYear + 1 > MAX_STATS_SPAN_YEARS) return null;

  const years: number[] = [];
  // 计数循环：按构造最多 MAX_STATS_SPAN_YEARS + 2 次迭代，不依赖浮点自增。
  for (let offset = -1; offset <= endYear - startYear + 1; offset += 1) {
    years.push(startYear + offset);
  }
  return [...new Set(years)];
}
