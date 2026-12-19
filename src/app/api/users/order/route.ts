import { NextRequest, NextResponse } from 'next/server';
import { authenticateApiRequest, canWriteWithApiToken } from '@/lib/api-auth';
import { apiError } from '@/lib/api-errors';
import { withApiRequestLog } from '@/lib/api-logging';
import { addApiLog } from '@/lib/logs';
import {
  DUTY_ORDER_LOG_TARGETS,
  formatDutyOrderNames,
  parseDutyOrderType,
  validateDutyOrderUserIds,
} from '@/lib/duty-order';
import { applyDutyOrder, getAllUsers } from '@/lib/users';

export const dynamic = 'force-dynamic';

/**
 * 整表覆盖某条值班顺序（平常顺序 / 节日顺序）。
 * 请求体 { order: "normal" | "holiday", userIds: [在职人员 id，按新顺序] }，
 * 名单必须恰好是在职值班员全体；停用人员不接受，由服务端排在最后。
 */
export async function PATCH(request: NextRequest) {
  return withApiRequestLog(
    request,
    async auth => {
      if (!auth) {
        return apiError(401, 'UNAUTHORIZED', 'Invalid or disabled token');
      }
      if (!canWriteWithApiToken(auth)) {
        return apiError(403, 'FORBIDDEN', 'Write access requires admin role');
      }

      const body = await request.json().catch(() => null) as { order?: unknown; userIds?: unknown } | null;
      const orderType = parseDutyOrderType(body?.order);
      if (!orderType) {
        return apiError(400, 'INVALID_INPUT', 'order must be "normal" or "holiday"');
      }

      const validation = validateDutyOrderUserIds(body?.userIds, getAllUsers());
      if (!validation.ok) {
        return apiError(validation.status, validation.code, validation.message);
      }

      const { before, after, changed } = applyDutyOrder(orderType, validation.userIds);
      // 名单与当前顺序相同（如超时后重试）不写业务日志，避免刷出重复记录
      if (changed) {
        addApiLog(
          'reorder_users',
          DUTY_ORDER_LOG_TARGETS[orderType],
          formatDutyOrderNames(before),
          formatDutyOrderNames(after),
          request,
          {
            username: `token:${auth.token.name}`,
            role: auth.account.role,
          }
        );
      }

      return NextResponse.json({
        order: orderType,
        users: after.map(user => ({ id: user.id, name: user.name })),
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
