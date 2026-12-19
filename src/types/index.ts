// src/types/index.ts

export type ConfigOptionType = 'organization' | 'category';

export interface ConfigOption {
  id: number;
  type: ConfigOptionType;
  value: string;
  label: string;
  sort_order: number;
  created_at: string;
}

// 保留类型别名以兼容，但改为 string 以支持配置化
export type UserOrganization = string;
export type UserCategory = string;

export interface User {
  id: number;
  name: string;
  /** 头像缩写：后台可自定义，空字符串时回退显示姓名首字 */
  avatar_initial: string;
  /** 节日顺序：仅法定节日值班日轮转使用，迁移时以平常顺序初始化 */
  holiday_sort_order: number;
  organization: UserOrganization;
  category: UserCategory;
  notes: string | null;
  sort_order: number;
  is_active: boolean;
  created_at: string;
}

export interface Schedule {
  id: number;
  date: string;
  user_id: number;
  original_user_id: number | null;
  adjust_reason: string | null;
  is_manual: boolean;
  created_at: string;
}

export interface ScheduleWithUser extends Schedule {
  user: User;
  original_user?: User | null;
}

export interface Log {
  id: number;
  action: string;
  target: string;
  old_value: string | null;
  new_value: string | null;
  reason: string | null;
  operator_username: string | null;
  operator_display_name: string | null;
  operator_role: AccountRole | null;
  ip_address: string | null;
  source: LogSource | null;
  created_at: string;
}

export interface Config {
  key: string;
  value: string;
}

export interface ApiToken {
  id: number;
  name: string;
  token_hash: string;
  token_prefix: string;
  created_at: string;
  last_used_at: string | null;
  disabled_at: string | null;
  account_id: number | null;
}

export type AccountRole = 'admin' | 'user';
export type LogSource = 'web' | 'api' | 'system';

export interface Account {
  id: number;
  username: string;
  display_name: string;
  password_hash: string;
  role: AccountRole;
  is_active: boolean;
  created_at: string;
  dingtalk_open_id: string | null;
  dingtalk_union_id: string | null;
  dingtalk_nick: string | null;
  auth_provider: 'local' | 'dingtalk';
}

export interface DutyUserImportRow {
  name: string;
  organization: UserOrganization;
  category: UserCategory;
  isActive: boolean;
  notes: string;
}

export interface DutyUserImportIssue {
  row: number;
  field: string;
  message: string;
}

export interface DutyUserImportPreview {
  totalRows: number;
  validRows: number;
  issues: DutyUserImportIssue[];
  rows: DutyUserImportRow[];
}

export type ScheduleImportStrategy = 'skip' | 'overwrite' | 'mark_conflicts';
export type ScheduleImportTemplateType = 'standard' | 'calendar';

export interface ScheduleImportRow {
  date: string;
  userName: string;
  userId: number;
  isManual: boolean;
  notes: string;
}

export interface ScheduleImportIssue {
  row: number;
  field: string;
  message: string;
}

export interface ScheduleImportConflict {
  row: number;
  date: string;
  incomingUserName: string;
  existingUserName: string;
}

export type AutoScheduleStartMode = 'continue' | 'from_first';

export interface AutoScheduleOptions {
  /** 需要安排值班员的法定节日（勾选结果；未勾选的节日不排且不消耗轮转位） */
  holidayDutyDates?: string[];
}

export interface HolidayDayOption {
  date: string;
  name: string;
}

export interface ScheduleImportPreview {
  totalRows: number;
  validRows: number;
  invalidRows: number;
  duplicateRows: number;
  conflictRows: number;
  cleanRows: number;
  rows: ScheduleImportRow[];
  issues: ScheduleImportIssue[];
  conflicts: ScheduleImportConflict[];
}

export type Action =
  | 'login'
  | 'logout'
  | 'register'
  | 'add_user'
  | 'delete_user'
  | 'delete_users'
  | 'reorder_users'
  | 'update_holidays'
  | 'toggle_user_active'
  | 'update_user_profile'
  | 'generate_schedule'
  | 'replace_schedule'
  | 'batch_replace_schedules'
  | 'delete_schedule'
  | 'batch_delete_schedules'
  | 'move_schedule'
  | 'swap_schedule'
  | 'auto_schedule_from_date'
  | 'set_password'
  | 'add_account'
  | 'toggle_account_active'
  | 'change_account_role'
  | 'toggle_registration'
  | 'toggle_password_login'
  | 'update_default_schedule_days'
  | 'import_users'
  | 'import_schedules'
  | 'create_token'
  | 'disable_token'
  | 'add_leader'
  | 'delete_leader'
  | 'reorder_leaders'
  | 'toggle_leader_active'
  | 'replace_leader_schedule'
  | 'delete_leader_schedule'
  | 'set_default_leader'
  | 'backfill_leader_schedules'
  | 'api_request'
  | 'dingtalk_login';

export interface Leader {
  id: number;
  name: string;
  sort_order: number;
  is_active: boolean;
  created_at: string;
}

export interface LeaderSchedule {
  id: number;
  date: string;
  leader_id: number;
  is_manual: boolean;
  created_at: string;
}

export interface LeaderScheduleWithLeader extends LeaderSchedule {
  leader: Leader;
}

export interface DateNote {
  id: number;
  date: string;
  content: string;
  created_at: string;
  updated_at: string;
}
