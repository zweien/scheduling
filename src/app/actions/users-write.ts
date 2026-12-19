'use server';

import {
  createUser,
  deleteUser,
  deleteUsers,
  getActiveUsers,
  getActiveUsersByHolidayOrder,
  getUserById,
  reorderUsers,
  reorderUsersByHolidayOrder,
  setUserActive,
  updateUserProfile,
} from '@/lib/users';
import { DUTY_ORDER_LOG_TARGETS, formatDutyOrderNames } from '@/lib/duty-order';
import { requireAdmin } from '@/lib/auth';
import { addWebLog } from '@/lib/logs';
import { revalidatePath } from 'next/cache';
import type { UserCategory, UserOrganization } from '@/types';

export async function addUser(name: string) {
  const account = await requireAdmin();
  const user = createUser(name);
  await addWebLog('add_user', `人员: ${name}`, undefined, undefined, {
    username: account.username,
    role: account.role,
  });
  revalidatePath('/dashboard');
  return user;
}

export async function createDutyUser(input: {
  name: string;
  organization: UserOrganization;
  category: UserCategory;
  notes: string;
  avatarInitial: string;
}) {
  const account = await requireAdmin();

  if (!input.name.trim()) {
    return { success: false, error: '姓名不能为空' };
  }

  const user = createUser(input.name.trim(), {
    organization: input.organization,
    category: input.category,
    notes: input.notes,
    avatarInitial: input.avatarInitial,
  });

  await addWebLog('add_user', `人员: ${user.name}`, undefined, `${user.organization}/${user.category}`, {
    username: account.username,
    role: account.role,
  });

  revalidatePath('/dashboard/users');
  return { success: true, user };
}

export async function removeUser(id: number, name: string) {
  const account = await requireAdmin();
  deleteUser(id);
  await addWebLog('delete_user', `人员: ${name}`, undefined, undefined, {
    username: account.username,
    role: account.role,
  });
  revalidatePath('/dashboard');
}

export async function removeUsers(ids: number[]) {
  const account = await requireAdmin();
  const users = ids
    .map(id => getUserById(id))
    .filter((user): user is NonNullable<typeof user> => Boolean(user));

  if (users.length === 0) {
    return { success: true, deletedCount: 0 };
  }

  deleteUsers(users.map(user => user.id));
  await addWebLog(
    'delete_users',
    `批量删除人员 ${users.length} 名`,
    undefined,
    users.map(user => user.name).join('、'),
    {
      username: account.username,
      role: account.role,
    }
  );
  revalidatePath('/dashboard');
  revalidatePath('/dashboard/users');

  return { success: true, deletedCount: users.length };
}

// 两条顺序的日志都记调整前后的在职名单（即生效的轮转顺序），与接口调序一致
export async function updateUserOrder(userIds: number[]) {
  const account = await requireAdmin();
  const before = getActiveUsers();
  reorderUsers(userIds);
  await addWebLog('reorder_users', DUTY_ORDER_LOG_TARGETS.normal, formatDutyOrderNames(before), formatDutyOrderNames(getActiveUsers()), {
    username: account.username,
    role: account.role,
  });
  revalidatePath('/dashboard');
}

export async function updateUserHolidayOrder(userIds: number[]) {
  const account = await requireAdmin();
  const before = getActiveUsersByHolidayOrder();
  reorderUsersByHolidayOrder(userIds);
  await addWebLog('reorder_users', DUTY_ORDER_LOG_TARGETS.holiday, formatDutyOrderNames(before), formatDutyOrderNames(getActiveUsersByHolidayOrder()), {
    username: account.username,
    role: account.role,
  });
  revalidatePath('/dashboard/users');
}

export async function updateUserActiveAction(id: number, isActive: boolean) {
  const account = await requireAdmin();
  const user = getUserById(id);
  if (!user) return;

  setUserActive(id, isActive);
  await addWebLog('toggle_user_active', `人员: ${user.name}`, isActive ? '不参与' : '参与', isActive ? '参与' : '不参与', {
    username: account.username,
    role: account.role,
  });
  revalidatePath('/dashboard');
  revalidatePath('/dashboard/users');
}

export async function updateDutyUserProfile(input: {
  id: number;
  name: string;
  organization: UserOrganization;
  category: UserCategory;
  notes: string;
  avatarInitial: string;
}) {
  const account = await requireAdmin();
  const current = getUserById(input.id);

  if (!current) {
    return { success: false, error: '人员不存在' };
  }

  if (!input.name.trim()) {
    return { success: false, error: '姓名不能为空' };
  }

  const updated = updateUserProfile(input.id, {
    name: input.name.trim(),
    organization: input.organization,
    category: input.category,
    notes: input.notes,
    avatarInitial: input.avatarInitial,
  });

  await addWebLog(
    'update_user_profile',
    `人员: ${current.name}`,
    `${current.organization}/${current.category}/${current.notes ?? ''}`,
    `${updated?.organization}/${updated?.category}/${updated?.notes ?? ''}/${updated?.avatar_initial ?? ''}`,
    { username: account.username, role: account.role }
  );

  revalidatePath('/dashboard/users');
  return { success: true, user: updated };
}
