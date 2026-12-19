import { NextRequest, NextResponse } from 'next/server';
import { authenticateApiRequest, canWriteWithApiToken } from '@/lib/api-auth';
import { apiError } from '@/lib/api-errors';
import { withApiRequestLog } from '@/lib/api-logging';
import { addApiLog } from '@/lib/logs';
import { HOLIDAY_CN_BASES } from '@/lib/holidays';
import { getHolidayYearFromDb, refreshHolidayYear } from '@/lib/holiday-store';

export const dynamic = 'force-dynamic';

/**
 * 让服务器从 holiday-cn 镜像源强制刷新指定年度的节假日数据（admin）。
 * 多源依次回退（cdn/fastly/gcore/testingcf jsdelivr），成功后落 DB 持久化；
 * 全部失败返回 502 并列出各源明细，便于诊断服务器外网状况。
 */
type Params = { params: Promise<{ year: string }> };

function summarizeDays(days: { isWorkday?: boolean }[]): string {
  const workdays = days.filter(day => day.isWorkday).length;
  return `${days.length} 天（含补班 ${workdays} 天）`;
}

export async function POST(request: NextRequest, { params }: Params) {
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
      if (!/^\d{4}$/.test(raw)) {
        return apiError(400, 'INVALID_INPUT', 'year must be a 4-digit number (e.g. 2027)');
      }
      const year = Number.parseInt(raw, 10);

      const before = getHolidayYearFromDb(year);
      const result = await refreshHolidayYear(year);
      if (!result.ok) {
        const detail = result.attempts.map(attempt => `${attempt.source}: ${attempt.detail}`).join('; ');
        return apiError(502, 'FETCH_FAILED', `全部 ${HOLIDAY_CN_BASES.length} 个镜像源拉取失败：${detail}`);
      }

      addApiLog(
        'update_holidays',
        `法定节假日 ${year} 年`,
        before ? `${summarizeDays(before.days)}（${before.source}）` : '（无）',
        `${summarizeDays(result.days)}（fetch:${result.source}）`,
        request,
        {
          username: `token:${auth.token.name}`,
          role: auth.account.role,
        }
      );

      return NextResponse.json({
        year,
        source: result.source,
        count: result.days.length,
        attempts: result.attempts,
      });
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
