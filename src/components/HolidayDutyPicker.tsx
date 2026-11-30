'use client';

import type { HolidayDayOption } from '@/types';

interface HolidayDutyPickerProps {
  options: HolidayDayOption[];
  selected: Set<string>;
  onChange: (next: Set<string>) => void;
}

/**
 * 法定节日值班日勾选器：只有勾选的法定节日才会安排值班，
 * 勾选日按「节日顺序」轮转，其余法定节日不写入也不消耗轮转位。
 */
export function HolidayDutyPicker({ options, selected, onChange }: HolidayDutyPickerProps) {
  if (options.length === 0) {
    return null;
  }

  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium">法定节日值班日（勾选的才排班）</legend>
      <div className="max-h-40 space-y-1 overflow-y-auto rounded-lg border border-border p-2" data-testid="holiday-duty-picker">
        {options.map(option => (
          <label key={option.date} className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={selected.has(option.date)}
              onChange={event => {
                const next = new Set(selected);
                if (event.target.checked) {
                  next.add(option.date);
                } else {
                  next.delete(option.date);
                }
                onChange(next);
              }}
            />
            <span className="tabular-nums">{option.date}</span>
            <span className="text-muted-foreground">{option.name}</span>
          </label>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">
        勾选日按「节日顺序」轮转；平常日（含普通周末、调休补班日）按「平常顺序」轮转，两条顺序互不影响。
      </p>
    </fieldset>
  );
}
