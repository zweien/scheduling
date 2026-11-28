import type { NextRequest } from 'next/server';
import type { AccountRole } from '@/types';
import { addApiRequestLog } from './logs';

interface ApiRequestLogActor {
  username?: string | null;
  role?: AccountRole | null;
}

interface ApiRequestLogOptions<TContext> {
  loadContext?: (request: NextRequest) => TContext | Promise<TContext>;
  getActor?: (context: TContext) => ApiRequestLogActor | null | Promise<ApiRequestLogActor | null>;
}

interface ApiErrorPayload {
  error?: {
    code?: unknown;
  };
}

async function getApiErrorCode(response: Response) {
  const contentType = response.headers.get('content-type')?.toLowerCase() ?? '';
  if (!contentType.includes('application/json')) {
    return undefined;
  }

  const payload = await response.clone().json().catch(() => null) as ApiErrorPayload | null;
  return typeof payload?.error?.code === 'string' ? payload.error.code : undefined;
}

export async function withApiRequestLog<TContext = null>(
  request: NextRequest,
  handler: (context: TContext) => Response | Promise<Response>,
  options: ApiRequestLogOptions<TContext> = {}
) {
  const context = options.loadContext
    ? await options.loadContext(request)
    : (null as TContext);

  const response = await handler(context);

  // 未解析到主体的请求（匿名探测，一律 401）不落审计行：此前每个匿名
  // 请求都会永久写入一行，文本无长度上限且无保留策略，日志表可被无
  // 凭据地无限增长。
  if (context === null || context === undefined) {
    return response;
  }

  const actor = options.getActor
    ? await options.getActor(context)
    : null;
  const errorCode = await getApiErrorCode(response);

  addApiRequestLog(
    {
      method: request.method,
      path: request.nextUrl.pathname,
      status: response.status,
      errorCode,
    },
    request,
    actor
  );

  return response;
}
