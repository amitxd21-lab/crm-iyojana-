import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  CalendarDays,
  Cake,
  Flag,
  CalendarCheck,
  Clock,
  CheckCircle2,
  Heart,
  ShieldCheck,
  Download,
  AlertTriangle,
  Copy,
  Link2,
  Plus,
  RefreshCw,
  Send,
} from 'lucide-react';
import { toast } from 'sonner';
import { useCRM } from '@/src/context/CRMContext';
import {
  Button,
  Card,
  FieldLabel,
  Input,
  ModalDialog,
  NativeSelect,
  PageHeader,
  SemanticStatus,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from '@/src/components/ui/primitives';
import {
  formatDateIN,
  formatDateTimeIN,
  getTaskUrgencyMeta,
  getTodayISO_IST,
  parseTimeMinutesIST,
  resolveAnnualDateInYear,
} from '@/src/lib/formatters';
import { calculateAge, getEighteenthBirthdayISO } from '@/src/lib/validators';
import {
  MEETING_WORKFLOW_STATUSES,
  MeetingWorkflowStatus,
  Priority,
  TaskItem,
} from '@/src/types/crm';
import { buildUpcomingCelebrations, renderCelebrationGreeting } from '@/src/lib/familyCelebrations';
import { formatTime12h } from '@/src/lib/meetingRescheduling';
import { cn } from '@/src/lib/utils';
import { downloadICSFile } from '@/src/lib/icsExport';

interface CalendarEventItem {
  id: string;
  date: string;
  title: string;
  kind:
    | 'Meeting / Task'
    | 'Client Review'
    | 'Birthday'
    | 'Marriage Anniversary'
    | 'Policy Renewal'
    | 'Goal Milestone'
    | 'Nominee Milestone';
  subtitle: string;
  route: string;
  urgencyScore: number;
  urgencyBucket: 0 | 1 | 2;
  dueTimeMinutes: number;
  priority?: Priority;
  urgencyLabel?: 'Overdue' | 'Due Today' | 'Upcoming' | 'Completed' | 'Cancelled';
  task?: TaskItem;
}

export default function CalendarPage() {
  const {
    state,
    activeActor,
    sortedPendingTasks,
    getClientName,
    getEmployeeName,
    updateTask,
    integrationsStatus,
    addMeeting,
    updateMeeting,
    runMeetingRiskDetection,
    requestMeetingReschedule,
    sendOrLogCommunication,
    retryCommunication,
  } = useCRM();
  const isReviewer = activeActor.accessRole === 'Reviewer';
  const navigate = useNavigate();
  const today = getTodayISO_IST();

  const [kindFilter, setKindFilter] = useState<string>('ALL');
  const [celebrationWindow, setCelebrationWindow] = useState<0 | 7 | 30>(30);
  const [newMeetingOpen, setNewMeetingOpen] = useState(false);
  const [mtgClientId, setMtgClientId] = useState(state.clients.find((c) => !c.isArchived)?.id || '');
  const [mtgAdvisorId, setMtgAdvisorId] = useState(activeActor.employeeId);
  const [mtgTitle, setMtgTitle] = useState('Portfolio & Goal Review Consultation');
  const [mtgDate, setMtgDate] = useState(today);
  const [mtgStart, setMtgStart] = useState('11:00');
  const [mtgEnd, setMtgEnd] = useState('11:45');
  const [mtgMode, setMtgMode] = useState<'In-Person' | 'Video Call' | 'Phone Call'>('Video Call');
  const [lastGeneratedReschedule, setLastGeneratedReschedule] = useState<{
    meetingId: string;
    path: string;
    message: string;
  } | null>(null);

  const events = useMemo(() => {
    const list: CalendarEventItem[] = [];

    sortedPendingTasks.forEach((t) => {
      const meta = getTaskUrgencyMeta(t, today);
      const urgencyBucket: 0 | 1 | 2 = meta.isOverdue ? 0 : meta.isDueToday ? 1 : 2;
      list.push({
        id: `ev-${t.id}`,
        date: t.dueDate,
        title: t.title,
        kind: 'Meeting / Task',
        subtitle: `${t.type} · ${t.dueTime || 'IST'} · ${getEmployeeName(t.assignedToId)}`,
        route: t.relatedType === 'Client' ? `/clients/${t.relatedId}` : `/leads?highlight=${t.relatedId}`,
        urgencyScore: meta.urgencyScore,
        urgencyBucket,
        dueTimeMinutes: parseTimeMinutesIST(t.dueTime),
        priority: t.priority,
        urgencyLabel: meta.urgencyLabel,
        task: t,
      });
    });

    state.reviews
      .filter((r) => r.status === 'Scheduled')
      .forEach((r) => {
        const isToday = r.reviewDate === today;
        list.push({
          id: `ev-${r.id}`,
          date: r.reviewDate,
          title: `Review: ${getClientName(r.clientId)}`,
          kind: 'Client Review',
          subtitle: `${r.reviewType} · ${getEmployeeName(r.advisorId)}`,
          route: `/clients/${r.clientId}`,
          urgencyScore: 50,
          urgencyBucket: isToday ? 1 : 2,
          dueTimeMinutes: 24 * 60,
        });
      });

    const currentYearNum = Number(today.slice(0, 4));
    state.clients
      .filter((c) => !c.isArchived)
      .forEach((c) => {
        const bdayThisYear = resolveAnnualDateInYear(c.dob, currentYearNum);
        if (bdayThisYear) {
          list.push({
            id: `bday-${c.id}`,
            date: bdayThisYear,
            title: `Birthday: ${c.fullName}`,
            kind: 'Birthday',
            subtitle: `${c.city} · RM: ${getEmployeeName(c.assignments.primaryRmId)}`,
            route: `/clients/${c.id}`,
            urgencyScore: 60,
            urgencyBucket: bdayThisYear === today ? 1 : 2,
            dueTimeMinutes: 24 * 60,
          });
        }

        if (c.maritalStatus === 'Married' && c.marriageAnniversary) {
          const annivThisYear = resolveAnnualDateInYear(c.marriageAnniversary, currentYearNum);
          if (annivThisYear) {
            list.push({
              id: `anniv-${c.id}`,
              date: annivThisYear,
              title: `Marriage Anniversary: ${c.fullName}`,
              kind: 'Marriage Anniversary',
              subtitle: `Client Milestone · RM: ${getEmployeeName(c.assignments.primaryRmId)}`,
              route: `/clients/${c.id}`,
              urgencyScore: 61,
              urgencyBucket: annivThisYear === today ? 1 : 2,
              dueTimeMinutes: 24 * 60,
            });
          }
        }

        c.nominees.forEach((nom) => {
          const age = calculateAge(nom.dob, today);
          const eighteenth = getEighteenthBirthdayISO(nom.dob);
          if (age !== null && age < 18 && eighteenth) {
            list.push({
              id: `nom18-${c.id}-${nom.id}`,
              date: eighteenth,
              title: `Nominee Turns 18: ${c.fullName} (${nom.fullName})`,
              kind: 'Nominee Milestone',
              subtitle: `Major KYC transition · RM: ${getEmployeeName(c.assignments.primaryRmId)}`,
              route: `/clients/${c.id}`,
              urgencyScore: 54,
              urgencyBucket: eighteenth === today ? 1 : 2,
              dueTimeMinutes: 24 * 60,
            });
          }
        });
      });

    state.investments.forEach((inv) => {
      if (inv.transactionStatus === 'Cancelled' || inv.transactionStatus === 'Rejected') return;
      if (inv.renewalDate) {
        list.push({
          id: `ren-${inv.id}`,
          date: inv.renewalDate,
          title: `Policy Renewal: ${getClientName(inv.clientId)} — ${inv.productName}`,
          kind: 'Policy Renewal',
          subtitle: `${inv.productCategory} · ${inv.provider}`,
          route: `/clients/${inv.clientId}`,
          urgencyScore: 48,
          urgencyBucket: inv.renewalDate === today ? 1 : 2,
          dueTimeMinutes: 24 * 60,
        });
      }
      if (inv.maturityDate) {
        list.push({
          id: `mat-${inv.id}`,
          date: inv.maturityDate,
          title: `Maturity Due: ${getClientName(inv.clientId)} — ${inv.productName}`,
          kind: 'Policy Renewal',
          subtitle: `${inv.productCategory} · ${inv.provider}`,
          route: `/clients/${inv.clientId}`,
          urgencyScore: 49,
          urgencyBucket: inv.maturityDate === today ? 1 : 2,
          dueTimeMinutes: 24 * 60,
        });
      }
    });

    state.goals
      .filter((g) => g.goalStatus !== 'Achieved')
      .forEach((g) => {
        const isToday = g.targetDate === today;
        const priorityScore = g.priority === 'High' ? 52 : g.priority === 'Medium' ? 55 : 58;
        list.push({
          id: `goal-${g.id}`,
          date: g.targetDate,
          title: `Goal Target: ${g.goalName}`,
          kind: 'Goal Milestone',
          subtitle: `${g.category} · ${g.priority} Priority`,
          route: `/goals`,
          urgencyScore: priorityScore,
          urgencyBucket: isToday ? 1 : 2,
          dueTimeMinutes: 24 * 60,
        });
      });

    return list
      .filter((ev) => kindFilter === 'ALL' || ev.kind === kindFilter)
      .sort((a, b) => {
        if (a.urgencyBucket !== b.urgencyBucket) return a.urgencyBucket - b.urgencyBucket;
        if (a.urgencyBucket === 0) {
          if (a.urgencyScore !== b.urgencyScore) return a.urgencyScore - b.urgencyScore;
          const dateDiff = a.date.localeCompare(b.date);
          if (dateDiff !== 0) return dateDiff;
          return a.dueTimeMinutes - b.dueTimeMinutes;
        }
        const dateDiff = a.date.localeCompare(b.date);
        if (dateDiff !== 0) return dateDiff;
        if (a.urgencyScore !== b.urgencyScore) return a.urgencyScore - b.urgencyScore;
        if (a.dueTimeMinutes !== b.dueTimeMinutes) return a.dueTimeMinutes - b.dueTimeMinutes;
        return a.id.localeCompare(b.id);
      });
  }, [
    sortedPendingTasks,
    state.reviews,
    state.clients,
    state.investments,
    state.goals,
    kindFilter,
    today,
    getClientName,
    getEmployeeName,
  ]);

  const upcomingCelebrations = useMemo(
    () =>
      buildUpcomingCelebrations({
        clients: state.clients,
        employees: state.employees,
        communicationLogs: state.communicationLogs || [],
        todayISO: today,
        windowDays: celebrationWindow,
        advisorFilterId: activeActor.accessRole === 'Admin' ? undefined : activeActor.employeeId,
      }),
    [state.clients, state.employees, state.communicationLogs, today, celebrationWindow, activeActor]
  );

  const visibleMeetings = useMemo(() => {
    const list = state.meetings || [];
    if (activeActor.accessRole === 'Admin' || activeActor.accessRole === 'Manager') return list;
    return list.filter((m) => m.advisorId === activeActor.employeeId);
  }, [state.meetings, activeActor]);

  const iconForKind = (kind: CalendarEventItem['kind']) => {
    switch (kind) {
      case 'Meeting / Task':
        return <Clock className="w-4 h-4 text-[#12A89D]" />;
      case 'Client Review':
        return <CalendarCheck className="w-4 h-4 text-[#2563EB]" />;
      case 'Birthday':
        return <Cake className="w-4 h-4 text-[#D97706]" />;
      case 'Marriage Anniversary':
        return <Heart className="w-4 h-4 text-[#E11D48]" />;
      case 'Policy Renewal':
      case 'Nominee Milestone':
        return <ShieldCheck className="w-4 h-4 text-[#0EA5E9]" />;
      case 'Goal Milestone':
        return <Flag className="w-4 h-4 text-[#16A34A]" />;
    }
  };

  const handleExportICS = () => {
    downloadICSFile(
      events.map((ev) => ({
        uid: ev.id,
        dateISO: ev.date,
        startTime: ev.task?.dueTime || '10:30 AM',
        durationMinutes: 45,
        summary: ev.title,
        description: ev.subtitle,
        category: ev.kind,
      })),
      `iyojana-crm-${kindFilter.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${today}.ics`
    );
    toast.success(`Exported ${events.length} calendar event(s) to .ics (Asia/Kolkata).`);
  };

  const handleCreateMeeting = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mtgClientId || !mtgTitle.trim()) return;
    try {
      const mtg = await addMeeting({
        clientId: mtgClientId,
        advisorId: mtgAdvisorId,
        title: mtgTitle.trim(),
        meetingDate: mtgDate,
        startTime: mtgStart,
        endTime: mtgEnd,
        mode: mtgMode,
      });
      toast.success(`Scheduled meeting ${mtg.id}.`);
      setNewMeetingOpen(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to schedule meeting.');
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Calendar, Meetings & Celebrations"
        subtitle={`Unified IST schedule (Today: ${formatDateIN(today)}) with Intelligent Meeting Rescheduling, Family Celebrations, and Multi-Channel Delivery Logs.`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {!isReviewer && (
              <>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={async () => {
                    const res = await runMeetingRiskDetection();
                    toast.info(`Meeting risk scan completed: ${res.flaggedCount} meeting(s) flagged At Risk.`);
                  }}
                >
                  <AlertTriangle className="w-3.5 h-3.5 text-[#D97706]" />
                  Run Risk Scan
                </Button>
                <Button variant="outline" size="sm" onClick={() => setNewMeetingOpen(true)}>
                  <Plus className="w-3.5 h-3.5" />
                  Schedule Meeting
                </Button>
              </>
            )}
            <Button variant="accent" size="sm" onClick={handleExportICS}>
              <Download className="w-3.5 h-3.5" />
              Export .ics ({events.length})
            </Button>
          </div>
        }
      />

      <Tabs defaultValue="meetings" className="space-y-4">
        <TabsList>
          <TabsTrigger value="meetings">
            Meetings &amp; Rescheduling ({visibleMeetings.length})
          </TabsTrigger>
          <TabsTrigger value="celebrations">
            Birthdays &amp; Anniversaries ({upcomingCelebrations.length})
          </TabsTrigger>
          <TabsTrigger value="reminders">Unified Reminders ({events.length})</TabsTrigger>
          <TabsTrigger value="communications">
            Channel Status &amp; Comms Log ({(state.communicationLogs || []).length})
          </TabsTrigger>
        </TabsList>

        {/* TAB 1: INTELLIGENT MEETINGS & RESCHEDULING */}
        <TabsContent value="meetings" className="space-y-4">
          {lastGeneratedReschedule && (
            <Card className="p-4 bg-emerald-50/70 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-900/50 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-semibold text-emerald-900 dark:text-emerald-200">
                  Single-Use Client Reschedule Portal Link Ready ({lastGeneratedReschedule.meetingId})
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      const fullUrl = `${window.location.origin}${lastGeneratedReschedule.path}`;
                      void navigator.clipboard?.writeText(fullUrl);
                      toast.success('Copied shareable client rescheduling URL.');
                    }}
                  >
                    <Copy className="w-3.5 h-3.5" />
                    Copy Portal URL
                  </Button>
                  <a
                    href={lastGeneratedReschedule.path}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-[#12A89D] hover:bg-[#0E8E85] text-white text-xs font-medium"
                  >
                    <Link2 className="w-3.5 h-3.5" />
                    Preview Portal
                  </a>
                </div>
              </div>
              <div className="text-[11px] font-mono-num text-emerald-800 dark:text-emerald-300">
                Link Path: {lastGeneratedReschedule.path}
              </div>
            </Card>
          )}

          <Card className="divide-y divide-slate-100 dark:divide-slate-800">
            {visibleMeetings.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                No advisory meetings scheduled. Click &ldquo;Schedule Meeting&rdquo; to add one.
              </div>
            ) : (
              visibleMeetings.map((mtg) => (
                <div
                  key={mtg.id}
                  className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-slate-50/70 dark:hover:bg-[#1A2B44]/40"
                >
                  <div className="space-y-1 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono-num text-xs font-semibold text-[#12A89D]">
                        {mtg.id}
                      </span>
                      <span className="text-sm font-semibold text-[#14243A] dark:text-white">
                        {mtg.title}
                      </span>
                      <SemanticStatus
                        label={mtg.status}
                        tone={
                          mtg.status === 'Completed' || mtg.status === 'Confirmed' || mtg.status === 'Rescheduled'
                            ? 'green'
                            : mtg.status === 'At Risk' || mtg.status === 'Rescheduling Requested' || mtg.status === 'Missed'
                            ? 'red'
                            : 'blue'
                        }
                      />
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-2">
                      <span>Client: <strong className="text-[#14243A] dark:text-slate-200">{getClientName(mtg.clientId)}</strong></span>
                      <span>·</span>
                      <span>Advisor: {getEmployeeName(mtg.advisorId)}</span>
                      <span>·</span>
                      <span className="font-mono-num">
                        {formatDateIN(mtg.meetingDate)} · {formatTime12h(mtg.startTime)} – {formatTime12h(mtg.endTime)} IST
                      </span>
                      <span>·</span>
                      <span>{mtg.mode}</span>
                    </div>
                    {mtg.riskReasons.length > 0 && (
                      <div className="text-[11px] text-[#B45309] dark:text-amber-300 flex items-center gap-1.5 pt-0.5">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                        <span>{mtg.riskReasons.join(' · ')}</span>
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {!isReviewer && (
                      <>
                        <NativeSelect
                          aria-label={`Status for ${mtg.id}`}
                          value={mtg.status}
                          onChange={async (e) => {
                            await updateMeeting({
                              ...mtg,
                              status: e.target.value as MeetingWorkflowStatus,
                            });
                            toast.success(`Updated ${mtg.id} status to ${e.target.value}.`);
                          }}
                          className="h-8 w-44 text-xs"
                        >
                          {MEETING_WORKFLOW_STATUSES.map((st) => (
                            <option key={st} value={st}>
                              {st}
                            </option>
                          ))}
                        </NativeSelect>
                        <Button
                          variant="accent"
                          size="sm"
                          onClick={async () => {
                            try {
                              const out = await requestMeetingReschedule(mtg.id);
                              setLastGeneratedReschedule({
                                meetingId: mtg.id,
                                path: out.reschedulePath,
                                message: out.communicationLog.messageBody,
                              });
                              toast.success(
                                `Generated single-use reschedule link with ${out.rescheduleRequest.proposedSlots.length} open slots (${out.communicationLog.deliveryStatus}).`
                              );
                            } catch (err) {
                              toast.error(err instanceof Error ? err.message : 'Unable to generate reschedule link.');
                            }
                          }}
                        >
                          <Link2 className="w-3.5 h-3.5" />
                          Request Reschedule
                        </Button>
                      </>
                    )}
                  </div>
                </div>
              ))
            )}
          </Card>
        </TabsContent>

        {/* TAB 2: FAMILY BIRTHDAYS & MARRIAGE ANNIVERSARIES */}
        <TabsContent value="celebrations" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1 p-1 bg-[#EEF2F7] dark:bg-[#0F1929] rounded-lg border border-slate-200/70 dark:border-slate-800">
              {[
                { val: 0 as const, label: 'Today' },
                { val: 7 as const, label: 'Next 7 Days' },
                { val: 30 as const, label: 'Next 30 Days' },
              ].map((opt) => (
                <button
                  key={opt.val}
                  type="button"
                  onClick={() => setCelebrationWindow(opt.val)}
                  className={cn(
                    'px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer transition-colors',
                    celebrationWindow === opt.val
                      ? 'bg-white dark:bg-[#1A2B44] text-[#14243A] dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  )}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <span className="text-xs text-slate-500">
              Feb 29 birthdays safely resolve in non-leap years · Duplicate greetings prevented per person/year
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {upcomingCelebrations.length === 0 ? (
              <Card className="p-8 md:col-span-2 text-center text-xs text-slate-500">
                No client or family birthdays/anniversaries in this window.
              </Card>
            ) : (
              upcomingCelebrations.map((ev) => {
                const msg = renderCelebrationGreeting(ev, state.settings.celebrationConfig);
                return (
                  <Card key={ev.id} className="p-4 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-sm font-semibold text-[#14243A] dark:text-white">
                          {ev.personName}
                        </div>
                        <div className="text-xs text-slate-500">
                          {ev.occasion} · {ev.relationship} · Client: {ev.clientName} · RM: {ev.advisorName}
                        </div>
                      </div>
                      <span className="font-mono-num text-xs font-semibold text-[#12A89D] shrink-0">
                        {ev.daysUntil === 0 ? 'Today' : `In ${ev.daysUntil}d`} ({formatDateIN(ev.occurrenceDate)})
                      </span>
                    </div>
                    <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-[#0F1929] border border-slate-200/80 dark:border-slate-800 text-xs text-slate-700 dark:text-slate-300">
                      {msg}
                    </div>
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="text-slate-500">
                        {!ev.consentGranted
                          ? 'Broadcast Opt-Out'
                          : ev.alreadyLoggedThisYear
                          ? 'Already Logged This Year'
                          : `Preferred: ${ev.preferredChannel}`}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            void navigator.clipboard?.writeText(msg);
                            toast.success('Copied personalized greeting.');
                          }}
                        >
                          <Copy className="w-3 h-3" />
                          Copy Message
                        </Button>
                        {!isReviewer && (
                          <Button
                            variant="accent"
                            size="sm"
                            disabled={ev.alreadyLoggedThisYear || !ev.consentGranted}
                            onClick={async () => {
                              try {
                                const log = await sendOrLogCommunication({
                                  clientId: ev.clientId,
                                  familyMemberId: ev.familyMemberId,
                                  category: ev.occasion === 'Birthday' ? 'Birthday Greeting' : 'Anniversary Greeting',
                                  channel: ev.preferredChannel === 'Email' ? 'Email' : 'WhatsApp',
                                  recipientName: ev.personName,
                                  recipientContact: ev.recipientContact,
                                  subject: `${ev.occasion} Wishes`,
                                  messageBody: msg,
                                  dedupeKey: ev.dedupeKey,
                                });
                                toast.success(`Logged greeting (${log.deliveryStatus}).`);
                              } catch (err) {
                                toast.error(err instanceof Error ? err.message : 'Unable to log greeting.');
                              }
                            }}
                          >
                            <Send className="w-3 h-3" />
                            {ev.alreadyLoggedThisYear ? 'Sent' : 'Log / Queue'}
                          </Button>
                        )}
                      </div>
                    </div>
                  </Card>
                );
              })
            )}
          </div>
        </TabsContent>

        {/* TAB 3: UNIFIED REMINDERS */}
        <TabsContent value="reminders" className="space-y-4">
          <div className="text-[11px] text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 rounded-lg px-3 py-2">
            Works offline with Apple Calendar, Google Calendar, and Outlook via RFC-5545 <code className="text-[10px]">.ics</code> export (<code className="text-[10px]">TZID=Asia/Kolkata</code>).
          </div>

          <div className="flex flex-wrap items-center gap-1 p-1 bg-[#EEF2F7] dark:bg-[#0F1929] rounded-lg w-fit border border-slate-200/70 dark:border-slate-800">
            {[
              'ALL',
              'Meeting / Task',
              'Client Review',
              'Birthday',
              'Marriage Anniversary',
              'Policy Renewal',
              'Nominee Milestone',
              'Goal Milestone',
            ].map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => setKindFilter(k)}
                className={`px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer transition-colors ${
                  kindFilter === k
                    ? 'bg-white dark:bg-[#1A2B44] text-[#14243A] dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {k === 'ALL' ? 'All Reminders' : k}
              </button>
            ))}
          </div>

          <Card className="divide-y divide-slate-100 dark:divide-slate-800">
            {events.map((ev) => {
              const isToday = ev.date === today;
              const isPast = ev.date < today && ev.kind === 'Meeting / Task';
              return (
                <div
                  key={ev.id}
                  className="p-4 hover:bg-slate-50/90 dark:hover:bg-[#1A2B44]/60 flex items-center justify-between gap-4 transition-colors"
                >
                  <button
                    type="button"
                    onClick={() => navigate(ev.route)}
                    className="flex items-start gap-3 min-w-0 flex-1 text-left cursor-pointer"
                  >
                    <div className="mt-0.5 shrink-0">{iconForKind(ev.kind)}</div>
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-[#14243A] dark:text-white truncate">
                        {ev.title}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 flex flex-wrap items-center gap-x-1.5">
                        {ev.priority && (
                          <>
                            <span
                              className={cn(
                                'font-semibold',
                                ev.priority === 'High'
                                  ? 'text-[#DC2626] dark:text-red-400'
                                  : ev.priority === 'Medium'
                                  ? 'text-[#D97706] dark:text-amber-400'
                                  : 'text-slate-500'
                              )}
                            >
                              {ev.priority} Priority
                            </span>
                            <span>·</span>
                          </>
                        )}
                        <span>{ev.kind}</span>
                        <span>·</span>
                        <span>{ev.subtitle}</span>
                      </div>
                    </div>
                  </button>
                  <div className="flex items-center gap-3 shrink-0">
                    <div className="text-right">
                      <div
                        className={`text-xs font-mono-num font-semibold ${
                          isPast
                            ? 'text-[#DC2626] dark:text-red-400'
                            : isToday
                            ? 'text-[#12A89D]'
                            : 'text-[#14243A] dark:text-slate-200'
                        }`}
                      >
                        {formatDateIN(ev.date)}
                      </div>
                      <div
                        className={cn(
                          'text-[11px] flex items-center justify-end gap-1 mt-0.5',
                          isPast
                            ? 'text-[#DC2626] dark:text-red-400 font-medium'
                            : isToday
                            ? 'text-[#12A89D] font-medium'
                            : 'text-slate-400'
                        )}
                      >
                        <CalendarDays className="w-3 h-3" />
                        <span>{isPast ? 'Overdue' : isToday ? 'Due Today' : 'Scheduled'}</span>
                      </div>
                    </div>
                    {ev.task && (!isReviewer || ev.task.assignedToId === activeActor.employeeId) && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          updateTask({ ...ev.task!, status: 'Completed' });
                          toast.success(`Completed "${ev.task!.title}".`);
                        }}
                        className="h-7 px-2.5 text-[11px]"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5 text-[#12A89D]" />
                        Done
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </Card>
        </TabsContent>

        {/* TAB 4: MULTI-CHANNEL INTEGRATION STATUS & DELIVERY LOGS */}
        <TabsContent value="communications" className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {[
              { label: 'WhatsApp Business API', configured: integrationsStatus.whatsappConfigured },
              { label: 'Email (SMTP)', configured: integrationsStatus.emailConfigured },
              { label: 'SMS Gateway', configured: integrationsStatus.smsConfigured },
              { label: 'Google Calendar OAuth', configured: integrationsStatus.googleCalendarConfigured },
            ].map((ch) => (
              <Card key={ch.label} className="p-3.5 flex items-center justify-between gap-2">
                <div className="text-xs font-semibold text-[#14243A] dark:text-white">{ch.label}</div>
                <SemanticStatus
                  label={ch.configured ? 'Configured' : 'Demo / Manual Copy'}
                  tone={ch.configured ? 'green' : 'amber'}
                />
              </Card>
            ))}
          </div>

          <Card className="overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <div className="text-sm font-semibold font-display">
                Communication Delivery &amp; Audit Log ({(state.communicationLogs || []).length})
              </div>
              <span className="text-[11px] text-slate-500">
                Unconfigured channels stay honestly marked as Demo Logged / Manual Copy Required.
              </span>
            </div>
            {(state.communicationLogs || []).length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">
                No communication logs recorded yet.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] text-slate-500">
                      <th className="py-2.5 px-4">ID &amp; Time</th>
                      <th className="py-2.5 px-4">Category &amp; Channel</th>
                      <th className="py-2.5 px-4">Recipient</th>
                      <th className="py-2.5 px-4">Delivery Status</th>
                      <th className="py-2.5 px-4 text-right">Retries / Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {(state.communicationLogs || []).map((log) => (
                      <tr key={log.id} className="hover:bg-slate-50 dark:hover:bg-[#1A2B44]/40">
                        <td className="py-2.5 px-4 font-mono-num">
                          <div className="font-semibold text-[#12A89D]">{log.id}</div>
                          <div className="text-[11px] text-slate-400">{formatDateTimeIN(log.createdAt)}</div>
                        </td>
                        <td className="py-2.5 px-4">
                          <div className="font-medium">{log.category}</div>
                          <div className="text-[11px] text-slate-500">{log.channel}</div>
                        </td>
                        <td className="py-2.5 px-4">
                          <div className="font-medium">{log.recipientName}</div>
                          <div className="text-[11px] text-slate-500 font-mono-num">{log.recipientContact || '—'}</div>
                        </td>
                        <td className="py-2.5 px-4">
                          <SemanticStatus
                            label={log.deliveryStatus}
                            tone={
                              log.deliveryStatus === 'Provider Confirmed'
                                ? 'green'
                                : log.deliveryStatus === 'Failed'
                                ? 'red'
                                : 'amber'
                            }
                          />
                          {log.errorMessage && (
                            <div className="text-[10px] text-slate-500 mt-0.5 max-w-xs">{log.errorMessage}</div>
                          )}
                        </td>
                        <td className="py-2.5 px-4 text-right">
                          <div className="inline-flex items-center gap-2">
                            <span className="font-mono-num text-[11px] text-slate-500">
                              Retry #{log.retryCount}
                            </span>
                            {!isReviewer && (
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={async () => {
                                  const updated = await retryCommunication(log.id);
                                  toast.info(`Retried ${updated.id}: ${updated.deliveryStatus}.`);
                                }}
                              >
                                <RefreshCw className="w-3 h-3" />
                                Retry
                              </Button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </TabsContent>
      </Tabs>

      {/* Schedule Meeting Modal */}
      <ModalDialog
        open={newMeetingOpen}
        onOpenChange={setNewMeetingOpen}
        title="Schedule Client Advisory Meeting"
        maxWidth="max-w-lg"
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setNewMeetingOpen(false)}>
              Cancel
            </Button>
            <Button variant="accent" size="sm" onClick={handleCreateMeeting}>
              Save Meeting
            </Button>
          </>
        }
      >
        <form onSubmit={handleCreateMeeting} className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div className="sm:col-span-2">
            <FieldLabel required>Client</FieldLabel>
            <NativeSelect value={mtgClientId} onChange={(e) => setMtgClientId(e.target.value)}>
              {state.clients
                .filter((c) => !c.isArchived)
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.id} — {c.fullName}
                  </option>
                ))}
            </NativeSelect>
          </div>
          <div className="sm:col-span-2">
            <FieldLabel required>Meeting Title</FieldLabel>
            <Input value={mtgTitle} onChange={(e) => setMtgTitle(e.target.value)} />
          </div>
          <div>
            <FieldLabel>Advisor</FieldLabel>
            <NativeSelect value={mtgAdvisorId} onChange={(e) => setMtgAdvisorId(e.target.value)}>
              {state.employees.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.name}
                </option>
              ))}
            </NativeSelect>
          </div>
          <div>
            <FieldLabel>Mode</FieldLabel>
            <NativeSelect
              value={mtgMode}
              onChange={(e) => setMtgMode(e.target.value as 'In-Person' | 'Video Call' | 'Phone Call')}
            >
              <option value="Video Call">Video Call</option>
              <option value="In-Person">In-Person</option>
              <option value="Phone Call">Phone Call</option>
            </NativeSelect>
          </div>
          <div>
            <FieldLabel>Date</FieldLabel>
            <Input type="date" value={mtgDate} onChange={(e) => setMtgDate(e.target.value)} />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <FieldLabel>Start (HH:MM)</FieldLabel>
              <Input type="time" value={mtgStart} onChange={(e) => setMtgStart(e.target.value)} />
            </div>
            <div>
              <FieldLabel>End (HH:MM)</FieldLabel>
              <Input type="time" value={mtgEnd} onChange={(e) => setMtgEnd(e.target.value)} />
            </div>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
