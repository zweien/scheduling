import ExcelJS from 'exceljs';
import {
  addMonths,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  format,
  isSameMonth,
  isValid,
  parse,
  startOfMonth,
  startOfWeek,
} from 'date-fns';
import { zhCN } from 'date-fns/locale';
import type { ScheduleWithUser } from '@/types';

const weekLabels = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];

// 单次导出最多生成的月份数：导出成本随跨度线性增长（约 0.8 ms / 41 KB 每月），
// 且工作表全部保留到写出为止，必须在上界处拒绝超大范围。
const MAX_EXPORT_MONTHS = 24;
const isoDatePattern = /^\d{4}-\d{2}-\d{2}$/;

function parseExportDate(value: string): Date {
  if (!isoDatePattern.test(value)) {
    throw new Error('日期格式无效，应为 YYYY-MM-DD');
  }
  const parsed = parse(value, 'yyyy-MM-dd', new Date(0));
  if (!isValid(parsed) || format(parsed, 'yyyy-MM-dd') !== value) {
    throw new Error('日期格式无效，应为 YYYY-MM-DD');
  }
  return parsed;
}

function monthRange(startDate: string, endDate: string) {
  const start = startOfMonth(parseExportDate(startDate));
  const end = startOfMonth(parseExportDate(endDate));

  const months: Date[] = [];
  for (let current = start; current <= end; current = addMonths(current, 1)) {
    if (months.length >= MAX_EXPORT_MONTHS) {
      throw new Error(`导出范围最多 ${MAX_EXPORT_MONTHS} 个月`);
    }
    months.push(current);
  }

  return months;
}

function buildScheduleMap(schedules: ScheduleWithUser[]) {
  return new Map(schedules.map(schedule => [schedule.date, schedule]));
}

function formatCell(day: Date, schedule?: ScheduleWithUser) {
  const lines = [format(day, 'M/d')];

  if (schedule) {
    lines.push(schedule.user.name);
    if (schedule.is_manual) {
      lines.push('手动调整');
    }
  }

  return lines.join('\n');
}

export async function buildCalendarWorkbook(startDate: string, endDate: string, schedules: ScheduleWithUser[] = []) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'scheduling';
  workbook.created = new Date();

  const scheduleMap = buildScheduleMap(schedules);

  for (const month of monthRange(startDate, endDate)) {
    const sheet = workbook.addWorksheet(format(month, 'yyyy-MM'));
    const calendarStart = startOfWeek(startOfMonth(month), { weekStartsOn: 1 });
    const calendarEnd = endOfWeek(endOfMonth(month), { weekStartsOn: 1 });
    const days = eachDayOfInterval({ start: calendarStart, end: calendarEnd });

    sheet.mergeCells('A1:G1');
    sheet.getCell('A1').value = format(month, 'yyyy年M月值班日历', { locale: zhCN });
    sheet.getCell('A1').font = { name: 'Arial', size: 16, bold: true };
    sheet.getCell('A1').alignment = { horizontal: 'center', vertical: 'middle' };
    sheet.getRow(1).height = 28;

    weekLabels.forEach((label, index) => {
      const cell = sheet.getCell(3, index + 1);
      cell.value = label;
      cell.font = { name: 'Arial', size: 11, bold: true };
      cell.alignment = { horizontal: 'center', vertical: 'middle' };
      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FFE7EEF8' },
      };
      cell.border = {
        top: { style: 'thin', color: { argb: 'FFD0D7E2' } },
        left: { style: 'thin', color: { argb: 'FFD0D7E2' } },
        bottom: { style: 'thin', color: { argb: 'FFD0D7E2' } },
        right: { style: 'thin', color: { argb: 'FFD0D7E2' } },
      };
    });

    days.forEach((day, index) => {
      const row = Math.floor(index / 7) + 4;
      const column = (index % 7) + 1;
      const dateKey = format(day, 'yyyy-MM-dd');
      const schedule = scheduleMap.get(dateKey);
      const cell = sheet.getCell(row, column);

      cell.value = isSameMonth(day, month) ? formatCell(day, schedule) : '';
      cell.font = { name: 'Arial', size: 11, color: { argb: isSameMonth(day, month) ? 'FF0F172A' : 'FFA1A1AA' } };
      cell.alignment = { vertical: 'top', horizontal: 'left', wrapText: true };
      cell.border = {
        top: { style: 'thin', color: { argb: 'FFD0D7E2' } },
        left: { style: 'thin', color: { argb: 'FFD0D7E2' } },
        bottom: { style: 'thin', color: { argb: 'FFD0D7E2' } },
        right: { style: 'thin', color: { argb: 'FFD0D7E2' } },
      };
      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: schedule?.is_manual ? 'FFFDF2D6' : 'FFFFFFFF' },
      };
    });

    for (let column = 1; column <= 7; column += 1) {
      sheet.getColumn(column).width = 18;
    }

    for (let row = 4; row <= Math.ceil(days.length / 7) + 3; row += 1) {
      sheet.getRow(row).height = 54;
    }

    sheet.pageSetup = {
      paperSize: 9,
      orientation: 'landscape',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 1,
      margins: {
        left: 0.25,
        right: 0.25,
        top: 0.3,
        bottom: 0.3,
        header: 0.2,
        footer: 0.2,
      },
      printArea: `A1:G${Math.ceil(days.length / 7) + 3}`,
    };
  }

  const buffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(buffer);
}

export async function buildSelectedSchedulesWorkbook(schedules: ScheduleWithUser[]) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'scheduling';
  workbook.created = new Date();

  const sheet = workbook.addWorksheet('已选日期');

  sheet.columns = [
    { header: '日期', key: 'date', width: 16 },
    { header: '星期', key: 'weekday', width: 10 },
    { header: '值班人员', key: 'userName', width: 18 },
    { header: '备注', key: 'note', width: 14 },
  ];

  const headerRow = sheet.getRow(1);
  headerRow.font = { name: 'Arial', size: 11, bold: true };
  headerRow.alignment = { horizontal: 'center', vertical: 'middle' };
  headerRow.eachCell(cell => {
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FFE7EEF8' },
    };
    cell.border = {
      top: { style: 'thin', color: { argb: 'FFD0D7E2' } },
      left: { style: 'thin', color: { argb: 'FFD0D7E2' } },
      bottom: { style: 'thin', color: { argb: 'FFD0D7E2' } },
      right: { style: 'thin', color: { argb: 'FFD0D7E2' } },
    };
  });

  schedules.forEach(schedule => {
    const date = new Date(`${schedule.date}T00:00:00`);
    sheet.addRow({
      date: schedule.date,
      weekday: `星期${format(date, 'i', { locale: zhCN }) === '7' ? '日' : ['一', '二', '三', '四', '五', '六'][Number(format(date, 'i', { locale: zhCN })) - 1]}`,
      userName: schedule.user.name,
      note: schedule.is_manual ? '手动调整' : '',
    });
  });

  for (let row = 2; row <= sheet.rowCount; row += 1) {
    sheet.getRow(row).eachCell(cell => {
      cell.alignment = { horizontal: 'left', vertical: 'middle' };
      cell.border = {
        top: { style: 'thin', color: { argb: 'FFD0D7E2' } },
        left: { style: 'thin', color: { argb: 'FFD0D7E2' } },
        bottom: { style: 'thin', color: { argb: 'FFD0D7E2' } },
        right: { style: 'thin', color: { argb: 'FFD0D7E2' } },
      };
    });
  }

  sheet.views = [{ state: 'frozen', ySplit: 1 }];

  const buffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(buffer);
}
