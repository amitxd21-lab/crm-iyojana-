import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { RefreshCw, Save, Trash2, AlertCircle, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import { useCRM } from '@/src/context/CRMContext';
import type { Client, RiskAssessmentRecord, SIPProposalRecord } from '@/src/types/crm';
import { Button, Card, SemanticStatus } from '@/src/components/ui/primitives';
import { formatDateTimeIN, formatINRCompact } from '@/src/lib/formatters';
import { buildSipProposalScenarios, NON_GUARANTEED_DISCLAIMER } from '@/src/lib/sipProposalEngine';

interface Props {
  client: Client | undefined;
  title: string;
  objective: string;
  lumpsum: number;
  monthlyBudget: number;
  stepUpPct: number;
  durationYears: number;
  targetCorpus: number;
  preferredProducts: string[];
  goalIds: string[];
  onLoadProposal: (p: SIPProposalRecord) => void;
}

export function SavedSipProposalsPanel({
  client,
  title,
  objective,
  lumpsum,
  monthlyBudget,
  stepUpPct,
  durationYears,
  targetCorpus,
  preferredProducts,
  goalIds,
  onLoadProposal,
}: Props) {
  const { authorizedFetch, activeActor, refreshFromServer } = useCRM();
  const [proposals, setProposals] = useState<SIPProposalRecord[]>([]);
  const [latestRisk, setLatestRisk] = useState<RiskAssessmentRecord | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const isReviewer = activeActor.accessRole === 'Reviewer';

  const loadForClient = useCallback(async () => {
    if (!client) {
      setProposals([]);
      setLatestRisk(null);
      return;
    }
    try {
      const [pRes, rRes] = await Promise.all([
        authorizedFetch(`/api/sip-proposals?clientId=${encodeURIComponent(client.id)}`),
        authorizedFetch(`/api/risk-assessments?clientId=${encodeURIComponent(client.id)}`),
      ]);
      if (pRes.ok) {
        const pd = (await pRes.json()) as { proposals: SIPProposalRecord[] };
        setProposals(pd.proposals || []);
      }
      if (rRes.ok) {
        const rd = (await rRes.json()) as { assessments: RiskAssessmentRecord[] };
        setLatestRisk((rd.assessments || []).find((a) => a.isCurrent) || rd.assessments?.[0] || null);
      }
    } catch {
      // ignore non-fatal
    }
  }, [authorizedFetch, client]);

  useEffect(() => {
    loadForClient();
  }, [loadForClient]);

  const effectiveRiskProfile = latestRisk?.category || client?.financial.riskProfile || 'Moderate';

  const liveScenarios = useMemo(
    () =>
      buildSipProposalScenarios(
        { lumpsum, monthlyBudget, stepUpPct, durationYears, targetCorpus },
        effectiveRiskProfile
      ),
    [lumpsum, monthlyBudget, stepUpPct, durationYears, targetCorpus, effectiveRiskProfile]
  );

  const handleSave = async () => {
    if (!client) {
      toast.info('Select a Client (not Lead) to save and version SIP proposals directly on their profile.');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        clientId: client.id,
        title: title.trim() || `${client.fullName} — SIP Plan`,
        objective,
        riskAssessmentId: latestRisk?.id,
        riskProfile: effectiveRiskProfile,
        monthlyBudget,
        lumpsum,
        stepUpPct,
        durationYears,
        targetCorpus,
        preferredProducts,
        goalIds,
      };
      const res = editingId
        ? await authorizedFetch(`/api/sip-proposals/${editingId}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          })
        : await authorizedFetch('/api/sip-proposals', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || 'Failed to save SIP proposal.');
      }
      toast.success(
        editingId
          ? 'Updated & regenerated SIP proposal version.'
          : 'Saved illustrative SIP proposal against client profile.'
      );
      setEditingId(null);
      await loadForClient();
      await refreshFromServer();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Save failed.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      const res = await authorizedFetch(`/api/sip-proposals/${id}`, { method: 'DELETE' });
      if (res.ok) {
        toast.success('Removed saved SIP proposal.');
        if (editingId === id) setEditingId(null);
        await loadForClient();
      }
    } catch {
      toast.error('Delete failed.');
    }
  };

  return (
    <Card className="p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold font-display flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[#12A89D]" />
            <span>Illustrative 3-Scenario Comparison &amp; Saved Client Proposals</span>
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            {client ? (
              <>
                Linked Risk Appetite for <strong>{client.fullName}</strong>:{' '}
                <strong>{effectiveRiskProfile}</strong>
                {latestRisk ? ` (${latestRisk.totalScore}/${latestRisk.maxScore} pts)` : ' (Unscored profile default — complete Risk Assessment inside Client 360°)'}
              </>
            ) : (
              'Switch Related Entity to "Client" above to save versioned SIP proposals against a client profile.'
            )}
          </p>
        </div>
        {client && !isReviewer && (
          <div className="flex items-center gap-2">
            {editingId && (
              <Button variant="outline" size="sm" onClick={() => setEditingId(null)}>
                Save as New
              </Button>
            )}
            <Button variant="accent" size="sm" onClick={handleSave} disabled={saving}>
              {editingId ? <RefreshCw className="w-3.5 h-3.5" /> : <Save className="w-3.5 h-3.5" />}
              {saving ? 'Saving...' : editingId ? 'Update & Regenerate Proposal' : 'Save Proposal to Client'}
            </Button>
          </div>
        )}
      </div>

      {/* 3 Non-Guaranteed Scenarios */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {liveScenarios.map((sc) => (
          <div
            key={sc.label}
            className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-[#0F1929]/60 space-y-1 text-xs"
          >
            <div className="flex items-center justify-between">
              <span className="font-semibold text-[#14243A] dark:text-white">{sc.label} Scenario</span>
              <span className="font-mono-num text-[11px] text-[#12A89D] font-semibold">
                {sc.annualReturnPct}% p.a.*
              </span>
            </div>
            <div className="text-lg font-mono-num font-bold text-[#14243A] dark:text-white">
              {formatINRCompact(sc.finalValue)}
            </div>
            <div className="text-[11px] text-slate-500 font-mono-num">
              Invested: {formatINRCompact(sc.totalInvested)} · Gain*: {formatINRCompact(sc.wealthGain)}
            </div>
          </div>
        ))}
      </div>

      <div className="flex items-start gap-2 text-[11px] text-amber-800 dark:text-amber-300 bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/50 rounded-lg px-3 py-2">
        <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
        <span><strong>*Non-Guaranteed Disclosure:</strong> {NON_GUARANTEED_DISCLAIMER}</span>
      </div>

      {/* Saved Proposals List */}
      {client && (
        <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800">
          <div className="text-xs font-semibold text-[#14243A] dark:text-white">
            Saved Proposals for {client.fullName} ({proposals.length})
          </div>
          {proposals.length === 0 ? (
            <p className="text-[11px] text-slate-500">No saved SIP proposals yet for this client.</p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {proposals.map((p) => (
                <div key={p.id} className="py-2.5 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="font-semibold text-[#14243A] dark:text-white">
                      {p.title}{' '}
                      <span className="font-mono-num text-[10px] text-slate-400 font-normal">
                        ({p.id} · v{p.version})
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500 font-mono-num">
                      {formatINRCompact(p.monthlyBudget)}/mo · {p.durationYears} yrs · Risk: {p.riskCategory} · Updated {formatDateTimeIN(p.updatedAt)}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <SemanticStatus label={p.status} tone={p.status === 'Approved' ? 'green' : p.status === 'Shared' ? 'blue' : 'neutral'} />
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setEditingId(p.id);
                        onLoadProposal(p);
                        toast.info(`Loaded ${p.id} (v${p.version}) into planner for editing & regeneration.`);
                      }}
                    >
                      Edit / Load
                    </Button>
                    {!isReviewer && (
                      <Button variant="outline" size="sm" onClick={() => handleDelete(p.id)}>
                        <Trash2 className="w-3.5 h-3.5 text-red-500" />
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </Card>
  );
}
