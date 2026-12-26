import type {
  EmployeeAvailabilityRule,
  MeetingRecord,
  MeetingSlotOption,
} from '../types/crm.ts';
import { addDaysIST, formatDateIN } from './formatters.ts';

export function hhmmToMinutes(hhmm: string): number {
  const m = /^(\d{1,2}):(\d{2})$/.exec((hhmm || '').trim());
  if (!m) return 10 * 60;
  return Number(m[1]) * 60 + Number(m[2]);
}

export function minutesToHHMM(totalMinutes: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, Math.round(totalMinutes)));
  const hh = Math.floor(clamped / 60);
  const mm = clamped % 60;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

export function formatTime12h(hhmm: string): string {
  const mins = hhmmToMinutes(hhmm);
  const h24 = Math.floor(mins / 60);
  const mm = mins % 60;
  const ampm = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${String(h12).padStart(2, '0')}:${String(mm).padStart(2, '0')} ${ampm}`;
}

export function timesOverlap(
  aStartHHMM: string,
  aEndHHMM: string,
  bStartHHMM: string,
  bEndHHMM: string
): boolean {
  const aS = hhmmToMinutes(aStartHHMM);
  const aE = hhmmToMinutes(aEndHHMM);
  const bS = hhmmToMinutes(bStartHHMM);
  const bE = hhmmToMinutes(bEndHHMM);
  return aS < bE && bS < aE;
}

export function getDayOfWeekUTC(dateISO: string): number {
  const [y, m, d] = dateISO.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

export function getNowMinutesIST(now: Date = new Date()): { dateISO: string; minutes: number } {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(now);
  const map = new Map(parts.map((p) => [p.type, p.value]));
  const dateISO = `${map.get('year')}-${map.get('month')}-${map.get('day')}`;
  const hh = Number(map.get('hour') || '0') % 24;
  const mm = Number(map.get('minute') || '0');
  return { dateISO, minutes: hh * 60 + mm };
}

export function detectMeetingRisks(params: {
  meetings: MeetingRecord[];
  availabilityRules?: EmployeeAvailabilityRule[];
  now?: Date;
}): MeetingRecord[] {
  const { meetings, availabilityRules = [], now = new Date() } = params;
  const istNow = getNowMinutesIST(now);
  const ruleMap = new Map(availabilityRules.map((r) => [r.employeeId, r]));

  return meetings.map((mtg) => {
    // Terminal completed/cancelled/no-show meetings do not need active risk escalation
    if (mtg.status === 'Completed' || mtg.status === 'Cancelled' || mtg.status === 'Client No-show') {
      return { ...mtg, riskFlagged: false, riskReasons: [] };
    }

    const reasons: string[] = [];

    if (mtg.status === 'At Risk') {
      reasons.push('Marked At Risk by advisor / operations');
    }

    // 1. Overlapping meetings for same advisor
    const overlapping = meetings.filter(
      (other) =>
        other.id !== mtg.id &&
        other.advisorId === mtg.advisorId &&
        other.meetingDate === mtg.meetingDate &&
        other.status !== 'Cancelled' &&
        other.status !== 'Completed' &&
        timesOverlap(mtg.startTime, mtg.endTime, other.startTime, other.endTime)
    );
    if (overlapping.length > 0) {
      reasons.push(`Overlaps with ${overlapping.map((o) => o.id).join(', ')}`);
    }

    // 2. Advisor unavailability / outside working hours
    const rule = ruleMap.get(mtg.advisorId);
    if (rule) {
      if (rule.unavailableDates.includes(mtg.meetingDate)) {
        reasons.push(`Advisor unavailable on ${formatDateIN(mtg.meetingDate)}`);
      }
      const dow = getDayOfWeekUTC(mtg.meetingDate);
      if (!rule.workingDays.includes(dow)) {
        reasons.push('Scheduled on non-working day');
      }
      if (
        hhmmToMinutes(mtg.startTime) < hhmmToMinutes(rule.startHour) ||
        hhmmToMinutes(mtg.endTime) > hhmmToMinutes(rule.endHour)
      ) {
        reasons.push(`Outside advisor hours (${rule.startHour}–${rule.endHour})`);
      }
    }

    // 3. Unconfirmed within 48h window
    if (!mtg.clientConfirmed && mtg.meetingDate >= istNow.dateISO && mtg.meetingDate <= addDaysIST(istNow.dateISO, 2)) {
      reasons.push('Client confirmation pending within 48h window');
    }

    // 4. Past scheduled end time + configurable grace period without completion
    // NOTE: Per business rule, do NOT auto-mark Missed solely because status wasn't updated — flag as At Risk!
    const grace = Math.max(0, Number(mtg.gracePeriodMinutes ?? 15));
    const endPlusGrace = hhmmToMinutes(mtg.endTime) + grace;
    const isPastGrace =
      mtg.meetingDate < istNow.dateISO ||
      (mtg.meetingDate === istNow.dateISO && istNow.minutes > endPlusGrace);
    if (isPastGrace && mtg.status !== 'Missed' && mtg.status !== 'Rescheduling Requested') {
      reasons.push(`Past end time + ${grace}m grace period without completion`);
    }

    const uniqueReasons = Array.from(new Set(reasons));
    const riskFlagged = uniqueReasons.length > 0;
    const nextStatus =
      riskFlagged && (mtg.status === 'Scheduled' || mtg.status === 'Upcoming') && isPastGrace
        ? 'At Risk'
        : mtg.status;

    return {
      ...mtg,
      status: nextStatus,
      riskFlagged,
      riskReasons: uniqueReasons,
    };
  });
}

/**
 * Generates >= minSlots conflict-free available slots for an advisor starting tomorrow (or fromStartDate).
 */
export function generateAvailableMeetingSlots(params: {
  advisorId: string;
  durationMinutes: number;
  existingMeetings: MeetingRecord[];
  availabilityRules?: EmployeeAvailabilityRule[];
  fromDateISO: string;
  excludeMeetingId?: string;
  desiredCount?: number;
}): MeetingSlotOption[] {
  const {
    advisorId,
    durationMinutes = 45,
    existingMeetings,
    availabilityRules = [],
    fromDateISO,
    excludeMeetingId,
    desiredCount = 4,
  } = params;

  const rule = availabilityRules.find((r) => r.employeeId === advisorId) || {
    employeeId: advisorId,
    workingDays: [1, 2, 3, 4, 5, 6],
    startHour: '09:30',
    endHour: '18:30',
    unavailableDates: [],
  };

  const workStart = hhmmToMinutes(rule.startHour);
  const workEnd = hhmmToMinutes(rule.endHour);
  const safeDuration = Math.max(15, Math.min(180, durationMinutes));
  const candidateStarts = [
    10 * 60,
    11 * 60 + 30,
    14 * 60 + 30,
    16 * 60,
    17 * 60 + 15,
  ];

  const slots: MeetingSlotOption[] = [];

  for (let dayOffset = 1; dayOffset <= 14 && slots.length < desiredCount; dayOffset += 1) {
    const dateISO = addDaysIST(fromDateISO, dayOffset);
    const dow = getDayOfWeekUTC(dateISO);
    if (!rule.workingDays.includes(dow)) continue;
    if (rule.unavailableDates.includes(dateISO)) continue;

    const dayMeetings = existingMeetings.filter(
      (m) =>
        m.id !== excludeMeetingId &&
        m.advisorId === advisorId &&
        m.meetingDate === dateISO &&
        m.status !== 'Cancelled'
    );

    for (const startMin of candidateStarts) {
      if (slots.length >= desiredCount) break;
      const endMin = startMin + safeDuration;
      if (startMin < workStart || endMin > workEnd) continue;

      const startHHMM = minutesToHHMM(startMin);
      const endHHMM = minutesToHHMM(endMin);
      const hasConflict = dayMeetings.some((m) =>
        timesOverlap(startHHMM, endHHMM, m.startTime, m.endTime)
      );
      if (hasConflict) continue;

      slots.push({
        slotId: `SLOT-${dateISO}-${startHHMM.replace(':', '')}`,
        date: dateISO,
        startTime: startHHMM,
        endTime: endHHMM,
        label: `${formatDateIN(dateISO)} · ${formatTime12h(startHHMM)} – ${formatTime12h(endHHMM)} IST`,
      });
    }
  }

  return slots;
}

export function hasAdvisorSlotConflict(params: {
  advisorId: string;
  dateISO: string;
  startTime: string;
  endTime: string;
  existingMeetings: MeetingRecord[];
  excludeMeetingId?: string;
}): boolean {
  return params.existingMeetings.some(
    (m) =>
      m.id !== params.excludeMeetingId &&
      m.advisorId === params.advisorId &&
      m.meetingDate === params.dateISO &&
      m.status !== 'Cancelled' &&
      timesOverlap(params.startTime, params.endTime, m.startTime, m.endTime)
  );
}

export function buildRescheduleClientMessage(params: {
  clientName: string;
  advisorName: string;
  meetingTitle: string;
  rescheduleUrl: string;
  slots: MeetingSlotOption[];
}): string {
  const slotLines = params.slots
    .slice(0, 4)
    .map((s, idx) => `${idx + 1}. ${s.label}`)
    .join('\n');
  return [
    `Namaste ${params.clientName},`,
    `This is ${params.advisorName} from iYojana Wealth Advisory regarding your meeting "${params.meetingTitle}".`,
    `We noticed a scheduling conflict and have reserved convenient time slots for you:`,
    slotLines,
    `Please select your preferred slot directly using this secure one-time link (valid for 48 hours):`,
    params.rescheduleUrl,
    `Warm regards, iYojana Advisory Desk`,
  ].join('\n\n');
}
