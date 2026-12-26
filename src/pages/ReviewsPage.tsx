import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CalendarCheck, CheckCircle2, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { useCRM } from '@/src/context/CRMContext';
import { ClientReview } from '@/src/types/crm';
import {
  Button,
  Card,
  FieldLabel,
  Input,
  ModalDialog,
  NativeSelect,
  PageHeader,
  SemanticStatus,
  Textarea,
} from '@/src/components/ui/primitives';
import { formatDateIN, formatINR, getTodayISO_IST } from '@/src/lib/formatters';

export default function ReviewsPage() {
  const { state, getClientName, getEmployeeName, getClientPortfolioSummary, addReview, updateReview } = useCRM();
  const navigate = useNavigate();
  const [addOpen, setAddOpen] = useState(false);

  const [clientId, setClientId] = useState(state.clients[0]?.id || '');
  const [reviewDate, setReviewDate] = useState(getTodayISO_IST());
  const [advisorId, setAdvisorId] = useState(state.employees[0]?.id || 'EMP-03');
  const [reviewType, setReviewType] = useState<ClientReview['reviewType']>('Quarterly Portfolio Review');
  const [outcomeSummary, setOutcomeSummary] = useState('');

  const handleSchedule = (e: React.FormEvent) => {
    e.preventDefault();
    const portfolio = getClientPortfolioSummary(clientId);
    const [y, m, d] = reviewDate.split('-').map(Number);
    const nextDate = new Date(Date.UTC(y, m - 1, d + 90)).toISOString().slice(0, 10);

    addReview({
      clientId,
      reviewDate,
      advisorId,
      reviewType,
      status: 'Scheduled',
      portfolioSnapshotValue: portfolio.currentValue,
      outcomeSummary: outcomeSummary.trim() || 'Scheduled portfolio & financial goal alignment review.',
      nextReviewDate: nextDate,
    });
    setAddOpen(false);
    setOutcomeSummary('');
    toast.success(`Scheduled review for ${getClientName(clientId)}.`);
  };

  const markCompleted = (rev: ClientReview) => {
    updateReview({ ...rev, status: 'Completed' });
    toast.success(`Marked ${rev.id} as Completed.`);
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Client Reviews"
        subtitle="Manage scheduled quarterly portfolio reviews, goal rebalancing sessions, and review outcomes."
        actions={
          <Button variant="accent" size="sm" onClick={() => setAddOpen(true)}>
            <Plus className="w-3.5 h-3.5" />
            Schedule Client Review
          </Button>
        }
      />

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {state.reviews.map((rev) => (
          <Card key={rev.id} className="p-5 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="text-xs font-mono-num text-[#12A89D] font-medium">
                  {rev.id} · {formatDateIN(rev.reviewDate)}
                </div>
                <button
                  type="button"
                  onClick={() => navigate(`/clients/${rev.clientId}`)}
                  className="text-base font-semibold text-[#14243A] dark:text-white hover:text-[#12A89D] font-display mt-0.5 text-left cursor-pointer"
                >
                  {getClientName(rev.clientId)}
                </button>
                <div className="text-xs text-slate-500">{rev.reviewType}</div>
              </div>
              <SemanticStatus
                label={rev.status}
                tone={rev.status === 'Completed' ? 'green' : 'amber'}
              />
            </div>

            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              {rev.outcomeSummary}
            </p>

            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs">
              <div className="space-y-0.5">
                <div className="text-slate-500">
                  Advisor: <span className="font-medium text-[#14243A] dark:text-white">{getEmployeeName(rev.advisorId)}</span>
                </div>
                <div className="font-mono-num text-slate-500">
                  Portfolio Snapshot: <span className="font-semibold text-[#14243A] dark:text-white">{formatINR(rev.portfolioSnapshotValue)}</span>
                </div>
              </div>
              {rev.status !== 'Completed' ? (
                <Button variant="outline" size="sm" onClick={() => markCompleted(rev)}>
                  <CheckCircle2 className="w-3.5 h-3.5 text-[#16A34A]" />
                  Complete
                </Button>
              ) : (
                <span className="text-[11px] font-mono-num text-slate-400 flex items-center gap-1">
                  <CalendarCheck className="w-3.5 h-3.5" />
                  Next: {formatDateIN(rev.nextReviewDate)}
                </span>
              )}
            </div>
          </Card>
        ))}
      </div>

      <ModalDialog
        open={addOpen}
        onOpenChange={setAddOpen}
        title="Schedule Client Review"
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setAddOpen(false)}>Cancel</Button>
            <Button variant="accent" size="sm" onClick={handleSchedule}>Schedule Review</Button>
          </>
        }
      >
        <form onSubmit={handleSchedule} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <FieldLabel>Client</FieldLabel>
            <NativeSelect value={clientId} onChange={(e) => setClientId(e.target.value)}>
              {state.clients.map((c) => <option key={c.id} value={c.id}>{c.fullName}</option>)}
            </NativeSelect>
          </div>
          <div>
            <FieldLabel>Advisor</FieldLabel>
            <NativeSelect value={advisorId} onChange={(e) => setAdvisorId(e.target.value)}>
              {state.employees.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
            </NativeSelect>
          </div>
          <div>
            <FieldLabel>Review Type</FieldLabel>
            <NativeSelect value={reviewType} onChange={(e) => setReviewType(e.target.value as ClientReview['reviewType'])}>
              <option value="Quarterly Portfolio Review">Quarterly Portfolio Review</option>
              <option value="Annual Financial Plan Review">Annual Financial Plan Review</option>
              <option value="Goal Rebalancing">Goal Rebalancing</option>
              <option value="Insurance Adequacy Check">Insurance Adequacy Check</option>
            </NativeSelect>
          </div>
          <div>
            <FieldLabel>Review Date</FieldLabel>
            <Input type="date" value={reviewDate} onChange={(e) => setReviewDate(e.target.value)} />
          </div>
          <div className="sm:col-span-2">
            <FieldLabel>Agenda / Notes</FieldLabel>
            <Textarea rows={2} value={outcomeSummary} onChange={(e) => setOutcomeSummary(e.target.value)} />
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
