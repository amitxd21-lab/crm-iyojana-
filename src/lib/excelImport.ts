import * as XLSX from 'xlsx';
import type {
  Client,
  ImportDuplicatePolicy,
  ImportTargetModule,
  Investment,
  Lead,
  ProductCategory,
  SmartContact,
} from '../types/crm.ts';
import {
  cleanIndianMobileDigits,
  isValidEmail,
  isValidIndianPhone,
  isValidPanFormat,
  normalizeSegment,
} from './validators.ts';
import { normalizeClientRecord } from './migrations.ts';
import { getTodayISO_IST } from './formatters.ts';

export interface ParsedWorksheet {
  name: string;
  headers: string[];
  rows: Record<string, string>[];
  headerRowIndex: number;
  skippedTitleBanner?: string;
}

export interface ParsedWorkbookResult {
  fileName: string;
  sheets: ParsedWorksheet[];
}

export interface FieldMappingSpec {
  key: string;
  label: string;
  required: boolean;
  aliases: string[];
}

export const MODULE_FIELD_SPECS: Record<ImportTargetModule, FieldMappingSpec[]> = {
  Clients: [
    { key: 'fullName', label: 'Client / User Name', required: true, aliases: ['user name', 'client name', 'full name', 'name'] },
    { key: 'mobile', label: 'Phone / Mobile Number', required: false, aliases: ['phone number', 'mobile', 'phone', 'contact', 'mobile no'] },
    { key: 'email', label: 'Email Address', required: false, aliases: ['email', 'email id', 'e-mail'] },
    { key: 'panMasked', label: 'PAN Reference', required: false, aliases: ['pan', 'pan no', 'pan number', 'pan_masked'] },
    { key: 'dob', label: 'Date of Birth', required: false, aliases: ['dob', 'date of birth', 'birth date'] },
    { key: 'city', label: 'City', required: false, aliases: ['city', 'location', 'branch'] },
    { key: 'segment', label: 'Classification (Retail/HNI/Ultra HNI)', required: false, aliases: ['segment', 'classification', 'tier'] },
    { key: 'primaryRmId', label: 'Assigned RM / Advisor ID', required: false, aliases: ['rm', 'primary rm', 'relationship manager', 'advisor', 'employee id'] },
    { key: 'currentAum', label: 'Current AUM / Portfolio Value (₹)', required: false, aliases: ['current aum', 'aum', 'portfolio value', 'current value'] },
    { key: 'investedAmount', label: 'Total Invested Amount (₹)', required: false, aliases: ['invested amount', 'invested', 'cost value'] },
    { key: 'familyGroupId', label: 'Family Group ID', required: false, aliases: ['family group', 'family group id', 'household id'] },
    { key: 'broadcastOptIn', label: 'Broadcast List (Y/N/NA)', required: false, aliases: ['broadcast list', 'broadcast', 'opt in'] },
    { key: 'notes', label: 'Notes / Remarks', required: false, aliases: ['notes', 'remarks', 'comment'] },
  ],
  Investments: [
    { key: 'clientName', label: 'Client Name (or Client ID)', required: true, aliases: ['client name', 'user name', 'investor name', 'client id', 'client'] },
    { key: 'folioOrPolicyNo', label: 'Policy No / Folio No', required: true, aliases: ['policy no', 'folio no', 'folio', 'policy number', 'policy'] },
    { key: 'productCategory', label: 'Product Category', required: false, aliases: ['product category', 'category', 'asset class'] },
    { key: 'productName', label: 'Plan / Product / Scheme Name', required: false, aliases: ['plan no', 'plan', 'product name', 'fund name', 'script name', 'policy name'] },
    { key: 'provider', label: 'Provider / AMC / Insurer', required: false, aliases: ['provider', 'company', 'amc', 'insurer'] },
    { key: 'investmentDate', label: 'Investment Date / DOC', required: false, aliases: ['doc', 'investment date', 'start date', 'date'] },
    { key: 'investedAmount', label: 'Premium / Invested Amount (₹)', required: true, aliases: ['premium', 'invested amount', 'investment value', 'amount', 'annual premium'] },
    { key: 'currentValue', label: 'Current / Surrender Value (₹)', required: false, aliases: ['current value', 'surrender value', 'valuation'] },
    { key: 'sumAssured', label: 'Sum Assured / Life Cover (₹)', required: false, aliases: ['sum assured', 'sum insured', 'life cover'] },
    { key: 'maturityDate', label: 'Maturity / FUP Date', required: false, aliases: ['maturity date', 'fup', 'renewal date'] },
    { key: 'payMode', label: 'Pay Mode / Frequency', required: false, aliases: ['pay mode', 'frequency', 'mode'] },
    { key: 'broughtByEmployeeId', label: 'Brought By Employee ID', required: false, aliases: ['employee id', 'advisor', 'brought by', 'rm'] },
  ],
  Leads: [
    { key: 'fullName', label: 'Lead Name / Group Name', required: true, aliases: ['user name', 'lead name', 'full name', 'name', 'group'] },
    { key: 'mobile', label: 'Phone / Mobile', required: false, aliases: ['phone number', 'mobile', 'phone'] },
    { key: 'email', label: 'Email / Channel Note', required: false, aliases: ['email', 'email id'] },
    { key: 'leadSource', label: 'Lead Source', required: false, aliases: ['lead source', 'source', 'channel'] },
    { key: 'expectedInvestment', label: 'Expected Investment (₹)', required: false, aliases: ['expected investment', 'expected', 'ticket size'] },
    { key: 'segment', label: 'Segment', required: false, aliases: ['segment', 'classification'] },
    { key: 'leadOwnerId', label: 'Lead Owner ID', required: false, aliases: ['owner', 'lead owner', 'employee id', 'rm'] },
    { key: 'notes', label: 'Notes / Broadcast Members', required: false, aliases: ['notes', 'remarks', 'members'] },
  ],
  Contacts: [
    { key: 'fullName', label: 'Contact Full Name', required: true, aliases: ['full name', 'contact name', 'name', 'person'] },
    { key: 'mobile', label: 'Mobile / Phone Number', required: false, aliases: ['mobile', 'phone', 'phone number', 'contact no'] },
    { key: 'email', label: 'Email Address', required: false, aliases: ['email', 'email id', 'e-mail'] },
    { key: 'company', label: 'Company / Organization', required: false, aliases: ['company', 'organization', 'org', 'firm'] },
    { key: 'designation', label: 'Designation / Title', required: false, aliases: ['designation', 'title', 'role', 'position'] },
    { key: 'city', label: 'City', required: false, aliases: ['city', 'location', 'branch'] },
    { key: 'address', label: 'Office / Visiting Card Address', required: false, aliases: ['address', 'office address', 'street'] },
    { key: 'website', label: 'Website', required: false, aliases: ['website', 'url', 'web'] },
    { key: 'tags', label: 'Tags (comma-separated)', required: false, aliases: ['tags', 'tag', 'category', 'label'] },
    { key: 'notes', label: 'Notes / Context', required: false, aliases: ['notes', 'remarks', 'comment'] },
  ],
};

function cleanCellValue(val: unknown): string {
  if (val === null || val === undefined) return '';
  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    return val.toISOString().slice(0, 10);
  }
  return String(val).replace(/\s+/g, ' ').trim();
}

function isPlaceholderToken(val: string): boolean {
  const v = val.trim();
  return v === '' || v === '-' || v === '—' || v === '###' || v.toUpperCase() === 'NA' || v.toUpperCase() === 'N/A';
}

export function normalizeImportedDate(raw: string): { iso?: string; issue?: string } {
  const trimmed = raw.trim();
  if (!trimmed || trimmed === '-' || trimmed === '###') {
    return { issue: trimmed === '###' ? 'Placeholder "###" date replaced/omitted' : undefined };
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return { iso: trimmed };
  // MM-YYYY maturity style e.g. 11-2104 or 07-2036
  const mmYyyy = trimmed.match(/^(\d{2})-(\d{4})$/);
  if (mmYyyy) {
    return { iso: `${mmYyyy[2]}-${mmYyyy[1]}-01` };
  }
  // M/D/YYYY or DD/MM/YYYY
  const slash = trimmed.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})$/);
  if (slash) {
    const a = Number(slash[1]);
    const b = Number(slash[2]);
    let y = Number(slash[3]);
    if (y < 100) y += y >= 50 ? 1900 : 2000;
    // Detect US M/D/YYYY if second part > 12, else DD/MM/YYYY if first part > 12, default DD/MM/YYYY
    let month = b;
    let day = a;
    if (b > 12 && a <= 12) {
      month = a;
      day = b;
    }
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return {
        iso: `${String(y).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
      };
    }
  }
  // Excel serial number (e.g. 45200)
  if (/^\d{5}$/.test(trimmed)) {
    const serial = Number(trimmed);
    const utcMs = (serial - 25569) * 86400 * 1000;
    const dt = new Date(utcMs);
    if (!Number.isNaN(dt.getTime())) {
      return { iso: dt.toISOString().slice(0, 10) };
    }
  }
  return { issue: `Unrecognized date format "${trimmed}"` };
}

export function parseINRNumber(raw: string): number {
  if (!raw) return 0;
  // Handle strings like "47,486 (GST 48,554)" -> take base figure before parentheses
  const beforeParen = raw.split('(')[0] || raw;
  const cleaned = beforeParen.replace(/[₹,\s]/g, '');
  const n = Number(cleaned);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

export function validateNumericAumToken(raw: string): { valid: boolean; value: number; message?: string } {
  const trimmed = (raw || '').trim();
  if (!trimmed || isPlaceholderToken(trimmed)) {
    return { valid: true, value: 0 };
  }
  const beforeParen = trimmed.split('(')[0] || trimmed;
  const cleaned = beforeParen.replace(/[₹,\s]/g, '');
  const n = Number(cleaned);
  if (!Number.isFinite(n)) {
    return { valid: false, value: 0, message: `Non-numeric AUM value "${trimmed}".` };
  }
  if (n < 0) {
    return { valid: false, value: 0, message: `Negative AUM value "${trimmed}" is not allowed.` };
  }
  return { valid: true, value: n };
}

export function parseWorkbookArrayBuffer(fileName: string, data: ArrayBuffer | Uint8Array): ParsedWorkbookResult {
  const wb = XLSX.read(data, { type: 'array', cellDates: false });
  const sheets: ParsedWorksheet[] = [];

  for (const sheetName of wb.SheetNames) {
    const ws = wb.Sheets[sheetName];
    const matrix = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, defval: '' });
    if (matrix.length === 0) continue;

    // Detect header row: choose first row within top 6 rows with >= 2 non-empty cells and recognizable label diversity
    let headerIdx = 0;
    let skippedTitleBanner: string | undefined;
    for (let i = 0; i < Math.min(6, matrix.length); i += 1) {
      const cells = matrix[i].map(cleanCellValue).filter(Boolean);
      const nextCells = i + 1 < matrix.length ? matrix[i + 1].map(cleanCellValue).filter(Boolean) : [];
      if (cells.length === 1 && nextCells.length >= 2) {
        skippedTitleBanner = cells[0];
        headerIdx = i + 1;
        break;
      }
      if (cells.length >= 2) {
        headerIdx = i;
        break;
      }
    }

    const rawHeaders = (matrix[headerIdx] || []).map(cleanCellValue);
    const headers = rawHeaders.map((h, idx) => h || `Column_${idx + 1}`);
    const rows: Record<string, string>[] = [];

    for (let r = headerIdx + 1; r < matrix.length; r += 1) {
      const rowArr = matrix[r] || [];
      const obj: Record<string, string> = {};
      let hasAnyValue = false;
      headers.forEach((h, cIdx) => {
        const v = cleanCellValue(rowArr[cIdx]);
        if (v) hasAnyValue = true;
        obj[h] = v;
      });
      if (hasAnyValue) rows.push(obj);
    }

    sheets.push({ name: sheetName, headers, rows, headerRowIndex: headerIdx, skippedTitleBanner });
  }

  return { fileName, sheets };
}

export function autoDetectColumnMappings(
  headers: string[],
  targetModule: ImportTargetModule
): Record<string, string> {
  const specs = MODULE_FIELD_SPECS[targetModule];
  const mapping: Record<string, string> = {};

  for (const spec of specs) {
    const exactMatch = headers.find((h) =>
      spec.aliases.some((a) => h.trim().toLowerCase() === a)
    );
    if (exactMatch) {
      mapping[spec.key] = exactMatch;
      continue;
    }
    const partialMatch = headers.find((h) =>
      spec.aliases.some((a) => h.trim().toLowerCase().includes(a))
    );
    if (partialMatch) {
      mapping[spec.key] = partialMatch;
    }
  }
  return mapping;
}

export interface ValidatedImportRow {
  rowNumber: number;
  raw: Record<string, string>;
  mapped: Record<string, string>;
  status: 'valid' | 'warning' | 'error';
  duplicateOfId?: string;
  duplicateMatchBy?: string;
  messages: string[];
  actionToTake: 'insert' | 'update' | 'skip' | 'error';
}

export interface ImportValidationReport {
  targetModule: ImportTargetModule;
  duplicatePolicy: ImportDuplicatePolicy;
  rows: ValidatedImportRow[];
  validCount: number;
  warningCount: number;
  errorCount: number;
  duplicateCount: number;
}

function checkTypoEmailDomain(email: string): string | null {
  const domain = email.split('@')[1]?.toLowerCase() || '';
  if (domain === 'gmai.com' || domain === 'gmial.com' || domain === 'yaho.com') {
    return `Suspicious email domain "${domain}"`;
  }
  return null;
}

export function validateMappedImportRows(
  rows: Record<string, string>[],
  mapping: Record<string, string>,
  targetModule: ImportTargetModule,
  duplicatePolicy: ImportDuplicatePolicy,
  existingClients: Client[],
  existingInvestments: Investment[],
  existingLeads: Lead[],
  existingContacts: SmartContact[] = []
): ImportValidationReport {
  const reportRows: ValidatedImportRow[] = [];

  rows.forEach((raw, idx) => {
    const rowNumber = idx + 1;
    const mapped: Record<string, string> = {};
    for (const [fieldKey, colHeader] of Object.entries(mapping)) {
      if (colHeader) mapped[fieldKey] = (raw[colHeader] || '').trim();
    }

    const messages: string[] = [];
    let isError = false;
    let duplicateOfId: string | undefined;
    let duplicateMatchBy: string | undefined;

    if (targetModule === 'Clients') {
      const name = mapped.fullName || '';
      if (!name || isPlaceholderToken(name)) {
        isError = true;
        messages.push('Missing client name.');
      }

      const rawPhone = mapped.mobile || '';
      if (rawPhone && !isPlaceholderToken(rawPhone)) {
        if (!isValidIndianPhone(rawPhone)) {
          messages.push(`Invalid Indian mobile "${rawPhone}" (expected 10 digits starting 6-9).`);
        }
      } else {
        messages.push('No mobile number supplied; will use placeholder.');
      }

      const rawEmail = mapped.email || '';
      if (rawEmail && !isPlaceholderToken(rawEmail)) {
        if (!isValidEmail(rawEmail)) {
          messages.push(`Malformed email "${rawEmail}".`);
        } else {
          const typo = checkTypoEmailDomain(rawEmail);
          if (typo) messages.push(typo);
        }
      }

      const rawPan = mapped.panMasked || '';
      if (rawPan && !isPlaceholderToken(rawPan) && !isValidPanFormat(rawPan)) {
        messages.push(`Invalid PAN format "${rawPan}".`);
      }

      if (mapped.dob) {
        const parsedDob = normalizeImportedDate(mapped.dob);
        if (parsedDob.issue) messages.push(parsedDob.issue);
      }

      if (mapped.currentAum) {
        const aumCheck = validateNumericAumToken(mapped.currentAum);
        if (!aumCheck.valid) {
          isError = true;
          messages.push(aumCheck.message || 'Invalid Current AUM value.');
        }
      }
      if (mapped.investedAmount) {
        const invCheck = validateNumericAumToken(mapped.investedAmount);
        if (!invCheck.valid) {
          isError = true;
          messages.push(invCheck.message || 'Invalid Invested Amount value.');
        }
      }

      // Duplicate check against existing clients
      const cleanPhone = cleanIndianMobileDigits(rawPhone);
      const cleanPan = rawPan.trim().toUpperCase();
      const dup = existingClients.find((c) => {
        if (c.isArchived) return false;
        if (cleanPhone.length === 10 && cleanIndianMobileDigits(c.mobile) === cleanPhone) {
          duplicateMatchBy = 'Mobile';
          return true;
        }
        if (rawEmail && c.email.toLowerCase() === rawEmail.toLowerCase()) {
          duplicateMatchBy = 'Email';
          return true;
        }
        if (cleanPan && !cleanPan.includes('*') && c.panMasked && c.panMasked.toUpperCase() === cleanPan) {
          duplicateMatchBy = 'PAN';
          return true;
        }
        if (name && c.fullName.trim().toLowerCase() === name.trim().toLowerCase()) {
          duplicateMatchBy = 'Exact Name';
          return true;
        }
        return false;
      });
      if (dup) duplicateOfId = dup.id;
    } else if (targetModule === 'Investments') {
      const clientToken = mapped.clientName || '';
      // Strip trailing "(98xxxxxxxx)" style phone suffixes seen in policy sheets
      const cleanClientName = clientToken.replace(/\([^)]*\)\s*$/, '').trim();
      const folio = mapped.folioOrPolicyNo || '';
      const amt = parseINRNumber(mapped.investedAmount || '');

      if (!cleanClientName || isPlaceholderToken(cleanClientName)) {
        isError = true;
        messages.push('Missing Investor / Client name.');
      }
      if (!folio || isPlaceholderToken(folio)) {
        isError = true;
        messages.push('Missing Policy / Folio number.');
      }
      if (amt <= 0 && !mapped.sumAssured) {
        messages.push('Premium/Invested amount is 0; verify before posting.');
      }
      if (mapped.investmentDate) {
        const d = normalizeImportedDate(mapped.investmentDate);
        if (d.issue) messages.push(d.issue);
      }
      if (mapped.maturityDate) {
        const md = normalizeImportedDate(mapped.maturityDate);
        if (md.issue) messages.push(md.issue);
      }
      const matchedClient = existingClients.find(
        (c) =>
          !c.isArchived &&
          (c.id.toLowerCase() === cleanClientName.toLowerCase() ||
            c.fullName.toLowerCase() === cleanClientName.toLowerCase())
      );
      if (!matchedClient && cleanClientName) {
        messages.push(`Client "${cleanClientName}" not matched; will auto-create or link.`);
      }
      const dupInv = existingInvestments.find(
        (i) => folio && i.folioOrPolicyNo.toLowerCase() === folio.toLowerCase()
      );
      if (dupInv) {
        duplicateOfId = dupInv.id;
        duplicateMatchBy = 'Policy/Folio No';
      }
    } else if (targetModule === 'Leads') {
      const name = mapped.fullName || '';
      if (!name || isPlaceholderToken(name)) {
        isError = true;
        messages.push('Missing Lead / Cohort name.');
      }
      if (mapped.mobile && !isPlaceholderToken(mapped.mobile) && !isValidIndianPhone(mapped.mobile)) {
        messages.push(`Invalid Indian mobile "${mapped.mobile}".`);
      }
      const dupLead = existingLeads.find(
        (l) => name && l.fullName.trim().toLowerCase() === name.trim().toLowerCase()
      );
      if (dupLead) {
        duplicateOfId = dupLead.id;
        duplicateMatchBy = 'Lead Name';
      }
    } else if (targetModule === 'Contacts') {
      const name = mapped.fullName || '';
      if (!name || isPlaceholderToken(name)) {
        isError = true;
        messages.push('Missing contact name.');
      }
      const rawPhone = mapped.mobile || '';
      if (rawPhone && !isPlaceholderToken(rawPhone) && !isValidIndianPhone(rawPhone)) {
        messages.push(`Invalid Indian mobile "${rawPhone}".`);
      }
      const rawEmail = mapped.email || '';
      if (rawEmail && !isPlaceholderToken(rawEmail) && !isValidEmail(rawEmail)) {
        messages.push(`Malformed email "${rawEmail}".`);
      }
      const cleanPhone = cleanIndianMobileDigits(rawPhone);
      const dupContact = existingContacts.find((ct) => {
        if (cleanPhone.length === 10 && cleanIndianMobileDigits(ct.mobile) === cleanPhone) {
          duplicateMatchBy = 'Mobile';
          return true;
        }
        if (rawEmail && ct.email && ct.email.toLowerCase() === rawEmail.toLowerCase()) {
          duplicateMatchBy = 'Email';
          return true;
        }
        return false;
      });
      if (dupContact) {
        duplicateOfId = dupContact.id;
      }
    }

    let actionToTake: ValidatedImportRow['actionToTake'] = 'insert';
    if (isError) {
      actionToTake = 'error';
    } else if (duplicateOfId) {
      if (duplicatePolicy === 'skip') actionToTake = 'skip';
      else if (duplicatePolicy === 'update') actionToTake = 'update';
      else actionToTake = 'insert';
    }

    const status: ValidatedImportRow['status'] = isError
      ? 'error'
      : messages.length > 0 || duplicateOfId
      ? 'warning'
      : 'valid';

    reportRows.push({
      rowNumber,
      raw,
      mapped,
      status,
      duplicateOfId,
      duplicateMatchBy,
      messages,
      actionToTake,
    });
  });

  return {
    targetModule,
    duplicatePolicy,
    rows: reportRows,
    validCount: reportRows.filter((r) => r.status === 'valid').length,
    warningCount: reportRows.filter((r) => r.status === 'warning').length,
    errorCount: reportRows.filter((r) => r.status === 'error').length,
    duplicateCount: reportRows.filter((r) => Boolean(r.duplicateOfId)).length,
  };
}

export function buildImportEntitiesFromValidation(
  report: ImportValidationReport,
  actorId: string,
  existingClients: Client[],
  existingInvestments: Investment[],
  existingLeads: Lead[],
  existingContacts: SmartContact[] = []
): {
  clientsToUpsert: Client[];
  investmentsToUpsert: Investment[];
  leadsToUpsert: Lead[];
  contactsToUpsert: SmartContact[];
  insertedIds: string[];
  updatedCount: number;
  skippedCount: number;
} {
  const today = getTodayISO_IST();
  const clientsToUpsert: Client[] = [];
  const investmentsToUpsert: Investment[] = [];
  const leadsToUpsert: Lead[] = [];
  const contactsToUpsert: SmartContact[] = [];
  const insertedIds: string[] = [];
  let updatedCount = 0;
  let skippedCount = 0;

  let maxClientNum = existingClients.reduce((m, c) => {
    const n = parseInt(c.id.replace(/\D/g, ''), 10);
    return Number.isNaN(n) ? m : Math.max(m, n);
  }, 2050);

  let maxInvNum = existingInvestments.reduce((m, i) => {
    const n = parseInt(i.id.replace(/\D/g, ''), 10);
    return Number.isNaN(n) ? m : Math.max(m, n);
  }, 4100);

  let maxLeadNum = existingLeads.reduce((m, l) => {
    const n = parseInt(l.id.replace(/\D/g, ''), 10);
    return Number.isNaN(n) ? m : Math.max(m, n);
  }, 1050);

  let maxContactNum = existingContacts.reduce((m, c) => {
    const n = parseInt(c.id.replace(/\D/g, ''), 10);
    return Number.isNaN(n) ? m : Math.max(m, n);
  }, 100);

  const localClientLookup = new Map<string, Client>(
    existingClients.map((c) => [c.fullName.trim().toLowerCase(), c])
  );

  for (const row of report.rows) {
    if (row.actionToTake === 'error') continue;
    if (row.actionToTake === 'skip') {
      skippedCount += 1;
      continue;
    }

    if (report.targetModule === 'Clients') {
      const m = row.mapped;
      const cleanPhoneDigits = cleanIndianMobileDigits(m.mobile);
      const formattedPhone =
        cleanPhoneDigits.length === 10
          ? `+91 ${cleanPhoneDigits.slice(0, 5)} ${cleanPhoneDigits.slice(5)}`
          : `+91 90099 ${String(10000 + row.rowNumber).slice(-5)}`;
      const parsedDob = normalizeImportedDate(m.dob || '');
      const pan = m.panMasked && isValidPanFormat(m.panMasked) ? m.panMasked.toUpperCase() : 'IX***1000A';
      const rmId = m.primaryRmId ? m.primaryRmId.trim() : '';

      if (row.actionToTake === 'update' && row.duplicateOfId) {
        const prev = existingClients.find((c) => c.id === row.duplicateOfId);
        if (prev) {
          const updated = normalizeClientRecord({
            ...prev,
            fullName: m.fullName || prev.fullName,
            mobile: cleanPhoneDigits.length === 10 ? formattedPhone : prev.mobile,
            email: isValidEmail(m.email) ? m.email : prev.email,
            city: m.city || prev.city,
            panMasked: m.panMasked && isValidPanFormat(m.panMasked) ? pan : prev.panMasked,
            segment: m.segment ? normalizeSegment(m.segment) : prev.segment,
            dataSource: 'Excel Import',
            notes: m.notes ? `${prev.notes}\n${m.notes}`.trim() : prev.notes,
          });
          clientsToUpsert.push(updated);
          updatedCount += 1;
          continue;
        }
      }

      maxClientNum += 1;
      const newId = `CL-${maxClientNum}`;
      const newClient = normalizeClientRecord({
        id: newId,
        fullName: m.fullName,
        mobile: formattedPhone,
        email: isValidEmail(m.email) ? m.email : `import.${maxClientNum}@iyojana-demo.in`,
        dob: parsedDob.iso || '1985-01-01',
        city: m.city || 'Mumbai',
        panMasked: pan,
        segment: normalizeSegment(m.segment),
        familyGroupId: m.familyGroupId ? m.familyGroupId.trim() : undefined,
        relationshipManagerId: rmId,
        clientStatus: 'Existing',
        sourceOfClient: 'Excel Import',
        broadcastOptIn: m.broadcastOptIn === 'Y' || m.broadcastOptIn === 'N' ? m.broadcastOptIn : 'NA',
        dataSource: 'Excel Import',
        notes: m.notes || 'Imported via Excel/CSV Data Import Center.',
        history: [
          {
            id: `HIS-IMP-${Date.now()}-${row.rowNumber}`,
            timestamp: new Date().toISOString(),
            date: today,
            actorId,
            actorName: 'Data Import Center',
            actorRole: 'Admin',
            category: 'Profile',
            summary: `Imported client from spreadsheet row #${row.rowNumber}.`,
          },
        ],
      });
      clientsToUpsert.push(newClient);
      localClientLookup.set(newClient.fullName.trim().toLowerCase(), newClient);
      insertedIds.push(newId);

      const importedAum = validateNumericAumToken(m.currentAum || '').value;
      const importedInv = validateNumericAumToken(m.investedAmount || '').value;
      if (importedAum > 0 || importedInv > 0) {
        maxInvNum += 1;
        const invId = `INV-${maxInvNum}`;
        investmentsToUpsert.push({
          id: invId,
          clientId: newId,
          productCategory: 'Mutual Funds',
          productName: 'Imported Portfolio Opening Balance',
          provider: 'iYojana Import',
          investmentDate: today,
          investedAmount: importedInv > 0 ? importedInv : importedAum,
          currentValue: importedAum > 0 ? importedAum : importedInv,
          valuationDate: today,
          folioOrPolicyNo: `IMP-${newId}`,
          broughtByEmployeeId: rmId || undefined,
          transactionStatus: 'Active',
          dataSource: 'Excel Import',
        });
        insertedIds.push(invId);
      }
    } else if (report.targetModule === 'Investments') {
      const m = row.mapped;
      const rawClientName = (m.clientName || '').replace(/\([^)]*\)\s*$/, '').trim();
      let client =
        existingClients.find((c) => c.id.toLowerCase() === rawClientName.toLowerCase()) ||
        localClientLookup.get(rawClientName.toLowerCase());

      if (!client) {
        maxClientNum += 1;
        const cid = `CL-${maxClientNum}`;
        client = normalizeClientRecord({
          id: cid,
          fullName: rawClientName || `Imported Client ${maxClientNum}`,
          relationshipManagerId: m.broughtByEmployeeId || '',
          sourceOfClient: 'Excel Import',
          dataSource: 'Excel Import',
          clientStatus: 'Existing',
        });
        clientsToUpsert.push(client);
        localClientLookup.set(client.fullName.trim().toLowerCase(), client);
        insertedIds.push(cid);
      }

      const invested = parseINRNumber(m.investedAmount || '');
      const currentVal = parseINRNumber(m.currentValue || '') || invested;
      const sumAssured = parseINRNumber(m.sumAssured || '');
      const parsedDate = normalizeImportedDate(m.investmentDate || '');
      const parsedMaturity = normalizeImportedDate(m.maturityDate || '');

      const catRaw = (m.productCategory || '').trim() as ProductCategory;
      const productCategory: ProductCategory = catRaw || 'Life Insurance';

      if (row.actionToTake === 'update' && row.duplicateOfId) {
        const prev = existingInvestments.find((i) => i.id === row.duplicateOfId);
        if (prev) {
          investmentsToUpsert.push({
            ...prev,
            investedAmount: invested > 0 ? invested : prev.investedAmount,
            currentValue: currentVal > 0 ? currentVal : prev.currentValue,
            sumAssured: sumAssured > 0 ? sumAssured : prev.sumAssured,
            valuationDate: today,
            dataSource: 'Excel Import',
          });
          updatedCount += 1;
          continue;
        }
      }

      maxInvNum += 1;
      const invId = `INV-${maxInvNum}`;
      investmentsToUpsert.push({
        id: invId,
        clientId: client.id,
        productCategory,
        insuranceSubCategory: productCategory === 'Insurance' || productCategory === 'Life Insurance' ? 'Life Insurance' : undefined,
        productName: m.productName || 'Imported Policy / Holding',
        provider: m.provider || 'LIC of India',
        investmentDate: parsedDate.iso || today,
        investedAmount: invested,
        currentValue: currentVal,
        valuationDate: today,
        folioOrPolicyNo: m.folioOrPolicyNo || `POL-${maxInvNum}`,
        sumAssured: sumAssured || undefined,
        maturityDate: parsedMaturity.iso,
        broughtByEmployeeId: m.broughtByEmployeeId !== undefined ? m.broughtByEmployeeId : client.assignments.primaryRmId,
        transactionStatus: 'Active',
        dataSource: 'Excel Import',
      });
      insertedIds.push(invId);
    } else if (report.targetModule === 'Leads') {
      const m = row.mapped;
      if (row.actionToTake === 'update' && row.duplicateOfId) {
        const prev = existingLeads.find((l) => l.id === row.duplicateOfId);
        if (prev) {
          leadsToUpsert.push({
            ...prev,
            expectedInvestment: parseINRNumber(m.expectedInvestment || '') || prev.expectedInvestment,
            notes: m.notes || prev.notes,
            dataSource: 'Excel Import',
          });
          updatedCount += 1;
          continue;
        }
      }

      maxLeadNum += 1;
      const leadId = `LD-${maxLeadNum}`;
      const cleanPhone = cleanIndianMobileDigits(m.mobile);
      const formattedPhone =
        cleanPhone.length === 10 ? `+91 ${cleanPhone.slice(0, 5)} ${cleanPhone.slice(5)}` : '+91 90088 00001';
      leadsToUpsert.push({
        id: leadId,
        fullName: m.fullName,
        mobile: formattedPhone,
        email: isValidEmail(m.email) ? m.email : `lead.${maxLeadNum}@iyojana-demo.in`,
        leadSource: 'Excel Import',
        leadOwnerId: m.leadOwnerId || '',
        segment: normalizeSegment(m.segment),
        productInterest: 'Mutual Funds',
        expectedInvestment: parseINRNumber(m.expectedInvestment || '') || 500000,
        leadStatus: 'OPEN',
        workingStage: 'Initial Contact',
        priority: 'Medium',
        nextFollowUpDate: today,
        createdAt: today,
        meetingStatus: 'Not Scheduled',
        followUpStatus: 'Pending',
        kycStatus: 'Not Started',
        documentStatus: 'Not Requested',
        accountOpeningStatus: 'Not Initiated',
        conversionReadiness: 'Not Ready',
        notes: m.notes || 'Imported via Excel/CSV Data Import Center.',
        activities: [],
        dataSource: 'Excel Import',
      });
      insertedIds.push(leadId);
    } else if (report.targetModule === 'Contacts') {
      const m = row.mapped;
      const cleanPhone = cleanIndianMobileDigits(m.mobile);
      const formattedPhone =
        cleanPhone.length === 10
          ? `+91 ${cleanPhone.slice(0, 5)} ${cleanPhone.slice(5)}`
          : `+91 90077 ${String(10000 + row.rowNumber).slice(-5)}`;
      const parsedTags = (m.tags || '')
        .split(/[,;|]/)
        .map((t) => t.trim())
        .filter(Boolean);

      if (row.actionToTake === 'update' && row.duplicateOfId) {
        const prev = existingContacts.find((ct) => ct.id === row.duplicateOfId);
        if (prev) {
          contactsToUpsert.push({
            ...prev,
            fullName: m.fullName || prev.fullName,
            company: m.company || prev.company,
            designation: m.designation || prev.designation,
            mobile: cleanPhone.length === 10 ? formattedPhone : prev.mobile,
            email: isValidEmail(m.email) ? m.email : prev.email,
            website: m.website || prev.website,
            city: m.city || prev.city,
            address: m.address || prev.address,
            tags: parsedTags.length > 0 ? Array.from(new Set([...prev.tags, ...parsedTags])) : prev.tags,
            notes: m.notes ? `${prev.notes || ''}\n${m.notes}`.trim() : prev.notes,
            interactionHistory: [
              ...(prev.interactionHistory || []),
              `${today}: Updated via Excel/CSV import (${report.targetModule}).`,
            ],
            updatedAt: today,
          });
          updatedCount += 1;
          continue;
        }
      }

      maxContactNum += 1;
      const contactId = `CNT-${maxContactNum}`;
      contactsToUpsert.push({
        id: contactId,
        fullName: m.fullName,
        company: m.company || undefined,
        designation: m.designation || undefined,
        mobile: formattedPhone,
        email: isValidEmail(m.email) ? m.email : undefined,
        website: m.website || undefined,
        city: m.city || undefined,
        address: m.address || undefined,
        tags: parsedTags.length > 0 ? parsedTags : ['Networking'],
        captureSource: 'Excel Import',
        interactionHistory: [`${today}: Imported via Excel/CSV Data Import Center (row #${row.rowNumber}).`],
        notes: m.notes || undefined,
        ownerId: actorId || 'EMP-03',
        conversionStatus: 'Contact Only',
        createdAt: today,
        updatedAt: today,
      });
      insertedIds.push(contactId);
    }
  }

  return {
    clientsToUpsert,
    investmentsToUpsert,
    leadsToUpsert,
    contactsToUpsert,
    insertedIds,
    updatedCount,
    skippedCount,
  };
}
