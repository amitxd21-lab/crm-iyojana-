import type { Client, Employee } from '../types/crm.ts';

export interface WhatsAppTemplate {
  id: string;
  label: string;
  category: 'Birthday Greeting' | 'Anniversary Greeting' | 'Follow-up' | 'Meeting Reminder' | 'Proposal Ready';
  body: string;
}

export const WHATSAPP_TEMPLATES: WhatsAppTemplate[] = [
  {
    id: 'bday_warm',
    label: 'Birthday Greeting (Client)',
    category: 'Birthday Greeting',
    body: 'Warm Birthday Wishes {{name}}! Wishing you and your family good health, peace, and continued prosperity in the year ahead. Warm regards, {{advisorName}}, iYojana Wealth Advisory.',
  },
  {
    id: 'anniv_warm',
    label: 'Marriage Anniversary Greeting',
    category: 'Anniversary Greeting',
    body: 'Happy Marriage Anniversary {{name}}! Wishing you many more years of togetherness, happiness, and financial harmony. Warm regards, {{advisorName}}, iYojana Wealth Advisory.',
  },
  {
    id: 'follow_up_review',
    label: 'Portfolio Review Follow-up',
    category: 'Follow-up',
    body: 'Hello {{name}}, hope you are doing well. This is {{advisorName}} from iYojana Wealth Advisory. Could we schedule a brief 20-minute portfolio & goal check-in this week? Please share a convenient time.',
  },
  {
    id: 'sip_proposal_ready',
    label: 'SIP Proposal Ready',
    category: 'Proposal Ready',
    body: 'Hello {{name}}, your personalized illustrative SIP & goal plan proposal from iYojana Wealth Advisory is ready for review. Please let me know when you would like to walk through it together. Regards, {{advisorName}}.',
  },
  {
    id: 'kyc_reminder',
    label: 'KYC / Document Follow-up',
    category: 'Follow-up',
    body: 'Hello {{name}}, a gentle reminder from {{advisorName}} at iYojana Wealth Advisory regarding pending KYC/onboarding documents for your account. Feel free to reply here if you need any assistance.',
  },
];

export function renderWhatsAppTemplate(
  templateBody: string,
  params: { client: Pick<Client, 'fullName'>; advisor?: Pick<Employee, 'name'>; advisorName?: string }
): string {
  const adv = params.advisorName || params.advisor?.name || 'iYojana Advisor';
  return templateBody
    .replace(/\{\{name\}\}/g, params.client.fullName)
    .replace(/\{\{advisorName\}\}/g, adv);
}

/**
 * Normalizes an Indian phone number to E.164 digits (without '+') and builds a safe https://wa.me URL.
 * Returns null if no valid phone digits exist.
 */
export function buildWhatsAppClickToChatUrl(phone: string | undefined, message: string): string | null {
  if (!phone) return null;
  const digitsOnly = phone.replace(/\D/g, '');
  if (digitsOnly.length < 10) return null;
  const normalized =
    digitsOnly.length === 10
      ? `91${digitsOnly}`
      : digitsOnly.startsWith('0') && digitsOnly.length === 11
      ? `91${digitsOnly.slice(1)}`
      : digitsOnly;
  const safeText = encodeURIComponent(message.trim());
  const url = `https://wa.me/${normalized}?text=${safeText}`;
  return url.startsWith('https://wa.me/') ? url : null;
}

export function isValidGmailOpenUrl(url: string): boolean {
  return url.startsWith('https://mail.google.com/');
}

export function isValidCalendarOpenUrl(url: string): boolean {
  return url.startsWith('https://calendar.google.com/');
}
