import React, { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Calendar, CheckCircle2, Clock, ShieldCheck, AlertTriangle } from 'lucide-react';
import type { MeetingSlotOption } from '@/src/types/crm';

interface PublicRescheduleData {
  requestId: string;
  meetingTitle: string;
  clientName: string;
  advisorName: string;
  currentDate: string;
  currentTime: string;
  mode: string;
  expiresAt: string;
  slots: MeetingSlotOption[];
}

export default function PublicReschedulePage() {
  const { token } = useParams<{ token: string }>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<PublicRescheduleData | null>(null);
  const [selectedSlotId, setSelectedSlotId] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);
  const [confirmedSlot, setConfirmedSlot] = useState<MeetingSlotOption | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(`/api/public/reschedule/${encodeURIComponent(token || '')}`);
        const body = (await res.json().catch(() => ({}))) as PublicRescheduleData & { error?: string };
        if (cancelled) return;
        if (!res.ok) {
          setError(body.error || 'This rescheduling link is invalid or has expired.');
          setData(null);
        } else {
          setData(body);
          if (body.slots?.[0]) setSelectedSlotId(body.slots[0].slotId);
        }
      } catch {
        if (!cancelled) setError('Unable to reach the scheduling service. Please contact your advisor.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [token]);

  const handleConfirmSlot = async () => {
    if (!selectedSlotId || !token) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch(`/api/public/reschedule/${encodeURIComponent(token)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ slotId: selectedSlotId }),
      });
      const body = (await res.json().catch(() => ({}))) as {
        error?: string;
        confirmed?: boolean;
        selectedSlot?: MeetingSlotOption;
      };
      if (!res.ok || !body.confirmed || !body.selectedSlot) {
        setError(body.error || 'Selected slot is no longer available. Please pick another slot or refresh.');
        return;
      }
      setConfirmedSlot(body.selectedSlot);
    } catch {
      setError('Network error confirming your slot. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F6F8FC] text-[#14243A] flex flex-col items-center justify-center px-4 py-8">
      <div className="w-full max-w-lg rounded-2xl bg-white border border-slate-200 shadow-sm overflow-hidden">
        <div className="bg-[#14243A] px-6 py-5 text-white flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-[#12A89D] flex items-center justify-center font-bold text-sm">
              iY
            </div>
            <div>
              <div className="text-base font-bold leading-tight">iYojana Wealth Advisory</div>
              <div className="text-xs text-slate-300 mt-0.5">Self-Service Meeting Rescheduling</div>
            </div>
          </div>
          <ShieldCheck className="w-5 h-5 text-[#12A89D] shrink-0" />
        </div>

        <div className="p-6 space-y-5">
          {loading ? (
            <div className="py-10 text-center text-sm text-slate-500">
              Loading your reserved advisory slots...
            </div>
          ) : confirmedSlot && data ? (
            <div className="space-y-4 text-center py-4">
              <CheckCircle2 className="w-12 h-12 text-[#16A34A] mx-auto" />
              <div className="space-y-1">
                <h1 className="text-lg font-bold text-[#14243A]">Meeting Rescheduled &amp; Confirmed</h1>
                <p className="text-sm text-slate-600">
                  Thank you, <strong>{data.clientName}</strong>. Your meeting with{' '}
                  <strong>{data.advisorName}</strong> has been confirmed for:
                </p>
              </div>
              <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-sm font-semibold text-emerald-900 font-mono-num">
                {confirmedSlot.label}
              </div>
              <p className="text-xs text-slate-500">
                This one-time scheduling link is now closed. Please contact your advisor directly if you need further changes.
              </p>
            </div>
          ) : error && !data ? (
            <div className="space-y-3 py-6 text-center">
              <AlertTriangle className="w-10 h-10 text-[#D97706] mx-auto" />
              <h1 className="text-base font-bold text-[#14243A]">Scheduling Link Unavailable</h1>
              <p className="text-sm text-slate-600">{error}</p>
            </div>
          ) : data ? (
            <>
              <div className="space-y-1">
                <div className="text-xs font-medium text-[#12A89D]">
                  Namaste {data.clientName}
                </div>
                <h1 className="text-lg font-bold text-[#14243A]">{data.meetingTitle}</h1>
                <p className="text-xs text-slate-500">
                  Advisor: <strong className="text-[#14243A]">{data.advisorName}</strong> · Mode: {data.mode}
                </p>
                <p className="text-xs text-slate-500 font-mono-num">
                  Previous slot: {data.currentDate} ({data.currentTime})
                </p>
              </div>

              {error && (
                <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                  {error}
                </div>
              )}

              <div className="space-y-2">
                <div className="text-xs font-semibold text-[#14243A] flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-[#12A89D]" />
                  <span>Select an Available Time Slot (IST)</span>
                </div>
                <div className="space-y-2">
                  {data.slots.map((slot) => {
                    const active = selectedSlotId === slot.slotId;
                    return (
                      <button
                        key={slot.slotId}
                        type="button"
                        onClick={() => setSelectedSlotId(slot.slotId)}
                        className={`w-full p-3.5 rounded-xl border text-left transition-colors cursor-pointer flex items-center justify-between gap-3 ${
                          active
                            ? 'border-[#12A89D] bg-[#12A89D]/8 ring-2 ring-[#12A89D]/30'
                            : 'border-slate-200 hover:border-[#12A89D]/60 bg-white'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <Clock
                            className={`w-4 h-4 shrink-0 ${active ? 'text-[#12A89D]' : 'text-slate-400'}`}
                          />
                          <span className="text-sm font-medium font-mono-num text-[#14243A]">
                            {slot.label}
                          </span>
                        </div>
                        <span
                          className={`w-4 h-4 rounded-full border shrink-0 flex items-center justify-center ${
                            active ? 'border-[#12A89D] bg-[#12A89D]' : 'border-slate-300'
                          }`}
                        >
                          {active && <span className="w-1.5 h-1.5 rounded-full bg-white" />}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <button
                type="button"
                disabled={!selectedSlotId || submitting}
                onClick={handleConfirmSlot}
                className="w-full py-3 px-4 rounded-xl bg-[#12A89D] hover:bg-[#0E8F85] disabled:opacity-50 text-white font-semibold text-sm transition-colors cursor-pointer"
              >
                {submitting ? 'Confirming Slot...' : 'Confirm Selected Time Slot'}
              </button>

              <p className="text-[11px] text-slate-400 text-center">
                Single-use secure scheduling link · No portfolio or account details are displayed on this page.
              </p>
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}
