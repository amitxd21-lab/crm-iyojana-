import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { CheckCircle2, Flame, LayoutList, Columns3, Plus, ArrowUpRight, CalendarClock, XCircle } from 'lucide-react';
import { toast } from 'sonner';
import { useCRM } from '@/src/context/CRMContext';
import { Priority, TaskItem } from '@/src/types/crm';
import {
  Button,
  Card,
  EmptyState,
  FieldLabel,
  Input,
  ModalDialog,
  NativeSelect,
  PageHeader,
  SemanticStatus,
  Textarea,
} from '@/src/components/ui/primitives';
import { formatDateIN, getTaskUrgencyMeta, getTodayISO_IST } from '@/src/lib/formatters';
import { cn } from '@/src/lib/utils';

export default function TasksPage() {
  const {
    state,
    activeActor,
    sortedTasks,
    sortedPendingTasks,
    getClientName,
    getLeadName,
    getEmployeeName,
    addTask,
    updateTask,
  } = useCRM();
  const isReviewer = activeActor.accessRole === 'Reviewer';
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const today = getTodayISO_IST();

  const [filter, setFilter] = useState<string>(searchParams.get('filter') || 'open');
  const [priorityFilter, setPriorityFilter] = useState<string>('ALL');
  const [empFilter, setEmpFilter] = useState('ALL');
  const [viewMode, setViewMode] = useState<'lanes' | 'list'>('lanes');
  const [addOpen, setAddOpen] = useState(false);
  const [rescheduleTarget, setRescheduleTarget] = useState<TaskItem | null>(null);
  const [rescheduleDate, setRescheduleDate] = useState(today);
  const [rescheduleTime, setRescheduleTime] = useState('11:00 AM');
  const [cancelTarget, setCancelTarget] = useState<TaskItem | null>(null);
  const [cancelReason, setCancelReason] = useState('');

  useEffect(() => {
    const filterParam = searchParams.get('filter');
    if (filterParam) setFilter(filterParam);
    if (searchParams.get('new') === '1') {
      if (!isReviewer) setAddOpen(true);
      searchParams.delete('new');
      setSearchParams(searchParams, { replace: true });
    }
  }, [searchParams, setSearchParams, isReviewer]);

  const [title, setTitle] = useState('');
  const [relatedType, setRelatedType] = useState<'Lead' | 'Client'>('Lead');
  const [relatedId, setRelatedId] = useState(state.leads[0]?.id || '');
  const [assignedToId, setAssignedToId] = useState(state.employees[0]?.id || 'EMP-03');
  const [dueDate, setDueDate] = useState(today);
  const [dueTime, setDueTime] = useState('11:00 AM');
  const [type, setType] = useState<TaskItem['type']>('Follow-up');
  const [priority, setPriority] = useState<Priority>('High');

  const priorityCounts = useMemo(() => {
    return {
      totalOpen: sortedPendingTasks.length,
      high: sortedPendingTasks.filter((t) => t.priority === 'High').length,
      medium: sortedPendingTasks.filter((t) => t.priority === 'Medium').length,
      low: sortedPendingTasks.filter((t) => t.priority === 'Low').length,
      overdue: sortedPendingTasks.filter((t) => t.dueDate < today || t.status === 'Overdue').length,
    };
  }, [sortedPendingTasks, today]);

  const filtered = useMemo(() => {
    // Inherits global urgency & due-date sorting directly from CRMContext.sortedTasks
    return sortedTasks.filter((t) => {
      if (empFilter !== 'ALL' && t.assignedToId !== empFilter) return false;
      if (priorityFilter !== 'ALL' && t.priority !== priorityFilter) return false;
      const isClosed = t.status === 'Completed' || t.status === 'Cancelled';
      if (filter === 'open') return !isClosed;
      if (filter === 'overdue') return !isClosed && (t.dueDate < today || t.status === 'Overdue');
      if (filter === 'today') return !isClosed && t.dueDate === today;
      if (filter === 'completed') return t.status === 'Completed';
      if (filter === 'cancelled') return t.status === 'Cancelled';
      return true;
    });
  }, [sortedTasks, filter, priorityFilter, empFilter, today]);

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      toast.error('Task title is required.');
      return;
    }
    addTask({
      title: title.trim(),
      relatedType,
      relatedId,
      assignedToId,
      dueDate,
      dueTime,
      type,
      priority,
      status: dueDate < today ? 'Overdue' : 'Pending',
    });
    setAddOpen(false);
    setTitle('');
    toast.success(`Added ${priority}-priority follow-up task.`);
  };

  const canModifyTask = (task: TaskItem) =>
    !isReviewer || task.assignedToId === activeActor.employeeId;

  const toggleComplete = (task: TaskItem) => {
    if (!canModifyTask(task)) return;
    const nextStatus = task.status === 'Completed' ? 'Pending' : 'Completed';
    updateTask({
      ...task,
      status: nextStatus,
      completionDate: nextStatus === 'Completed' ? today : undefined,
    });
    toast.success(nextStatus === 'Completed' ? 'Marked task completed.' : 'Reopened task.');
  };

  const changePriority = (task: TaskItem, nextPriority: Priority) => {
    if (!canModifyTask(task)) return;
    updateTask({ ...task, priority: nextPriority });
    toast.success(`Moved "${task.id}" to ${nextPriority} priority.`);
  };

  const handleRescheduleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!rescheduleTarget || !rescheduleDate) return;
    updateTask({
      ...rescheduleTarget,
      dueDate: rescheduleDate,
      dueTime: rescheduleTime.trim() || rescheduleTarget.dueTime,
      status: 'Rescheduled',
    });
    toast.success(`Rescheduled "${rescheduleTarget.title}" to ${formatDateIN(rescheduleDate)}.`);
    setRescheduleTarget(null);
  };

  const handleCancelSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!cancelTarget) return;
    if (!cancelReason.trim()) {
      toast.error('Please enter a cancellation reason.');
      return;
    }
    updateTask({
      ...cancelTarget,
      status: 'Cancelled',
      cancelledReason: cancelReason.trim(),
    });
    toast.success(`Cancelled task ${cancelTarget.id}.`);
    setCancelTarget(null);
    setCancelReason('');
  };

  const renderTaskCard = (task: TaskItem) => {
    const urgency = getTaskUrgencyMeta(task, today);
    const tone =
      task.status === 'Completed'
        ? 'green'
        : task.status === 'Cancelled'
        ? 'neutral'
        : urgency.isOverdue
        ? 'red'
        : 'amber';
    const entityName =
      task.relatedType === 'Client' ? getClientName(task.relatedId) : getLeadName(task.relatedId);
    const editable = canModifyTask(task);

    return (
      <div
        key={task.id}
        className="p-4 rounded-xl bg-white dark:bg-[#121E31] border border-slate-200/90 dark:border-slate-800 hover:border-[#12A89D]/60 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3"
      >
        <div className="space-y-1.5 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-xs font-mono-num text-[#12A89D] font-semibold">{task.id}</span>
            <span className="text-xs text-slate-300">·</span>
            <span
              className={cn(
                'text-xs font-semibold',
                task.priority === 'High'
                  ? 'text-[#DC2626] dark:text-red-400'
                  : task.priority === 'Medium'
                  ? 'text-[#D97706] dark:text-amber-400'
                  : 'text-slate-500'
              )}
            >
              {task.priority} Priority
            </span>
            <span className="text-xs text-slate-300">·</span>
            <SemanticStatus
              label={
                task.status === 'Cancelled'
                  ? 'Cancelled'
                  : urgency.isOverdue
                  ? 'Overdue'
                  : urgency.isDueToday
                  ? 'Due Today'
                  : task.status
              }
              tone={tone}
            />
          </div>

          <div className="text-sm font-semibold text-[#14243A] dark:text-white">{task.title}</div>

          <div className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <span>{task.type}</span>
            <span>·</span>
            <button
              type="button"
              onClick={() =>
                navigate(
                  task.relatedType === 'Client'
                    ? `/clients/${task.relatedId}`
                    : `/leads?highlight=${task.relatedId}`
                )
              }
              className="text-[#12A89D] hover:underline inline-flex items-center gap-0.5 font-medium cursor-pointer"
            >
              <span>{task.relatedType}: {entityName}</span>
              <ArrowUpRight className="w-3 h-3" />
            </button>
            <span>·</span>
            <span>Owner: {getEmployeeName(task.assignedToId)}</span>
            <span>·</span>
            <span className={cn('font-mono-num', urgency.isOverdue && 'text-[#DC2626] font-semibold')}>
              {urgency.urgencyLabel}: {formatDateIN(task.dueDate)} {task.dueTime || ''}
            </span>
          </div>
          {task.notes && (
            <p className="text-xs text-slate-500 dark:text-slate-400 pt-0.5">{task.notes}</p>
          )}
          {task.cancelledReason && (
            <p className="text-xs text-[#DC2626] dark:text-red-400 pt-0.5">
              Cancelled reason: {task.cancelledReason}
            </p>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          {editable && task.status !== 'Cancelled' && (
            <>
              <NativeSelect
                value={task.priority}
                onChange={(e) => changePriority(task, e.target.value as Priority)}
                className="h-8 w-28 text-xs"
                aria-label={`Change priority for ${task.id}`}
              >
                <option value="High">P1 · High</option>
                <option value="Medium">P2 · Medium</option>
                <option value="Low">P3 · Low</option>
              </NativeSelect>
              {task.status !== 'Completed' && (
                <>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setRescheduleTarget(task);
                      setRescheduleDate(task.dueDate);
                      setRescheduleTime(task.dueTime || '11:00 AM');
                    }}
                    title="Reschedule Task"
                  >
                    <CalendarClock className="w-3.5 h-3.5" />
                    Reschedule
                  </Button>
                  {!isReviewer && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setCancelTarget(task);
                        setCancelReason('');
                      }}
                      title="Cancel Task"
                      className="text-slate-500 hover:text-[#DC2626]"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      Cancel
                    </Button>
                  )}
                </>
              )}
              <Button
                variant={task.status === 'Completed' ? 'outline' : 'accent'}
                size="sm"
                onClick={() => toggleComplete(task)}
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                {task.status === 'Completed' ? 'Reopen' : 'Done'}
              </Button>
            </>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Tasks & Follow-ups"
        subtitle="Priority-first execution queue: High-priority and overdue client actions stay pinned at the top for immediate execution."
        actions={
          <>
            <div className="inline-flex items-center gap-1 p-1 bg-[#EEF2F7] dark:bg-[#0F1929] rounded-lg border border-slate-200/70 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setViewMode('lanes')}
                className={cn(
                  'px-2.5 py-1 rounded-md text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer',
                  viewMode === 'lanes'
                    ? 'bg-white dark:bg-[#1A2B44] text-[#14243A] dark:text-white shadow-xs'
                    : 'text-slate-500'
                )}
              >
                <Columns3 className="w-3.5 h-3.5" />
                Priority Lanes
              </button>
              <button
                type="button"
                onClick={() => setViewMode('list')}
                className={cn(
                  'px-2.5 py-1 rounded-md text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer',
                  viewMode === 'list'
                    ? 'bg-white dark:bg-[#1A2B44] text-[#14243A] dark:text-white shadow-xs'
                    : 'text-slate-500'
                )}
              >
                <LayoutList className="w-3.5 h-3.5" />
                Priority List
              </button>
            </div>
            {!isReviewer && (
              <Button variant="accent" size="sm" onClick={() => setAddOpen(true)}>
                <Plus className="w-3.5 h-3.5" />
                Add Follow-up Task
              </Button>
            )}
          </>
        }
      />

      {/* Priority Execution Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card className="p-4">
          <div className="flex items-center justify-between text-[11px] text-slate-500">
            <span>P1 · High Priority Pending</span>
            <Flame className="w-3.5 h-3.5 text-[#DC2626]" />
          </div>
          <div className="text-xl font-bold font-mono-num text-[#DC2626] dark:text-red-400 mt-1">
            {priorityCounts.high}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">Execute first</div>
        </Card>
        <Card className="p-4">
          <div className="text-[11px] text-slate-500">P2 · Medium Priority Pending</div>
          <div className="text-xl font-bold font-mono-num text-[#D97706] dark:text-amber-400 mt-1">
            {priorityCounts.medium}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">Next in queue</div>
        </Card>
        <Card className="p-4">
          <div className="text-[11px] text-slate-500">P3 · Low Priority Pending</div>
          <div className="text-xl font-bold font-mono-num text-slate-600 dark:text-slate-300 mt-1">
            {priorityCounts.low}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">Scheduled outreach</div>
        </Card>
        <Card className="p-4">
          <div className="text-[11px] text-slate-500">Overdue Actions</div>
          <div className="text-xl font-bold font-mono-num text-[#14243A] dark:text-white mt-1">
            {priorityCounts.overdue}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">Across {priorityCounts.totalOpen} open tasks</div>
        </Card>
      </div>

      {/* Filters Toolbar */}
      <Card className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-[#EEF2F7] dark:bg-[#0F1929] rounded-lg border border-slate-200/70 dark:border-slate-800">
          {[
            { id: 'open', label: 'Pending (Priority First)' },
            { id: 'overdue', label: 'Overdue' },
            { id: 'today', label: 'Due Today' },
            { id: 'completed', label: 'Completed' },
            { id: 'cancelled', label: 'Cancelled' },
            { id: 'all', label: 'All' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer transition-colors ${
                filter === tab.id
                  ? 'bg-white dark:bg-[#1A2B44] text-[#14243A] dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <NativeSelect
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value)}
            className="sm:w-40"
          >
            <option value="ALL">All Priorities</option>
            <option value="High">P1 · High Only</option>
            <option value="Medium">P2 · Medium Only</option>
            <option value="Low">P3 · Low Only</option>
          </NativeSelect>
          <NativeSelect
            value={empFilter}
            onChange={(e) => setEmpFilter(e.target.value)}
            className="sm:w-48"
          >
            <option value="ALL">All Team Members</option>
            {state.employees.map((e) => (
              <option key={e.id} value={e.id}>{e.name}</option>
            ))}
          </NativeSelect>
        </div>
      </Card>

      {/* Queue Content */}
      {filtered.length === 0 ? (
        <Card className="p-6">
          <EmptyState
            title="No tasks in this queue"
            description="Create a new follow-up task or switch views above."
            actionLabel={isReviewer ? undefined : 'Add Task'}
            onAction={isReviewer ? undefined : () => setAddOpen(true)}
          />
        </Card>
      ) : viewMode === 'lanes' && filter !== 'completed' && filter !== 'cancelled' ? (
        <div className="space-y-6">
          {(['High', 'Medium', 'Low'] as Priority[]).map((prio) => {
            const laneTasks = filtered.filter(
              (t) => t.priority === prio && t.status !== 'Completed' && t.status !== 'Cancelled'
            );
            if (laneTasks.length === 0 && priorityFilter !== 'ALL') return null;
            const heading =
              prio === 'High'
                ? 'P1 · High Priority — Execute Immediately'
                : prio === 'Medium'
                ? 'P2 · Medium Priority — Next in Queue'
                : 'P3 · Low Priority — Scheduled Outreach';
            return (
              <section key={prio} className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <h2 className="text-xs font-semibold text-[#14243A] dark:text-white font-display">
                    {heading}
                  </h2>
                  <span className="text-xs font-mono-num text-slate-500">
                    {laneTasks.length} task{laneTasks.length === 1 ? '' : 's'}
                  </span>
                </div>
                {laneTasks.length === 0 ? (
                  <Card className="p-4 text-xs text-slate-500">No pending {prio.toLowerCase()} priority tasks.</Card>
                ) : (
                  <div className="space-y-2.5">{laneTasks.map(renderTaskCard)}</div>
                )}
              </section>
            );
          })}
          {filter === 'all' && filtered.some((t) => t.status === 'Completed') && (
            <section className="space-y-2.5">
              <h2 className="text-xs font-semibold text-slate-500 font-display">Completed Tasks</h2>
              <div className="space-y-2.5">
                {filtered.filter((t) => t.status === 'Completed').map(renderTaskCard)}
              </div>
            </section>
          )}
        </div>
      ) : (
        <div className="space-y-2.5">{filtered.map(renderTaskCard)}</div>
      )}

      <ModalDialog
        open={addOpen}
        onOpenChange={setAddOpen}
        title="Add Follow-up Task"
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setAddOpen(false)}>Cancel</Button>
            <Button variant="accent" size="sm" onClick={handleCreate}>Create Task</Button>
          </>
        }
      >
        <form onSubmit={handleCreate} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="sm:col-span-2">
            <FieldLabel required>Task Title</FieldLabel>
            <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Call client for PMS mandate signature" />
          </div>
          <div>
            <FieldLabel>Task Type</FieldLabel>
            <NativeSelect value={type} onChange={(e) => setType(e.target.value as TaskItem['type'])}>
              <option value="Follow-up">Follow-up</option>
              <option value="Meeting">Meeting</option>
              <option value="KYC">KYC</option>
              <option value="Document Collection">Document Collection</option>
              <option value="Account Opening">Account Opening</option>
              <option value="Client Review">Client Review</option>
            </NativeSelect>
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
            <FieldLabel>Related Record Type</FieldLabel>
            <NativeSelect
              value={relatedType}
              onChange={(e) => {
                const rt = e.target.value as 'Lead' | 'Client';
                setRelatedType(rt);
                setRelatedId(rt === 'Client' ? state.clients[0]?.id || '' : state.leads[0]?.id || '');
              }}
            >
              <option value="Lead">Lead</option>
              <option value="Client">Client</option>
            </NativeSelect>
          </div>
          <div>
            <FieldLabel>Linked {relatedType}</FieldLabel>
            <NativeSelect value={relatedId} onChange={(e) => setRelatedId(e.target.value)}>
              {relatedType === 'Client'
                ? state.clients.map((c) => <option key={c.id} value={c.id}>{c.fullName}</option>)
                : state.leads.map((l) => <option key={l.id} value={l.id}>{l.fullName}</option>)}
            </NativeSelect>
          </div>
          <div>
            <FieldLabel>Assigned To</FieldLabel>
            <NativeSelect value={assignedToId} onChange={(e) => setAssignedToId(e.target.value)}>
              {state.employees.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
            </NativeSelect>
          </div>
          <div>
            <FieldLabel>Due Date</FieldLabel>
            <Input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
          </div>
          <div>
            <FieldLabel>Time (IST)</FieldLabel>
            <Input value={dueTime} onChange={(e) => setDueTime(e.target.value)} />
          </div>
        </form>
      </ModalDialog>

      {/* Reschedule Task Modal */}
      <ModalDialog
        open={Boolean(rescheduleTarget)}
        onOpenChange={(o) => !o && setRescheduleTarget(null)}
        title={rescheduleTarget ? `Reschedule Task · ${rescheduleTarget.id}` : 'Reschedule Task'}
        maxWidth="max-w-md"
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setRescheduleTarget(null)}>Cancel</Button>
            <Button variant="accent" size="sm" onClick={handleRescheduleSubmit}>Save Schedule</Button>
          </>
        }
      >
        <form onSubmit={handleRescheduleSubmit} className="space-y-4">
          <div className="text-xs text-slate-600 dark:text-slate-300 font-medium">
            {rescheduleTarget?.title}
          </div>
          <div>
            <FieldLabel required>New Due Date</FieldLabel>
            <Input type="date" value={rescheduleDate} onChange={(e) => setRescheduleDate(e.target.value)} />
          </div>
          <div>
            <FieldLabel>Time (IST)</FieldLabel>
            <Input value={rescheduleTime} onChange={(e) => setRescheduleTime(e.target.value)} />
          </div>
        </form>
      </ModalDialog>

      {/* Cancel Task Modal */}
      <ModalDialog
        open={Boolean(cancelTarget)}
        onOpenChange={(o) => !o && setCancelTarget(null)}
        title={cancelTarget ? `Cancel Task · ${cancelTarget.id}` : 'Cancel Task'}
        maxWidth="max-w-md"
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setCancelTarget(null)}>Keep Task</Button>
            <Button variant="danger" size="sm" onClick={handleCancelSubmit}>Confirm Cancel</Button>
          </>
        }
      >
        <form onSubmit={handleCancelSubmit} className="space-y-3">
          <p className="text-xs text-slate-600 dark:text-slate-300">
            Cancelling <strong>{cancelTarget?.title}</strong> removes it from open &amp; overdue queues while retaining an audit trail.
          </p>
          <div>
            <FieldLabel required>Cancellation Reason</FieldLabel>
            <Textarea
              rows={2}
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              placeholder="e.g. Client requested postponement until next quarter"
            />
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
