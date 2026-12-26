import React, { useMemo, useState } from 'react';
import {
  BarChart,
  Bar,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
} from 'recharts';
import { Plus, Pencil } from 'lucide-react';
import { toast } from 'sonner';
import { useCRM } from '@/src/context/CRMContext';
import { BusinessGoal, COMPANY_KPI_TYPES, CompanyKpiType } from '@/src/types/crm';
import {
  Button,
  Card,
  FieldLabel,
  Input,
  ModalDialog,
  NativeSelect,
  PageHeader,
  ProgressBar,
} from '@/src/components/ui/primitives';
import { formatDateIN, formatINRCompact, getTodayISO_IST } from '@/src/lib/formatters';

function formatGoalValue(val: number, unit: BusinessGoal['unit']) {
  if (unit === 'INR') return formatINRCompact(val);
  if (unit === 'Percent') return `${val}%`;
  return String(val);
}

export default function BusinessGoalsPage() {
  const { state, activeActor, getEmployeeName, addBusinessGoal, updateBusinessGoal } = useCRM();
  const isReviewer = activeActor.accessRole === 'Reviewer';
  const [selectedGoalId, setSelectedGoalId] = useState(state.businessGoals[0]?.id || 'BG-01');
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<BusinessGoal | null>(null);

  const [kpiType, setKpiType] = useState<CompanyKpiType>('New Leads');
  const [title, setTitle] = useState('');
  const [unit, setUnit] = useState<BusinessGoal['unit']>('Count');
  const [targetValue, setTargetValue] = useState('30');
  const [achievedValue, setAchievedValue] = useState('22');
  const [ownerId, setOwnerId] = useState(state.employees[0]?.id || 'EMP-03');
  const [deadline, setDeadline] = useState(getTodayISO_IST());
  const [period, setPeriod] = useState('Nov 2026');

  const selectedGoal = useMemo(
    () => state.businessGoals.find((b) => b.id === selectedGoalId) || state.businessGoals[0],
    [state.businessGoals, selectedGoalId]
  );

  const comparisonChartData = useMemo(() => {
    return state.businessGoals.map((g) => ({
      name: g.kpiType.length > 16 ? `${g.kpiType.slice(0, 16)}…` : g.kpiType,
      achievement: g.targetValue > 0 ? Math.min(125, Math.round((g.achievedValue / g.targetValue) * 100)) : 0,
    }));
  }, [state.businessGoals]);

  const openModal = (goal?: BusinessGoal) => {
    if (goal) {
      setEditing(goal);
      setKpiType(goal.kpiType);
      setTitle(goal.title);
      setUnit(goal.unit);
      setTargetValue(String(goal.targetValue));
      setAchievedValue(String(goal.achievedValue));
      setOwnerId(goal.ownerId);
      setDeadline(goal.deadline);
      setPeriod(goal.period);
    } else {
      setEditing(null);
      setKpiType('New Leads');
      setTitle('Q4 Pipeline Expansion Target');
      setUnit('Count');
      setTargetValue('40');
      setAchievedValue('12');
      setOwnerId(state.employees[0]?.id || 'EMP-03');
      setDeadline(getTodayISO_IST());
      setPeriod('Q4 2026');
    }
    setFormOpen(true);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      toast.error('Goal title is required.');
      return;
    }
    const target = Math.max(1, Number(targetValue) || 1);
    const achieved = Math.max(0, Number(achievedValue) || 0);

    if (editing) {
      updateBusinessGoal({
        ...editing,
        kpiType,
        title: title.trim(),
        unit,
        targetValue: target,
        achievedValue: achieved,
        ownerId,
        deadline,
        period,
      });
      toast.success(`Updated target for ${kpiType}.`);
    } else {
      const created = addBusinessGoal({
        kpiType,
        title: title.trim(),
        unit,
        targetValue: target,
        achievedValue: achieved,
        ownerId,
        deadline,
        period,
        weeklyProgress: [
          { week: 'Wk 1', achieved: Math.round(achieved * 0.25), target: Math.round(target * 0.25) },
          { week: 'Wk 2', achieved: Math.round(achieved * 0.5), target: Math.round(target * 0.5) },
          { week: 'Wk 3', achieved: Math.round(achieved * 0.75), target: Math.round(target * 0.75) },
          { week: 'Wk 4', achieved, target },
        ],
      });
      setSelectedGoalId(created.id);
      toast.success(`Created Company KPI Goal "${created.title}".`);
    }
    setFormOpen(false);
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Business Goals & Company KPIs"
        subtitle="Track all 11 strategic firm-wide KPIs with target editing, owner assignment, and weekly progress reports."
        actions={
          !isReviewer ? (
            <Button variant="accent" size="sm" onClick={() => openModal()}>
              <Plus className="w-3.5 h-3.5" />
              Create Business Goal
            </Button>
          ) : undefined
        }
      />

      {/* Charts Row: Overall Achievement + Weekly Progress Trajectory */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card className="p-5">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-semibold font-display">All 11 Company KPIs (% Achieved)</h2>
            <span className="text-xs text-slate-400">Target = 100%</span>
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={comparisonChartData} layout="vertical">
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" horizontal={false} />
                <XAxis type="number" domain={[0, 120]} tick={{ fontSize: 10 }} unit="%" />
                <YAxis type="category" dataKey="name" width={125} tick={{ fontSize: 10 }} />
                <Tooltip formatter={(v) => `${v}%`} />
                <Bar dataKey="achievement" name="Achievement %" fill="#12A89D" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        {selectedGoal && (
          <Card className="p-5">
            <div className="flex items-center justify-between mb-3">
              <div>
                <h2 className="text-sm font-semibold font-display">
                  Weekly Progress Report: {selectedGoal.kpiType}
                </h2>
                <p className="text-xs text-slate-500">
                  {selectedGoal.title} · Owner: {getEmployeeName(selectedGoal.ownerId)}
                </p>
              </div>
              {!isReviewer && (
                <Button variant="outline" size="sm" onClick={() => openModal(selectedGoal)}>
                  <Pencil className="w-3.5 h-3.5" />
                  Edit Target
                </Button>
              )}
            </div>
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={selectedGoal.weeklyProgress}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis dataKey="week" tick={{ fontSize: 11 }} />
                  <YAxis
                    tickFormatter={(v) =>
                      selectedGoal.unit === 'INR' ? formatINRCompact(v) : String(v)
                    }
                    tick={{ fontSize: 10 }}
                    width={58}
                  />
                  <Tooltip
                    formatter={(v) => formatGoalValue(Number(v), selectedGoal.unit)}
                  />
                  <Legend wrapperStyle={{ fontSize: '11px' }} />
                  <Line type="monotone" dataKey="achieved" name="Achieved" stroke="#12A89D" strokeWidth={2.5} />
                  <Line type="monotone" dataKey="target" name="Target Trajectory" stroke="#94A3B8" strokeDasharray="4 4" />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </Card>
        )}
      </div>

      {/* 11 Business Goal Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {state.businessGoals.map((goal) => {
          const hasTarget = goal.targetValue > 0;
          const pct = hasTarget ? Math.min(100, Math.round((goal.achievedValue / goal.targetValue) * 100)) : 0;
          const isSelected = goal.id === selectedGoal?.id;
          return (
            <Card
              key={goal.id}
              onClick={() => setSelectedGoalId(goal.id)}
              className={`p-4 space-y-3 cursor-pointer transition-colors ${
                isSelected ? 'border-[#12A89D] ring-1 ring-[#12A89D]/30' : 'hover:border-slate-300 dark:hover:border-slate-700'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-[11px] font-medium text-[#12A89D]">{goal.kpiType} · {goal.period}</div>
                  <h3 className="text-sm font-semibold text-[#14243A] dark:text-white mt-0.5">{goal.title}</h3>
                </div>
                {!isReviewer && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      openModal(goal);
                    }}
                    className="p-1.5 rounded-md text-slate-400 hover:text-[#12A89D] hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    title="Edit Target"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <div className="flex items-baseline justify-between font-mono-num">
                <span className="text-lg font-bold text-[#14243A] dark:text-white">
                  {formatGoalValue(goal.achievedValue, goal.unit)}
                </span>
                <span className="text-xs text-slate-500">
                  Target: {formatGoalValue(goal.targetValue, goal.unit)} ({hasTarget ? `${pct}%` : 'N/A'})
                </span>
              </div>

              <ProgressBar value={pct} tone={pct >= 90 ? 'green' : pct >= 70 ? 'teal' : 'amber'} />

              <div className="flex items-center justify-between text-[11px] text-slate-500 pt-1">
                <span>Owner: {getEmployeeName(goal.ownerId)}</span>
                <span className="font-mono-num">Deadline: {formatDateIN(goal.deadline)}</span>
              </div>
            </Card>
          );
        })}
      </div>

      {/* Create / Edit Goal Modal */}
      <ModalDialog
        open={formOpen}
        onOpenChange={setFormOpen}
        title={editing ? `Edit Business Goal · ${editing.kpiType}` : 'Create Company Business Goal'}
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setFormOpen(false)}>Cancel</Button>
            <Button variant="accent" size="sm" onClick={handleSave}>Save Goal</Button>
          </>
        }
      >
        <form onSubmit={handleSave} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <FieldLabel>Company KPI</FieldLabel>
            <NativeSelect value={kpiType} onChange={(e) => setKpiType(e.target.value as CompanyKpiType)}>
              {COMPANY_KPI_TYPES.map((k) => (
                <option key={k} value={k}>{k}</option>
              ))}
            </NativeSelect>
          </div>
          <div>
            <FieldLabel>Metric Unit</FieldLabel>
            <NativeSelect value={unit} onChange={(e) => setUnit(e.target.value as BusinessGoal['unit'])}>
              <option value="Count">Count</option>
              <option value="INR">INR (₹)</option>
              <option value="Percent">Percent (%)</option>
            </NativeSelect>
          </div>
          <div className="sm:col-span-2">
            <FieldLabel required>Goal Title</FieldLabel>
            <Input value={title} onChange={(e) => setTitle(e.target.value)} />
          </div>
          <div>
            <FieldLabel required>Target Value</FieldLabel>
            <Input type="number" min={1} value={targetValue} onChange={(e) => setTargetValue(e.target.value)} />
          </div>
          <div>
            <FieldLabel>Current Achieved Value</FieldLabel>
            <Input type="number" min={0} value={achievedValue} onChange={(e) => setAchievedValue(e.target.value)} />
          </div>
          <div>
            <FieldLabel>Assign Owner</FieldLabel>
            <NativeSelect value={ownerId} onChange={(e) => setOwnerId(e.target.value)}>
              {state.employees.map((emp) => (
                <option key={emp.id} value={emp.id}>{emp.name}</option>
              ))}
            </NativeSelect>
          </div>
          <div>
            <FieldLabel>Deadline</FieldLabel>
            <Input type="date" value={deadline} onChange={(e) => setDeadline(e.target.value)} />
          </div>
          <div className="sm:col-span-2">
            <FieldLabel>Period Label</FieldLabel>
            <Input value={period} onChange={(e) => setPeriod(e.target.value)} />
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
