import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  CheckCircle2,
  FileDown,
  Save,
  ShieldCheck,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import { useCRM } from '@/src/context/CRMContext';
import {
  AIGoalPlanRecord,
  Client,
  GOAL_CATEGORIES,
  GoalCategory,
  RISK_PROFILES,
  RiskProfile,
} from '@/src/types/crm';
import {
  Button,
  Card,
  EmptyState,
  FieldLabel,
  Input,
  NativeSelect,
  PageHeader,
  ProgressBar,
  SemanticStatus,
  Textarea,
} from '@/src/components/ui/primitives';
import { computeAIGoalPlan } from '@/src/lib/aiGoalPlanner';
import { downloadAIGoalPlanPdf } from '@/src/lib/aiGoalPlanPdf';
import { formatDateIN, formatINR, formatINRCompact, getTodayISO_IST } from '@/src/lib/formatters';
import { calculateAge } from '@/src/lib/validators';
import { cn } from '@/src/lib/utils';

export default function AIGoalPlannerPage() {
  const {
    state,
    activeActor,
    getClientPortfolioSummary,
    getEmployeeName,
    saveAiGoalPlan,
    approveAiGoalPlan,
    deleteAiGoalPlan,
  } = useCRM();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const today = getTodayISO_IST();
  const isReviewer = activeActor.accessRole === 'Reviewer';

  const activeClients = useMemo(
    () => state.clients.filter((c) => !c.isArchived),
    [state.clients]
  );

  const initialClientId = searchParams.get('clientId') || activeClients[0]?.id || '';
  const [selectedClientId, setSelectedClientId] = useState<string>(initialClientId);

  const selectedClient = useMemo(
    () => activeClients.find((c) => c.id === selectedClientId) || activeClients[0],
    [activeClients, selectedClientId]
  );

  const clientPortfolio = useMemo(
    () => (selectedClient ? getClientPortfolioSummary(selectedClient.id) : null),
    [selectedClient, getClientPortfolioSummary]
  );

  const clientGoals = useMemo(
    () =>
      selectedClient
        ? state.goals.filter((g) => g.linkedType === 'Client' && g.linkedId === selectedClient.id)
        : [],
    [state.goals, selectedClient]
  );

  const clientInvestments = useMemo(
    () =>
      selectedClient
        ? state.investments.filter(
            (i) => i.clientId === selectedClient.id && i.transactionStatus !== 'Cancelled' && i.transactionStatus !== 'Rejected'
          )
        : [],
    [state.investments, selectedClient]
  );

  const clientAge = useMemo(() => {
    if (!selectedClient?.dob) return 35;
    return calculateAge(selectedClient.dob, today) ?? 35;
  }, [selectedClient, today]);

  const dependentsCount = useMemo(
    () =>
      selectedClient
        ? selectedClient.familyMembers.filter((f) => f.financiallyDependent).length
        : 0,
    [selectedClient]
  );

  // Planner input state
  const [editingPlanId, setEditingPlanId] = useState<string | undefined>(undefined);
  const [goalName, setGoalName] = useState('Child Higher Education Corpus');
  const [goalType, setGoalType] = useState<GoalCategory>("Children's Education");
  const [linkedGoalId, setLinkedGoalId] = useState<string>('');
  const [linkedFamilyMemberId, setLinkedFamilyMemberId] = useState<string>('');
  const [durationYears, setDurationYears] = useState<number>(8);
  const [presentCost, setPresentCost] = useState<number>(2500000);
  const [inflationPct, setInflationPct] = useState<number>(7);
  const [expectedReturnPct, setExpectedReturnPct] = useState<number>(11.5);
  const [existingSavings, setExistingSavings] = useState<number>(400000);
  const [monthlyCapacity, setMonthlyCapacity] = useState<number>(25000);
  const [lumpsumAvailable, setLumpsumAvailable] = useState<number>(100000);
  const [liquidityRequirement, setLiquidityRequirement] = useState<
    AIGoalPlanRecord['liquidityRequirement']
  >('Low (3+ yrs)');
  const [riskProfile, setRiskProfile] = useState<RiskProfile>('Moderate');
  const [currentMonthlyExpenses, setCurrentMonthlyExpenses] = useState<number>(85000);
  const [postRetirementYears, setPostRetirementYears] = useState<number>(25);
  const [postRetirementReturnPct, setPostRetirementReturnPct] = useState<number>(7.5);
  const [postRetirementInflationPct, setPostRetirementInflationPct] = useState<number>(5.5);
  const [linkToFinancialGoals, setLinkToFinancialGoals] = useState<boolean>(true);
  const [advisorNotes, setAdvisorNotes] = useState<string>('');
  const [saving, setSaving] = useState(false);

  // Sync defaults when client switches
  useEffect(() => {
    if (!selectedClient) return;
    setEditingPlanId(undefined);
    setRiskProfile(selectedClient.financial?.riskProfile || 'Moderate');
    setMonthlyCapacity(selectedClient.financial?.monthlyInvestableSurplus || 25000);
    setLinkedFamilyMemberId('');
    setLinkedGoalId('');
  }, [selectedClient?.id]);

  // Live deterministic calculation (never mutated by AI narrative)
  const preview = useMemo(() => {
    const targetAge = Math.max(clientAge, Math.round(clientAge + Math.max(0, durationYears)));
    return computeAIGoalPlan(
      {
        clientId: selectedClient?.id || '',
        linkedGoalId: linkedGoalId || undefined,
        linkedFamilyMemberId: linkedFamilyMemberId || undefined,
        goalName,
        goalType,
        currentAge: clientAge,
        targetAge,
        durationYears,
        presentCost,
        inflationPct,
        expectedReturnPct,
        existingSavings,
        monthlyCapacity,
        lumpsumAvailable,
        liquidityRequirement,
        dependentsCount,
        riskProfile,
        currentMonthlyExpenses: goalType === 'Retirement Planning' ? currentMonthlyExpenses : undefined,
        postRetirementYears: goalType === 'Retirement Planning' ? postRetirementYears : undefined,
        postRetirementReturnPct: goalType === 'Retirement Planning' ? postRetirementReturnPct : undefined,
        postRetirementInflationPct: goalType === 'Retirement Planning' ? postRetirementInflationPct : undefined,
      },
      selectedClient
    );
  }, [
    selectedClient,
    linkedGoalId,
    linkedFamilyMemberId,
    goalName,
    goalType,
    clientAge,
    durationYears,
    presentCost,
    inflationPct,
    expectedReturnPct,
    existingSavings,
    monthlyCapacity,
    lumpsumAvailable,
    liquidityRequirement,
    dependentsCount,
    riskProfile,
    currentMonthlyExpenses,
    postRetirementYears,
    postRetirementReturnPct,
    postRetirementInflationPct,
  ]);

  const savedPlans = useMemo(() => {
    const all = state.aiGoalPlans || [];
    if (!selectedClient) return all;
    return [
      ...all.filter((p) => p.clientId === selectedClient.id),
      ...all.filter((p) => p.clientId !== selectedClient.id),
    ];
  }, [state.aiGoalPlans, selectedClient]);

  const handleSavePlan = async (approveImmediately = false) => {
    if (!selectedClient) return;
    if (!goalName.trim()) {
      toast.error('Please enter a Goal Name.');
      return;
    }
    setSaving(true);
    try {
      const targetAge = Math.max(clientAge, Math.round(clientAge + Math.max(0, durationYears)));
      const res = await saveAiGoalPlan({
        id: editingPlanId,
        clientId: selectedClient.id,
        linkedGoalId: linkedGoalId || undefined,
        linkedFamilyMemberId: linkedFamilyMemberId || undefined,
        goalName: goalName.trim(),
        goalType,
        currentAge: clientAge,
        targetAge,
        durationYears,
        presentCost,
        inflationPct,
        expectedReturnPct,
        existingSavings,
        monthlyCapacity,
        lumpsumAvailable,
        liquidityRequirement,
        dependentsCount,
        riskProfile,
        currentMonthlyExpenses: goalType === 'Retirement Planning' ? currentMonthlyExpenses : undefined,
        postRetirementYears: goalType === 'Retirement Planning' ? postRetirementYears : undefined,
        postRetirementReturnPct: goalType === 'Retirement Planning' ? postRetirementReturnPct : undefined,
        postRetirementInflationPct: goalType === 'Retirement Planning' ? postRetirementInflationPct : undefined,
        advisorApproved: approveImmediately,
        advisorNotes: advisorNotes.trim() || undefined,
        linkToFinancialGoals,
      });
      setEditingPlanId(res.plan.id);
      if (res.linkedGoalId) setLinkedGoalId(res.linkedGoalId);
      toast.success(
        approveImmediately
          ? `Saved & Advisor-Approved AI Goal Plan ${res.plan.id} for ${selectedClient.fullName}.`
          : `Saved AI Goal Plan ${res.plan.id} to ${selectedClient.fullName}'s profile.`
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to save AI Goal Plan.');
    } finally {
      setSaving(false);
    }
  };

  const handleExportPdf = () => {
    if (!selectedClient) return;
    const nowIso = new Date().toISOString();
    const record: AIGoalPlanRecord = {
      ...preview,
      id: editingPlanId || 'PREVIEW',
      advisorApproved: Boolean(
        editingPlanId && state.aiGoalPlans?.find((p) => p.id === editingPlanId)?.advisorApproved
      ),
      advisorNotes: advisorNotes.trim() || undefined,
      createdById: activeActor.employeeId,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    downloadAIGoalPlanPdf({
      plan: record,
      client: selectedClient,
      advisorName: getEmployeeName(selectedClient.assignments.primaryRmId),
    });
    toast.success('Exported AI Goal Plan proposal PDF.');
  };

  const loadSavedPlan = (plan: AIGoalPlanRecord) => {
    setSelectedClientId(plan.clientId);
    setEditingPlanId(plan.id);
    setGoalName(plan.goalName);
    setGoalType(plan.goalType);
    setLinkedGoalId(plan.linkedGoalId || '');
    setLinkedFamilyMemberId(plan.linkedFamilyMemberId || '');
    setDurationYears(plan.durationYears);
    setPresentCost(plan.presentCost);
    setInflationPct(plan.inflationPct);
    setExpectedReturnPct(plan.expectedReturnPct);
    setExistingSavings(plan.existingSavings);
    setMonthlyCapacity(plan.monthlyCapacity);
    setLumpsumAvailable(plan.lumpsumAvailable);
    setLiquidityRequirement(plan.liquidityRequirement);
    setRiskProfile(plan.riskProfile);
    if (plan.currentMonthlyExpenses) setCurrentMonthlyExpenses(plan.currentMonthlyExpenses);
    if (plan.postRetirementYears) setPostRetirementYears(plan.postRetirementYears);
    if (plan.postRetirementReturnPct) setPostRetirementReturnPct(plan.postRetirementReturnPct);
    if (plan.postRetirementInflationPct) setPostRetirementInflationPct(plan.postRetirementInflationPct);
    setAdvisorNotes(plan.advisorNotes || '');
    toast.info(`Loaded AI Goal Plan "${plan.goalName}" into workspace.`);
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="AI Goal-Based Financial Planner"
        subtitle="Deterministic inflation, SIP, retirement corpus, and 3-scenario projections integrated with Client Master, Financial Goals, and Suitability checks."
        actions={
          <>
            <Button variant="outline" size="sm" onClick={handleExportPdf} disabled={!selectedClient}>
              <FileDown className="w-3.5 h-3.5" />
              Export PDF
            </Button>
            {!isReviewer && selectedClient && (
              <>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => handleSavePlan(false)}
                  disabled={saving}
                >
                  <Save className="w-3.5 h-3.5" />
                  Save to Profile
                </Button>
                <Button
                  variant="accent"
                  size="sm"
                  onClick={() => handleSavePlan(true)}
                  disabled={saving}
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  Approve &amp; Save
                </Button>
              </>
            )}
          </>
        }
      />

      {/* Client Context Banner (Auto-Retrieved from Client Master — zero duplicate data entry) */}
      <Card className="p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 flex-1 min-w-[260px]">
            <div className="w-64">
              <FieldLabel>Select Client Profile</FieldLabel>
              <NativeSelect
                aria-label="Select Client Profile"
                value={selectedClient?.id || ''}
                onChange={(e) => setSelectedClientId(e.target.value)}
              >
                {activeClients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.id} — {c.fullName} ({c.segment})
                  </option>
                ))}
              </NativeSelect>
            </div>
            {selectedClient && (
              <Button
                variant="outline"
                size="sm"
                className="mt-5"
                onClick={() => navigate(`/clients/${selectedClient.id}`)}
              >
                Open Client 360°
              </Button>
            )}
          </div>
          {selectedClient && (
            <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs">
              <div>
                <span className="text-slate-500">Age / Occupation: </span>
                <strong className="font-mono-num">{clientAge} yrs</strong> ·{' '}
                <span>{selectedClient.professional?.occupationType || 'Not Recorded'}</span>
              </div>
              <div>
                <span className="text-slate-500">Annual Income: </span>
                <strong className="font-mono-num">
                  {formatINRCompact(selectedClient.financial?.annualIncome || 0)}
                </strong>
              </div>
              <div>
                <span className="text-slate-500">Existing AUM: </span>
                <strong className="font-mono-num text-[#12A89D]">
                  {formatINRCompact(clientPortfolio?.currentValue || 0)}
                </strong>
              </div>
              <div>
                <span className="text-slate-500">Dependents / Goals / Holdings: </span>
                <strong className="font-mono-num">
                  {dependentsCount} · {clientGoals.length} · {clientInvestments.length}
                </strong>
              </div>
              <div>
                <span className="text-slate-500">RM: </span>
                <strong>{getEmployeeName(selectedClient.assignments.primaryRmId)}</strong>
              </div>
            </div>
          )}
        </div>
      </Card>

      {!selectedClient ? (
        <Card className="p-8">
          <EmptyState
            title="No active clients found"
            description="Create a client in Client Master before planning goals."
            actionLabel="Open Client Master"
            onAction={() => navigate('/clients')}
          />
        </Card>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
          {/* Left Column: Goal Inputs */}
          <Card className="xl:col-span-5 p-5 space-y-4">
            <div className="flex items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
              <div>
                <h2 className="text-sm font-semibold font-display text-[#14243A] dark:text-white">
                  Goal Parameters &amp; Suitability Inputs
                </h2>
                <p className="text-[11px] text-slate-500">
                  All return assumptions are illustrative &amp; non-guaranteed.
                </p>
              </div>
              <SemanticStatus
                label={preview.goalTier}
                tone={
                  preview.goalTier === 'Extra Short Term' || preview.goalTier === 'Short Term'
                    ? 'amber'
                    : preview.goalTier === 'Retirement'
                    ? 'blue'
                    : 'green'
                }
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="sm:col-span-2">
                <FieldLabel required>Goal Name</FieldLabel>
                <Input value={goalName} onChange={(e) => setGoalName(e.target.value)} />
              </div>

              <div>
                <FieldLabel>Goal Objective</FieldLabel>
                <NativeSelect
                  value={goalType}
                  onChange={(e) => setGoalType(e.target.value as GoalCategory)}
                >
                  {GOAL_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </NativeSelect>
              </div>

              <div>
                <FieldLabel>Client Risk Profile</FieldLabel>
                <NativeSelect
                  value={riskProfile}
                  onChange={(e) => setRiskProfile(e.target.value as RiskProfile)}
                >
                  {RISK_PROFILES.map((rp) => (
                    <option key={rp} value={rp}>
                      {rp}
                    </option>
                  ))}
                </NativeSelect>
              </div>

              <div>
                <FieldLabel>Duration (Years)</FieldLabel>
                <Input
                  type="number"
                  min={0.5}
                  max={50}
                  step={0.5}
                  value={durationYears}
                  onChange={(e) => setDurationYears(Math.max(0, Number(e.target.value) || 0))}
                />
                <div className="text-[10px] text-slate-400 mt-0.5 font-mono-num">
                  Target Age: {Math.round(clientAge + durationYears)} yrs
                </div>
              </div>

              <div>
                <FieldLabel>Liquidity Requirement</FieldLabel>
                <NativeSelect
                  value={liquidityRequirement}
                  onChange={(e) =>
                    setLiquidityRequirement(e.target.value as AIGoalPlanRecord['liquidityRequirement'])
                  }
                >
                  <option value="Low (3+ yrs)">Low (3+ yrs)</option>
                  <option value="Moderate (1–3 yrs)">Moderate (1–3 yrs)</option>
                  <option value="High (Within 1 yr)">High (Within 1 yr)</option>
                </NativeSelect>
              </div>

              <div>
                <FieldLabel>Present Cost / Target Today (₹)</FieldLabel>
                <Input
                  type="number"
                  min={0}
                  step={50000}
                  value={presentCost}
                  onChange={(e) => setPresentCost(Math.max(0, Number(e.target.value) || 0))}
                />
              </div>

              <div>
                <FieldLabel>Inflation Assumption (% p.a.)</FieldLabel>
                <Input
                  type="number"
                  min={0}
                  max={20}
                  step={0.5}
                  value={inflationPct}
                  onChange={(e) => setInflationPct(Math.max(0, Number(e.target.value) || 0))}
                />
              </div>

              <div>
                <FieldLabel>Expected Return (% p.a. — Non-Guaranteed)</FieldLabel>
                <Input
                  type="number"
                  min={0}
                  max={25}
                  step={0.5}
                  value={expectedReturnPct}
                  onChange={(e) => setExpectedReturnPct(Math.max(0, Number(e.target.value) || 0))}
                />
              </div>

              <div>
                <FieldLabel>Existing Earmarked Savings (₹)</FieldLabel>
                <Input
                  type="number"
                  min={0}
                  step={25000}
                  value={existingSavings}
                  onChange={(e) => setExistingSavings(Math.max(0, Number(e.target.value) || 0))}
                />
              </div>

              <div>
                <FieldLabel>Monthly SIP Capacity (₹/mo)</FieldLabel>
                <Input
                  type="number"
                  min={0}
                  step={1000}
                  value={monthlyCapacity}
                  onChange={(e) => setMonthlyCapacity(Math.max(0, Number(e.target.value) || 0))}
                />
              </div>

              <div>
                <FieldLabel>Lumpsum Available Now (₹)</FieldLabel>
                <Input
                  type="number"
                  min={0}
                  step={25000}
                  value={lumpsumAvailable}
                  onChange={(e) => setLumpsumAvailable(Math.max(0, Number(e.target.value) || 0))}
                />
              </div>

              {selectedClient.familyMembers.length > 0 && (
                <div>
                  <FieldLabel>For Family Member (Optional)</FieldLabel>
                  <NativeSelect
                    value={linkedFamilyMemberId}
                    onChange={(e) => setLinkedFamilyMemberId(e.target.value)}
                  >
                    <option value="">Primary Client ({selectedClient.fullName})</option>
                    {selectedClient.familyMembers.map((fm) => (
                      <option key={fm.id} value={fm.id}>
                        {fm.fullName} ({fm.relationship})
                      </option>
                    ))}
                  </NativeSelect>
                </div>
              )}

              {clientGoals.length > 0 && (
                <div>
                  <FieldLabel>Link Existing Financial Goal</FieldLabel>
                  <NativeSelect
                    value={linkedGoalId}
                    onChange={(e) => setLinkedGoalId(e.target.value)}
                  >
                    <option value="">Create New Goal on Save</option>
                    {clientGoals.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.id} — {g.goalName}
                      </option>
                    ))}
                  </NativeSelect>
                </div>
              )}

              {goalType === 'Retirement Planning' && (
                <div className="sm:col-span-2 p-3 rounded-lg bg-slate-50 dark:bg-[#0F1929] border border-slate-200 dark:border-slate-800 space-y-2.5">
                  <div className="text-xs font-semibold text-[#14243A] dark:text-white">
                    Retirement Corpus Expense Modeling
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <FieldLabel>Current Monthly Expenses (₹)</FieldLabel>
                      <Input
                        type="number"
                        min={0}
                        step={5000}
                        value={currentMonthlyExpenses}
                        onChange={(e) => setCurrentMonthlyExpenses(Math.max(0, Number(e.target.value) || 0))}
                      />
                    </div>
                    <div>
                      <FieldLabel>Post-Retirement Years</FieldLabel>
                      <Input
                        type="number"
                        min={5}
                        max={45}
                        value={postRetirementYears}
                        onChange={(e) => setPostRetirementYears(Math.max(5, Number(e.target.value) || 25))}
                      />
                    </div>
                    <div>
                      <FieldLabel>Post-Ret Return (%)</FieldLabel>
                      <Input
                        type="number"
                        min={0}
                        max={15}
                        step={0.5}
                        value={postRetirementReturnPct}
                        onChange={(e) => setPostRetirementReturnPct(Math.max(0, Number(e.target.value) || 0))}
                      />
                    </div>
                    <div>
                      <FieldLabel>Post-Ret Inflation (%)</FieldLabel>
                      <Input
                        type="number"
                        min={0}
                        max={15}
                        step={0.5}
                        value={postRetirementInflationPct}
                        onChange={(e) => setPostRetirementInflationPct(Math.max(0, Number(e.target.value) || 0))}
                      />
                    </div>
                  </div>
                </div>
              )}

              <div className="sm:col-span-2">
                <FieldLabel>Advisor Remarks / Suitability Notes</FieldLabel>
                <Textarea
                  rows={2}
                  value={advisorNotes}
                  onChange={(e) => setAdvisorNotes(e.target.value)}
                  placeholder="Document client risk confirmation, asset allocation rationale, or SIP step-up agreement..."
                />
              </div>

              <label className="sm:col-span-2 inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={linkToFinancialGoals}
                  onChange={(e) => setLinkToFinancialGoals(e.target.checked)}
                  className="accent-[#12A89D]"
                />
                <span>Also create or update linked record in Financial Goals tab on Save</span>
              </label>
            </div>
          </Card>

          {/* Right Column: Deterministic Projections, 3 Scenarios & Suitability */}
          <div className="xl:col-span-7 space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <Card className="p-3.5">
                <div className="text-[11px] text-slate-500">Inflation-Adj Target</div>
                <div className="text-base font-bold font-mono-num text-[#14243A] dark:text-white mt-0.5">
                  {formatINR(preview.inflationAdjustedTarget)}
                </div>
                <div className="text-[10px] text-slate-400 font-mono-num mt-0.5">
                  {preview.durationYears} yrs @ {preview.inflationPct}% inf
                </div>
              </Card>
              <Card className="p-3.5">
                <div className="text-[11px] text-slate-500">Projected Total Value</div>
                <div className="text-base font-bold font-mono-num text-[#12A89D] mt-0.5">
                  {formatINR(preview.projectedTotalValue)}
                </div>
                <div className="text-[10px] text-slate-400 font-mono-num mt-0.5">
                  {preview.goalCompletionPct}% goal funded
                </div>
              </Card>
              <Card className="p-3.5">
                <div className="text-[11px] text-slate-500">Required Monthly SIP</div>
                <div className="text-base font-bold font-mono-num text-[#2563EB] dark:text-blue-400 mt-0.5">
                  {formatINR(preview.requiredMonthlySip)}/mo
                </div>
                <div className="text-[10px] text-slate-400 font-mono-num mt-0.5">
                  Capacity: {formatINR(preview.monthlyCapacity)}/mo
                </div>
              </Card>
              <Card className="p-3.5">
                <div className="text-[11px] text-slate-500">Projected Gap / Surplus</div>
                <div
                  className={cn(
                    'text-base font-bold font-mono-num mt-0.5',
                    preview.investmentGap > 0 ? 'text-[#D97706]' : 'text-[#16A34A]'
                  )}
                >
                  {preview.investmentGap > 0
                    ? `-${formatINR(preview.investmentGap)}`
                    : `+${formatINR(preview.projectedTotalValue - preview.inflationAdjustedTarget)}`}
                </div>
                <div className="text-[10px] text-slate-400 mt-0.5">
                  {preview.expectedReturnPct}% non-guaranteed
                </div>
              </Card>
            </div>

            <Card className="p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-semibold text-[#14243A] dark:text-white">
                    Projected Goal Funding Progress ({preview.goalCompletionPct}%)
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Educational Starting Categories (non-binding):{' '}
                    <strong className="text-[#12A89D]">
                      {preview.illustrativeCategories.join(' · ')}
                    </strong>
                  </div>
                </div>
                <span className="text-[11px] font-mono-num text-slate-500">
                  Existing FV: {formatINRCompact(preview.projectedExistingValue)} · SIP FV:{' '}
                  {formatINRCompact(preview.projectedMonthlySipValue)}
                </span>
              </div>
              <ProgressBar
                value={preview.goalCompletionPct}
                tone={
                  preview.goalCompletionPct >= 85
                    ? 'green'
                    : preview.goalCompletionPct >= 50
                    ? 'teal'
                    : 'amber'
                }
              />
            </Card>

            {/* 3-Scenario Projection Comparison */}
            <Card className="p-4 space-y-3 overflow-x-auto">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold font-display text-[#14243A] dark:text-white">
                  3-Scenario Return Modeling (Non-Guaranteed Projections)
                </h3>
                <span className="text-[11px] text-slate-400">
                  All values computed deterministically
                </span>
              </div>
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] text-slate-500">
                    <th className="py-2 pr-3">Scenario</th>
                    <th className="py-2 px-3 text-right">Return % p.a.</th>
                    <th className="py-2 px-3 text-right">Projected Corpus</th>
                    <th className="py-2 px-3 text-right">Req. Monthly SIP</th>
                    <th className="py-2 pl-3 text-right">Surplus / Shortfall</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {preview.scenarios.map((sc) => (
                    <tr key={sc.label}>
                      <td className="py-2.5 pr-3 font-semibold text-[#14243A] dark:text-white">
                        {sc.label}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-num">
                        {sc.expectedReturnPct.toFixed(1)}%
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-num font-semibold">
                        {formatINR(sc.projectedCorpus)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-num text-[#12A89D] font-semibold">
                        {formatINR(sc.requiredMonthlySip)}/mo
                      </td>
                      <td
                        className={cn(
                          'py-2.5 pl-3 text-right font-mono-num font-semibold',
                          sc.shortfallOrSurplus >= 0 ? 'text-[#16A34A]' : 'text-[#DC2626]'
                        )}
                      >
                        {formatINR(sc.shortfallOrSurplus, true)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>

            {/* AI Explanation + Suitability Checks */}
            <Card className="p-4 space-y-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#14243A] dark:text-white">
                <Sparkles className="w-4 h-4 text-[#12A89D]" />
                <span>Advisory Narrative &amp; Suitability Guardrails</span>
              </div>
              <p className="text-xs leading-relaxed text-slate-700 dark:text-slate-300 bg-slate-50 dark:bg-[#0F1929] p-3 rounded-lg border border-slate-200/80 dark:border-slate-800">
                {preview.aiExplanation}
              </p>

              {preview.suitabilityWarnings.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-[11px] font-semibold text-[#B45309] dark:text-amber-400 flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    <span>Suitability Warnings Requiring Advisor Sign-Off</span>
                  </div>
                  {preview.suitabilityWarnings.map((w, idx) => (
                    <div
                      key={idx}
                      className="text-xs px-3 py-2 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-900/50 text-amber-900 dark:text-amber-200"
                    >
                      {w}
                    </div>
                  ))}
                </div>
              )}

              <div className="text-[11px] text-slate-500">
                Compliance Disclaimer: Market-linked projections are illustrative and not guaranteed. Final scheme selection must undergo Mutual Fund Selection suitability review and advisor sign-off.
              </div>
            </Card>
          </div>
        </div>
      )}

      {/* Saved AI Goal Plans Archive */}
      <Card className="p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold font-display text-[#14243A] dark:text-white">
              Saved AI Goal Plans ({savedPlans.length})
            </h2>
            <p className="text-xs text-slate-500">
              Load any saved plan back into the calculator, record Advisor Approval, or export client proposal PDF.
            </p>
          </div>
        </div>

        {savedPlans.length === 0 ? (
          <div className="py-6 text-center text-xs text-slate-500">
            No AI Goal Plans saved yet. Configure parameters above and click &ldquo;Save to Profile&rdquo;.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] text-slate-500">
                  <th className="py-2.5 px-3">Plan ID</th>
                  <th className="py-2.5 px-3">Client &amp; Goal</th>
                  <th className="py-2.5 px-3">Horizon Tier</th>
                  <th className="py-2.5 px-3 text-right">Target Corpus</th>
                  <th className="py-2.5 px-3 text-right">Req. SIP</th>
                  <th className="py-2.5 px-3">Approval</th>
                  <th className="py-2.5 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {savedPlans.map((plan) => {
                  const c = state.clients.find((cl) => cl.id === plan.clientId);
                  return (
                    <tr key={plan.id} className="hover:bg-slate-50 dark:hover:bg-[#1A2B44]/50">
                      <td className="py-3 px-3 font-mono-num text-[#12A89D] font-semibold">
                        {plan.id}
                      </td>
                      <td className="py-3 px-3">
                        <div className="font-semibold text-[#14243A] dark:text-white">
                          {plan.goalName}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {c?.fullName || plan.clientId} · {plan.goalType}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-slate-600 dark:text-slate-300">
                        {plan.goalTier} ({plan.durationYears}y)
                      </td>
                      <td className="py-3 px-3 text-right font-mono-num font-semibold">
                        {formatINR(plan.inflationAdjustedTarget)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono-num text-[#12A89D] font-semibold">
                        {formatINR(plan.requiredMonthlySip)}/mo
                      </td>
                      <td className="py-3 px-3">
                        {plan.advisorApproved ? (
                          <span className="inline-flex items-center gap-1 text-[#16A34A] font-medium">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Approved {plan.advisorApprovedAt ? `(${formatDateIN(plan.advisorApprovedAt)})` : ''}
                          </span>
                        ) : (
                          <span className="text-amber-600 dark:text-amber-400 font-medium">
                            Pending Review
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <Button variant="outline" size="sm" onClick={() => loadSavedPlan(plan)}>
                            Load
                          </Button>
                          {!isReviewer && !plan.advisorApproved && (
                            <Button
                              variant="accent"
                              size="sm"
                              onClick={async () => {
                                await approveAiGoalPlan(plan.id);
                                toast.success(`Advisor approved ${plan.id}.`);
                              }}
                            >
                              Approve
                            </Button>
                          )}
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() =>
                              downloadAIGoalPlanPdf({
                                plan,
                                client: c || ({ id: plan.clientId, fullName: plan.clientId } as Client),
                                advisorName: getEmployeeName(c?.assignments.primaryRmId || plan.createdById),
                              })
                            }
                            title="Export Proposal PDF"
                          >
                            <FileDown className="w-3.5 h-3.5" />
                          </Button>
                          {!isReviewer && (
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={async () => {
                                await deleteAiGoalPlan(plan.id);
                                toast.success(`Deleted ${plan.id}.`);
                              }}
                              title="Delete Plan"
                              className="text-slate-400 hover:text-[#DC2626]"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
