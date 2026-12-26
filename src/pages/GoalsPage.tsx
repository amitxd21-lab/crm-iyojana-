import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus, Pencil, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { useCRM } from '@/src/context/CRMContext';
import {
  FinancialGoal,
  GOAL_CATEGORIES,
  GoalCategory,
  GoalStatus,
  Priority,
} from '@/src/types/crm';
import {
  Button,
  Card,
  EmptyState,
  FieldLabel,
  Input,
  ModalDialog,
  NativeSelect,
  PageHeader,
  ProgressBar,
  SemanticStatus,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Textarea,
} from '@/src/components/ui/primitives';
import {
  GoalSettingCalculatorPanel,
  SwpCalculatorPanel,
} from '@/src/components/calculators/GoalSwpCalculators';
import { formatDateIN, formatINR, formatINRCompact } from '@/src/lib/formatters';

export default function GoalsPage() {
  const { state, getClientName, getLeadName, addGoal, updateGoal, deleteGoal } = useCRM();
  const navigate = useNavigate();

  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [linkedTypeFilter, setLinkedTypeFilter] = useState('ALL');
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<FinancialGoal | null>(null);

  const [goalName, setGoalName] = useState('');
  const [category, setCategory] = useState<GoalCategory>('Wealth Creation');
  const [linkedType, setLinkedType] = useState<'Client' | 'Lead'>('Client');
  const [linkedId, setLinkedId] = useState(state.clients[0]?.id || '');
  const [targetAmount, setTargetAmount] = useState('');
  const [currentSavings, setCurrentSavings] = useState('');
  const [targetDate, setTargetDate] = useState('2030-03-31');
  const [priority, setPriority] = useState<Priority>('High');
  const [goalStatus, setGoalStatus] = useState<GoalStatus>('On Track');
  const [notes, setNotes] = useState('');

  const filtered = useMemo(() => {
    return state.goals.filter((g) => {
      if (categoryFilter !== 'ALL' && g.category !== categoryFilter) return false;
      if (statusFilter !== 'ALL' && g.goalStatus !== statusFilter) return false;
      if (linkedTypeFilter !== 'ALL' && g.linkedType !== linkedTypeFilter) return false;
      return true;
    });
  }, [state.goals, categoryFilter, statusFilter, linkedTypeFilter]);

  const openForm = (goal?: FinancialGoal) => {
    if (goal) {
      setEditing(goal);
      setGoalName(goal.goalName);
      setCategory(goal.category);
      setLinkedType(goal.linkedType);
      setLinkedId(goal.linkedId);
      setTargetAmount(String(goal.targetAmount));
      setCurrentSavings(String(goal.currentSavings));
      setTargetDate(goal.targetDate);
      setPriority(goal.priority);
      setGoalStatus(goal.goalStatus);
      setNotes(goal.notes || '');
    } else {
      setEditing(null);
      setGoalName('');
      setCategory('Wealth Creation');
      setLinkedType('Client');
      setLinkedId(state.clients[0]?.id || '');
      setTargetAmount('');
      setCurrentSavings('');
      setTargetDate('2030-03-31');
      setPriority('High');
      setGoalStatus('On Track');
      setNotes('');
    }
    setFormOpen(true);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!goalName.trim()) {
      toast.error('Goal Name is required.');
      return;
    }
    const payload: Omit<FinancialGoal, 'id'> = {
      goalName: goalName.trim(),
      category,
      linkedType,
      linkedId,
      targetAmount: Math.max(1, Number(targetAmount) || 0),
      currentSavings: Math.max(0, Number(currentSavings) || 0),
      targetDate,
      priority,
      goalStatus,
      notes: notes.trim(),
    };
    if (editing) {
      updateGoal({ ...editing, ...payload });
      toast.success(`Updated goal "${payload.goalName}".`);
    } else {
      addGoal(payload);
      toast.success(`Added financial goal "${payload.goalName}".`);
    }
    setFormOpen(false);
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Financial Goal Master"
        subtitle="Goal-based planning across 12 life & wealth categories linked to Leads and Clients with milestone tracking."
        actions={
          <Button variant="accent" size="sm" onClick={() => openForm()}>
            <Plus className="w-3.5 h-3.5" />
            Add Financial Goal
          </Button>
        }
      />

      <Tabs defaultValue="goals" className="space-y-4">
        <TabsList>
          <TabsTrigger value="goals">All Financial Goals ({state.goals.length})</TabsTrigger>
          <TabsTrigger value="goal-calc">Goal Setting Calculator</TabsTrigger>
          <TabsTrigger value="swp-calc">SWP Calculator</TabsTrigger>
        </TabsList>

        <TabsContent value="goals" className="space-y-4">
      {/* Filter Bar */}
      <Card className="p-4">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <NativeSelect value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)}>
            <option value="ALL">All 12 Goal Categories</option>
            {GOAL_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>{cat}</option>
            ))}
          </NativeSelect>
          <NativeSelect value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="ALL">All Goal Statuses</option>
            <option value="On Track">On Track</option>
            <option value="At Risk">At Risk</option>
            <option value="Behind">Behind</option>
            <option value="Achieved">Achieved</option>
          </NativeSelect>
          <NativeSelect value={linkedTypeFilter} onChange={(e) => setLinkedTypeFilter(e.target.value)}>
            <option value="ALL">Linked to Leads &amp; Clients</option>
            <option value="Client">Clients Only</option>
            <option value="Lead">Leads Only</option>
          </NativeSelect>
        </div>
      </Card>

      {/* Goals Grid */}
      {filtered.length === 0 ? (
        <Card className="p-6">
          <EmptyState
            title="No financial goals match your filters"
            description="Add a new goal or clear the category filter."
            actionLabel="Add Financial Goal"
            onAction={() => openForm()}
          />
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filtered.map((goal) => {
            const pct = Math.min(
              100,
              Math.round((goal.currentSavings / Math.max(1, goal.targetAmount)) * 100)
            );
            const linkedLabel =
              goal.linkedType === 'Client'
                ? getClientName(goal.linkedId)
                : getLeadName(goal.linkedId);

            return (
              <Card key={goal.id} className="p-5 flex flex-col justify-between space-y-4">
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-[11px] font-medium text-[#12A89D]">
                        {goal.id} · {goal.category}
                      </div>
                      <h2 className="text-base font-semibold text-[#14243A] dark:text-white font-display mt-0.5 truncate">
                        {goal.goalName}
                      </h2>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => openForm(goal)}
                        className="p-1.5 rounded-md text-slate-400 hover:text-[#12A89D] hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                        title="Edit Goal"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          deleteGoal(goal.id);
                          toast.success(`Deleted goal ${goal.id}.`);
                        }}
                        className="p-1.5 rounded-md text-slate-400 hover:text-[#DC2626] hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
                        title="Delete Goal"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      navigate(
                        goal.linkedType === 'Client'
                          ? `/clients/${goal.linkedId}`
                          : `/leads?highlight=${goal.linkedId}`
                      )
                    }
                    className="text-xs text-slate-500 dark:text-slate-400 hover:text-[#12A89D] mt-1 cursor-pointer text-left"
                  >
                    {goal.linkedType}: <span className="font-medium underline-offset-2 hover:underline">{linkedLabel}</span> ({goal.linkedId})
                  </button>
                </div>

                <div className="space-y-2.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-mono-num font-semibold text-[#14243A] dark:text-white">
                      {pct}% Funded
                    </span>
                    <SemanticStatus
                      label={goal.goalStatus}
                      tone={
                        goal.goalStatus === 'Achieved' || goal.goalStatus === 'On Track'
                          ? 'green'
                          : goal.goalStatus === 'At Risk'
                          ? 'amber'
                          : 'red'
                      }
                    />
                  </div>

                  <ProgressBar
                    value={pct}
                    tone={
                      goal.goalStatus === 'Achieved'
                        ? 'green'
                        : goal.goalStatus === 'Behind'
                        ? 'red'
                        : goal.goalStatus === 'At Risk'
                        ? 'amber'
                        : 'teal'
                    }
                  />

                  {/* Milestone Indicators */}
                  <div className="grid grid-cols-4 text-[10px] font-mono-num text-slate-400 pt-0.5">
                    {[25, 50, 75, 100].map((m) => (
                      <div
                        key={m}
                        className={`text-center ${
                          pct >= m ? 'text-[#12A89D] font-semibold' : ''
                        }`}
                      >
                        {m}% {pct >= m ? '✓' : ''}
                      </div>
                    ))}
                  </div>
                </div>

                <div className="pt-3 border-t border-slate-100 dark:border-slate-800 text-xs space-y-1">
                  <div className="flex items-center justify-between font-mono-num">
                    <span className="text-slate-500">Current Savings</span>
                    <span className="font-semibold">{formatINR(goal.currentSavings)}</span>
                  </div>
                  <div className="flex items-center justify-between font-mono-num">
                    <span className="text-slate-500">Target Amount</span>
                    <span className="font-semibold text-[#14243A] dark:text-white">
                      {formatINRCompact(goal.targetAmount)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-slate-500 pt-1">
                    <span className="font-mono-num">Target: {formatDateIN(goal.targetDate)}</span>
                    <span>Priority: {goal.priority}</span>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}
        </TabsContent>

        <TabsContent value="goal-calc">
          <GoalSettingCalculatorPanel />
        </TabsContent>

        <TabsContent value="swp-calc">
          <SwpCalculatorPanel />
        </TabsContent>
      </Tabs>

      {/* Add / Edit Goal Modal */}
      <ModalDialog
        open={formOpen}
        onOpenChange={setFormOpen}
        title={editing ? `Edit Financial Goal · ${editing.id}` : 'Add Demo Financial Goal'}
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setFormOpen(false)}>Cancel</Button>
            <Button variant="accent" size="sm" onClick={handleSave}>Save Goal</Button>
          </>
        }
      >
        <form onSubmit={handleSave} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="sm:col-span-2">
            <FieldLabel required>Goal Name</FieldLabel>
            <Input value={goalName} onChange={(e) => setGoalName(e.target.value)} placeholder="e.g. Retirement Corpus Age 60" />
          </div>
          <div>
            <FieldLabel>Category</FieldLabel>
            <NativeSelect value={category} onChange={(e) => setCategory(e.target.value as GoalCategory)}>
              {GOAL_CATEGORIES.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </NativeSelect>
          </div>
          <div>
            <FieldLabel>Link Entity Type</FieldLabel>
            <NativeSelect
              value={linkedType}
              onChange={(e) => {
                const t = e.target.value as 'Client' | 'Lead';
                setLinkedType(t);
                setLinkedId(
                  t === 'Client' ? state.clients[0]?.id || '' : state.leads[0]?.id || ''
                );
              }}
            >
              <option value="Client">Client</option>
              <option value="Lead">Lead</option>
            </NativeSelect>
          </div>
          <div className="sm:col-span-2">
            <FieldLabel>Linked {linkedType}</FieldLabel>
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
          <div>
            <FieldLabel required>Target Amount (₹)</FieldLabel>
            <Input type="number" min={1} value={targetAmount} onChange={(e) => setTargetAmount(e.target.value)} />
          </div>
          <div>
            <FieldLabel>Current Savings (₹)</FieldLabel>
            <Input type="number" min={0} value={currentSavings} onChange={(e) => setCurrentSavings(e.target.value)} />
          </div>
          <div>
            <FieldLabel>Target Date</FieldLabel>
            <Input type="date" value={targetDate} onChange={(e) => setTargetDate(e.target.value)} />
          </div>
          <div>
            <FieldLabel>Priority</FieldLabel>
            <NativeSelect value={priority} onChange={(e) => setPriority(e.target.value as Priority)}>
              <option value="High">High</option>
              <option value="Medium">Medium</option>
              <option value="Low">Low</option>
            </NativeSelect>
          </div>
          <div>
            <FieldLabel>Goal Status</FieldLabel>
            <NativeSelect value={goalStatus} onChange={(e) => setGoalStatus(e.target.value as GoalStatus)}>
              <option value="On Track">On Track</option>
              <option value="At Risk">At Risk</option>
              <option value="Behind">Behind</option>
              <option value="Achieved">Achieved</option>
            </NativeSelect>
          </div>
          <div className="sm:col-span-2">
            <FieldLabel>Notes</FieldLabel>
            <Textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
