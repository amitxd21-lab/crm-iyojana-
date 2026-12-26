import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CalendarPlus,
  CheckCircle2,
  Download,
  Eye,
  FileCheck2,
  FileText,
  Lock,
  Plus,
  RefreshCw,
  Save,
  ShieldCheck,
  Trash2,
  Upload,
  UserPlus,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  INSURANCE_DOCUMENT_STATUSES,
  INSURANCE_EMPLOYMENT_TYPES,
  INSURANCE_FAMILY_RELATIONSHIPS,
  INSURANCE_PAYMENT_MODES,
  INSURANCE_PROPOSAL_STATUSES,
  type InsuranceAuditLogEntry,
  type InsuranceDocumentCategory,
  type InsuranceDocumentRecord,
  type InsuranceDocumentStatus,
  type InsuranceMasterConfig,
  type InsurancePolicyTableRow,
  type InsuranceProposal,
  type InsuranceProposalStatus,
  type InsuranceSignatureBox,
} from '@/src/types/insurance';
import { useCRM } from '@/src/context/CRMContext';
import {
  buildProposalDraftFromClient,
  createBlankInsuranceProposal,
  hasMinorNominee,
  validateInsuranceProposalStep,
} from '@/src/lib/insuranceValidators';
import {
  createInsuranceFollowUp,
  createInsuranceProposal,
  fetchInsuranceDocumentFile,
  syncInsuranceProposalToClient,
  transitionInsuranceProposalStatus,
  updateInsuranceDocumentStatus,
  updateInsuranceProposal,
  uploadInsuranceDocument,
  buildGoogleCalendarUrl,
} from '@/src/lib/insuranceApi';
import { formatDateIN, formatDateTimeIN, formatINR, getTodayISO_IST } from '@/src/lib/formatters';
import { calculateAge } from '@/src/lib/validators';
import {
  Button,
  Card,
  FieldLabel,
  Input,
  ModalDialog,
  NativeSelect,
  ProgressBar,
  SemanticStatus,
  Textarea,
} from '@/src/components/ui/primitives';
import { InsurancePdfModal } from '@/src/components/insurance/InsurancePdfModal';
import type { InsurancePdfFormat } from '@/src/lib/insurancePdf';
import { cn } from '@/src/lib/utils';

const STEP_LABELS = [
  '1. Proposal & Policy',
  '2. Personal',
  '3. Employment',
  '4. Nominee & Appointee',
  '5. Financial & Bank',
  '6. Medical',
  '7. Previous Insurance',
  '8. Parent / Spouse',
  '9. Family History',
  '10. Documents',
  '11. Declaration & Sign',
];

function makeEmptyPolicyRow(): InsurancePolicyTableRow {
  return {
    id: `POLROW-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    policyNumber: '',
    branchOrDo: '',
    sumAssured: '',
    planAndTerm: '',
    dateOfCommencement: '',
    paymentMode: 'Yearly',
    orExtraLien: '',
    accidentBenefit: '',
    medicalOrNonMedical: '',
    policyStatus: 'In Force',
  };
}

interface InsuranceProposalWizardProps {
  initialProposal: InsuranceProposal;
  isNew: boolean;
  config: InsuranceMasterConfig;
  initialAuditLogs?: InsuranceAuditLogEntry[];
  onBack: () => void;
  onSavedProposal: (saved: InsuranceProposal, isCreated?: boolean) => void;
}

export function InsuranceProposalWizard({
  initialProposal,
  isNew,
  config,
  initialAuditLogs = [],
  onBack,
  onSavedProposal,
}: InsuranceProposalWizardProps) {
  const {
    state,
    activeActor,
    authorizedFetch,
    refreshFromServer,
    getEmployeeName,
    addClient,
  } = useCRM();

  const [proposal, setProposal] = useState<InsuranceProposal>(initialProposal);
  const [auditLogs, setAuditLogs] = useState<InsuranceAuditLogEntry[]>(initialAuditLogs);
  const [step, setStep] = useState<number>(1);
  const [saving, setSaving] = useState(false);
  const [confirmClientSync, setConfirmClientSync] = useState(false);

  // Quick New Client modal
  const [newClientModalOpen, setNewClientModalOpen] = useState(false);
  const [ncName, setNcName] = useState('');
  const [ncMobile, setNcMobile] = useState('');
  const [ncEmail, setNcEmail] = useState('');
  const [ncDob, setNcDob] = useState('1990-01-15');
  const [ncGender, setNcGender] = useState<'Male' | 'Female' | 'Other'>('Male');
  const [ncMarital, setNcMarital] = useState<'Married' | 'Unmarried'>('Married');
  const [ncCity, setNcCity] = useState('Mumbai');

  // PDF Studio Modal
  const [pdfOpen, setPdfOpen] = useState(false);
  const [pdfFormat, setPdfFormat] = useState<InsurancePdfFormat>('original');
  const [pdfBlank, setPdfBlank] = useState(false);

  // Document Upload / Preview
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const [uploadingCategory, setUploadingCategory] = useState<InsuranceDocumentCategory | null>(null);
  const [previewDoc, setPreviewDoc] = useState<{
    fileName: string;
    mimeType: string;
    dataUrl: string;
  } | null>(null);

  // Workflow Status Transition modal / Policy Issuance
  const [statusModalOpen, setStatusModalOpen] = useState(false);
  const [nextStatus, setNextStatus] = useState<InsuranceProposalStatus>(
    initialProposal.proposalDetails.proposalStatus
  );
  const [issuePolicyNo, setIssuePolicyNo] = useState(initialProposal.proposalDetails.policyNumber || '');
  const [statusRemarks, setStatusRemarks] = useState('');

  // Follow-up Modal
  const [fuModalOpen, setFuModalOpen] = useState(false);
  const [fuType, setFuType] = useState<'Pending Documentation' | 'Medical Appointment' | 'Underwriting Follow-up' | 'Policy Issuance' | 'Premium Due Date' | 'Policy Renewal Date'>('Underwriting Follow-up');
  const [fuTitle, setFuTitle] = useState('');
  const [fuDate, setFuDate] = useState(getTodayISO_IST());
  const [fuPriority, setFuPriority] = useState<'High' | 'Medium' | 'Low'>('High');

  useEffect(() => {
    setProposal(initialProposal);
    setAuditLogs(initialAuditLogs);
    setNextStatus(initialProposal.proposalDetails.proposalStatus);
    setIssuePolicyNo(initialProposal.proposalDetails.policyNumber || '');
  }, [initialProposal, initialAuditLogs]);

  const today = getTodayISO_IST();
  const isReviewer = activeActor.accessRole === 'Reviewer';
  const linkedClient = useMemo(
    () => state.clients.find((c) => c.id === proposal.clientId),
    [state.clients, proposal.clientId]
  );

  const clientAge = calculateAge(proposal.personalDetails.dob, today);
  const minorNomineePresent = hasMinorNominee(proposal, today);
  const totalNominationPct = proposal.nominees.reduce(
    (sum, n) => sum + (Number(n.nominationPct) || 0),
    0
  );

  const activeProviders = useMemo(
    () =>
      config.providers.filter(
        (p) => p.active && p.supportedTypes.includes(proposal.proposalDetails.insuranceType)
      ),
    [config.providers, proposal.proposalDetails.insuranceType]
  );

  const selectedProviderObj = useMemo(
    () => config.providers.find((p) => p.name === proposal.proposalDetails.insuranceProvider),
    [config.providers, proposal.proposalDetails.insuranceProvider]
  );

  const stepIssues = useMemo(
    () =>
      validateInsuranceProposalStep(proposal, step, {
        allowDraftPartial: proposal.proposalDetails.proposalStatus === 'Draft',
        refDateISO: today,
      }),
    [proposal, step, today]
  );

  const handleSelectClient = (clientId: string) => {
    if (!clientId) {
      setProposal((prev) => ({ ...prev, clientId: '' }));
      return;
    }
    const c = state.clients.find((cl) => cl.id === clientId);
    if (!c) return;
    const invs = state.investments.filter((i) => i.clientId === c.id);
    const populated = buildProposalDraftFromClient(c, invs, {
      ...proposal,
      clientId: c.id,
    });
    setProposal(populated);
    toast.success(`Auto-populated available fields from Client Master (${c.fullName}).`);
  };

  const handleCreateQuickClient = (e: React.FormEvent) => {
    e.preventDefault();
    if (!ncName.trim() || !ncMobile.trim()) {
      toast.error('Client Full Name and Mobile Number are required.');
      return;
    }
    const created = addClient({
      fullName: ncName.trim(),
      mobile: ncMobile.trim(),
      email: ncEmail.trim() || `${ncName.trim().toLowerCase().replace(/\s+/g, '.')}@example.in`,
      dob: ncDob,
      gender: ncGender,
      maritalStatus: ncMarital,
      city: ncCity.trim() || 'Mumbai',
      relationshipManagerId: activeActor.employeeId,
      clientStatus: 'New',
      segment: 'Retail',
    });
    const populated = buildProposalDraftFromClient(created, [], {
      ...proposal,
      clientId: created.id,
    });
    setProposal(populated);
    setNewClientModalOpen(false);
    setNcName('');
    setNcMobile('');
    setNcEmail('');
    toast.success(`Created Client ${created.id} (${created.fullName}) and linked to proposal.`);
  };

  const handleSave = async (overrideStatus?: InsuranceProposalStatus) => {
    if (isReviewer) {
      toast.error('Reviewers have read-only proposal access; verify documents in Step 10.');
      return;
    }
    const payloadToSave: InsuranceProposal = overrideStatus
      ? {
          ...proposal,
          proposalDetails: { ...proposal.proposalDetails, proposalStatus: overrideStatus },
        }
      : proposal;

    setSaving(true);
    try {
      if (isNew || proposal.id === 'INS-PROP-NEW') {
        const res = await createInsuranceProposal(authorizedFetch, {
          proposal: payloadToSave,
        });
        setProposal(res.proposal);
        await refreshFromServer();
        onSavedProposal(res.proposal, true);
        toast.success(`Saved new proposal ${res.proposal.id}.`);
      } else {
        const res = await updateInsuranceProposal(authorizedFetch, proposal.id, {
          proposal: payloadToSave,
          confirmClientSync,
        });
        setProposal(res.proposal);
        setAuditLogs(res.auditLogs);
        setConfirmClientSync(false);
        if (res.clientSynced) {
          await refreshFromServer();
          toast.success(`Saved ${res.proposal.id} and synced updates to Client Master.`);
        } else {
          toast.success(`Saved changes to ${res.proposal.id}.`);
        }
        onSavedProposal(res.proposal, false);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to save proposal.');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmedSyncToClient = async () => {
    if (!proposal.clientId || isNew || proposal.id === 'INS-PROP-NEW') {
      toast.error('Save this proposal with a linked client first before syncing to Client Master.');
      return;
    }
    try {
      await syncInsuranceProposalToClient(authorizedFetch, proposal.id);
      await refreshFromServer();
      toast.success(`Confirmed non-destructive update to Client Master (${proposal.clientId}).`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Sync to Client Master failed.');
    }
  };

  const handlePhotoSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!['image/jpeg', 'image/png'].includes(file.type)) {
      toast.error('Photograph must be JPG, JPEG, or PNG.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast.error('Photograph size must be 5 MB or less.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      setProposal((prev) => ({
        ...prev,
        personalDetails: {
          ...prev.personalDetails,
          photographDataUrl: dataUrl,
          photographFileName: file.name,
        },
      }));
      toast.success('Client photograph attached to proposal.');
    };
    reader.readAsDataURL(file);
  };

  const handleDocumentFileChosen = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const category = uploadingCategory;
    e.target.value = '';
    setUploadingCategory(null);
    if (!file || !category) return;

    if (!['application/pdf', 'image/jpeg', 'image/png'].includes(file.type)) {
      toast.error('Only PDF, JPG, JPEG, and PNG files are permitted.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast.error('Maximum allowed file size is 5 MB.');
      return;
    }

    if (isNew || proposal.id === 'INS-PROP-NEW') {
      toast.error('Please click "Save Draft" once before uploading document files.');
      return;
    }

    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const dataUrl = String(reader.result || '');
        const res = await uploadInsuranceDocument(authorizedFetch, proposal.id, {
          category,
          fileName: file.name,
          mimeType: file.type,
          fileBase64: dataUrl,
        });
        setProposal(res.proposal);
        setAuditLogs(res.auditLogs);
        onSavedProposal(res.proposal, false);
        toast.success(`Uploaded "${file.name}" for ${category}.`);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Document upload failed.');
      }
    };
    reader.readAsDataURL(file);
  };

  const handleDocVerificationChange = async (
    doc: InsuranceDocumentRecord,
    status: InsuranceDocumentStatus
  ) => {
    if (isNew || proposal.id === 'INS-PROP-NEW') {
      setProposal((prev) => ({
        ...prev,
        documents: prev.documents.map((d) => (d.id === doc.id ? { ...d, status } : d)),
      }));
      return;
    }
    try {
      const res = await updateInsuranceDocumentStatus(authorizedFetch, proposal.id, doc.id, {
        status,
        remarks: doc.remarks,
      });
      setProposal(res.proposal);
      setAuditLogs(res.auditLogs);
      onSavedProposal(res.proposal, false);
      toast.success(`${doc.category} marked as ${status}.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to update document status.');
    }
  };

  const handlePreviewOrDownloadDoc = async (doc: InsuranceDocumentRecord, download: boolean) => {
    try {
      const res = await fetchInsuranceDocumentFile(authorizedFetch, proposal.id, doc.id);
      const dataUrl = `data:${res.mimeType};base64,${res.fileBase64}`;
      if (download) {
        const a = document.createElement('a');
        a.href = dataUrl;
        a.download = res.fileName;
        a.click();
      } else {
        setPreviewDoc({
          fileName: res.fileName,
          mimeType: res.mimeType,
          dataUrl,
        });
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to retrieve stored document.');
    }
  };

  const handleStatusTransition = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isNew || proposal.id === 'INS-PROP-NEW') {
      toast.error('Save the proposal before updating workflow status.');
      return;
    }
    try {
      const res = await transitionInsuranceProposalStatus(authorizedFetch, proposal.id, {
        toStatus: nextStatus,
        policyNumber: issuePolicyNo.trim() || undefined,
        remarks: statusRemarks.trim() || `Status updated to ${nextStatus}`,
      });
      setProposal(res.proposal);
      setAuditLogs(res.auditLogs);
      setStatusModalOpen(false);
      onSavedProposal(res.proposal, false);
      if (res.issuedPolicy) {
        await refreshFromServer();
        toast.success(`Policy ${res.issuedPolicy.policyNumber} issued & synced to Client Portfolio!`);
      } else {
        toast.success(`Proposal moved to "${nextStatus}".`);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Status transition failed validation.');
    }
  };

  const handleScheduleFollowUp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isNew || proposal.id === 'INS-PROP-NEW') {
      toast.error('Save the proposal first to schedule a synced follow-up.');
      return;
    }
    try {
      const res = await createInsuranceFollowUp(authorizedFetch, proposal.id, {
        followUpType: fuType,
        title: fuTitle.trim() || `${fuType} · ${proposal.personalDetails.fullName || proposal.id}`,
        dueDate: fuDate,
        assignedToId: proposal.proposalDetails.assignedAdvisorId || activeActor.employeeId,
        priority: fuPriority,
      });
      await refreshFromServer();
      setFuModalOpen(false);
      setFuTitle('');
      toast.success(`Follow-up created and synced to Task Master (${res.syncedTask.id}).`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to create follow-up.');
    }
  };

  const updateSignatureBox = (
    key: 'proposerSignature' | 'lifeAssuredSignature' | 'parentGuardianSignature' | 'witnessAdvisorSignature',
    patch: Partial<InsuranceSignatureBox>
  ) => {
    setProposal((prev) => ({
      ...prev,
      signatures: {
        ...prev.signatures,
        [key]: {
          ...prev.signatures[key],
          ...patch,
        },
      },
    }));
  };

  const completedStepsCount = useMemo(() => {
    let done = 0;
    if (proposal.proposalDetails.insuranceProvider && proposal.proposalDetails.sumProposed) done++;
    if (proposal.personalDetails.fullName && proposal.personalDetails.dob) done++;
    if (proposal.employmentDetails.occupation) done++;
    if (proposal.nominees.some((n) => n.fullName) && Math.abs(totalNominationPct - 100) < 0.1) done++;
    if (proposal.bankDetails.bankName || proposal.bankDetails.selfIncome) done++;
    if (proposal.medicalDetails.heightCm || proposal.medicalDetails.enteredByAuthorizedPersonName) done++;
    if (proposal.previousInsurance.length > 0) done++;
    if (proposal.parentOrSpouseInsurance.applicable || proposal.parentOrSpouseInsurance.policies.length > 0) done++;
    if (proposal.familyHistory.some((f) => f.name)) done++;
    if (proposal.documents.some((d) => d.status === 'Uploaded' || d.status === 'Verified')) done++;
    if (proposal.signatures.consentCaptured && proposal.signatures.declarationAccepted) done++;
    return done;
  }, [proposal, totalNominationPct]);

  return (
    <div className="space-y-5">
      {/* Top Action Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <Button variant="outline" size="sm" onClick={onBack}>
            <ArrowLeft className="w-3.5 h-3.5" />
            Insurance Master
          </Button>
          <div>
            <div className="flex items-center gap-2.5 flex-wrap">
              <h1 className="text-xl font-bold text-[#14243A] dark:text-white font-display">
                {isNew && proposal.id === 'INS-PROP-NEW'
                  ? 'New Digital Insurance Proposal'
                  : proposal.personalDetails.fullName || proposal.id}
              </h1>
              <span className="text-xs font-mono-num text-[#12A89D] font-semibold">{proposal.id}</span>
              <span className="text-xs text-slate-400">·</span>
              <SemanticStatus
                label={proposal.proposalDetails.proposalStatus}
                tone={
                  proposal.proposalDetails.proposalStatus === 'Policy Issued' ||
                  proposal.proposalDetails.proposalStatus === 'Approved'
                    ? 'green'
                    : proposal.proposalDetails.proposalStatus === 'Rejected' ||
                      proposal.proposalDetails.proposalStatus === 'Cancelled'
                    ? 'red'
                    : proposal.proposalDetails.proposalStatus === 'Draft'
                    ? 'neutral'
                    : 'amber'
                }
              />
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {proposal.proposalDetails.insuranceProvider} · {proposal.proposalDetails.insuranceType} ·{' '}
              {completedStepsCount}/11 sections populated
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {!isNew && proposal.id !== 'INS-PROP-NEW' && !isReviewer && (
            <>
              <Button variant="outline" size="sm" onClick={() => setFuModalOpen(true)}>
                <CalendarPlus className="w-3.5 h-3.5" />
                Follow-up
              </Button>
              <Button variant="outline" size="sm" onClick={() => setStatusModalOpen(true)}>
                <RefreshCw className="w-3.5 h-3.5" />
                Update Status
              </Button>
            </>
          )}
          {!isReviewer && (
            <>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setPdfFormat('original');
                  setPdfBlank(false);
                  setPdfOpen(true);
                }}
              >
                <FileText className="w-3.5 h-3.5" />
                PDF Preview / Export
              </Button>
              <Button variant="accent" size="sm" disabled={saving} onClick={() => handleSave()}>
                <Save className="w-3.5 h-3.5" />
                {saving ? 'Saving...' : 'Save Proposal'}
              </Button>
            </>
          )}
        </div>
      </div>

      {/* Client Master Relational Integration Card */}
      <Card className="p-4">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-end">
          <div className="lg:col-span-5">
            <FieldLabel>Linked Client Master Record (No Duplicate Entry)</FieldLabel>
            <div className="flex items-center gap-2">
              <NativeSelect
                value={proposal.clientId}
                disabled={isReviewer}
                onChange={(e) => handleSelectClient(e.target.value)}
              >
                <option value="">-- Select Existing Client from Client Master --</option>
                {state.clients
                  .filter((c) => !c.isArchived)
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.id} · {c.fullName} ({c.segment})
                    </option>
                  ))}
              </NativeSelect>
              {!isReviewer && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setNewClientModalOpen(true)}
                  title="Create new Client Master record without leaving Insurance Master"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  New Client
                </Button>
              )}
            </div>
          </div>

          <div className="lg:col-span-4 text-xs text-slate-600 dark:text-slate-300 space-y-0.5">
            {linkedClient ? (
              <>
                <div className="font-medium text-[#14243A] dark:text-white">
                  {linkedClient.fullName} · RM: {getEmployeeName(linkedClient.assignments.primaryRmId)}
                </div>
                <div className="text-[11px] text-slate-500">
                  KYC: {linkedClient.kycDetails.kycStatus} · Family: {linkedClient.familyMembers.length} · Nominees:{' '}
                  {linkedClient.nominees.length} · Existing Policies:{' '}
                  {
                    state.investments.filter(
                      (i) =>
                        i.clientId === linkedClient.id &&
                        (i.productCategory === 'Life Insurance' ||
                          i.productCategory === 'Health Insurance' ||
                          i.productCategory === 'Insurance')
                    ).length
                  }
                </div>
              </>
            ) : (
              <div className="text-slate-500">
                Select a client to auto-fill personal, family, nominee, financial, and existing policy history.
              </div>
            )}
          </div>

          <div className="lg:col-span-3 flex items-center justify-start lg:justify-end gap-2">
            {linkedClient && !isReviewer && (
              <>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => handleSelectClient(linkedClient.id)}
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Pull Missing
                </Button>
                {!isNew && proposal.id !== 'INS-PROP-NEW' && (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={handleConfirmedSyncToClient}
                  >
                    Sync to Client
                  </Button>
                )}
              </>
            )}
          </div>
        </div>
      </Card>

      {/* 11-Step Navigator */}
      <Card className="p-3">
        <div className="flex items-center justify-between mb-2.5 text-xs">
          <span className="font-semibold text-[#14243A] dark:text-white">
            Step {step} of 11 — {STEP_LABELS[step - 1].replace(/^\d+\.\s*/, '')}
          </span>
          <span className="font-mono-num text-slate-500">
            {Math.round((completedStepsCount / 11) * 100)}% Completed
          </span>
        </div>
        <ProgressBar value={(completedStepsCount / 11) * 100} tone="teal" className="mb-3" />
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {STEP_LABELS.map((label, idx) => {
            const num = idx + 1;
            const active = num === step;
            return (
              <button
                key={label}
                type="button"
                onClick={() => setStep(num)}
                className={cn(
                  'px-2.5 py-1.5 rounded-lg text-[11px] font-medium whitespace-nowrap shrink-0 border transition-colors cursor-pointer',
                  active
                    ? 'bg-[#14243A] text-white border-[#14243A] dark:bg-[#12A89D] dark:border-[#12A89D]'
                    : 'bg-[#F6F8FC] dark:bg-[#0B1320] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:border-[#12A89D]'
                )}
              >
                {label}
              </button>
            );
          })}
        </div>
      </Card>

      {/* Current Step Validation Notice */}
      {stepIssues.length > 0 && (
        <Card className="p-3 bg-amber-50/70 dark:bg-amber-950/25 border-amber-200 dark:border-amber-800/50">
          <div className="flex items-start gap-2 text-xs text-amber-900 dark:text-amber-200">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <div>
              <span className="font-semibold">Attention on Step {step}:</span>{' '}
              {stepIssues.map((i) => i.message).join(' · ')}
            </div>
          </div>
        </Card>
      )}

      {/* Main Step Form Content */}
      <Card className="p-5">
        {/* STEP 1: Proposal & Policy Details */}
        {step === 1 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <FieldLabel>Proposal ID</FieldLabel>
              <Input value={proposal.id} disabled className="font-mono-num" />
            </div>
            <div>
              <FieldLabel required>Insurance Type</FieldLabel>
              <NativeSelect
                value={proposal.proposalDetails.insuranceType}
                disabled={isReviewer}
                onChange={(e) => {
                  const nextType = e.target.value as 'Life Insurance' | 'Health Insurance';
                  const firstProv = config.providers.find(
                    (p) => p.active && p.supportedTypes.includes(nextType)
                  );
                  setProposal((prev) => ({
                    ...prev,
                    proposalDetails: {
                      ...prev.proposalDetails,
                      insuranceType: nextType,
                      insuranceProvider: firstProv?.name || prev.proposalDetails.insuranceProvider,
                    },
                  }));
                }}
              >
                <option value="Life Insurance">Life Insurance</option>
                <option value="Health Insurance">Health Insurance</option>
              </NativeSelect>
            </div>
            <div>
              <FieldLabel required>Insurance Provider</FieldLabel>
              <NativeSelect
                value={proposal.proposalDetails.insuranceProvider}
                disabled={isReviewer}
                onChange={(e) =>
                  setProposal((prev) => ({
                    ...prev,
                    proposalDetails: { ...prev.proposalDetails, insuranceProvider: e.target.value },
                  }))
                }
              >
                {activeProviders.map((p) => (
                  <option key={p.id} value={p.name}>
                    {p.name}
                  </option>
                ))}
                {!activeProviders.some((p) => p.name === proposal.proposalDetails.insuranceProvider) && (
                  <option value={proposal.proposalDetails.insuranceProvider}>
                    {proposal.proposalDetails.insuranceProvider}
                  </option>
                )}
              </NativeSelect>
            </div>

            <div>
              <FieldLabel required>Plan and Term</FieldLabel>
              <Input
                list="provider-plan-suggestions"
                value={proposal.proposalDetails.planAndTerm}
                disabled={isReviewer}
                placeholder="e.g., Jeevan Lakshya (Plan 933) · 20 Yrs"
                onChange={(e) =>
                  setProposal((prev) => ({
                    ...prev,
                    proposalDetails: { ...prev.proposalDetails, planAndTerm: e.target.value },
                  }))
                }
              />
              <datalist id="provider-plan-suggestions">
                {(selectedProviderObj?.plans || []).map((pl) => (
                  <option key={pl} value={pl} />
                ))}
              </datalist>
            </div>

            <div>
              <FieldLabel required>Sum Proposed (INR)</FieldLabel>
              <Input
                type="number"
                min={0}
                value={proposal.proposalDetails.sumProposed}
                disabled={isReviewer}
                className="font-mono-num"
                placeholder="e.g., 2500000"
                onChange={(e) =>
                  setProposal((prev) => ({
                    ...prev,
                    proposalDetails: {
                      ...prev.proposalDetails,
                      sumProposed: e.target.value === '' ? '' : Number(e.target.value),
                    },
                  }))
                }
              />
            </div>

            <div>
              <FieldLabel required>Premium (INR)</FieldLabel>
              <Input
                type="number"
                min={0}
                value={proposal.proposalDetails.premium}
                disabled={isReviewer}
                className="font-mono-num"
                placeholder="e.g., 85000"
                onChange={(e) =>
                  setProposal((prev) => ({
                    ...prev,
                    proposalDetails: {
                      ...prev.proposalDetails,
                      premium: e.target.value === '' ? '' : Number(e.target.value),
                    },
                  }))
                }
              />
            </div>

            <div>
              <FieldLabel>BOC Number (Legacy Insurer Ref)</FieldLabel>
              <Input
                value={proposal.proposalDetails.bocNumber}
                disabled={isReviewer}
                placeholder="e.g., BOC-MUM-2026-1042"
                onChange={(e) =>
                  setProposal((prev) => ({
                    ...prev,
                    proposalDetails: { ...prev.proposalDetails, bocNumber: e.target.value },
                  }))
                }
              />
            </div>

            <div>
              <FieldLabel>Payment Date</FieldLabel>
              <Input
                type="date"
                value={proposal.proposalDetails.paymentDate}
                disabled={isReviewer}
                onChange={(e) =>
                  setProposal((prev) => ({
                    ...prev,
                    proposalDetails: { ...prev.proposalDetails, paymentDate: e.target.value },
                  }))
                }
              />
            </div>

            <div>
              <FieldLabel>Policy Number</FieldLabel>
              <Input
                value={proposal.proposalDetails.policyNumber}
                disabled={isReviewer}
                placeholder="Assigned upon policy issuance"
                onChange={(e) =>
                  setProposal((prev) => ({
                    ...prev,
                    proposalDetails: { ...prev.proposalDetails, policyNumber: e.target.value },
                  }))
                }
              />
            </div>

            <div>
              <FieldLabel>Payment Mode</FieldLabel>
              <NativeSelect
                value={proposal.proposalDetails.paymentMode}
                disabled={isReviewer}
                onChange={(e) =>
                  setProposal((prev) => ({
                    ...prev,
                    proposalDetails: {
                      ...prev.proposalDetails,
                      paymentMode: e.target.value as InsuranceProposal['proposalDetails']['paymentMode'],
                    },
                  }))
                }
              >
                {INSURANCE_PAYMENT_MODES.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </NativeSelect>
            </div>

            <div>
              <FieldLabel>Policy Term (Years)</FieldLabel>
              <Input
                type="number"
                min={1}
                value={proposal.proposalDetails.policyTerm}
                disabled={isReviewer}
                className="font-mono-num"
                onChange={(e) =>
                  setProposal((prev) => ({
                    ...prev,
                    proposalDetails: {
                      ...prev.proposalDetails,
                      policyTerm: e.target.value === '' ? '' : Number(e.target.value),
                    },
                  }))
                }
              />
            </div>

            <div>
              <FieldLabel>Premium Payment Term (Years)</FieldLabel>
              <Input
                type="number"
                min={1}
                value={proposal.proposalDetails.premiumPaymentTerm}
                disabled={isReviewer}
                className="font-mono-num"
                onChange={(e) =>
                  setProposal((prev) => ({
                    ...prev,
                    proposalDetails: {
                      ...prev.proposalDetails,
                      premiumPaymentTerm: e.target.value === '' ? '' : Number(e.target.value),
                    },
                  }))
                }
              />
            </div>

            <div>
              <FieldLabel>Assigned Advisor</FieldLabel>
              <NativeSelect
                value={proposal.proposalDetails.assignedAdvisorId}
                disabled={isReviewer}
                onChange={(e) =>
                  setProposal((prev) => ({
                    ...prev,
                    proposalDetails: { ...prev.proposalDetails, assignedAdvisorId: e.target.value },
                  }))
                }
              >
                {state.employees.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.name} ({emp.role})
                  </option>
                ))}
              </NativeSelect>
            </div>

            <div>
              <FieldLabel>Proposal Status</FieldLabel>
              <NativeSelect
                value={proposal.proposalDetails.proposalStatus}
                disabled={isReviewer}
                onChange={(e) =>
                  setProposal((prev) => ({
                    ...prev,
                    proposalDetails: {
                      ...prev.proposalDetails,
                      proposalStatus: e.target.value as InsuranceProposalStatus,
                    },
                  }))
                }
              >
                {INSURANCE_PROPOSAL_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </NativeSelect>
            </div>
          </div>
        )}

        {/* STEP 2: Personal Information */}
        {step === 2 && (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-3.5 rounded-xl bg-[#F6F8FC] dark:bg-[#0B1320] border border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-3.5">
                <div className="w-16 h-20 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-[#121E31] overflow-hidden flex items-center justify-center shrink-0">
                  {proposal.personalDetails.photographDataUrl ? (
                    <img
                      src={proposal.personalDetails.photographDataUrl}
                      alt="Proposer Photograph"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <span className="text-[10px] text-slate-400 text-center px-1">Photo Box</span>
                  )}
                </div>
                <div className="text-xs">
                  <div className="font-semibold text-[#14243A] dark:text-white">
                    Passport Photograph Upload
                  </div>
                  <div className="text-slate-500 mt-0.5">
                    {proposal.personalDetails.photographFileName || 'JPG or PNG up to 5 MB · Embedded in PDF top-right'}
                  </div>
                  {!isReviewer && (
                    <div className="mt-2 flex items-center gap-2">
                      <input
                        ref={photoInputRef}
                        type="file"
                        accept=".jpg,.jpeg,.png"
                        className="hidden"
                        onChange={handlePhotoSelect}
                      />
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => photoInputRef.current?.click()}
                      >
                        <Upload className="w-3.5 h-3.5" />
                        Upload Photograph
                      </Button>
                    </div>
                  )}
                </div>
              </div>
              {clientAge !== null && (
                <div className="text-xs font-mono-num px-3 py-1.5 rounded-lg bg-white dark:bg-[#121E31] border border-slate-200 dark:border-slate-700">
                  Calculated Age: <strong>{clientAge} Years</strong>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <div>
                <FieldLabel required>Full Name</FieldLabel>
                <Input
                  value={proposal.personalDetails.fullName}
                  disabled={isReviewer}
                  onChange={(e) =>
                    setProposal((prev) => ({
                      ...prev,
                      personalDetails: { ...prev.personalDetails, fullName: e.target.value },
                    }))
                  }
                />
              </div>
              <div>
                <FieldLabel required>Gender</FieldLabel>
                <NativeSelect
                  value={proposal.personalDetails.gender}
                  disabled={isReviewer}
                  onChange={(e) =>
                    setProposal((prev) => ({
                      ...prev,
                      personalDetails: {
                        ...prev.personalDetails,
                        gender: e.target.value as 'Male' | 'Female' | 'Other' | '',
                      },
                      medicalDetails: {
                        ...prev.medicalDetails,
                        femaleQuestionsApplicable: e.target.value === 'Female',
                      },
                    }))
                  }
                >
                  <option value="">-- Select Gender --</option>
                  <option value="Male">Male</option>
                  <option value="Female">Female</option>
                  <option value="Other">Other</option>
                </NativeSelect>
              </div>
              <div>
                <FieldLabel required>Date of Birth</FieldLabel>
                <Input
                  type="date"
                  value={proposal.personalDetails.dob}
                  disabled={isReviewer}
                  onChange={(e) =>
                    setProposal((prev) => ({
                      ...prev,
                      personalDetails: { ...prev.personalDetails, dob: e.target.value },
                    }))
                  }
                />
              </div>

              <div>
                <FieldLabel required>Marital Status</FieldLabel>
                <NativeSelect
                  value={proposal.personalDetails.maritalStatus}
                  disabled={isReviewer}
                  onChange={(e) =>
                    setProposal((prev) => ({
                      ...prev,
                      personalDetails: {
                        ...prev.personalDetails,
                        maritalStatus: e.target.value as 'Married' | 'Unmarried',
                      },
                    }))
                  }
                >
                  <option value="Married">Married</option>
                  <option value="Unmarried">Unmarried</option>
                </NativeSelect>
              </div>

              {proposal.personalDetails.maritalStatus === 'Married' && (
                <div>
                  <FieldLabel required>Spouse Full Name</FieldLabel>
                  <Input
                    value={proposal.personalDetails.spouseFullName}
                    disabled={isReviewer}
                    onChange={(e) =>
                      setProposal((prev) => ({
                        ...prev,
                        personalDetails: { ...prev.personalDetails, spouseFullName: e.target.value },
                      }))
                    }
                  />
                </div>
              )}

              <div>
                <FieldLabel>Father&apos;s Name</FieldLabel>
                <Input
                  value={proposal.personalDetails.fatherName}
                  disabled={isReviewer}
                  onChange={(e) =>
                    setProposal((prev) => ({
                      ...prev,
                      personalDetails: { ...prev.personalDetails, fatherName: e.target.value },
                    }))
                  }
                />
              </div>
              <div>
                <FieldLabel>Mother&apos;s Name</FieldLabel>
                <Input
                  value={proposal.personalDetails.motherName}
                  disabled={isReviewer}
                  onChange={(e) =>
                    setProposal((prev) => ({
                      ...prev,
                      personalDetails: { ...prev.personalDetails, motherName: e.target.value },
                    }))
                  }
                />
              </div>

              <div className="sm:col-span-2 lg:col-span-3">
                <FieldLabel>Residential Address</FieldLabel>
                <Input
                  value={proposal.personalDetails.residentialAddress}
                  disabled={isReviewer}
                  onChange={(e) =>
                    setProposal((prev) => ({
                      ...prev,
                      personalDetails: { ...prev.personalDetails, residentialAddress: e.target.value },
                    }))
                  }
                />
              </div>

              <div>
                <FieldLabel>Aadhaar Number (Encrypted at Rest)</FieldLabel>
                <Input
                  value={proposal.personalDetails.aadhaarNumber}
                  disabled={isReviewer}
                  className="font-mono-num"
                  placeholder="12-digit Aadhaar or masked XXXX-XXXX-1234"
                  onChange={(e) =>
                    setProposal((prev) => ({
                      ...prev,
                      personalDetails: { ...prev.personalDetails, aadhaarNumber: e.target.value },
                    }))
                  }
                />
              </div>
              <div>
                <FieldLabel>PAN Number (Encrypted at Rest)</FieldLabel>
                <Input
                  value={proposal.personalDetails.panNumber}
                  disabled={isReviewer}
                  className="font-mono-num uppercase"
                  placeholder="e.g., ABCDE1234F"
                  onChange={(e) =>
                    setProposal((prev) => ({
                      ...prev,
                      personalDetails: {
                        ...prev.personalDetails,
                        panNumber: e.target.value.toUpperCase(),
                      },
                    }))
                  }
                />
              </div>
              <div>
                <FieldLabel>Telephone / Mobile</FieldLabel>
                <Input
                  value={proposal.personalDetails.mobile}
                  disabled={isReviewer}
                  className="font-mono-num"
                  onChange={(e) =>
                    setProposal((prev) => ({
                      ...prev,
                      personalDetails: { ...prev.personalDetails, mobile: e.target.value },
                    }))
                  }
                />
              </div>

              <div>
                <FieldLabel>Email ID</FieldLabel>
                <Input
                  type="email"
                  value={proposal.personalDetails.email}
                  disabled={isReviewer}
                  onChange={(e) =>
                    setProposal((prev) => ({
                      ...prev,
                      personalDetails: { ...prev.personalDetails, email: e.target.value },
                    }))
                  }
                />
              </div>
              <div>
                <FieldLabel>Place of Birth</FieldLabel>
                <Input
                  value={proposal.personalDetails.placeOfBirth}
                  disabled={isReviewer}
                  onChange={(e) =>
                    setProposal((prev) => ({
                      ...prev,
                      personalDetails: { ...prev.personalDetails, placeOfBirth: e.target.value },
                    }))
                  }
                />
              </div>
              <div>
                <FieldLabel>Educational Qualification</FieldLabel>
                <Input
                  value={proposal.personalDetails.educationalQualification}
                  disabled={isReviewer}
                  placeholder="e.g., MBA Finance, B.Tech"
                  onChange={(e) =>
                    setProposal((prev) => ({
                      ...prev,
                      personalDetails: {
                        ...prev.personalDetails,
                        educationalQualification: e.target.value,
                      },
                    }))
                  }
                />
              </div>
            </div>
          </div>
        )}

        {/* STEP 3: Employment Information */}
        {step === 3 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <FieldLabel>Employment Type</FieldLabel>
              <NativeSelect
                value={proposal.employmentDetails.employmentType}
                disabled={isReviewer}
                onChange={(e) =>
                  setProposal((prev) => ({
                    ...prev,
                    employmentDetails: {
                      ...prev.employmentDetails,
                      employmentType: e.target.value as InsuranceProposal['employmentDetails']['employmentType'],
                    },
                  }))
                }
              >
                <option value="">-- Select Employment Type --</option>
                {INSURANCE_EMPLOYMENT_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </NativeSelect>
            </div>
            <div>
              <FieldLabel>Occupation</FieldLabel>
              <Input
                value={proposal.employmentDetails.occupation}
                disabled={isReviewer}
                onChange={(e) =>
                  setProposal((prev) => ({
                    ...prev,
                    employmentDetails: { ...prev.employmentDetails, occupation: e.target.value },
                  }))
                }
              />
            </div>
            <div>
              <FieldLabel>Nature of Duties</FieldLabel>
              <Input
                value={proposal.employmentDetails.natureOfDuties}
                disabled={isReviewer}
                placeholder="e.g., Desk Advisory / Manufacturing Operations"
                onChange={(e) =>
                  setProposal((prev) => ({
                    ...prev,
                    employmentDetails: { ...prev.employmentDetails, natureOfDuties: e.target.value },
                  }))
                }
              />
            </div>

            <div>
              <FieldLabel>Length of Service</FieldLabel>
              <Input
                value={proposal.employmentDetails.lengthOfService}
                disabled={isReviewer}
                placeholder="e.g., 12 Years"
                onChange={(e) =>
                  setProposal((prev) => ({
                    ...prev,
                    employmentDetails: { ...prev.employmentDetails, lengthOfService: e.target.value },
                  }))
                }
              />
            </div>
            <div>
              <FieldLabel>Employer Name</FieldLabel>
              <Input
                value={proposal.employmentDetails.employerName}
                disabled={isReviewer}
                onChange={(e) =>
                  setProposal((prev) => ({
                    ...prev,
                    employmentDetails: { ...prev.employmentDetails, employerName: e.target.value },
                  }))
                }
              />
            </div>
            <div>
              <FieldLabel>Designation</FieldLabel>
              <Input
                value={proposal.employmentDetails.designation}
                disabled={isReviewer}
                onChange={(e) =>
                  setProposal((prev) => ({
                    ...prev,
                    employmentDetails: { ...prev.employmentDetails, designation: e.target.value },
                  }))
                }
              />
            </div>

            <div className="sm:col-span-2 lg:col-span-3">
              <FieldLabel>Employer Office Address</FieldLabel>
              <Input
                value={proposal.employmentDetails.employerOfficeAddress}
                disabled={isReviewer}
                onChange={(e) =>
                  setProposal((prev) => ({
                    ...prev,
                    employmentDetails: {
                      ...prev.employmentDetails,
                      employerOfficeAddress: e.target.value,
                    },
                  }))
                }
              />
            </div>

            <div>
              <FieldLabel>Department</FieldLabel>
              <Input
                value={proposal.employmentDetails.department}
                disabled={isReviewer}
                onChange={(e) =>
                  setProposal((prev) => ({
                    ...prev,
                    employmentDetails: { ...prev.employmentDetails, department: e.target.value },
                  }))
                }
              />
            </div>
            <div>
              <FieldLabel>Employee Number</FieldLabel>
              <Input
                value={proposal.employmentDetails.employeeNumber}
                disabled={isReviewer}
                className="font-mono-num"
                onChange={(e) =>
                  setProposal((prev) => ({
                    ...prev,
                    employmentDetails: { ...prev.employmentDetails, employeeNumber: e.target.value },
                  }))
                }
              />
            </div>
            <div>
              <FieldLabel>PA Code Department (SSS / Salary Saving Ref)</FieldLabel>
              <Input
                value={proposal.employmentDetails.paCodeDepartment}
                disabled={isReviewer}
                onChange={(e) =>
                  setProposal((prev) => ({
                    ...prev,
                    employmentDetails: {
                      ...prev.employmentDetails,
                      paCodeDepartment: e.target.value,
                    },
                  }))
                }
              />
            </div>
          </div>
        )}

        {/* STEP 4: Nominee & Appointee */}
        {step === 4 && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-[#14243A] dark:text-white">
                  Nominees (Section 39 · Must Total 100%)
                </h3>
                <p className="text-xs text-slate-500">
                  Current Allocation:{' '}
                  <strong className={cn('font-mono-num', Math.abs(totalNominationPct - 100) < 0.1 ? 'text-[#15803D]' : 'text-[#DC2626]')}>
                    {totalNominationPct}%
                  </strong>
                </p>
              </div>
              {!isReviewer && (
                <div className="flex items-center gap-2 flex-wrap">
                  {linkedClient && linkedClient.familyMembers.length > 0 && (
                    <NativeSelect
                      value=""
                      className="w-56 h-8 text-xs"
                      onChange={(e) => {
                        const fm = linkedClient.familyMembers.find((m) => m.id === e.target.value);
                        if (!fm) return;
                        setProposal((prev) => ({
                          ...prev,
                          nominees: [
                            ...prev.nominees,
                            {
                              id: `INSNOM-${prev.id}-${Date.now()}`,
                              proposalId: prev.id,
                              linkedFamilyMemberId: fm.id,
                              fullName: fm.fullName,
                              relationship: fm.relationship,
                              gender: fm.gender || '',
                              dob: fm.dob || '',
                              nominationPct: prev.nominees.length === 0 ? 100 : 0,
                              contactDetails: fm.phone || fm.email || '',
                            },
                          ],
                        }));
                      }}
                    >
                      <option value="">+ Add from Client Family...</option>
                      {linkedClient.familyMembers.map((fm) => (
                        <option key={fm.id} value={fm.id}>
                          {fm.fullName} ({fm.relationship})
                        </option>
                      ))}
                    </NativeSelect>
                  )}
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      setProposal((prev) => ({
                        ...prev,
                        nominees: [
                          ...prev.nominees,
                          {
                            id: `INSNOM-${prev.id}-${Date.now()}`,
                            proposalId: prev.id,
                            fullName: '',
                            relationship: '',
                            gender: '',
                            dob: '',
                            nominationPct: 0,
                            contactDetails: '',
                          },
                        ],
                      }))
                    }
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add Nominee
                  </Button>
                </div>
              )}
            </div>

            <div className="space-y-3">
              {proposal.nominees.map((nom, idx) => {
                const nomAge = calculateAge(nom.dob, today);
                const isMinor = nomAge !== null && nomAge < 18;
                return (
                  <div
                    key={nom.id}
                    className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-[#F6F8FC] dark:bg-[#0B1320] space-y-3"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-[#14243A] dark:text-white">
                        Nominee #{idx + 1}{' '}
                        {nomAge !== null && (
                          <span className={cn('ml-2 font-mono-num', isMinor ? 'text-[#B45309]' : 'text-slate-500')}>
                            ({nomAge} Years{isMinor ? ' — Minor' : ''})
                          </span>
                        )}
                      </span>
                      {!isReviewer && proposal.nominees.length > 1 && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() =>
                            setProposal((prev) => ({
                              ...prev,
                              nominees: prev.nominees.filter((x) => x.id !== nom.id),
                            }))
                          }
                        >
                          <Trash2 className="w-3.5 h-3.5 text-[#DC2626]" />
                        </Button>
                      )}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
                      <div className="lg:col-span-2">
                        <FieldLabel>Nominee Full Name</FieldLabel>
                        <Input
                          value={nom.fullName}
                          disabled={isReviewer}
                          onChange={(e) =>
                            setProposal((prev) => ({
                              ...prev,
                              nominees: prev.nominees.map((x) =>
                                x.id === nom.id ? { ...x, fullName: e.target.value } : x
                              ),
                            }))
                          }
                        />
                      </div>
                      <div>
                        <FieldLabel>Relationship</FieldLabel>
                        <Input
                          value={nom.relationship}
                          disabled={isReviewer}
                          placeholder="Spouse / Son / Daughter"
                          onChange={(e) =>
                            setProposal((prev) => ({
                              ...prev,
                              nominees: prev.nominees.map((x) =>
                                x.id === nom.id ? { ...x, relationship: e.target.value } : x
                              ),
                            }))
                          }
                        />
                      </div>
                      <div>
                        <FieldLabel>Gender</FieldLabel>
                        <NativeSelect
                          value={nom.gender}
                          disabled={isReviewer}
                          onChange={(e) =>
                            setProposal((prev) => ({
                              ...prev,
                              nominees: prev.nominees.map((x) =>
                                x.id === nom.id
                                  ? { ...x, gender: e.target.value as 'Male' | 'Female' | 'Other' | '' }
                                  : x
                              ),
                            }))
                          }
                        >
                          <option value="">Select</option>
                          <option value="Male">Male</option>
                          <option value="Female">Female</option>
                          <option value="Other">Other</option>
                        </NativeSelect>
                      </div>
                      <div>
                        <FieldLabel>Date of Birth</FieldLabel>
                        <Input
                          type="date"
                          value={nom.dob}
                          disabled={isReviewer}
                          onChange={(e) =>
                            setProposal((prev) => ({
                              ...prev,
                              nominees: prev.nominees.map((x) =>
                                x.id === nom.id ? { ...x, dob: e.target.value } : x
                              ),
                            }))
                          }
                        />
                      </div>
                      <div>
                        <FieldLabel>Share %</FieldLabel>
                        <Input
                          type="number"
                          min={0}
                          max={100}
                          value={nom.nominationPct}
                          disabled={isReviewer}
                          className="font-mono-num"
                          onChange={(e) =>
                            setProposal((prev) => ({
                              ...prev,
                              nominees: prev.nominees.map((x) =>
                                x.id === nom.id
                                  ? {
                                      ...x,
                                      nominationPct: e.target.value === '' ? '' : Number(e.target.value),
                                    }
                                  : x
                              ),
                            }))
                          }
                        />
                      </div>
                      <div className="sm:col-span-2 lg:col-span-6">
                        <FieldLabel>Contact Details</FieldLabel>
                        <Input
                          value={nom.contactDetails}
                          disabled={isReviewer}
                          placeholder="Mobile or email of nominee"
                          onChange={(e) =>
                            setProposal((prev) => ({
                              ...prev,
                              nominees: prev.nominees.map((x) =>
                                x.id === nom.id ? { ...x, contactDetails: e.target.value } : x
                              ),
                            }))
                          }
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Conditional Appointee Box */}
            {(minorNomineePresent || proposal.appointee) && (
              <div className="p-4 rounded-xl border border-amber-300 dark:border-amber-800/60 bg-amber-50/50 dark:bg-amber-950/20 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <h4 className="text-xs font-semibold text-[#14243A] dark:text-white">
                      Appointee Details (Mandatory because a Nominee is Minor &lt; 18 Years)
                    </h4>
                    <p className="text-[11px] text-slate-600 dark:text-slate-300">
                      Appointee must be an adult (18+) authorized to receive policy proceeds during the nominee&apos;s minority.
                    </p>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <div>
                    <FieldLabel required={minorNomineePresent}>Appointee Name</FieldLabel>
                    <Input
                      value={proposal.appointee?.appointeeName || ''}
                      disabled={isReviewer}
                      onChange={(e) =>
                        setProposal((prev) => ({
                          ...prev,
                          appointee: {
                            id: prev.appointee?.id || `INSAPP-${prev.id}`,
                            proposalId: prev.id,
                            appointeeName: e.target.value,
                            relationship: prev.appointee?.relationship || '',
                            dob: prev.appointee?.dob || '',
                            signatureName: prev.appointee?.signatureName || '',
                            signed: prev.appointee?.signed || false,
                            signedAt: prev.appointee?.signedAt,
                          },
                        }))
                      }
                    />
                  </div>
                  <div>
                    <FieldLabel required={minorNomineePresent}>Relationship to Minor</FieldLabel>
                    <Input
                      value={proposal.appointee?.relationship || ''}
                      disabled={isReviewer}
                      placeholder="e.g., Mother / Uncle"
                      onChange={(e) =>
                        setProposal((prev) => ({
                          ...prev,
                          appointee: {
                            id: prev.appointee?.id || `INSAPP-${prev.id}`,
                            proposalId: prev.id,
                            appointeeName: prev.appointee?.appointeeName || '',
                            relationship: e.target.value,
                            dob: prev.appointee?.dob || '',
                            signatureName: prev.appointee?.signatureName || '',
                            signed: prev.appointee?.signed || false,
                            signedAt: prev.appointee?.signedAt,
                          },
                        }))
                      }
                    />
                  </div>
                  <div>
                    <FieldLabel>Appointee Date of Birth</FieldLabel>
                    <Input
                      type="date"
                      value={proposal.appointee?.dob || ''}
                      disabled={isReviewer}
                      onChange={(e) =>
                        setProposal((prev) => ({
                          ...prev,
                          appointee: {
                            id: prev.appointee?.id || `INSAPP-${prev.id}`,
                            proposalId: prev.id,
                            appointeeName: prev.appointee?.appointeeName || '',
                            relationship: prev.appointee?.relationship || '',
                            dob: e.target.value,
                            signatureName: prev.appointee?.signatureName || '',
                            signed: prev.appointee?.signed || false,
                            signedAt: prev.appointee?.signedAt,
                          },
                        }))
                      }
                    />
                  </div>
                  <div>
                    <FieldLabel>Appointee Signature Name</FieldLabel>
                    <Input
                      value={proposal.appointee?.signatureName || ''}
                      disabled={isReviewer}
                      placeholder="Leave blank if unsigned"
                      onChange={(e) =>
                        setProposal((prev) => ({
                          ...prev,
                          appointee: {
                            id: prev.appointee?.id || `INSAPP-${prev.id}`,
                            proposalId: prev.id,
                            appointeeName: prev.appointee?.appointeeName || '',
                            relationship: prev.appointee?.relationship || '',
                            dob: prev.appointee?.dob || '',
                            signatureName: e.target.value,
                            signed: Boolean(e.target.value.trim()),
                            signedAt: e.target.value.trim() ? today : undefined,
                          },
                        }))
                      }
                    />
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* STEP 5: Financial & Banking Information */}
        {step === 5 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <FieldLabel>Self Annual Income (INR)</FieldLabel>
              <Input
                type="number"
                min={0}
                className="font-mono-num"
                value={proposal.bankDetails.selfIncome}
                disabled={isReviewer}
                onChange={(e) =>
                  setProposal((prev) => ({
                    ...prev,
                    bankDetails: {
                      ...prev.bankDetails,
                      selfIncome: e.target.value === '' ? '' : Number(e.target.value),
                    },
                  }))
                }
              />
            </div>
            <div>
              <FieldLabel>Husband / Wife Income (INR)</FieldLabel>
              <Input
                type="number"
                min={0}
                className="font-mono-num"
                value={proposal.bankDetails.spouseIncome}
                disabled={isReviewer}
                onChange={(e) =>
                  setProposal((prev) => ({
                    ...prev,
                    bankDetails: {
                      ...prev.bankDetails,
                      spouseIncome: e.target.value === '' ? '' : Number(e.target.value),
                    },
                  }))
                }
              />
            </div>
            <div>
              <FieldLabel>Father&apos;s Income (INR)</FieldLabel>
              <Input
                type="number"
                min={0}
                className="font-mono-num"
                value={proposal.bankDetails.fatherIncome}
                disabled={isReviewer}
                onChange={(e) =>
                  setProposal((prev) => ({
                    ...prev,
                    bankDetails: {
                      ...prev.bankDetails,
                      fatherIncome: e.target.value === '' ? '' : Number(e.target.value),
                    },
                  }))
                }
              />
            </div>

            <div>
              <FieldLabel>Bank Name</FieldLabel>
              <Input
                value={proposal.bankDetails.bankName}
                disabled={isReviewer}
                onChange={(e) =>
                  setProposal((prev) => ({
                    ...prev,
                    bankDetails: { ...prev.bankDetails, bankName: e.target.value },
                  }))
                }
              />
            </div>
            <div>
              <FieldLabel>Account Type</FieldLabel>
              <NativeSelect
                value={proposal.bankDetails.accountType}
                disabled={isReviewer}
                onChange={(e) =>
                  setProposal((prev) => ({
                    ...prev,
                    bankDetails: {
                      ...prev.bankDetails,
                      accountType: e.target.value as 'Savings' | 'Current' | '',
                    },
                  }))
                }
              >
                <option value="Savings">Savings Account</option>
                <option value="Current">Current Account</option>
              </NativeSelect>
            </div>
            <div>
              <FieldLabel>Account Number (Encrypted at Rest)</FieldLabel>
              <Input
                value={proposal.bankDetails.accountNumber}
                disabled={isReviewer}
                className="font-mono-num"
                onChange={(e) =>
                  setProposal((prev) => ({
                    ...prev,
                    bankDetails: { ...prev.bankDetails, accountNumber: e.target.value },
                  }))
                }
              />
            </div>

            <div>
              <FieldLabel>Branch</FieldLabel>
              <Input
                value={proposal.bankDetails.branch}
                disabled={isReviewer}
                onChange={(e) =>
                  setProposal((prev) => ({
                    ...prev,
                    bankDetails: { ...prev.bankDetails, branch: e.target.value },
                  }))
                }
              />
            </div>
            <div>
              <FieldLabel>IFSC Code</FieldLabel>
              <Input
                value={proposal.bankDetails.ifscCode}
                disabled={isReviewer}
                className="font-mono-num uppercase"
                placeholder="e.g., HDFC0000143"
                onChange={(e) =>
                  setProposal((prev) => ({
                    ...prev,
                    bankDetails: { ...prev.bankDetails, ifscCode: e.target.value.toUpperCase() },
                  }))
                }
              />
            </div>
            <div>
              <FieldLabel>Bank Address</FieldLabel>
              <Input
                value={proposal.bankDetails.bankAddress}
                disabled={isReviewer}
                onChange={(e) =>
                  setProposal((prev) => ({
                    ...prev,
                    bankDetails: { ...prev.bankDetails, bankAddress: e.target.value },
                  }))
                }
              />
            </div>

            <div className="sm:col-span-2 lg:col-span-3">
              <FieldLabel>Payment Details (Cheque / NEFT / ECS / BOC Reference)</FieldLabel>
              <Input
                value={proposal.bankDetails.paymentDetails}
                disabled={isReviewer}
                onChange={(e) =>
                  setProposal((prev) => ({
                    ...prev,
                    bankDetails: { ...prev.bankDetails, paymentDetails: e.target.value },
                  }))
                }
              />
            </div>
          </div>
        )}

        {/* STEP 6: Medical Information */}
        {step === 6 && (
          <div className="space-y-4">
            {proposal.medicalDetails.restrictedAccess || isReviewer ? (
              <div className="p-5 rounded-xl border border-amber-200 dark:border-amber-800/60 bg-amber-50/70 dark:bg-amber-950/25 flex items-start gap-3">
                <Lock className="w-5 h-5 text-[#B45309] shrink-0 mt-0.5" />
                <div className="text-xs space-y-1">
                  <div className="font-semibold text-[#14243A] dark:text-white">
                    Medical Information Restricted
                  </div>
                  <p className="text-slate-600 dark:text-slate-300">
                    Medical measurements and clinical declarations are strictly restricted to the assigned Advisor, Manager, or Admin. All medical views and updates are logged in the audit trail.
                  </p>
                </div>
              </div>
            ) : (
              <>
                <div className="p-3.5 rounded-xl bg-[#F6F8FC] dark:bg-[#0B1320] border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="text-xs text-slate-600 dark:text-slate-300">
                    <strong className="text-[#14243A] dark:text-white">Clinical Entry Rule:</strong> Enter only verified client-stated or doctor-examined values. Unfilled fields stay blank in PDF export.
                  </div>
                  <div className="flex items-center gap-2">
                    <Input
                      value={proposal.medicalDetails.enteredByAuthorizedPersonName}
                      placeholder="Authorized Person Entering Data"
                      className="h-8 text-xs w-56"
                      onChange={(e) =>
                        setProposal((prev) => ({
                          ...prev,
                          medicalDetails: {
                            ...prev.medicalDetails,
                            enteredByAuthorizedPersonName: e.target.value,
                            enteredByRole: prev.medicalDetails.enteredByRole || activeActor.accessRole,
                            medicalConfirmedAt: prev.medicalDetails.medicalConfirmedAt || today,
                          },
                        }))
                      }
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  <div className="sm:col-span-2">
                    <FieldLabel>Identification Mark</FieldLabel>
                    <Input
                      value={proposal.medicalDetails.identificationMark}
                      onChange={(e) =>
                        setProposal((prev) => ({
                          ...prev,
                          medicalDetails: { ...prev.medicalDetails, identificationMark: e.target.value },
                        }))
                      }
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <FieldLabel>Doctor Name (Examining / Family Physician)</FieldLabel>
                    <Input
                      value={proposal.medicalDetails.doctorName}
                      onChange={(e) =>
                        setProposal((prev) => ({
                          ...prev,
                          medicalDetails: { ...prev.medicalDetails, doctorName: e.target.value },
                        }))
                      }
                    />
                  </div>

                  <div>
                    <FieldLabel>Height (cm)</FieldLabel>
                    <Input
                      type="number"
                      className="font-mono-num"
                      value={proposal.medicalDetails.heightCm}
                      onChange={(e) =>
                        setProposal((prev) => ({
                          ...prev,
                          medicalDetails: {
                            ...prev.medicalDetails,
                            heightCm: e.target.value === '' ? '' : Number(e.target.value),
                          },
                        }))
                      }
                    />
                  </div>
                  <div>
                    <FieldLabel>Weight (kg)</FieldLabel>
                    <Input
                      type="number"
                      className="font-mono-num"
                      value={proposal.medicalDetails.weightKg}
                      onChange={(e) =>
                        setProposal((prev) => ({
                          ...prev,
                          medicalDetails: {
                            ...prev.medicalDetails,
                            weightKg: e.target.value === '' ? '' : Number(e.target.value),
                          },
                        }))
                      }
                    />
                  </div>
                  <div>
                    <FieldLabel>Abdomen Measurement (cm)</FieldLabel>
                    <Input
                      type="number"
                      className="font-mono-num"
                      value={proposal.medicalDetails.abdomenMeasurementCm}
                      onChange={(e) =>
                        setProposal((prev) => ({
                          ...prev,
                          medicalDetails: {
                            ...prev.medicalDetails,
                            abdomenMeasurementCm: e.target.value === '' ? '' : Number(e.target.value),
                          },
                        }))
                      }
                    />
                  </div>
                  <div>
                    <FieldLabel>Pulse (bpm)</FieldLabel>
                    <Input
                      type="number"
                      className="font-mono-num"
                      value={proposal.medicalDetails.pulseBpm}
                      onChange={(e) =>
                        setProposal((prev) => ({
                          ...prev,
                          medicalDetails: {
                            ...prev.medicalDetails,
                            pulseBpm: e.target.value === '' ? '' : Number(e.target.value),
                          },
                        }))
                      }
                    />
                  </div>

                  <div>
                    <FieldLabel>Chest Unexpanded (cm)</FieldLabel>
                    <Input
                      type="number"
                      className="font-mono-num"
                      value={proposal.medicalDetails.chestUnexpandedCm}
                      onChange={(e) =>
                        setProposal((prev) => ({
                          ...prev,
                          medicalDetails: {
                            ...prev.medicalDetails,
                            chestUnexpandedCm: e.target.value === '' ? '' : Number(e.target.value),
                          },
                        }))
                      }
                    />
                  </div>
                  <div>
                    <FieldLabel>Chest Expanded (cm)</FieldLabel>
                    <Input
                      type="number"
                      className="font-mono-num"
                      value={proposal.medicalDetails.chestExpandedCm}
                      onChange={(e) =>
                        setProposal((prev) => ({
                          ...prev,
                          medicalDetails: {
                            ...prev.medicalDetails,
                            chestExpandedCm: e.target.value === '' ? '' : Number(e.target.value),
                          },
                        }))
                      }
                    />
                  </div>
                  <div>
                    <FieldLabel>BP Systolic (mmHg)</FieldLabel>
                    <Input
                      type="number"
                      className="font-mono-num"
                      value={proposal.medicalDetails.bloodPressureSystolic}
                      onChange={(e) =>
                        setProposal((prev) => ({
                          ...prev,
                          medicalDetails: {
                            ...prev.medicalDetails,
                            bloodPressureSystolic: e.target.value === '' ? '' : Number(e.target.value),
                          },
                        }))
                      }
                    />
                  </div>
                  <div>
                    <FieldLabel>BP Diastolic (mmHg)</FieldLabel>
                    <Input
                      type="number"
                      className="font-mono-num"
                      value={proposal.medicalDetails.bloodPressureDiastolic}
                      onChange={(e) =>
                        setProposal((prev) => ({
                          ...prev,
                          medicalDetails: {
                            ...prev.medicalDetails,
                            bloodPressureDiastolic: e.target.value === '' ? '' : Number(e.target.value),
                          },
                        }))
                      }
                    />
                  </div>

                  <div>
                    <FieldLabel>Operation History</FieldLabel>
                    <NativeSelect
                      value={proposal.medicalDetails.operationHistory}
                      onChange={(e) =>
                        setProposal((prev) => ({
                          ...prev,
                          medicalDetails: {
                            ...prev.medicalDetails,
                            operationHistory: e.target.value as 'Yes' | 'No' | '',
                          },
                        }))
                      }
                    >
                      <option value="">-- Select --</option>
                      <option value="No">No</option>
                      <option value="Yes">Yes</option>
                    </NativeSelect>
                  </div>
                  <div>
                    <FieldLabel>Operation Details</FieldLabel>
                    <Input
                      value={proposal.medicalDetails.operationDetails}
                      onChange={(e) =>
                        setProposal((prev) => ({
                          ...prev,
                          medicalDetails: { ...prev.medicalDetails, operationDetails: e.target.value },
                        }))
                      }
                    />
                  </div>
                  <div>
                    <FieldLabel>Illness History</FieldLabel>
                    <NativeSelect
                      value={proposal.medicalDetails.illnessHistory}
                      onChange={(e) =>
                        setProposal((prev) => ({
                          ...prev,
                          medicalDetails: {
                            ...prev.medicalDetails,
                            illnessHistory: e.target.value as 'Yes' | 'No' | '',
                          },
                        }))
                      }
                    >
                      <option value="">-- Select --</option>
                      <option value="No">No</option>
                      <option value="Yes">Yes</option>
                    </NativeSelect>
                  </div>
                  <div>
                    <FieldLabel>Illness Details</FieldLabel>
                    <Input
                      value={proposal.medicalDetails.illnessDetails}
                      onChange={(e) =>
                        setProposal((prev) => ({
                          ...prev,
                          medicalDetails: { ...prev.medicalDetails, illnessDetails: e.target.value },
                        }))
                      }
                    />
                  </div>

                  <div>
                    <FieldLabel>Sick Leave in Last 5 Years</FieldLabel>
                    <NativeSelect
                      value={proposal.medicalDetails.sickLeaveLast5Years}
                      onChange={(e) =>
                        setProposal((prev) => ({
                          ...prev,
                          medicalDetails: {
                            ...prev.medicalDetails,
                            sickLeaveLast5Years: e.target.value as 'Yes' | 'No' | '',
                          },
                        }))
                      }
                    >
                      <option value="">-- Select --</option>
                      <option value="No">No</option>
                      <option value="Yes">Yes</option>
                    </NativeSelect>
                  </div>
                  <div>
                    <FieldLabel>Sick Leave Details</FieldLabel>
                    <Input
                      value={proposal.medicalDetails.sickLeaveDetails}
                      onChange={(e) =>
                        setProposal((prev) => ({
                          ...prev,
                          medicalDetails: { ...prev.medicalDetails, sickLeaveDetails: e.target.value },
                        }))
                      }
                    />
                  </div>
                  <div>
                    <FieldLabel>Teeth Lost</FieldLabel>
                    <Input
                      value={proposal.medicalDetails.teethLost}
                      placeholder="e.g., None / 1"
                      onChange={(e) =>
                        setProposal((prev) => ({
                          ...prev,
                          medicalDetails: { ...prev.medicalDetails, teethLost: e.target.value },
                        }))
                      }
                    />
                  </div>
                  <div>
                    <FieldLabel>Spectacles</FieldLabel>
                    <NativeSelect
                      value={proposal.medicalDetails.spectacles}
                      onChange={(e) =>
                        setProposal((prev) => ({
                          ...prev,
                          medicalDetails: {
                            ...prev.medicalDetails,
                            spectacles: e.target.value as 'Yes' | 'No' | '',
                          },
                        }))
                      }
                    >
                      <option value="">-- Select --</option>
                      <option value="No">No</option>
                      <option value="Yes">Yes</option>
                    </NativeSelect>
                  </div>
                </div>

                {(proposal.personalDetails.gender === 'Female' ||
                  proposal.medicalDetails.femaleQuestionsApplicable) && (
                  <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-[#F6F8FC] dark:bg-[#0B1320] space-y-3">
                    <div className="text-xs font-semibold text-[#14243A] dark:text-white">
                      Additional Female Proposer Questions
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                      <div>
                        <FieldLabel>Last Delivery Date</FieldLabel>
                        <Input
                          type="date"
                          value={proposal.medicalDetails.lastDeliveryDate}
                          onChange={(e) =>
                            setProposal((prev) => ({
                              ...prev,
                              medicalDetails: {
                                ...prev.medicalDetails,
                                lastDeliveryDate: e.target.value,
                              },
                            }))
                          }
                        />
                      </div>
                      <div>
                        <FieldLabel>Date of Menstrual Cycle</FieldLabel>
                        <Input
                          type="date"
                          value={proposal.medicalDetails.dateOfMenstrualCycle}
                          onChange={(e) =>
                            setProposal((prev) => ({
                              ...prev,
                              medicalDetails: {
                                ...prev.medicalDetails,
                                dateOfMenstrualCycle: e.target.value,
                              },
                            }))
                          }
                        />
                      </div>
                      <div>
                        <FieldLabel>Currently Pregnant</FieldLabel>
                        <NativeSelect
                          value={proposal.medicalDetails.currentlyPregnant}
                          onChange={(e) =>
                            setProposal((prev) => ({
                              ...prev,
                              medicalDetails: {
                                ...prev.medicalDetails,
                                currentlyPregnant: e.target.value as 'Yes' | 'No' | '',
                              },
                            }))
                          }
                        >
                          <option value="">-- Select --</option>
                          <option value="No">No</option>
                          <option value="Yes">Yes</option>
                        </NativeSelect>
                      </div>
                      <div>
                        <FieldLabel>Pregnancy Information</FieldLabel>
                        <Input
                          value={proposal.medicalDetails.pregnancyInformation}
                          onChange={(e) =>
                            setProposal((prev) => ({
                              ...prev,
                              medicalDetails: {
                                ...prev.medicalDetails,
                                pregnancyInformation: e.target.value,
                              },
                            }))
                          }
                        />
                      </div>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {/* STEP 7: Previous Insurance (Exact 10-Column Sequence) */}
        {step === 7 && (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-[#14243A] dark:text-white">
                  Previous Insurance Table (Exact 10-Column Reference Order)
                </h3>
                <p className="text-xs text-slate-500">
                  Existing policies from Client Portfolio are automatically preloaded when a client is linked.
                </p>
              </div>
              {!isReviewer && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    setProposal((prev) => ({
                      ...prev,
                      previousInsurance: [...prev.previousInsurance, makeEmptyPolicyRow()],
                    }))
                  }
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Policy Row
                </Button>
              )}
            </div>

            <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl">
              <table className="w-full text-xs">
                <thead className="bg-[#F6F8FC] dark:bg-[#0B1320] text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="p-2 text-left whitespace-nowrap">Policy number</th>
                    <th className="p-2 text-left whitespace-nowrap">Branch/D.O.</th>
                    <th className="p-2 text-left whitespace-nowrap">Sum assured</th>
                    <th className="p-2 text-left whitespace-nowrap">Plan and term</th>
                    <th className="p-2 text-left whitespace-nowrap">Date of commencement</th>
                    <th className="p-2 text-left whitespace-nowrap">Payment mode</th>
                    <th className="p-2 text-left whitespace-nowrap">OR/extra/lien</th>
                    <th className="p-2 text-left whitespace-nowrap">Accident benefit</th>
                    <th className="p-2 text-left whitespace-nowrap">Medical/non-medical</th>
                    <th className="p-2 text-left whitespace-nowrap">Position or policy status</th>
                    {!isReviewer && <th className="p-2" />}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {proposal.previousInsurance.length === 0 ? (
                    <tr>
                      <td colSpan={11} className="p-4 text-center text-slate-500">
                        No previous insurance policies recorded for this proposer.
                      </td>
                    </tr>
                  ) : (
                    proposal.previousInsurance.map((row) => (
                      <tr key={row.id}>
                        <td className="p-1.5 min-w-[110px]">
                          <Input
                            className="h-8 text-xs font-mono-num"
                            value={row.policyNumber}
                            disabled={isReviewer}
                            onChange={(e) =>
                              setProposal((prev) => ({
                                ...prev,
                                previousInsurance: prev.previousInsurance.map((r) =>
                                  r.id === row.id ? { ...r, policyNumber: e.target.value } : r
                                ),
                              }))
                            }
                          />
                        </td>
                        <td className="p-1.5 min-w-[110px]">
                          <Input
                            className="h-8 text-xs"
                            value={row.branchOrDo}
                            disabled={isReviewer}
                            onChange={(e) =>
                              setProposal((prev) => ({
                                ...prev,
                                previousInsurance: prev.previousInsurance.map((r) =>
                                  r.id === row.id ? { ...r, branchOrDo: e.target.value } : r
                                ),
                              }))
                            }
                          />
                        </td>
                        <td className="p-1.5 min-w-[100px]">
                          <Input
                            type="number"
                            className="h-8 text-xs font-mono-num"
                            value={row.sumAssured}
                            disabled={isReviewer}
                            onChange={(e) =>
                              setProposal((prev) => ({
                                ...prev,
                                previousInsurance: prev.previousInsurance.map((r) =>
                                  r.id === row.id
                                    ? { ...r, sumAssured: e.target.value === '' ? '' : Number(e.target.value) }
                                    : r
                                ),
                              }))
                            }
                          />
                        </td>
                        <td className="p-1.5 min-w-[120px]">
                          <Input
                            className="h-8 text-xs"
                            value={row.planAndTerm}
                            disabled={isReviewer}
                            onChange={(e) =>
                              setProposal((prev) => ({
                                ...prev,
                                previousInsurance: prev.previousInsurance.map((r) =>
                                  r.id === row.id ? { ...r, planAndTerm: e.target.value } : r
                                ),
                              }))
                            }
                          />
                        </td>
                        <td className="p-1.5 min-w-[125px]">
                          <Input
                            type="date"
                            className="h-8 text-xs"
                            value={row.dateOfCommencement}
                            disabled={isReviewer}
                            onChange={(e) =>
                              setProposal((prev) => ({
                                ...prev,
                                previousInsurance: prev.previousInsurance.map((r) =>
                                  r.id === row.id ? { ...r, dateOfCommencement: e.target.value } : r
                                ),
                              }))
                            }
                          />
                        </td>
                        <td className="p-1.5 min-w-[95px]">
                          <Input
                            className="h-8 text-xs"
                            value={row.paymentMode}
                            disabled={isReviewer}
                            onChange={(e) =>
                              setProposal((prev) => ({
                                ...prev,
                                previousInsurance: prev.previousInsurance.map((r) =>
                                  r.id === row.id ? { ...r, paymentMode: e.target.value } : r
                                ),
                              }))
                            }
                          />
                        </td>
                        <td className="p-1.5 min-w-[95px]">
                          <Input
                            className="h-8 text-xs"
                            value={row.orExtraLien}
                            disabled={isReviewer}
                            onChange={(e) =>
                              setProposal((prev) => ({
                                ...prev,
                                previousInsurance: prev.previousInsurance.map((r) =>
                                  r.id === row.id ? { ...r, orExtraLien: e.target.value } : r
                                ),
                              }))
                            }
                          />
                        </td>
                        <td className="p-1.5 min-w-[95px]">
                          <Input
                            className="h-8 text-xs"
                            value={row.accidentBenefit}
                            disabled={isReviewer}
                            onChange={(e) =>
                              setProposal((prev) => ({
                                ...prev,
                                previousInsurance: prev.previousInsurance.map((r) =>
                                  r.id === row.id ? { ...r, accidentBenefit: e.target.value } : r
                                ),
                              }))
                            }
                          />
                        </td>
                        <td className="p-1.5 min-w-[115px]">
                          <NativeSelect
                            className="h-8 text-xs"
                            value={row.medicalOrNonMedical}
                            disabled={isReviewer}
                            onChange={(e) =>
                              setProposal((prev) => ({
                                ...prev,
                                previousInsurance: prev.previousInsurance.map((r) =>
                                  r.id === row.id
                                    ? {
                                        ...r,
                                        medicalOrNonMedical: e.target.value as 'Medical' | 'Non-Medical' | '',
                                      }
                                    : r
                                ),
                              }))
                            }
                          >
                            <option value="">--</option>
                            <option value="Medical">Medical</option>
                            <option value="Non-Medical">Non-Medical</option>
                          </NativeSelect>
                        </td>
                        <td className="p-1.5 min-w-[110px]">
                          <Input
                            className="h-8 text-xs"
                            value={row.policyStatus}
                            disabled={isReviewer}
                            onChange={(e) =>
                              setProposal((prev) => ({
                                ...prev,
                                previousInsurance: prev.previousInsurance.map((r) =>
                                  r.id === row.id ? { ...r, policyStatus: e.target.value } : r
                                ),
                              }))
                            }
                          />
                        </td>
                        {!isReviewer && (
                          <td className="p-1.5">
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() =>
                                setProposal((prev) => ({
                                  ...prev,
                                  previousInsurance: prev.previousInsurance.filter((r) => r.id !== row.id),
                                }))
                              }
                            >
                              <Trash2 className="w-3.5 h-3.5 text-[#DC2626]" />
                            </Button>
                          </td>
                        )}
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* STEP 8: Parent / Spouse Insurance */}
        {step === 8 && (
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-[#14243A] dark:text-white">
                  Parent / Spouse Insurance Details
                </h3>
                <p className="text-xs text-slate-500">
                  Applicable when proposal requires spouse/husband/father policy cover verification.
                </p>
              </div>
              {!isReviewer && (
                <div className="flex items-center gap-2">
                  <Button
                    variant={proposal.parentOrSpouseInsurance.applicable ? 'accent' : 'outline'}
                    size="sm"
                    onClick={() =>
                      setProposal((prev) => ({
                        ...prev,
                        parentOrSpouseInsurance: {
                          ...prev.parentOrSpouseInsurance,
                          applicable: !prev.parentOrSpouseInsurance.applicable,
                        },
                      }))
                    }
                  >
                    {proposal.parentOrSpouseInsurance.applicable ? 'Applicable: Yes' : 'Mark Applicable'}
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      setProposal((prev) => ({
                        ...prev,
                        parentOrSpouseInsurance: {
                          ...prev.parentOrSpouseInsurance,
                          applicable: true,
                          policies: [...prev.parentOrSpouseInsurance.policies, makeEmptyPolicyRow()],
                        },
                      }))
                    }
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add Policy Row
                  </Button>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <FieldLabel>Relation Role</FieldLabel>
                <NativeSelect
                  value={proposal.parentOrSpouseInsurance.relationRole}
                  disabled={isReviewer}
                  onChange={(e) =>
                    setProposal((prev) => ({
                      ...prev,
                      parentOrSpouseInsurance: {
                        ...prev.parentOrSpouseInsurance,
                        relationRole: e.target.value as 'Husband' | 'Father' | 'Spouse' | 'Mother' | '',
                      },
                    }))
                  }
                >
                  <option value="">-- Select --</option>
                  <option value="Husband">Husband</option>
                  <option value="Spouse">Spouse</option>
                  <option value="Father">Father</option>
                  <option value="Mother">Mother</option>
                </NativeSelect>
              </div>
              <div>
                <FieldLabel>Husband / Father / Spouse Name</FieldLabel>
                <Input
                  value={proposal.parentOrSpouseInsurance.personName}
                  disabled={isReviewer}
                  onChange={(e) =>
                    setProposal((prev) => ({
                      ...prev,
                      parentOrSpouseInsurance: {
                        ...prev.parentOrSpouseInsurance,
                        personName: e.target.value,
                      },
                    }))
                  }
                />
              </div>
              <div>
                <FieldLabel>Occupation</FieldLabel>
                <Input
                  value={proposal.parentOrSpouseInsurance.occupation}
                  disabled={isReviewer}
                  onChange={(e) =>
                    setProposal((prev) => ({
                      ...prev,
                      parentOrSpouseInsurance: {
                        ...prev.parentOrSpouseInsurance,
                        occupation: e.target.value,
                      },
                    }))
                  }
                />
              </div>
            </div>

            <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl">
              <table className="w-full text-xs">
                <thead className="bg-[#F6F8FC] dark:bg-[#0B1320] text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="p-2 text-left whitespace-nowrap">Policy number</th>
                    <th className="p-2 text-left whitespace-nowrap">Branch/D.O.</th>
                    <th className="p-2 text-left whitespace-nowrap">Sum assured</th>
                    <th className="p-2 text-left whitespace-nowrap">Plan and term</th>
                    <th className="p-2 text-left whitespace-nowrap">Date of commencement</th>
                    <th className="p-2 text-left whitespace-nowrap">Payment mode</th>
                    <th className="p-2 text-left whitespace-nowrap">OR/extra/lien</th>
                    <th className="p-2 text-left whitespace-nowrap">Accident benefit</th>
                    <th className="p-2 text-left whitespace-nowrap">Medical/non-medical</th>
                    <th className="p-2 text-left whitespace-nowrap">Position or policy status</th>
                    {!isReviewer && <th className="p-2" />}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {proposal.parentOrSpouseInsurance.policies.length === 0 ? (
                    <tr>
                      <td colSpan={11} className="p-4 text-center text-slate-500">
                        No Parent / Spouse insurance rows added.
                      </td>
                    </tr>
                  ) : (
                    proposal.parentOrSpouseInsurance.policies.map((row) => (
                      <tr key={row.id}>
                        <td className="p-1.5 min-w-[110px]">
                          <Input
                            className="h-8 text-xs font-mono-num"
                            value={row.policyNumber}
                            disabled={isReviewer}
                            onChange={(e) =>
                              setProposal((prev) => ({
                                ...prev,
                                parentOrSpouseInsurance: {
                                  ...prev.parentOrSpouseInsurance,
                                  policies: prev.parentOrSpouseInsurance.policies.map((r) =>
                                    r.id === row.id ? { ...r, policyNumber: e.target.value } : r
                                  ),
                                },
                              }))
                            }
                          />
                        </td>
                        <td className="p-1.5 min-w-[110px]">
                          <Input
                            className="h-8 text-xs"
                            value={row.branchOrDo}
                            disabled={isReviewer}
                            onChange={(e) =>
                              setProposal((prev) => ({
                                ...prev,
                                parentOrSpouseInsurance: {
                                  ...prev.parentOrSpouseInsurance,
                                  policies: prev.parentOrSpouseInsurance.policies.map((r) =>
                                    r.id === row.id ? { ...r, branchOrDo: e.target.value } : r
                                  ),
                                },
                              }))
                            }
                          />
                        </td>
                        <td className="p-1.5 min-w-[100px]">
                          <Input
                            type="number"
                            className="h-8 text-xs font-mono-num"
                            value={row.sumAssured}
                            disabled={isReviewer}
                            onChange={(e) =>
                              setProposal((prev) => ({
                                ...prev,
                                parentOrSpouseInsurance: {
                                  ...prev.parentOrSpouseInsurance,
                                  policies: prev.parentOrSpouseInsurance.policies.map((r) =>
                                    r.id === row.id
                                      ? { ...r, sumAssured: e.target.value === '' ? '' : Number(e.target.value) }
                                      : r
                                  ),
                                },
                              }))
                            }
                          />
                        </td>
                        <td className="p-1.5 min-w-[120px]">
                          <Input
                            className="h-8 text-xs"
                            value={row.planAndTerm}
                            disabled={isReviewer}
                            onChange={(e) =>
                              setProposal((prev) => ({
                                ...prev,
                                parentOrSpouseInsurance: {
                                  ...prev.parentOrSpouseInsurance,
                                  policies: prev.parentOrSpouseInsurance.policies.map((r) =>
                                    r.id === row.id ? { ...r, planAndTerm: e.target.value } : r
                                  ),
                                },
                              }))
                            }
                          />
                        </td>
                        <td className="p-1.5 min-w-[125px]">
                          <Input
                            type="date"
                            className="h-8 text-xs"
                            value={row.dateOfCommencement}
                            disabled={isReviewer}
                            onChange={(e) =>
                              setProposal((prev) => ({
                                ...prev,
                                parentOrSpouseInsurance: {
                                  ...prev.parentOrSpouseInsurance,
                                  policies: prev.parentOrSpouseInsurance.policies.map((r) =>
                                    r.id === row.id ? { ...r, dateOfCommencement: e.target.value } : r
                                  ),
                                },
                              }))
                            }
                          />
                        </td>
                        <td className="p-1.5 min-w-[95px]">
                          <Input
                            className="h-8 text-xs"
                            value={row.paymentMode}
                            disabled={isReviewer}
                            onChange={(e) =>
                              setProposal((prev) => ({
                                ...prev,
                                parentOrSpouseInsurance: {
                                  ...prev.parentOrSpouseInsurance,
                                  policies: prev.parentOrSpouseInsurance.policies.map((r) =>
                                    r.id === row.id ? { ...r, paymentMode: e.target.value } : r
                                  ),
                                },
                              }))
                            }
                          />
                        </td>
                        <td className="p-1.5 min-w-[95px]">
                          <Input
                            className="h-8 text-xs"
                            value={row.orExtraLien}
                            disabled={isReviewer}
                            onChange={(e) =>
                              setProposal((prev) => ({
                                ...prev,
                                parentOrSpouseInsurance: {
                                  ...prev.parentOrSpouseInsurance,
                                  policies: prev.parentOrSpouseInsurance.policies.map((r) =>
                                    r.id === row.id ? { ...r, orExtraLien: e.target.value } : r
                                  ),
                                },
                              }))
                            }
                          />
                        </td>
                        <td className="p-1.5 min-w-[95px]">
                          <Input
                            className="h-8 text-xs"
                            value={row.accidentBenefit}
                            disabled={isReviewer}
                            onChange={(e) =>
                              setProposal((prev) => ({
                                ...prev,
                                parentOrSpouseInsurance: {
                                  ...prev.parentOrSpouseInsurance,
                                  policies: prev.parentOrSpouseInsurance.policies.map((r) =>
                                    r.id === row.id ? { ...r, accidentBenefit: e.target.value } : r
                                  ),
                                },
                              }))
                            }
                          />
                        </td>
                        <td className="p-1.5 min-w-[115px]">
                          <NativeSelect
                            className="h-8 text-xs"
                            value={row.medicalOrNonMedical}
                            disabled={isReviewer}
                            onChange={(e) =>
                              setProposal((prev) => ({
                                ...prev,
                                parentOrSpouseInsurance: {
                                  ...prev.parentOrSpouseInsurance,
                                  policies: prev.parentOrSpouseInsurance.policies.map((r) =>
                                    r.id === row.id
                                      ? {
                                          ...r,
                                          medicalOrNonMedical: e.target.value as 'Medical' | 'Non-Medical' | '',
                                        }
                                      : r
                                  ),
                                },
                              }))
                            }
                          >
                            <option value="">--</option>
                            <option value="Medical">Medical</option>
                            <option value="Non-Medical">Non-Medical</option>
                          </NativeSelect>
                        </td>
                        <td className="p-1.5 min-w-[110px]">
                          <Input
                            className="h-8 text-xs"
                            value={row.policyStatus}
                            disabled={isReviewer}
                            onChange={(e) =>
                              setProposal((prev) => ({
                                ...prev,
                                parentOrSpouseInsurance: {
                                  ...prev.parentOrSpouseInsurance,
                                  policies: prev.parentOrSpouseInsurance.policies.map((r) =>
                                    r.id === row.id ? { ...r, policyStatus: e.target.value } : r
                                  ),
                                },
                              }))
                            }
                          />
                        </td>
                        {!isReviewer && (
                          <td className="p-1.5">
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() =>
                                setProposal((prev) => ({
                                  ...prev,
                                  parentOrSpouseInsurance: {
                                    ...prev.parentOrSpouseInsurance,
                                    policies: prev.parentOrSpouseInsurance.policies.filter((r) => r.id !== row.id),
                                  },
                                }))
                              }
                            >
                              <Trash2 className="w-3.5 h-3.5 text-[#DC2626]" />
                            </Button>
                          </td>
                        )}
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* STEP 9: Family History */}
        {step === 9 && (
          <div className="space-y-5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-[#14243A] dark:text-white">
                Family Health History (Living vs Deceased Conditional Capture)
              </h3>
              {!isReviewer && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    setProposal((prev) => ({
                      ...prev,
                      familyHistory: [
                        ...prev.familyHistory,
                        {
                          id: `INSFAM-${prev.id}-${Date.now()}`,
                          proposalId: prev.id,
                          name: '',
                          relationship: 'Brother',
                          livingOrDeceased: 'Living',
                          currentAge: '',
                          presentHealthInfo: 'Good',
                          ageAtDeath: '',
                          causeOfDeath: '',
                        },
                      ],
                    }))
                  }
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Family Member
                </Button>
              )}
            </div>

            <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl">
              <table className="w-full text-xs">
                <thead className="bg-[#F6F8FC] dark:bg-[#0B1320] border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300">
                  <tr>
                    <th className="p-2 text-left">Relationship</th>
                    <th className="p-2 text-left">Name</th>
                    <th className="p-2 text-left">Living / Deceased</th>
                    <th className="p-2 text-left">Current Age / Age at Death</th>
                    <th className="p-2 text-left">Present Health Info / Cause of Death</th>
                    {!isReviewer && <th className="p-2" />}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {proposal.familyHistory.map((row) => (
                    <tr key={row.id}>
                      <td className="p-1.5 min-w-[140px]">
                        <NativeSelect
                          className="h-8 text-xs"
                          value={row.relationship}
                          disabled={isReviewer}
                          onChange={(e) =>
                            setProposal((prev) => ({
                              ...prev,
                              familyHistory: prev.familyHistory.map((f) =>
                                f.id === row.id
                                  ? { ...f, relationship: e.target.value as InsuranceProposal['familyHistory'][number]['relationship'] }
                                  : f
                              ),
                            }))
                          }
                        >
                          {INSURANCE_FAMILY_RELATIONSHIPS.map((rel) => (
                            <option key={rel} value={rel}>
                              {rel}
                            </option>
                          ))}
                        </NativeSelect>
                      </td>
                      <td className="p-1.5 min-w-[150px]">
                        <Input
                          className="h-8 text-xs"
                          value={row.name}
                          disabled={isReviewer}
                          onChange={(e) =>
                            setProposal((prev) => ({
                              ...prev,
                              familyHistory: prev.familyHistory.map((f) =>
                                f.id === row.id ? { ...f, name: e.target.value } : f
                              ),
                            }))
                          }
                        />
                      </td>
                      <td className="p-1.5 min-w-[125px]">
                        <NativeSelect
                          className="h-8 text-xs"
                          value={row.livingOrDeceased}
                          disabled={isReviewer}
                          onChange={(e) =>
                            setProposal((prev) => ({
                              ...prev,
                              familyHistory: prev.familyHistory.map((f) =>
                                f.id === row.id
                                  ? { ...f, livingOrDeceased: e.target.value as 'Living' | 'Deceased' | '' }
                                  : f
                              ),
                            }))
                          }
                        >
                          <option value="">-- Select --</option>
                          <option value="Living">Living</option>
                          <option value="Deceased">Deceased</option>
                        </NativeSelect>
                      </td>
                      <td className="p-1.5 min-w-[120px]">
                        {row.livingOrDeceased === 'Deceased' ? (
                          <Input
                            type="number"
                            className="h-8 text-xs font-mono-num"
                            placeholder="Age at Death"
                            value={row.ageAtDeath}
                            disabled={isReviewer}
                            onChange={(e) =>
                              setProposal((prev) => ({
                                ...prev,
                                familyHistory: prev.familyHistory.map((f) =>
                                  f.id === row.id
                                    ? { ...f, ageAtDeath: e.target.value === '' ? '' : Number(e.target.value) }
                                    : f
                                ),
                              }))
                            }
                          />
                        ) : (
                          <Input
                            type="number"
                            className="h-8 text-xs font-mono-num"
                            placeholder="Current Age"
                            value={row.currentAge}
                            disabled={isReviewer}
                            onChange={(e) =>
                              setProposal((prev) => ({
                                ...prev,
                                familyHistory: prev.familyHistory.map((f) =>
                                  f.id === row.id
                                    ? { ...f, currentAge: e.target.value === '' ? '' : Number(e.target.value) }
                                    : f
                                ),
                              }))
                            }
                          />
                        )}
                      </td>
                      <td className="p-1.5 min-w-[200px]">
                        {row.livingOrDeceased === 'Deceased' ? (
                          <Input
                            className="h-8 text-xs"
                            placeholder="Cause of Death"
                            value={row.causeOfDeath}
                            disabled={isReviewer}
                            onChange={(e) =>
                              setProposal((prev) => ({
                                ...prev,
                                familyHistory: prev.familyHistory.map((f) =>
                                  f.id === row.id ? { ...f, causeOfDeath: e.target.value } : f
                                ),
                              }))
                            }
                          />
                        ) : (
                          <Input
                            className="h-8 text-xs"
                            placeholder="Present Health Info"
                            value={row.presentHealthInfo}
                            disabled={isReviewer}
                            onChange={(e) =>
                              setProposal((prev) => ({
                                ...prev,
                                familyHistory: prev.familyHistory.map((f) =>
                                  f.id === row.id ? { ...f, presentHealthInfo: e.target.value } : f
                                ),
                              }))
                            }
                          />
                        )}
                      </td>
                      {!isReviewer && (
                        <td className="p-1.5">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() =>
                              setProposal((prev) => ({
                                ...prev,
                                familyHistory: prev.familyHistory.filter((f) => f.id !== row.id),
                              }))
                            }
                          >
                            <Trash2 className="w-3.5 h-3.5 text-[#DC2626]" />
                          </Button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-4 rounded-xl bg-[#F6F8FC] dark:bg-[#0B1320] border border-slate-200 dark:border-slate-800">
              {proposal.personalDetails.maritalStatus === 'Married' && (
                <>
                  <div>
                    <FieldLabel>Marriage Anniversary Date</FieldLabel>
                    <Input
                      type="date"
                      value={proposal.familySupplemental.marriageDate}
                      disabled={isReviewer}
                      onChange={(e) =>
                        setProposal((prev) => ({
                          ...prev,
                          familySupplemental: { ...prev.familySupplemental, marriageDate: e.target.value },
                        }))
                      }
                    />
                  </div>
                  <div>
                    <FieldLabel>Spouse Date of Birth</FieldLabel>
                    <Input
                      type="date"
                      value={proposal.familySupplemental.spouseDob}
                      disabled={isReviewer}
                      onChange={(e) =>
                        setProposal((prev) => ({
                          ...prev,
                          familySupplemental: { ...prev.familySupplemental, spouseDob: e.target.value },
                        }))
                      }
                    />
                  </div>
                </>
              )}
              <div className="sm:col-span-2 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#14243A] dark:text-white">
                    Children Names and Dates of Birth
                  </span>
                  {!isReviewer && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        setProposal((prev) => ({
                          ...prev,
                          familySupplemental: {
                            ...prev.familySupplemental,
                            children: [
                              ...prev.familySupplemental.children,
                              { id: `INSCHILD-${Date.now()}`, name: '', dob: '' },
                            ],
                          },
                        }))
                      }
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Add Child DOB
                    </Button>
                  )}
                </div>
                {proposal.familySupplemental.children.map((child) => (
                  <div key={child.id} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                    <div className="sm:col-span-6">
                      <Input
                        placeholder="Child Full Name"
                        value={child.name}
                        disabled={isReviewer}
                        onChange={(e) =>
                          setProposal((prev) => ({
                            ...prev,
                            familySupplemental: {
                              ...prev.familySupplemental,
                              children: prev.familySupplemental.children.map((c) =>
                                c.id === child.id ? { ...c, name: e.target.value } : c
                              ),
                            },
                          }))
                        }
                      />
                    </div>
                    <div className="sm:col-span-5">
                      <Input
                        type="date"
                        value={child.dob}
                        disabled={isReviewer}
                        onChange={(e) =>
                          setProposal((prev) => ({
                            ...prev,
                            familySupplemental: {
                              ...prev.familySupplemental,
                              children: prev.familySupplemental.children.map((c) =>
                                c.id === child.id ? { ...c, dob: e.target.value } : c
                              ),
                            },
                          }))
                        }
                      />
                    </div>
                    {!isReviewer && (
                      <div className="sm:col-span-1 text-right">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() =>
                            setProposal((prev) => ({
                              ...prev,
                              familySupplemental: {
                                ...prev.familySupplemental,
                                children: prev.familySupplemental.children.filter((c) => c.id !== child.id),
                              },
                            }))
                          }
                        >
                          <Trash2 className="w-3.5 h-3.5 text-[#DC2626]" />
                        </Button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* STEP 10: Documents & Requirements */}
        {step === 10 && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-[#14243A] dark:text-white">
                  Insurance Documents &amp; Underwriting Checklist (13 Categories)
                </h3>
                <p className="text-xs text-slate-500">
                  Accepts PDF, JPG, JPEG, and PNG files up to 5 MB. Files are stored securely on the backend with audit logging.
                </p>
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,.jpg,.jpeg,.png"
                className="hidden"
                onChange={handleDocumentFileChosen}
              />
            </div>

            <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl">
              <table className="w-full text-xs">
                <thead className="bg-[#F6F8FC] dark:bg-[#0B1320] border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300">
                  <tr>
                    <th className="p-2.5 text-left">Document Category</th>
                    <th className="p-2.5 text-left">Verification Status</th>
                    <th className="p-2.5 text-left">File &amp; Upload Details</th>
                    <th className="p-2.5 text-left">Remarks</th>
                    <th className="p-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {proposal.documents.map((doc) => {
                    const isMedicalLocked = isReviewer && doc.category === 'Medical report';
                    return (
                      <tr key={doc.id}>
                        <td className="p-2.5 font-medium text-[#14243A] dark:text-white">
                          <div>{doc.category}</div>
                          {doc.sensitive && (
                            <span className="text-[10px] text-slate-400">Sensitive KYC / Clinical</span>
                          )}
                        </td>
                        <td className="p-2.5 min-w-[165px]">
                          <NativeSelect
                            className="h-8 text-xs"
                            value={doc.status}
                            disabled={isMedicalLocked}
                            onChange={(e) =>
                              handleDocVerificationChange(doc, e.target.value as InsuranceDocumentStatus)
                            }
                          >
                            {INSURANCE_DOCUMENT_STATUSES.map((st) => (
                              <option key={st} value={st}>
                                {st}
                              </option>
                            ))}
                          </NativeSelect>
                        </td>
                        <td className="p-2.5 text-slate-600 dark:text-slate-300">
                          {doc.fileName ? (
                            <div>
                              <div className="font-medium text-[#14243A] dark:text-white">{doc.fileName}</div>
                              <div className="text-[11px] text-slate-500">
                                {doc.uploadedDate ? formatDateIN(doc.uploadedDate) : ''} · {doc.uploadedByName}
                              </div>
                            </div>
                          ) : (
                            <span className="text-slate-400">No file uploaded</span>
                          )}
                        </td>
                        <td className="p-2.5 min-w-[180px]">
                          <Input
                            className="h-8 text-xs"
                            value={doc.remarks}
                            disabled={isMedicalLocked}
                            placeholder="Verification remarks..."
                            onChange={(e) =>
                              setProposal((prev) => ({
                                ...prev,
                                documents: prev.documents.map((d) =>
                                  d.id === doc.id ? { ...d, remarks: e.target.value } : d
                                ),
                              }))
                            }
                          />
                        </td>
                        <td className="p-2.5 text-right whitespace-nowrap space-x-1.5">
                          {isMedicalLocked ? (
                            <span className="text-[11px] text-slate-400 inline-flex items-center gap-1">
                              <Lock className="w-3 h-3" /> Restricted
                            </span>
                          ) : (
                            <>
                              {!isReviewer && (
                                <Button
                                  variant="outline"
                                  size="sm"
                                  onClick={() => {
                                    setUploadingCategory(doc.category);
                                    fileInputRef.current?.click();
                                  }}
                                >
                                  <Upload className="w-3 h-3" />
                                  {doc.hasFileData ? 'Replace' : 'Upload'}
                                </Button>
                              )}
                              {doc.hasFileData && (
                                <>
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    onClick={() => handlePreviewOrDownloadDoc(doc, false)}
                                  >
                                    <Eye className="w-3.5 h-3.5" />
                                  </Button>
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    onClick={() => handlePreviewOrDownloadDoc(doc, true)}
                                  >
                                    <Download className="w-3.5 h-3.5" />
                                  </Button>
                                </>
                              )}
                            </>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* STEP 11: Declaration, Signatures & Review */}
        {step === 11 && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <FieldLabel>Place</FieldLabel>
                <Input
                  value={proposal.signatures.place}
                  disabled={isReviewer}
                  placeholder="e.g., Mumbai"
                  onChange={(e) =>
                    setProposal((prev) => ({
                      ...prev,
                      signatures: { ...prev.signatures, place: e.target.value },
                    }))
                  }
                />
              </div>
              <div>
                <FieldLabel>Declaration Date</FieldLabel>
                <Input
                  type="date"
                  value={proposal.signatures.date}
                  disabled={isReviewer}
                  onChange={(e) =>
                    setProposal((prev) => ({
                      ...prev,
                      signatures: { ...prev.signatures, date: e.target.value },
                    }))
                  }
                />
              </div>
              <div>
                <FieldLabel>Document Retention Period (Years)</FieldLabel>
                <Input
                  type="number"
                  min={1}
                  max={30}
                  className="font-mono-num"
                  value={proposal.signatures.retentionPeriodYears}
                  disabled={isReviewer}
                  onChange={(e) =>
                    setProposal((prev) => ({
                      ...prev,
                      signatures: {
                        ...prev.signatures,
                        retentionPeriodYears: Math.max(1, Number(e.target.value) || 10),
                      },
                    }))
                  }
                />
              </div>
            </div>

            <div className="p-4 rounded-xl bg-[#F6F8FC] dark:bg-[#0B1320] border border-slate-200 dark:border-slate-800 space-y-2.5 text-xs">
              <label className="flex items-start gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={proposal.signatures.consentCaptured}
                  disabled={isReviewer}
                  onChange={(e) =>
                    setProposal((prev) => ({
                      ...prev,
                      signatures: {
                        ...prev.signatures,
                        consentCaptured: e.target.checked,
                        consentTimestamp: e.target.checked ? new Date().toISOString() : '',
                      },
                    }))
                  }
                  className="mt-0.5"
                />
                <span className="text-[#14243A] dark:text-slate-200">
                  <strong>Client Data Privacy Consent Captured:</strong> Proposer has given explicit consent to store KYC, health, and policy details for underwriting, policy issuance, and renewal servicing.
                </span>
              </label>

              <label className="flex items-start gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={proposal.signatures.declarationAccepted}
                  disabled={isReviewer}
                  onChange={(e) =>
                    setProposal((prev) => ({
                      ...prev,
                      signatures: { ...prev.signatures, declarationAccepted: e.target.checked },
                    }))
                  }
                  className="mt-0.5"
                />
                <span className="text-[#14243A] dark:text-slate-200">
                  <strong>Proposal Declaration Confirmed:</strong> All answers in Parts I–X are verified and complete. Signatures below are never auto-signed and require explicit wet-ink or e-Sign confirmation.
                </span>
              </label>
            </div>

            {/* All 4 Printed Signature Boxes */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {(
                [
                  ['proposerSignature', '1. Signature of Proposer'],
                  ['lifeAssuredSignature', '2. Signature of Life Assured'],
                  ['parentGuardianSignature', '3. Signature of Parent / Guardian (if minor)'],
                  ['witnessAdvisorSignature', '4. Signature of Witness / Advisor'],
                ] as const
              ).map(([sigKey, label]) => {
                const box = proposal.signatures[sigKey];
                return (
                  <div
                    key={sigKey}
                    className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2.5"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-[#14243A] dark:text-white">
                        {label}
                      </span>
                      <span
                        className={cn(
                          'text-[11px] font-medium',
                          box.signed ? 'text-[#15803D]' : 'text-slate-500'
                        )}
                      >
                        {box.signed ? 'Signed' : 'Unsigned'}
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <Input
                        placeholder="Signatory Name"
                        value={box.signatoryName}
                        disabled={isReviewer}
                        onChange={(e) =>
                          updateSignatureBox(sigKey, { signatoryName: e.target.value })
                        }
                      />
                      <NativeSelect
                        value={box.mode}
                        disabled={isReviewer}
                        onChange={(e) => {
                          const mode = e.target.value as InsuranceSignatureBox['mode'];
                          updateSignatureBox(sigKey, {
                            mode,
                            signed: mode !== 'Unsigned',
                            signedAt: mode !== 'Unsigned' ? box.signedAt || today : '',
                          });
                        }}
                      >
                        <option value="Unsigned">Unsigned (Print Blank)</option>
                        <option value="Physical Wet Ink">Physical Wet Ink</option>
                        <option value="Authorized e-Sign Confirmation">Authorized e-Sign Confirmation</option>
                      </NativeSelect>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Review Summary & Dual PDF Actions */}
            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-[#F6F8FC] dark:bg-[#0B1320] flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="text-xs space-y-1">
                <div className="font-semibold text-[#14243A] dark:text-white">
                  Proposal Review &amp; Dual PDF Export Options
                </div>
                <div className="text-slate-600 dark:text-slate-300">
                  Sum Proposed:{' '}
                  <strong className="font-mono-num">
                    {proposal.proposalDetails.sumProposed ? formatINR(Number(proposal.proposalDetails.sumProposed)) : '—'}
                  </strong>{' '}
                  · Premium:{' '}
                  <strong className="font-mono-num">
                    {proposal.proposalDetails.premium ? formatINR(Number(proposal.proposalDetails.premium)) : '—'}
                  </strong>{' '}
                  · Nominees: <strong>{proposal.nominees.length}</strong> · Previous Policies:{' '}
                  <strong>{proposal.previousInsurance.length}</strong>
                </div>
              </div>
              {!isReviewer && (
                <div className="flex items-center gap-2 flex-wrap">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setPdfFormat('original');
                      setPdfBlank(true);
                      setPdfOpen(true);
                    }}
                  >
                    Blank Form PDF
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setPdfFormat('original');
                      setPdfBlank(false);
                      setPdfOpen(true);
                    }}
                  >
                    Original Style PDF
                  </Button>
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => {
                      setPdfFormat('professional');
                      setPdfBlank(false);
                      setPdfOpen(true);
                    }}
                  >
                    Professional iYojana PDF
                  </Button>
                </div>
              )}
            </div>

            {linkedClient && !isReviewer && (
              <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={confirmClientSync}
                  onChange={(e) => setConfirmClientSync(e.target.checked)}
                />
                <span>
                  Also confirm non-destructive sync of updated address, contact, and employment details to Client Master ({linkedClient.id}) when saving.
                </span>
              </label>
            )}

            {/* Status & Audit Trail */}
            {auditLogs.length > 0 && (
              <div className="space-y-2">
                <h4 className="text-xs font-semibold text-[#14243A] dark:text-white">
                  Compliance &amp; Document Audit Trail
                </h4>
                <div className="max-h-44 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl">
                  {auditLogs.map((log) => (
                    <div key={log.id} className="px-3.5 py-2 text-xs flex items-center justify-between gap-3">
                      <div>
                        <span className="font-semibold text-[#14243A] dark:text-white">{log.action}:</span>{' '}
                        <span className="text-slate-600 dark:text-slate-300">{log.summary}</span>
                      </div>
                      <span className="text-[11px] text-slate-400 font-mono-num whitespace-nowrap">
                        {log.actorName} · {formatDateTimeIN(log.timestamp)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </Card>

      {/* Bottom Step Navigation Bar */}
      <div className="flex items-center justify-between gap-3">
        <Button
          variant="outline"
          size="sm"
          disabled={step === 1}
          onClick={() => setStep((s) => Math.max(1, s - 1))}
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Previous Step
        </Button>

        <div className="flex items-center gap-2">
          {!isReviewer && (
            <Button variant="outline" size="sm" disabled={saving} onClick={() => handleSave()}>
              <Save className="w-3.5 h-3.5" />
              Save Draft
            </Button>
          )}
          {step < 11 ? (
            <Button variant="accent" size="sm" onClick={() => setStep((s) => Math.min(11, s + 1))}>
              Next Step
              <ArrowRight className="w-3.5 h-3.5" />
            </Button>
          ) : (
            !isReviewer && (
              <Button
                variant="accent"
                size="sm"
                disabled={saving}
                onClick={() =>
                  handleSave(
                    proposal.proposalDetails.proposalStatus === 'Draft'
                      ? 'Proposal Completed'
                      : proposal.proposalDetails.proposalStatus
                  )
                }
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                Complete &amp; Save Proposal
              </Button>
            )
          )}
        </div>
      </div>

      {/* Quick Create New Client Modal */}
      <ModalDialog
        open={newClientModalOpen}
        onOpenChange={setNewClientModalOpen}
        title="Create New Client Master Record"
        description="Creates a relational Client Master profile and immediately pre-fills this insurance proposal."
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setNewClientModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="quick-new-client-form" variant="accent" size="sm">
              Create &amp; Link Client
            </Button>
          </>
        }
      >
        <form id="quick-new-client-form" onSubmit={handleCreateQuickClient} className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div className="sm:col-span-2">
            <FieldLabel required>Client Full Name</FieldLabel>
            <Input value={ncName} onChange={(e) => setNcName(e.target.value)} required />
          </div>
          <div>
            <FieldLabel required>Mobile Number</FieldLabel>
            <Input value={ncMobile} onChange={(e) => setNcMobile(e.target.value)} placeholder="9820112233" required />
          </div>
          <div>
            <FieldLabel>Email</FieldLabel>
            <Input type="email" value={ncEmail} onChange={(e) => setNcEmail(e.target.value)} />
          </div>
          <div>
            <FieldLabel required>Date of Birth</FieldLabel>
            <Input type="date" value={ncDob} onChange={(e) => setNcDob(e.target.value)} required />
          </div>
          <div>
            <FieldLabel>Gender</FieldLabel>
            <NativeSelect value={ncGender} onChange={(e) => setNcGender(e.target.value as 'Male' | 'Female' | 'Other')}>
              <option value="Male">Male</option>
              <option value="Female">Female</option>
              <option value="Other">Other</option>
            </NativeSelect>
          </div>
          <div>
            <FieldLabel>Marital Status</FieldLabel>
            <NativeSelect value={ncMarital} onChange={(e) => setNcMarital(e.target.value as 'Married' | 'Unmarried')}>
              <option value="Married">Married</option>
              <option value="Unmarried">Unmarried</option>
            </NativeSelect>
          </div>
          <div>
            <FieldLabel>City</FieldLabel>
            <Input value={ncCity} onChange={(e) => setNcCity(e.target.value)} />
          </div>
        </form>
      </ModalDialog>

      {/* Workflow Status & Policy Issuance Modal */}
      <ModalDialog
        open={statusModalOpen}
        onOpenChange={setStatusModalOpen}
        title="Update Insurance Proposal Workflow Status"
        description="Moving to Policy Issued automatically creates an Active policy in Insurance Master and Investment Master."
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setStatusModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="proposal-status-form" variant="accent" size="sm">
              Update Status
            </Button>
          </>
        }
      >
        <form id="proposal-status-form" onSubmit={handleStatusTransition} className="space-y-4">
          <div>
            <FieldLabel required>New Proposal Status</FieldLabel>
            <NativeSelect
              value={nextStatus}
              onChange={(e) => setNextStatus(e.target.value as InsuranceProposalStatus)}
            >
              {INSURANCE_PROPOSAL_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </NativeSelect>
          </div>
          {nextStatus === 'Policy Issued' && (
            <div>
              <FieldLabel required>Issued Policy Number</FieldLabel>
              <Input
                value={issuePolicyNo}
                onChange={(e) => setIssuePolicyNo(e.target.value)}
                placeholder="e.g., 914558210"
                required
              />
            </div>
          )}
          <div>
            <FieldLabel>Transition Remarks</FieldLabel>
            <Textarea
              rows={3}
              value={statusRemarks}
              onChange={(e) => setStatusRemarks(e.target.value)}
              placeholder="Note underwriting or insurer update..."
            />
          </div>
        </form>
      </ModalDialog>

      {/* Schedule Follow-up Modal */}
      <ModalDialog
        open={fuModalOpen}
        onOpenChange={setFuModalOpen}
        title="Schedule Insurance Follow-up & Reminder"
        description="Automatically syncs to Task Master and CRM Calendar, with optional Google Calendar export."
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setFuModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="insurance-fu-form" variant="accent" size="sm">
              Save &amp; Sync Task
            </Button>
          </>
        }
      >
        <form id="insurance-fu-form" onSubmit={handleScheduleFollowUp} className="space-y-3.5">
          <div>
            <FieldLabel>Follow-up Type</FieldLabel>
            <NativeSelect
              value={fuType}
              onChange={(e) => setFuType(e.target.value as typeof fuType)}
            >
              <option value="Pending Documentation">Pending Documentation</option>
              <option value="Medical Appointment">Medical Appointment</option>
              <option value="Underwriting Follow-up">Underwriting Follow-up</option>
              <option value="Policy Issuance">Policy Issuance</option>
              <option value="Premium Due Date">Premium Due Date</option>
              <option value="Policy Renewal Date">Policy Renewal Date</option>
            </NativeSelect>
          </div>
          <div>
            <FieldLabel>Task / Follow-up Title</FieldLabel>
            <Input
              value={fuTitle}
              onChange={(e) => setFuTitle(e.target.value)}
              placeholder={`${fuType} · ${proposal.personalDetails.fullName || proposal.id}`}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <FieldLabel required>Due Date</FieldLabel>
              <Input type="date" value={fuDate} onChange={(e) => setFuDate(e.target.value)} required />
            </div>
            <div>
              <FieldLabel>Priority</FieldLabel>
              <NativeSelect
                value={fuPriority}
                onChange={(e) => setFuPriority(e.target.value as 'High' | 'Medium' | 'Low')}
              >
                <option value="High">High</option>
                <option value="Medium">Medium</option>
                <option value="Low">Low</option>
              </NativeSelect>
            </div>
          </div>
          <div className="pt-1">
            <a
              href={buildGoogleCalendarUrl({
                title: fuTitle || `${fuType} (${proposal.id})`,
                dateISO: fuDate,
                details: `iYojana Insurance Master Follow-up for ${proposal.personalDetails.fullName || proposal.id}`,
              })}
              target="_blank"
              rel="noreferrer"
              className="text-xs text-[#2563EB] hover:underline"
            >
              Add directly to Google Calendar →
            </a>
          </div>
        </form>
      </ModalDialog>

      {/* Uploaded Document Preview Modal */}
      <ModalDialog
        open={Boolean(previewDoc)}
        onOpenChange={(open) => !open && setPreviewDoc(null)}
        title={previewDoc?.fileName || 'Document Preview'}
        maxWidth="max-w-3xl"
      >
        {previewDoc &&
          (previewDoc.mimeType === 'application/pdf' ? (
            <iframe
              title={previewDoc.fileName}
              src={previewDoc.dataUrl}
              className="w-full h-[65vh] border-0 rounded-lg"
            />
          ) : (
            <img
              src={previewDoc.dataUrl}
              alt={previewDoc.fileName}
              className="max-h-[65vh] mx-auto rounded-lg border border-slate-200 dark:border-slate-800"
            />
          ))}
      </ModalDialog>

      {/* Dual PDF Studio Modal */}
      <InsurancePdfModal
        open={pdfOpen}
        onOpenChange={setPdfOpen}
        proposal={proposal}
        initialFormat={pdfFormat}
        initialBlankMode={pdfBlank}
        onAuditLogged={() => {
          // refresh audit logs after download/print
        }}
      />
    </div>
  );
}
