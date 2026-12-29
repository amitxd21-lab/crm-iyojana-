import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  ExternalLink,
  Mail,
  MessageSquare,
  Send,
  AlertTriangle,
  CheckCircle2,
  RefreshCw,
} from 'lucide-react';
import { toast } from 'sonner';
import { useCRM } from '@/src/context/CRMContext';
import type { Client, GoogleEventLink } from '@/src/types/crm';
import {
  Button,
  Card,
  FieldLabel,
  Input,
  ModalDialog,
  NativeSelect,
  SemanticStatus,
  Textarea,
} from '@/src/components/ui/primitives';
import { formatDateIN, getTodayISO_IST } from '@/src/lib/formatters';
import {
  buildWhatsAppClickToChatUrl,
  renderWhatsAppTemplate,
  WHATSAPP_TEMPLATES,
} from '@/src/lib/whatsappTemplates';
import {
  buildBirthdayEventParams,
  createGoogleCalendarEvent,
  fetchGmailMessagesForClient,
  getGoogleSessionForEmployee,
  GOOGLE_CALENDAR_OPEN_URL,
  GOOGLE_MAIL_OPEN_URL,
  isGoogleSessionExpired,
  sendGmailMessage,
  type GmailMessageMetadata,
} from '@/src/lib/googleWorkspace';

interface Props {
  client: Client;
  isReviewer: boolean;
}

export function ClientCommsAndCalendarPanel({ client, isReviewer }: Props) {
  const { activeActor, authorizedFetch, state, refreshFromServer } = useCRM();
  const today = getTodayISO_IST();

  // Template + composer state
  const [selectedTemplateId, setSelectedTemplateId] = useState(WHATSAPP_TEMPLATES[0].id);
  const [messageBody, setMessageBody] = useState(() =>
    renderWhatsAppTemplate(WHATSAPP_TEMPLATES[0].body, {
      client,
      advisorName: activeActor.name,
    })
  );
  const [gmailSubject, setGmailSubject] = useState(`Greeting from ${activeActor.name} — iYojana Wealth Advisory`);

  // Confirmation modal states (MANDATORY before Gmail send / Calendar create)
  const [confirmGmailOpen, setConfirmGmailOpen] = useState(false);
  const [sendingGmail, setSendingGmail] = useState(false);

  const [calTitle, setCalTitle] = useState(`Follow-up Review — ${client.fullName}`);
  const [calDate, setCalDate] = useState(today);
  const [calStartTime, setCalStartTime] = useState('11:00');
  const [calKind, setCalKind] = useState<'follow_up' | 'birthday'>('follow_up');
  const [confirmCalOpen, setConfirmCalOpen] = useState(false);
  const [creatingCal, setCreatingCal] = useState(false);

  const [gmailThreads, setGmailThreads] = useState<GmailMessageMetadata[]>([]);
  const [loadingThreads, setLoadingThreads] = useState(false);
  const [eventLinks, setEventLinks] = useState<GoogleEventLink[]>([]);

  const googleSession = getGoogleSessionForEmployee(activeActor.employeeId);
  const hasLiveGmailSend = Boolean(
    googleSession && !isGoogleSessionExpired(googleSession) && googleSession.gmailSendGranted
  );
  const hasLiveGmailRead = Boolean(
    googleSession && !isGoogleSessionExpired(googleSession) && googleSession.gmailReadGranted
  );
  const hasLiveCalendar = Boolean(
    googleSession && !isGoogleSessionExpired(googleSession) && googleSession.calendarGranted
  );

  const currentYear = today.slice(0, 4);
  const birthdayDedupeKey = `gcal-bday-${activeActor.employeeId}-${client.id}-${currentYear}`;
  const existingBirthdayLink = eventLinks.find(
    (l) => l.dedupeKey === birthdayDedupeKey && l.status === 'active'
  );

  const clientLogs = useMemo(
    () => (state.communicationLogs || []).filter((l) => l.clientId === client.id),
    [state.communicationLogs, client.id]
  );

  const loadLinks = useCallback(async () => {
    try {
      const res = await authorizedFetch('/api/google-event-links');
      if (res.ok) {
        const data = (await res.json()) as { links: GoogleEventLink[] };
        setEventLinks((data.links || []).filter((l) => l.clientId === client.id));
      }
    } catch {
      // ignore
    }
  }, [authorizedFetch, client.id]);

  useEffect(() => {
    loadLinks();
  }, [loadLinks]);

  const handleTemplateChange = (id: string) => {
    setSelectedTemplateId(id);
    const tpl = WHATSAPP_TEMPLATES.find((t) => t.id === id);
    if (tpl) {
      setMessageBody(renderWhatsAppTemplate(tpl.body, { client, advisorName: activeActor.name }));
      setGmailSubject(`${tpl.label} — iYojana Wealth Advisory`);
    }
  };

  const whatsappUrl = buildWhatsAppClickToChatUrl(client.mobile, messageBody);

  const handleLogWhatsAppOpened = async () => {
    if (!whatsappUrl || isReviewer) return;
    try {
      const tpl = WHATSAPP_TEMPLATES.find((t) => t.id === selectedTemplateId);
      await authorizedFetch('/api/communications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          clientId: client.id,
          category: tpl?.category || 'General Advisory',
          channel: 'Manual',
          recipientName: client.fullName,
          recipientContact: client.mobile,
          messageBody: `[WhatsApp Click-to-Chat Opened] ${messageBody}`,
          dedupeKey:
            tpl?.category === 'Birthday Greeting'
              ? `wa-bday-${client.id}-${currentYear}`
              : undefined,
          allowDuplicate: true,
        }),
      });
      await refreshFromServer();
      toast.success('Opened WhatsApp Click-to-Chat and logged communication record as manual send.');
    } catch {
      // non-blocking
    }
  };

  const handleConfirmSendGmail = async () => {
    if (!googleSession || !hasLiveGmailSend) {
      toast.error('Connect your Google account in Settings → Integrations → Google Accounts first.');
      setConfirmGmailOpen(false);
      return;
    }
    if (!client.email) {
      toast.error('Client does not have an email address recorded.');
      return;
    }
    setSendingGmail(true);
    try {
      await sendGmailMessage({
        accessToken: googleSession.accessToken,
        fromEmail: googleSession.googleEmail,
        toEmail: client.email,
        subject: gmailSubject,
        bodyText: messageBody,
      });
      await authorizedFetch(`/api/google-accounts/${activeActor.employeeId}/status`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          gmailStatus: 'Connected',
          lastGmailSyncAt: new Date().toISOString(),
          lastError: null,
        }),
      }).catch(() => {});
      await authorizedFetch('/api/communications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          clientId: client.id,
          category:
            WHATSAPP_TEMPLATES.find((t) => t.id === selectedTemplateId)?.category || 'General Advisory',
          channel: 'Email',
          recipientName: client.fullName,
          recipientContact: client.email,
          subject: gmailSubject,
          messageBody: `[Sent via Gmail API from ${googleSession.googleEmail}] ${messageBody}`,
          allowDuplicate: true,
        }),
      }).catch(() => {});
      toast.success(`Email sent to ${client.email} via Gmail.`);
      setConfirmGmailOpen(false);
      await refreshFromServer();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to send email.';
      if (msg === 'GOOGLE_TOKEN_EXPIRED') {
        toast.error('Your Gmail session expired. Please reconnect in Settings → Google Accounts.');
      } else {
        toast.error(msg);
      }
    } finally {
      setSendingGmail(false);
    }
  };

  const handleLoadGmailThreads = async () => {
    if (!googleSession || !hasLiveGmailRead || !client.email) return;
    setLoadingThreads(true);
    try {
      const list = await fetchGmailMessagesForClient({
        accessToken: googleSession.accessToken,
        clientEmail: client.email,
        maxResults: 8,
      });
      setGmailThreads(list);
      toast.success(`Loaded ${list.length} matching Gmail message(s).`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to fetch Gmail correspondence.');
    } finally {
      setLoadingThreads(false);
    }
  };

  const handleConfirmCreateCalendar = async () => {
    if (!googleSession || !hasLiveCalendar) {
      toast.error('Connect Google Calendar in Settings → Integrations → Google Accounts first.');
      setConfirmCalOpen(false);
      return;
    }
    const dedupeKey =
      calKind === 'birthday'
        ? birthdayDedupeKey
        : `gcal-followup-${activeActor.employeeId}-${client.id}-${calDate}-${calStartTime}`;

    if (calKind === 'birthday' && existingBirthdayLink) {
      toast.info('A Google Calendar birthday reminder already exists for this client this year.');
      setConfirmCalOpen(false);
      return;
    }

    setCreatingCal(true);
    try {
      const startISO = `${calDate}T${calStartTime}:00+05:30`;
      const endHour = String((Number(calStartTime.slice(0, 2)) + 1) % 24).padStart(2, '0');
      const endISO = `${calDate}T${endHour}:${calStartTime.slice(3, 5)}:00+05:30`;
      const rmEmp = state.employees.find((e) => e.id === client.assignments.primaryRmId);
      const rmEmail = (
        state.googleAccounts?.find((a) => a.employeeId === client.assignments.primaryRmId)?.registeredEmail ||
        rmEmp?.email ||
        ''
      )
        .trim()
        .toLowerCase();
      const shouldInviteRm =
        calKind === 'birthday' &&
        Boolean(rmEmail && rmEmail.includes('@') && rmEmail !== googleSession.googleEmail.trim().toLowerCase());

      const bdayPayload =
        calKind === 'birthday'
          ? buildBirthdayEventParams({
              clientId: client.id,
              clientName: client.fullName,
              clientMobile: client.mobile,
              dob: `2000-${calDate.slice(5, 10)}`,
              year: calDate.slice(0, 4),
              recordLabel: 'Client',
              rmName: rmEmp?.name,
            })
          : null;
      const created = await createGoogleCalendarEvent({
        accessToken: googleSession.accessToken,
        summary: calTitle,
        description:
          bdayPayload?.description ||
          `iYojana CRM Client: ${client.fullName} (${client.id})\nPhone: ${client.mobile}`,
        isAllDay: calKind === 'birthday',
        startDate: calKind === 'birthday' ? calDate : undefined,
        startDateTime: calKind === 'birthday' ? undefined : startISO,
        endDateTime: calKind === 'birthday' ? undefined : endISO,
        attendeeEmails: shouldInviteRm ? [rmEmail] : undefined,
        sendUpdates: shouldInviteRm ? 'all' : undefined,
        recurrence: bdayPayload?.recurrence,
        reminderOverrides: bdayPayload?.reminderOverrides,
        reminderMinutesBefore: calKind === 'birthday' ? undefined : 30,
      });

      await authorizedFetch('/api/google-event-links', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          dedupeKey,
          googleEventId: created.id,
          clientId: client.id,
          eventKind: calKind,
          occurrenceDate: calDate,
          summary: calTitle,
        }),
      });
      await authorizedFetch(`/api/google-accounts/${activeActor.employeeId}/status`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          calendarStatus: 'Connected',
          lastCalendarSyncAt: new Date().toISOString(),
          lastError: null,
        }),
      }).catch(() => {});

      toast.success(`Created "${calTitle}" in your Google Calendar.`);
      setConfirmCalOpen(false);
      await loadLinks();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Calendar event creation failed.';
      toast.error(msg === 'GOOGLE_TOKEN_EXPIRED' ? 'Calendar session expired. Reconnect in Settings.' : msg);
    } finally {
      setCreatingCal(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Channel Honesty Banner */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
        <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0F1929]/70 flex items-center justify-between gap-2">
          <div>
            <div className="font-semibold text-[#14243A] dark:text-white">WhatsApp Messaging Mode</div>
            <div className="text-[11px] text-slate-500">
              Click-to-Chat deep link (<span className="font-mono-num">wa.me</span>) active · Official Business API requires approved Meta credentials.
            </div>
          </div>
          <SemanticStatus label="Click-to-Chat" tone="green" />
        </div>
        <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0F1929]/70 flex items-center justify-between gap-2">
          <div>
            <div className="font-semibold text-[#14243A] dark:text-white">Your Google Workspace</div>
            <div className="text-[11px] text-slate-500">
              Gmail: {hasLiveGmailSend ? 'Connected' : 'Not Connected'} · Calendar: {hasLiveCalendar ? 'Connected' : 'Not Connected'}
            </div>
          </div>
          <SemanticStatus
            label={hasLiveGmailSend || hasLiveCalendar ? 'Live' : 'Auth Needed'}
            tone={hasLiveGmailSend || hasLiveCalendar ? 'green' : 'amber'}
          />
        </div>
      </div>

      {/* Template Composer */}
      <Card className="p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold font-display flex items-center gap-2">
            <MessageSquare className="w-4 h-4 text-[#12A89D]" />
            <span>Client Greeting &amp; Follow-up Composer (WhatsApp / Gmail)</span>
          </h3>
          <div className="flex items-center gap-2">
            <a
              href={GOOGLE_MAIL_OPEN_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-[11px] text-[#12A89D] hover:underline"
            >
              Open Gmail <ExternalLink className="w-3 h-3" />
            </a>
            <a
              href={GOOGLE_CALENDAR_OPEN_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-[11px] text-[#12A89D] hover:underline"
            >
              Open Calendar <ExternalLink className="w-3 h-3" />
            </a>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
          <div>
            <FieldLabel>Predefined Message Template</FieldLabel>
            <NativeSelect
              value={selectedTemplateId}
              onChange={(e) => handleTemplateChange(e.target.value)}
            >
              {WHATSAPP_TEMPLATES.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.label} ({t.category})
                </option>
              ))}
            </NativeSelect>
          </div>
          <div>
            <FieldLabel>Email Subject (for Gmail)</FieldLabel>
            <Input value={gmailSubject} onChange={(e) => setGmailSubject(e.target.value)} />
          </div>
        </div>

        <div>
          <FieldLabel>Message Preview (Editable)</FieldLabel>
          <Textarea
            rows={3}
            value={messageBody}
            onChange={(e) => setMessageBody(e.target.value)}
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {whatsappUrl ? (
            <a
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={handleLogWhatsAppOpened}
              className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-[#12A89D] hover:bg-[#0E8E85] text-white text-xs font-semibold transition"
            >
              <MessageSquare className="w-3.5 h-3.5" />
              Open WhatsApp (Click-to-Chat)
              <ExternalLink className="w-3 h-3 opacity-80" />
            </a>
          ) : (
            <Button variant="accent" size="sm" disabled>
              <MessageSquare className="w-3.5 h-3.5" />
              Valid Mobile Required for WhatsApp
            </Button>
          )}
          <Button
            variant="primary"
            size="sm"
            onClick={() => setConfirmGmailOpen(true)}
            disabled={!hasLiveGmailSend || !client.email || isReviewer}
            title={!hasLiveGmailSend ? 'Connect Gmail in Settings → Google Accounts first' : undefined}
          >
            <Send className="w-3.5 h-3.5" />
            Send via Gmail
          </Button>
          {!client.email && (
            <span className="text-[11px] text-amber-600 flex items-center gap-1">
              <AlertTriangle className="w-3.5 h-3.5" /> No client email on file
            </span>
          )}
        </div>
      </Card>

      {/* Google Calendar Follow-Up / Birthday Reminder */}
      <Card className="p-5 space-y-3">
        <h3 className="text-sm font-semibold font-display flex items-center gap-2">
          <Calendar className="w-4 h-4 text-[#12A89D]" />
          <span>Google Calendar Event &amp; Birthday Reminder</span>
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs items-end">
          <div>
            <FieldLabel>Event Type</FieldLabel>
            <NativeSelect
              value={calKind}
              onChange={(e) => {
                const v = e.target.value as 'follow_up' | 'birthday';
                setCalKind(v);
                if (v === 'birthday') {
                  setCalTitle(`🎂 Birthday: ${client.fullName} (iYojana CRM)`);
                  if (client.dob) {
                    setCalDate(`${currentYear}-${client.dob.slice(5, 10)}`);
                  }
                } else {
                  setCalTitle(`Follow-up Review — ${client.fullName}`);
                  setCalDate(today);
                }
              }}
            >
              <option value="follow_up">Client Follow-up</option>
              <option value="birthday">Birthday Reminder</option>
            </NativeSelect>
          </div>
          <div className="sm:col-span-2">
            <FieldLabel>Event Title</FieldLabel>
            <Input value={calTitle} onChange={(e) => setCalTitle(e.target.value)} />
          </div>
          <div>
            <FieldLabel>Date</FieldLabel>
            <Input type="date" value={calDate} onChange={(e) => setCalDate(e.target.value)} />
          </div>
          {calKind === 'follow_up' && (
            <div>
              <FieldLabel>Start Time (IST)</FieldLabel>
              <Input type="time" value={calStartTime} onChange={(e) => setCalStartTime(e.target.value)} />
            </div>
          )}
          <div className="sm:col-span-2 flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setConfirmCalOpen(true)}
              disabled={!hasLiveCalendar || isReviewer || (calKind === 'birthday' && Boolean(existingBirthdayLink))}
            >
              <Calendar className="w-3.5 h-3.5 text-[#12A89D]" />
              {calKind === 'birthday' && existingBirthdayLink
                ? 'Birthday Reminder Already Added'
                : 'Add to My Google Calendar'}
            </Button>
            {existingBirthdayLink && (
              <span className="text-[11px] text-emerald-600 flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5" /> Duplicate prevented
              </span>
            )}
          </div>
        </div>
      </Card>

      {/* Optional Gmail Correspondence (Owner only) */}
      {hasLiveGmailRead && client.email && (
        <Card className="p-4 space-y-2.5">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-semibold font-display flex items-center gap-1.5">
              <Mail className="w-3.5 h-3.5 text-[#12A89D]" />
              <span>Your Associated Gmail Correspondence ({client.email})</span>
            </h4>
            <Button variant="outline" size="sm" onClick={handleLoadGmailThreads} disabled={loadingThreads}>
              <RefreshCw className={`w-3 h-3 ${loadingThreads ? 'animate-spin' : ''}`} />
              Load Recent Emails
            </Button>
          </div>
          {gmailThreads.length === 0 ? (
            <p className="text-[11px] text-slate-500">Click "Load Recent Emails" to view metadata matching this client in your own Gmail inbox.</p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {gmailThreads.map((m) => (
                <div key={m.id} className="py-2">
                  <div className="font-semibold text-[#14243A] dark:text-white">{m.subject}</div>
                  <div className="text-[11px] text-slate-500 truncate">{m.snippet}</div>
                  <div className="text-[10px] text-slate-400 mt-0.5">{m.from} · {m.date}</div>
                </div>
              ))}
            </div>
          )}
        </Card>
      )}

      {/* Logged Client Communications */}
      <Card className="p-4 space-y-2">
        <h4 className="text-xs font-semibold font-display">Logged Communication History ({clientLogs.length})</h4>
        {clientLogs.length === 0 ? (
          <p className="text-[11px] text-slate-500">No logged communications for this client yet.</p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs max-h-52 overflow-y-auto">
            {clientLogs.map((log) => (
              <div key={log.id} className="py-2 flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-medium text-[#14243A] dark:text-slate-100">
                    {log.category} ({log.channel})
                  </div>
                  <div className="text-[11px] text-slate-500 truncate max-w-xl">{log.messageBody}</div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <SemanticStatus
                    label={log.deliveryStatus}
                    tone={log.deliveryStatus === 'Provider Confirmed' ? 'green' : log.deliveryStatus === 'Manual Copy Required' ? 'amber' : 'neutral'}
                  />
                  <span className="font-mono-num text-[10px] text-slate-400">
                    {formatDateIN(log.createdAt.slice(0, 10))}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* Gmail Confirmation Modal (Mandatory) */}
      <ModalDialog
        open={confirmGmailOpen}
        onOpenChange={setConfirmGmailOpen}
        title="Confirm Sending Email via Gmail"
        maxWidth="max-w-md"
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setConfirmGmailOpen(false)}>
              Cancel
            </Button>
            <Button variant="accent" size="sm" disabled={sendingGmail} onClick={handleConfirmSendGmail}>
              {sendingGmail ? 'Sending...' : 'Confirm & Send Email'}
            </Button>
          </>
        }
      >
        <div className="space-y-2 text-xs">
          <div><strong>From:</strong> {googleSession?.googleEmail || 'Your connected Gmail'}</div>
          <div><strong>To:</strong> {client.fullName} &lt;{client.email}&gt;</div>
          <div><strong>Subject:</strong> {gmailSubject}</div>
          <div className="p-2.5 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0F1929] whitespace-pre-wrap text-[11px]">
            {messageBody}
          </div>
        </div>
      </ModalDialog>

      {/* Calendar Confirmation Modal (Mandatory) */}
      <ModalDialog
        open={confirmCalOpen}
        onOpenChange={setConfirmCalOpen}
        title="Confirm Creating Google Calendar Event"
        maxWidth="max-w-md"
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setConfirmCalOpen(false)}>
              Cancel
            </Button>
            <Button variant="accent" size="sm" disabled={creatingCal} onClick={handleConfirmCreateCalendar}>
              {creatingCal ? 'Creating...' : 'Confirm & Add Event'}
            </Button>
          </>
        }
      >
        <div className="space-y-1.5 text-xs">
          <div><strong>Account:</strong> {googleSession?.googleEmail}</div>
          <div><strong>Title:</strong> {calTitle}</div>
          <div><strong>Date:</strong> {formatDateIN(calDate)} {calKind === 'follow_up' ? `at ${calStartTime} IST` : '(All-day birthday reminder)'}</div>
          <div><strong>Type:</strong> {calKind === 'birthday' ? 'Yearly Recurring Birthday (Email + Popup reminders, duplicate protected)' : 'Client Follow-up'}</div>
        </div>
      </ModalDialog>
    </div>
  );
}
