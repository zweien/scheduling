// src/lib/duty-order.ts
// 值班顺序（平常顺序 / 节日顺序）的调序规则：纯函数、不依赖数据库，便于单测。
import type { User } from '@/types';

export type DutyOrderType = 'normal' | 'holiday';

/** 调序日志的目标文案，接口与后台拖拽共用 */
export const DUTY_ORDER_LOG_TARGETS: Record<DutyOrderType, string> = {
  normal: '人员排序',
  holiday: '值班员节日顺序',
};

export function parseDutyOrderType(value: unknown): DutyOrderType | null {
  return value === 'normal' || value === 'holiday' ? value : null;
}

function orderValue(orderType: DutyOrderType, user: User) {
  // 存量数据的节日顺序以平常顺序初始化，空值同样回退平常顺序
  return orderType === 'holiday' ? user.holiday_sort_order ?? user.sort_order : user.sort_order;
}

/** 全员按某条顺序排列；同序号时依次以平常顺序、id 稳定排序 */
export function sortUsersByDutyOrder(orderType: DutyOrderType, users: User[]): User[] {
  return [...users].sort(
    (left, right) =>
      orderValue(orderType, left) - orderValue(orderType, right) ||
      left.sort_order - right.sort_order ||
      left.id - right.id
  );
}

/** 某条顺序当前生效的轮转顺序：仅在职值班员 */
export function getActiveUsersInDutyOrder(orderType: DutyOrderType, users: User[]): User[] {
  return sortUsersByDutyOrder(orderType, users).filter(user => Boolean(user.is_active));
}

/** 写入某条顺序的完整名单：在职名单在前，停用人员保持原相对顺序排在所有在职人员之后 */
export function resolveDutyOrderUserIds(
  orderType: DutyOrderType,
  users: User[],
  activeUserIds: number[]
): number[] {
  const inactiveIds = sortUsersByDutyOrder(orderType, users)
    .filter(user => !user.is_active)
    .map(user => user.id);
  return [...activeUserIds, ...inactiveIds];
}

export function formatDutyOrderNames(users: User[]): string {
  return users.map(user => user.name).join('、');
}

/** 报错里的「姓名(id)」，同名人员也能分辨 */
function describeUser(user: User) {
  return `${user.name}(${user.id})`;
}

export type DutyOrderValidation =
  | { ok: true; userIds: number[] }
  | { ok: false; status: 400 | 404; code: 'INVALID_INPUT' | 'NOT_FOUND'; message: string };

/**
 * 校验调序请求的名单：必须恰好是在职值班员全体、各出现一次。
 * 停用人员不接受（由服务端沉底）；不存在的 ID 与其他接口一致按 404 返回。
 */
export function validateDutyOrderUserIds(input: unknown, users: User[]): DutyOrderValidation {
  if (!Array.isArray(input)) {
    return { ok: false, status: 400, code: 'INVALID_INPUT', message: 'userIds is required and must be an array' };
  }
  if (input.some(id => !Number.isSafeInteger(id) || (id as number) <= 0)) {
    return { ok: false, status: 400, code: 'INVALID_INPUT', message: 'userIds must contain integer user IDs' };
  }

  const userIds = input as number[];
  const userById = new Map(users.map(user => [user.id, user]));
  const unknownIds = userIds.filter(id => !userById.has(id));
  if (unknownIds.length > 0) {
    return {
      ok: false,
      status: 404,
      code: 'NOT_FOUND',
      message: `User not found: ${unknownIds.join(', ')}`,
    };
  }

  const seen = new Set<number>();
  const duplicates: string[] = [];
  for (const id of userIds) {
    if (seen.has(id)) {
      duplicates.push(describeUser(userById.get(id)!));
    }
    seen.add(id);
  }
  if (duplicates.length > 0) {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_INPUT',
      message: `userIds must not contain duplicates: ${duplicates.join('; ')}`,
    };
  }

  const inactive = userIds.filter(id => !userById.get(id)!.is_active).map(id => describeUser(userById.get(id)!));
  const missing = users
    .filter(user => Boolean(user.is_active) && !seen.has(user.id))
    .map(describeUser);
  const problems: string[] = [];
  if (missing.length > 0) {
    problems.push(`missing: ${missing.join('; ')}`);
  }
  if (inactive.length > 0) {
    problems.push(`inactive: ${inactive.join('; ')}`);
  }
  if (problems.length > 0) {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_INPUT',
      message: `userIds must list every active user exactly once; ${problems.join('; ')}`,
    };
  }

  return { ok: true, userIds };
}
