import React, { useEffect, useState } from 'react';
import { RotateCcw, Save, Sliders } from 'lucide-react';
import { toast } from 'sonner';
import { useCRM } from '@/src/context/CRMContext';
import type { AumRangeConfig } from '@/src/types/crm';
import { DEFAULT_AUM_RANGES, DEFAULT_RM_COLORS } from '@/src/lib/migrations';
import { validateAumRangesNonOverlapping, getRmColor } from '@/src/lib/clientAum';
import { formatINRCompact } from '@/src/lib/formatters';
import {
  Button,
  FieldLabel,
  Input,
  ModalDialog,
  ToggleSwitch,
} from '@/src/components/ui/primitives';

export function AumConfigModal({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { state, activeActor, updateSettings } = useCRM();
  const canConfigure = activeActor.accessRole === 'Admin' || activeActor.accessRole === 'Manager';

  const [ranges, setRanges] = useState<AumRangeConfig[]>(
    () => state.settings.aumRanges || DEFAULT_AUM_RANGES
  );
  const [hniMinAum, setHniMinAum] = useState(
    String(state.settings.classificationThresholds.hniMinAum)
  );
  const [hniMinIncome, setHniMinIncome] = useState(
    String(state.settings.classificationThresholds.hniMinAnnualIncome)
  );
  const [ultraMinAum, setUltraMinAum] = useState(
    String(state.settings.classificationThresholds.ultraHniMinAum)
  );
  const [ultraMinIncome, setUltraMinIncome] = useState(
    String(state.settings.classificationThresholds.ultraHniMinAnnualIncome)
  );
  const [autoSuggest, setAutoSuggest] = useState(
    state.settings.classificationThresholds.autoSuggestOnClientForm
  );
  const [rmColors, setRmColors] = useState<Record<string, string>>(
    () => state.settings.rmColors || DEFAULT_RM_COLORS
  );

  useEffect(() => {
    if (!open) return;
    setRanges(
      (state.settings.aumRanges && state.settings.aumRanges.length > 0
        ? state.settings.aumRanges
        : DEFAULT_AUM_RANGES
      ).map((r) => ({ ...r }))
    );
    setHniMinAum(String(state.settings.classificationThresholds.hniMinAum));
    setHniMinIncome(String(state.settings.classificationThresholds.hniMinAnnualIncome));
    setUltraMinAum(String(state.settings.classificationThresholds.ultraHniMinAum));
    setUltraMinIncome(String(state.settings.classificationThresholds.ultraHniMinAnnualIncome));
    setAutoSuggest(state.settings.classificationThresholds.autoSuggestOnClientForm);
    setRmColors({ ...DEFAULT_RM_COLORS, ...(state.settings.rmColors || {}) });
  }, [open, state.settings]);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canConfigure) {
      toast.error('Only Admin or Manager can modify AUM ranges and classification thresholds.');
      return;
    }

    const errors = validateAumRangesNonOverlapping(ranges);
    if (errors.length > 0) {
      toast.error(errors[0]);
      return;
    }

    const hAum = Math.max(100000, Number(hniMinAum) || 2500000);
    const uAum = Math.max(hAum + 100000, Number(ultraMinAum) || 20000000);
    const hInc = Math.max(100000, Number(hniMinIncome) || 3000000);
    const uInc = Math.max(hInc + 100000, Number(ultraMinIncome) || 15000000);

    updateSettings({
      ...state.settings,
      aumRanges: ranges,
      rmColors,
      classificationThresholds: {
        hniMinAum: hAum,
        hniMinAnnualIncome: hInc,
        ultraHniMinAum: uAum,
        ultraHniMinAnnualIncome: uInc,
        autoSuggestOnClientForm: autoSuggest,
      },
    });
    toast.success('Updated AUM ranges, classification thresholds, and RM labels.');
    onOpenChange(false);
  };

  const handleResetDefaults = () => {
    setRanges(DEFAULT_AUM_RANGES.map((r) => ({ ...r })));
    setRmColors({ ...DEFAULT_RM_COLORS });
    toast.info('Reset AUM ranges & RM colours to factory defaults (click Save to apply).');
  };

  return (
    <ModalDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Configure AUM Ranges, Classification & RM Labels"
      description="Management settings for non-overlapping AUM brackets, Retail/HNI/Ultra HNI limits, and Relationship Manager colour coding."
      maxWidth="max-w-4xl"
      footer={
        <div className="flex items-center justify-between w-full gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!canConfigure}
            onClick={handleResetDefaults}
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset Default Brackets
          </Button>
          <div className="flex items-center gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => onOpenChange(false)}>
              Close
            </Button>
            {canConfigure && (
              <Button type="button" variant="accent" size="sm" onClick={handleSave}>
                <Save className="w-3.5 h-3.5" />
                Save Configuration
              </Button>
            )}
          </div>
        </div>
      }
    >
      <form onSubmit={handleSave} className="space-y-5 text-xs">
        {!canConfigure && (
          <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 text-amber-900 dark:text-amber-200">
            Read-only preview: Only Admin or Manager roles can update firm-wide AUM thresholds.
          </div>
        )}

        {/* Section 1: Non-Overlapping AUM Range Filters */}
        <div className="space-y-3">
          <div className="flex items-center gap-2 font-semibold text-sm text-[#14243A] dark:text-white">
            <Sliders className="w-4 h-4 text-[#12A89D]" />
            <span>Predefined AUM Filter Ranges (Non-Overlapping)</span>
          </div>
          <p className="text-[11px] text-slate-500">
            Zero AUM (₹0, No Investment) and Missing AUM (N/A) remain separated automatically. Positive brackets use [Min, Max) intervals so boundaries never overlap.
          </p>
          <div className="space-y-2">
            {ranges.map((rng, idx) => (
              <div
                key={rng.id}
                className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center p-2.5 rounded-lg bg-slate-50 dark:bg-[#0F1929] border border-slate-200/80 dark:border-slate-800"
              >
                <div className="sm:col-span-5">
                  <FieldLabel>Label</FieldLabel>
                  <Input
                    value={rng.label}
                    disabled={!canConfigure || rng.kind !== 'bracket'}
                    onChange={(e) =>
                      setRanges((prev) =>
                        prev.map((item, i) => (i === idx ? { ...item, label: e.target.value } : item))
                      )
                    }
                    className="h-8 text-xs"
                  />
                </div>
                {rng.kind === 'bracket' ? (
                  <>
                    <div className="sm:col-span-3">
                      <FieldLabel>Min ₹ ({formatINRCompact(rng.minAmount)})</FieldLabel>
                      <Input
                        type="number"
                        min={0}
                        disabled={!canConfigure}
                        value={rng.minAmount}
                        onChange={(e) => {
                          const v = Math.max(0, Number(e.target.value) || 0);
                          setRanges((prev) =>
                            prev.map((item, i) => (i === idx ? { ...item, minAmount: v } : item))
                          );
                        }}
                        className="h-8 text-xs font-mono-num"
                      />
                    </div>
                    <div className="sm:col-span-4">
                      <FieldLabel>
                        Max ₹ {rng.maxAmount === null ? '(No Upper Limit)' : `(${formatINRCompact(rng.maxAmount)})`}
                      </FieldLabel>
                      <Input
                        type="number"
                        min={0}
                        disabled={!canConfigure}
                        value={rng.maxAmount ?? ''}
                        placeholder="Leave blank for Open-ended"
                        onChange={(e) => {
                          const raw = e.target.value.trim();
                          const nextMax = raw === '' ? null : Math.max(0, Number(raw) || 0);
                          setRanges((prev) =>
                            prev.map((item, i) => (i === idx ? { ...item, maxAmount: nextMax } : item))
                          );
                        }}
                        className="h-8 text-xs font-mono-num"
                      />
                    </div>
                  </>
                ) : (
                  <div className="sm:col-span-7 text-[11px] text-slate-500 pt-4">
                    {rng.kind === 'no_investment'
                      ? 'System bucket: Clients with ₹0 AUM & zero active holdings.'
                      : 'System bucket: Clients with holdings missing valid valuation (N/A).'}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* Section 2: Configurable Classification Thresholds */}
        <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <div className="font-semibold text-sm text-[#14243A] dark:text-white">
                Client Classification Thresholds (Retail / HNI / Ultra HNI)
              </div>
              <p className="text-[11px] text-slate-500">
                Suggested tiers follow configurable thresholds; advisors can manually override with recorded reasons.
              </p>
            </div>
            <ToggleSwitch
              checked={autoSuggest}
              onCheckedChange={(v) => canConfigure && setAutoSuggest(v)}
              ariaLabel="Auto-suggest classification on client form"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <FieldLabel>HNI Min AUM ({formatINRCompact(Number(hniMinAum) || 0)})</FieldLabel>
              <Input
                type="number"
                disabled={!canConfigure}
                value={hniMinAum}
                onChange={(e) => setHniMinAum(e.target.value)}
                className="h-8 text-xs font-mono-num"
              />
            </div>
            <div>
              <FieldLabel>HNI Min Income ({formatINRCompact(Number(hniMinIncome) || 0)})</FieldLabel>
              <Input
                type="number"
                disabled={!canConfigure}
                value={hniMinIncome}
                onChange={(e) => setHniMinIncome(e.target.value)}
                className="h-8 text-xs font-mono-num"
              />
            </div>
            <div>
              <FieldLabel>Ultra HNI Min AUM ({formatINRCompact(Number(ultraMinAum) || 0)})</FieldLabel>
              <Input
                type="number"
                disabled={!canConfigure}
                value={ultraMinAum}
                onChange={(e) => setUltraMinAum(e.target.value)}
                className="h-8 text-xs font-mono-num"
              />
            </div>
            <div>
              <FieldLabel>Ultra HNI Min Income ({formatINRCompact(Number(ultraMinIncome) || 0)})</FieldLabel>
              <Input
                type="number"
                disabled={!canConfigure}
                value={ultraMinIncome}
                onChange={(e) => setUltraMinIncome(e.target.value)}
                className="h-8 text-xs font-mono-num"
              />
            </div>
          </div>
        </div>

        {/* Section 3: RM Colour Labels */}
        <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
          <div className="font-semibold text-sm text-[#14243A] dark:text-white">
            Relationship Manager Colour Labels
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {state.employees.map((emp) => {
              const color = rmColors[emp.id] || getRmColor(emp.id, state.settings);
              return (
                <div
                  key={emp.id}
                  className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-slate-50 dark:bg-[#0F1929] border border-slate-200/80 dark:border-slate-800"
                >
                  <div className="min-w-0">
                    <div className="font-medium truncate text-[#14243A] dark:text-white">{emp.name}</div>
                    <div className="text-[10px] text-slate-400">{emp.role}</div>
                  </div>
                  <input
                    type="color"
                    disabled={!canConfigure}
                    value={color}
                    onChange={(e) => setRmColors((prev) => ({ ...prev, [emp.id]: e.target.value }))}
                    aria-label={`Colour for ${emp.name}`}
                    className="w-7 h-7 rounded cursor-pointer border-0 bg-transparent shrink-0"
                  />
                </div>
              );
            })}
          </div>
        </div>
      </form>
    </ModalDialog>
  );
}
