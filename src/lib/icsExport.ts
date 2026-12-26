export interface ICSEventInput {
  uid: string;
  dateISO: string; // YYYY-MM-DD
  startTime?: string; // e.g., "10:30 AM" or "14:00"
  durationMinutes?: number;
  summary: string;
  description?: string;
  location?: string;
  category?: string;
}

function escapeICS(value: string): string {
  return String(value || '')
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,');
}

function parseTime24(timeStr?: string): { hour: number; minute: number } | null {
  if (!timeStr) return null;
  const clean = timeStr.trim().toUpperCase();
  const ampm = clean.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/);
  if (ampm) {
    let hour = parseInt(ampm[1], 10);
    const minute = parseInt(ampm[2], 10);
    if (ampm[3] === 'PM' && hour < 12) hour += 12;
    if (ampm[3] === 'AM' && hour === 12) hour = 0;
    return { hour, minute };
  }
  const h24 = clean.match(/^(\d{1,2}):(\d{2})$/);
  if (h24) {
    return { hour: parseInt(h24[1], 10), minute: parseInt(h24[2], 10) };
  }
  return null;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function generateICSCalendarContent(events: ICSEventInput[], calendarName = 'iYojana CRM Schedule'): string {
  const nowStamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//iYojana Financial Services CRM//Schedule Export//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeICS(calendarName)}`,
    'X-WR-TIMEZONE:Asia/Kolkata',
  ];

  for (const ev of events) {
    const cleanDate = (ev.dateISO || '').replace(/-/g, '');
    if (!/^\d{8}$/.test(cleanDate)) continue;

    lines.push('BEGIN:VEVENT');
    lines.push(`UID:${escapeICS(ev.uid)}@iyojana-crm.local`);
    lines.push(`DTSTAMP:${nowStamp}`);

    const parsedTime = parseTime24(ev.startTime);
    if (parsedTime) {
      const startStr = `${cleanDate}T${pad2(parsedTime.hour)}${pad2(parsedTime.minute)}00`;
      const dur = Math.max(15, ev.durationMinutes || 45);
      const totalMins = parsedTime.hour * 60 + parsedTime.minute + dur;
      const endH = Math.floor(totalMins / 60) % 24;
      const endM = totalMins % 60;
      const endStr = `${cleanDate}T${pad2(endH)}${pad2(endM)}00`;
      lines.push(`DTSTART;TZID=Asia/Kolkata:${startStr}`);
      lines.push(`DTEND;TZID=Asia/Kolkata:${endStr}`);
    } else {
      lines.push(`DTSTART;VALUE=DATE:${cleanDate}`);
    }

    lines.push(`SUMMARY:${escapeICS(ev.summary)}`);
    if (ev.description) lines.push(`DESCRIPTION:${escapeICS(ev.description)}`);
    if (ev.location) lines.push(`LOCATION:${escapeICS(ev.location)}`);
    if (ev.category) lines.push(`CATEGORIES:${escapeICS(ev.category)}`);
    lines.push('END:VEVENT');
  }

  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}

export function downloadICSFile(events: ICSEventInput[], fileName = 'iyojana-crm-schedule.ics'): void {
  const icsText = generateICSCalendarContent(events);
  const blob = new Blob([icsText], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.click();
  URL.revokeObjectURL(url);
}
