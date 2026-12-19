// src/lib/users.ts
import db from './db';
import { resolveDutyOrderUserIds, type DutyOrderType } from './duty-order';
import type { DutyUserImportRow, User, UserCategory, UserOrganization } from '@/types';

// 姓名/备注是短标签：每个名册读取都会整行序列化（排班读取还按值班天数逐行复制
// 用户记录），超长文本会持久放大读取代价。与 duty-users-import.ts 的限制保持一致。
const MAX_NAME_LENGTH = 100;
const MAX_NOTES_LENGTH = 2000;
const MAX_AVATAR_INITIAL_LENGTH = 2;

function normalizeAvatarInitial(avatarInitial: string | undefined | null): string {
  return avatarInitial?.trim() ?? '';
}

export function assertUserTextLengths(
  name: string,
  notes: string | undefined | null,
  avatarInitial?: string | null
): void {
  if (name.length > MAX_NAME_LENGTH) {
    throw new Error(`姓名不能超过 ${MAX_NAME_LENGTH} 个字符`);
  }
  if ((notes?.length ?? 0) > MAX_NOTES_LENGTH) {
    throw new Error(`备注不能超过 ${MAX_NOTES_LENGTH} 个字符`);
  }
  if (normalizeAvatarInitial(avatarInitial).length > MAX_AVATAR_INITIAL_LENGTH) {
    throw new Error(`头像缩写最多 ${MAX_AVATAR_INITIAL_LENGTH} 个字符`);
  }
}

export interface UserFilters {
  search?: string;
  organization?: UserOrganization | '';
  category?: UserCategory | '';
  status?: 'active' | 'inactive' | '';
}

export function getAllUsers(): User[] {
  return db.prepare('SELECT * FROM users ORDER BY sort_order').all() as User[];
}

export function getActiveUsers(): User[] {
  return db.prepare('SELECT * FROM users WHERE is_active = 1 ORDER BY sort_order').all() as User[];
}

/** 按节日顺序返回在职值班员（仅法定节日值班日轮转使用） */
export function getActiveUsersByHolidayOrder(): User[] {
  return db
    .prepare('SELECT * FROM users WHERE is_active = 1 ORDER BY holiday_sort_order, sort_order')
    .all() as User[];
}

export function getUserById(id: number): User | undefined {
  return db.prepare('SELECT * FROM users WHERE id = ?').get(id) as User | undefined;
}

export function getUserByName(name: string): User | undefined {
  return db.prepare('SELECT * FROM users WHERE name = ?').get(name.trim()) as User | undefined;
}

export function createUser(name: string, details?: {
  organization?: UserOrganization;
  category?: UserCategory;
  notes?: string;
  avatarInitial?: string;
}): User {
  assertUserTextLengths(name, details?.notes, details?.avatarInitial);

  const maxOrder = db.prepare('SELECT MAX(sort_order) as max FROM users').get() as { max: number | null };
  const sortOrder = (maxOrder?.max ?? 0) + 1;
  const maxHolidayOrder = db.prepare('SELECT MAX(holiday_sort_order) as max FROM users').get() as {
    max: number | null;
  };
  const holidaySortOrder = (maxHolidayOrder?.max ?? 0) + 1;
  const result = db.prepare(`
    INSERT INTO users (name, organization, category, notes, avatar_initial, sort_order, holiday_sort_order, is_active)
    VALUES (?, ?, ?, ?, ?, ?, ?, 1)
  `).run(
    name,
    details?.organization ?? 'W',
    details?.category ?? 'W',
    details?.notes?.trim() ?? '',
    normalizeAvatarInitial(details?.avatarInitial),
    sortOrder,
    holidaySortOrder
  );
  return getUserById(result.lastInsertRowid as number)!;
}

export function deleteUser(id: number): void {
  const transaction = db.transaction(() => {
    // 先删除该用户的所有排班记录
    db.prepare('DELETE FROM schedules WHERE user_id = ?').run(id);
    // 再删除用户
    db.prepare('DELETE FROM users WHERE id = ?').run(id);
  });
  transaction();
}

export function deleteUsers(userIds: number[]): void {
  if (userIds.length === 0) {
    return;
  }

  const deleteSchedules = db.prepare('DELETE FROM schedules WHERE user_id = ?');
  const deleteUsersStatement = db.prepare('DELETE FROM users WHERE id = ?');

  const transaction = db.transaction(() => {
    userIds.forEach(userId => {
      deleteSchedules.run(userId);
      deleteUsersStatement.run(userId);
    });
  });

  transaction();
}

export function reorderUsers(userIds: number[]): void {
  const update = db.prepare('UPDATE users SET sort_order = ? WHERE id = ?');
  const transaction = db.transaction(() => {
    userIds.forEach((id, index) => {
      update.run(index + 1, id);
    });
  });
  transaction();
}

export function reorderUsersByHolidayOrder(userIds: number[]): void {
  const update = db.prepare('UPDATE users SET holiday_sort_order = ? WHERE id = ?');
  const transaction = db.transaction(() => {
    userIds.forEach((id, index) => {
      update.run(index + 1, id);
    });
  });
  transaction();
}

/** 某条顺序当前生效的轮转顺序（仅在职值班员），供调序日志与接口返回使用 */
export function getActiveUsersByOrder(orderType: DutyOrderType): User[] {
  return orderType === 'holiday' ? getActiveUsersByHolidayOrder() : getActiveUsers();
}

/**
 * 按在职名单整体覆盖某条顺序（名单须先经 validateDutyOrderUserIds 校验）。
 * 停用人员保持原相对顺序排在所有在职人员之后；名单与当前顺序相同时不写入。
 */
export function applyDutyOrder(orderType: DutyOrderType, activeUserIds: number[]) {
  const before = getActiveUsersByOrder(orderType);
  const changed =
    before.length !== activeUserIds.length ||
    before.some((user, index) => user.id !== activeUserIds[index]);

  if (changed) {
    const userIds = resolveDutyOrderUserIds(orderType, getAllUsers(), activeUserIds);
    const reorder = orderType === 'holiday' ? reorderUsersByHolidayOrder : reorderUsers;
    reorder(userIds);
  }

  return { before, after: getActiveUsersByOrder(orderType), changed };
}

export function setUserActive(id: number, isActive: boolean): void {
  db.prepare('UPDATE users SET is_active = ? WHERE id = ?').run(isActive ? 1 : 0, id);
}

export function updateUserProfile(id: number, input: {
  name: string;
  organization: UserOrganization;
  category: UserCategory;
  notes: string;
  avatarInitial: string;
}) {
  assertUserTextLengths(input.name, input.notes, input.avatarInitial);

  db.prepare(`
    UPDATE users
    SET name = ?, organization = ?, category = ?, notes = ?, avatar_initial = ?
    WHERE id = ?
  `).run(
    input.name,
    input.organization,
    input.category,
    input.notes.trim(),
    normalizeAvatarInitial(input.avatarInitial),
    id
  );

  return getUserById(id);
}

export function createOrUpdateUserByName(input: DutyUserImportRow) {
  assertUserTextLengths(input.name, input.notes);

  const existing = getUserByName(input.name);
  if (existing) {
    db.prepare(`
      UPDATE users
      SET organization = ?, category = ?, notes = ?, is_active = ?
      WHERE id = ?
    `).run(
      input.organization,
      input.category,
      input.notes.trim(),
      input.isActive ? 1 : 0,
      existing.id
    );

    return { type: 'updated' as const, user: getUserById(existing.id)! };
  }

  const created = createUser(input.name, {
    organization: input.organization,
    category: input.category,
    notes: input.notes,
  });
  setUserActive(created.id, input.isActive);

  return { type: 'created' as const, user: getUserById(created.id)! };
}

export function getUsersByFilters(filters: UserFilters = {}) {
  const conditions: string[] = [];
  const params: string[] = [];

  if (filters.search?.trim()) {
    conditions.push("(name LIKE ? OR COALESCE(notes, '') LIKE ?)");
    const search = `%${filters.search.trim()}%`;
    params.push(search, search);
  }

  if (filters.organization?.trim()) {
    conditions.push('organization = ?');
    params.push(filters.organization.trim());
  }

  if (filters.category?.trim()) {
    conditions.push('category = ?');
    params.push(filters.category.trim());
  }

  if (filters.status === 'active') {
    conditions.push('is_active = 1');
  } else if (filters.status === 'inactive') {
    conditions.push('is_active = 0');
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  // 停用人员排到最后，激活的按拖拽顺序在前
  return db
    .prepare(`SELECT * FROM users ${whereClause} ORDER BY is_active DESC, sort_order, id`)
    .all(...params) as User[];
}
