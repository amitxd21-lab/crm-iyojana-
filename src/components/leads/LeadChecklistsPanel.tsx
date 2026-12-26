import React, { useState } from 'react';
import {
  Calculator,
  Calendar,
  CheckCircle2,
  CheckSquare,
  Circle,
  ClipboardCheck,
  FileCheck2,
  Square,
} from 'lucide-react';
import { toast } from 'sonner';
import type { DiscoveryMeetingMode, Lead, TaskItem } from '@/src/types/crm';
import {
  Button,
  FieldLabel,
  Input,
  NativeSelect,
  SemanticStatus,
} from '@/src/components/ui/primitives';
import { formatDateIN, getTodayISO_IST } from '@/src/lib/formatters';
import {
  createEmptyKycChecklist,
  createFullKycChecklist,
  KYC_CHECKLIST_ITEMS,
  summarizeLeadKycChecklist,
} from '@/src/lib/leadWorkflow';
import { cn } from '@/src/lib/utils';

const MEETING_MODES: DiscoveryMeetingMode[] = [
  'Call',
  'Video / Zoom',
  'In-Person Office',
  'Client Visit',
];

interface Props {
  lead: Lead;
  isReviewer: boolean;
  isConverted: boolean;
  onUpdateLead: (lead: Lead, note?: string, skipAutoTask?: boolean) => void;
  onAddTask: (task: Omit<TaskItem, 'id' | 'createdAt'>) => TaskItem;
  onOpenPlanner: () => void;
}

export function LeadChecklistsPanel({
  lead,
  isReviewer,
  isConverted,
  onUpdateLead,
  onAddTask,
  onOpenPlanner,
}: Props) {
  const today = getTodayISO_IST();
  const disc = lead.discoveryChecklist || {};
  const [meetDate, setMeetDate] = useState(disc.scheduledDate || lead.nextFollowUpDate || today);
  const [meetTime, setMeetTime] = useState(disc.scheduledTime || '11:00');
  const [meetMode, setMeetMode] = useState<DiscoveryMeetingMode>(disc.mode || 'Call');
  const [meetNotes, setMeetNotes] = useState(disc.notes || '');

  const isDisabled = isReviewer || isConverted;
  const kycChecklist = lead.kycChecklist || createEmptyKycChecklist();
  const kycSummary = summarizeLeadKycChecklist(kycChecklist, lead.documentStatus);

  const isMeetingScheduled =
    lead.meetingStatus === 'Scheduled' ||
    lead.meetingStatus === 'Rescheduled' ||
    lead.meetingStatus === 'Completed' ||
    Boolean(disc.scheduledDate);
  const isMeetingCompleted = lead.meetingStatus === 'Completed' || Boolean(disc.completed);
  const hasSipProposal =
    Boolean(disc.sipProposalShared) ||
    Boolean(lead.savedSipProposals && lead.savedSipProposals.length > 0) ||
    lead.workingStage === 'Investment Proposal Shared';

  const handleScheduleMeeting = () => {
    if (isDisabled) return;
    if (!meetDate) {
      toast.error('Please select a meeting date.');
      return;
    }
    const nextStatus = lead.leadStatus === 'OPEN' ? 'WORKING' : lead.leadStatus;
    const nextStage =
      lead.workingStage === 'New Lead' ||
      lead.workingStage === 'Initial Contact' ||
      lead.workingStage === 'Contact Attempted' ||
      lead.workingStage === 'Connected'
        ? 'Meeting Scheduled'
        : lead.workingStage;
    onUpdateLead(
      {
        ...lead,
        leadStatus: nextStatus,
        workingStage: nextStage,
        meetingStatus: isMeetingCompleted ? 'Completed' : 'Scheduled',
        followUpStatus: 'In Progress',
        nextFollowUpDate: meetDate,
        discoveryChecklist: {
          ...disc,
          scheduledDate: meetDate,
          scheduledTime: meetTime,
          mode: meetMode,
          notes: meetNotes.trim() || disc.notes,
        },
      },
      `Scheduled Discovery Meeting (${meetMode}) on ${formatDateIN(meetDate)} at ${meetTime}.`,
      true
    );
    onAddTask({
      title: `Discovery Meeting (${meetMode}) with ${lead.fullName}`,
      relatedType: 'Lead',
      relatedId: lead.id,
      assignedToId: lead.leadOwnerId,
      dueDate: meetDate,
      dueTime: meetTime,
      type: 'Meeting',
      priority: lead.priority,
      status: meetDate < today ? 'Overdue' : 'Pending',
      notes: meetNotes.trim() || `Scheduled via Discovery Checklist (${meetMode})`,
    });
    toast.success(`Discovery meeting scheduled for ${formatDateIN(meetDate)} (${meetMode}).`);
  };

  const handleToggleMeetingComplete = () => {
    if (isDisabled) return;
    const nextDone = !isMeetingCompleted;
    const nextStatus = lead.leadStatus === 'OPEN' ? 'WORKING' : lead.leadStatus;
    onUpdateLead(
      {
        ...lead,
        leadStatus: nextStatus,
        meetingStatus: nextDone ? 'Completed' : isMeetingScheduled ? 'Scheduled' : 'Not Scheduled',
        workingStage: nextDone && lead.workingStage === 'Meeting Scheduled' ? 'Meeting Completed' : lead.workingStage,
        followUpStatus: nextDone ? 'Completed' : 'In Progress',
        discoveryChecklist: {
          ...disc,
          scheduledDate: disc.scheduledDate || meetDate,
          scheduledTime: disc.scheduledTime || meetTime,
          mode: disc.mode || meetMode,
          completed: nextDone,
          completedAt: nextDone ? new Date().toISOString() : undefined,
          notes: meetNotes.trim() || disc.notes,
        },
      },
      nextDone
        ? `Marked Discovery Meeting completed${meetNotes.trim() ? `: ${meetNotes.trim()}` : '.'}`
        : 'Marked Discovery Meeting pending again.',
      true
    );
    toast.success(nextDone ? 'Discovery meeting marked Completed.' : 'Discovery meeting marked Pending.');
  };

  const applyKycChecklist = (nextMap: NonNullable<Lead['kycChecklist']>, actionNote: string) => {
    if (isDisabled) return;
    const summary = summarizeLeadKycChecklist(nextMap, lead.documentStatus);
    const nextStatus = lead.leadStatus === 'OPEN' ? 'WORKING' : lead.leadStatus;
    let nextKycStatus = lead.kycStatus;
    if (summary.collected === summary.total && lead.kycStatus !== 'Verified') {
      nextKycStatus = 'Documents Received';
    } else if (summary.collected > 0 && lead.kycStatus === 'Not Started') {
      nextKycStatus = 'Documents Requested';
    }
    onUpdateLead(
      {
        ...lead,
        leadStatus: nextStatus,
        kycChecklist: nextMap,
        documentStatus: summary.derivedStatus,
        kycStatus: nextKycStatus,
      },
      `${actionNote} — ${summary.label}.`,
      true
    );
  };

  const handleToggleKycDoc = (key: keyof NonNullable<Lead['kycChecklist']>, label: string) => {
    const nextMap = { ...kycChecklist, [key]: !kycChecklist[key] };
    applyKycChecklist(nextMap, `${nextMap[key] ? 'Collected' : 'Unchecked'} ${label}`);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
      {/* 1. Easy Discovery Meeting Checklist */}
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121E31] p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-semibold font-display flex items-center gap-1.5 text-[#14243A] dark:text-white">
            <ClipboardCheck className="w-4 h-4 text-[#12A89D]" />
            <span>Discovery Meeting Checklist</span>
          </h3>
          <SemanticStatus
            label={isMeetingCompleted ? 'Completed' : isMeetingScheduled ? 'Scheduled' : 'Not Scheduled'}
            tone={isMeetingCompleted ? 'green' : isMeetingScheduled ? 'blue' : 'neutral'}
          />
        </div>

        {/* Step A: Schedule Meeting */}
        <div className="p-2.5 rounded-md bg-slate-50 dark:bg-[#0F1929] border border-slate-200/70 dark:border-slate-800 space-y-2 text-xs">
          <div className="flex items-center gap-1.5 font-medium text-[#14243A] dark:text-white">
            {isMeetingScheduled ? (
              <CheckCircle2 className="w-3.5 h-3.5 text-[#16A34A] shrink-0" />
            ) : (
              <Circle className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            )}
            <span>1. Schedule Discovery Meeting</span>
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            <div>
              <FieldLabel>Date</FieldLabel>
              <Input
                type="date"
                value={meetDate}
                disabled={isDisabled}
                onChange={(e) => setMeetDate(e.target.value)}
                className="h-7 text-[11px]"
              />
            </div>
            <div>
              <FieldLabel>Time</FieldLabel>
              <Input
                type="time"
                value={meetTime}
                disabled={isDisabled}
                onChange={(e) => setMeetTime(e.target.value)}
                className="h-7 text-[11px]"
              />
            </div>
            <div>
              <FieldLabel>Mode</FieldLabel>
              <NativeSelect
                value={meetMode}
                disabled={isDisabled}
                onChange={(e) => setMeetMode(e.target.value as DiscoveryMeetingMode)}
                className="h-7 text-[11px]"
              >
                {MEETING_MODES.map((m) => (
                  <option key={m} value={m}>{m}</option>
                ))}
              </NativeSelect>
            </div>
          </div>
          {!isDisabled && (
            <Button variant="outline" size="sm" className="h-7 text-[11px] w-full" onClick={handleScheduleMeeting}>
              <Calendar className="w-3 h-3 text-[#12A89D]" />
              {isMeetingScheduled ? 'Reschedule / Update Meeting Task' : 'Schedule Meeting & Create Task'}
            </Button>
          )}
        </div>

        {/* Step B: Tick Meeting Completed */}
        <div className="p-2.5 rounded-md bg-slate-50 dark:bg-[#0F1929] border border-slate-200/70 dark:border-slate-800 space-y-2 text-xs">
          <button
            type="button"
            disabled={isDisabled}
            onClick={handleToggleMeetingComplete}
            className="w-full flex items-center gap-2 text-left font-medium text-[#14243A] dark:text-white cursor-pointer disabled:cursor-not-allowed"
          >
            {isMeetingCompleted ? (
              <CheckSquare className="w-4 h-4 text-[#16A34A] shrink-0" />
            ) : (
              <Square className="w-4 h-4 text-slate-400 shrink-0" />
            )}
            <span>2. Mark Meeting Completed</span>
          </button>
          <Input
            value={meetNotes}
            disabled={isDisabled}
            onChange={(e) => setMeetNotes(e.target.value)}
            onBlur={() => {
              if (!isDisabled && meetNotes.trim() !== (disc.notes || '')) {
                onUpdateLead(
                  {
                    ...lead,
                    discoveryChecklist: { ...disc, notes: meetNotes.trim() },
                  },
                  undefined,
                  true
                );
              }
            }}
            placeholder="Quick note (e.g. wants ₹25k/mo SIP for 10 years)..."
            className="h-7 text-[11px]"
          />
        </div>

        {/* Step C: Direct Propose SIP */}
        <div className="p-2.5 rounded-md bg-[#12A89D]/6 border border-[#12A89D]/30 flex items-center justify-between gap-2 text-xs">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 font-medium text-[#14243A] dark:text-white">
              {hasSipProposal ? (
                <CheckCircle2 className="w-3.5 h-3.5 text-[#16A34A] shrink-0" />
              ) : (
                <Circle className="w-3.5 h-3.5 text-[#12A89D] shrink-0" />
              )}
              <span>3. Risk &amp; SIP Proposal</span>
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5 truncate">
              {lead.riskAssessment ? `Risk: ${lead.riskAssessment.category}` : 'Risk check inside planner'}
              {lead.savedSipProposals?.length ? ` · ${lead.savedSipProposals.length} saved` : ''}
            </div>
          </div>
          <Button variant="accent" size="sm" className="h-7 px-2.5 text-[11px] shrink-0" onClick={onOpenPlanner}>
            <Calculator className="w-3 h-3" />
            Propose SIP
          </Button>
        </div>
      </div>

      {/* 2. KYC Document Collection Checklist (with Partially Complete tracking) */}
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121E31] p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-semibold font-display flex items-center gap-1.5 text-[#14243A] dark:text-white">
            <FileCheck2 className="w-4 h-4 text-[#12A89D]" />
            <span>KYC Document Checklist</span>
          </h3>
          <SemanticStatus
            label={kycSummary.label}
            tone={
              kycSummary.collected === kycSummary.total
                ? 'green'
                : kycSummary.collected > 0
                ? 'amber'
                : 'neutral'
            }
          />
        </div>

        {/* Progress Bar */}
        <div className="space-y-1">
          <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
            <div
              className={cn(
                'h-full transition-all duration-300',
                kycSummary.collected === kycSummary.total
                  ? 'bg-[#16A34A]'
                  : kycSummary.collected > 0
                  ? 'bg-[#D97706]'
                  : 'bg-slate-300'
              )}
              style={{ width: `${kycSummary.pct}%` }}
            />
          </div>
          <div className="flex items-center justify-between text-[11px] text-slate-500">
            <span className="font-mono-num">
              {kycSummary.collected} of {kycSummary.total} collected ({kycSummary.pct}%)
            </span>
            {!isDisabled && (
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => applyKycChecklist(createFullKycChecklist(), 'Marked all KYC documents collected')}
                  className="text-[#12A89D] hover:underline font-medium cursor-pointer"
                >
                  Select All
                </button>
                <button
                  type="button"
                  onClick={() => applyKycChecklist(createEmptyKycChecklist(), 'Cleared KYC document checklist')}
                  className="text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  Clear
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Tickable 6 Document Items */}
        <div className="grid grid-cols-1 gap-1.5">
          {KYC_CHECKLIST_ITEMS.map((item) => {
            const checked = Boolean(kycChecklist[item.key]);
            return (
              <button
                key={item.key}
                type="button"
                disabled={isDisabled}
                onClick={() => handleToggleKycDoc(item.key, item.label)}
                className={cn(
                  'w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md border text-xs text-left transition cursor-pointer disabled:cursor-not-allowed',
                  checked
                    ? 'border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/70 dark:bg-emerald-950/20 text-[#14243A] dark:text-white'
                    : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-[#1A2B44]/40 text-slate-600 dark:text-slate-300'
                )}
              >
                <span className="flex items-center gap-2 min-w-0">
                  {checked ? (
                    <CheckSquare className="w-4 h-4 text-[#16A34A] shrink-0" />
                  ) : (
                    <Square className="w-4 h-4 text-slate-400 shrink-0" />
                  )}
                  <span className="truncate font-medium">{item.label}</span>
                </span>
                <span
                  className={cn(
                    'text-[10px] font-semibold shrink-0',
                    checked ? 'text-[#16A34A]' : 'text-amber-600 dark:text-amber-400'
                  )}
                >
                  {checked ? 'Received' : 'Pending'}
                </span>
              </button>
            );
          })}
        </div>

        {kycSummary.collected > 0 && kycSummary.missingCount > 0 && (
          <div className="p-2 rounded-md bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 text-[11px] text-amber-800 dark:text-amber-300">
            <strong>Partially Complete — Still Pending:</strong> {kycSummary.missingLabels.join(', ')}
          </div>
        )}
      </div>
    </div>
  );
}
