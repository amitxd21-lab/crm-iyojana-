import React, { useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  Copy,
  ExternalLink,
  Send,
  ShieldAlert,
  Sparkles,
  X,
  XCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import { useCRM, type AIAgentClientResponse } from '@/src/context/CRMContext';
import { Button, SemanticStatus } from '@/src/components/ui/primitives';
import { cn } from '@/src/lib/utils';

interface ChatTurn {
  id: string;
  prompt: string;
  response?: AIAgentClientResponse;
  error?: string;
  resolvedStatus?: 'Executed' | 'Cancelled';
  resolvedSummary?: string;
}

const SUGGESTED_PROMPTS = [
  'Summarize my overdue tasks and urgent follow-ups',
  'Show unconverted Smart Contacts & what each client needs',
  'Check upcoming policy renewals & client birthdays',
  'Check clients with pending KYC or missing nominee compliance',
  'Draft a polite WhatsApp review reminder for my priority client',
];

export function AISidebar({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { askAIAgent, executeAIAction, activeActor, authLocked } = useCRM();
  const location = useLocation();
  const navigate = useNavigate();

  const [prompt, setPrompt] = useState('');
  const [loading, setLoading] = useState(false);
  const [executingId, setExecutingId] = useState<string | null>(null);
  const [turns, setTurns] = useState<ChatTurn[]>([]);

  const contextEntityId = useMemo(() => {
    const clientMatch = location.pathname.match(/^\/clients\/([^/]+)/);
    if (clientMatch) return clientMatch[1];
    const params = new URLSearchParams(location.search);
    return params.get('lead') || params.get('highlight') || undefined;
  }, [location.pathname, location.search]);

  if (!open) return null;

  const submitPrompt = async (textToSend?: string) => {
    const finalPrompt = (textToSend ?? prompt).trim();
    if (!finalPrompt || loading) return;
    if (authLocked) {
      toast.error('Please sign in before invoking the iYojana AI Operations Agent.');
      return;
    }

    const turnId = `turn-${Date.now()}`;
    setTurns((prev) => [...prev, { id: turnId, prompt: finalPrompt }]);
    if (!textToSend) setPrompt('');
    setLoading(true);

    try {
      const response = await askAIAgent(finalPrompt, location.pathname, contextEntityId);
      setTurns((prev) => prev.map((t) => (t.id === turnId ? { ...t, response } : t)));
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to reach AI Operations Agent.';
      setTurns((prev) => prev.map((t) => (t.id === turnId ? { ...t, error: msg } : t)));
    } finally {
      setLoading(false);
    }
  };

  const handleConfirmProposal = async (turn: ChatTurn, confirmExecute: boolean) => {
    if (!turn.response?.proposedAction) return;
    setExecutingId(turn.id);
    try {
      const res = await executeAIAction({
        auditId: turn.response.auditId,
        actionType: turn.response.proposedAction.actionType,
        payload: turn.response.proposedAction.payload,
        confirmExecute,
      });
      setTurns((prev) =>
        prev.map((t) =>
          t.id === turn.id
            ? {
                ...t,
                resolvedStatus: res.executed ? 'Executed' : 'Cancelled',
                resolvedSummary: res.summary,
              }
            : t
        )
      );
      if (res.executed) {
        toast.success(res.summary);
      } else {
        toast.info(res.summary);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Action execution failed.');
    } finally {
      setExecutingId(null);
    }
  };

  return (
    <div className="fixed inset-y-0 right-0 z-40 w-full max-w-md bg-white dark:bg-[#121E31] border-l border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col">
      {/* Header */}
      <div className="px-4 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 bg-slate-50/80 dark:bg-[#0F1929]">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-[#12A89D]/15 text-[#12A89D] flex items-center justify-center shrink-0">
            <Bot className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="text-sm font-bold font-display text-[#14243A] dark:text-white truncate">
              iYojana AI Operations Agent
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
              Scoped to {activeActor.name} ({activeActor.accessRole})
              {contextEntityId ? ` · Context: ${contextEntityId}` : ''}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              navigate('/ai-assistant');
              onClose();
            }}
            className="text-xs px-2"
            title="Open Full AI Workspace & Audit Log"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            Audit Log
          </Button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close AI Sidebar"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Compliance Guardrail Banner */}
      <div className="px-4 py-2 bg-amber-50/80 dark:bg-amber-950/30 border-b border-amber-200/70 dark:border-amber-900/50 text-[11px] text-amber-900 dark:text-amber-300 flex items-start gap-2">
        <ShieldAlert className="w-3.5 h-3.5 mt-0.5 shrink-0" />
        <span>
          Human-in-the-loop: AI prepares drafts &amp; tasks only after explicit confirmation. KYC verification &amp; fund allocation are blocked by policy.
        </span>
      </div>

      {/* Message Feed */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {turns.length === 0 ? (
          <div className="space-y-3">
            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#0F1929] border border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300 space-y-1.5">
              <div className="font-semibold text-[#14243A] dark:text-white flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-[#12A89D]" />
                Built-in Free CRM AI (Zero API Key Needed)
              </div>
              <p>
                Ask about any client or lead by name, what Smart Contacts need, upcoming renewals &amp; birthdays, KYC gaps, or draft a WhatsApp reminder and propose tasks.
              </p>
            </div>
            <div className="space-y-1.5">
              <div className="text-[11px] font-medium text-slate-500">Quick Operations Queries</div>
              {SUGGESTED_PROMPTS.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => void submitPrompt(q)}
                  className="w-full text-left px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:border-[#12A89D] hover:bg-slate-50 dark:hover:bg-[#1A2B44] text-xs text-[#14243A] dark:text-slate-200 transition-colors cursor-pointer"
                >
                  {q}
                </button>
              ))}
            </div>
          </div>
        ) : (
          turns.map((turn) => (
            <div key={turn.id} className="space-y-2.5">
              <div className="flex justify-end">
                <div className="max-w-[85%] rounded-xl rounded-tr-xs bg-[#14243A] text-white px-3.5 py-2 text-xs">
                  {turn.prompt}
                </div>
              </div>

              {turn.error && (
                <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">
                  {turn.error}
                </div>
              )}

              {turn.response && (
                <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#0F1929] border border-slate-200 dark:border-slate-800 space-y-3 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <SemanticStatus
                        label={turn.response.actionLevel}
                        tone={
                          turn.response.blocked
                            ? 'red'
                            : turn.response.actionLevel === 'Execute'
                            ? 'amber'
                            : turn.response.actionLevel === 'Prepare'
                            ? 'blue'
                            : 'green'
                        }
                      />
                      <span className="text-[11px] font-mono-num text-slate-500">
                        {turn.response.provider === 'Rule Engine'
                          ? 'Built-in Free AI'
                          : `via ${turn.response.provider}`}
                      </span>
                    </div>
                    <span className="text-[10px] font-mono-num text-slate-400">
                      {turn.response.auditId}
                    </span>
                  </div>

                  {turn.response.complianceNote && (
                    <div
                      className={cn(
                        'p-2.5 rounded-lg border text-[11px] flex items-start gap-2',
                        turn.response.blocked
                          ? 'bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300'
                          : 'bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300'
                      )}
                    >
                      <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
                      <span>{turn.response.complianceNote}</span>
                    </div>
                  )}

                  <div className="text-slate-700 dark:text-slate-200 whitespace-pre-line leading-relaxed">
                    {turn.response.answer}
                  </div>

                  {turn.response.missingSteps && turn.response.missingSteps.length > 0 && (
                    <div className="space-y-1 pt-1 border-t border-slate-200/70 dark:border-slate-800">
                      <div className="text-[11px] font-semibold text-[#D97706]">
                        Detected Workflow Gaps
                      </div>
                      <ul className="list-disc pl-4 space-y-0.5 text-[11px] text-slate-600 dark:text-slate-300">
                        {turn.response.missingSteps.map((gap, i) => (
                          <li key={i}>{gap}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {turn.response.whatsappDraft && (
                    <div className="p-2.5 rounded-lg bg-white dark:bg-[#121E31] border border-slate-200 dark:border-slate-700 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-semibold text-[#16A34A]">
                          Prepared WhatsApp Draft (Manual Send Only)
                        </span>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-6 px-2 text-[11px]"
                          onClick={() => {
                            void navigator.clipboard.writeText(turn.response?.whatsappDraft || '');
                            toast.success('Copied WhatsApp draft.');
                          }}
                        >
                          <Copy className="w-3 h-3" />
                          Copy
                        </Button>
                      </div>
                      <p className="text-[11px] text-slate-600 dark:text-slate-300 whitespace-pre-line">
                        {turn.response.whatsappDraft}
                      </p>
                    </div>
                  )}

                  {turn.response.links && turn.response.links.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {turn.response.links.map((lnk, idx) => (
                        <button
                          key={`${lnk.route}-${idx}`}
                          type="button"
                          onClick={() => {
                            navigate(lnk.route);
                            onClose();
                          }}
                          className="px-2.5 py-1 rounded-md bg-white dark:bg-[#121E31] border border-slate-200 dark:border-slate-700 hover:border-[#12A89D] text-[11px] font-medium text-[#12A89D] inline-flex items-center gap-1 cursor-pointer"
                        >
                          <span>{lnk.label}</span>
                          {lnk.meta ? <span className="text-slate-400">· {lnk.meta}</span> : null}
                        </button>
                      ))}
                    </div>
                  )}

                  {turn.response.proposedAction && (
                    <div className="p-3 rounded-lg bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 space-y-2">
                      <div className="text-[11px] font-semibold text-amber-900 dark:text-amber-200">
                        Confirmation Required ({turn.response.proposedAction.actionType})
                      </div>
                      <div className="text-xs text-slate-700 dark:text-slate-200">
                        {turn.response.proposedAction.summary}
                      </div>
                      {turn.resolvedStatus ? (
                        <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#16A34A]">
                          {turn.resolvedStatus === 'Executed' ? (
                            <CheckCircle2 className="w-3.5 h-3.5" />
                          ) : (
                            <XCircle className="w-3.5 h-3.5 text-slate-500" />
                          )}
                          <span>{turn.resolvedSummary}</span>
                        </div>
                      ) : (
                        <div className="flex items-center gap-2 pt-1">
                          <Button
                            variant="accent"
                            size="sm"
                            disabled={executingId === turn.id}
                            onClick={() => void handleConfirmProposal(turn, true)}
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            {executingId === turn.id ? 'Executing...' : 'Confirm & Execute'}
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={executingId === turn.id}
                            onClick={() => void handleConfirmProposal(turn, false)}
                          >
                            Cancel
                          </Button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          ))
        )}

        {loading && (
          <div className="text-xs text-slate-500 animate-pulse">
            Analyzing scoped SQLite CRM workspace...
          </div>
        )}
      </div>

      {/* Input Box */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submitPrompt();
        }}
        className="p-3 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121E31] flex items-center gap-2"
      >
        <input
          type="text"
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          placeholder="Ask CRM assistant or propose a task..."
          className="flex-1 h-9 px-3 rounded-lg bg-[#F6F8FC] dark:bg-[#0B1320] border border-slate-200 dark:border-slate-700 text-xs text-[#14243A] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#12A89D]/40"
        />
        <Button type="submit" variant="accent" size="sm" disabled={loading || !prompt.trim()}>
          <Send className="w-3.5 h-3.5" />
          Send
        </Button>
      </form>
    </div>
  );
}
