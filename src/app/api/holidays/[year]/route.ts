import { NextRequest, NextResponse } from 'next/server';
import { authenticateApiRequest, canWriteWithApiToken } from '@/lib/api-auth';
import { apiError } from '@/lib/api-errors';
import { withApiRequestLog } from '@/lib/api-logging';
import { addApiLog } from '@/lib/logs';
import { getHolidayDaysForYear, parseHolidayCnDays, type HolidayInfo } from '@/lib/holidays';
import { deleteHolidayYear, getHolidayYearFromDb, loadHolidaysFromDb, upsertHolidayYear } from '@/lib/holiday-store';

export const dynamic = 'force-dynamic';

/**
 * 指定年度的法定节假日数据管理。
 * GET：查询当前生效的数据（任意 token）；PUT：推送整年数据（admin，holiday-cn 格式）；
 * DELETE：清除该年的持久化覆盖（admin，回退静态基线）。
 * PUT 不依赖服务器外网，是 VPS 无法访问镜像源时的保底更新手段。
 */
type Params = { params: Promise<{ year: string }> };

function parseYear(raw: string): number | null {
  if (!/^\d{4}$/.test(raw)) return null;
  return Number.parseInt(raw, 10);
}

/** 日志用摘要：天数 + 补班天数，完整明细在 holiday_data 表里 */
function summarizeDays(days: HolidayInfo[]): string {
  const workdays = days.filter(day => day.isWorkday).length;
  return `${days.length} 天（含补班 ${workdays} 天）`;
}

export async function GET(request: NextRequest, { params }: Params) {
  return withApiRequestLog(
    request,
    async auth => {
      if (!auth) {
        return apiError(401, 'UNAUTHORIZED', 'Invalid or disabled token');
      }

      const { year: raw } = await params;
      const year = parseYear(raw);
      if (year === null) {
        return apiError(400, 'INVALID_INPUT', 'year must be a 4-digit number (e.g. 2027)');
      }

      // DB 中已保存的年份先载入内存（同步、无网络请求），保证重启后 GET 仍能看到推送数据
      loadHolidaysFromDb([year]);
      const { source, days } = getHolidayDaysForYear(year);

      return NextResponse.json({ year, source, count: days.length, days });
    },
    {
      loadContext: authenticateApiRequest,
      getActor: auth => auth
        ? {
          username: `token:${auth.token.name}`,
          role: auth.account.role,
        }
        : {
          username: 'anonymous',
          role: null,
        },
    }
  );
}

export async function PUT(request: NextRequest, { params }: Params) {
  return withApiRequestLog(
    request,
    async auth => {
      if (!auth) {
        return apiError(401, 'UNAUTHORIZED', 'Invalid or disabled token');
      }
      if (!canWriteWithApiToken(auth)) {
        return apiError(403, 'FORBIDDEN', 'Write access requires admin role');
      }

      const { year: raw } = await params;
      const year = parseYear(raw);
      if (year === null) {
        return apiError(400, 'INVALID_INPUT', 'year must be a 4-digit number (e.g. 2027)');
      }

      // 接受 holiday-cn 原生格式，可直接把上游 JSON 原样转发进来
      const body = await request.json().catch(() => null) as { days?: unknown } | null;
      const days = parseHolidayCnDays(body?.days);
      if (days.length === 0) {
        return apiError(400, 'INVALID_INPUT', 'body must be holiday-cn JSON: {"days":[{"name":"...","date":"YYYY-MM-DD","isOffDay":true}]}');
      }
      const mismatched = days.filter(day => !day.date.startsWith(`${year}-`));
      if (mismatched.length > 0) {
        return apiError(400, 'INVALID_INPUT', `days contain dates outside ${year}: ${mismatched.slice(0, 3).map(day => day.date).join('、')}`);
      }

      const before = getHolidayYearFromDb(year);
      upsertHolidayYear(year, days, 'push');
      addApiLog(
        'update_holidays',
        `法定节假日 ${year} 年`,
        before ? `${summarizeDays(before.days)}（${before.source}）` : '（无）',
        `${summarizeDays(days)}（push）`,
        request,
        {
          username: `token:${auth.token.name}`,
          role: auth.account.role,
        }
      );

      return NextResponse.json({ year, source: 'push', count: days.length });
    },
    {
      loadContext: authenticateApiRequest,
      getActor: auth => auth
        ? {
          username: `token:${auth.token.name}`,
          role: auth.account.role,
        }
        : {
          username: 'anonymous',
          role: null,
        },
    }
  );
}

export async function DELETE(request: NextRequest, { params }: Params) {
  return withApiRequestLog(
    request,
    async auth => {
      if (!auth) {
        return apiError(401, 'UNAUTHORIZED', 'Invalid or disabled token');
      }
      if (!canWriteWithApiToken(auth)) {
        return apiError(403, 'FORBIDDEN', 'Write access requires admin role');
      }

      const { year: raw } = await params;
      const year = parseYear(raw);
      if (year === null) {
        return apiError(400, 'INVALID_INPUT', 'year must be a 4-digit number (e.g. 2027)');
      }

      const before = getHolidayYearFromDb(year);
      const removed = deleteHolidayYear(year);
      if (removed) {
        addApiLog(
          'update_holidays',
          `法定节假日 ${year} 年`,
          `${summarizeDays(before?.days ?? [])}（${before?.source ?? 'push'}）`,
          '（已清除，回退静态基线）',
          request,
          {
            username: `token:${auth.token.name}`,
            role: auth.account.role,
          }
        );
      }

      const { source } = getHolidayDaysForYear(year);
      return NextResponse.json({ year, removed, source });
    },
    {
      loadContext: authenticateApiRequest,
      getActor: auth => auth
        ? {
          username: `token:${auth.token.name}`,
          role: auth.account.role,
        }
        : {
          username: 'anonymous',
          role: null,
        },
    }
  );
}
