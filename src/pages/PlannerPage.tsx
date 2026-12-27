import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Area,
  AreaChart,
  CartesianGrid,
  Legend,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertCircle,
  ArrowUpRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardPlus,
  FileDown,
  Save,
  Send,
  ShieldCheck,
  SlidersHorizontal,
  TableProperties,
  Target,
} from 'lucide-react';
import { toast } from 'sonner';
import { useCRM } from '@/src/context/CRMContext';
import { GoalCategory, GOAL_CATEGORIES, Priority, RiskProfile } from '@/src/types/crm';
import {
  Button,
  Card,
  FieldLabel,
  Input,
  NativeSelect,
  PageHeader,
  SemanticStatus,
} from '@/src/components/ui/primitives';
import { formatDateTimeIN, formatINR, formatINRCompact, getTodayISO_IST } from '@/src/lib/formatters';
import { downloadSipProposalPdf } from '@/src/lib/sipProposalPdf';
import {
  calculateRiskAssessment,
  RISK_ASSESSMENT_QUESTIONS,
} from '@/src/lib/riskAssessment';
import {
  buildSipProposalScenarios,
  getIllustrativeReturnForRisk,
  NON_GUARANTEED_DISCLAIMER,
  simulateSipTrajectory,
} from '@/src/lib/sipProposalEngine';
import { SavedSipProposalsPanel } from '@/src/components/planner/SavedSipProposalsPanel';
import { cn } from '@/src/lib/utils';

type ActiveRiskCategory = Exclude<RiskProfile, 'Not Assessed'>;

const RISK_CARDS: Array<{
  category: ActiveRiskCategory;
  shortLabel: string;
  desc: string;
  rateLabel: string;
  tone: 'green' | 'amber' | 'red';
}> = [
  {
    category: 'Conservative',
    shortLabel: 'Safe / Low Risk',
    desc: 'Focus on safety and steady growth (debt & hybrid focus).',
    rateLabel: '6% – 9%*',
    tone: 'green',
  },
  {
    category: 'Moderate',
    shortLabel: 'Balanced Risk',
    desc: 'Mix of equity and debt for steady long-term wealth.',
    rateLabel: '8.5% – 12.5%*',
    tone: 'amber',
  },
  {
    category: 'Aggressive',
    shortLabel: 'Growth / Higher Risk',
    desc: 'Higher equity for 7+ year goals; can swing short term.',
    rateLabel: '10% – 15%*',
    tone: 'red',
  },
];

function PlannerTooltip({
  active,
  payload,
  label,
}: {
  active?: boolean;
  payload?: Array<{ name?: string; value?: number }>;
  label?: string;
}) {
  if (!active || !payload || payload.length === 0) return null;
  return (
    <div className="rounded-lg bg-white dark:bg-[#121E31] border border-slate-200 dark:border-slate-700 px-3 py-2 shadow-md text-xs">
      {label && <div className="font-semibold text-[#14243A] dark:text-white mb-1">{label}</div>}
      {payload.map((entry, idx) => (
        <div key={idx} className="flex items-center justify-between gap-4 py-0.5">
          <span className="text-slate-600 dark:text-slate-300">{entry.name}:</span>
          <span className="font-mono-num font-semibold text-[#14243A] dark:text-white">
            {formatINRCompact(Number(entry.value ?? 0))}
          </span>
        </div>
      ))}
    </div>
  );
}

export default function PlannerPage() {
  const {
    state,
    activeActor,
    authorizedFetch,
    refreshFromServer,
    getClientPortfolioSummary,
    getEmployeeName,
    addGoal,
    addTask,
    updateLead,
    addClientActivity,
  } = useCRM();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const today = getTodayISO_IST();
  const isReviewer = activeActor.accessRole === 'Reviewer';

  const qMode = searchParams.get('mode');
  const qType = searchParams.get('relatedType');
  const hasSavedRecords = state.leads.length > 0 || state.clients.length > 0;
  const initialRelatedType: 'WalkIn' | 'Lead' | 'Client' =
    qMode === 'quick'
      ? 'WalkIn'
      : qType === 'Client'
      ? 'Client'
      : qType === 'Lead'
      ? 'Lead'
      : hasSavedRecords
      ? state.leads.length > 0
        ? 'Lead'
        : 'Client'
      : 'WalkIn';
  const initialRelatedId =
    searchParams.get('relatedId') ||
    (initialRelatedType === 'Client'
      ? state.clients[0]?.id || ''
      : initialRelatedType === 'Lead'
      ? state.leads.find((l) => l.leadStatus !== 'CLOSED')?.id || state.leads[0]?.id || ''
      : '');

  const [relatedType, setRelatedType] = useState<'WalkIn' | 'Lead' | 'Client'>(initialRelatedType);
  const [relatedId, setRelatedId] = useState<string>(initialRelatedId);
  const [walkInName, setWalkInName] = useState<string>(searchParams.get('name') || '');
  const [productId, setProductId] = useState<string>(state.products[0]?.id || '');

  // Simple client-facing inputs
  const [goalName, setGoalName] = useState('Wealth Creation SIP');
  const [goalCategory, setGoalCategory] = useState<GoalCategory>('Wealth Creation');
  const [lumpsum, setLumpsum] = useState(searchParams.get('lumpsum') || '0');
  const [monthlySip, setMonthlySip] = useState(searchParams.get('amount') || '10000');
  const [stepUpPct, setStepUpPct] = useState(searchParams.get('stepUp') || '0');
  const [horizonYears, setHorizonYears] = useState(searchParams.get('years') || '10');
  const [targetCorpus, setTargetCorpus] = useState('0');

  // Built-in Risk Appetite State (works for Walk-in, Leads & Clients!)
  const [riskCategory, setRiskCategory] = useState<ActiveRiskCategory>('Moderate');
  const [expectedCagr, setExpectedCagr] = useState(searchParams.get('rate') || '12');
  const [showRiskQuiz, setShowRiskQuiz] = useState(false);
  const [riskAnswers, setRiskAnswers] = useState<Record<string, string>>(() => {
    const init: Record<string, string> = {};
    for (const q of RISK_ASSESSMENT_QUESTIONS) init[q.id] = q.options[1].id;
    return init;
  });
  const [savingRisk, setSavingRisk] = useState(false);

  // Advisor-only details tucked away to keep the screen uncluttered
  const [showAdvisorDetails, setShowAdvisorDetails] = useState(false);
  const [advisoryFeePct, setAdvisoryFeePct] = useState('1.0');
  const [followUpDate, setFollowUpDate] = useState(today);
  const [followUpPriority, setFollowUpPriority] = useState<Priority>('High');
  const [showScheduleTable, setShowScheduleTable] = useState(false);

  const selectedLead = useMemo(
    () => (relatedType === 'Lead' ? state.leads.find((l) => l.id === relatedId) : undefined),
    [relatedType, relatedId, state.leads]
  );
  const selectedClient = useMemo(
    () => (relatedType === 'Client' ? state.clients.find((c) => c.id === relatedId) : undefined),
    [relatedType, relatedId, state.clients]
  );
  const selectedProduct = useMemo(
    () => state.products.find((p) => p.id === productId) || state.products[0],
    [productId, state.products]
  );

  const liveQuizResult = useMemo(() => calculateRiskAssessment(riskAnswers), [riskAnswers]);

  const applyRiskCategory = (cat: ActiveRiskCategory) => {
    setRiskCategory(cat);
    const rates = getIllustrativeReturnForRisk(cat);
    setExpectedCagr(String(rates.defaultReturnPct));
  };

  // Sync URL query params
  useEffect(() => {
    const modeParam = searchParams.get('mode');
    const qTypeParam = searchParams.get('relatedType');
    const qId = searchParams.get('relatedId');
    if (modeParam === 'quick') {
      setRelatedType('WalkIn');
      if (searchParams.get('name')) setWalkInName(searchParams.get('name') || '');
      if (searchParams.get('amount') !== null) setMonthlySip(searchParams.get('amount') || '0');
      if (searchParams.get('lumpsum') !== null) setLumpsum(searchParams.get('lumpsum') || '0');
      if (searchParams.get('years')) setHorizonYears(searchParams.get('years') || '10');
      if (searchParams.get('rate')) setExpectedCagr(searchParams.get('rate') || '12');
      if (searchParams.get('stepUp') !== null) setStepUpPct(searchParams.get('stepUp') || '0');
    } else if (qTypeParam === 'Lead' || qTypeParam === 'Client') {
      setRelatedType(qTypeParam);
    }
    if (qId) setRelatedId(qId);
  }, [searchParams]);

  // Sync defaults cleanly when Lead/Client changes
  useEffect(() => {
    if (relatedType === 'Lead' && selectedLead) {
      const inv = Math.max(50000, selectedLead.expectedInvestment || 500000);
      const suggestedSip = Math.max(5000, Math.round(inv / 24 / 5000) * 5000);
      setLumpsum('0');
      setMonthlySip(String(suggestedSip));
      setTargetCorpus(String(Math.round(inv * 3)));
      setGoalName(`${selectedLead.productInterest} Plan — ${selectedLead.fullName.split(' ')[0]}`);
      const matchingProd = state.products.find((p) => p.category === selectedLead.productInterest && p.isActive);
      if (matchingProd) setProductId(matchingProd.id);
      if (selectedLead.riskAssessment?.category) {
        applyRiskCategory(selectedLead.riskAssessment.category);
      } else {
        applyRiskCategory('Moderate');
      }
    } else if (relatedType === 'Client' && selectedClient) {
      const summary = getClientPortfolioSummary(selectedClient.id);
      const baseAmt = Math.max(200000, summary.currentValue || 1000000);
      setLumpsum('0');
      setMonthlySip(
        String(selectedClient.segment === 'Ultra HNI' ? 100000 : selectedClient.segment === 'HNI' ? 50000 : 15000)
      );
      setGoalName(`Wealth Growth — ${selectedClient.fullName.split(' ')[0]}`);
      setTargetCorpus(String(Math.round(baseAmt * 2)));
      const savedRisk = selectedClient.financial?.riskProfile;
      if (savedRisk === 'Conservative' || savedRisk === 'Moderate' || savedRisk === 'Aggressive') {
        applyRiskCategory(savedRisk);
      } else {
        applyRiskCategory('Moderate');
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [relatedType, relatedId]);

  const simulation = useMemo(() => {
    const initial = Math.max(0, Number(lumpsum) || 0);
    const baseSip = Math.max(0, Number(monthlySip) || 0);
    const stepUp = Math.max(0, Math.min(35, Number(stepUpPct) || 0));
    const years = Math.max(1, Math.min(35, Math.round(Number(horizonYears) || 10)));
    const annualRate = Math.max(1, Math.min(30, Number(expectedCagr) || 10.5));
    const target = Math.max(0, Number(targetCorpus) || 0);
    const feePct = Math.max(0, Math.min(5, Number(advisoryFeePct) || 0)) / 100;

    const sim = simulateSipTrajectory({
      lumpsum: initial,
      monthlyBudget: baseSip,
      stepUpPct: stepUp,
      durationYears: years,
      expectedReturnPct: annualRate,
      targetCorpus: target,
    });
    const year1AvgAum = initial + baseSip * 6;
    const estimatedAnnualRevenue = Math.round(year1AvgAum * feePct);

    return {
      ...sim,
      annualRate,
      estimatedAnnualRevenue,
    };
  }, [lumpsum, monthlySip, stepUpPct, horizonYears, expectedCagr, targetCorpus, advisoryFeePct]);

  const scenarios = useMemo(
    () =>
      buildSipProposalScenarios(
        {
          lumpsum: Math.max(0, Number(lumpsum) || 0),
          monthlyBudget: Math.max(0, Number(monthlySip) || 0),
          stepUpPct: Math.max(0, Math.min(35, Number(stepUpPct) || 0)),
          durationYears: simulation.years,
          targetCorpus: simulation.target,
        },
        riskCategory
      ),
    [lumpsum, monthlySip, stepUpPct, simulation.years, simulation.target, riskCategory]
  );

  const ownerId =
    selectedLead?.leadOwnerId ||
    selectedClient?.relationshipManagerId ||
    state.employees[0]?.id ||
    'EMP-03';
  const entityName =
    relatedType === 'WalkIn'
      ? walkInName.trim() || 'Valued Client'
      : selectedLead?.fullName || selectedClient?.fullName || 'Valued Client';

  const handleApplyAndSaveRisk = async () => {
    const result = liveQuizResult;
    applyRiskCategory(result.category);
    setSavingRisk(true);
    try {
      if (relatedType === 'Lead' && selectedLead && !isReviewer) {
        updateLead(
          {
            ...selectedLead,
            riskAssessment: {
              category: result.category,
              totalScore: result.totalScore,
              maxScore: result.maxScore,
              rationale: result.rationale,
              answers: result.answers,
              assessedAt: new Date().toISOString(),
              assessedById: activeActor.employeeId,
            },
          },
          `Completed Risk Appetite check in SIP Planner: ${result.category} (${result.totalScore}/${result.maxScore}).`
        );
        toast.success(`Saved Risk Appetite (${result.category} · ${result.totalScore}/${result.maxScore}) on Lead ${selectedLead.fullName}.`);
      } else if (relatedType === 'Client' && selectedClient && !isReviewer) {
        const res = await authorizedFetch('/api/risk-assessments', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            clientId: selectedClient.id,
            selectedOptionByFactor: riskAnswers,
          }),
        });
        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          throw new Error(err.error || 'Could not save client risk assessment.');
        }
        await refreshFromServer();
        toast.success(`Saved Risk Appetite (${result.category} · ${result.totalScore}/${result.maxScore}) on Client ${selectedClient.fullName}.`);
      } else {
        toast.success(`Applied ${result.category} risk profile (${result.totalScore}/${result.maxScore}) to SIP projections.`);
      }
      setShowRiskQuiz(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to save risk appetite.');
    } finally {
      setSavingRisk(false);
    }
  };

  const handleSaveProposalToLead = () => {
    if (!selectedLead || isReviewer) return;
    const nowIso = new Date().toISOString();
    const draftId = `LSIP-${Date.now().toString().slice(-6)}`;
    const existing = selectedLead.savedSipProposals || [];
    const nextDraft = {
      id: draftId,
      title: goalName.trim() || `${goalCategory} SIP`,
      objective: goalCategory,
      lumpsum: Math.max(0, Number(lumpsum) || 0),
      monthlyBudget: Math.max(0, Number(monthlySip) || 0),
      stepUpPct: Math.max(0, Math.min(35, Number(stepUpPct) || 0)),
      durationYears: simulation.years,
      expectedReturnPct: simulation.annualRate,
      targetCorpus: simulation.target,
      riskCategory,
      scenarios,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    const nextStatus = selectedLead.leadStatus === 'OPEN' ? 'WORKING' : selectedLead.leadStatus;
    updateLead(
      {
        ...selectedLead,
        leadStatus: nextStatus,
        discoveryChecklist: {
          ...selectedLead.discoveryChecklist,
          sipProposalShared: true,
        },
        savedSipProposals: [nextDraft, ...existing],
      },
      `Saved ${riskCategory} SIP Proposal: ₹${Math.round(nextDraft.monthlyBudget).toLocaleString('en-IN')}/mo for ${nextDraft.durationYears}Y (${draftId}).`
    );
    toast.success(`Saved SIP Proposal on Lead ${selectedLead.fullName}. It will carry over automatically on conversion!`);
  };

  const handleSaveAsGoal = () => {
    if (relatedType === 'WalkIn' || !relatedId) {
      toast.error('Select a saved Lead or Client to save this goal.');
      return;
    }
    const [y, m, d] = today.split('-').map(Number);
    const targetDt = new Date(Date.UTC(y + simulation.years, m - 1, d)).toISOString().slice(0, 10);
    const status =
      simulation.targetAchievedPct >= 100
        ? 'On Track'
        : simulation.targetAchievedPct >= 75
        ? 'At Risk'
        : 'Behind';
    const created = addGoal({
      goalName: goalName.trim() || `${goalCategory} Plan`,
      category: goalCategory,
      linkedType: relatedType,
      linkedId: relatedId,
      targetAmount: simulation.target,
      currentSavings: Math.max(0, Number(lumpsum) || 0),
      targetDate: targetDt,
      priority: followUpPriority,
      goalStatus: status,
      notes: `${riskCategory} risk profile · Monthly SIP ${formatINR(Number(monthlySip) || 0)} for ${simulation.years}Y @ ${simulation.annualRate}% illustrative CAGR.`,
    });
    toast.success(`Saved goal ${created.id} for ${entityName}.`);
  };

  const handleCreateProposalTask = () => {
    if (relatedType === 'WalkIn' || !relatedId) {
      toast.error('Select a saved Lead or Client to schedule a task.');
      return;
    }
    const created = addTask({
      title: `Follow up on SIP Proposal (${formatINR(Number(monthlySip) || 0)}/mo · ${simulation.years}Y) with ${entityName}`,
      relatedType,
      relatedId,
      assignedToId: ownerId,
      dueDate: followUpDate,
      dueTime: '11:30 AM',
      type: 'Follow-up',
      priority: followUpPriority,
      status: followUpDate < today ? 'Overdue' : 'Pending',
      notes: `Risk Appetite: ${riskCategory}. Projected middle value*: ${formatINRCompact(simulation.finalValue)}.`,
    });
    toast.success(`Scheduled task ${created.id}.`);
  };

  const handleLogProposalOnRecord = () => {
    const summaryText = `Shared ${riskCategory} SIP Proposal: Monthly SIP ${formatINR(Number(monthlySip) || 0)} (${stepUpPct}% step-up) over ${simulation.years}Y → Possible value* ${formatINRCompact(simulation.finalValue)} at ${simulation.annualRate}%*.`;
    if (relatedType === 'Lead' && selectedLead) {
      const nextStatus = selectedLead.leadStatus === 'OPEN' ? 'WORKING' : selectedLead.leadStatus;
      updateLead(
        {
          ...selectedLead,
          leadStatus: nextStatus,
          workingStage:
            selectedLead.leadStatus === 'CLOSED'
              ? selectedLead.workingStage
              : 'Investment Proposal Shared',
          discoveryChecklist: {
            ...selectedLead.discoveryChecklist,
            sipProposalShared: true,
          },
          nextFollowUpDate: followUpDate,
        },
        summaryText
      );
      toast.success(`Marked SIP Proposal Shared on ${selectedLead.fullName}.`);
    } else if (relatedType === 'Client' && selectedClient) {
      addClientActivity(selectedClient.id, {
        date: today,
        time: new Intl.DateTimeFormat('en-IN', {
          hour: '2-digit',
          minute: '2-digit',
          hour12: true,
          timeZone: 'Asia/Kolkata',
        }).format(new Date()),
        type: 'Review',
        summary: summaryText,
        actor: getEmployeeName(ownerId),
      });
      toast.success(`Logged SIP Proposal on ${selectedClient.fullName}.`);
    }
  };

  const handleDownloadProposalPdf = () => {
    downloadSipProposalPdf({
      recordType: relatedType === 'Lead' ? 'Lead' : 'Client',
      recordId: relatedId || 'WALKIN',
      recipientName: entityName,
      segment: (selectedLead || selectedClient)?.segment || 'Retail',
      goalName: goalName.trim() || `${goalCategory} SIP Plan`,
      goalCategory,
      productName: selectedProduct?.name || 'Diversified Mutual Fund SIP',
      productCategory: selectedProduct?.category || 'SIP',
      riskProfile: riskCategory,
      lumpsum: Math.max(0, Number(lumpsum) || 0),
      monthlySip: Math.max(0, Number(monthlySip) || 0),
      stepUpPct: Math.max(0, Math.min(35, Number(stepUpPct) || 0)),
      horizonYears: simulation.years,
      expectedCagrPct: simulation.annualRate,
      targetCorpus: simulation.target,
      finalInvested: simulation.finalInvested,
      finalValue: simulation.finalValue,
      wealthGain: simulation.wealthGain,
      gapOrSurplus: simulation.gapOrSurplus,
      targetAchievedPct: simulation.targetAchievedPct,
      requiredFlatSip: simulation.requiredFlatSip,
      scenarios,
      rows: simulation.chartData,
    });
    toast.success(`Downloaded clean SIP Proposal PDF for ${entityName}.`);
  };

  const currentRiskRecord =
    relatedType === 'Lead'
      ? selectedLead?.riskAssessment
      : selectedClient?.financial?.riskProfile && selectedClient.financial.riskProfile !== 'Not Assessed'
      ? { category: selectedClient.financial.riskProfile }
      : undefined;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Simple SIP & Risk Planner"
        subtitle="Set risk appetite, model clear SIP outcomes for Leads or Clients, and export a neat client-ready PDF."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {relatedType === 'Lead' && selectedLead && !isReviewer && (
              <Button variant="outline" size="sm" onClick={handleSaveProposalToLead}>
                <Save className="w-3.5 h-3.5 text-[#12A89D]" />
                Save on Lead
              </Button>
            )}
            <Button variant="accent" size="sm" onClick={handleDownloadProposalPdf}>
              <FileDown className="w-3.5 h-3.5" />
              Download Clean PDF
            </Button>
            {relatedType !== 'WalkIn' && (
              <Button
                variant="outline"
                size="sm"
                onClick={() =>
                  navigate(
                    relatedType === 'Client' && relatedId
                      ? `/clients/${relatedId}`
                      : relatedId
                      ? `/leads?highlight=${relatedId}`
                      : '/leads'
                  )
                }
              >
                <span>Open {relatedType}</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </Button>
            )}
          </div>
        }
      />

      {/* Step 1: Who & What Goal */}
      <Card className="p-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div>
            <FieldLabel>Plan For</FieldLabel>
            <NativeSelect
              value={relatedType}
              onChange={(e) => {
                const nextType = e.target.value as 'WalkIn' | 'Lead' | 'Client';
                setRelatedType(nextType);
                setRelatedId(
                  nextType === 'Client'
                    ? state.clients[0]?.id || ''
                    : nextType === 'Lead'
                    ? state.leads[0]?.id || ''
                    : ''
                );
              }}
            >
              <option value="WalkIn">Walk-in / Quick Client</option>
              <option value="Lead">Saved Lead</option>
              <option value="Client">Saved Client</option>
            </NativeSelect>
          </div>
          <div>
            {relatedType === 'WalkIn' ? (
              <>
                <FieldLabel>Client Name (for PDF)</FieldLabel>
                <Input
                  value={walkInName}
                  onChange={(e) => setWalkInName(e.target.value)}
                  placeholder="Enter client name"
                />
              </>
            ) : (
              <>
                <FieldLabel>Select {relatedType}</FieldLabel>
                <NativeSelect value={relatedId} onChange={(e) => setRelatedId(e.target.value)}>
                  {relatedType === 'Client' ? (
                    state.clients.length === 0 ? (
                      <option value="">No clients yet</option>
                    ) : (
                      state.clients.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.fullName} ({c.id})
                        </option>
                      ))
                    )
                  ) : state.leads.length === 0 ? (
                    <option value="">No leads yet</option>
                  ) : (
                    state.leads.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.fullName} ({l.id})
                      </option>
                    ))
                  )}
                </NativeSelect>
              </>
            )}
          </div>
          <div>
            <FieldLabel>Goal Name</FieldLabel>
            <Input value={goalName} onChange={(e) => setGoalName(e.target.value)} placeholder="e.g. Retirement / Child Education" />
          </div>
          <div>
            <FieldLabel>Target Goal Amount (₹)</FieldLabel>
            <Input
              type="number"
              min={0}
              step={100000}
              value={targetCorpus}
              onChange={(e) => setTargetCorpus(e.target.value)}
              className="font-mono-num"
            />
          </div>
        </div>
      </Card>

      {/* Step 2: Risk Appetite Selector + Embedded 6-Question Calculator */}
      <Card className="p-5 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold font-display flex items-center gap-2 text-[#14243A] dark:text-white">
              <ShieldCheck className="w-4 h-4 text-[#12A89D]" />
              <span>Step 1 · Choose or Calculate Risk Appetite</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Expected returns adjust automatically to match the risk level.
              {currentRiskRecord && (
                <span className="ml-1 text-[#12A89D] font-medium">
                  Saved on {entityName}: {currentRiskRecord.category}
                  {'totalScore' in currentRiskRecord && currentRiskRecord.totalScore
                    ? ` (${currentRiskRecord.totalScore}/${currentRiskRecord.maxScore} pts)`
                    : ''}
                </span>
              )}
            </p>
          </div>
          <Button variant="outline" size="sm" onClick={() => setShowRiskQuiz((v) => !v)}>
            {showRiskQuiz ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            {showRiskQuiz ? 'Hide 6-Question Risk Check' : 'Run 6-Question Risk Check'}
          </Button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {RISK_CARDS.map((card) => {
            const active = riskCategory === card.category;
            return (
              <button
                key={card.category}
                type="button"
                onClick={() => applyRiskCategory(card.category)}
                className={cn(
                  'p-3.5 rounded-lg border text-left transition cursor-pointer space-y-1',
                  active
                    ? 'border-[#12A89D] bg-[#12A89D]/8 ring-1 ring-[#12A89D]/40'
                    : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-[#1A2B44]/40'
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-[#14243A] dark:text-white">
                    {card.category}
                  </span>
                  <SemanticStatus label={card.rateLabel} tone={card.tone} />
                </div>
                <div className="text-xs font-medium text-slate-600 dark:text-slate-300">
                  {card.shortLabel}
                </div>
                <div className="text-[11px] text-slate-500 leading-snug">{card.desc}</div>
              </button>
            );
          })}
        </div>

        {showRiskQuiz && (
          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-3.5">
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {RISK_ASSESSMENT_QUESTIONS.map((q) => (
                <div key={q.id} className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 space-y-2 bg-slate-50/40 dark:bg-[#0F1929]/40">
                  <div className="text-xs font-semibold text-[#14243A] dark:text-white">{q.title}</div>
                  <div className="space-y-1">
                    {q.options.map((opt) => {
                      const selected = riskAnswers[q.id] === opt.id;
                      return (
                        <label
                          key={opt.id}
                          className={cn(
                            'flex items-start gap-2 p-1.5 rounded border text-[11px] cursor-pointer transition',
                            selected
                              ? 'border-[#12A89D] bg-[#12A89D]/10 text-[#14243A] dark:text-white font-medium'
                              : 'border-slate-200/80 dark:border-slate-700 hover:bg-white dark:hover:bg-[#121E31]'
                          )}
                        >
                          <input
                            type="radio"
                            name={`planner-risk-${q.id}`}
                            checked={selected}
                            onChange={() => setRiskAnswers((prev) => ({ ...prev, [q.id]: opt.id }))}
                            className="mt-0.5 accent-[#12A89D]"
                          />
                          <span className="flex-1 leading-tight">{opt.label}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>

            <div className="p-3.5 rounded-lg border border-[#12A89D]/40 bg-[#12A89D]/5 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="space-y-0.5 max-w-2xl">
                <div className="flex items-center gap-2">
                  <span className="font-semibold">Calculated Result:</span>
                  <SemanticStatus
                    label={liveQuizResult.category}
                    tone={
                      liveQuizResult.category === 'Conservative'
                        ? 'green'
                        : liveQuizResult.category === 'Moderate'
                        ? 'amber'
                        : 'red'
                    }
                  />
                  <span className="font-mono-num font-bold">
                    {liveQuizResult.totalScore} / {liveQuizResult.maxScore} pts
                  </span>
                </div>
                <p className="text-[11px] text-slate-600 dark:text-slate-300">{liveQuizResult.rationale}</p>
              </div>
              <Button variant="accent" size="sm" onClick={handleApplyAndSaveRisk} disabled={savingRisk}>
                {savingRisk ? 'Saving...' : `Apply & Save ${liveQuizResult.category}`}
              </Button>
            </div>
          </div>
        )}
      </Card>

      {/* Main 2-Column Simple Studio */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-stretch">
        {/* Left: Just 4 Simple Inputs (+ optional Advisor Details) */}
        <Card className="xl:col-span-4 p-5 space-y-4">
          <div className="border-b border-slate-100 dark:border-slate-800 pb-2.5">
            <h2 className="text-sm font-semibold font-display text-[#14243A] dark:text-white">
              Step 2 · Enter Simple SIP Numbers
            </h2>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Adjust any amount to instantly see what it could grow to.
            </p>
          </div>

          <div className="space-y-3.5">
            <div>
              <FieldLabel>Monthly SIP Amount (₹)</FieldLabel>
              <Input
                type="number"
                min={0}
                step={1000}
                value={monthlySip}
                onChange={(e) => setMonthlySip(e.target.value)}
                className="font-mono-num text-base font-semibold h-10"
              />
            </div>

            <div>
              <FieldLabel>Time Period (Years)</FieldLabel>
              <Input
                type="number"
                min={1}
                max={35}
                value={horizonYears}
                onChange={(e) => setHorizonYears(e.target.value)}
                className="font-mono-num h-10"
              />
            </div>

            <div>
              <FieldLabel>One-Time Investment Today (₹, Optional)</FieldLabel>
              <Input
                type="number"
                min={0}
                step={10000}
                value={lumpsum}
                onChange={(e) => setLumpsum(e.target.value)}
                className="font-mono-num h-10"
              />
            </div>

            <div>
              <FieldLabel>Yearly SIP Increase / Step-Up (%)</FieldLabel>
              <Input
                type="number"
                min={0}
                max={35}
                step={1}
                value={stepUpPct}
                onChange={(e) => setStepUpPct(e.target.value)}
                className="font-mono-num h-10"
              />
            </div>

            {/* Collapsible Advisor-Only Controls */}
            <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setShowAdvisorDetails((v) => !v)}
                className="w-full flex items-center justify-between text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-[#12A89D] cursor-pointer"
              >
                <span className="inline-flex items-center gap-1.5">
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  Advisor Details (Optional)
                </span>
                {showAdvisorDetails ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              </button>

              {showAdvisorDetails && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-3 text-xs">
                  <div className="sm:col-span-2">
                    <FieldLabel>Product / Basket</FieldLabel>
                    <NativeSelect value={productId} onChange={(e) => setProductId(e.target.value)}>
                      {state.products.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.category} · {p.name}
                        </option>
                      ))}
                    </NativeSelect>
                  </div>
                  <div>
                    <FieldLabel>Goal Category</FieldLabel>
                    <NativeSelect
                      value={goalCategory}
                      onChange={(e) => setGoalCategory(e.target.value as GoalCategory)}
                    >
                      {GOAL_CATEGORIES.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </NativeSelect>
                  </div>
                  <div>
                    <FieldLabel>Return Rate (% p.a.*)</FieldLabel>
                    <Input
                      type="number"
                      min={1}
                      max={30}
                      step={0.5}
                      value={expectedCagr}
                      onChange={(e) => setExpectedCagr(e.target.value)}
                      className="font-mono-num"
                    />
                  </div>
                  <div>
                    <FieldLabel>Trail Fee (% p.a.)</FieldLabel>
                    <Input
                      type="number"
                      min={0}
                      max={5}
                      step={0.1}
                      value={advisoryFeePct}
                      onChange={(e) => setAdvisoryFeePct(e.target.value)}
                      className="font-mono-num"
                    />
                  </div>
                  <div>
                    <FieldLabel>Follow-up Date</FieldLabel>
                    <Input
                      type="date"
                      value={followUpDate}
                      onChange={(e) => setFollowUpDate(e.target.value)}
                    />
                  </div>
                  <div>
                    <FieldLabel>Priority</FieldLabel>
                    <NativeSelect
                      value={followUpPriority}
                      onChange={(e) => setFollowUpPriority(e.target.value as Priority)}
                    >
                      <option value="High">High</option>
                      <option value="Medium">Medium</option>
                      <option value="Low">Low</option>
                    </NativeSelect>
                  </div>
                  <div className="flex flex-col justify-end">
                    <div className="text-[11px] text-slate-500">Est. Year-1 Fee</div>
                    <div className="font-mono-num font-semibold text-[#2563EB] dark:text-blue-400">
                      {formatINR(simulation.estimatedAnnualRevenue)}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </Card>

        {/* Right: Crystal-Clear Summary, 3 Simple Scenarios & Growth Chart */}
        <Card className="xl:col-span-8 p-5 flex flex-col justify-between space-y-4">
          {/* 4 Easy Result Boxes */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-[#0F1929]/60">
              <div className="text-[11px] text-slate-500">Total You Put In</div>
              <div className="text-lg font-bold font-mono-num text-[#14243A] dark:text-white mt-0.5">
                {formatINRCompact(simulation.finalInvested)}
              </div>
            </div>
            <div className="p-3 rounded-lg border border-[#12A89D]/40 bg-[#12A89D]/8">
              <div className="text-[11px] text-slate-600 dark:text-slate-300">
                Possible Value ({simulation.years}Y)*
              </div>
              <div className="text-lg font-bold font-mono-num text-[#12A89D] mt-0.5">
                {formatINRCompact(simulation.finalValue)}
              </div>
            </div>
            <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-[#0F1929]/60">
              <div className="text-[11px] text-slate-500">Estimated Growth*</div>
              <div className="text-lg font-bold font-mono-num text-[#16A34A] dark:text-emerald-400 mt-0.5">
                {formatINRCompact(simulation.wealthGain, true)}
              </div>
            </div>
            <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-[#0F1929]/60">
              <div className="text-[11px] text-slate-500">Goal Check</div>
              <div
                className={cn(
                  'text-sm font-bold mt-1 flex items-center gap-1',
                  simulation.gapOrSurplus >= 0
                    ? 'text-[#16A34A] dark:text-emerald-400'
                    : 'text-[#D97706] dark:text-amber-400'
                )}
              >
                {simulation.gapOrSurplus >= 0 ? (
                  <>
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>Goal Reached</span>
                  </>
                ) : (
                  <span>Short by {formatINRCompact(Math.abs(simulation.gapOrSurplus))}</span>
                )}
              </div>
              {simulation.gapOrSurplus < 0 && simulation.requiredFlatSip > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setMonthlySip(String(simulation.requiredFlatSip));
                    setStepUpPct('0');
                    toast.success(`Adjusted monthly SIP to ${formatINR(simulation.requiredFlatSip)} to reach goal.`);
                  }}
                  className="text-[10px] text-[#12A89D] hover:underline font-medium mt-0.5 cursor-pointer"
                >
                  Set {formatINR(simulation.requiredFlatSip)}/mo
                </button>
              )}
            </div>
          </div>

          {/* 3 Plain-English Scenario Strip */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
            {scenarios.map((sc) => {
              const title =
                sc.label === 'Conservative'
                  ? 'Lower Estimate'
                  : sc.label === 'Moderate'
                  ? 'Expected Middle'
                  : 'Higher Estimate';
              const isMid = sc.label === 'Moderate';
              return (
                <div
                  key={sc.label}
                  className={cn(
                    'p-3 rounded-lg border text-xs',
                    isMid
                      ? 'border-[#12A89D] bg-[#12A89D]/6'
                      : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121E31]'
                  )}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-[#14243A] dark:text-white">{title}</span>
                    <span className="font-mono-num text-[11px] font-semibold text-[#12A89D]">
                      {sc.annualReturnPct}%*
                    </span>
                  </div>
                  <div className="text-base font-bold font-mono-num text-[#14243A] dark:text-white mt-0.5">
                    {formatINRCompact(sc.finalValue)}
                  </div>
                  <div className="text-[10px] text-slate-500 font-mono-num">
                    Growth*: {formatINRCompact(sc.wealthGain)}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Clean Growth Chart */}
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={simulation.chartData}>
                <defs>
                  <linearGradient id="plannerProjected" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#12A89D" stopOpacity={0.28} />
                    <stop offset="95%" stopColor="#12A89D" stopOpacity={0.02} />
                  </linearGradient>
                  <linearGradient id="plannerInvested" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#14243A" stopOpacity={0.18} />
                    <stop offset="95%" stopColor="#14243A" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis dataKey="year" tick={{ fontSize: 11 }} />
                <YAxis tickFormatter={(v) => formatINRCompact(v)} tick={{ fontSize: 10 }} width={62} />
                <Tooltip content={<PlannerTooltip />} />
                <Legend wrapperStyle={{ fontSize: '11px' }} />
                {simulation.target > 0 && (
                  <ReferenceLine
                    y={simulation.target}
                    stroke="#D97706"
                    strokeDasharray="4 4"
                    label={{
                      value: `Goal ${formatINRCompact(simulation.target)}`,
                      position: 'insideTopRight',
                      fontSize: 10,
                      fill: '#D97706',
                    }}
                  />
                )}
                <Area
                  type="monotone"
                  dataKey="projectedValue"
                  name="Possible Value*"
                  stroke="#12A89D"
                  strokeWidth={2.5}
                  fillOpacity={1}
                  fill="url(#plannerProjected)"
                />
                <Area
                  type="monotone"
                  dataKey="invested"
                  name="Total You Put In"
                  stroke="#14243A"
                  strokeWidth={2}
                  fillOpacity={1}
                  fill="url(#plannerInvested)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>

          <div className="flex items-start gap-2 text-[11px] text-amber-800 dark:text-amber-300 bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/50 rounded-lg px-3 py-1.5">
            <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
            <span>{NON_GUARANTEED_DISCLAIMER}</span>
          </div>

          {/* Action Row */}
          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="primary" size="sm" onClick={handleDownloadProposalPdf}>
                <FileDown className="w-3.5 h-3.5" />
                Download Clean PDF
              </Button>
              {relatedType === 'Lead' && selectedLead && !isReviewer && (
                <Button variant="accent" size="sm" onClick={handleSaveProposalToLead}>
                  <Save className="w-3.5 h-3.5" />
                  Save on Lead
                </Button>
              )}
              {relatedType !== 'WalkIn' && !isReviewer && (
                <Button variant="outline" size="sm" onClick={handleLogProposalOnRecord}>
                  <Send className="w-3.5 h-3.5 text-[#12A89D]" />
                  {relatedType === 'Lead' ? 'Mark Shared on Lead' : 'Log on Client'}
                </Button>
              )}
              {relatedType !== 'WalkIn' && !isReviewer && (
                <Button variant="outline" size="sm" onClick={handleSaveAsGoal}>
                  <Target className="w-3.5 h-3.5 text-[#12A89D]" />
                  Save Goal
                </Button>
              )}
              {relatedType !== 'WalkIn' && !isReviewer && (
                <Button variant="outline" size="sm" onClick={handleCreateProposalTask}>
                  <ClipboardPlus className="w-3.5 h-3.5 text-[#2563EB]" />
                  Follow-up Task
                </Button>
              )}
            </div>
            <button
              type="button"
              onClick={() => setShowScheduleTable((v) => !v)}
              className="inline-flex items-center gap-1 text-[11px] font-medium text-[#12A89D] hover:underline cursor-pointer"
            >
              <TableProperties className="w-3.5 h-3.5" />
              {showScheduleTable ? 'Hide Yearly Table' : 'Show Yearly Table'}
            </button>
          </div>

          {showScheduleTable && (
            <div className="overflow-x-auto max-h-56 border border-slate-200 dark:border-slate-800 rounded-lg">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="sticky top-0 bg-slate-50 dark:bg-[#0F1929] border-b border-slate-200 dark:border-slate-800 text-[11px] text-slate-500">
                  <tr>
                    <th className="py-2 px-2.5">Year</th>
                    <th className="py-2 px-2.5 text-right">Monthly SIP</th>
                    <th className="py-2 px-2.5 text-right">Total Put In</th>
                    <th className="py-2 px-2.5 text-right">Possible Value*</th>
                    <th className="py-2 px-2.5 text-right">Growth*</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono-num">
                  {simulation.chartData
                    .filter((r) => r.yearNum > 0)
                    .map((r) => (
                      <tr key={r.yearNum} className="hover:bg-slate-50 dark:hover:bg-[#1A2B44]/40">
                        <td className="py-1.5 px-2.5 font-sans font-medium text-[#14243A] dark:text-white">{r.year}</td>
                        <td className="py-1.5 px-2.5 text-right">{formatINR(r.monthlySip)}</td>
                        <td className="py-1.5 px-2.5 text-right">{formatINR(r.invested)}</td>
                        <td className="py-1.5 px-2.5 text-right font-semibold text-[#14243A] dark:text-white">{formatINR(r.projectedValue)}</td>
                        <td className="py-1.5 px-2.5 text-right text-[#16A34A] dark:text-emerald-400">{formatINR(r.wealthGain)}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>

      {/* Saved Proposals History: works for BOTH Leads AND Clients */}
      {relatedType === 'Lead' && selectedLead ? (
        <Card className="p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold font-display text-[#14243A] dark:text-white">
              Saved SIP Proposals on Lead — {selectedLead.fullName} ({selectedLead.savedSipProposals?.length || 0})
            </h3>
            <span className="text-[11px] text-slate-500">Transfers automatically when converted to Client</span>
          </div>
          {!selectedLead.savedSipProposals || selectedLead.savedSipProposals.length === 0 ? (
            <p className="text-xs text-slate-500">No saved proposals on this lead yet. Click <strong>Save on Lead</strong> above to store this plan.</p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {selectedLead.savedSipProposals.map((p) => (
                <div key={p.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-semibold text-[#14243A] dark:text-white">{p.title}</div>
                    <div className="text-[11px] text-slate-500 font-mono-num">
                      {formatINR(p.monthlyBudget)}/mo · {p.durationYears}Y · Risk: {p.riskCategory} · {formatDateTimeIN(p.updatedAt)}
                    </div>
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setGoalName(p.title);
                      setMonthlySip(String(p.monthlyBudget));
                      setLumpsum(String(p.lumpsum));
                      setStepUpPct(String(p.stepUpPct));
                      setHorizonYears(String(p.durationYears));
                      setTargetCorpus(String(p.targetCorpus));
                      applyRiskCategory(p.riskCategory);
                      toast.info(`Loaded "${p.title}" into planner.`);
                    }}
                  >
                    Load Plan
                  </Button>
                </div>
              ))}
            </div>
          )}
        </Card>
      ) : (
        <SavedSipProposalsPanel
          client={selectedClient}
          title={goalName}
          objective={goalCategory}
          lumpsum={Math.max(0, Number(lumpsum) || 0)}
          monthlyBudget={Math.max(0, Number(monthlySip) || 0)}
          stepUpPct={Math.max(0, Number(stepUpPct) || 0)}
          durationYears={simulation.years}
          targetCorpus={simulation.target}
          preferredProducts={selectedProduct ? [selectedProduct.name] : []}
          goalIds={[]}
          onLoadProposal={(p) => {
            setGoalName(p.title);
            if (GOAL_CATEGORIES.includes(p.objective as GoalCategory)) {
              setGoalCategory(p.objective as GoalCategory);
            }
            setLumpsum(String(p.lumpsum));
            setMonthlySip(String(p.monthlyBudget));
            setStepUpPct(String(p.stepUpPct));
            setHorizonYears(String(p.durationYears));
            setTargetCorpus(String(p.targetCorpus));
            if (p.riskCategory === 'Conservative' || p.riskCategory === 'Moderate' || p.riskCategory === 'Aggressive') {
              applyRiskCategory(p.riskCategory);
            }
          }}
        />
      )}
    </div>
  );
}
