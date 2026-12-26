import type {
  AccountOpeningStatus,
  Client,
  ClientClassification,
  KYCStatus,
  NomineeRecord,
  Segment,
} from '../types/crm.ts';

export function normalizeSegment(raw?: string): Segment {
  if (!raw) return 'Retail';
  const cleaned = raw.trim().toUpperCase();
  if (cleaned === 'ULTRA HNI' || cleaned === 'UHNI') return 'Ultra HNI';
  if (cleaned === 'HHNI' || cleaned === 'HNI') return 'HNI';
  return 'Retail';
}

export function normalizeKycStatus(raw?: string): KYCStatus {
  if (!raw) return 'Not Started';
  if (raw === 'Completed') return 'Verified';
  if (raw === 'Pending') return 'Documents Requested';
  if (raw === 'In Progress') return 'Under Review';
  return raw as KYCStatus;
}

export function normalizeAccountOpeningStatus(raw?: string): AccountOpeningStatus {
  if (!raw) return 'Not Initiated';
  if (raw === 'Pending') return 'Documents Pending';
  if (raw === 'In Progress') return 'Under Processing';
  return raw as AccountOpeningStatus;
}

export function isKycVerifiedStatus(status?: string): boolean {
  return status === 'Verified' || status === 'Completed';
}

export function isAccountOpenedStatus(status?: string): boolean {
  return status === 'Opened';
}

export function calculateAge(dobISO?: string, refDateISO?: string): number | null {
  if (!dobISO || !/^\d{4}-\d{2}-\d{2}$/.test(dobISO)) return null;
  const [by, bm, bd] = dobISO.split('-').map(Number);
  const ref = refDateISO && /^\d{4}-\d{2}-\d{2}$/.test(refDateISO)
    ? refDateISO.split('-').map(Number)
    : (() => {
        const now = new Date();
        return [now.getFullYear(), now.getMonth() + 1, now.getDate()];
      })();
  const [ry, rm, rd] = ref;
  let age = ry - by;
  if (rm < bm || (rm === bm && rd < bd)) {
    age -= 1;
  }
  return age >= 0 ? age : null;
}

export function getEighteenthBirthdayISO(dobISO?: string): string | null {
  if (!dobISO || !/^\d{4}-\d{2}-\d{2}$/.test(dobISO)) return null;
  const [y, m, dRaw] = dobISO.split('-').map(Number);
  const targetYear = y + 18;
  const isLeap = (targetYear % 4 === 0 && targetYear % 100 !== 0) || targetYear % 400 === 0;
  const d = m === 2 && dRaw === 29 && !isLeap ? 28 : dRaw;
  return `${String(targetYear).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

export function cleanIndianMobileDigits(phone?: string): string {
  if (!phone) return '';
  const digits = phone.replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) return digits.slice(2);
  if (digits.length === 11 && digits.startsWith('0')) return digits.slice(1);
  return digits;
}

export function isValidIndianPhone(phone?: string): boolean {
  const digits = cleanIndianMobileDigits(phone);
  return /^[6-9]\d{9}$/.test(digits);
}

export function isValidEmail(email?: string): boolean {
  if (!email) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim());
}

export function isValidIndianPin(pin?: string): boolean {
  if (!pin) return false;
  return /^[1-9]\d{5}$/.test(pin.trim());
}

export function isValidPanFormat(pan?: string): boolean {
  if (!pan) return false;
  const clean = pan.trim().toUpperCase();
  // Allows standard PAN ABCDE1234F or masked display formats (AB***1234F / ABC**1234F)
  return (
    /^[A-Z]{5}\d{4}[A-Z]$/.test(clean) ||
    /^[A-Z]{2}\*{3}\d{4}[A-Z]$/.test(clean) ||
    /^[A-Z]{3}\*{2}\d{4}[A-Z]$/.test(clean)
  );
}

export function maskPanDisplay(pan?: string): string {
  if (!pan) return '—';
  const clean = pan.trim().toUpperCase();
  if (clean.length === 10) {
    return `${clean.slice(0, 2)}***${clean.slice(5)}`;
  }
  return clean;
}

export function maskPhoneDisplay(phone?: string): string {
  if (!phone) return '—';
  const digits = cleanIndianMobileDigits(phone);
  if (digits.length === 10) {
    return `+91 ${digits.slice(0, 2)}XXXX${digits.slice(6)}`;
  }
  return phone;
}

export interface ValidationIssue {
  field: string;
  section: string;
  message: string;
}

export function validateNominees(
  nomineeStatus: Client['nomineeStatus'],
  nominees: NomineeRecord[],
  refDateISO?: string
): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  if (nomineeStatus === 'Available') {
    if (nominees.length === 0) {
      issues.push({
        field: 'nominees',
        section: 'Nominee Details',
        message: 'At least one nominee is required when Nominee Status is Available.',
      });
      return issues;
    }

    const totalPct = nominees.reduce((sum, n) => sum + (Number(n.allocationPct) || 0), 0);
    if (Math.abs(totalPct - 100) > 0.01) {
      issues.push({
        field: 'nominees.allocationPct',
        section: 'Nominee Details',
        message: `Total nominee allocation percentage must equal 100% (currently ${totalPct}%).`,
      });
    }

    nominees.forEach((nom, idx) => {
      if (!nom.fullName.trim()) {
        issues.push({
          field: `nominees[${idx}].fullName`,
          section: 'Nominee Details',
          message: `Nominee #${idx + 1} full name is required.`,
        });
      }
      if (!nom.relationship.trim()) {
        issues.push({
          field: `nominees[${idx}].relationship`,
          section: 'Nominee Details',
          message: `Nominee #${idx + 1} relationship is required.`,
        });
      }
      const age = calculateAge(nom.dob, refDateISO);
      if (age === null) {
        issues.push({
          field: `nominees[${idx}].dob`,
          section: 'Nominee Details',
          message: `Nominee #${idx + 1} valid Date of Birth is required to evaluate minor status.`,
        });
      } else if (age < 18) {
        if (!nom.guardianName?.trim() || !nom.guardianRelationship?.trim() || !nom.guardianContact?.trim()) {
          issues.push({
            field: `nominees[${idx}].guardian`,
            section: 'Nominee Details',
            message: `Minor nominee "${nom.fullName || `#${idx + 1}`}" (Age ${age}) requires Guardian Name, Relationship, and Contact Number.`,
          });
        } else if (!isValidIndianPhone(nom.guardianContact)) {
          issues.push({
            field: `nominees[${idx}].guardianContact`,
            section: 'Nominee Details',
            message: `Guardian contact number for minor nominee "${nom.fullName}" must be a valid 10-digit Indian mobile number.`,
          });
        }
      }
    });
  }
  return issues;
}

export function validateClientRecord(
  client: Partial<Client>,
  refDateISO?: string
): ValidationIssue[] {
  const issues: ValidationIssue[] = [];

  if (!client.firstName?.trim() && !client.fullName?.trim()) {
    issues.push({
      field: 'firstName',
      section: 'Personal Information',
      message: 'Client First Name (or Full Name) is required.',
    });
  }

  if (!client.dob || calculateAge(client.dob, refDateISO) === null) {
    issues.push({
      field: 'dob',
      section: 'Personal Information',
      message: 'Valid Date of Birth is required.',
    });
  }

  if (client.maritalStatus !== 'Married' && client.maritalStatus !== 'Unmarried') {
    issues.push({
      field: 'maritalStatus',
      section: 'Personal Information',
      message: 'Marital Status must be Married or Unmarried.',
    });
  }

  const primaryMobile = client.contact?.primaryMobile || client.mobile;
  if (!isValidIndianPhone(primaryMobile)) {
    issues.push({
      field: 'contact.primaryMobile',
      section: 'Contact Information',
      message: 'Primary Mobile Number must be a valid 10-digit Indian mobile number.',
    });
  }

  const email = client.contact?.email || client.email;
  if (!isValidEmail(email)) {
    issues.push({
      field: 'contact.email',
      section: 'Contact Information',
      message: 'Valid Email Address is required.',
    });
  }

  if (client.contact) {
    if (!client.contact.whatsappSameAsPrimary && client.contact.whatsappNumber && !isValidIndianPhone(client.contact.whatsappNumber)) {
      issues.push({
        field: 'contact.whatsappNumber',
        section: 'Contact Information',
        message: 'Separate WhatsApp number must be a valid 10-digit Indian mobile number.',
      });
    }
    if (client.contact.alternateMobile && !isValidIndianPhone(client.contact.alternateMobile)) {
      issues.push({
        field: 'contact.alternateMobile',
        section: 'Contact Information',
        message: 'Alternate mobile number must be a valid 10-digit Indian mobile number.',
      });
    }
    if (client.contact.pinCode && !isValidIndianPin(client.contact.pinCode)) {
      issues.push({
        field: 'contact.pinCode',
        section: 'Contact Information',
        message: 'PIN Code must be a valid 6-digit Indian PIN code.',
      });
    }
  }

  if (client.panMasked && !isValidPanFormat(client.panMasked)) {
    issues.push({
      field: 'panMasked',
      section: 'KYC and Account Opening',
      message: 'PAN reference must match valid 10-character Indian PAN format (e.g. ABCDE1234F).',
    });
  }

  if (client.nomineeStatus) {
    issues.push(...validateNominees(client.nomineeStatus, client.nominees || [], refDateISO));
  }

  if (client.clientType === 'HUF' && !client.clientTypeDetails?.hufKartaName?.trim()) {
    issues.push({
      field: 'clientTypeDetails.hufKartaName',
      section: 'Personal Information',
      message: 'HUF Karta Name is required when Client Type is HUF.',
    });
  }
  if (client.clientType === 'Corporate' && !client.clientTypeDetails?.corporateLegalName?.trim()) {
    issues.push({
      field: 'clientTypeDetails.corporateLegalName',
      section: 'Personal Information',
      message: 'Corporate Legal Entity Name is required when Client Type is Corporate.',
    });
  }
  if (client.clientType === 'Trust' && !client.clientTypeDetails?.trustName?.trim()) {
    issues.push({
      field: 'clientTypeDetails.trustName',
      section: 'Personal Information',
      message: 'Trust Name is required when Client Type is Trust.',
    });
  }

  return issues;
}

export function buildClientFullName(first: string, middle?: string, last?: string): string {
  return [first.trim(), middle?.trim(), last?.trim()].filter(Boolean).join(' ');
}

export function formatClassificationLabel(segment: Segment | ClientClassification): string {
  return segment;
}

export function validateKycTransition(
  fromStatus: KYCStatus,
  toStatus: KYCStatus,
  details: {
    rejectionReason?: string;
    panVerified?: boolean;
    ckycCompleted?: boolean;
    hasUploadedDocs?: boolean;
  }
): string | null {
  if (
    (toStatus === 'Rejected' || toStatus === 'Additional Information Required') &&
    !details.rejectionReason?.trim()
  ) {
    return `A reason / remark is mandatory when marking KYC Status as "${toStatus}".`;
  }
  if (toStatus === 'Verified' && fromStatus === 'Not Started') {
    if (!details.panVerified && !details.ckycCompleted && !details.hasUploadedDocs) {
      return 'KYC cannot jump directly from "Not Started" to "Verified" without PAN/CKYC verification or uploaded KYC proof.';
    }
  }
  return null;
}

export function validateInvestmentPayload(inv: {
  clientId?: string;
  productName?: string;
  investedAmount?: number;
  currentValue?: number | null;
  valuationStatus?: 'Current' | 'Stale' | 'Missing';
}): string | null {
  if (!inv.clientId?.trim()) return 'Linked Client ID is required for an investment holding.';
  if (!inv.productName?.trim()) return 'Product / Scheme Name is required.';
  if (inv.investedAmount === undefined || !Number.isFinite(Number(inv.investedAmount)) || Number(inv.investedAmount) < 0) {
    return 'Invested Amount cannot be negative or invalid.';
  }
  if (
    inv.valuationStatus !== 'Missing' &&
    inv.currentValue !== undefined &&
    inv.currentValue !== null &&
    (!Number.isFinite(Number(inv.currentValue)) || Number(inv.currentValue) < 0)
  ) {
    return 'Current Value cannot be negative or invalid.';
  }
  return null;
}

export function validateRevenuePayload(rev: {
  clientId?: string;
  productName?: string;
  expectedRevenue?: number;
  recognizedRevenue?: number;
  amountReceived?: number;
  revenueStatus?: string;
  reversalReason?: string;
}): string | null {
  if (!rev.clientId?.trim()) return 'Linked Client ID is required for revenue entries.';
  if (!rev.productName?.trim()) return 'Product Name is required for revenue entries.';
  const exp = Number(rev.expectedRevenue ?? 0);
  const rec = Number(rev.recognizedRevenue ?? 0);
  const rcvd = Number(rev.amountReceived ?? 0);
  if (!Number.isFinite(exp) || exp < 0 || !Number.isFinite(rec) || rec < 0 || !Number.isFinite(rcvd) || rcvd < 0) {
    return 'Revenue amounts cannot be negative.';
  }
  if (rev.revenueStatus === 'Cancelled' && !rev.reversalReason?.trim()) {
    return 'A reversal/cancellation reason is required when cancelling a revenue entry.';
  }
  return null;
}

