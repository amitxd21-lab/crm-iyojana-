import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  Copy,
  RefreshCw,
  Send,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import { useCRM, type AIAgentClientResponse } from '@/src/context/CRMContext';
import {
  Button,
  Card,
  PageHeader,
  SemanticStatus,
} from '@/src/components/ui/primitives';
import { formatDateIN } from '@/src/lib/formatters';
import { cn } from '@/src/lib/utils';

export default function AIAssistantPage() {
  const {
    state,
    activeActor,
    authLocked,
    askAIAgent,
    executeAIAction,
    refreshFromServer,
  } = useCRM();
  const navigate = useNavigate();

  const [prompt, setPrompt] = useState('');
  const [loading, setLoading] = useState(false);
  const [response, setResponse] = useState<AIAgentClientResponse | null>(null);
  const [resolvedNote, setResolvedNote] = useState<string | null>(null);

  const auditLogs = state.aiAuditLogs || [];

  const handleAsk = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!prompt.trim() || loading) return;
    if (authLocked) {
      toast.error('Sign in to use the AI Operations Agent.');
      return;
    }
    setLoading(true);
    setResolvedNote(null);
    try {
      const res = await askAIAgent(prompt.trim(), '/ai-assistant');
      setResponse(res);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'AI request failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleAuditDecision = async (
    auditId: string,
    actionType: 'create_task' | 'reschedule_task' | 'create_meeting_reschedule',
    payload: Record<string, unknown>,
    confirmExecute: boolean
  ) => {
    try {
      const res = await executeAIAction({ auditId, actionType, payload, confirmExecute });
      setResolvedNote(res.summary);
      toast[res.executed ? 'success' : 'info'](res.summary);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Action decision failed.');
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="AI Operations Agent & Audit Logs"
        subtitle="100% Free Built-in CRM AI (works offline with zero API keys, optionally upgraded via Gemini or local Ollama) with RBAC scoping & human confirmation."
        actions={
          <Button variant="outline" size="md" onClick={() => void refreshFromServer()}>
            <RefreshCw className="w-4 h-4" />
            Refresh Audit Logs
          </Button>
        }
      />

      <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-300 flex items-start gap-2.5">
        <ShieldAlert className="w-4 h-4 mt-0.5 shrink-0" />
        <div>
          <strong>Compliance Policy:</strong> Active actor is{' '}
          <strong>{activeActor.name}</strong> ({activeActor.accessRole}). AI can inspect scoped records, identify workflow gaps, prepare WhatsApp drafts, and propose follow-up tasks—but{' '}
          <strong>cannot verify KYC</strong>, <strong>recommend investments</strong>, or execute writes without explicit human confirmation.
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-5 gap-6">
        {/* Interactive Agent Panel */}
        <Card className="p-5 space-y-4 xl:col-span-2">
          <div className="flex items-center gap-2">
            <Bot className="w-4 h-4 text-[#12A89D]" />
            <h2 className="text-sm font-semibold font-display">Ask Operations Agent</h2>
          </div>

          <form onSubmit={handleAsk} className="space-y-2.5">
            <textarea
              rows={3}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="e.g. Propose a follow-up task for overdue reviews, or list clients missing KYC..."
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0F1929] p-3 text-xs"
            />
            <div className="flex flex-wrap gap-1.5">
              {[
                'Summarize overdue activities',
                'Show Smart Contacts & what clients need',
                'Upcoming renewals & client birthdays',
                'Check missing KYC & nominee gaps',
                'Create a follow-up task for tomorrow',
              ].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setPrompt(preset)}
                  className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 text-[11px] hover:border-[#12A89D] cursor-pointer"
                >
                  {preset}
                </button>
              ))}
            </div>
            <Button type="submit" variant="accent" size="md" disabled={loading || !prompt.trim()} className="w-full">
              <Send className="w-3.5 h-3.5" />
              {loading ? 'Processing...' : 'Run Scoped Agent'}
            </Button>
          </form>

          {response && (
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#0F1929] border border-slate-200 dark:border-slate-800 space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <SemanticStatus
                  label={`${response.actionLevel} · ${
                    response.provider === 'Rule Engine' ? 'Built-in Free AI' : response.provider
                  }`}
                  tone={response.blocked ? 'red' : response.proposedAction ? 'amber' : 'green'}
                />
                <span className="font-mono-num text-[10px] text-slate-400">{response.auditId}</span>
              </div>

              {response.complianceNote && (
                <div className="p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 flex items-start gap-2 text-[11px]">
                  <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
                  <span>{response.complianceNote}</span>
                </div>
              )}

              <p className="whitespace-pre-line text-slate-700 dark:text-slate-200 leading-relaxed">
                {response.answer}
              </p>

              {response.whatsappDraft && (
                <div className="p-2.5 rounded-lg bg-white dark:bg-[#121E31] border border-slate-200 dark:border-slate-700 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold text-[#16A34A]">WhatsApp Draft</span>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-6 px-2 text-[11px]"
                      onClick={() => {
                        void navigator.clipboard.writeText(response.whatsappDraft || '');
                        toast.success('Copied WhatsApp draft.');
                      }}
                    >
                      <Copy className="w-3 h-3" />
                      Copy
                    </Button>
                  </div>
                  <p className="text-[11px] text-slate-600 dark:text-slate-300">{response.whatsappDraft}</p>
                </div>
              )}

              {response.links.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {response.links.map((l, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => navigate(l.route)}
                      className="px-2.5 py-1 rounded bg-white dark:bg-[#121E31] border border-slate-200 dark:border-slate-700 text-[11px] font-medium text-[#12A89D] cursor-pointer"
                    >
                      {l.label}
                    </button>
                  ))}
                </div>
              )}

              {response.proposedAction && (
                <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 space-y-2">
                  <div className="font-semibold text-amber-900 dark:text-amber-200">
                    Proposed Action: {response.proposedAction.summary}
                  </div>
                  {resolvedNote ? (
                    <div className="text-[#16A34A] font-medium">{resolvedNote}</div>
                  ) : (
                    <div className="flex items-center gap-2">
                      <Button
                        variant="accent"
                        size="sm"
                        onClick={() =>
                          void handleAuditDecision(
                            response.auditId,
                            response.proposedAction!.actionType,
                            response.proposedAction!.payload,
                            true
                          )
                        }
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Confirm &amp; Execute
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() =>
                          void handleAuditDecision(
                            response.auditId,
                            response.proposedAction!.actionType,
                            response.proposedAction!.payload,
                            false
                          )
                        }
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        Cancel
                      </Button>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </Card>

        {/* AI Audit Logs Table */}
        <Card className="p-5 space-y-3 xl:col-span-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold font-display">
              AI Operations Audit Log ({auditLogs.length})
            </h2>
            <span className="text-[11px] text-slate-500">Persisted in SQLite `ai_audit_logs`</span>
          </div>

          {auditLogs.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500 border border-dashed border-slate-200 dark:border-slate-800 rounded-lg">
              No AI agent interactions logged yet.
            </div>
          ) : (
            <div className="space-y-2.5 max-h-[600px] overflow-y-auto">
              {auditLogs.map((log) => (
                <div
                  key={log.id}
                  className="p-3 rounded-lg bg-slate-50 dark:bg-[#0F1929] border border-slate-200/70 dark:border-slate-800 text-xs space-y-1.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-mono-num text-[11px] text-slate-400">{log.id}</span>
                      <SemanticStatus
                        label={log.executionStatus}
                        tone={
                          log.executionStatus === 'Executed'
                            ? 'green'
                            : log.executionStatus === 'Blocked'
                            ? 'red'
                            : log.executionStatus === 'Pending Confirmation'
                            ? 'amber'
                            : log.executionStatus === 'Rejected'
                            ? 'neutral'
                            : 'blue'
                        }
                      />
                      <span className="text-[11px] font-medium text-[#12A89D]">
                        {log.actionLevel} · {log.provider}
                      </span>
                    </div>
                    <span className="text-[11px] font-mono-num text-slate-500">
                      {formatDateIN(log.timestamp.slice(0, 10))} · {log.actorName} ({log.actorRole})
                    </span>
                  </div>
                  <div className="font-medium text-[#14243A] dark:text-white">
                    Prompt: &ldquo;{log.prompt}&rdquo;
                  </div>
                  <div className="text-[11px] text-slate-600 dark:text-slate-300">
                    {log.responseSummary}
                  </div>
                  {log.executionStatus === 'Pending Confirmation' && log.proposedAction && (
                    <div className="flex items-center gap-2 pt-1">
                      <Button
                        variant="accent"
                        size="sm"
                        className="h-7 px-2.5 text-[11px]"
                        onClick={() =>
                          void handleAuditDecision(
                            log.id,
                            log.proposedAction!.actionType,
                            log.proposedAction!.payload,
                            true
                          )
                        }
                      >
                        Confirm &amp; Execute
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-7 px-2.5 text-[11px]"
                        onClick={() =>
                          void handleAuditDecision(
                            log.id,
                            log.proposedAction!.actionType,
                            log.proposedAction!.payload,
                            false
                          )
                        }
                      >
                        Reject
                      </Button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
