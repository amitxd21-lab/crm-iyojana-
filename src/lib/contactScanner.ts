import type { SmartContact } from '../types/crm.ts';
import { cleanIndianMobileDigits } from './validators.ts';

export interface ParsedCardFields {
  fullName?: string;
  company?: string;
  designation?: string;
  mobile?: string;
  altMobile?: string;
  email?: string;
  website?: string;
  address?: string;
  city?: string;
}

const KNOWN_INDIAN_CITIES = [
  'Navi Mumbai',
  'New Delhi',
  'Mumbai',
  'Thane',
  'Pune',
  'Bengaluru',
  'Bangalore',
  'Delhi',
  'Gurugram',
  'Gurgaon',
  'Noida',
  'Hyderabad',
  'Chennai',
  'Kolkata',
  'Ahmedabad',
  'Surat',
  'Vadodara',
  'Nagpur',
  'Nashik',
  'Jaipur',
  'Indore',
  'Chandigarh',
  'Kochi',
  'Lucknow',
  'Coimbatore',
];

const DESIGNATION_HINTS =
  /\b(director|managing director|founder|co-founder|ceo|cfo|cto|coo|vp|vice president|president|partner|proprietor|advisor|consultant|manager|head|lead|executive|architect|chartered accountant|ca\b|advocate|doctor|dr\.|engineer|officer|specialist)\b/i;

const COMPANY_HINTS =
  /\b(pvt\.?\s*ltd|private limited|limited|ltd\.?|llp|inc\.?|corp\.?|solutions|services|technologies|tech|financial|wealth|capital|advisory|enterprises|industries|group|associates|consultants|holdings|bank|motors|clinic|hospital|infra|ventures|india)\b/i;

function formatPhoneDisplay(raw: string): string {
  const digits = cleanIndianMobileDigits(raw);
  if (digits.length === 10) {
    return `+91 ${digits.slice(0, 5)} ${digits.slice(5)}`;
  }
  return raw.replace(/\s+/g, ' ').trim();
}

function detectCity(text: string): string | undefined {
  for (const city of KNOWN_INDIAN_CITIES) {
    const re = new RegExp(`\\b${city}\\b`, 'i');
    if (re.test(text)) {
      return city === 'Bangalore' ? 'Bengaluru' : city === 'Gurgaon' ? 'Gurugram' : city;
    }
  }
  return undefined;
}

export function parseVCardText(raw: string): ParsedCardFields {
  const normalized = raw.replace(/\r\n/g, '\n').replace(/\n[ \t]/g, '');
  const trimmed = normalized.trim();

  // Handle MECARD QR payloads (MECARD:N:Doe,John;TEL:98201...;EMAIL:...;ORG:...;;)
  if (/^MECARD:/i.test(trimmed)) {
    const out: ParsedCardFields = {};
    const body = trimmed.replace(/^MECARD:/i, '');
    const tokens = body.split(';');
    for (const tok of tokens) {
      const idx = tok.indexOf(':');
      if (idx === -1) continue;
      const key = tok.slice(0, idx).toUpperCase();
      const val = tok.slice(idx + 1).trim();
      if (!val) continue;
      if (key === 'N') {
        const parts = val.split(',').map((s) => s.trim()).filter(Boolean);
        out.fullName = parts.length > 1 ? `${parts[1]} ${parts[0]}`.trim() : parts[0];
      } else if (key === 'TEL') {
        if (!out.mobile) out.mobile = formatPhoneDisplay(val);
        else if (!out.altMobile) out.altMobile = formatPhoneDisplay(val);
      } else if (key === 'EMAIL') {
        out.email = val;
      } else if (key === 'ORG') {
        out.company = val;
      } else if (key === 'TITLE') {
        out.designation = val;
      } else if (key === 'URL') {
        out.website = val;
      } else if (key === 'ADR') {
        out.address = val.replace(/,/g, ', ');
        out.city = detectCity(out.address);
      }
    }
    return out;
  }

  const lines = trimmed.split('\n');
  const result: ParsedCardFields = {};
  const phones: string[] = [];

  for (const line of lines) {
    const colonIdx = line.indexOf(':');
    if (colonIdx === -1) continue;
    const rawKey = line.slice(0, colonIdx).toUpperCase();
    const baseKey = rawKey.split(';')[0];
    const value = line.slice(colonIdx + 1).trim();
    if (!value) continue;

    if (baseKey === 'FN') {
      result.fullName = value;
    } else if (baseKey === 'N' && !result.fullName) {
      const parts = value.split(';').map((s) => s.trim()).filter(Boolean);
      if (parts.length >= 2) result.fullName = `${parts[1]} ${parts[0]}`.trim();
      else if (parts.length === 1) result.fullName = parts[0];
    } else if (baseKey === 'ORG') {
      result.company = value.split(';').map((s) => s.trim()).filter(Boolean)[0];
    } else if (baseKey === 'TITLE' || baseKey === 'ROLE') {
      result.designation = value;
    } else if (baseKey === 'TEL') {
      phones.push(formatPhoneDisplay(value));
    } else if (baseKey === 'EMAIL') {
      if (!result.email) result.email = value;
    } else if (baseKey === 'URL') {
      if (!result.website) result.website = value;
    } else if (baseKey === 'ADR') {
      const adrParts = value.split(';').map((s) => s.trim()).filter(Boolean);
      const joined = adrParts.join(', ');
      if (joined) {
        result.address = joined;
        result.city = detectCity(joined) || adrParts.find((p) => p.length > 2 && !/\d{4,}/.test(p));
      }
    }
  }

  if (phones[0]) result.mobile = phones[0];
  if (phones[1]) result.altMobile = phones[1];
  return result;
}

export function parseVisitingCardText(rawText: string): ParsedCardFields {
  const trimmed = (rawText || '').trim();
  if (!trimmed) return {};

  if (/BEGIN:VCARD/i.test(trimmed) || /^MECARD:/i.test(trimmed)) {
    return parseVCardText(trimmed);
  }

  const lines = trimmed
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter((l) => l.length > 1);

  const result: ParsedCardFields = {};

  const emailMatch = trimmed.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
  if (emailMatch) {
    result.email = emailMatch[0].toLowerCase();
  }

  const urlMatch = trimmed.match(/(?:https?:\/\/|www\.)[a-z0-9.-]+\.[a-z]{2,}(?:\/[^\s]*)?/i);
  if (urlMatch) {
    result.website = urlMatch[0];
  }

  // Extract phone candidates (Indian mobile / +91 / landline)
  const phoneMatches = trimmed.match(/(?:\+91[\s-]?)?[6-9]\d{4}[\s-]?\d{5}|(?:\+?\d[\d\s-]{8,14}\d)/g) || [];
  const uniquePhones: string[] = [];
  const seenDigits = new Set<string>();
  for (const pm of phoneMatches) {
    const digits = cleanIndianMobileDigits(pm);
    const key = digits.length >= 10 ? digits : pm.replace(/\D/g, '');
    if (key.length < 8 || seenDigits.has(key)) continue;
    seenDigits.add(key);
    uniquePhones.push(formatPhoneDisplay(pm));
  }
  if (uniquePhones[0]) result.mobile = uniquePhones[0];
  if (uniquePhones[1]) result.altMobile = uniquePhones[1];

  const addressLines: string[] = [];

  for (const line of lines) {
    const lower = line.toLowerCase();
    const isEmailLine = result.email && lower.includes(result.email);
    const isUrlLine = result.website && lower.includes(result.website.toLowerCase());
    const hasPinOrStreet = /\b\d{6}\b/.test(line) || /\b(road|rd|street|st|marg|nagar|sector|floor|wing|plot|building|plaza|tower|complex|park|phase|lane|avenue)\b/i.test(line);

    if (hasPinOrStreet) {
      addressLines.push(line);
      continue;
    }
    if (isEmailLine || isUrlLine) continue;
    if (/^(mob|mobile|tel|phone|ph|cell|office|off|e-?mail|web|www)[:.\s-]/i.test(line)) {
      continue;
    }
    if (line.replace(/[\d+\s()-]/g, '').length <= 2) {
      // Pure phone/symbol line
      continue;
    }

    if (!result.designation && DESIGNATION_HINTS.test(line) && !COMPANY_HINTS.test(line)) {
      result.designation = line;
      continue;
    }
    if (!result.company && COMPANY_HINTS.test(line)) {
      result.company = line;
      continue;
    }
    if (!result.fullName && line.split(' ').length <= 5 && !/\d/.test(line)) {
      result.fullName = line;
      continue;
    }
    if (!result.company && line.split(' ').length <= 6 && !/\d{5,}/.test(line)) {
      result.company = line;
    } else {
      addressLines.push(line);
    }
  }

  if (addressLines.length > 0) {
    result.address = addressLines.join(', ');
  }
  result.city = detectCity(trimmed);

  return result;
}

export function buildContactVCard(contact: SmartContact): string {
  const nameParts = contact.fullName.trim().split(/\s+/);
  const firstName = nameParts[0] || '';
  const lastName = nameParts.slice(1).join(' ');
  const lines = [
    'BEGIN:VCARD',
    'VERSION:3.0',
    `N:${lastName};${firstName};;;`,
    `FN:${contact.fullName}`,
    contact.company ? `ORG:${contact.company}` : '',
    contact.designation ? `TITLE:${contact.designation}` : '',
    contact.mobile ? `TEL;TYPE=CELL:${contact.mobile}` : '',
    contact.altMobile ? `TEL;TYPE=WORK:${contact.altMobile}` : '',
    contact.email ? `EMAIL;TYPE=WORK:${contact.email}` : '',
    contact.website ? `URL:${contact.website}` : '',
    contact.address || contact.city
      ? `ADR;TYPE=WORK:;;${(contact.address || '').replace(/;/g, ',')};${contact.city || ''};;;India`
      : '',
    contact.notes ? `NOTE:${contact.notes.replace(/\n/g, ' ')}` : '',
    'END:VCARD',
  ].filter(Boolean);
  return `${lines.join('\r\n')}\r\n`;
}
