import crypto from 'node:crypto';
import { GoogleGenAI } from '@google/genai';
import type { CRMDatabase } from './db.ts';
import { canAccessClient, canEditClient } from './rbac.ts';
import type { SessionActor } from './rbac.ts';
import type {
  AIAgentProposalAction,
  AIActionLevel,
  AIAuditLogEntry,
  Client,
  CommunicationLogEntry,
  CRMState,
  Lead,
  MeetingRecord,
  MeetingRescheduleRequest,
  TaskItem,
} from '../types/crm.ts';
import { addDaysIST, formatDateIN, formatINR, getTodayISO_IST } from '../lib/formatters.ts';
import { computeClientAumMetrics } from '../lib/clientAum.ts';
import { calculateRequiredMonthlySip } from '../lib/aiGoalPlanner.ts';
import { buildUpcomingCelebrations, renderCelebrationGreeting } from '../lib/familyCelebrations.ts';
import {
  buildRescheduleClientMessage,
  generateAvailableMeetingSlots,
} from '../lib/meetingRescheduling.ts';
import { generateFortnightlyReport } from '../lib/employeePerformance.ts';
import {
  buildConsolidatedOverdueActivities,
  computeEmployeeInvestmentSplit,
} from '../lib/analytics.ts';

export interface AIQuickLink {
  label: string;
  route: string;
  meta?: string;
}

export interface AIAgentResponse {
  auditId: string;
  actionLevel: AIActionLevel;
  provider: 'Gemini' | 'Ollama' | 'Rule Engine';
  answer: string;
  links: AIQuickLink[];
  whatsappDraft?: string;
  proposedAction?: AIAgentProposalAction;
  missingSteps: string[];
  complianceNote?: string;
  blocked?: boolean;
}

function isSafeEnvOllamaUrl(raw: string | undefined): URL | null {
  if (!raw || !raw.trim()) return null;
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    const host = parsed.hostname.toLowerCase();
    // Allow loopback and RFC1918 local office hosts only
    const isLoopback = host === 'localhost' || host === '127.0.0.1' || host === '::1';
    const isPrivateLan =
      host.startsWith('192.168.') || host.startsWith('10.') || /^172\.(1[6-9]|2\d|3[01])\./.test(host);
    if (!isLoopback && !isPrivateLan) return null;
    return parsed;
  } catch {
    return null;
  }
}

function scopeStateForActor(state: CRMState, actor: SessionActor): {
  clients: Client[];
  leads: Lead[];
  tasks: TaskItem[];
} {
  const shared = Boolean(state.settings.sharedTeamVisibility);
  const clients = state.clients.filter((c) => canAccessClient(actor, c, shared));
  const leads =
    actor.accessRole === 'Admin'
      ? state.leads
      : state.leads.filter((l) => l.leadOwnerId === actor.employeeId || shared);
  const tasks =
    actor.accessRole === 'Admin'
      ? state.tasks
      : state.tasks.filter((t) => t.assignedToId === actor.employeeId);
  return { clients, leads, tasks };
}

function findMissingOperationalSteps(
  clients: Client[],
  leads: Lead[],
  tasks: TaskItem[],
  today: string
): string[] {
  const gaps: string[] = [];
  const openLeadsNoFollowUp = leads.filter(
    (l) => !l.isArchived && l.leadStatus !== 'CLOSED' && !l.nextFollowUpDate
  );
  if (openLeadsNoFollowUp.length > 0) {
    gaps.push(
      `${openLeadsNoFollowUp.length} open lead(s) have no Next Follow-up Date (${openLeadsNoFollowUp
        .slice(0, 3)
        .map((l) => l.fullName)
        .join(', ')}).`
    );
  }
  const missingKycClients = clients.filter(
    (c) => !c.isArchived && c.kycDetails.kycStatus !== 'Verified'
  );
  if (missingKycClients.length > 0) {
    gaps.push(`${missingKycClients.length} client(s) have pending/incomplete KYC verification.`);
  }
  const missingNomineeClients = clients.filter(
    (c) => !c.isArchived && c.nominees.length === 0
  );
  if (missingNomineeClients.length > 0) {
    gaps.push(`${missingNomineeClients.length} client profile(s) have no recorded nominee.`);
  }
  const overdueTasks = tasks.filter(
    (t) => t.status !== 'Completed' && t.status !== 'Cancelled' && t.dueDate < today
  );
  if (overdueTasks.length > 0) {
    gaps.push(`${overdueTasks.length} task(s) are overdue prior to ${today}.`);
  }
  return gaps;
}

function buildRuleEngineResult(params: {
  prompt: string;
  actor: SessionActor;
  state: CRMState;
  contextRoute?: string;
  contextEntityId?: string;
}): Omit<AIAgentResponse, 'auditId' | 'provider'> {
  const { prompt, actor, state, contextEntityId } = params;
  const q = prompt.toLowerCase();
  const today = getTodayISO_IST();
  const tomorrow = addDaysIST(today, 1);
  const { clients, leads, tasks } = scopeStateForActor(state, actor);
  const missingSteps = findMissingOperationalSteps(clients, leads, tasks, today);

  // Hard compliance block: KYC verification or Investment recommendation / allocation
  const asksToVerifyKyc =
    /\b(verify|approve|mark verified|complete|clear)\b.*\bkyc\b/.test(q) ||
    /\bkyc\b.*\b(verify|approve)\b/.test(q);
  const asksForInvestmentAdvice =
    /\b(which fund|choose fund|recommend scheme|allocate|pick mutual fund|best mutual fund|buy stock|invest in)\b/.test(
      q
    );

  if (asksToVerifyKyc || asksForInvestmentAdvice) {
    return {
      actionLevel: 'Read',
      blocked: true,
      complianceNote: asksToVerifyKyc
        ? 'Compliance Rule: AI cannot verify or approve client KYC. Only an authorized employee may inspect documents and update KYC status.'
        : 'Compliance Rule: AI does not select schemes, recommend funds, or allocate client investments. All suitability and investment decisions rest exclusively with the licensed Advisor.',
      answer: asksToVerifyKyc
        ? 'Blocked: KYC verification must be performed directly by an authorized human advisor/reviewer after inspecting original PAN/CKYC/Aadhaar documents.'
        : 'Blocked: Investment selection and asset allocation decisions cannot be automated by AI. Please use the Client Master Mutual Fund Selection tab with your suitability criteria.',
      links: [],
      missingSteps,
    };
  }

  // Write/Execute intent detection (ALWAYS requires human confirmation — never mutates directly)
  const isRescheduleTomorrow =
    /\b(reschedule|move|postpone)\b.*\b(overdue|task|follow[- ]?up)/.test(q) &&
    /\btomorrow\b/.test(q);
  if (isRescheduleTomorrow) {
    const overdue = tasks.filter(
      (t) => t.status !== 'Completed' && t.status !== 'Cancelled' && t.dueDate < today
    );
    if (overdue.length === 0) {
      return {
        actionLevel: 'Read',
        answer: 'No overdue tasks found to reschedule in your scope.',
        links: [{ label: 'Open Task Manager', route: '/tasks' }],
        missingSteps,
      };
    }
    const taskIds = overdue.map((t) => t.id);
    return {
      actionLevel: 'Execute',
      answer: `Prepared batch reschedule for ${overdue.length} overdue task(s) to ${tomorrow}. Please review and confirm execution.`,
      links: overdue.slice(0, 5).map((t) => ({
        label: `${t.id}: ${t.title}`,
        route: '/tasks',
        meta: `Was due ${t.dueDate}`,
      })),
      proposedAction: {
        actionType: 'reschedule_task',
        summary: `Reschedule ${overdue.length} overdue task(s) to ${tomorrow}`,
        requiresConfirmation: true,
        payload: { taskIds, newDueDate: tomorrow },
      },
      missingSteps,
    };
  }

  // Meeting Reschedule Link Proposal (confirmation-gated Execute action)
  const isRescheduleMeetingIntent =
    /\b(reschedule|re-schedule|send reschedule|create.*reschedule)\b/.test(q) &&
    /\b(meeting|mtg-|slot|at risk|client)\b/.test(q) &&
    !/\b(overdue|task)\b/.test(q);
  if (isRescheduleMeetingIntent) {
    const visibleMeetings = (state.meetings || []).filter(
      (m) => actor.accessRole === 'Admin' || m.advisorId === actor.employeeId
    );
    const matchedMtg =
      visibleMeetings.find((m) => q.includes(m.id.toLowerCase())) ||
      visibleMeetings.find((m) => {
        const cl = clients.find((c) => c.id === m.clientId);
        return cl && q.includes(cl.fullName.toLowerCase().split(' ')[0]);
      }) ||
      visibleMeetings.find((m) => m.status === 'At Risk' || m.riskFlagged) ||
      visibleMeetings[0];

    if (!matchedMtg) {
      return {
        actionLevel: 'Read',
        answer: 'No accessible meetings found to prepare a rescheduling link.',
        links: [{ label: 'Open Calendar & Meetings', route: '/calendar' }],
        missingSteps,
      };
    }

    const slots = generateAvailableMeetingSlots({
      advisorId: matchedMtg.advisorId,
      durationMinutes: matchedMtg.durationMinutes || 45,
      existingMeetings: state.meetings || [],
      availabilityRules: state.settings.employeeAvailability,
      fromDateISO: today,
      excludeMeetingId: matchedMtg.id,
      desiredCount: 4,
    });
    const clientName = clients.find((c) => c.id === matchedMtg.clientId)?.fullName || matchedMtg.clientId;
    return {
      actionLevel: 'Execute',
      answer: `Prepared single-use rescheduling request for meeting ${matchedMtg.id} ("${matchedMtg.title}" with ${clientName}) offering ${slots.length} conflict-free slots (${slots
        .slice(0, 3)
        .map((s) => s.label)
        .join(' | ')}). Confirm below to generate the secure client link.`,
      links: [
        { label: `Open Client ${clientName}`, route: `/clients/${matchedMtg.clientId}` },
        { label: 'Calendar & Meetings', route: '/calendar' },
      ],
      proposedAction: {
        actionType: 'create_meeting_reschedule',
        summary: `Generate 48h single-use reschedule link for ${matchedMtg.id} (${clientName})`,
        requiresConfirmation: true,
        payload: {
          meetingId: matchedMtg.id,
          channel: 'WhatsApp',
        },
      },
      missingSteps,
    };
  }

  const isCreateTaskIntent =
    /\b(create|add|schedule|set)\b.*\b(task|follow[- ]?up|reminder)\b/.test(q);
  if (isCreateTaskIntent) {
    const matchedClient =
      clients.find((c) => c.id.toLowerCase() === (contextEntityId || '').toLowerCase()) ||
      clients.find((c) => q.includes(c.fullName.toLowerCase().split(' ')[0].toLowerCase()));
    const matchedLead =
      leads.find((l) => l.id.toLowerCase() === (contextEntityId || '').toLowerCase()) ||
      leads.find((l) => q.includes(l.fullName.toLowerCase().split(' ')[0].toLowerCase()));

    const relatedType = matchedClient ? 'Client' : matchedLead ? 'Lead' : 'General';
    const relatedId = matchedClient?.id || matchedLead?.id || 'ORG';
    const dueDate = /\btomorrow\b/.test(q) ? tomorrow : today;
    const title = matchedClient
      ? `Follow-up with ${matchedClient.fullName}`
      : matchedLead
      ? `Lead Follow-up: ${matchedLead.fullName}`
      : prompt.trim().slice(0, 72);

    return {
      actionLevel: 'Execute',
      answer: `Prepared new task "${title}" due on ${dueDate} assigned to ${actor.name}. Confirm below to save to SQLite.`,
      links: matchedClient
        ? [{ label: matchedClient.fullName, route: `/clients/${matchedClient.id}` }]
        : matchedLead
        ? [{ label: matchedLead.fullName, route: `/leads?lead=${matchedLead.id}` }]
        : [{ label: 'Task Manager', route: '/tasks' }],
      proposedAction: {
        actionType: 'create_task',
        summary: `Create task "${title}" (${dueDate})`,
        requiresConfirmation: true,
        payload: {
          title,
          relatedType,
          relatedId,
          dueDate,
          dueTime: '11:00 AM',
          type: 'Follow-up',
          priority: 'High',
          assignedToId: actor.employeeId,
        },
      },
      missingSteps,
    };
  }

  // Prepare WhatsApp follow-up draft
  if (/\b(whatsapp|draft|message|sms|template)\b/.test(q)) {
    const targetClient =
      clients.find((c) => c.id === contextEntityId) ||
      clients.find((c) => q.includes(c.fullName.split(' ')[0].toLowerCase()));
    const targetLead =
      leads.find((l) => l.id === contextEntityId) ||
      leads.find((l) => q.includes(l.fullName.split(' ')[0].toLowerCase()));
    const name = targetClient?.fullName || targetLead?.fullName || 'Sir/Madam';
    const topic =
      targetLead?.productInterest ||
      (targetClient?.kycDetails.kycStatus !== 'Verified' ? 'KYC & Account Review' : 'Portfolio Review');
    const draft = `Namaste ${name}, this is ${actor.name} from iYojana Wealth Advisory. Following up regarding your ${topic}. Please let us know a convenient time for a brief call or WhatsApp confirmation. Warm regards, iYojana Advisory Desk.`;
    return {
      actionLevel: 'Prepare',
      answer: `Drafted WhatsApp follow-up message for ${name}. Review and copy or open WhatsApp manually—no automatic messages are ever sent.`,
      whatsappDraft: draft,
      links: targetClient
        ? [{ label: `Open ${targetClient.fullName}`, route: `/clients/${targetClient.id}` }]
        : targetLead
        ? [{ label: `Open Lead ${targetLead.fullName}`, route: `/leads?lead=${targetLead.id}` }]
        : [],
      missingSteps,
    };
  }

  // Direct Exact Client or Lead Lookup by ID or Full Name (prioritized over generic topic filters)
  const refersCurrent = /\b(this client|this lead|current client|current lead|profile|portfolio summary)\b/.test(q);
  const exactClient =
    clients.find((c) => q.includes(c.id.toLowerCase()) || (c.fullName.trim().length >= 4 && q.includes(c.fullName.toLowerCase()))) ||
    (contextEntityId && refersCurrent ? clients.find((c) => c.id.toLowerCase() === contextEntityId.toLowerCase()) : undefined);
  if (
    exactClient &&
    !/\b(all clients|every client|overdue|duplicate|partner|basket|smart contacts?|visiting cards?|renewal|maturity|birthday)\b/.test(q)
  ) {
    const metrics = computeClientAumMetrics(exactClient, state.investments, state.reviews, state.tasks, today);
    const clientGoals = state.goals.filter((g) => g.linkedType === 'Client' && g.linkedId === exactClient.id);
    const rmName = state.employees.find((e) => e.id === exactClient.assignments.primaryRmId)?.name || 'Unassigned';
    return {
      actionLevel: 'Read',
      answer: `${exactClient.fullName} (${exactClient.id} · ${exactClient.segment} · ${exactClient.city}): Current AUM ₹${Math.round(
        (metrics.currentAum || 0) / 100000
      ).toLocaleString('en-IN')}L across ${metrics.holdingCount} holding(s). KYC: ${exactClient.kycDetails.kycStatus} · Nominee: ${exactClient.nomineeStatus} · RM: ${rmName}. Goals: ${
        clientGoals.map((g) => g.goalName).join(', ') || 'None recorded'
      }.`,
      links: [
        { label: `Open ${exactClient.fullName}`, route: `/clients/${exactClient.id}`, meta: exactClient.mobile },
        { label: 'New Insurance Proposal', route: `/insurance/proposals/new?clientId=${exactClient.id}` },
      ],
      missingSteps,
    };
  }

  const exactLead =
    leads.find((l) => q.includes(l.id.toLowerCase()) || (l.fullName.trim().length >= 4 && q.includes(l.fullName.toLowerCase()))) ||
    (contextEntityId && refersCurrent ? leads.find((l) => l.id.toLowerCase() === contextEntityId.toLowerCase()) : undefined);
  if (
    exactLead &&
    !/\b(all leads|open leads|overdue|duplicate|partner|basket|smart contacts?|visiting cards?)\b/.test(q)
  ) {
    return {
      actionLevel: 'Read',
      answer: `Lead ${exactLead.fullName} (${exactLead.id} · ${exactLead.segment}): Stage "${exactLead.workingStage}" (${exactLead.leadStatus}), Interested in ${exactLead.productInterest} (Expected ₹${(
        exactLead.expectedInvestment || 0
      ).toLocaleString('en-IN')}). Needs: ${
        exactLead.financialRequirements || exactLead.notes || 'Not specified yet'
      }. Next Follow-up: ${exactLead.nextFollowUpDate || 'Not set'}.`,
      links: [{ label: `Open Lead ${exactLead.fullName}`, route: `/leads?lead=${exactLead.id}`, meta: exactLead.mobile }],
      missingSteps,
    };
  }

  // Read Queries (All 13 operational queries)
  if (/\bduplicate\b/.test(q)) {
    const mobileCounts = new Map<string, Lead[]>();
    for (const l of leads) {
      const m = (l.mobile || '').replace(/\D/g, '').slice(-10);
      if (!m) continue;
      mobileCounts.set(m, [...(mobileCounts.get(m) || []), l]);
    }
    const dups = Array.from(mobileCounts.entries()).filter(([, list]) => list.length > 1);
    return {
      actionLevel: 'Read',
      answer:
        dups.length === 0
          ? `Checked ${leads.length} accessible leads: no duplicate 10-digit mobile numbers detected.`
          : `Detected ${dups.length} duplicate mobile cluster(s): ${dups
              .map(([m, list]) => `${m} (${list.map((l) => l.id).join(', ')})`)
              .join('; ')}.`,
      links: dups.flatMap(([, list]) =>
        list.map((l) => ({ label: `${l.fullName} (${l.id})`, route: `/leads?lead=${l.id}`, meta: l.mobile }))
      ),
      missingSteps,
    };
  }

  if (/\b(partner|motilal|nj wealth|prudent|assetplus|quantrimian)\b/.test(q)) {
    const partnersList = state.partners || [];
    const onboardingsList = state.partnerOnboardings || [];
    const pendingPartners = partnersList.filter(
      (p) => p.verificationStatus === 'Partner Verification Pending'
    );
    const activeOnboardings = onboardingsList.filter(
      (po) => po.overallStatus !== 'Activated'
    );
    return {
      actionLevel: 'Read',
      answer: `Partners configured: ${partnersList.length} (${pendingPartners
        .map((p) => `${p.name} [${p.verificationStatus}]`)
        .join(', ') || 'all verified'}). Active client partner onboardings pending activation: ${activeOnboardings.length}.`,
      links: [
        { label: 'Open Partner Master & Onboarding', route: '/partners', meta: `${activeOnboardings.length} active` },
        ...activeOnboardings.slice(0, 4).map((po) => {
          const c = clients.find((cl) => cl.id === po.clientId);
          return {
            label: `${c?.fullName || po.clientId} · ${po.currentStage}`,
            route: '/partners',
            meta: po.overallStatus,
          };
        }),
      ],
      missingSteps,
    };
  }

  if (/\b(basket|model portfolio)\b/.test(q)) {
    const basketsList = state.approvedBaskets || [];
    const pendingBaskets = basketsList.filter((b) => b.status !== 'Executed');
    return {
      actionLevel: 'Read',
      answer: `${pendingBaskets.length} approved basket(s) awaiting client approval or execution out of ${basketsList.length} total.`,
      links: pendingBaskets.slice(0, 6).map((b) => ({
        label: `${b.basketName} (${b.status})`,
        route: '/partners',
        meta: `₹${b.proposedAmount.toLocaleString('en-IN')}`,
      })),
      missingSteps,
    };
  }

  if (/\b(lic|life insurance|insurance proposal)\b/.test(q)) {
    const licLeads = leads.filter(
      (l) =>
        !l.isArchived &&
        (l.productInterest === 'Life Insurance' ||
          l.productInterest === 'Health Insurance' ||
          l.interestedProducts?.some((p) => p.includes('Insurance')))
    );
    return {
      actionLevel: 'Read',
      answer: `Found ${licLeads.length} insurance lead enquiry(ies) in your pipeline. Use Insurance Master for LIC Form 300 proposals and 286 tracked policies.`,
      links: [
        ...licLeads.slice(0, 5).map((l) => ({
          label: `${l.fullName} (${l.workingStage})`,
          route: `/leads?lead=${l.id}`,
          meta: l.productInterest,
        })),
        { label: 'Open Insurance Master', route: '/insurance' },
      ],
      missingSteps,
    };
  }

  // Goals due within 3 years
  if (/\b(goals? due|within 3 years|next 3 years|short[- ]?term goals?)\b/.test(q)) {
    const horizon3Yr = addDaysIST(today, 3 * 365);
    const clientIds = new Set(clients.map((c) => c.id));
    const dueGoals = state.goals.filter(
      (g) =>
        g.linkedType === 'Client' &&
        clientIds.has(g.linkedId) &&
        g.goalStatus !== 'Achieved' &&
        g.targetDate <= horizon3Yr
    );
    const shortAiPlans = (state.aiGoalPlans || []).filter(
      (p) => clientIds.has(p.clientId) && p.durationYears <= 3
    );
    return {
      actionLevel: 'Read',
      answer: `${dueGoals.length} client financial goal(s) are due within 3 years (by ${formatDateIN(
        horizon3Yr
      )}), plus ${shortAiPlans.length} saved short-horizon AI Goal Plan(s). ${
        dueGoals
          .slice(0, 4)
          .map((g) => {
            const c = clients.find((cl) => cl.id === g.linkedId);
            return `${g.goalName} (${c?.fullName || g.linkedId}: ${formatINR(g.targetAmount)} due ${formatDateIN(g.targetDate)})`;
          })
          .join(' | ') || 'No short-term goals due in this horizon.'
      }`,
      links: [
        { label: 'Open AI Goal Planner', route: '/ai-goal-planner', meta: `${shortAiPlans.length} plans` },
        ...dueGoals.slice(0, 4).map((g) => ({
          label: `${g.goalName} (${g.goalStatus})`,
          route: `/clients/${g.linkedId}`,
          meta: formatDateIN(g.targetDate),
        })),
      ],
      missingSteps,
    };
  }

  // Projected SIP for a goal
  if (/\b(projected sip|required sip|sip for|goal plan)\b/.test(q)) {
    const clientIds = new Set(clients.map((c) => c.id));
    const visiblePlans = (state.aiGoalPlans || []).filter((p) => clientIds.has(p.clientId));
    const matchedPlan =
      visiblePlans.find(
        (p) => q.includes(p.goalName.toLowerCase()) || q.includes(p.id.toLowerCase())
      ) ||
      (contextEntityId ? visiblePlans.find((p) => p.clientId === contextEntityId) : undefined) ||
      visiblePlans[0];

    if (matchedPlan) {
      const cName = clients.find((c) => c.id === matchedPlan.clientId)?.fullName || matchedPlan.clientId;
      return {
        actionLevel: 'Read',
        answer: `AI Goal Plan "${matchedPlan.goalName}" for ${cName} (${matchedPlan.goalTier} · ${matchedPlan.durationYears} yrs): Inflation-adjusted target ${formatINR(
          matchedPlan.inflationAdjustedTarget
        )}, Projected total value ${formatINR(matchedPlan.projectedTotalValue)}, Required Monthly SIP ${formatINR(
          matchedPlan.requiredMonthlySip
        )}/mo (non-guaranteed ${matchedPlan.expectedReturnPct}% p.a. assumption). Advisor approved: ${
          matchedPlan.advisorApproved ? 'Yes' : 'Pending'
        }.`,
        links: [
          { label: 'Open AI Goal Planner', route: '/ai-goal-planner', meta: `${formatINR(matchedPlan.requiredMonthlySip)}/mo` },
          { label: `Open ${cName}`, route: `/clients/${matchedPlan.clientId}` },
        ],
        missingSteps,
      };
    }

    const matchedGoal = state.goals.find(
      (g) =>
        g.linkedType === 'Client' &&
        clientIds.has(g.linkedId) &&
        (q.includes(g.goalName.toLowerCase()) || g.linkedId === contextEntityId)
    ) || state.goals.find((g) => g.linkedType === 'Client' && clientIds.has(g.linkedId));

    if (matchedGoal) {
      const years = Math.max(1, Number(matchedGoal.targetDate.slice(0, 4)) - Number(today.slice(0, 4)));
      const gap = Math.max(0, matchedGoal.targetAmount - matchedGoal.currentSavings);
      const sip = calculateRequiredMonthlySip(gap, 10, years);
      const cName = clients.find((c) => c.id === matchedGoal.linkedId)?.fullName || matchedGoal.linkedId;
      return {
        actionLevel: 'Read',
        answer: `For "${matchedGoal.goalName}" (${cName}, ${years} yr horizon, target ${formatINR(
          matchedGoal.targetAmount
        )} with ${formatINR(matchedGoal.currentSavings)} saved), the deterministic required SIP at an illustrative non-guaranteed 10% p.a. return is ${formatINR(
          sip
        )}/mo.`,
        links: [
          { label: 'Open AI Goal Planner', route: '/ai-goal-planner' },
          { label: `Open ${cName}`, route: `/clients/${matchedGoal.linkedId}` },
        ],
        missingSteps,
      };
    }
  }

  // Available meeting slots for an employee
  if (/\b(available.*slots?|free.*slots?|meeting availability|open slots?)\b/.test(q)) {
    const targetEmp =
      state.employees.find((e) => q.includes(e.name.toLowerCase().split(' ')[0])) ||
      state.employees.find((e) => e.id === actor.employeeId) ||
      state.employees[0];
    const slots = generateAvailableMeetingSlots({
      advisorId: targetEmp.id,
      durationMinutes: 45,
      existingMeetings: state.meetings || [],
      availabilityRules: state.settings.employeeAvailability,
      fromDateISO: today,
      desiredCount: 4,
    });
    return {
      actionLevel: 'Read',
      answer: `Next ${slots.length} conflict-free 45-min slot(s) for ${targetEmp.name}: ${slots
        .map((s) => s.label)
        .join(' | ') || 'No open slots in the next 14 days'}.`,
      links: [{ label: 'Open Calendar & Meetings', route: '/calendar', meta: `${slots.length} open` }],
      missingSteps,
    };
  }

  // Pending account openings (strictly reads KYC & Account Opening status)
  if (/\b(pending account|account opening|accounts? not opened|account openings?)\b/.test(q)) {
    const incomplete = clients.filter(
      (c) => !c.isArchived && c.kycDetails.accountOpeningStatus !== 'Opened'
    );
    return {
      actionLevel: 'Read',
      answer: `${incomplete.length} active client(s) have pending account openings (${incomplete
        .slice(0, 5)
        .map((c) => `${c.fullName} [${c.kycDetails.accountOpeningStatus}]`)
        .join(', ') || 'all opened'}).`,
      links: incomplete.slice(0, 6).map((c) => ({
        label: c.fullName,
        route: `/clients/${c.id}`,
        meta: `Acct: ${c.kycDetails.accountOpeningStatus}`,
      })),
      missingSteps,
    };
  }

  // Overdue follow-ups & tasks
  if (/\b(overdue follow[- ]?ups?|overdue activities|overdue tasks?)\b/.test(q)) {
    const overdueAll = buildConsolidatedOverdueActivities({ tasks, reviews: state.reviews, clients, leads }, today);
    return {
      actionLevel: 'Read',
      answer: `${overdueAll.length} overdue activity/follow-up item(s) detected in your scope as of ${formatDateIN(
        today
      )}: ${
        overdueAll
          .slice(0, 4)
          .map((o) => `${o.title} (${o.overdueDays}d overdue)`)
          .join(' | ') || 'none'
      }.`,
      links: [
        { label: 'Open Tasks & Overdue Queue', route: '/tasks?filter=overdue', meta: `${overdueAll.length} overdue` },
        ...overdueAll.slice(0, 4).map((o) => ({
          label: o.title,
          route: o.relatedType === 'Client' ? `/clients/${o.relatedId}` : '/tasks?filter=overdue',
          meta: `${o.overdueDays}d overdue`,
        })),
      ],
      missingSteps,
    };
  }

  // This month's investment business (strictly separated from Revenue)
  if (/\b(month.?s investment|investment business|investment inflows?|monthly business)\b/.test(q)) {
    const split = computeEmployeeInvestmentSplit(
      state.investments,
      clients,
      state.employees,
      { mode: 'current_month' },
      today
    );
    const revThisMonth = state.revenues
      .filter((r) => r.revenueStatus !== 'Cancelled' && r.revenueDate.slice(0, 7) === today.slice(0, 7))
      .filter((r) => actor.accessRole === 'Admin' || r.employeeId === actor.employeeId)
      .reduce((s, r) => s + (Number(r.recognizedRevenue) || 0), 0);

    return {
      actionLevel: 'Read',
      answer: `Investment inflows for ${split.periodLabel}: ${formatINR(
        split.combinedTotal
      )} total active investment amount (${split.segments
        .map((s) => `${s.displayName}: ${formatINR(s.amount)} (${s.roundedPct}%)`)
        .join(', ')}). Recognized company revenue this month (kept strictly separate): ${formatINR(revThisMonth)}.`,
      links: [
        { label: 'Open Investment Master', route: '/investments' },
        { label: 'Open Employee Performance', route: '/employees' },
      ],
      missingSteps,
    };
  }

  // Fortnightly performance & comparison reports (with strict Admin vs Advisor RBAC)
  if (/\b(fortnight|fortnightly|consolidated.*report|management report|compare.*last)\b/.test(q)) {
    const asksConsolidated = /\b(consolidated|management|office|all members?|team)\b/.test(q);
    const mentionedEmp = state.employees.find((e) =>
      q.includes(e.name.toLowerCase().split(' ')[0])
    );
    const targetEmpId = asksConsolidated ? 'ALL' : mentionedEmp?.id || actor.employeeId;

    if (actor.accessRole !== 'Admin' && actor.accessRole !== 'Manager' && targetEmpId !== actor.employeeId) {
      return {
        actionLevel: 'Read',
        blocked: true,
        complianceNote:
          'RBAC Scope Rule: Advisors can only access their own fortnightly performance report. Consolidated management and peer reports require Admin access.',
        answer:
          'Access restricted: You can view only your own fortnightly performance report. Please ask for your own fortnightly report or switch to an Admin account for consolidated management reporting.',
        links: [{ label: 'Open My Fortnightly Reports', route: '/reports' }],
        missingSteps,
      };
    }

    const dayNum = Number(today.slice(8, 10));
    const report = generateFortnightlyReport({
      state,
      employeeId: targetEmpId,
      mode: dayNum <= 15 ? 'first_half' : 'second_half',
      todayISO: today,
      generatedById: actor.employeeId,
    });

    const keyLines = report.rows
      .filter((r) =>
        ['New Leads Generated', 'Fresh + Additional Investment Mobilized', 'Insurance Premium Mobilized', 'Recognized Company Revenue'].includes(
          r.parameter
        )
      )
      .map(
        (r) =>
          `${r.parameter}: ${r.unit === 'INR' ? formatINR(r.currentValue) : r.currentValue} (${r.changeLabel} vs prev, ${r.status})`
      )
      .join(' | ');

    return {
      actionLevel: 'Read',
      answer: `${report.employeeName} — ${report.periodType} (${report.periodLabel}): ${keyLines}. ${report.aiAnalysis.summaryText}`,
      links: [
        { label: 'Open Fortnightly Reports & Exports', route: '/reports', meta: report.periodType },
        { label: 'Employee Performance', route: '/employees' },
      ],
      missingSteps,
    };
  }

  if (/\b(kyc|activation)\b/.test(q)) {
    const incomplete = clients.filter(
      (c) =>
        !c.isArchived &&
        (c.kycDetails.kycStatus !== 'Verified' || c.kycDetails.accountOpeningStatus !== 'Opened')
    );
    return {
      actionLevel: 'Read',
      answer: `${incomplete.length} accessible client(s) have pending KYC verification or account activation.`,
      links: incomplete.slice(0, 6).map((c) => ({
        label: c.fullName,
        route: `/clients/${c.id}`,
        meta: `KYC: ${c.kycDetails.kycStatus} · Acct: ${c.kycDetails.accountOpeningStatus}`,
      })),
      missingSteps,
    };
  }

  if (/\b(uncontacted|no follow[- ]?up|missing follow)\b/.test(q)) {
    const uncontacted = leads.filter(
      (l) =>
        !l.isArchived &&
        l.leadStatus !== 'CLOSED' &&
        (l.workingStage === 'Initial Contact' || l.workingStage === 'New Lead' || !l.nextFollowUpDate)
    );
    return {
      actionLevel: 'Read',
      answer: `${uncontacted.length} open lead(s) need initial contact or a scheduled next follow-up date.`,
      links: uncontacted.slice(0, 6).map((l) => ({
        label: `${l.fullName} (${l.workingStage})`,
        route: `/leads?lead=${l.id}`,
        meta: l.nextFollowUpDate || 'No follow-up date',
      })),
      missingSteps,
    };
  }

  if (/\b(tomorrow)\b/.test(q)) {
    const tmrTasks = tasks.filter(
      (t) => t.status !== 'Completed' && t.status !== 'Cancelled' && t.dueDate === tomorrow
    );
    const tmrLeads = leads.filter(
      (l) => !l.isArchived && l.leadStatus !== 'CLOSED' && l.nextFollowUpDate === tomorrow
    );
    return {
      actionLevel: 'Read',
      answer: `Tomorrow (${tomorrow}) schedule: ${tmrTasks.length} task(s) and ${tmrLeads.length} lead follow-up(s).`,
      links: [
        ...tmrTasks.slice(0, 4).map((t) => ({ label: t.title, route: '/tasks', meta: t.dueTime || 'Task' })),
        ...tmrLeads.slice(0, 4).map((l) => ({ label: `Lead: ${l.fullName}`, route: `/leads?lead=${l.id}` })),
      ],
      missingSteps,
    };
  }

  if (/\b(review|due for review)\b/.test(q)) {
    const dueClients = clients.filter(
      (c) => !c.isArchived && c.nextClientReview && c.nextClientReview <= addDaysIST(today, 14)
    );
    return {
      actionLevel: 'Read',
      answer: `${dueClients.length} client(s) have portfolio reviews due on or within 14 days of ${today}.`,
      links: dueClients.slice(0, 6).map((c) => ({
        label: c.fullName,
        route: `/clients/${c.id}`,
        meta: `Due ${c.nextClientReview}`,
      })),
      missingSteps,
    };
  }

  if (/\b(report|productivity|summary|employee|weekly|monthly|briefing)\b/.test(q)) {
    const totalAum = clients.reduce(
      (sum, c) =>
        sum + (computeClientAumMetrics(c, state.investments, state.reviews, state.tasks, today).currentAum || 0),
      0
    );
    const openLeads = leads.filter((l) => !l.isArchived && l.leadStatus !== 'CLOSED');
    const overdueTasks = tasks.filter(
      (t) => t.status !== 'Completed' && t.status !== 'Cancelled' && t.dueDate < today
    );
    const dueTodayTasks = tasks.filter(
      (t) => t.status !== 'Completed' && t.status !== 'Cancelled' && t.dueDate === today
    );

    let teamLine = '';
    if (actor.accessRole === 'Admin') {
      const breakdown = state.employees.map((e) => {
        const cCnt = state.clients.filter((c) => c.assignments.primaryRmId === e.id).length;
        const lCnt = state.leads.filter((l) => !l.isArchived && l.leadStatus !== 'CLOSED' && l.leadOwnerId === e.id).length;
        return `${e.name.split(' ')[0]}: ${cCnt} clients, ${lCnt} open leads`;
      });
      teamLine = ` Team workload — ${breakdown.join(' | ')}.`;
    }

    return {
      actionLevel: 'Read',
      answer: `Operational Briefing (${today}) for ${actor.name}: ${clients.length} visible clients (₹${Math.round(
        totalAum / 100000
      ).toLocaleString('en-IN')}L AUM), ${openLeads.length} open leads, ${dueTodayTasks.length} task(s) due today, ${overdueTasks.length} overdue task(s).${teamLine}`,
      links: [
        { label: 'View Lead Pipeline', route: '/leads', meta: `${openLeads.length} open` },
        { label: 'View Task Queue', route: '/tasks', meta: `${overdueTasks.length} overdue` },
        { label: 'View Client Master', route: '/clients', meta: `${clients.length} clients` },
      ],
      missingSteps,
    };
  }

  if (/\b(visiting cards?|smart contacts?|client needs?|what.*needs?|unconverted contacts?|pre-leads?)\b/.test(q)) {
    const contactsList = (state.contacts || []).filter(
      (c) => actor.accessRole === 'Admin' || state.settings.sharedTeamVisibility || c.ownerId === actor.employeeId
    );
    const unconverted = contactsList.filter((c) => c.conversionStatus === 'Contact Only');
    const withNeeds = unconverted.filter((c) => Boolean(c.clientNeed || c.preferredProduct));
    const latestWithNeeds = [...withNeeds].reverse();
    return {
      actionLevel: 'Read',
      answer: `${contactsList.length} Smart Contact(s) saved (${unconverted.length} pre-lead, ${withNeeds.length} with recorded client needs). ${
        latestWithNeeds
          .slice(0, 5)
          .map((c) => `${c.fullName}: ${c.clientNeed || c.preferredProduct}`)
          .join(' | ') || 'Open Smart Contacts to capture visiting cards and record what each prospect needs.'
      }`,
      links: [
        { label: 'Open Smart Contacts & Card Scanner', route: '/contacts', meta: `${unconverted.length} pre-lead` },
        ...[...unconverted].reverse().slice(0, 4).map((c) => ({
          label: `${c.fullName}${c.preferredProduct ? ` (${c.preferredProduct})` : ''}`,
          route: '/contacts',
          meta: c.clientNeed || c.mobile,
        })),
      ],
      missingSteps,
    };
  }

  if (/\b(renewal|maturity|birthday|anniversary|celebration|milestone|sip due)\b/.test(q)) {
    const horizon30 = addDaysIST(today, 30);
    const upcomingRenewals = state.investments.filter(
      (inv) =>
        inv.transactionStatus !== 'Cancelled' &&
        inv.transactionStatus !== 'Rejected' &&
        ((inv.renewalDate && inv.renewalDate >= today && inv.renewalDate <= horizon30) ||
          (inv.maturityDate && inv.maturityDate >= today && inv.maturityDate <= horizon30))
    );
    const celebrations = buildUpcomingCelebrations({
      clients,
      employees: state.employees,
      communicationLogs: state.communicationLogs || [],
      todayISO: today,
      windowDays: 30,
      advisorFilterId: actor.accessRole === 'Admin' ? undefined : actor.employeeId,
    });
    const firstCel = celebrations[0];
    return {
      actionLevel: firstCel ? 'Prepare' : 'Read',
      answer: `Next 30 days (${formatDateIN(today)} to ${formatDateIN(horizon30)}): ${
        celebrations.length
      } client/family birthday & anniversary celebration(s) (${celebrations
        .slice(0, 4)
        .map((c) => `${c.personName} [${c.relationship} · ${c.occasion} on ${formatDateIN(c.occurrenceDate)}]`)
        .join('; ') || 'none'}), and ${upcomingRenewals.length} policy/FD renewal or maturity due.`,
      whatsappDraft: firstCel
        ? renderCelebrationGreeting(firstCel, state.settings.celebrationConfig)
        : undefined,
      links: [
        { label: 'Open Calendar & Celebrations', route: '/calendar', meta: `${celebrations.length} milestones` },
        ...celebrations.slice(0, 4).map((c) => ({
          label: `${c.occasion}: ${c.personName} (${c.relationship})`,
          route: `/clients/${c.clientId}`,
          meta: formatDateIN(c.occurrenceDate),
        })),
        ...upcomingRenewals.slice(0, 3).map((inv) => ({
          label: `${inv.productName} (${inv.folioOrPolicyNo})`,
          route: `/clients/${inv.clientId}`,
          meta: inv.renewalDate || inv.maturityDate,
        })),
      ],
      missingSteps,
    };
  }

  // Direct Client or Lead Lookup by ID or Name (100% Free Local Search)
  const matchedClient =
    (contextEntityId ? clients.find((c) => c.id.toLowerCase() === contextEntityId.toLowerCase()) : undefined) ||
    clients.find((c) => q.includes(c.id.toLowerCase()) || q.includes(c.fullName.toLowerCase())) ||
    clients.find((c) => {
      const first = c.firstName?.toLowerCase() || c.fullName.split(' ')[0]?.toLowerCase() || '';
      const last = c.lastName?.toLowerCase() || c.fullName.split(' ').slice(-1)[0]?.toLowerCase() || '';
      return (first.length >= 3 && q.includes(first)) || (last.length >= 3 && q.includes(last));
    });

  if (matchedClient && !/\b(all clients|every client|overdue|summary|report|briefing)\b/.test(q)) {
    const metrics = computeClientAumMetrics(matchedClient, state.investments, state.reviews, state.tasks, today);
    const clientGoals = state.goals.filter((g) => g.linkedType === 'Client' && g.linkedId === matchedClient.id);
    const rmName = state.employees.find((e) => e.id === matchedClient.assignments.primaryRmId)?.name || 'Unassigned';
    return {
      actionLevel: 'Read',
      answer: `${matchedClient.fullName} (${matchedClient.id} · ${matchedClient.segment} · ${matchedClient.city}): Current AUM ₹${Math.round(
        (metrics.currentAum || 0) / 100000
      ).toLocaleString('en-IN')}L across ${metrics.holdingCount} holding(s). KYC: ${matchedClient.kycDetails.kycStatus} · Nominee: ${matchedClient.nomineeStatus} · RM: ${rmName}. Goals: ${
        clientGoals.map((g) => g.goalName).join(', ') || 'None recorded'
      }.`,
      links: [
        { label: `Open ${matchedClient.fullName}`, route: `/clients/${matchedClient.id}`, meta: matchedClient.mobile },
        { label: 'New Insurance Proposal', route: `/insurance/proposals/new?clientId=${matchedClient.id}` },
      ],
      missingSteps,
    };
  }

  const matchedLead =
    (contextEntityId ? leads.find((l) => l.id.toLowerCase() === contextEntityId.toLowerCase()) : undefined) ||
    leads.find((l) => q.includes(l.id.toLowerCase()) || q.includes(l.fullName.toLowerCase())) ||
    leads.find((l) => {
      const first = l.fullName.split(' ')[0]?.toLowerCase() || '';
      return first.length >= 3 && q.includes(first);
    });

  if (matchedLead && !/\b(all leads|open leads|overdue|summary|report|briefing)\b/.test(q)) {
    return {
      actionLevel: 'Read',
      answer: `Lead ${matchedLead.fullName} (${matchedLead.id} · ${matchedLead.segment}): Stage "${matchedLead.workingStage}" (${matchedLead.leadStatus}), Interested in ${matchedLead.productInterest} (Expected ₹${(
        matchedLead.expectedInvestment || 0
      ).toLocaleString('en-IN')}). Needs: ${
        matchedLead.financialRequirements || matchedLead.notes || 'Not specified yet'
      }. Next Follow-up: ${matchedLead.nextFollowUpDate || 'Not set'}.`,
      links: [{ label: `Open Lead ${matchedLead.fullName}`, route: `/leads?lead=${matchedLead.id}`, meta: matchedLead.mobile }],
      missingSteps,
    };
  }

  // Default: Today's pending tasks & open pipeline snapshot
  const dueToday = tasks.filter(
    (t) => t.status !== 'Completed' && t.status !== 'Cancelled' && t.dueDate <= today
  );
  return {
    actionLevel: 'Read',
    answer: `Hello ${actor.name}: you have ${dueToday.length} task(s) due today or overdue, ${
      leads.filter((l) => !l.isArchived && l.leadStatus !== 'CLOSED' && !l.convertedClientId).length
    } active leads, and ${missingSteps.length} workflow gap alert(s). Try asking for any client/lead by name, "smart contacts client needs", "upcoming renewals & birthdays", "incomplete KYC", or "draft WhatsApp follow-up".`,
    links: [
      ...dueToday.slice(0, 4).map((t) => ({
        label: `${t.title}`,
        route: '/tasks',
        meta: t.dueDate < today ? `Overdue (${t.dueDate})` : 'Due today',
      })),
      { label: 'Open Partner Master', route: '/partners' },
    ],
    missingSteps,
  };
}

export async function runAIAgentQuery(params: {
  db: CRMDatabase;
  actor: SessionActor;
  prompt: string;
  contextRoute?: string;
  contextEntityId?: string;
}): Promise<AIAgentResponse> {
  const { db, actor, prompt, contextRoute, contextEntityId } = params;
  const state = db.loadState();
  const base = buildRuleEngineResult({
    prompt,
    actor,
    state,
    contextRoute,
    contextEntityId,
  });

  let provider: 'Gemini' | 'Ollama' | 'Rule Engine' = 'Rule Engine';
  let finalAnswer = base.answer;

  // Never send sensitive queries outside when blocked, and keep prompt payloads strictly scoped & masked
  if (!base.blocked && base.actionLevel === 'Read') {
    const geminiKey = process.env.GEMINI_API_KEY?.trim();
    const ollamaUrl = isSafeEnvOllamaUrl(process.env.OLLAMA_BASE_URL);

    if (geminiKey && geminiKey !== 'MY_GEMINI_API_KEY') {
      try {
        const ai = new GoogleGenAI({
          apiKey: geminiKey,
          httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
        });
        const systemPrompt = [
          'You are the iYojana CRM Operations Assistant for an Indian wealth advisory firm.',
          'You ONLY summarize operational records provided in the scoped facts below.',
          'NEVER verify/approve KYC, NEVER recommend/choose mutual funds or asset allocations, and use INR (₹) & DD/MM/YYYY wording.',
          'Keep your response concise (2-4 clear sentences).',
        ].join(' ');
        const groundedPrompt = `${systemPrompt}\n\nActor: ${actor.name} (${actor.accessRole})\nUser Question: ${prompt}\nVerified CRM Facts: ${base.answer}\nMissing Workflow Steps: ${base.missingSteps.join(' | ') || 'None'}`;
        let timeoutHandle: ReturnType<typeof setTimeout> | undefined;
        const response = await Promise.race([
          ai.models.generateContent({
            model: 'gemini-4-hydrogen',
            contents: groundedPrompt,
          }),
          new Promise<never>((_, reject) => {
            timeoutHandle = setTimeout(() => reject(new Error('Gemini request timed out')), 8000);
          }),
        ]).finally(() => {
          if (timeoutHandle) clearTimeout(timeoutHandle);
        });
        if (response.text && response.text.trim().length > 10) {
          finalAnswer = response.text.trim();
          provider = 'Gemini';
        }
      } catch {
        // Fallback gracefully to Ollama or deterministic Rule Engine without breaking CRM
      }
    }

    if (provider === 'Rule Engine' && ollamaUrl) {
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 3500);
        const target = new URL('/api/generate', ollamaUrl);
        const resp = await fetch(target.toString(), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            model: process.env.OLLAMA_MODEL || 'llama3.2',
            stream: false,
            prompt: `Summarize concisely for ${actor.name} (${actor.accessRole}). Never verify KYC or pick investments.\nQuestion: ${prompt}\nFacts: ${base.answer}`,
          }),
        });
        clearTimeout(timer);
        if (resp.ok) {
          const data = (await resp.json()) as { response?: string };
          if (data.response && data.response.trim().length > 10) {
            finalAnswer = data.response.trim();
            provider = 'Ollama';
          }
        }
      } catch {
        // Graceful fallback to Rule Engine
      }
    }
  }

  const auditId = `AIAUD-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
  const entry: AIAuditLogEntry = {
    id: auditId,
    timestamp: new Date().toISOString(),
    actorId: actor.employeeId,
    actorName: actor.name,
    actorRole: actor.accessRole,
    prompt,
    contextRoute,
    contextEntityId,
    actionLevel: base.actionLevel,
    provider,
    responseSummary: finalAnswer.slice(0, 500),
    proposedAction: base.proposedAction,
    executionStatus: base.blocked
      ? 'Blocked'
      : base.proposedAction
      ? 'Pending Confirmation'
      : 'Info',
  };

  db.withTransaction(() => {
    db.insertAiAuditLogTx(entry);
  });

  return {
    auditId,
    actionLevel: base.actionLevel,
    provider,
    answer: finalAnswer,
    links: base.links,
    whatsappDraft: base.whatsappDraft,
    proposedAction: base.proposedAction,
    missingSteps: base.missingSteps,
    complianceNote: base.complianceNote,
    blocked: base.blocked,
  };
}

export function executeConfirmedAIAction(params: {
  db: CRMDatabase;
  actor: SessionActor;
  auditId?: string;
  actionType: AIAgentProposalAction['actionType'];
  payload: Record<string, unknown>;
  confirmExecute: boolean;
}): {
  executed: boolean;
  summary: string;
  createdTask?: TaskItem;
  updatedCount?: number;
} {
  const { db, actor, auditId, actionType, payload, confirmExecute } = params;
  if (!confirmExecute) {
    throw new Error('Explicit user confirmation (confirmExecute: true) is required before AI can execute any write action.');
  }
  if (actor.accessRole === 'Reviewer') {
    throw new Error('Reviewers cannot execute CRM mutations via AI.');
  }
  const state = db.loadState();
  const today = getTodayISO_IST();

  let summary = '';
  let createdTask: TaskItem | undefined;
  let updatedCount = 0;

  if (actionType === 'create_task') {
    const maxNum = state.tasks.reduce((max, t) => {
      const n = parseInt(t.id.replace(/\D/g, ''), 10);
      return Number.isNaN(n) ? max : Math.max(max, n);
    }, 709);
    const tid = `TSK-${maxNum + 1}`;
    const relatedType = (payload.relatedType as TaskItem['relatedType']) || 'General';
    const relatedId = String(payload.relatedId || 'ORG');
    if (relatedType === 'Client' && relatedId !== 'ORG') {
      const client = state.clients.find((c) => c.id === relatedId);
      if (client && !canEditClient(actor, client)) {
        throw new Error('Access denied: cannot create task on unassigned client.');
      }
    }
    createdTask = {
      id: tid,
      title: String(payload.title || 'AI Scheduled Follow-up').slice(0, 120),
      relatedType,
      relatedId,
      assignedToId: String(payload.assignedToId || actor.employeeId),
      dueDate: String(payload.dueDate || today),
      dueTime: String(payload.dueTime || '11:00 AM'),
      type: (payload.type as TaskItem['type']) || 'Follow-up',
      priority: (payload.priority as TaskItem['priority']) || 'Medium',
      status: 'Pending',
      notes: 'Created via iYojana AI Assistant after explicit human confirmation.',
    };
    db.withTransaction(() => db.upsertTaskTx(createdTask!));
    summary = `Created task ${tid}: ${createdTask.title}`;
    updatedCount = 1;
  } else if (actionType === 'reschedule_task') {
    const taskIds = Array.isArray(payload.taskIds) ? payload.taskIds.map(String) : [];
    const newDueDate = String(payload.newDueDate || addDaysIST(today, 1));
    db.withTransaction(() => {
      for (const tid of taskIds) {
        const existing = state.tasks.find((t) => t.id === tid);
        if (!existing) continue;
        if (actor.accessRole !== 'Admin' && existing.assignedToId !== actor.employeeId) continue;
        db.upsertTaskTx({
          ...existing,
          dueDate: newDueDate,
          status: newDueDate < today ? 'Overdue' : 'Pending',
          activityHistory: [
            {
              timestamp: new Date().toISOString(),
              actor: actor.name,
              summary: `AI-assisted reschedule (confirmed by user): ${existing.dueDate} -> ${newDueDate}`,
            },
            ...(existing.activityHistory || []),
          ],
        });
        updatedCount++;
      }
    });
    summary = `Rescheduled ${updatedCount} task(s) to ${newDueDate}.`;
  } else if (actionType === 'create_meeting_reschedule') {
    const meetingId = String(payload.meetingId || '');
    const meeting = (state.meetings || []).find((m) => m.id === meetingId);
    if (!meeting) {
      throw new Error('Target meeting not found for rescheduling.');
    }
    if (actor.accessRole !== 'Admin' && meeting.advisorId !== actor.employeeId) {
      throw new Error('Access denied: only Admin or the assigned advisor may reschedule this meeting.');
    }
    const client = state.clients.find((c) => c.id === meeting.clientId);
    const advisor = state.employees.find((e) => e.id === meeting.advisorId);
    const slots = generateAvailableMeetingSlots({
      advisorId: meeting.advisorId,
      durationMinutes: meeting.durationMinutes || 45,
      existingMeetings: state.meetings || [],
      availabilityRules: state.settings.employeeAvailability,
      fromDateISO: today,
      excludeMeetingId: meeting.id,
      desiredCount: 4,
    });
    if (slots.length < 3) {
      throw new Error('Insufficient conflict-free slots available in the next 14 days.');
    }

    const token = crypto.randomBytes(24).toString('hex');
    const reqMax = (state.rescheduleRequests || []).reduce((max, r) => {
      const n = parseInt(r.id.replace(/\D/g, ''), 10);
      return Number.isNaN(n) ? max : Math.max(max, n);
    }, 100);
    const reqId = `RSR-${reqMax + 1}`;
    const now = new Date();
    const reschedulePath = `/reschedule/${token}`;
    const reqRec: MeetingRescheduleRequest = {
      id: reqId,
      meetingId: meeting.id,
      clientId: meeting.clientId,
      advisorId: meeting.advisorId,
      token,
      proposedSlots: slots,
      status: 'Pending Client Selection',
      expiresAt: new Date(now.getTime() + 48 * 3600 * 1000).toISOString(),
      createdById: actor.employeeId,
      createdAt: now.toISOString(),
    };

    const comMax = (state.communicationLogs || []).reduce((max, c) => {
      const n = parseInt(c.id.replace(/\D/g, ''), 10);
      return Number.isNaN(n) ? max : Math.max(max, n);
    }, 100);
    const commLog: CommunicationLogEntry = {
      id: `COM-${comMax + 1}`,
      clientId: meeting.clientId,
      meetingId: meeting.id,
      category: 'Reschedule Link',
      channel: 'WhatsApp',
      recipientName: client?.fullName || meeting.clientId,
      recipientContact: client?.contact?.whatsappNumber || client?.mobile || '',
      subject: `Reschedule Request: ${meeting.title}`,
      messageBody: buildRescheduleClientMessage({
        clientName: client?.fullName || 'Client',
        advisorName: advisor?.name || actor.name,
        meetingTitle: meeting.title,
        rescheduleUrl: reschedulePath,
        slots,
      }),
      deliveryStatus: 'Demo Logged',
      providerConfigured: false,
      errorMessage: 'WhatsApp credentials not configured — copy message manually or share link.',
      retryCount: 0,
      createdById: actor.employeeId,
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
    };

    const updatedMeeting: MeetingRecord = {
      ...meeting,
      status: 'Rescheduling Requested',
      rescheduleTokenId: reqRec.id,
      updatedAt: now.toISOString(),
    };

    db.withTransaction(() => {
      db.upsertRescheduleRequestTx(reqRec);
      db.upsertMeetingTx(updatedMeeting);
      db.upsertCommunicationLogTx(commLog);
    });
    summary = `Generated reschedule link ${reschedulePath} (${slots.length} open slots) for meeting ${meeting.id}.`;
    updatedCount = 1;
  } else {
    throw new Error(`Unsupported or blocked AI execution action: ${actionType}`);
  }

  if (auditId) {
    const existingLog = (state.aiAuditLogs || []).find((a) => a.id === auditId);
    if (existingLog) {
      db.withTransaction(() => {
        db.insertAiAuditLogTx({
          ...existingLog,
          executionStatus: 'Executed',
          executedAt: new Date().toISOString(),
          executedById: actor.employeeId,
        });
      });
    }
  }

  return { executed: true, summary, createdTask, updatedCount };
}
