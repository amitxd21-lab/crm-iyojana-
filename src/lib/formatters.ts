// Indian currency (INR), Indian numbering system, and DD/MM/YYYY (Asia/Kolkata) formatting utilities

export function formatINR(amount: number, showSign = false): string {
  const absVal = Math.abs(Math.round(amount));
  const formatted = new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(absVal);

  if (amount < 0) return `−${formatted}`;
  if (showSign && amount > 0) return `+${formatted}`;
  return formatted;
}

export function formatINRCompact(amount: number, showSign = false): string {
  const abs = Math.abs(amount);
  const sign = amount < 0 ? '−' : showSign && amount > 0 ? '+' : '';
  if (abs >= 1_00_00_000) {
    return `${sign}₹${(abs / 1_00_00_000).toFixed(2)} Cr`;
  }
  if (abs >= 1_00_000) {
    return `${sign}₹${(abs / 1_00_000).toFixed(2)} L`;
  }
  if (abs >= 1_000) {
    return `${sign}₹${(abs / 1_000).toFixed(1)} K`;
  }
  return `${sign}₹${abs.toLocaleString('en-IN')}`;
}

export function formatPercent(value: number, showSign = false, decimals = 2): string {
  const abs = Math.abs(value).toFixed(decimals);
  if (value < 0) return `−${abs}%`;
  if (showSign && value > 0) return `+${abs}%`;
  return `${abs}%`;
}

/**
 * Formats an ISO date string (YYYY-MM-DD or full ISO timestamp) as DD/MM/YYYY in Asia/Kolkata timezone.
 */
export function formatDateIN(dateStr?: string): string {
  if (!dateStr) return '—';
  // Handle YYYY-MM-DD directly without timezone shift
  if (/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    const [y, m, d] = dateStr.split('-');
    return `${d}/${m}/${y}`;
  }
  const date = new Date(dateStr);
  if (Number.isNaN(date.getTime())) return dateStr;
  return new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone: 'Asia/Kolkata',
  }).format(date);
}

export function formatDateTimeIN(dateStr?: string): string {
  if (!dateStr) return '—';
  const date = new Date(dateStr);
  if (Number.isNaN(date.getTime())) return dateStr;
  const datePart = formatDateIN(dateStr);
  const timePart = new Intl.DateTimeFormat('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
    timeZone: 'Asia/Kolkata',
  }).format(date);
  return `${datePart}, ${timePart} IST`;
}

export function getTodayISO_IST(): string {
  const now = new Date();
  const parts = new Intl.DateTimeFormat('en-CA', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    timeZone: 'Asia/Kolkata',
  }).format(now);
  return parts; // YYYY-MM-DD
}

export function addDaysIST(isoDate: string, days: number): string {
  const base = isoDate && /^\d{4}-\d{2}-\d{2}$/.test(isoDate) ? isoDate : getTodayISO_IST();
  const dt = new Date(`${base}T00:00:00Z`);
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

/**
 * Resolves a recurring annual ISO date (e.g. DOB or marriage anniversary) into targetYear.
 * Clamps Feb 29 to Feb 28 in non-leap years so dates never spill into March or become invalid.
 */
export function resolveAnnualDateInYear(isoDate: string | undefined, targetYear: number): string | null {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return null;
  const [, monthStr, dayStr] = isoDate.split('-');
  const month = Number(monthStr);
  let day = Number(dayStr);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  if (month === 2 && day === 29 && !isLeapYear(targetYear)) {
    day = 28;
  }
  return `${String(targetYear).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function neutralizeSpreadsheetFormula(val: string): string {
  const trimmed = val.trimStart();
  if (/^[=+\-@\t\r]/.test(trimmed) && !/^[−-]?\d/.test(trimmed)) {
    return `'${val}`;
  }
  return val;
}

export function buildCSVString<T extends Record<string, unknown>>(
  rows: T[],
  columns: { key: keyof T; label: string; format?: (val: unknown, row: T) => string }[]
): string {
  const escapeCell = (val: string) => {
    const safe = neutralizeSpreadsheetFormula(val).replace(/"/g, '""');
    return `"${safe}"`;
  };
  const header = columns.map((c) => escapeCell(c.label)).join(',');
  const body = rows
    .map((row) =>
      columns
        .map((c) => {
          const raw = row[c.key];
          const text = c.format ? c.format(raw, row) : String(raw ?? '');
          return escapeCell(text);
        })
        .join(',')
    )
    .join('\n');

  return `${header}\n${body}`;
}

export function exportToCSV<T extends Record<string, unknown>>(
  filename: string,
  rows: T[],
  columns: { key: keyof T; label: string; format?: (val: unknown, row: T) => string }[]
): void {
  const csvContent = buildCSVString(rows, columns);
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function buildSpreadsheetMLString<T extends Record<string, unknown>>(
  sheetName: string,
  rows: T[],
  columns: { key: keyof T; label: string; format?: (val: unknown, row: T) => string }[]
): string {
  const escXml = (s: string) =>
    neutralizeSpreadsheetFormula(s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

  const headerRow = `<Row>${columns
    .map((c) => `<Cell><Data ss:Type="String">${escXml(c.label)}</Data></Cell>`)
    .join('')}</Row>`;
  const bodyRows = rows
    .map((row) => {
      const cells = columns
        .map((c) => {
          const raw = row[c.key];
          const text = c.format ? c.format(raw, row) : String(raw ?? '');
          return `<Cell><Data ss:Type="String">${escXml(text)}</Data></Cell>`;
        })
        .join('');
      return `<Row>${cells}</Row>`;
    })
    .join('\n');

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<?mso-application progid="Excel.Sheet"?>',
    '<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"',
    ' xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">',
    `<Worksheet ss:Name="${escXml(sheetName.slice(0, 31) || 'Clients')}">`,
    '<Table>',
    headerRow,
    bodyRows,
    '</Table>',
    '</Worksheet>',
    '</Workbook>',
  ].join('\n');
}

export function exportToExcelXLS<T extends Record<string, unknown>>(
  filename: string,
  sheetName: string,
  rows: T[],
  columns: { key: keyof T; label: string; format?: (val: unknown, row: T) => string }[]
): void {
  const xml = buildSpreadsheetMLString(sheetName, rows, columns);
  const blob = new Blob([xml], { type: 'application/vnd.ms-excel;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename.endsWith('.xls') ? filename : `${filename}.xls`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function parseTimeMinutesIST(timeStr?: string): number {
  if (!timeStr) return 24 * 60;
  const match = timeStr.trim().match(/^(\d{1,2}):(\d{2})\s*(AM|PM)?$/i);
  if (!match) return 24 * 60;
  let hours = parseInt(match[1], 10);
  const mins = parseInt(match[2], 10);
  const meridiem = match[3]?.toUpperCase();
  if (meridiem === 'PM' && hours < 12) hours += 12;
  if (meridiem === 'AM' && hours === 12) hours = 0;
  return hours * 60 + mins;
}

export interface TaskUrgencyMeta {
  isCompleted: boolean;
  isCancelled: boolean;
  isOverdue: boolean;
  isDueToday: boolean;
  urgencyLabel: 'Overdue' | 'Due Today' | 'Upcoming' | 'Completed' | 'Cancelled';
  urgencyScore: number;
}

export function getTaskUrgencyMeta<
  T extends { priority: 'High' | 'Medium' | 'Low'; status: string; dueDate: string }
>(task: T, todayISO: string): TaskUrgencyMeta {
  const isCompleted = task.status === 'Completed';
  const isCancelled = task.status === 'Cancelled';
  const isOverdue = !isCompleted && !isCancelled && (task.status === 'Overdue' || task.dueDate < todayISO);
  const isDueToday = !isCompleted && !isCancelled && !isOverdue && task.dueDate === todayISO;

  if (isCompleted) {
    return {
      isCompleted: true,
      isCancelled: false,
      isOverdue: false,
      isDueToday: false,
      urgencyLabel: 'Completed',
      urgencyScore: 999,
    };
  }

  if (isCancelled) {
    return {
      isCompleted: false,
      isCancelled: true,
      isOverdue: false,
      isDueToday: false,
      urgencyLabel: 'Cancelled',
      urgencyScore: 1000,
    };
  }

  const priorityRank: Record<'High' | 'Medium' | 'Low', number> = {
    High: 0,
    Medium: 1,
    Low: 2,
  };
  const timeBucket = isOverdue ? 0 : isDueToday ? 1 : 2;
  const urgencyScore = priorityRank[task.priority] * 10 + timeBucket;

  return {
    isCompleted: false,
    isCancelled: false,
    isOverdue,
    isDueToday,
    urgencyLabel: isOverdue ? 'Overdue' : isDueToday ? 'Due Today' : 'Upcoming',
    urgencyScore,
  };
}

export function sortTasksPriorityFirst<
  T extends { id?: string; priority: 'High' | 'Medium' | 'Low'; status: string; dueDate: string; dueTime?: string }
>(tasks: T[], todayISO: string): T[] {
  return [...tasks].sort((a, b) => {
    const metaA = getTaskUrgencyMeta(a, todayISO);
    const metaB = getTaskUrgencyMeta(b, todayISO);

    const closedA = metaA.isCompleted || metaA.isCancelled;
    const closedB = metaB.isCompleted || metaB.isCancelled;
    if (closedA !== closedB) {
      return closedA ? 1 : -1;
    }

    // 2. Urgency rank: High (Overdue -> Today -> Upcoming) -> Medium -> Low
    if (metaA.urgencyScore !== metaB.urgencyScore) {
      return metaA.urgencyScore - metaB.urgencyScore;
    }

    // 3. Earliest due date first
    const dateDiff = a.dueDate.localeCompare(b.dueDate);
    if (dateDiff !== 0) return dateDiff;

    // 4. Earliest due time (IST) first
    const timeDiff = parseTimeMinutesIST(a.dueTime) - parseTimeMinutesIST(b.dueTime);
    if (timeDiff !== 0) return timeDiff;

    return (a.id || '').localeCompare(b.id || '');
  });
}


