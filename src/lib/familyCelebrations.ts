import type {
  CelebrationSettings,
  Client,
  CommunicationLogEntry,
  Employee,
} from '../types/crm.ts';
import { addDaysIST, formatDateIN, resolveAnnualDateInYear } from './formatters.ts';
import { calculateAge } from './validators.ts';

export interface UpcomingCelebrationEvent {
  id: string;
  clientId: string;
  clientName: string;
  familyMemberId?: string;
  personName: string;
  relationship: string;
  occasion: 'Birthday' | 'Marriage Anniversary';
  originalDate: string; // YYYY-MM-DD
  occurrenceDate: string; // YYYY-MM-DD (resolved in target year with Feb 29 handling)
  daysUntil: number;
  turningAgeOrYears: number | null;
  advisorId: string;
  advisorName: string;
  preferredChannel: Client['contact']['preferredCommunicationMethod'];
  recipientContact: string;
  dedupeKey: string;
  alreadyLoggedThisYear: boolean;
  consentGranted: boolean;
}

function diffDaysSigned(fromISO: string, toISO: string): number {
  const [fy, fm, fd] = fromISO.split('-').map(Number);
  const [ty, tm, td] = toISO.split('-').map(Number);
  const ms = Date.UTC(ty, tm - 1, td) - Date.UTC(fy, fm - 1, fd);
  return Math.round(ms / 86_400_000);
}

/**
 * Resolves next occurrence on or after `todayISO` for an annual date (handles Feb 29 in non-leap years
 * via `resolveAnnualDateInYear` and year-end wraparound).
 */
export function getNextAnnualOccurrence(
  originalDateISO: string | undefined,
  todayISO: string
): { occurrenceDate: string; daysUntil: number } | null {
  if (!originalDateISO || !/^\d{4}-\d{2}-\d{2}$/.test(originalDateISO)) return null;
  const currentYear = Number(todayISO.slice(0, 4));
  const thisYearOcc = resolveAnnualDateInYear(originalDateISO, currentYear);
  if (!thisYearOcc) return null;

  if (thisYearOcc >= todayISO) {
    return { occurrenceDate: thisYearOcc, daysUntil: diffDaysSigned(todayISO, thisYearOcc) };
  }

  const nextYearOcc = resolveAnnualDateInYear(originalDateISO, currentYear + 1);
  if (!nextYearOcc) return null;
  return { occurrenceDate: nextYearOcc, daysUntil: diffDaysSigned(todayISO, nextYearOcc) };
}

export function buildUpcomingCelebrations(params: {
  clients: Client[];
  employees: Employee[];
  communicationLogs: CommunicationLogEntry[];
  todayISO: string;
  windowDays?: number;
  advisorFilterId?: string;
}): UpcomingCelebrationEvent[] {
  const { clients, employees, communicationLogs, todayISO, windowDays = 30, advisorFilterId } = params;
  const empMap = new Map(employees.map((e) => [e.id, e]));
  const loggedDedupeKeys = new Set(
    communicationLogs.map((l) => l.dedupeKey).filter((k): k is string => Boolean(k))
  );
  const events: UpcomingCelebrationEvent[] = [];

  for (const client of clients) {
    if (client.isArchived || client.clientStatus === 'Inactive') continue;
    const advisorId = client.assignments?.primaryRmId || client.relationshipManagerId || 'EMP-03';
    if (advisorFilterId && advisorId !== advisorFilterId) continue;
    const advisorName = empMap.get(advisorId)?.name || 'iYojana Advisor';
    const consentGranted = client.broadcastOptIn !== 'N';
    const preferredChannel = client.contact?.preferredCommunicationMethod || 'WhatsApp';
    const clientContact =
      preferredChannel === 'Email'
        ? client.contact?.email || client.email
        : client.contact?.whatsappNumber || client.contact?.primaryMobile || client.mobile;

    // 1. Primary Client Birthday
    const clientBday = getNextAnnualOccurrence(client.dob, todayISO);
    if (clientBday && clientBday.daysUntil <= windowDays) {
      const occYear = clientBday.occurrenceDate.slice(0, 4);
      const dedupeKey = `bday:${client.id}:SELF:${occYear}`;
      events.push({
        id: `CEL-BD-${client.id}`,
        clientId: client.id,
        clientName: client.fullName,
        personName: client.fullName,
        relationship: 'Self (Primary Client)',
        occasion: 'Birthday',
        originalDate: client.dob,
        occurrenceDate: clientBday.occurrenceDate,
        daysUntil: clientBday.daysUntil,
        turningAgeOrYears: calculateAge(client.dob, clientBday.occurrenceDate),
        advisorId,
        advisorName,
        preferredChannel,
        recipientContact: clientContact,
        dedupeKey,
        alreadyLoggedThisYear: loggedDedupeKeys.has(dedupeKey),
        consentGranted,
      });
    }

    // 2. Primary Client Marriage Anniversary (gracefully skips missing anniversary)
    if (client.maritalStatus === 'Married' && client.marriageAnniversary) {
      const clientAnniv = getNextAnnualOccurrence(client.marriageAnniversary, todayISO);
      if (clientAnniv && clientAnniv.daysUntil <= windowDays) {
        const occYear = clientAnniv.occurrenceDate.slice(0, 4);
        const dedupeKey = `anniv:${client.id}:SELF:${occYear}`;
        events.push({
          id: `CEL-AN-${client.id}`,
          clientId: client.id,
          clientName: client.fullName,
          personName: client.spouseName ? `${client.fullName} & ${client.spouseName}` : client.fullName,
          relationship: 'Client Marriage Anniversary',
          occasion: 'Marriage Anniversary',
          originalDate: client.marriageAnniversary,
          occurrenceDate: clientAnniv.occurrenceDate,
          daysUntil: clientAnniv.daysUntil,
          turningAgeOrYears: calculateAge(client.marriageAnniversary, clientAnniv.occurrenceDate),
          advisorId,
          advisorName,
          preferredChannel,
          recipientContact: clientContact,
          dedupeKey,
          alreadyLoggedThisYear: loggedDedupeKeys.has(dedupeKey),
          consentGranted,
        });
      }
    }

    // 3. Family Member Birthdays & Anniversaries
    for (const fam of client.familyMembers || []) {
      if (fam.isAlive === false) continue;
      const famContact = fam.phone || fam.email || clientContact;

      if (fam.dob) {
        const famBday = getNextAnnualOccurrence(fam.dob, todayISO);
        if (famBday && famBday.daysUntil <= windowDays) {
          const occYear = famBday.occurrenceDate.slice(0, 4);
          const dedupeKey = `bday:${client.id}:${fam.id}:${occYear}`;
          events.push({
            id: `CEL-FAM-BD-${client.id}-${fam.id}`,
            clientId: client.id,
            clientName: client.fullName,
            familyMemberId: fam.id,
            personName: fam.fullName,
            relationship:
              fam.relationship === 'Other' && fam.customRelationship
                ? fam.customRelationship
                : fam.relationship,
            occasion: 'Birthday',
            originalDate: fam.dob,
            occurrenceDate: famBday.occurrenceDate,
            daysUntil: famBday.daysUntil,
            turningAgeOrYears: calculateAge(fam.dob, famBday.occurrenceDate),
            advisorId,
            advisorName,
            preferredChannel,
            recipientContact: famContact,
            dedupeKey,
            alreadyLoggedThisYear: loggedDedupeKeys.has(dedupeKey),
            consentGranted,
          });
        }
      }

      if (fam.anniversaryDate) {
        const famAnniv = getNextAnnualOccurrence(fam.anniversaryDate, todayISO);
        if (famAnniv && famAnniv.daysUntil <= windowDays) {
          const occYear = famAnniv.occurrenceDate.slice(0, 4);
          const dedupeKey = `anniv:${client.id}:${fam.id}:${occYear}`;
          events.push({
            id: `CEL-FAM-AN-${client.id}-${fam.id}`,
            clientId: client.id,
            clientName: client.fullName,
            familyMemberId: fam.id,
            personName: fam.fullName,
            relationship:
              fam.relationship === 'Other' && fam.customRelationship
                ? `${fam.customRelationship} Anniversary`
                : `${fam.relationship} Anniversary`,
            occasion: 'Marriage Anniversary',
            originalDate: fam.anniversaryDate,
            occurrenceDate: famAnniv.occurrenceDate,
            daysUntil: famAnniv.daysUntil,
            turningAgeOrYears: calculateAge(fam.anniversaryDate, famAnniv.occurrenceDate),
            advisorId,
            advisorName,
            preferredChannel,
            recipientContact: famContact,
            dedupeKey,
            alreadyLoggedThisYear: loggedDedupeKeys.has(dedupeKey),
            consentGranted,
          });
        }
      }
    }
  }

  return events.sort(
    (a, b) => a.daysUntil - b.daysUntil || a.personName.localeCompare(b.personName)
  );
}

export function renderCelebrationGreeting(
  event: Pick<UpcomingCelebrationEvent, 'personName' | 'advisorName' | 'occasion' | 'occurrenceDate'>,
  config?: CelebrationSettings
): string {
  const defaultTemplate =
    event.occasion === 'Birthday'
      ? config?.defaultBirthdayTemplate ||
        'Warm Birthday Wishes {{name}}! Wishing you and your family good health, peace, and continued prosperity. Warm regards, {{advisorName}}, iYojana Wealth Advisory.'
      : config?.defaultAnniversaryTemplate ||
        'Happy Marriage Anniversary {{name}}! Wishing you many more years of togetherness and financial harmony. Warm regards, {{advisorName}}, iYojana Wealth Advisory.';

  return defaultTemplate
    .replace(/\{\{name\}\}/g, event.personName)
    .replace(/\{\{advisorName\}\}/g, event.advisorName)
    .replace(/\{\{date\}\}/g, formatDateIN(event.occurrenceDate));
}

export function summarizeMilestoneBuckets(events: UpcomingCelebrationEvent[]) {
  return {
    todayCount: events.filter((e) => e.daysUntil === 0).length,
    within7DaysCount: events.filter((e) => e.daysUntil >= 0 && e.daysUntil <= 7).length,
    within30DaysCount: events.filter((e) => e.daysUntil >= 0 && e.daysUntil <= 30).length,
    futureAnchorISO: addDaysIST,
  };
}
