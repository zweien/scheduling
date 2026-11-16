'use client';

import { useState, useTransition } from 'react';
import { Switch } from '@/components/ui/switch';
import { updatePasswordLoginEnabledAction } from '@/app/actions/config';

interface PasswordLoginSettingsProps {
  initialEnabled: boolean;
  dingtalkConfigured: boolean;
}

export function PasswordLoginSettings({ initialEnabled, dingtalkConfigured }: PasswordLoginSettingsProps) {
  const [enabled, setEnabled] = useState(initialEnabled);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function handleToggle(nextEnabled: boolean) {
    setError(null);
    setEnabled(nextEnabled);

    startTransition(async () => {
      const result = await updatePasswordLoginEnabledAction(nextEnabled);
      if (!result.success) {
        setEnabled(!nextEnabled);
        setError('更新登录方式失败');
      }
    });
  }

  return (
    <div className="space-y-3 rounded-2xl border border-border bg-muted/30 p-4">
      <div className="flex items-start justify-between gap-4">
        <div className="space-y-1">
          <h3 className="text-sm font-medium">允许账号密码登录</h3>
          <p className="text-xs text-muted-foreground">
            关闭后，登录页仅保留钉钉登录入口（扫码与工作台免登），账号密码表单与注册入口一并隐藏。
          </p>
        </div>
        <Switch checked={enabled} disabled={isPending} onCheckedChange={handleToggle} />
      </div>

      <div className="text-xs text-muted-foreground">
        当前状态：{enabled ? '已开启' : '已关闭'}
      </div>

      {!dingtalkConfigured ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-700">
          尚未配置钉钉登录（DINGTALK_CLIENT_ID / DINGTALK_CLIENT_SECRET），关闭账号密码登录后所有人将无法登录。
        </div>
      ) : !enabled ? (
        <div className="rounded-xl border border-border bg-background px-3 py-2 text-xs text-muted-foreground">
          如钉钉登录不可用需要找回，可在服务器上执行：
          <code className="ml-1 rounded bg-muted px-1 py-0.5">
            {`sqlite3 data/scheduling.db "UPDATE config SET value='true' WHERE key='password_login_enabled'"`}
          </code>
        </div>
      ) : null}

      {error ? (
        <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
          {error}
        </div>
      ) : null}
    </div>
  );
}
