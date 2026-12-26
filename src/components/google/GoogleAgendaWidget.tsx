import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Calendar, ExternalLink, RefreshCw, Settings } from 'lucide-react';
import { useCRM } from '@/src/context/CRMContext';
import { Button, Card, SemanticStatus } from '@/src/components/ui/primitives';
import {
  getGoogleSessionForEmployee,
  GOOGLE_CALENDAR_OPEN_URL,
  isGoogleSessionExpired,
  listGoogleCalendarEvents,
  type GoogleCalendarEventItem,
} from '@/src/lib/googleWorkspace';

interface Props {
  title?: string;
  maxResults?: number;
  compact?: boolean;
}

function formatEventTime(ev: GoogleCalendarEventItem): string {
  if (ev.start?.date) {
    return `${ev.start.date} · All day`;
  }
  if (ev.start?.dateTime) {
    try {
      const dt = new Date(ev.start.dateTime);
      return new Intl.DateTimeFormat('en-IN', {
        day: '2-digit',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
        hour12: true,
        timeZone: 'Asia/Kolkata',
      }).format(dt);
    } catch {
      return ev.start.dateTime;
    }
  }
  return 'Scheduled';
}

export function GoogleAgendaWidget({
  title = 'My Google Calendar Agenda (Next 7 Days)',
  maxResults = 6,
  compact = false,
}: Props) {
  const { activeActor } = useCRM();
  const navigate = useNavigate();
  const [events, setEvents] = useState<GoogleCalendarEventItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const session = getGoogleSessionForEmployee(activeActor.employeeId);
  const connected = Boolean(session && !isGoogleSessionExpired(session) && session.calendarGranted);

  const fetchEvents = useCallback(async () => {
    if (!session || isGoogleSessionExpired(session) || !session.calendarGranted) {
      setEvents([]);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const now = new Date();
      const weekAhead = new Date(now.getTime() + 7 * 86_400_000);
      const list = await listGoogleCalendarEvents({
        accessToken: session.accessToken,
        timeMinISO: now.toISOString(),
        timeMaxISO: weekAhead.toISOString(),
        maxResults,
      });
      setEvents(list);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to fetch calendar events.';
      setError(
        msg === 'GOOGLE_TOKEN_EXPIRED'
          ? 'Session expired. Reconnect your Google Calendar in Settings.'
          : msg
      );
    } finally {
      setLoading(false);
    }
  }, [session, maxResults]);

  useEffect(() => {
    fetchEvents();
  }, [fetchEvents]);

  return (
    <Card className={compact ? 'p-4 space-y-3' : 'p-5 space-y-3'}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Calendar className="w-4 h-4 text-[#12A89D]" />
          <h3 className="text-sm font-semibold font-display text-[#14243A] dark:text-white">
            {title}
          </h3>
          <SemanticStatus
            label={connected ? 'Connected' : 'Not Connected'}
            tone={connected ? 'green' : 'amber'}
          />
        </div>
        <div className="flex items-center gap-1.5">
          {connected && (
            <Button variant="outline" size="sm" onClick={fetchEvents} disabled={loading}>
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </Button>
          )}
          <a
            href={GOOGLE_CALENDAR_OPEN_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-[#14243A] dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1A2B44]"
          >
            Open Calendar
            <ExternalLink className="w-3 h-3 opacity-60" />
          </a>
        </div>
      </div>

      {!connected ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-dashed border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-[#0F1929]/50 p-3.5 text-xs">
          <p className="text-slate-600 dark:text-slate-300">
            Connect your own Google account in <strong>Settings → Integrations → Google Accounts</strong> to see your private upcoming meetings and reminders here. Other employees&apos; calendars are never exposed.
          </p>
          <Button variant="accent" size="sm" onClick={() => navigate('/settings')}>
            <Settings className="w-3.5 h-3.5" />
            Connect Google Account
          </Button>
        </div>
      ) : loading ? (
        <div className="space-y-2">
          {[1, 2, 3].map((k) => (
            <div
              key={k}
              className="h-10 rounded-lg bg-slate-100 dark:bg-slate-800/60 animate-pulse"
            />
          ))}
        </div>
      ) : error ? (
        <div className="rounded-lg border border-red-200 dark:border-red-900/50 bg-red-50/70 dark:bg-red-950/30 p-3 text-xs text-red-700 dark:text-red-300 flex items-center justify-between gap-2">
          <span>{error}</span>
          <Button variant="outline" size="sm" onClick={() => navigate('/settings')}>
            Reconnect
          </Button>
        </div>
      ) : events.length === 0 ? (
        <div className="rounded-lg border border-slate-100 dark:border-slate-800 p-4 text-center text-xs text-slate-500">
          No upcoming events on your Google Calendar for the next 7 days.
        </div>
      ) : (
        <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
          {events.map((ev) => (
            <div key={ev.id} className="py-2.5 flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="font-semibold text-[#14243A] dark:text-white truncate">
                  {ev.summary || '(Untitled event)'}
                </div>
                <div className="text-[11px] text-slate-500 font-mono-num">
                  {formatEventTime(ev)}
                  {ev.location ? ` · ${ev.location}` : ''}
                </div>
              </div>
              {ev.htmlLink && ev.htmlLink.startsWith('https://') && (
                <a
                  href={ev.htmlLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[11px] text-[#12A89D] hover:underline inline-flex items-center gap-1 shrink-0"
                >
                  Open <ExternalLink className="w-3 h-3" />
                </a>
              )}
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}
