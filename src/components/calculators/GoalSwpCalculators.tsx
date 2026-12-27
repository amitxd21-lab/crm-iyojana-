import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
} from 'recharts';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardPlus,
  FileDown,
  Target,
} from 'lucide-react';
import { toast } from 'sonner';
import { useCRM } from '@/src/context/CRMContext';
import { GoalCategory, Priority } from '@/src/types/crm';
import {
  Button,
  Card,
  FieldLabel,
  Input,
  NativeSelect,
} from '@/src/components/ui/primitives';
import { formatINR, formatINRCompact, getTodayISO_IST } from '@/src/lib/formatters';
import { calculateStandardSipOrLumpsum } from '@/src/lib/standardSip';
import { downloadSipProposalPdf } from '@/src/lib/sipProposalPdf';
import { buildSipProposalScenarios } from '@/src/lib/sipProposalEngine';
import { cn } from '@/src/lib/utils';

export function StandardSipCalculatorPanel() {
  const navigate = useNavigate();
  const [mode, setMode] = useState<'sip' | 'lumpsum'>('sip');
  const [clientName, setClientName] = useState<string>('');
  const [monthlyAmount, setMonthlyAmount] = useState<string>('10000');
  const [lumpsumAmount, setLumpsumAmount] = useState<string>('100000');
  const [expectedReturnPct, setExpectedReturnPct] = useState<string>('12');
  const [tenureYears, setTenureYears] = useState<string>('10');
  const [showStepUp, setShowStepUp] = useState<boolean>(false);
  const [stepUpPct, setStepUpPct] = useState<string>('0');
  const [showBreakdown, setShowBreakdown] = useState<boolean>(false);

  const amountVal = mode === 'sip' ? Number(monthlyAmount) || 0 : Number(lumpsumAmount) || 0;
  const returnVal = Number(expectedReturnPct) || 0;
  const yearsVal = Number(tenureYears) || 1;
  const stepUpVal = mode === 'sip' && showStepUp ? Number(stepUpPct) || 0 : 0;

  const result = useMemo(
    () =>
      calculateStandardSipOrLumpsum({
        mode,
        amount: amountVal,
        annualReturnPct: returnVal,
        years: yearsVal,
        stepUpPct: stepUpVal,
      }),
    [mode, amountVal, returnVal, yearsVal, stepUpVal]
  );

  const donutData = useMemo(
    () =>
      [
        { name: 'Invested Amount', value: result.investedAmount, color: '#EEF2F7' },
        { name: 'Est. Returns', value: result.estimatedReturns, color: '#12A89D' },
      ].filter((d) => d.value > 0),
    [result.investedAmount, result.estimatedReturns]
  );

  return (
    <Card className="p-6 lg:p-8 space-y-6">
      {/* Mode Switch: SIP | Lumpsum */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 rounded-full bg-[#EEF2F7] dark:bg-[#0F1929] border border-slate-200/70 dark:border-slate-800">
          <button
            type="button"
            onClick={() => setMode('sip')}
            className={cn(
              'px-5 py-1.5 rounded-full text-xs font-semibold transition-colors cursor-pointer',
              mode === 'sip'
                ? 'bg-[#12A89D] text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-300 hover:text-[#14243A] dark:hover:text-white'
            )}
          >
            SIP
          </button>
          <button
            type="button"
            onClick={() => setMode('lumpsum')}
            className={cn(
              'px-5 py-1.5 rounded-full text-xs font-semibold transition-colors cursor-pointer',
              mode === 'lumpsum'
                ? 'bg-[#12A89D] text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-300 hover:text-[#14243A] dark:hover:text-white'
            )}
          >
            Lumpsum
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Input
            value={clientName}
            onChange={(e) => setClientName(e.target.value)}
            placeholder="Client name (for PDF)"
            className="h-8 w-44 text-xs"
          />
          <Button
            variant="accent"
            size="sm"
            className="h-8 text-xs"
            onClick={() => {
              const name = clientName.trim() || 'Valued Client';
              const lumpsumAmt = mode === 'lumpsum' ? amountVal : 0;
              const monthlyAmt = mode === 'sip' ? amountVal : 0;
              const rows = result.rows.map((r) => ({
                year: `Yr ${r.year}`,
                yearNum: r.year,
                monthlySip:
                  mode === 'sip'
                    ? Math.round(monthlyAmt * Math.pow(1 + stepUpVal / 100, r.year - 1))
                    : 0,
                annualContribution:
                  mode === 'sip'
                    ? Math.round(monthlyAmt * 12 * Math.pow(1 + stepUpVal / 100, r.year - 1))
                    : r.year === 1
                    ? Math.round(lumpsumAmt)
                    : 0,
                invested: r.invested,
                projectedValue: r.totalValue,
                wealthGain: r.returns,
              }));
              const scenarios = buildSipProposalScenarios(
                {
                  lumpsum: lumpsumAmt,
                  monthlyBudget: monthlyAmt,
                  stepUpPct: stepUpVal,
                  durationYears: Math.max(1, Math.round(yearsVal)),
                  targetCorpus: 0,
                },
                returnVal >= 12 ? 'Aggressive' : returnVal <= 8.5 ? 'Conservative' : 'Moderate'
              );
              downloadSipProposalPdf({
                recordType: 'Client',
                recordId: 'QUICK',
                recipientName: name,
                segment: 'Retail',
                goalName: mode === 'sip' ? 'Wealth Creation SIP Plan' : 'One-Time Lumpsum Plan',
                goalCategory: 'Wealth Creation',
                productName: mode === 'sip' ? 'Diversified Mutual Fund SIP' : 'Diversified Mutual Fund (Lumpsum)',
                productCategory: mode === 'sip' ? 'SIP' : 'Mutual Funds',
                riskProfile: returnVal >= 12 ? 'Aggressive' : returnVal <= 8.5 ? 'Conservative' : 'Moderate',
                lumpsum: lumpsumAmt,
                monthlySip: monthlyAmt,
                stepUpPct: stepUpVal,
                horizonYears: Math.max(1, Math.round(yearsVal)),
                expectedCagrPct: returnVal,
                targetCorpus: 0,
                finalInvested: result.investedAmount,
                finalValue: result.totalValue,
                wealthGain: result.estimatedReturns,
                gapOrSurplus: 0,
                targetAchievedPct: 100,
                requiredFlatSip: 0,
                scenarios,
                rows,
              });
              toast.success(`Downloaded SIP Proposal PDF for ${name}.`);
            }}
          >
            <FileDown className="w-3.5 h-3.5" />
            Download PDF
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              const qs = new URLSearchParams({
                mode: 'quick',
                name: clientName.trim(),
                amount: mode === 'sip' ? String(amountVal) : '0',
                lumpsum: mode === 'lumpsum' ? String(amountVal) : '0',
                years: String(Math.max(1, Math.round(yearsVal))),
                rate: String(returnVal),
                stepUp: String(stepUpVal),
              });
              navigate(`/planner?${qs.toString()}`);
            }}
            className="h-8 text-xs"
          >
            Risk Profile &amp; Save
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left: Clean standard sliders */}
        <div className="lg:col-span-7 space-y-6">
          {mode === 'sip' ? (
            <SliderInputRow
              label="Monthly investment"
              value={Number(monthlyAmount) || 0}
              onChange={setMonthlyAmount}
              min={500}
              max={500000}
              step={500}
              prefix="₹"
              helperText={`${formatINR(Number(monthlyAmount) || 0)} per month`}
            />
          ) : (
            <SliderInputRow
              label="Total investment"
              value={Number(lumpsumAmount) || 0}
              onChange={setLumpsumAmount}
              min={5000}
              max={10000000}
              step={5000}
              prefix="₹"
              helperText={formatINRCompact(Number(lumpsumAmount) || 0)}
            />
          )}

          <SliderInputRow
            label="Expected return rate (p.a)"
            value={returnVal}
            onChange={setExpectedReturnPct}
            min={1}
            max={30}
            step={0.5}
            suffix="%"
          />

          <SliderInputRow
            label="Time period"
            value={yearsVal}
            onChange={setTenureYears}
            min={1}
            max={40}
            step={1}
            suffix="Yr"
          />

          {/* Optional extra Step-Up dropdown (closed by default) */}
          {mode === 'sip' && (
            <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setShowStepUp((v) => !v)}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-[#12A89D] cursor-pointer"
              >
                {showStepUp ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                <span>Optional: Annual Step-Up SIP {stepUpVal > 0 ? `(${stepUpVal}% / yr)` : ''}</span>
              </button>
              {showStepUp && (
                <div className="mt-4">
                  <SliderInputRow
                    label="Annual step-up (%)"
                    value={Number(stepUpPct) || 0}
                    onChange={setStepUpPct}
                    min={0}
                    max={25}
                    step={1}
                    suffix="%"
                    helperText="Increase monthly SIP every year by this percentage."
                  />
                </div>
              )}
            </div>
          )}

          {/* Classic 3 Summary Rows */}
          <div className="divide-y divide-slate-100 dark:divide-slate-800 text-sm pt-2 border-t border-slate-100 dark:border-slate-800">
            <div className="py-3 flex items-center justify-between">
              <span className="text-slate-500 dark:text-slate-400">Invested amount</span>
              <span className="font-mono-num font-semibold text-[#14243A] dark:text-white">
                {formatINR(result.investedAmount)}
              </span>
            </div>
            <div className="py-3 flex items-center justify-between">
              <span className="text-slate-500 dark:text-slate-400">Est. returns</span>
              <span className="font-mono-num font-semibold text-[#12A89D]">
                {formatINR(result.estimatedReturns)}
              </span>
            </div>
            <div className="py-3 flex items-center justify-between">
              <span className="font-semibold text-[#14243A] dark:text-white">Total value</span>
              <span className="font-mono-num text-lg font-bold text-[#14243A] dark:text-white">
                {formatINR(result.totalValue)}
              </span>
            </div>
          </div>
        </div>

        {/* Right: Clean standard Donut Chart */}
        <div className="lg:col-span-5 flex flex-col items-center justify-center space-y-4">
          <div className="flex items-center justify-center gap-6 text-xs text-slate-600 dark:text-slate-300">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-xs bg-[#CBD5E1] dark:bg-slate-600" />
              <span>Invested amount</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-xs bg-[#12A89D]" />
              <span>Est. returns</span>
            </span>
          </div>

          <div className="w-full h-64">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={donutData.map((d) => ({
                    ...d,
                    color: d.name === 'Invested Amount' ? '#CBD5E1' : '#12A89D',
                  }))}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  innerRadius={70}
                  outerRadius={104}
                  paddingAngle={1}
                  strokeWidth={0}
                >
                  {donutData.map((entry, idx) => (
                    <Cell
                      key={idx}
                      fill={entry.name === 'Invested Amount' ? '#CBD5E1' : '#12A89D'}
                    />
                  ))}
                </Pie>
                <Tooltip content={<DonutTooltip />} />
              </PieChart>
            </ResponsiveContainer>
          </div>

          <p className="text-[11px] text-slate-400 text-center max-w-xs">
            Illustrative returns based on standard monthly compounding. Mutual fund investments are subject to market risks.
          </p>
        </div>
      </div>

      {/* Collapsible Year-by-Year Table */}
      <div className="pt-3 border-t border-slate-100 dark:border-slate-800">
        <button
          type="button"
          onClick={() => setShowBreakdown((v) => !v)}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-[#12A89D] cursor-pointer"
        >
          {showBreakdown ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          <span>{showBreakdown ? 'Hide' : 'Show'} Year-by-Year Growth Table</span>
        </button>

        {showBreakdown && (
          <div className="mt-3 overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 dark:bg-[#0F1929] border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-500">
                  <th className="py-2 px-3">Year</th>
                  <th className="py-2 px-3 text-right">Invested Amount</th>
                  <th className="py-2 px-3 text-right">Est. Returns</th>
                  <th className="py-2 px-3 text-right">Total Value</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono-num">
                {result.rows.map((r) => (
                  <tr key={r.year} className="hover:bg-slate-50/70 dark:hover:bg-[#1A2B44]/40">
                    <td className="py-2 px-3 text-slate-600 dark:text-slate-300">Year {r.year}</td>
                    <td className="py-2 px-3 text-right">{formatINR(r.invested)}</td>
                    <td className="py-2 px-3 text-right text-[#12A89D]">{formatINR(r.returns)}</td>
                    <td className="py-2 px-3 text-right font-semibold text-[#14243A] dark:text-white">
                      {formatINR(r.totalValue)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </Card>
  );
}

interface GoalPreset {
  id: string;
  label: string;
  category: GoalCategory;
  defaultCostToday: number;
  defaultYears: number;
  defaultInflation: number;
  defaultReturn: number;
}

const GOAL_PRESETS: GoalPreset[] = [
  {
    id: 'house',
    label: 'Buying a House',
    category: 'House Purchase',
    defaultCostToday: 10000000,
    defaultYears: 8,
    defaultInflation: 6,
    defaultReturn: 12,
  },
  {
    id: 'car',
    label: 'Buying a Car',
    category: 'Car Purchase',
    defaultCostToday: 1500000,
    defaultYears: 4,
    defaultInflation: 5,
    defaultReturn: 10.5,
  },
  {
    id: 'education',
    label: "Child's Education",
    category: "Children's Education",
    defaultCostToday: 3000000,
    defaultYears: 12,
    defaultInflation: 8,
    defaultReturn: 12,
  },
  {
    id: 'marriage',
    label: "Child's Marriage",
    category: "Children's Marriage",
    defaultCostToday: 4000000,
    defaultYears: 15,
    defaultInflation: 7,
    defaultReturn: 12,
  },
  {
    id: 'vacation',
    label: 'Vacation',
    category: 'Other',
    defaultCostToday: 600000,
    defaultYears: 2,
    defaultInflation: 6,
    defaultReturn: 9.5,
  },
  {
    id: 'retirement',
    label: 'Retirement Planning',
    category: 'Retirement Planning',
    defaultCostToday: 25000000,
    defaultYears: 18,
    defaultInflation: 6,
    defaultReturn: 12,
  },
  {
    id: 'emergency',
    label: 'Emergency Fund',
    category: 'Emergency Fund',
    defaultCostToday: 1000000,
    defaultYears: 2,
    defaultInflation: 5,
    defaultReturn: 7.5,
  },
  {
    id: 'wealth',
    label: 'Wealth Creation',
    category: 'Wealth Creation',
    defaultCostToday: 10000000,
    defaultYears: 10,
    defaultInflation: 6,
    defaultReturn: 13,
  },
];

function DonutTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: Array<{ name?: string; value?: number }>;
}) {
  if (!active || !payload || payload.length === 0) return null;
  const item = payload[0];
  return (
    <div className="rounded-lg bg-white dark:bg-[#121E31] border border-slate-200 dark:border-slate-700 px-3 py-2 shadow-md text-xs">
      <div className="text-slate-500 dark:text-slate-400">{item.name}</div>
      <div className="font-mono-num font-semibold text-[#14243A] dark:text-white mt-0.5">
        {formatINR(Number(item.value ?? 0))}
      </div>
    </div>
  );
}

function SliderInputRow({
  label,
  value,
  onChange,
  min,
  max,
  step,
  prefix,
  suffix,
  helperText,
}: {
  label: string;
  value: number;
  onChange: (next: string) => void;
  min: number;
  max: number;
  step: number;
  prefix?: string;
  suffix?: string;
  helperText?: string;
}) {
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-3">
        <label className="text-xs font-medium text-slate-700 dark:text-slate-200">
          {label}
        </label>
        <div className="flex items-center rounded-lg border border-slate-200 dark:border-slate-700 bg-[#F6F8FC] dark:bg-[#0B1320] px-2.5 h-8 focus-within:border-[#12A89D] focus-within:ring-2 focus-within:ring-[#12A89D]/20">
          {prefix && <span className="text-xs text-slate-400 mr-1 font-mono-num">{prefix}</span>}
          <input
            type="number"
            min={min}
            max={max}
            step={step}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            className="w-28 bg-transparent text-right text-xs font-semibold font-mono-num text-[#14243A] dark:text-white focus:outline-none"
          />
          {suffix && <span className="text-xs text-slate-400 ml-1">{suffix}</span>}
        </div>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={Math.min(max, Math.max(min, value))}
        onChange={(e) => onChange(e.target.value)}
        className="w-full h-1.5 rounded-lg appearance-none cursor-pointer bg-slate-200 dark:bg-slate-800 accent-[#12A89D]"
      />
      {helperText && (
        <div className="text-[11px] text-slate-400 font-mono-num">{helperText}</div>
      )}
    </div>
  );
}

export function GoalSettingCalculatorPanel() {
  const { state, addGoal, addTask } = useCRM();
  const navigate = useNavigate();
  const today = getTodayISO_IST();

  const [selectedPresetId, setSelectedPresetId] = useState<string>('house');
  const [costToday, setCostToday] = useState<string>('10000000');
  const [currentSavings, setCurrentSavings] = useState<string>('2000000');
  const [years, setYears] = useState<string>('8');
  const [expectedReturnPct, setExpectedReturnPct] = useState<string>('12');
  const [inflationPct, setInflationPct] = useState<string>('6');
  const [linkedType, setLinkedType] = useState<'Client' | 'Lead'>('Client');
  const [linkedId, setLinkedId] = useState<string>(state.clients[0]?.id || '');

  const activePreset = useMemo(
    () => GOAL_PRESETS.find((g) => g.id === selectedPresetId) || GOAL_PRESETS[0],
    [selectedPresetId]
  );

  const handleSelectGoalPreset = (presetId: string) => {
    setSelectedPresetId(presetId);
    const preset = GOAL_PRESETS.find((g) => g.id === presetId);
    if (preset) {
      setCostToday(String(preset.defaultCostToday));
      setYears(String(preset.defaultYears));
      setInflationPct(String(preset.defaultInflation));
      setExpectedReturnPct(String(preset.defaultReturn));
    }
  };

  const calc = useMemo(() => {
    const todayCost = Math.max(0, Number(costToday) || 0);
    const savings = Math.max(0, Number(currentSavings) || 0);
    const nYears = Math.max(1, Math.min(40, Math.round(Number(years) || 1)));
    const inf = Math.max(0, Math.min(15, Number(inflationPct) || 0)) / 100;
    const ret = Math.max(1, Math.min(25, Number(expectedReturnPct) || 12)) / 100;

    // 1. Shortfall as of today
    const shortfallToday = Math.max(0, todayCost - savings);

    // 2. Inflation-adjusted future goal value in N years
    const futureGoalCost = Math.round(todayCost * Math.pow(1 + inf, nYears));

    // 3. Future value of existing savings
    const futureSavingsValue = Math.round(savings * Math.pow(1 + ret, nYears));

    // 4. Net shortfall to accumulate via monthly SIP
    const futureShortfall = Math.max(0, futureGoalCost - futureSavingsValue);

    const months = nYears * 12;
    const monthlyRate = ret / 12;
    const annuityFactor =
      monthlyRate > 0
        ? ((Math.pow(1 + monthlyRate, months) - 1) / monthlyRate) * (1 + monthlyRate)
        : months;

    const requiredMonthlySip =
      futureShortfall > 0 && annuityFactor > 0 ? Math.ceil(futureShortfall / annuityFactor) : 0;

    const totalSipInvested = requiredMonthlySip * months;
    const totalOutlay = savings + totalSipInvested;
    const estimatedReturns = Math.max(0, futureGoalCost - totalOutlay);

    const donutData = [
      { name: 'Monthly SIP Outlay', value: totalSipInvested, color: '#14243A' },
      ...(savings > 0 ? [{ name: 'Current Savings', value: savings, color: '#2563EB' }] : []),
      { name: 'Estimated Returns', value: estimatedReturns, color: '#12A89D' },
    ].filter((d) => d.value > 0);

    return {
      todayCost,
      savings,
      nYears,
      shortfallToday,
      futureGoalCost,
      futureShortfall,
      requiredMonthlySip,
      totalSipInvested,
      totalOutlay,
      estimatedReturns,
      donutData,
    };
  }, [costToday, currentSavings, years, inflationPct, expectedReturnPct]);

  const entityName = useMemo(() => {
    if (linkedType === 'Client') {
      return state.clients.find((c) => c.id === linkedId)?.fullName || 'Client';
    }
    return state.leads.find((l) => l.id === linkedId)?.fullName || 'Lead';
  }, [linkedType, linkedId, state.clients, state.leads]);

  const entityOwnerId = useMemo(() => {
    if (linkedType === 'Client') {
      return state.clients.find((c) => c.id === linkedId)?.relationshipManagerId || state.employees[0]?.id || 'EMP-03';
    }
    return state.leads.find((l) => l.id === linkedId)?.leadOwnerId || state.employees[0]?.id || 'EMP-03';
  }, [linkedType, linkedId, state.clients, state.leads, state.employees]);

  const handleSaveGoal = () => {
    if (!linkedId) {
      toast.error('Select a Client or Lead to save this goal.');
      return;
    }
    const [y, m, d] = today.split('-').map(Number);
    const targetDate = new Date(Date.UTC(y + calc.nYears, m - 1, d)).toISOString().slice(0, 10);
    const fundedPct = calc.todayCost > 0 ? (calc.savings / calc.todayCost) * 100 : 100;

    const created = addGoal({
      goalName: activePreset.label,
      category: activePreset.category,
      linkedType,
      linkedId,
      targetAmount: calc.futureGoalCost,
      currentSavings: calc.savings,
      targetDate,
      priority: 'High',
      goalStatus: fundedPct >= 100 ? 'Achieved' : fundedPct >= 40 ? 'On Track' : 'At Risk',
      notes: `Goal Calculator: Today's shortfall ${formatINRCompact(calc.shortfallToday)}, ${calc.nYears}Y horizon, required SIP ${formatINR(calc.requiredMonthlySip)}/mo.`,
    });
    toast.success(`Saved goal ${created.id} for ${entityName}.`, {
      action: { label: 'View Goals', onClick: () => navigate('/goals') },
    });
  };

  const handleScheduleTask = () => {
    if (!linkedId) {
      toast.error('Select a Client or Lead first.');
      return;
    }
    const created = addTask({
      title: `Start ${formatINR(calc.requiredMonthlySip)}/mo SIP for ${activePreset.label} (${entityName})`,
      relatedType: linkedType,
      relatedId: linkedId,
      assignedToId: entityOwnerId,
      dueDate: today,
      dueTime: '11:30 AM',
      type: 'Follow-up',
      priority: 'High' as Priority,
      status: 'Pending',
      notes: `Shortfall today: ${formatINR(calc.shortfallToday)} · Horizon: ${calc.nYears} yrs · Target corpus: ${formatINRCompact(calc.futureGoalCost)}.`,
    });
    toast.success(`Scheduled follow-up task ${created.id}.`, {
      action: { label: 'Open Queue', onClick: () => navigate('/tasks') },
    });
  };

  return (
    <Card className="p-6 lg:p-8">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left: Clean Finology-style Inputs & Sliders */}
        <div className="lg:col-span-7 space-y-5">
          <div>
            <FieldLabel required>Select Financial Goal</FieldLabel>
            <NativeSelect
              value={selectedPresetId}
              onChange={(e) => handleSelectGoalPreset(e.target.value)}
            >
              {GOAL_PRESETS.map((preset) => (
                <option key={preset.id} value={preset.id}>
                  {preset.label}
                </option>
              ))}
            </NativeSelect>
          </div>

          <SliderInputRow
            label="Goal Cost (Today's Value)"
            value={Number(costToday) || 0}
            onChange={setCostToday}
            min={100000}
            max={50000000}
            step={50000}
            prefix="₹"
            helperText={formatINRCompact(Number(costToday) || 0)}
          />

          <SliderInputRow
            label="Current Earmarked Savings (Today)"
            value={Number(currentSavings) || 0}
            onChange={setCurrentSavings}
            min={0}
            max={30000000}
            step={50000}
            prefix="₹"
            helperText={`Shortfall as of today: ${formatINR(calc.shortfallToday)}`}
          />

          <SliderInputRow
            label="Number of Years to Fulfill Goal"
            value={Number(years) || 1}
            onChange={setYears}
            min={1}
            max={35}
            step={1}
            suffix="Yrs"
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            <SliderInputRow
              label="Expected Return (p.a.)"
              value={Number(expectedReturnPct) || 12}
              onChange={setExpectedReturnPct}
              min={4}
              max={22}
              step={0.5}
              suffix="%"
            />
            <SliderInputRow
              label="Expected Inflation (p.a.)"
              value={Number(inflationPct) || 0}
              onChange={setInflationPct}
              min={0}
              max={12}
              step={0.5}
              suffix="%"
            />
          </div>

          {/* Optional CRM Link Row */}
          <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-end gap-2.5">
            <div className="w-28">
              <FieldLabel>Link To</FieldLabel>
              <NativeSelect
                value={linkedType}
                onChange={(e) => {
                  const t = e.target.value as 'Client' | 'Lead';
                  setLinkedType(t);
                  setLinkedId(t === 'Client' ? state.clients[0]?.id || '' : state.leads[0]?.id || '');
                }}
              >
                <option value="Client">Client</option>
                <option value="Lead">Lead</option>
              </NativeSelect>
            </div>
            <div className="flex-1 min-w-[180px]">
              <FieldLabel>{linkedType} Record</FieldLabel>
              <NativeSelect value={linkedId} onChange={(e) => setLinkedId(e.target.value)}>
                {linkedType === 'Client'
                  ? state.clients.map((c) => (
                      <option key={c.id} value={c.id}>{c.fullName} ({c.id})</option>
                    ))
                  : state.leads.map((l) => (
                      <option key={l.id} value={l.id}>{l.fullName} ({l.id})</option>
                    ))}
              </NativeSelect>
            </div>
            <Button variant="accent" size="sm" onClick={handleSaveGoal} className="h-9">
              <Target className="w-3.5 h-3.5" />
              Save Goal
            </Button>
            <Button variant="outline" size="sm" onClick={handleScheduleTask} className="h-9">
              <ClipboardPlus className="w-3.5 h-3.5 text-[#2563EB]" />
              Add Task
            </Button>
          </div>
        </div>

        {/* Right: Clean Finology-style Output & Donut Chart */}
        <div className="lg:col-span-5 lg:border-l lg:border-slate-100 dark:lg:border-slate-800 lg:pl-8 flex flex-col items-center text-center space-y-5">
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Monthly Investment Needed
            </div>
            <div className="text-3xl font-bold font-mono-num text-[#12A89D] mt-1">
              {formatINR(calc.requiredMonthlySip)}
              <span className="text-sm font-normal text-slate-400"> / mo</span>
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              To reach <strong className="font-mono-num text-[#14243A] dark:text-white">{formatINRCompact(calc.futureGoalCost)}</strong> in {calc.nYears} years
            </div>
          </div>

          <div className="w-full h-52">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={calc.donutData}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  innerRadius={56}
                  outerRadius={82}
                  paddingAngle={2}
                >
                  {calc.donutData.map((entry, idx) => (
                    <Cell key={idx} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip content={<DonutTooltip />} />
              </PieChart>
            </ResponsiveContainer>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-4 text-[11px] text-slate-600 dark:text-slate-300">
            {calc.donutData.map((d) => (
              <span key={d.name} className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs" style={{ backgroundColor: d.color }} />
                <span>{d.name}</span>
              </span>
            ))}
          </div>

          <div className="w-full divide-y divide-slate-100 dark:divide-slate-800 text-xs text-left pt-2 border-t border-slate-100 dark:border-slate-800">
            <div className="py-2.5 flex items-center justify-between">
              <span className="text-slate-500">Shortfall as of Today</span>
              <span
                className={cn(
                  'font-mono-num font-semibold',
                  calc.shortfallToday > 0 ? 'text-[#DC2626] dark:text-red-400' : 'text-[#16A34A]'
                )}
              >
                {formatINR(calc.shortfallToday)}
              </span>
            </div>
            <div className="py-2.5 flex items-center justify-between">
              <span className="text-slate-500">Total SIP Invested ({calc.nYears} Yrs)</span>
              <span className="font-mono-num font-semibold text-[#14243A] dark:text-white">
                {formatINR(calc.totalSipInvested)}
              </span>
            </div>
            <div className="py-2.5 flex items-center justify-between">
              <span className="text-slate-500">Estimated Wealth Gained</span>
              <span className="font-mono-num font-semibold text-[#12A89D]">
                {formatINR(calc.estimatedReturns)}
              </span>
            </div>
            <div className="py-2.5 flex items-center justify-between">
              <span className="text-slate-500">Future Goal Value ({inflationPct}% inf.)</span>
              <span className="font-mono-num font-bold text-[#14243A] dark:text-white">
                {formatINR(calc.futureGoalCost)}
              </span>
            </div>
          </div>
        </div>
      </div>
    </Card>
  );
}

export function SwpCalculatorPanel() {
  const { state, getClientPortfolioSummary, addTask } = useCRM();
  const navigate = useNavigate();
  const today = getTodayISO_IST();

  const [selectedClientId, setSelectedClientId] = useState<string>(state.clients[0]?.id || '');
  const [initialCorpus, setInitialCorpus] = useState<string>('10000000');
  const [monthlyWithdrawal, setMonthlyWithdrawal] = useState<string>('70000');
  const [annualReturnPct, setAnnualReturnPct] = useState<string>('9');
  const [tenureYears, setTenureYears] = useState<string>('15');
  const [showSchedule, setShowSchedule] = useState<boolean>(false);

  const selectedClient = useMemo(
    () => state.clients.find((c) => c.id === selectedClientId),
    [selectedClientId, state.clients]
  );

  useEffect(() => {
    if (!selectedClientId && state.clients[0]) {
      setSelectedClientId(state.clients[0].id);
    }
  }, [selectedClientId, state.clients]);

  const loadClientCorpus = () => {
    if (!selectedClient) return;
    const portfolio = getClientPortfolioSummary(selectedClient.id);
    if (portfolio.currentValue <= 0) {
      toast.info(`${selectedClient.fullName} has ₹0 recorded holdings.`);
      return;
    }
    setInitialCorpus(String(Math.round(portfolio.currentValue)));
    const suggestedSwp = Math.max(10000, Math.round((portfolio.currentValue * 0.065) / 12 / 1000) * 1000);
    setMonthlyWithdrawal(String(suggestedSwp));
    toast.success(`Loaded ${selectedClient.fullName}'s portfolio (${formatINRCompact(portfolio.currentValue)}).`);
  };

  const swp = useMemo(() => {
    const startCorpus = Math.max(0, Number(initialCorpus) || 0);
    const withdrawal = Math.max(0, Number(monthlyWithdrawal) || 0);
    const annualRet = Math.max(0, Math.min(25, Number(annualReturnPct) || 0)) / 100;
    const years = Math.max(1, Math.min(35, Math.round(Number(tenureYears) || 15)));

    const monthlyRate = annualRet / 12;
    let balance = startCorpus;
    let totalWithdrawn = 0;
    let totalReturns = 0;
    let depletedMonth: number | null = null;

    const scheduleRows: {
      year: number;
      opening: number;
      withdrawn: number;
      returnsEarned: number;
      closing: number;
    }[] = [];

    for (let yr = 1; yr <= years; yr += 1) {
      const opening = balance;
      let yrWithdrawn = 0;
      let yrReturns = 0;

      for (let m = 1; m <= 12; m += 1) {
        if (balance <= 0) break;
        const interest = balance * monthlyRate;
        balance += interest;
        yrReturns += interest;
        totalReturns += interest;

        const payout = Math.min(balance, withdrawal);
        balance -= payout;
        yrWithdrawn += payout;
        totalWithdrawn += payout;

        if (balance <= 1 && depletedMonth === null) {
          balance = 0;
          depletedMonth = (yr - 1) * 12 + m;
        }
      }

      scheduleRows.push({
        year: yr,
        opening: Math.round(opening),
        withdrawn: Math.round(yrWithdrawn),
        returnsEarned: Math.round(yrReturns),
        closing: Math.round(balance),
      });
    }

    const finalBalance = Math.round(balance);
    const safePerpetual = Math.floor(startCorpus * monthlyRate);

    const donutData = [
      { name: 'Total Withdrawn', value: Math.round(totalWithdrawn), color: '#12A89D' },
      { name: 'Final Corpus Balance', value: finalBalance, color: '#14243A' },
    ].filter((d) => d.value > 0);

    return {
      startCorpus,
      withdrawal,
      years,
      finalBalance,
      totalWithdrawn: Math.round(totalWithdrawn),
      totalReturns: Math.round(totalReturns),
      depletedMonth,
      safePerpetual,
      donutData,
      scheduleRows,
    };
  }, [initialCorpus, monthlyWithdrawal, annualReturnPct, tenureYears]);

  const longevityText = swp.depletedMonth
    ? `Corpus depletes in ${Math.floor(swp.depletedMonth / 12)} yrs ${swp.depletedMonth % 12} mos`
    : `Sustainable for full ${swp.years} years`;

  const handleScheduleSwpTask = () => {
    if (!selectedClient) {
      toast.error('Select a Client first.');
      return;
    }
    const created = addTask({
      title: `Review ${formatINR(swp.withdrawal)}/mo SWP Plan (${formatINRCompact(swp.startCorpus)}) for ${selectedClient.fullName}`,
      relatedType: 'Client',
      relatedId: selectedClient.id,
      assignedToId: selectedClient.relationshipManagerId,
      dueDate: today,
      dueTime: '04:00 PM',
      type: 'Client Review',
      priority: swp.depletedMonth ? 'High' : 'Medium',
      status: 'Pending',
      notes: `SWP ${swp.years}Y @ ${annualReturnPct}% p.a. · Total withdrawn ${formatINRCompact(swp.totalWithdrawn)} · Final balance ${formatINRCompact(swp.finalBalance)}.`,
    });
    toast.success(`Scheduled SWP review task ${created.id}.`, {
      action: { label: 'Open Queue', onClick: () => navigate('/tasks') },
    });
  };

  return (
    <div className="space-y-4">
      <Card className="p-6 lg:p-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left: Clean SWP Sliders */}
          <div className="lg:col-span-7 space-y-5">
            <SliderInputRow
              label="Total Investment Corpus"
              value={Number(initialCorpus) || 0}
              onChange={setInitialCorpus}
              min={500000}
              max={100000000}
              step={100000}
              prefix="₹"
              helperText={formatINRCompact(Number(initialCorpus) || 0)}
            />

            <SliderInputRow
              label="Withdrawal per Month (SWP)"
              value={Number(monthlyWithdrawal) || 0}
              onChange={setMonthlyWithdrawal}
              min={5000}
              max={1000000}
              step={2500}
              prefix="₹"
              helperText={`Perpetual safe withdrawal: ${formatINR(swp.safePerpetual)} / mo`}
            />

            <SliderInputRow
              label="Expected Return Rate (p.a.)"
              value={Number(annualReturnPct) || 0}
              onChange={setAnnualReturnPct}
              min={1}
              max={20}
              step={0.5}
              suffix="%"
            />

            <SliderInputRow
              label="Withdrawal Tenure"
              value={Number(tenureYears) || 1}
              onChange={setTenureYears}
              min={1}
              max={35}
              step={1}
              suffix="Yrs"
            />

            <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-end gap-2.5">
              <div className="flex-1 min-w-[200px]">
                <FieldLabel>Client Context (Optional)</FieldLabel>
                <NativeSelect
                  value={selectedClientId}
                  onChange={(e) => setSelectedClientId(e.target.value)}
                >
                  {state.clients.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.fullName} ({c.id})
                    </option>
                  ))}
                </NativeSelect>
              </div>
              <Button variant="outline" size="sm" onClick={loadClientCorpus} className="h-9">
                Load Portfolio
              </Button>
              <Button variant="accent" size="sm" onClick={handleScheduleSwpTask} className="h-9">
                <ClipboardPlus className="w-3.5 h-3.5" />
                Add Task
              </Button>
            </div>
          </div>

          {/* Right: Clean SWP Output & Donut */}
          <div className="lg:col-span-5 lg:border-l lg:border-slate-100 dark:lg:border-slate-800 lg:pl-8 flex flex-col items-center text-center space-y-5">
            <div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Final Value After {swp.years} Years
              </div>
              <div
                className={cn(
                  'text-3xl font-bold font-mono-num mt-1',
                  swp.finalBalance > 0
                    ? 'text-[#14243A] dark:text-white'
                    : 'text-[#DC2626] dark:text-red-400'
                )}
              >
                {formatINRCompact(swp.finalBalance)}
              </div>
              <div
                className={cn(
                  'text-xs font-medium mt-1 inline-flex items-center gap-1',
                  swp.depletedMonth
                    ? 'text-[#DC2626] dark:text-red-400'
                    : 'text-[#16A34A] dark:text-emerald-400'
                )}
              >
                {swp.depletedMonth ? (
                  <AlertTriangle className="w-3.5 h-3.5" />
                ) : (
                  <CheckCircle2 className="w-3.5 h-3.5" />
                )}
                <span>{longevityText}</span>
              </div>
            </div>

            <div className="w-full h-52">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={swp.donutData}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={56}
                    outerRadius={82}
                    paddingAngle={2}
                  >
                    {swp.donutData.map((entry, idx) => (
                      <Cell key={idx} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip content={<DonutTooltip />} />
                </PieChart>
              </ResponsiveContainer>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-4 text-[11px] text-slate-600 dark:text-slate-300">
              {swp.donutData.map((d) => (
                <span key={d.name} className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs" style={{ backgroundColor: d.color }} />
                  <span>{d.name}</span>
                </span>
              ))}
            </div>

            <div className="w-full divide-y divide-slate-100 dark:divide-slate-800 text-xs text-left pt-2 border-t border-slate-100 dark:border-slate-800">
              <div className="py-2.5 flex items-center justify-between">
                <span className="text-slate-500">Total Investment</span>
                <span className="font-mono-num font-semibold text-[#14243A] dark:text-white">
                  {formatINR(swp.startCorpus)}
                </span>
              </div>
              <div className="py-2.5 flex items-center justify-between">
                <span className="text-slate-500">Total Withdrawal</span>
                <span className="font-mono-num font-semibold text-[#12A89D]">
                  {formatINR(swp.totalWithdrawn)}
                </span>
              </div>
              <div className="py-2.5 flex items-center justify-between">
                <span className="text-slate-500">Total Returns Earned</span>
                <span className="font-mono-num font-semibold text-[#16A34A] dark:text-emerald-400">
                  {formatINR(swp.totalReturns)}
                </span>
              </div>
              <div className="py-2.5 flex items-center justify-between">
                <span className="text-slate-500">Final Value</span>
                <span className="font-mono-num font-bold text-[#14243A] dark:text-white">
                  {formatINR(swp.finalBalance)}
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowSchedule((prev) => !prev)}
              className="text-xs font-medium text-[#12A89D] hover:underline cursor-pointer"
            >
              {showSchedule ? 'Hide Year-by-Year Schedule' : 'View Year-by-Year Schedule'}
            </button>
          </div>
        </div>
      </Card>

      {showSchedule && (
        <Card className="overflow-hidden">
          <div className="px-5 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
            <h3 className="text-sm font-semibold font-display text-[#14243A] dark:text-white">
              Annual SWP Cashflow Schedule
            </h3>
            <span className="text-xs text-slate-500 font-mono-num">{swp.scheduleRows.length} years</span>
          </div>
          <div className="overflow-x-auto max-h-72">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-[#0F1929] text-[11px] font-semibold text-slate-500">
                  <th className="py-2.5 px-4">Year</th>
                  <th className="py-2.5 px-4 text-right">Opening Balance</th>
                  <th className="py-2.5 px-4 text-right">Returns</th>
                  <th className="py-2.5 px-4 text-right">Annual Withdrawal</th>
                  <th className="py-2.5 px-4 text-right">Closing Balance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono-num">
                {swp.scheduleRows.map((row) => (
                  <tr key={row.year} className="hover:bg-slate-50/80 dark:hover:bg-[#1A2B44]/40">
                    <td className="py-2.5 px-4 font-medium text-[#14243A] dark:text-white">Year {row.year}</td>
                    <td className="py-2.5 px-4 text-right">{formatINR(row.opening)}</td>
                    <td className="py-2.5 px-4 text-right text-[#16A34A] dark:text-emerald-400">
                      +{formatINR(row.returnsEarned)}
                    </td>
                    <td className="py-2.5 px-4 text-right text-[#12A89D]">−{formatINR(row.withdrawn)}</td>
                    <td
                      className={cn(
                        'py-2.5 px-4 text-right font-semibold',
                        row.closing === 0 ? 'text-[#DC2626] dark:text-red-400' : 'text-[#14243A] dark:text-white'
                      )}
                    >
                      {formatINR(row.closing)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}
