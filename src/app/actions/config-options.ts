'use server';

import {
  getConfigOptions,
  createConfigOption,
  updateConfigOption,
  deleteConfigOption,
  reorderConfigOptions,
} from '@/lib/config-options';
import { requireAdmin, requireAuth } from '@/lib/auth';
import type { ConfigOptionType } from '@/types';

export async function getOrganizationOptions() {
  await requireAuth();
  return getConfigOptions('organization');
}

export async function getCategoryOptions() {
  await requireAuth();
  return getConfigOptions('category');
}

export async function saveConfigOption(
  id: number | null,
  type: ConfigOptionType,
  value: string,
  label: string
) {
  await requireAdmin();
  if (id === null) {
    return createConfigOption({ type, value, label });
  }
  const result = updateConfigOption(id, { value, label });
  // 更新时如果找不到记录，返回新创建的作为后备
  return result ?? createConfigOption({ type, value, label });
}

export async function deleteConfigOptionAction(id: number) {
  await requireAdmin();
  return deleteConfigOption(id);
}

export async function reorderConfigOptionsAction(
  type: ConfigOptionType,
  ids: number[]
) {
  await requireAdmin();
  reorderConfigOptions(type, ids);
}
