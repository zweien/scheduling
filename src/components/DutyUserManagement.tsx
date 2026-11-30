'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  createDutyUser,
  downloadDutyUsersTemplate,
  getDutyUserConfigOptions,
  getDutyUsers,
  getDutyUsersForView,
  importDutyUsersAction,
  previewDutyUsersImportAction,
  removeUser,
  removeUsers,
  updateDutyUserProfile,
  updateUserActiveAction,
} from '@/app/actions/users';
import type { DutyUserImportPreview, User, UserCategory, UserOrganization } from '@/types';
import { DutyUserFilters } from '@/components/duty-users/DutyUserFilters';
import { DutyUserForm } from '@/components/duty-users/DutyUserForm';
import { DutyUserImportPanel } from '@/components/duty-users/DutyUserImportPanel';
import { DutyUserList } from '@/components/duty-users/DutyUserList';
import { DutyUserHolidayOrderList } from '@/components/duty-users/DutyUserHolidayOrderList';
import { canReorderDutyUsers, reorderDutyUsers, shouldRollbackReorderRequest } from '@/components/duty-users/reorder-helpers';
import type { DutyUserFiltersState, DutyUserFormState } from '@/components/duty-users/types';
import { updateUserHolidayOrder, updateUserOrder } from '@/app/actions/users-write';
import type { ConfigOptionSimple } from '@/components/duty-users/DutyUserFilters';

const initialFilters: DutyUserFiltersState = {
  search: '',
  organization: '',
  category: '',
  status: '',
};

const initialForm: DutyUserFormState = {
  name: '',
  avatarInitial: '',
  organization: '' as UserOrganization,
  category: '' as UserCategory,
  notes: '',
};

interface DutyUserManagementProps {
  canManage: boolean;
}

export function DutyUserManagement({ canManage }: DutyUserManagementProps) {
  const [users, setUsers] = useState<User[]>([]);
  const [filters, setFilters] = useState<DutyUserFiltersState>(initialFilters);
  const [form, setForm] = useState<DutyUserFormState>(initialForm);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<DutyUserImportPreview | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [importSummary, setImportSummary] = useState<string | null>(null);
  const [validating, setValidating] = useState(false);
  const [importing, setImporting] = useState(false);
  const [selectedUserIds, setSelectedUserIds] = useState<Set<number>>(new Set());
  const latestReorderRequestIdRef = useRef(0);
  const [organizationOptions, setOrganizationOptions] = useState<ConfigOptionSimple[]>([]);
  const [categoryOptions, setCategoryOptions] = useState<ConfigOptionSimple[]>([]);
  const [listTab, setListTab] = useState<'normal' | 'holiday'>('normal');
  const [holidayOrderUsers, setHolidayOrderUsers] = useState<User[]>([]);
  const latestHolidayReorderRequestIdRef = useRef(0);

  // 节日顺序列表跟随人员数据刷新（激活在前按 holiday_sort_order，停用排到最后）
  useEffect(() => {
    setHolidayOrderUsers(
      [...users].sort(
        (left, right) =>
          Number(right.is_active) - Number(left.is_active) ||
          left.holiday_sort_order - right.holiday_sort_order
      )
    );
  }, [users]);

  // 加载配置选项
  useEffect(() => {
    void (async () => {
      const options = await getDutyUserConfigOptions();
      setOrganizationOptions(options.organizationOptions);
      setCategoryOptions(options.categoryOptions);
      // 设置表单默认值
      if (options.organizationOptions.length > 0 && !form.organization) {
        setForm(current => ({ ...current, organization: options.organizationOptions[0].value }));
      }
      if (options.categoryOptions.length > 0 && !form.category) {
        setForm(current => ({ ...current, category: options.categoryOptions[0].value }));
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const loadUsers = useCallback(async (nextFilters: DutyUserFiltersState) => {
    const items = canManage
      ? await getDutyUsers(nextFilters)
      : await getDutyUsersForView(nextFilters);

    const visibleUserIds = new Set(items.map(user => user.id));
    setSelectedUserIds(current => {
      const next = new Set<number>();
      current.forEach(userId => {
        if (visibleUserIds.has(userId)) {
          next.add(userId);
        }
      });
      return next;
    });
    setUsers(items);
  }, [canManage]);

  useEffect(() => {
    queueMicrotask(() => {
      void loadUsers(filters);
    });
  }, [filters, loadUsers]);

  function updateFilter<K extends keyof DutyUserFiltersState>(key: K, value: DutyUserFiltersState[K]) {
    setSelectedUserIds(new Set());
    setFilters(current => ({ ...current, [key]: value }));
  }

  function updateForm<K extends keyof DutyUserFormState>(key: K, value: DutyUserFormState[K]) {
    setForm(current => ({ ...current, [key]: value }));
  }

  function startEdit(user: User) {
    setEditingId(user.id);
    setForm({
      name: user.name,
      avatarInitial: user.avatar_initial ?? '',
      organization: user.organization,
      category: user.category,
      notes: user.notes ?? '',
    });
    setError(null);
  }

  function resetForm() {
    setEditingId(null);
    setForm(initialForm);
  }

  async function handleSubmit() {
    setLoading(true);
    setError(null);

    const result = editingId === null
      ? await createDutyUser(form)
      : await updateDutyUserProfile({ id: editingId, ...form });

    setLoading(false);

    if (!result.success) {
      setError(result.error ?? '保存失败');
      return;
    }

    resetForm();
    await loadUsers(filters);
  }

  async function handleDelete(user: User) {
    await removeUser(user.id, user.name);
    setSelectedUserIds(current => {
      const next = new Set(current);
      next.delete(user.id);
      return next;
    });
    await loadUsers(filters);
  }

  function handleToggleSelect(userId: number) {
    setSelectedUserIds(current => {
      const next = new Set(current);
      if (next.has(userId)) {
        next.delete(userId);
      } else {
        next.add(userId);
      }
      return next;
    });
  }

  function handleToggleSelectAll() {
    setSelectedUserIds(current => {
      const visibleUserIds = users.map(user => user.id);
      const shouldSelectAll = visibleUserIds.some(userId => !current.has(userId));

      if (!shouldSelectAll) {
        return new Set<number>();
      }

      return new Set(visibleUserIds);
    });
  }

  async function handleDeleteSelected() {
    const selectedUsers = users.filter(user => selectedUserIds.has(user.id));
    if (selectedUsers.length === 0) {
      return;
    }

    const confirmed = window.confirm(`确认删除选中的 ${selectedUsers.length} 名值班人员吗？此操作不可撤销。`);
    if (!confirmed) {
      return;
    }

    await removeUsers(selectedUsers.map(user => user.id));
    setSelectedUserIds(new Set());
    await loadUsers(filters);
  }

  async function handleToggleActive(user: User) {
    await updateUserActiveAction(user.id, !user.is_active);
    await loadUsers(filters);
  }

  async function handleReorder(userIds: number[]) {
    latestReorderRequestIdRef.current += 1;
    const requestId = latestReorderRequestIdRef.current;
    const previousUsers = users;
    const nextUsers = reorderDutyUsers(users, userIds).map((user, index) => ({
      ...user,
      sort_order: index + 1,
    }));

    setUsers(nextUsers);
    setError(null);

    try {
      await updateUserOrder(userIds);
    } catch {
      if (!shouldRollbackReorderRequest(requestId, latestReorderRequestIdRef.current)) {
        return;
      }

      setUsers(previousUsers);
      setError('顺序保存失败，请重试');
    }
  }

  async function handleHolidayReorder(userIds: number[]) {
    latestHolidayReorderRequestIdRef.current += 1;
    const requestId = latestHolidayReorderRequestIdRef.current;
    const previousUsers = holidayOrderUsers;
    const orderMap = new Map(userIds.map((id, index) => [id, index]));
    const nextUsers = [...holidayOrderUsers].sort(
      (left, right) => (orderMap.get(left.id) ?? 0) - (orderMap.get(right.id) ?? 0)
    );

    setHolidayOrderUsers(nextUsers);
    setError(null);

    try {
      await updateUserHolidayOrder(userIds);
    } catch {
      if (!shouldRollbackReorderRequest(requestId, latestHolidayReorderRequestIdRef.current)) {
        return;
      }

      setHolidayOrderUsers(previousUsers);
      setError('节日顺序保存失败，请重试');
    }
  }

  async function fileToBase64(file: File) {
    const bytes = new Uint8Array(await file.arrayBuffer());
    let binary = '';
    bytes.forEach(byte => {
      binary += String.fromCharCode(byte);
    });
    return btoa(binary);
  }

  function downloadBinaryFile(base64: string, filename: string, type: string) {
    const bytes = Uint8Array.from(atob(base64), char => char.charCodeAt(0));
    const blob = new Blob([bytes], { type });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.click();
    URL.revokeObjectURL(url);
  }

  async function handleDownloadTemplate() {
    const file = await downloadDutyUsersTemplate();
    downloadBinaryFile(file.content, file.fileName, file.mimeType);
  }

  async function handlePreviewImport() {
    if (!selectedFile) {
      setImportError('请先选择导入文件');
      return;
    }

    setValidating(true);
    setImportError(null);
    setImportSummary(null);

    const base64 = await fileToBase64(selectedFile);
    const result = await previewDutyUsersImportAction(base64);
    setPreview(result);
    setValidating(false);

    if (result.issues.length > 0) {
      setImportError('导入文件存在错误，请先修正');
      return;
    }

    setImportSummary(`共 ${result.totalRows} 行，全部通过校验，可直接导入`);
  }

  async function handleImport() {
    if (!selectedFile) {
      setImportError('请先选择导入文件');
      return;
    }

    setImporting(true);
    setImportError(null);

    const base64 = await fileToBase64(selectedFile);
    const result = await importDutyUsersAction(base64);
    setImporting(false);

    if (!result.success) {
      setPreview(result.preview ?? null);
      setImportError(result.error ?? '导入失败');
      setImportSummary(null);
      return;
    }

    setImportSummary(`导入完成：新增 ${result.createdCount} 人，更新 ${result.updatedCount} 人`);
    setPreview(null);
    setSelectedFile(null);
    await loadUsers(filters);
  }

  const canReorder = canReorderDutyUsers(filters, canManage, users.length);
  const reorderHint = canManage && users.length > 1 && !canReorder
    ? '请清空筛选条件后再调整顺序'
    : null;

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-border bg-card p-4">
        <div className="mb-4 space-y-1">
          <h2 className="text-xl font-semibold">值班人员管理</h2>
          <p className="text-sm text-muted-foreground">维护值班人员资料、参与状态、所属单位与人员类别。</p>
        </div>
      </section>

      {canManage ? (
        <DutyUserImportPanel
          selectedFile={selectedFile}
          preview={preview}
          importError={importError}
          importSummary={importSummary}
          validating={validating}
          importing={importing}
          onFileChange={file => {
            setSelectedFile(file);
            setPreview(null);
            setImportError(null);
            setImportSummary(null);
          }}
          onDownloadTemplate={() => void handleDownloadTemplate()}
          onPreviewImport={() => void handlePreviewImport()}
          onImport={() => void handleImport()}
        />
      ) : null}

      {canManage ? (
        <DutyUserForm
          form={form}
          editingId={editingId}
          error={error}
          loading={loading}
          organizationOptions={organizationOptions}
          categoryOptions={categoryOptions}
          onChange={updateForm}
          onCancel={resetForm}
          onSubmit={() => void handleSubmit()}
        />
      ) : null}

      <DutyUserFilters
        filters={filters}
        organizationOptions={organizationOptions}
        categoryOptions={categoryOptions}
        onFilterChange={updateFilter}
        onReset={() => {
          setSelectedUserIds(new Set());
          setFilters(initialFilters);
        }}
      />

      <div className="flex gap-2" role="tablist" aria-label="值班顺序切换">
        <button
          type="button"
          role="tab"
          aria-selected={listTab === 'normal'}
          onClick={() => setListTab('normal')}
          className={`rounded-lg px-3 py-1.5 text-sm font-medium transition ${
            listTab === 'normal' ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground hover:bg-muted/70'
          }`}
        >
          平常顺序
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={listTab === 'holiday'}
          onClick={() => setListTab('holiday')}
          className={`rounded-lg px-3 py-1.5 text-sm font-medium transition ${
            listTab === 'holiday' ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground hover:bg-muted/70'
          }`}
        >
          节日顺序
        </button>
      </div>

      {listTab === 'normal' ? (
        <DutyUserList
          users={users}
          canManage={canManage}
          canReorder={canReorder}
          reorderHint={reorderHint}
          selectedUserIds={selectedUserIds}
          allVisibleSelected={users.length > 0 && users.every(user => selectedUserIds.has(user.id))}
          searchTerm={filters.search}
          onEdit={startEdit}
          onReorder={userIds => void handleReorder(userIds)}
          onToggleSelect={handleToggleSelect}
          onToggleSelectAll={handleToggleSelectAll}
          onDeleteSelected={() => void handleDeleteSelected()}
          onToggleActive={user => void handleToggleActive(user)}
          onDelete={user => void handleDelete(user)}
        />
      ) : (
        <DutyUserHolidayOrderList
          users={holidayOrderUsers}
          canReorder={canReorder}
          reorderHint={reorderHint}
          onReorder={userIds => void handleHolidayReorder(userIds)}
        />
      )}
    </div>
  );
}
