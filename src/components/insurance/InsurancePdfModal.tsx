import React, { useEffect, useRef, useState } from 'react';
import { Download, Eye, FileText, Printer, ShieldAlert } from 'lucide-react';
import { toast } from 'sonner';
import type { InsuranceProposal } from '@/src/types/insurance';
import { useCRM } from '@/src/context/CRMContext';
import { auditInsurancePdfEvent } from '@/src/lib/insuranceApi';
import {
  downloadInsuranceProposalPdf,
  generateInsuranceProposalPdfBlobUrl,
  type InsurancePdfFormat,
} from '@/src/lib/insurancePdf';
import { Button, ModalDialog, ToggleSwitch } from '@/src/components/ui/primitives';
import { cn } from '@/src/lib/utils';

interface InsurancePdfModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  proposal: InsuranceProposal;
  initialFormat?: InsurancePdfFormat;
  initialBlankMode?: boolean;
  onAuditLogged?: () => void;
}

export function InsurancePdfModal({
  open,
  onOpenChange,
  proposal,
  initialFormat = 'original',
  initialBlankMode = false,
  onAuditLogged,
}: InsurancePdfModalProps) {
  const { activeActor, authorizedFetch, getEmployeeName } = useCRM();
  const [format, setFormat] = useState<InsurancePdfFormat>(initialFormat);
  const [blankMode, setBlankMode] = useState<boolean>(initialBlankMode);
  const [maskSensitive, setMaskSensitive] = useState<boolean>(true);
  const [previewUrl, setPreviewUrl] = useState<string>('');
  const iframeRef = useRef<HTMLIFrameElement | null>(null);

  const isReviewer = activeActor.accessRole === 'Reviewer';
  const advisorName = getEmployeeName(proposal.proposalDetails.assignedAdvisorId);

  useEffect(() => {
    setFormat(initialFormat);
    setBlankMode(initialBlankMode);
  }, [initialFormat, initialBlankMode, open]);

  useEffect(() => {
    if (!open || isReviewer) {
      return;
    }
    const url = generateInsuranceProposalPdfBlobUrl(proposal, {
      format,
      blankMode,
      maskSensitive,
      advisorName,
    });
    setPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return url;
    });
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [open, isReviewer, proposal, format, blankMode, maskSensitive, advisorName]);

  const recordAudit = async (eventType: 'PDF Previewed' | 'PDF Downloaded' | 'PDF Printed') => {
    if (!proposal.id || proposal.id === 'INS-PROP-NEW') return;
    try {
      await auditInsurancePdfEvent(authorizedFetch, proposal.id, {
        eventType,
        format,
        blankMode,
      });
      onAuditLogged?.();
    } catch {
      // ignore if offline or unsaved draft
    }
  };

  const handleDownload = async () => {
    if (isReviewer) {
      toast.error('Reviewers are restricted from downloading full insurance proposal PDFs.');
      return;
    }
    downloadInsuranceProposalPdf(proposal, {
      format,
      blankMode,
      maskSensitive,
      advisorName,
    });
    await recordAudit('PDF Downloaded');
    toast.success(
      `Downloaded ${blankMode ? 'Blank Form' : format === 'original' ? 'Original Form Style' : 'Professional iYojana Proposal'} PDF.`
    );
  };

  const handlePrint = async () => {
    if (isReviewer) {
      toast.error('Reviewers are restricted from printing full insurance proposal PDFs.');
      return;
    }
    try {
      iframeRef.current?.contentWindow?.focus();
      iframeRef.current?.contentWindow?.print();
      await recordAudit('PDF Printed');
    } catch {
      toast.error('Use the Download PDF button if browser print preview is blocked.');
    }
  };

  return (
    <ModalDialog
      open={open}
      onOpenChange={onOpenChange}
      title={`Insurance Proposal PDF Studio · ${proposal.id}`}
      description="Preview, download, or print in Original Form Style (Option A) or Professional iYojana Proposal (Option B)."
      maxWidth="max-w-5xl"
      footer={
        <>
          <Button variant="outline" size="sm" onClick={() => onOpenChange(false)}>
            Close
          </Button>
          {!isReviewer && (
            <>
              <Button variant="outline" size="sm" onClick={handlePrint}>
                <Printer className="w-3.5 h-3.5" />
                Print PDF
              </Button>
              <Button variant="accent" size="sm" onClick={handleDownload}>
                <Download className="w-3.5 h-3.5" />
                Download PDF
              </Button>
            </>
          )}
        </>
      }
    >
      {isReviewer ? (
        <div className="p-6 rounded-xl border border-amber-200 dark:border-amber-800/60 bg-amber-50/70 dark:bg-amber-950/30 flex items-start gap-3">
          <ShieldAlert className="w-5 h-5 text-[#B45309] dark:text-amber-400 shrink-0 mt-0.5" />
          <div className="space-y-1 text-sm">
            <div className="font-semibold text-[#14243A] dark:text-white">
              PDF Export Restricted for Reviewer Role
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              In compliance with medical and personal KYC confidentiality rules, Reviewer accounts can verify uploaded KYC documents inside Step 10 but cannot download or print full insurance proposal PDFs.
            </p>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Format & Export Mode Bar */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 p-3.5 rounded-xl bg-[#F6F8FC] dark:bg-[#0B1320] border border-slate-200 dark:border-slate-800">
            <div className="lg:col-span-6 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setFormat('original')}
                className={cn(
                  'px-3 py-2 rounded-lg border text-xs font-medium flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap',
                  format === 'original'
                    ? 'border-[#12A89D] bg-white dark:bg-[#121E31] text-[#14243A] dark:text-white shadow-xs'
                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-white/60'
                )}
              >
                <FileText className="w-3.5 h-3.5 text-[#12A89D]" />
                Option A: Original Form Style
              </button>
              <button
                type="button"
                onClick={() => setFormat('professional')}
                className={cn(
                  'px-3 py-2 rounded-lg border text-xs font-medium flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap',
                  format === 'professional'
                    ? 'border-[#12A89D] bg-white dark:bg-[#121E31] text-[#14243A] dark:text-white shadow-xs'
                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-white/60'
                )}
              >
                <Eye className="w-3.5 h-3.5 text-[#12A89D]" />
                Option B: Professional iYojana Proposal
              </button>
            </div>

            <div className="lg:col-span-6 flex flex-wrap items-center justify-start lg:justify-end gap-5 text-xs">
              <label className="flex items-center gap-2 cursor-pointer">
                <ToggleSwitch
                  checked={blankMode}
                  onCheckedChange={setBlankMode}
                  ariaLabel="Toggle Blank Form PDF"
                />
                <span className="font-medium text-[#14243A] dark:text-slate-200">
                  Blank Form PDF
                </span>
              </label>

              {!blankMode && (
                <label className="flex items-center gap-2 cursor-pointer">
                  <ToggleSwitch
                    checked={maskSensitive}
                    onCheckedChange={setMaskSensitive}
                    ariaLabel="Mask Sensitive Aadhaar PAN Bank"
                  />
                  <span className="font-medium text-[#14243A] dark:text-slate-200">
                    Mask Aadhaar / PAN / A/c
                  </span>
                </label>
              )}
            </div>
          </div>

          {/* Embedded PDF Preview */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden bg-slate-100 dark:bg-[#0B1320] h-[58vh] min-h-[380px]">
            {previewUrl ? (
              <iframe
                ref={iframeRef}
                title={`Insurance Proposal PDF Preview ${proposal.id}`}
                src={previewUrl}
                className="w-full h-full border-0"
                onLoad={() => {
                  void recordAudit('PDF Previewed');
                }}
              />
            ) : (
              <div className="h-full flex items-center justify-center text-xs text-slate-500">
                Rendering PDF preview...
              </div>
            )}
          </div>
        </div>
      )}
    </ModalDialog>
  );
}
