import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Calculator, History, ShieldCheck, AlertCircle } from 'lucide-react';
import { toast } from 'sonner';
import { useCRM } from '@/src/context/CRMContext';
import type { Client, RiskAssessmentRecord } from '@/src/types/crm';
import { Button, Card, SemanticStatus } from '@/src/components/ui/primitives';
import { formatDateTimeIN } from '@/src/lib/formatters';
import {
  calculateRiskAssessment,
  RISK_ASSESSMENT_QUESTIONS,
} from '@/src/lib/riskAssessment';

interface Props {
  client: Client;
  isReviewer: boolean;
}

function categoryTone(category: string): 'green' | 'amber' | 'red' | 'neutral' {
  if (category === 'Conservative') return 'green';
  if (category === 'Moderate') return 'amber';
  if (category === 'Aggressive') return 'red';
  return 'neutral';
}

export function RiskAssessmentPanel({ client, isReviewer }: Props) {
  const { authorizedFetch, refreshFromServer, getEmployeeName } = useCRM();
  const navigate = useNavigate();

  const [history, setHistory] = useState<RiskAssessmentRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [showForm, setShowForm] = useState(false);

  const [answers, setAnswers] = useState<Record<string, string>>(() => {
    const init: Record<string, string> = {};
    for (const q of RISK_ASSESSMENT_QUESTIONS) {
      init[q.id] = q.options[1].id;
    }
    return init;
  });

  const loadHistory = useCallback(async () => {
    setLoading(true);
    try {
      const res = await authorizedFetch(`/api/risk-assessments?clientId=${encodeURIComponent(client.id)}`);
      if (res.ok) {
        const data = (await res.json()) as { assessments: RiskAssessmentRecord[] };
        setHistory(data.assessments || []);
        if ((data.assessments || []).length === 0) setShowForm(true);
      }
    } catch {
      // ignore non-fatal load failure
    } finally {
      setLoading(false);
    }
  }, [authorizedFetch, client.id]);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  const liveResult = useMemo(() => calculateRiskAssessment(answers), [answers]);
  const currentRecord = history.find((h) => h.isCurrent) || history[0];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await authorizedFetch('/api/risk-assessments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          clientId: client.id,
          selectedOptionByFactor: answers,
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || 'Failed to save risk assessment.');
      }
      toast.success(`Risk profile updated to ${liveResult.category} (${liveResult.totalScore}/${liveResult.maxScore}).`);
      setShowForm(false);
      await loadHistory();
      await refreshFromServer();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Risk assessment failed.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <Card className="p-5 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold font-display flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[#12A89D]" />
              <span>Risk Appetite Assessment (6-Factor Transparent Scoring)</span>
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Educational suitability scoring linked directly to the Intelligent SIP Planner. Does not automatically execute investments.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate(`/planner?relatedType=Client&relatedId=${client.id}`)}
            >
              <Calculator className="w-3.5 h-3.5 text-[#12A89D]" />
              Open in SIP Planner
              <ArrowRight className="w-3 h-3" />
            </Button>
            {!isReviewer && (
              <Button variant="accent" size="sm" onClick={() => setShowForm((v) => !v)}>
                {showForm ? 'Cancel Reassessment' : currentRecord ? 'Reassess Risk Profile' : 'Start Assessment'}
              </Button>
            )}
          </div>
        </div>

        {/* Current Result Summary */}
        {currentRecord ? (
          <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0F1929]/70 space-y-2 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <SemanticStatus label={currentRecord.category} tone={categoryTone(currentRecord.category)} />
                <span className="font-mono-num font-bold text-sm text-[#14243A] dark:text-white">
                  {currentRecord.totalScore} / {currentRecord.maxScore} pts
                </span>
              </div>
              <span className="text-[11px] text-slate-500 font-mono-num">
                Assessed {formatDateTimeIN(currentRecord.assessedAt)} by {getEmployeeName(currentRecord.assessedById)}
              </span>
            </div>
            <p className="text-slate-600 dark:text-slate-300 leading-relaxed">{currentRecord.rationale}</p>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-2">
              {currentRecord.answers.map((a) => (
                <div
                  key={a.factorId}
                  className="p-2 rounded border border-slate-200/80 dark:border-slate-700 bg-white dark:bg-[#121E31]"
                >
                  <div className="text-[10px] text-slate-400">{a.label}</div>
                  <div className="font-medium text-[11px] text-[#14243A] dark:text-white mt-0.5 truncate" title={a.selectedLabel}>
                    {a.selectedLabel}
                  </div>
                  <div className="font-mono-num text-[10px] text-[#12A89D] mt-0.5">
                    {a.score} / {a.maxScore} pts
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : (
          !loading && (
            <div className="flex items-center gap-2 p-3 rounded-lg border border-amber-200 dark:border-amber-800/50 bg-amber-50/60 dark:bg-amber-950/30 text-xs text-amber-800 dark:text-amber-300">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>No scored risk assessment recorded yet for {client.fullName}. Complete the 6 factors below to classify Conservative, Moderate, or Aggressive.</span>
            </div>
          )
        )}

        {/* 6-Factor Questionnaire Form */}
        {showForm && !isReviewer && (
          <form onSubmit={handleSubmit} className="space-y-4 pt-2 border-t border-slate-200 dark:border-slate-800">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {RISK_ASSESSMENT_QUESTIONS.map((q) => (
                <div
                  key={q.id}
                  className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 space-y-2"
                >
                  <div>
                    <div className="text-xs font-semibold text-[#14243A] dark:text-white">{q.title}</div>
                    <div className="text-[11px] text-slate-500">{q.description}</div>
                  </div>
                  <div className="space-y-1.5">
                    {q.options.map((opt) => {
                      const active = answers[q.id] === opt.id;
                      return (
                        <label
                          key={opt.id}
                          className={`flex items-start gap-2 p-2 rounded border text-xs cursor-pointer transition ${
                            active
                              ? 'border-[#12A89D] bg-[#12A89D]/10 text-[#14243A] dark:text-white'
                              : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-[#1A2B44]/50'
                          }`}
                        >
                          <input
                            type="radio"
                            name={`risk-${q.id}`}
                            value={opt.id}
                            checked={active}
                            onChange={() => setAnswers((prev) => ({ ...prev, [q.id]: opt.id }))}
                            className="mt-0.5 accent-[#12A89D]"
                          />
                          <span className="flex-1">
                            <span className="font-medium block">{opt.label}</span>
                            <span className="text-[10px] text-slate-500 block">{opt.hint}</span>
                          </span>
                          <span className="font-mono-num text-[10px] font-semibold text-[#12A89D] shrink-0">
                            +{opt.score}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>

            {/* Live transparent preview */}
            <div className="p-4 rounded-lg border border-[#12A89D]/40 bg-[#12A89D]/5 flex flex-wrap items-center justify-between gap-4 text-xs">
              <div className="space-y-1 max-w-xl">
                <div className="flex items-center gap-2">
                  <span className="font-semibold">Live Preview:</span>
                  <SemanticStatus label={liveResult.category} tone={categoryTone(liveResult.category)} />
                  <span className="font-mono-num font-bold">
                    {liveResult.totalScore} / {liveResult.maxScore} pts
                  </span>
                  <span className="text-[11px] text-slate-500">
                    (Illustrative mix: {liveResult.illustrativeAllocation.equityPct}% Eq / {liveResult.illustrativeAllocation.debtPct}% Debt / {liveResult.illustrativeAllocation.liquidPct}% Liquid)
                  </span>
                </div>
                <p className="text-[11px] text-slate-600 dark:text-slate-300">{liveResult.rationale}</p>
              </div>
              <Button type="submit" variant="accent" size="sm" disabled={saving}>
                {saving ? 'Saving Assessment...' : 'Save Risk Assessment'}
              </Button>
            </div>
          </form>
        )}
      </Card>

      {/* Assessment History */}
      {history.length > 0 && (
        <Card className="p-4 space-y-2.5">
          <h4 className="text-xs font-semibold font-display flex items-center gap-1.5">
            <History className="w-3.5 h-3.5 text-[#12A89D]" />
            <span>Assessment History ({history.length})</span>
          </h4>
          <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
            {history.map((h) => (
              <div key={h.id} className="py-2 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <SemanticStatus label={h.category} tone={categoryTone(h.category)} />
                  <span className="font-mono-num font-semibold">
                    {h.totalScore}/{h.maxScore} pts
                  </span>
                  {h.isCurrent && <span className="text-[10px] font-semibold text-[#12A89D]">Current</span>}
                </div>
                <div className="text-[11px] text-slate-500 font-mono-num">
                  {formatDateTimeIN(h.assessedAt)} · By {getEmployeeName(h.assessedById)}
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}
