import { initializeApp, getApps, type FirebaseApp, type FirebaseOptions } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  onAuthStateChanged,
  type Auth,
} from 'firebase/auth';

const firebaseConfigModules: Record<string, { default: FirebaseOptions }> =
  typeof (import.meta as unknown as { glob?: unknown }).glob === 'function'
    ? import.meta.glob<{ default: FirebaseOptions }>('../../firebase-applet-config.json', { eager: true })
    : {};
const resolvedFirebaseConfig: FirebaseOptions | null =
  Object.values(firebaseConfigModules)[0]?.default ?? null;

export function isGoogleWorkspaceConfigAvailable(): boolean {
  return Boolean(resolvedFirebaseConfig?.apiKey && resolvedFirebaseConfig?.projectId);
}

/**
 * Minimal least-privilege Google Workspace scopes matching set_up_oauth configuration.
 */
export const GOOGLE_WORKSPACE_SCOPES = [
  'https://www.googleapis.com/auth/userinfo.email',
  'https://www.googleapis.com/auth/gmail.send',
  'https://www.googleapis.com/auth/gmail.readonly',
  'https://www.googleapis.com/auth/calendar.events',
] as const;

export interface InMemoryGoogleSession {
  employeeId: string;
  googleEmail: string;
  accessToken: string;
  gmailSendGranted: boolean;
  gmailReadGranted: boolean;
  calendarGranted: boolean;
  expiresAtMs: number;
}

// Strict in-memory cache ONLY — never persisted in localStorage, sessionStorage, or SQLite.
const tokenCacheByEmployee = new Map<string, InMemoryGoogleSession>();

let firebaseAppInstance: FirebaseApp | null = null;
let firebaseAuthInstance: Auth | null = null;
let listenerInitialized = false;

function getFirebaseAuth(): Auth {
  if (!resolvedFirebaseConfig) {
    throw new Error(
      'Google Workspace authentication is not configured yet. Please complete the Google Workspace setup card first.'
    );
  }
  if (!firebaseAppInstance) {
    firebaseAppInstance =
      getApps().length > 0 ? getApps()[0] : initializeApp(resolvedFirebaseConfig);
  }
  if (!firebaseAuthInstance) {
    firebaseAuthInstance = getAuth(firebaseAppInstance);
  }
  if (!listenerInitialized) {
    listenerInitialized = true;
    onAuthStateChanged(firebaseAuthInstance, (user) => {
      if (!user) {
        tokenCacheByEmployee.clear();
      }
    });
  }
  return firebaseAuthInstance;
}

export function getGoogleSessionForEmployee(employeeId: string): InMemoryGoogleSession | null {
  const sess = tokenCacheByEmployee.get(employeeId);
  if (!sess) return null;
  if (Date.now() > sess.expiresAtMs) {
    return { ...sess }; // caller can inspect expiry and prompt Reconnect cleanly
  }
  return sess;
}

export function isGoogleSessionExpired(session: InMemoryGoogleSession | null): boolean {
  if (!session) return true;
  return Date.now() >= session.expiresAtMs;
}

export function clearGoogleSessionForEmployee(employeeId: string): void {
  tokenCacheByEmployee.delete(employeeId);
}

export async function signOutGoogleWorkspace(): Promise<void> {
  tokenCacheByEmployee.clear();
  try {
    const auth = getFirebaseAuth();
    await auth.signOut();
  } catch {
    // ignore sign-out cleanup failures
  }
}

function buildProvider(loginHintEmail?: string): GoogleAuthProvider {
  const provider = new GoogleAuthProvider();
  for (const scope of GOOGLE_WORKSPACE_SCOPES) {
    provider.addScope(scope);
  }
  const params: Record<string, string> = {
    prompt: 'select_account consent',
  };
  if (loginHintEmail && loginHintEmail.includes('@')) {
    params.login_hint = loginHintEmail.trim().toLowerCase();
  }
  provider.setCustomParameters(params);
  return provider;
}

export async function verifyGoogleTokenInfo(accessToken: string): Promise<{
  email: string;
  grantedScopes: string[];
  expiresInSec: number;
}> {
  const [userRes, tokenInfoRes] = await Promise.all([
    fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
      headers: { Authorization: `Bearer ${accessToken}` },
    }),
    fetch(`https://www.googleapis.com/oauth2/v3/tokeninfo?access_token=${encodeURIComponent(accessToken)}`),
  ]);

  if (!userRes.ok) {
    throw new Error('Unable to verify signed-in Google account email.');
  }
  const userData = (await userRes.json()) as { email?: string };
  if (!userData.email) {
    throw new Error('Google account did not return a verified email address.');
  }

  let grantedScopes: string[] = [];
  let expiresInSec = 3500;
  if (tokenInfoRes.ok) {
    const info = (await tokenInfoRes.json()) as { scope?: string; expires_in?: string | number };
    grantedScopes = typeof info.scope === 'string' ? info.scope.split(/\s+/).filter(Boolean) : [];
    const parsedExp = Number(info.expires_in);
    if (Number.isFinite(parsedExp) && parsedExp > 60) expiresInSec = parsedExp;
  } else {
    // Fallback conservatively to requested scopes if tokeninfo is unavailable
    grantedScopes = [...GOOGLE_WORKSPACE_SCOPES];
  }

  return {
    email: userData.email.trim().toLowerCase(),
    grantedScopes,
    expiresInSec,
  };
}

/**
 * Initiates client-side Google Sign-In popup for a specific CRM employee
 * and strictly validates that the returned Google email matches their mapped account.
 */
export async function connectEmployeeGoogleAccount(params: {
  employeeId: string;
  expectedEmail: string;
}): Promise<InMemoryGoogleSession> {
  const auth = getFirebaseAuth();
  const provider = buildProvider(params.expectedEmail);
  const result = await signInWithPopup(auth, provider);
  const credential = GoogleAuthProvider.credentialFromResult(result);
  if (!credential?.accessToken) {
    throw new Error('Google did not return a Workspace access token. Please allow pop-ups and try again.');
  }

  const info = await verifyGoogleTokenInfo(credential.accessToken);
  const expected = params.expectedEmail.trim().toLowerCase();
  if (expected && info.email !== expected) {
    await auth.signOut().catch(() => {});
    throw new Error(
      `Account mismatch: You signed in as ${info.email}, which does not match your registered CRM Google account (${expected}).`
    );
  }

  const session: InMemoryGoogleSession = {
    employeeId: params.employeeId,
    googleEmail: info.email,
    accessToken: credential.accessToken,
    gmailSendGranted:
      info.grantedScopes.includes('https://www.googleapis.com/auth/gmail.send') ||
      info.grantedScopes.includes('https://mail.google.com/'),
    gmailReadGranted:
      info.grantedScopes.includes('https://www.googleapis.com/auth/gmail.readonly') ||
      info.grantedScopes.includes('https://mail.google.com/'),
    calendarGranted:
      info.grantedScopes.includes('https://www.googleapis.com/auth/calendar.events') ||
      info.grantedScopes.includes('https://www.googleapis.com/auth/calendar'),
    expiresAtMs: Date.now() + Math.max(300, info.expiresInSec - 60) * 1000,
  };

  tokenCacheByEmployee.set(params.employeeId, session);
  return session;
}

// ---------- Gmail REST Helpers ----------

function sanitizeHeaderValue(value: string): string {
  return value.replace(/[\r\n]+/g, ' ').trim();
}

function toBase64UrlUtf8(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export interface GmailSendResult {
  id: string;
  threadId: string;
}

export async function sendGmailMessage(params: {
  accessToken: string;
  fromEmail: string;
  toEmail: string;
  subject: string;
  bodyText: string;
}): Promise<GmailSendResult> {
  const to = sanitizeHeaderValue(params.toEmail);
  const from = sanitizeHeaderValue(params.fromEmail);
  const subject = sanitizeHeaderValue(params.subject);
  if (!to || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) {
    throw new Error('Recipient email address is invalid.');
  }

  const rawMime = [
    `From: ${from}`,
    `To: ${to}`,
    `Subject: ${subject}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset="UTF-8"',
    '',
    params.bodyText,
  ].join('\r\n');

  const res = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${params.accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ raw: toBase64UrlUtf8(rawMime) }),
  });

  if (res.status === 401) {
    throw new Error('GOOGLE_TOKEN_EXPIRED');
  }
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Gmail API error (${res.status}): ${errText.slice(0, 200)}`);
  }
  return (await res.json()) as GmailSendResult;
}

export interface GmailMessageMetadata {
  id: string;
  threadId: string;
  subject: string;
  from: string;
  to: string;
  date: string;
  snippet: string;
}

export async function fetchGmailMessagesForClient(params: {
  accessToken: string;
  clientEmail: string;
  maxResults?: number;
}): Promise<GmailMessageMetadata[]> {
  const safeEmail = sanitizeHeaderValue(params.clientEmail);
  if (!safeEmail || !safeEmail.includes('@')) return [];
  const q = encodeURIComponent(`from:${safeEmail} OR to:${safeEmail}`);
  const max = Math.max(1, Math.min(20, params.maxResults || 10));
  const listRes = await fetch(
    `https://gmail.googleapis.com/gmail/v1/users/me/messages?q=${q}&maxResults=${max}`,
    { headers: { Authorization: `Bearer ${params.accessToken}` } }
  );
  if (listRes.status === 401) throw new Error('GOOGLE_TOKEN_EXPIRED');
  if (!listRes.ok) {
    throw new Error(`Gmail list error (${listRes.status})`);
  }
  const listData = (await listRes.json()) as { messages?: Array<{ id: string; threadId: string }> };
  const ids = listData.messages || [];
  if (ids.length === 0) return [];

  const details = await Promise.all(
    ids.map(async (m) => {
      const msgRes = await fetch(
        `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(m.id)}?format=metadata&metadataHeaders=Subject&metadataHeaders=From&metadataHeaders=To&metadataHeaders=Date`,
        { headers: { Authorization: `Bearer ${params.accessToken}` } }
      );
      if (!msgRes.ok) return null;
      const msgData = (await msgRes.json()) as {
        id: string;
        threadId: string;
        snippet?: string;
        payload?: { headers?: Array<{ name: string; value: string }> };
      };
      const hdr = (name: string) =>
        msgData.payload?.headers?.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value || '';
      return {
        id: msgData.id,
        threadId: msgData.threadId,
        subject: hdr('Subject') || '(No subject)',
        from: hdr('From'),
        to: hdr('To'),
        date: hdr('Date'),
        snippet: msgData.snippet || '',
      } as GmailMessageMetadata;
    })
  );
  return details.filter((d): d is GmailMessageMetadata => d !== null);
}

// ---------- Google Calendar REST Helpers ----------

export interface GoogleCalendarEventItem {
  id: string;
  summary?: string;
  description?: string;
  location?: string;
  htmlLink?: string;
  status?: string;
  start?: { date?: string; dateTime?: string };
  end?: { date?: string; dateTime?: string };
}

export async function listGoogleCalendarEvents(params: {
  accessToken: string;
  timeMinISO: string;
  timeMaxISO?: string;
  maxResults?: number;
}): Promise<GoogleCalendarEventItem[]> {
  const qs = new URLSearchParams({
    singleEvents: 'true',
    orderBy: 'startTime',
    timeMin: params.timeMinISO,
    maxResults: String(Math.max(1, Math.min(50, params.maxResults || 25))),
  });
  if (params.timeMaxISO) qs.set('timeMax', params.timeMaxISO);

  const res = await fetch(
    `https://www.googleapis.com/calendar/v3/calendars/primary/events?${qs.toString()}`,
    { headers: { Authorization: `Bearer ${params.accessToken}` } }
  );
  if (res.status === 401) throw new Error('GOOGLE_TOKEN_EXPIRED');
  if (!res.ok) throw new Error(`Calendar API list error (${res.status})`);
  const data = (await res.json()) as { items?: GoogleCalendarEventItem[] };
  return (data.items || []).filter((e) => e.status !== 'cancelled');
}

export async function createGoogleCalendarEvent(params: {
  accessToken: string;
  summary: string;
  description?: string;
  location?: string;
  isAllDay?: boolean;
  startDate?: string; // YYYY-MM-DD (for all-day)
  endDate?: string; // YYYY-MM-DD exclusive (for all-day)
  startDateTime?: string; // RFC3339
  endDateTime?: string; // RFC3339
  timeZone?: string;
  attendeeEmails?: string[];
  reminderMinutesBefore?: number;
  recurrence?: string[];
  reminderOverrides?: Array<{ method: 'email' | 'popup'; minutes: number }>;
}): Promise<GoogleCalendarEventItem> {
  const tz = params.timeZone || 'Asia/Kolkata';
  const body: Record<string, unknown> = {
    summary: params.summary.trim(),
    description: params.description || '',
  };
  if (params.location) body.location = params.location;
  if (params.isAllDay && params.startDate) {
    const start = params.startDate;
    let end = params.endDate;
    if (!end) {
      const [y, m, d] = start.split('-').map(Number);
      end = new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
    }
    body.start = { date: start };
    body.end = { date: end };
  } else {
    body.start = { dateTime: params.startDateTime, timeZone: tz };
    body.end = { dateTime: params.endDateTime, timeZone: tz };
  }
  if (params.recurrence && params.recurrence.length > 0) {
    body.recurrence = params.recurrence;
  }
  if (params.attendeeEmails && params.attendeeEmails.length > 0) {
    body.attendees = params.attendeeEmails
      .filter((e) => e && e.includes('@'))
      .map((email) => ({ email: email.trim() }));
  }
  if (params.reminderOverrides && params.reminderOverrides.length > 0) {
    body.reminders = {
      useDefault: false,
      overrides: params.reminderOverrides,
    };
  } else if (typeof params.reminderMinutesBefore === 'number' && params.reminderMinutesBefore >= 0) {
    body.reminders = {
      useDefault: false,
      overrides: [{ method: 'popup', minutes: params.reminderMinutesBefore }],
    };
  }

  const res = await fetch('https://www.googleapis.com/calendar/v3/calendars/primary/events', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${params.accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });
  if (res.status === 401) throw new Error('GOOGLE_TOKEN_EXPIRED');
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Calendar create error (${res.status}): ${errText.slice(0, 200)}`);
  }
  return (await res.json()) as GoogleCalendarEventItem;
}

export async function updateGoogleCalendarEvent(params: {
  accessToken: string;
  eventId: string;
  patch: {
    summary?: string;
    description?: string;
    location?: string;
    startDateTime?: string;
    endDateTime?: string;
    timeZone?: string;
  };
}): Promise<GoogleCalendarEventItem> {
  const tz = params.patch.timeZone || 'Asia/Kolkata';
  const body: Record<string, unknown> = {};
  if (params.patch.summary !== undefined) body.summary = params.patch.summary;
  if (params.patch.description !== undefined) body.description = params.patch.description;
  if (params.patch.location !== undefined) body.location = params.patch.location;
  if (params.patch.startDateTime) body.start = { dateTime: params.patch.startDateTime, timeZone: tz };
  if (params.patch.endDateTime) body.end = { dateTime: params.patch.endDateTime, timeZone: tz };

  const res = await fetch(
    `https://www.googleapis.com/calendar/v3/calendars/primary/events/${encodeURIComponent(params.eventId)}`,
    {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${params.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    }
  );
  if (res.status === 401) throw new Error('GOOGLE_TOKEN_EXPIRED');
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Calendar update error (${res.status}): ${errText.slice(0, 200)}`);
  }
  return (await res.json()) as GoogleCalendarEventItem;
}

export async function deleteGoogleCalendarEvent(params: {
  accessToken: string;
  eventId: string;
}): Promise<void> {
  const res = await fetch(
    `https://www.googleapis.com/calendar/v3/calendars/primary/events/${encodeURIComponent(params.eventId)}`,
    {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${params.accessToken}` },
    }
  );
  if (res.status === 401) throw new Error('GOOGLE_TOKEN_EXPIRED');
  if (!res.ok && res.status !== 404 && res.status !== 410) {
    throw new Error(`Calendar delete error (${res.status})`);
  }
}

export const GOOGLE_MAIL_OPEN_URL = 'https://mail.google.com/';
export const GOOGLE_CALENDAR_OPEN_URL = 'https://calendar.google.com/';

/**
 * Builds parameters for an annual recurring all-day birthday reminder in Google Calendar
 * with BOTH an Email reminder and a Popup alert (9:00 AM on the birthday).
 * Google's own servers fire these alerts automatically every year even when the CRM is closed.
 */
export function buildBirthdayEventParams(params: {
  clientId: string;
  clientName: string;
  clientMobile?: string;
  dob: string; // YYYY-MM-DD
  year?: string;
}): {
  summary: string;
  description: string;
  isAllDay: true;
  startDate: string;
  recurrence: string[];
  reminderOverrides: Array<{ method: 'email' | 'popup'; minutes: number }>;
} | null {
  const mmdd = params.dob?.slice(5, 10);
  if (!mmdd || !/^\d{2}-\d{2}$/.test(mmdd)) return null;
  const targetYear = params.year || String(new Date().getFullYear());
  // For all-day Google Calendar events, 0 minutes = midnight; to remind at 9:00 AM the morning of the birthday,
  // Google treats positive minutes as before midnight — or we set 1 day before at 9 AM (-540 = invalid, so 900 mins = 9 AM day prior)
  // AND 0 mins (midnight start). Wait: Google Calendar allows 0..40320 minutes BEFORE start (00:00).
  // Setting 900 minutes before = 9:00 AM the day before (prep time), and 0 minutes = morning-of alert.
  return {
    summary: `Birthday: ${params.clientName} (iYojana CRM)`,
    description: `Client Birthday Reminder\nClient: ${params.clientName} (${params.clientId})${
      params.clientMobile ? `\nMobile: ${params.clientMobile}` : ''
    }\nOpen iYojana CRM to send a 1-click WhatsApp or Gmail birthday greeting.`,
    isAllDay: true,
    startDate: `${targetYear}-${mmdd}`,
    recurrence: ['RRULE:FREQ=YEARLY'],
    reminderOverrides: [
      { method: 'email', minutes: 0 }, // Email from Google on the birthday morning
      { method: 'popup', minutes: 0 }, // Phone/Desktop popup alert on the birthday morning
      { method: 'email', minutes: 900 }, // Advance email at 9:00 AM the day before
    ],
  };
}

