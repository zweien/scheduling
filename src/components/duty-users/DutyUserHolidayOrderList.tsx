'use client';

import { useRef, useState } from 'react';
import { GripVertical } from 'lucide-react';
import type { User } from '@/types';
import { getAvatarColor, getAvatarInitial } from '@/lib/avatar';
import { reorderUserIds } from './reorder-helpers';

interface DutyUserHolidayOrderListProps {
  users: User[];
  canReorder: boolean;
  reorderHint: string | null;
  onReorder: (userIds: number[]) => void;
}

/**
 * 节日顺序维护列表：仅法定节日值班日按此顺序轮转，与平常顺序互不影响。
 * 结构紧凑，只承担排序，编辑/启停用等人员管理仍在平常顺序页签。
 */
export function DutyUserHolidayOrderList({
  users,
  canReorder,
  reorderHint,
  onReorder,
}: DutyUserHolidayOrderListProps) {
  const [draggingUserId, setDraggingUserId] = useState<number | null>(null);
  const draggingUserIdRef = useRef<number | null>(null);

  function handleDropOnUser(targetUserId: number, activeUserId: number | null) {
    const sourceUserId = activeUserId ?? draggingUserIdRef.current;

    if (sourceUserId === null || sourceUserId === targetUserId) {
      draggingUserIdRef.current = null;
      setDraggingUserId(null);
      return;
    }

    onReorder(reorderUserIds(users.map(user => user.id), sourceUserId, targetUserId));
    draggingUserIdRef.current = null;
    setDraggingUserId(null);
  }

  return (
    <section className="space-y-3">
      <div className="rounded-2xl border border-border bg-muted/30 px-4 py-3 text-sm text-muted-foreground">
        仅在勾选排班的法定节日按此顺序轮转，平常日值班不受影响。顺序即全员名单，有人节日不能值班时用换班调整。
      </div>

      {reorderHint ? (
        <div className="rounded-2xl border border-dashed border-border bg-muted/20 px-4 py-3 text-sm text-muted-foreground">
          {reorderHint}
        </div>
      ) : null}

      {users.map((user, index) => (
        <div
          key={user.id}
          className={`rounded-2xl border border-border bg-card p-3 ${draggingUserId === user.id ? 'opacity-70' : ''}`}
          data-testid={`duty-user-holiday-${user.id}`}
          draggable={canReorder}
          onDragStart={event => {
            if (!canReorder) return;
            event.dataTransfer.effectAllowed = 'move';
            event.dataTransfer.setData('text/plain', String(user.id));
            draggingUserIdRef.current = user.id;
            setDraggingUserId(user.id);
          }}
          onDragEnd={() => {
            draggingUserIdRef.current = null;
            setDraggingUserId(null);
          }}
          onDragOver={event => {
            if (!canReorder) return;
            event.preventDefault();
          }}
          onDrop={event => {
            if (!canReorder) return;
            event.preventDefault();
            const activeUserId = Number(event.dataTransfer.getData('text/plain'));
            handleDropOnUser(user.id, Number.isNaN(activeUserId) ? null : activeUserId);
          }}
        >
          <div className="flex items-center gap-3">
            {canReorder ? (
              <span
                aria-label={`拖拽排序 ${user.name}（节日顺序）`}
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-dashed border-border text-muted-foreground transition hover:bg-muted"
              >
                <GripVertical className="h-4 w-4" />
              </span>
            ) : (
              <span className="w-8 shrink-0 text-center text-sm text-muted-foreground tabular-nums">{index + 1}</span>
            )}
            <div
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-medium text-white"
              style={{ backgroundColor: getAvatarColor(user.name) }}
            >
              {getAvatarInitial(user.name, user.avatar_initial)}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium">{user.name}</span>
              <span className="rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">{user.organization}</span>
              <span className="rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">{user.category}</span>
              {!user.is_active ? (
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600">已停用</span>
              ) : null}
            </div>
          </div>
        </div>
      ))}

      {users.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
          暂无值班人员
        </div>
      ) : null}
    </section>
  );
}
