import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Plus,
  ShieldAlert,
  Sparkles,
  Trash2,
  UserCheck,
  Users,
} from 'lucide-react';
import { toast } from 'sonner';
import { useCRM } from '@/src/context/CRMContext';
import {
  CLIENT_ACCOUNT_OPENING_STATUSES,
  CLIENT_KYC_STATUSES,
  CLIENT_STATUSES,
  Client,
  ClientStatus,
  ClientType,
  CommunicationMethod,
  FAMILY_RELATIONSHIPS,
  FamilyMember,
  FamilyRelationship,
  Gender,
  MaritalStatus,
  NomineeRecord,
  NomineeStatus,
  OCCUPATION_TYPES,
  OccupationType,
  RiskProfile,
  Segment,
} from '@/src/types/crm';
import {
  Button,
  FieldLabel,
  Input,
  ModalDialog,
  NativeSelect,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Textarea,
} from '@/src/components/ui/primitives';
import { getTodayISO_IST } from '@/src/lib/formatters';
import { normalizeClientRecord } from '@/src/lib/migrations';
import {
  buildClientFullName,
  calculateAge,
  getEighteenthBirthdayISO,
  validateClientRecord,
} from '@/src/lib/validators';
import { detectDuplicateClients, suggestClientClassification } from '@/src/lib/clientRules';
import { cn } from '@/src/lib/utils';

interface ClientFormModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialClient?: Client | null;
  defaultTab?: 'personal' | 'contact' | 'professional' | 'family' | 'nominees' | 'kyc';
  onSaved?: (client: Client) => void;
}

const INDIAN_STATES = [
  'Maharashtra',
  'Karnataka',
  'Delhi NCR',
  'Gujarat',
  'Tamil Nadu',
  'Telangana',
  'West Bengal',
  'Rajasthan',
  'Uttar Pradesh',
  'Kerala',
  'Punjab',
  'Haryana',
  'Madhya Pradesh',
  'Other',
];

export function ClientFormModal({
  open,
  onOpenChange,
  initialClient,
  defaultTab = 'personal',
  onSaved,
}: ClientFormModalProps) {
  const { state, activeActor, getClientPortfolioSummary, addClient, updateClient } = useCRM();
  const today = getTodayISO_IST();

  const [activeTab, setActiveTab] = useState(defaultTab);
  const [duplicateAcknowledged, setDuplicateAcknowledged] = useState(false);

  // Build editable draft state
  const [draft, setDraft] = useState<Client>(() =>
    normalizeClientRecord(
      initialClient || {
        firstName: '',
        lastName: '',
        fullName: '',
        maritalStatus: 'Married',
        clientType: 'Individual',
        segment: 'Retail',
        clientStatus: 'New',
        clientSince: today,
        onboardedDate: today,
        nextClientReview: today,
        relationshipManagerId: activeActor.employeeId || 'EMP-03',
        investmentHeadId: 'EMP-03',
      }
    )
  );

  // Sync when modal opens or target client changes
  useEffect(() => {
    if (!open) return;
    setActiveTab(defaultTab);
    setDuplicateAcknowledged(false);
    if (initialClient) {
      setDraft(normalizeClientRecord(initialClient));
    } else {
      const nextReview = (() => {
        const [y, m, d] = today.split('-').map(Number);
        return new Date(Date.UTC(y, m - 1, d + state.settings.defaultReviewCycleDays))
          .toISOString()
          .slice(0, 10);
      })();
      setDraft(
        normalizeClientRecord({
          firstName: '',
          middleName: '',
          lastName: '',
          fullName: '',
          gender: 'Male',
          dob: '1985-06-15',
          maritalStatus: 'Married',
          nationality: 'Indian',
          clientType: 'Individual',
          segment: 'Retail',
          clientStatus: 'New',
          clientSince: today,
          onboardedDate: today,
          nextClientReview: nextReview,
          sourceOfClient: 'Referral',
          relationshipManagerId: state.employees[0]?.id || 'EMP-03',
          investmentHeadId: 'EMP-03',
          kycStatus: 'Documents Requested',
          accountOpeningStatus: 'Application Started',
          nomineeStatus: 'Pending',
          contact: {
            primaryMobile: '+91 ',
            alternateMobile: '',
            whatsappSameAsPrimary: true,
            whatsappNumber: '+91 ',
            email: '',
            residentialAddress: '',
            correspondenceSameAsResidential: true,
            correspondenceAddress: '',
            city: 'Mumbai',
            state: 'Maharashtra',
            pinCode: '400001',
            country: 'India',
            preferredCommunicationMethod: 'WhatsApp',
          },
          financial: {
            riskProfile: 'Not Assessed',
            advisorConfirmed: false,
          },
        })
      );
    }
  }, [open, initialClient, defaultTab, today, state.settings.defaultReviewCycleDays, state.employees]);

  const computedFullName = useMemo(
    () => buildClientFullName(draft.firstName, draft.middleName, draft.lastName) || draft.fullName,
    [draft.firstName, draft.middleName, draft.lastName, draft.fullName]
  );

  const clientAge = useMemo(() => calculateAge(draft.dob, today), [draft.dob, today]);

  const portfolioAum = useMemo(
    () => (initialClient ? getClientPortfolioSummary(initialClient.id).currentValue : 0),
    [initialClient, getClientPortfolioSummary]
  );

  const classificationHint = useMemo(() => {
    if (!state.settings.classificationThresholds.autoSuggestOnClientForm) return null;
    return suggestClientClassification(
      portfolioAum,
      draft.financial.annualIncome ?? draft.professional.annualIncome,
      state.settings.classificationThresholds
    );
  }, [
    state.settings.classificationThresholds,
    portfolioAum,
    draft.financial.annualIncome,
    draft.professional.annualIncome,
  ]);

  const duplicateMatches = useMemo(() => {
    if (initialClient) return [];
    return detectDuplicateClients(
      {
        mobile: draft.contact.primaryMobile,
        email: draft.contact.email,
        panMasked: draft.panMasked,
        fullName: computedFullName,
        dob: draft.dob,
      },
      state.clients
    );
  }, [initialClient, draft.contact.primaryMobile, draft.contact.email, draft.panMasked, computedFullName, draft.dob, state.clients]);

  const validationIssues = useMemo(
    () =>
      validateClientRecord(
        {
          ...draft,
          fullName: computedFullName,
          mobile: draft.contact.primaryMobile,
          email: draft.contact.email,
        },
        today
      ),
    [draft, computedFullName, today]
  );

  const nomineeAllocTotal = useMemo(
    () => draft.nominees.reduce((sum, n) => sum + (Number(n.allocationPct) || 0), 0),
    [draft.nominees]
  );

  // Helpers for updating nested sections while preserving sync rules
  const updateContact = (patch: Partial<Client['contact']>) => {
    setDraft((prev) => {
      const nextContact = { ...prev.contact, ...patch };
      if (nextContact.whatsappSameAsPrimary) {
        nextContact.whatsappNumber = nextContact.primaryMobile;
      }
      if (nextContact.correspondenceSameAsResidential) {
        nextContact.correspondenceAddress = nextContact.residentialAddress;
      }
      return {
        ...prev,
        mobile: nextContact.primaryMobile,
        email: nextContact.email,
        city: nextContact.city,
        contact: nextContact,
      };
    });
  };

  const addFamilyMemberRow = (presetRel: FamilyRelationship = 'Son', presetName = '') => {
    const first = presetName.trim().split(' ')[0] || '';
    const last = presetName.trim().split(' ').slice(1).join(' ') || draft.lastName;
    const newMem: FamilyMember = {
      id: `FAM-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      clientId: draft.id || 'NEW',
      firstName: first,
      lastName: last,
      fullName: presetName.trim() || buildClientFullName(first, '', last),
      relationship: presetRel,
      dob: presetRel === 'Son' || presetRel === 'Daughter' ? '2014-05-10' : '1965-01-01',
      financiallyDependent: presetRel === 'Son' || presetRel === 'Daughter' || presetRel === 'Mother',
      isExistingClient: false,
      isNominee: false,
      isAlive: true,
    };
    setDraft((prev) => {
      const nextMembers = [...prev.familyMembers, newMem];
      const childCount = nextMembers.filter((m) => m.relationship === 'Son' || m.relationship === 'Daughter').length;
      return {
        ...prev,
        hasChildren: childCount > 0 ? true : prev.hasChildren,
        childrenCount: Math.max(prev.childrenCount, childCount),
        familyMembers: nextMembers,
      };
    });
  };

  const updateFamilyMember = (id: string, patch: Partial<FamilyMember>) => {
    setDraft((prev) => ({
      ...prev,
      familyMembers: prev.familyMembers.map((m) => {
        if (m.id !== id) return m;
        const merged = { ...m, ...patch };
        if ('firstName' in patch || 'middleName' in patch || 'lastName' in patch) {
          merged.fullName = buildClientFullName(merged.firstName, merged.middleName, merged.lastName);
        }
        return merged;
      }),
    }));
  };

  const removeFamilyMember = (id: string) => {
    setDraft((prev) => ({
      ...prev,
      familyMembers: prev.familyMembers.filter((m) => m.id !== id),
    }));
  };

  const addSpouseAsNominee = () => {
    if (draft.maritalStatus !== 'Married') return;
    const spouseName = draft.spouseName?.trim() || 'Spouse';
    const existingSpouseFam = draft.familyMembers.find(
      (m) => m.relationship === 'Husband' || m.relationship === 'Wife'
    );
    const remainingPct = Math.max(0, 100 - nomineeAllocTotal);
    const nom: NomineeRecord = {
      id: `NOM-${Date.now()}`,
      clientId: draft.id || 'NEW',
      linkedFamilyMemberId: existingSpouseFam?.id,
      fullName: existingSpouseFam?.fullName || spouseName,
      relationship: existingSpouseFam?.relationship || (draft.gender === 'Male' ? 'Wife' : 'Husband'),
      dob: existingSpouseFam?.dob || draft.spouseDob || '1985-01-01',
      phone: existingSpouseFam?.phone || draft.contact.primaryMobile,
      email: existingSpouseFam?.email || draft.contact.email,
      address: draft.contact.residentialAddress,
      allocationPct: draft.nominees.length === 0 ? 100 : remainingPct,
      institutionConfirmed: false,
      updatedAt: today,
    };
    setDraft((prev) => ({
      ...prev,
      nomineeStatus: 'Available',
      nominees: [...prev.nominees, nom],
    }));
    toast.success(`Added ${nom.fullName} to Nominee Details.`);
    setActiveTab('nominees');
  };

  const addNomineeFromFamily = (memberId: string) => {
    const member = draft.familyMembers.find((m) => m.id === memberId);
    if (!member) return;
    if (draft.nominees.some((n) => n.linkedFamilyMemberId === memberId)) {
      toast.info(`${member.fullName} is already listed as a nominee.`);
      return;
    }
    const remaining = Math.max(0, 100 - nomineeAllocTotal);
    const newNom: NomineeRecord = {
      id: `NOM-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      clientId: draft.id || 'NEW',
      linkedFamilyMemberId: member.id,
      fullName: member.fullName,
      relationship: member.customRelationship || member.relationship,
      dob: member.dob || '1990-01-01',
      phone: member.phone,
      email: member.email,
      address: draft.contact.residentialAddress,
      allocationPct: draft.nominees.length === 0 ? 100 : remaining,
      institutionConfirmed: false,
      updatedAt: today,
    };
    setDraft((prev) => ({
      ...prev,
      nomineeStatus: 'Available',
      nominees: [...prev.nominees, newNom],
      familyMembers: prev.familyMembers.map((m) => (m.id === memberId ? { ...m, isNominee: true } : m)),
    }));
  };

  const addNewNominee = () => {
    const remaining = Math.max(0, 100 - nomineeAllocTotal);
    const newNom: NomineeRecord = {
      id: `NOM-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      clientId: draft.id || 'NEW',
      fullName: '',
      relationship: 'Daughter',
      dob: '2015-01-01',
      address: draft.contact.residentialAddress,
      allocationPct: draft.nominees.length === 0 ? 100 : remaining,
      institutionConfirmed: false,
      updatedAt: today,
    };
    setDraft((prev) => ({
      ...prev,
      nomineeStatus: 'Available',
      nominees: [...prev.nominees, newNom],
    }));
  };

  const updateNominee = (id: string, patch: Partial<NomineeRecord>) => {
    setDraft((prev) => ({
      ...prev,
      nominees: prev.nominees.map((n) => (n.id === id ? { ...n, ...patch, updatedAt: today } : n)),
    }));
  };

  const removeNominee = (id: string) => {
    setDraft((prev) => {
      const target = prev.nominees.find((n) => n.id === id);
      const nextNominees = prev.nominees.filter((n) => n.id !== id);
      return {
        ...prev,
        nominees: nextNominees,
        familyMembers: prev.familyMembers.map((m) =>
          target?.linkedFamilyMemberId === m.id ? { ...m, isNominee: false } : m
        ),
      };
    });
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (validationIssues.length > 0) {
      const first = validationIssues[0];
      toast.error(`${first.section}: ${first.message}`);
      return;
    }
    if (!initialClient && duplicateMatches.length > 0 && !duplicateAcknowledged) {
      toast.error('Potential duplicate client detected. Acknowledge or update matching fields.');
      return;
    }

    const prepared = normalizeClientRecord({
      ...draft,
      fullName: computedFullName,
      mobile: draft.contact.primaryMobile,
      email: draft.contact.email,
      city: draft.contact.city,
      relationshipManagerId: draft.assignments.primaryRmId,
      investmentHeadId: draft.assignments.reportingManagerId || draft.investmentHeadId,
      kycStatus: draft.kycDetails.kycStatus,
      accountOpeningStatus: draft.kycDetails.accountOpeningStatus,
    });

    if (initialClient) {
      const overrideNote =
        prepared.classificationOverride?.isOverridden && prepared.classificationOverride.reason
          ? `Classification set to ${prepared.segment} (Override: ${prepared.classificationOverride.reason}).`
          : undefined;
      updateClient(
        prepared,
        overrideNote,
        overrideNote ? 'Classification Change' : undefined
      );
      toast.success(`Saved updates for ${prepared.fullName} (${prepared.id}).`);
      onSaved?.(prepared);
    } else {
      const created = addClient(prepared);
      toast.success(`Created Client ${created.id} — ${created.fullName}`);
      onSaved?.(created);
    }
    onOpenChange(false);
  };

  const childMembers = draft.familyMembers.filter((m) => m.relationship === 'Son' || m.relationship === 'Daughter');

  return (
    <ModalDialog
      open={open}
      onOpenChange={onOpenChange}
      title={initialClient ? `Edit Client Profile · ${initialClient.id}` : 'Register New Client (13-Section Master)'}
      description="Complete KYC, family graph, nominee compliance, conditional marital/occupation rules, and 5-role assignments."
      maxWidth="max-w-5xl"
      footer={
        <div className="flex items-center justify-between w-full gap-3 flex-wrap">
          <div className="text-xs text-slate-500">
            {validationIssues.length > 0 ? (
              <span className="text-[#DC2626] dark:text-red-400 font-medium inline-flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5" />
                {validationIssues.length} validation issue(s): {validationIssues[0].message}
              </span>
            ) : (
              <span className="text-[#16A34A] dark:text-emerald-400 font-medium inline-flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5" />
                All required Client Master validations satisfied
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button variant="accent" size="sm" onClick={handleSave}>
              {initialClient ? 'Save Client Profile' : 'Create Client Record'}
            </Button>
          </div>
        </div>
      }
    >
      <form onSubmit={handleSave} className="space-y-4">
        {/* Live Duplicate Warning Banner */}
        {duplicateMatches.length > 0 && (
          <div className="p-3.5 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 text-xs space-y-2">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2 font-semibold text-amber-900 dark:text-amber-200">
                <ShieldAlert className="w-4 h-4 shrink-0" />
                <span>Potential Duplicate Client Record(s) Detected</span>
              </div>
              <label className="inline-flex items-center gap-2 cursor-pointer font-medium text-amber-900 dark:text-amber-200">
                <input
                  type="checkbox"
                  checked={duplicateAcknowledged}
                  onChange={(e) => setDuplicateAcknowledged(e.target.checked)}
                  className="w-3.5 h-3.5 accent-[#12A89D]"
                />
                <span>Confirm separate Client record (override duplicate alert)</span>
              </label>
            </div>
            <div className="space-y-1 text-amber-800 dark:text-amber-300">
              {duplicateMatches.map((m) => (
                <div key={m.client.id} className="font-mono-num">
                  • {m.client.id} — {m.client.fullName} (Matched on: {m.matchedBy.join(', ')})
                </div>
              ))}
            </div>
          </div>
        )}

        <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as typeof activeTab)} className="space-y-4">
          <TabsList className="w-full">
            <TabsTrigger value="personal">1. Personal &amp; Entity</TabsTrigger>
            <TabsTrigger value="contact">2. Contact &amp; Address</TabsTrigger>
            <TabsTrigger value="professional">3. Professional &amp; Financial</TabsTrigger>
            <TabsTrigger value="family">4. Family ({draft.familyMembers.length})</TabsTrigger>
            <TabsTrigger value="nominees">5. Nominees ({draft.nominees.length})</TabsTrigger>
            <TabsTrigger value="kyc">6. KYC &amp; Assignments</TabsTrigger>
          </TabsList>

          {/* TAB 1: PERSONAL INFORMATION */}
          <TabsContent value="personal" className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <FieldLabel>Client ID</FieldLabel>
                <Input
                  value={initialClient ? initialClient.id : 'Auto-generated (CL-XXXX)'}
                  disabled
                  className="font-mono-num"
                />
              </div>
              <div>
                <FieldLabel>Client Type</FieldLabel>
                <NativeSelect
                  value={draft.clientType}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      clientType: e.target.value as ClientType,
                      clientTypeDetails: p.clientTypeDetails || {},
                    }))
                  }
                >
                  {(['Individual', 'Joint', 'HUF', 'Corporate', 'Trust', 'Other'] as ClientType[]).map((t) => (
                    <option key={t} value={t}>{t}</option>
                  ))}
                </NativeSelect>
              </div>
              <div>
                <FieldLabel>Client Status</FieldLabel>
                <NativeSelect
                  value={draft.clientStatus}
                  onChange={(e) => setDraft((p) => ({ ...p, clientStatus: e.target.value as ClientStatus }))}
                >
                  {CLIENT_STATUSES.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </NativeSelect>
              </div>

              <div>
                <FieldLabel required>First Name</FieldLabel>
                <Input
                  value={draft.firstName}
                  onChange={(e) => setDraft((p) => ({ ...p, firstName: e.target.value }))}
                  placeholder="e.g. Rajeshwar"
                />
              </div>
              <div>
                <FieldLabel>Middle Name</FieldLabel>
                <Input
                  value={draft.middleName || ''}
                  onChange={(e) => setDraft((p) => ({ ...p, middleName: e.target.value }))}
                  placeholder="Optional"
                />
              </div>
              <div>
                <FieldLabel>Last Name</FieldLabel>
                <Input
                  value={draft.lastName}
                  onChange={(e) => setDraft((p) => ({ ...p, lastName: e.target.value }))}
                  placeholder="e.g. Deshmukh"
                />
              </div>

              <div>
                <FieldLabel>Gender</FieldLabel>
                <NativeSelect
                  value={draft.gender}
                  onChange={(e) => setDraft((p) => ({ ...p, gender: e.target.value as Gender }))}
                >
                  {(['Male', 'Female', 'Other', 'Prefer not to say'] as Gender[]).map((g) => (
                    <option key={g} value={g}>{g}</option>
                  ))}
                </NativeSelect>
              </div>
              <div>
                <FieldLabel required>
                  Date of Birth{' '}
                  {clientAge !== null && (
                    <span className="font-mono-num text-[#12A89D] ml-1">(Age: {clientAge} yrs)</span>
                  )}
                </FieldLabel>
                <Input
                  type="date"
                  value={draft.dob}
                  onChange={(e) => setDraft((p) => ({ ...p, dob: e.target.value }))}
                />
              </div>
              <div>
                <FieldLabel required>Marital Status</FieldLabel>
                <NativeSelect
                  value={draft.maritalStatus}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      maritalStatus: e.target.value as MaritalStatus,
                    }))
                  }
                >
                  <option value="Married">Married</option>
                  <option value="Unmarried">Unmarried</option>
                </NativeSelect>
              </div>

              <div>
                <FieldLabel>Nationality</FieldLabel>
                <Input
                  value={draft.nationality}
                  onChange={(e) => setDraft((p) => ({ ...p, nationality: e.target.value }))}
                />
              </div>
              <div>
                <FieldLabel>Client Classification</FieldLabel>
                <NativeSelect
                  value={draft.segment}
                  onChange={(e) => {
                    const nextSeg = e.target.value as Segment;
                    const differsFromSuggested = Boolean(
                      classificationHint && classificationHint.suggested !== nextSeg
                    );
                    setDraft((p) => ({
                      ...p,
                      segment: nextSeg,
                      classificationOverride: differsFromSuggested
                        ? {
                            isOverridden: true,
                            reason: p.classificationOverride?.reason || '',
                            overriddenById: activeActor.employeeId,
                            overriddenAt: today,
                          }
                        : { isOverridden: false, reason: '' },
                    }));
                  }}
                >
                  <option value="Retail">Retail</option>
                  <option value="HNI">HNI</option>
                  <option value="Ultra HNI">Ultra HNI</option>
                </NativeSelect>
                {classificationHint && classificationHint.suggested !== draft.segment && (
                  <div className="mt-1 space-y-1">
                    <div className="flex items-center justify-between gap-2 text-[11px] text-[#12A89D]">
                      <span className="inline-flex items-center gap-1">
                        <Sparkles className="w-3 h-3" />
                        Suggested: {classificationHint.suggested}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setDraft((p) => ({
                            ...p,
                            segment: classificationHint.suggested,
                            classificationOverride: { isOverridden: false, reason: '' },
                          }))
                        }
                        className="underline font-medium cursor-pointer"
                      >
                        Apply Suggested
                      </button>
                    </div>
                  </div>
                )}
              </div>
              <div>
                <FieldLabel>Classification Override Reason</FieldLabel>
                <Input
                  value={draft.classificationOverride?.reason || ''}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      classificationOverride: {
                        isOverridden: Boolean(e.target.value.trim()) || Boolean(classificationHint && classificationHint.suggested !== p.segment),
                        reason: e.target.value,
                        overriddenById: activeActor.employeeId,
                        overriddenAt: today,
                      },
                    }))
                  }
                  placeholder="Optional reason for manual tier override"
                />
              </div>
              <div>
                <FieldLabel>Family Group ID (Optional)</FieldLabel>
                <Input
                  value={draft.familyGroupId || ''}
                  onChange={(e) => setDraft((p) => ({ ...p, familyGroupId: e.target.value.trim() || undefined }))}
                  placeholder="Auto-linked or e.g. FAM-GRP-001"
                  className="font-mono-num"
                />
              </div>
              <div>
                <FieldLabel>Client Since</FieldLabel>
                <Input
                  type="date"
                  value={draft.clientSince}
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, clientSince: e.target.value, onboardedDate: e.target.value }))
                  }
                />
              </div>

              <div>
                <FieldLabel>Source of Client</FieldLabel>
                <NativeSelect
                  value={draft.sourceOfClient}
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, sourceOfClient: e.target.value as Client['sourceOfClient'] }))
                  }
                >
                  <option value="Referral">Referral</option>
                  <option value="Existing Client Intro">Existing Client Intro</option>
                  <option value="Wealth Seminar">Wealth Seminar</option>
                  <option value="Partner Channel">Partner Channel</option>
                  <option value="Website Inquiry">Website Inquiry</option>
                  <option value="Direct Outreach">Direct Outreach</option>
                  <option value="Direct Walk-in">Direct Walk-in</option>
                </NativeSelect>
              </div>
              <div>
                <FieldLabel>Referred By</FieldLabel>
                <Input
                  value={draft.referredBy || ''}
                  onChange={(e) => setDraft((p) => ({ ...p, referredBy: e.target.value }))}
                  placeholder="Referrer name or partner"
                />
              </div>
              <div>
                <FieldLabel>Next Portfolio Review Date</FieldLabel>
                <Input
                  type="date"
                  value={draft.nextClientReview}
                  onChange={(e) => setDraft((p) => ({ ...p, nextClientReview: e.target.value }))}
                />
              </div>
            </div>

            {/* Conditional Business Rule: IF Marital Status = Married */}
            {draft.maritalStatus === 'Married' ? (
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#0F1929] border border-slate-200 dark:border-slate-800 space-y-3">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="text-xs font-semibold text-[#14243A] dark:text-white">
                    Spouse Details &amp; Linking (Marital Status = Married)
                  </div>
                  <Button type="button" variant="outline" size="sm" onClick={addSpouseAsNominee}>
                    <UserCheck className="w-3.5 h-3.5" />
                    Add Spouse as Nominee
                  </Button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <FieldLabel>Spouse Full Name</FieldLabel>
                    <Input
                      value={draft.spouseName || ''}
                      onChange={(e) => setDraft((p) => ({ ...p, spouseName: e.target.value }))}
                      placeholder="Spouse name"
                    />
                  </div>
                  <div>
                    <FieldLabel>Spouse Date of Birth</FieldLabel>
                    <Input
                      type="date"
                      value={draft.spouseDob || ''}
                      onChange={(e) => setDraft((p) => ({ ...p, spouseDob: e.target.value }))}
                    />
                  </div>
                  <div>
                    <FieldLabel>Marriage Anniversary (Optional)</FieldLabel>
                    <Input
                      type="date"
                      value={draft.marriageAnniversary || ''}
                      onChange={(e) => setDraft((p) => ({ ...p, marriageAnniversary: e.target.value }))}
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <FieldLabel>Link Spouse to Existing iYojana Client Record</FieldLabel>
                    <NativeSelect
                      value={draft.spouseClientId || ''}
                      onChange={(e) => setDraft((p) => ({ ...p, spouseClientId: e.target.value || undefined }))}
                    >
                      <option value="">Not linked to separate Client record</option>
                      {state.clients
                        .filter((c) => c.id !== draft.id && !c.isArchived)
                        .map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.id} — {c.fullName} ({c.city})
                          </option>
                        ))}
                    </NativeSelect>
                  </div>
                </div>
              </div>
            ) : (
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#0F1929] border border-slate-200/80 dark:border-slate-800 text-xs text-slate-500">
                Marital Status is Unmarried — spouse-specific fields are hidden without deleting any stored parents, children, or dependants in Family Information.
              </div>
            )}

            {/* Conditional Entity Details by Client Type */}
            {draft.clientType !== 'Individual' && (
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#0F1929] border border-slate-200 dark:border-slate-800 space-y-3">
                <div className="text-xs font-semibold text-[#14243A] dark:text-white">
                  Entity &amp; Holding Details ({draft.clientType})
                </div>
                {draft.clientType === 'HUF' && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <FieldLabel required>HUF Karta Name</FieldLabel>
                      <Input
                        value={draft.clientTypeDetails?.hufKartaName || ''}
                        onChange={(e) =>
                          setDraft((p) => ({
                            ...p,
                            clientTypeDetails: { ...p.clientTypeDetails, hufKartaName: e.target.value },
                          }))
                        }
                      />
                    </div>
                    <div>
                      <FieldLabel>HUF PAN</FieldLabel>
                      <Input
                        value={draft.clientTypeDetails?.hufPanMasked || ''}
                        onChange={(e) =>
                          setDraft((p) => ({
                            ...p,
                            clientTypeDetails: {
                              ...p.clientTypeDetails,
                              hufPanMasked: e.target.value.toUpperCase(),
                            },
                          }))
                        }
                      />
                    </div>
                    <div>
                      <FieldLabel>Coparceners Count</FieldLabel>
                      <Input
                        type="number"
                        min={1}
                        value={draft.clientTypeDetails?.hufCoparcenersCount || 2}
                        onChange={(e) =>
                          setDraft((p) => ({
                            ...p,
                            clientTypeDetails: {
                              ...p.clientTypeDetails,
                              hufCoparcenersCount: Number(e.target.value) || 1,
                            },
                          }))
                        }
                      />
                    </div>
                  </div>
                )}
                {draft.clientType === 'Corporate' && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <FieldLabel required>Corporate Legal Name</FieldLabel>
                      <Input
                        value={draft.clientTypeDetails?.corporateLegalName || ''}
                        onChange={(e) =>
                          setDraft((p) => ({
                            ...p,
                            clientTypeDetails: { ...p.clientTypeDetails, corporateLegalName: e.target.value },
                          }))
                        }
                      />
                    </div>
                    <div>
                      <FieldLabel>CIN / Registration No.</FieldLabel>
                      <Input
                        value={draft.clientTypeDetails?.corporateCin || ''}
                        onChange={(e) =>
                          setDraft((p) => ({
                            ...p,
                            clientTypeDetails: { ...p.clientTypeDetails, corporateCin: e.target.value },
                          }))
                        }
                      />
                    </div>
                    <div>
                      <FieldLabel>Authorized Signatories</FieldLabel>
                      <Input
                        value={draft.clientTypeDetails?.authorizedSignatories || ''}
                        onChange={(e) =>
                          setDraft((p) => ({
                            ...p,
                            clientTypeDetails: { ...p.clientTypeDetails, authorizedSignatories: e.target.value },
                          }))
                        }
                      />
                    </div>
                  </div>
                )}
                {draft.clientType === 'Trust' && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <FieldLabel required>Trust Name</FieldLabel>
                      <Input
                        value={draft.clientTypeDetails?.trustName || ''}
                        onChange={(e) =>
                          setDraft((p) => ({
                            ...p,
                            clientTypeDetails: { ...p.clientTypeDetails, trustName: e.target.value },
                          }))
                        }
                      />
                    </div>
                    <div>
                      <FieldLabel>Trust Registration No.</FieldLabel>
                      <Input
                        value={draft.clientTypeDetails?.trustRegistrationNo || ''}
                        onChange={(e) =>
                          setDraft((p) => ({
                            ...p,
                            clientTypeDetails: { ...p.clientTypeDetails, trustRegistrationNo: e.target.value },
                          }))
                        }
                      />
                    </div>
                    <div>
                      <FieldLabel>Trustees</FieldLabel>
                      <Input
                        value={draft.clientTypeDetails?.trusteesList || ''}
                        onChange={(e) =>
                          setDraft((p) => ({
                            ...p,
                            clientTypeDetails: { ...p.clientTypeDetails, trusteesList: e.target.value },
                          }))
                        }
                      />
                    </div>
                  </div>
                )}
                {(draft.clientType === 'Joint' || draft.clientType === 'Other') && (
                  <div>
                    <FieldLabel>Joint Holder / Entity Description</FieldLabel>
                    <Input
                      value={
                        draft.clientTypeDetails?.otherTypeDescription ||
                        draft.clientTypeDetails?.jointHolders?.map((j) => `${j.fullName} (${j.relation})`).join(', ') ||
                        ''
                      }
                      onChange={(e) =>
                        setDraft((p) => ({
                          ...p,
                          clientTypeDetails: { ...p.clientTypeDetails, otherTypeDescription: e.target.value },
                        }))
                      }
                      placeholder="Joint holder name, PAN, and holding mode (Either or Survivor)"
                    />
                  </div>
                )}
              </div>
            )}

            <div>
              <FieldLabel>Remarks / Advisory Notes</FieldLabel>
              <Textarea
                rows={2}
                value={draft.remarks || draft.notes}
                onChange={(e) => setDraft((p) => ({ ...p, remarks: e.target.value, notes: e.target.value }))}
              />
            </div>
          </TabsContent>

          {/* TAB 2: CONTACT INFORMATION */}
          <TabsContent value="contact" className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <FieldLabel required>Primary Mobile Number</FieldLabel>
                <Input
                  value={draft.contact.primaryMobile}
                  onChange={(e) => updateContact({ primaryMobile: e.target.value })}
                  placeholder="+91 98200 12345"
                />
              </div>
              <div>
                <FieldLabel>Alternate Mobile Number</FieldLabel>
                <Input
                  value={draft.contact.alternateMobile || ''}
                  onChange={(e) => updateContact({ alternateMobile: e.target.value })}
                  placeholder="Optional +91 98..."
                />
              </div>

              <div className="sm:col-span-2 p-3.5 rounded-lg bg-slate-50 dark:bg-[#0F1929] border border-slate-200 dark:border-slate-800 space-y-3">
                <label className="flex items-center gap-2.5 text-xs font-medium cursor-pointer">
                  <input
                    type="checkbox"
                    checked={draft.contact.whatsappSameAsPrimary}
                    onChange={(e) => updateContact({ whatsappSameAsPrimary: e.target.checked })}
                    className="w-4 h-4 accent-[#12A89D]"
                  />
                  <span>WhatsApp Number is the same as Primary Mobile Number (auto-sync)</span>
                </label>
                {!draft.contact.whatsappSameAsPrimary ? (
                  <div>
                    <FieldLabel required>Separate WhatsApp Number</FieldLabel>
                    <Input
                      value={draft.contact.whatsappNumber}
                      onChange={(e) => updateContact({ whatsappNumber: e.target.value })}
                      placeholder="+91 98..."
                    />
                  </div>
                ) : (
                  <div className="text-xs font-mono-num text-slate-500">
                    Synced WhatsApp Number: <strong>{draft.contact.primaryMobile || '—'}</strong>
                  </div>
                )}
              </div>

              <div>
                <FieldLabel required>Email Address</FieldLabel>
                <Input
                  type="email"
                  value={draft.contact.email}
                  onChange={(e) => updateContact({ email: e.target.value })}
                  placeholder="client@domain.in"
                />
              </div>
              <div>
                <FieldLabel>Preferred Communication Method</FieldLabel>
                <NativeSelect
                  value={draft.contact.preferredCommunicationMethod}
                  onChange={(e) =>
                    updateContact({ preferredCommunicationMethod: e.target.value as CommunicationMethod })
                  }
                >
                  {(['WhatsApp', 'Phone Call', 'Email', 'In-Person Meeting'] as CommunicationMethod[]).map((m) => (
                    <option key={m} value={m}>{m}</option>
                  ))}
                </NativeSelect>
              </div>

              <div className="sm:col-span-2">
                <FieldLabel>Residential Address</FieldLabel>
                <Textarea
                  rows={2}
                  value={draft.contact.residentialAddress}
                  onChange={(e) => updateContact({ residentialAddress: e.target.value })}
                  placeholder="Flat / House No., Society, Street, Locality"
                />
              </div>

              <div className="sm:col-span-2 p-3.5 rounded-lg bg-slate-50 dark:bg-[#0F1929] border border-slate-200 dark:border-slate-800 space-y-3">
                <label className="flex items-center gap-2.5 text-xs font-medium cursor-pointer">
                  <input
                    type="checkbox"
                    checked={draft.contact.correspondenceSameAsResidential}
                    onChange={(e) => updateContact({ correspondenceSameAsResidential: e.target.checked })}
                    className="w-4 h-4 accent-[#12A89D]"
                  />
                  <span>Correspondence Address is the same as Residential Address (auto-populate)</span>
                </label>
                {!draft.contact.correspondenceSameAsResidential ? (
                  <div>
                    <FieldLabel>Separate Correspondence Address</FieldLabel>
                    <Textarea
                      rows={2}
                      value={draft.contact.correspondenceAddress}
                      onChange={(e) => updateContact({ correspondenceAddress: e.target.value })}
                      placeholder="Office or mailing address"
                    />
                  </div>
                ) : (
                  <div className="text-xs text-slate-500">
                    Synced Correspondence Address: {draft.contact.residentialAddress || 'Same as Residential'}
                  </div>
                )}
              </div>

              <div>
                <FieldLabel>City</FieldLabel>
                <Input
                  value={draft.contact.city}
                  onChange={(e) => updateContact({ city: e.target.value })}
                />
              </div>
              <div>
                <FieldLabel>State</FieldLabel>
                <NativeSelect
                  value={draft.contact.state}
                  onChange={(e) => updateContact({ state: e.target.value })}
                >
                  {INDIAN_STATES.map((st) => (
                    <option key={st} value={st}>{st}</option>
                  ))}
                </NativeSelect>
              </div>
              <div>
                <FieldLabel>PIN Code (6 digits)</FieldLabel>
                <Input
                  value={draft.contact.pinCode}
                  onChange={(e) => updateContact({ pinCode: e.target.value })}
                  placeholder="400051"
                  maxLength={6}
                />
              </div>
              <div>
                <FieldLabel>Country</FieldLabel>
                <Input
                  value={draft.contact.country}
                  onChange={(e) => updateContact({ country: e.target.value })}
                />
              </div>
            </div>
          </TabsContent>

          {/* TAB 3: PROFESSIONAL & FINANCIAL */}
          <TabsContent value="professional" className="space-y-5">
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#0F1929] border border-slate-200 dark:border-slate-800 space-y-4">
              <div className="text-xs font-semibold text-[#14243A] dark:text-white">
                Section 3: Professional Information (Dynamic Occupation Fields)
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <FieldLabel>Occupation Type</FieldLabel>
                  <NativeSelect
                    value={draft.professional.occupationType}
                    onChange={(e) =>
                      setDraft((p) => ({
                        ...p,
                        professional: { ...p.professional, occupationType: e.target.value as OccupationType },
                      }))
                    }
                  >
                    {OCCUPATION_TYPES.map((occ) => (
                      <option key={occ} value={occ}>{occ}</option>
                    ))}
                  </NativeSelect>
                </div>

                {draft.professional.occupationType === 'Salaried' && (
                  <>
                    <div>
                      <FieldLabel>Employer Name</FieldLabel>
                      <Input
                        value={draft.professional.employerOrBusinessName || ''}
                        onChange={(e) =>
                          setDraft((p) => ({
                            ...p,
                            professional: { ...p.professional, employerOrBusinessName: e.target.value },
                          }))
                        }
                      />
                    </div>
                    <div>
                      <FieldLabel>Designation</FieldLabel>
                      <Input
                        value={draft.professional.designationOrRole || ''}
                        onChange={(e) =>
                          setDraft((p) => ({
                            ...p,
                            professional: { ...p.professional, designationOrRole: e.target.value },
                          }))
                        }
                      />
                    </div>
                  </>
                )}

                {(draft.professional.occupationType === 'Business Owner' ||
                  draft.professional.occupationType === 'Self-employed') && (
                  <>
                    <div>
                      <FieldLabel>Business / Enterprise Name</FieldLabel>
                      <Input
                        value={draft.professional.employerOrBusinessName || ''}
                        onChange={(e) =>
                          setDraft((p) => ({
                            ...p,
                            professional: { ...p.professional, employerOrBusinessName: e.target.value },
                          }))
                        }
                      />
                    </div>
                    <div>
                      <FieldLabel>Industry / Sector</FieldLabel>
                      <Input
                        value={draft.professional.industryOrSector || ''}
                        onChange={(e) =>
                          setDraft((p) => ({
                            ...p,
                            professional: { ...p.professional, industryOrSector: e.target.value },
                          }))
                        }
                      />
                    </div>
                  </>
                )}

                {draft.professional.occupationType === 'Professional' && (
                  <>
                    <div>
                      <FieldLabel>Practice / Qualification (CA, MD, Adv...)</FieldLabel>
                      <Input
                        value={draft.professional.practiceQualification || ''}
                        onChange={(e) =>
                          setDraft((p) => ({
                            ...p,
                            professional: { ...p.professional, practiceQualification: e.target.value },
                          }))
                        }
                      />
                    </div>
                    <div>
                      <FieldLabel>Hospital / Firm / Practice Name</FieldLabel>
                      <Input
                        value={draft.professional.employerOrBusinessName || ''}
                        onChange={(e) =>
                          setDraft((p) => ({
                            ...p,
                            professional: { ...p.professional, employerOrBusinessName: e.target.value },
                          }))
                        }
                      />
                    </div>
                  </>
                )}

                {draft.professional.occupationType === 'Retired' && (
                  <>
                    <div>
                      <FieldLabel>Former Organization / Role</FieldLabel>
                      <Input
                        value={draft.professional.employerOrBusinessName || ''}
                        onChange={(e) =>
                          setDraft((p) => ({
                            ...p,
                            professional: { ...p.professional, employerOrBusinessName: e.target.value },
                          }))
                        }
                      />
                    </div>
                    <div>
                      <FieldLabel>Pension / Annuity Source</FieldLabel>
                      <Input
                        value={draft.professional.pensionSource || ''}
                        onChange={(e) =>
                          setDraft((p) => ({
                            ...p,
                            professional: { ...p.professional, pensionSource: e.target.value },
                          }))
                        }
                      />
                    </div>
                  </>
                )}

                {draft.professional.occupationType === 'Student' && (
                  <div>
                    <FieldLabel>Institution &amp; Course</FieldLabel>
                    <Input
                      value={draft.professional.institutionOrCourse || ''}
                      onChange={(e) =>
                        setDraft((p) => ({
                          ...p,
                          professional: { ...p.professional, institutionOrCourse: e.target.value },
                        }))
                      }
                    />
                  </div>
                )}

                {(draft.professional.occupationType === 'Homemaker' ||
                  draft.professional.occupationType === 'Unemployed') && (
                  <div>
                    <FieldLabel>Household Financial Support Source</FieldLabel>
                    <Input
                      value={draft.professional.financialSupportSource || ''}
                      onChange={(e) =>
                        setDraft((p) => ({
                          ...p,
                          professional: { ...p.professional, financialSupportSource: e.target.value },
                        }))
                      }
                    />
                  </div>
                )}

                {draft.professional.occupationType === 'Other' && (
                  <div>
                    <FieldLabel>Specify Occupation</FieldLabel>
                    <Input
                      value={draft.professional.customOccupation || ''}
                      onChange={(e) =>
                        setDraft((p) => ({
                          ...p,
                          professional: { ...p.professional, customOccupation: e.target.value },
                        }))
                      }
                    />
                  </div>
                )}

                <div>
                  <FieldLabel>Source of Wealth</FieldLabel>
                  <Input
                    value={draft.professional.sourceOfWealth || ''}
                    onChange={(e) =>
                      setDraft((p) => ({
                        ...p,
                        professional: { ...p.professional, sourceOfWealth: e.target.value },
                      }))
                    }
                    placeholder="Salary, Business Profits, Inheritance..."
                  />
                </div>
              </div>
            </div>

            <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#0F1929] border border-slate-200 dark:border-slate-800 space-y-4">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="text-xs font-semibold text-[#14243A] dark:text-white">
                  Section 6: Financial Profile &amp; Advisor-Confirmed Risk Assessment
                </div>
                <span className="text-[11px] text-slate-500">
                  Risk Profile is never auto-inferred from age, gender, or marital status
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <FieldLabel>Annual Income (₹)</FieldLabel>
                  <Input
                    type="number"
                    min={0}
                    value={draft.financial.annualIncome ?? ''}
                    onChange={(e) => {
                      const val = e.target.value ? Number(e.target.value) : undefined;
                      setDraft((p) => ({
                        ...p,
                        financial: { ...p.financial, annualIncome: val },
                        professional: { ...p.professional, annualIncome: val },
                      }));
                    }}
                  />
                </div>
                <div>
                  <FieldLabel>Monthly Investable Surplus (₹)</FieldLabel>
                  <Input
                    type="number"
                    min={0}
                    value={draft.financial.monthlyInvestableSurplus ?? ''}
                    onChange={(e) =>
                      setDraft((p) => ({
                        ...p,
                        financial: {
                          ...p.financial,
                          monthlyInvestableSurplus: e.target.value ? Number(e.target.value) : undefined,
                        },
                      }))
                    }
                  />
                </div>
                <div>
                  <FieldLabel>Emergency Fund (Months)</FieldLabel>
                  <Input
                    type="number"
                    min={0}
                    value={draft.financial.emergencyFundMonths ?? ''}
                    onChange={(e) =>
                      setDraft((p) => ({
                        ...p,
                        financial: {
                          ...p.financial,
                          emergencyFundMonths: e.target.value ? Number(e.target.value) : undefined,
                        },
                      }))
                    }
                  />
                </div>
                <div className="sm:col-span-2">
                  <FieldLabel>Existing Assets &amp; Insurance Summary</FieldLabel>
                  <Input
                    value={draft.financial.existingAssetsSummary || ''}
                    onChange={(e) =>
                      setDraft((p) => ({
                        ...p,
                        financial: { ...p.financial, existingAssetsSummary: e.target.value },
                      }))
                    }
                    placeholder="Real estate, EPF/PPF, equity, term cover..."
                  />
                </div>
                <div>
                  <FieldLabel>Liabilities Summary</FieldLabel>
                  <Input
                    value={draft.financial.liabilitiesSummary || ''}
                    onChange={(e) =>
                      setDraft((p) => ({
                        ...p,
                        financial: { ...p.financial, liabilitiesSummary: e.target.value },
                      }))
                    }
                    placeholder="Home loan, business credit, or Nil"
                  />
                </div>
                <div>
                  <FieldLabel>Risk Profile</FieldLabel>
                  <NativeSelect
                    value={draft.financial.riskProfile}
                    onChange={(e) =>
                      setDraft((p) => ({
                        ...p,
                        financial: {
                          ...p.financial,
                          riskProfile: e.target.value as RiskProfile,
                          riskAssessmentDate:
                            e.target.value === 'Not Assessed' ? undefined : p.financial.riskAssessmentDate || today,
                        },
                      }))
                    }
                  >
                    <option value="Not Assessed">Not Assessed</option>
                    <option value="Conservative">Conservative</option>
                    <option value="Moderate">Moderate</option>
                    <option value="Aggressive">Aggressive</option>
                  </NativeSelect>
                </div>
                <div>
                  <FieldLabel>Assessment Date</FieldLabel>
                  <Input
                    type="date"
                    value={draft.financial.riskAssessmentDate || ''}
                    onChange={(e) =>
                      setDraft((p) => ({
                        ...p,
                        financial: { ...p.financial, riskAssessmentDate: e.target.value },
                      }))
                    }
                  />
                </div>
                <div className="flex items-end pb-1">
                  <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
                    <input
                      type="checkbox"
                      checked={draft.financial.advisorConfirmed}
                      onChange={(e) =>
                        setDraft((p) => ({
                          ...p,
                          financial: {
                            ...p.financial,
                            advisorConfirmed: e.target.checked,
                            riskConfirmedByAdvisorId: e.target.checked ? activeActor.employeeId : undefined,
                          },
                        }))
                      }
                      className="w-4 h-4 accent-[#12A89D]"
                    />
                    <span>Advisor Confirmed Questionnaire</span>
                  </label>
                </div>
              </div>
            </div>
          </TabsContent>

          {/* TAB 4: FAMILY INFORMATION (Integrated inside Client Master) */}
          <TabsContent value="family" className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl bg-slate-50 dark:bg-[#0F1929] border border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-4 flex-wrap text-xs">
                <label className="inline-flex items-center gap-2 font-medium cursor-pointer">
                  <input
                    type="checkbox"
                    checked={draft.hasChildren}
                    onChange={(e) => setDraft((p) => ({ ...p, hasChildren: e.target.checked }))}
                    className="w-4 h-4 accent-[#12A89D]"
                  />
                  <span>Client has children</span>
                </label>
                {draft.hasChildren && (
                  <div className="flex items-center gap-2">
                    <span className="text-slate-500">Count:</span>
                    <Input
                      type="number"
                      min={0}
                      max={10}
                      value={draft.childrenCount}
                      onChange={(e) => setDraft((p) => ({ ...p, childrenCount: Number(e.target.value) || 0 }))}
                      className="h-7 w-16 font-mono-num text-xs"
                    />
                    <span className="text-[11px] text-slate-400">({childMembers.length} recorded)</span>
                  </div>
                )}
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                <Button type="button" variant="outline" size="sm" onClick={() => addFamilyMemberRow('Father')}>
                  + Father
                </Button>
                <Button type="button" variant="outline" size="sm" onClick={() => addFamilyMemberRow('Mother')}>
                  + Mother
                </Button>
                <Button type="button" variant="accent" size="sm" onClick={() => addFamilyMemberRow('Son')}>
                  <Plus className="w-3.5 h-3.5" />
                  Add Family Member
                </Button>
              </div>
            </div>

            {draft.familyMembers.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-500 border border-dashed border-slate-200 dark:border-slate-800 rounded-xl">
                No family members recorded yet. Add spouse, children, parents, or dependants — unmarried clients can also record dependants and children.
              </div>
            ) : (
              <div className="space-y-3">
                {draft.familyMembers.map((mem) => {
                  const age = calculateAge(mem.dob, today);
                  const hiddenChild =
                    !draft.hasChildren && (mem.relationship === 'Son' || mem.relationship === 'Daughter');
                  if (hiddenChild) return null;
                  return (
                    <div
                      key={mem.id}
                      className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121E31] space-y-3"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-xs font-semibold text-[#14243A] dark:text-white">
                          <Users className="w-3.5 h-3.5 text-[#12A89D]" />
                          <span>{mem.fullName || 'New Family Member'}</span>
                          <span className="text-slate-400 font-normal">
                            · {mem.relationship === 'Other' && mem.customRelationship ? mem.customRelationship : mem.relationship}
                            {age !== null ? ` · Age ${age}` : ''}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => removeFamilyMember(mem.id)}
                          className="text-slate-400 hover:text-[#DC2626] p-1 cursor-pointer"
                          title="Remove Family Member"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
                        <div>
                          <FieldLabel>First Name</FieldLabel>
                          <Input
                            value={mem.firstName}
                            onChange={(e) => updateFamilyMember(mem.id, { firstName: e.target.value })}
                          />
                        </div>
                        <div>
                          <FieldLabel>Last Name</FieldLabel>
                          <Input
                            value={mem.lastName || ''}
                            onChange={(e) => updateFamilyMember(mem.id, { lastName: e.target.value })}
                          />
                        </div>
                        <div>
                          <FieldLabel>Relationship</FieldLabel>
                          <NativeSelect
                            value={mem.relationship}
                            onChange={(e) =>
                              updateFamilyMember(mem.id, { relationship: e.target.value as FamilyRelationship })
                            }
                          >
                            {FAMILY_RELATIONSHIPS.map((r) => (
                              <option key={r} value={r}>{r}</option>
                            ))}
                          </NativeSelect>
                        </div>
                        <div>
                          <FieldLabel>Date of Birth</FieldLabel>
                          <Input
                            type="date"
                            value={mem.dob || ''}
                            onChange={(e) => updateFamilyMember(mem.id, { dob: e.target.value })}
                          />
                        </div>

                        {mem.relationship === 'Other' && (
                          <div>
                            <FieldLabel>Custom Relationship</FieldLabel>
                            <Input
                              value={mem.customRelationship || ''}
                              onChange={(e) => updateFamilyMember(mem.id, { customRelationship: e.target.value })}
                              placeholder="e.g. Adopted Daughter, Nephew"
                            />
                          </div>
                        )}

                        <div>
                          <FieldLabel>Phone</FieldLabel>
                          <Input
                            value={mem.phone || ''}
                            onChange={(e) => updateFamilyMember(mem.id, { phone: e.target.value })}
                          />
                        </div>
                        <div>
                          <FieldLabel>Email</FieldLabel>
                          <Input
                            type="email"
                            value={mem.email || ''}
                            onChange={(e) => updateFamilyMember(mem.id, { email: e.target.value })}
                            placeholder="Optional email"
                          />
                        </div>
                        <div>
                          <FieldLabel>Occupation / Schooling</FieldLabel>
                          <Input
                            value={mem.occupation || ''}
                            onChange={(e) => updateFamilyMember(mem.id, { occupation: e.target.value })}
                            placeholder="e.g. Doctor, Student"
                          />
                        </div>
                        <div>
                          <FieldLabel>Anniversary Date (Optional)</FieldLabel>
                          <Input
                            type="date"
                            value={mem.anniversaryDate || ''}
                            onChange={(e) => updateFamilyMember(mem.id, { anniversaryDate: e.target.value || undefined })}
                          />
                        </div>
                        <div>
                          <FieldLabel>Gender</FieldLabel>
                          <NativeSelect
                            value={mem.gender || ''}
                            onChange={(e) =>
                              updateFamilyMember(mem.id, {
                                gender: (e.target.value || undefined) as Gender | undefined,
                              })
                            }
                          >
                            <option value="">Unspecified</option>
                            <option value="Male">Male</option>
                            <option value="Female">Female</option>
                            <option value="Other">Other</option>
                          </NativeSelect>
                        </div>
                        <div>
                          <FieldLabel>Linked Policy IDs (comma-separated)</FieldLabel>
                          <Input
                            value={(mem.linkedInsurancePolicyIds || []).join(', ')}
                            onChange={(e) =>
                              updateFamilyMember(mem.id, {
                                linkedInsurancePolicyIds: e.target.value
                                  .split(',')
                                  .map((s) => s.trim())
                                  .filter(Boolean),
                              })
                            }
                            placeholder="e.g. POL-101, INV-4001"
                          />
                        </div>
                        <div className="flex items-end gap-4 pb-1.5 sm:col-span-2 flex-wrap">
                          <label className="inline-flex items-center gap-1.5 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={mem.financiallyDependent}
                              onChange={(e) => updateFamilyMember(mem.id, { financiallyDependent: e.target.checked })}
                              className="accent-[#12A89D]"
                            />
                            <span>Financially Dependent</span>
                          </label>
                          <label className="inline-flex items-center gap-1.5 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={mem.isExistingClient}
                              onChange={(e) => updateFamilyMember(mem.id, { isExistingClient: e.target.checked })}
                              className="accent-[#12A89D]"
                            />
                            <span>Existing iYojana Client</span>
                          </label>
                          {(mem.relationship === 'Father' || mem.relationship === 'Mother') && (
                            <label className="inline-flex items-center gap-1.5 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={mem.isAlive !== false}
                                onChange={(e) => updateFamilyMember(mem.id, { isAlive: e.target.checked })}
                                className="accent-[#12A89D]"
                              />
                              <span>Alive</span>
                            </label>
                          )}
                        </div>

                        {mem.isExistingClient && (
                          <div className="sm:col-span-2">
                            <FieldLabel>Link Existing Client Record</FieldLabel>
                            <NativeSelect
                              value={mem.linkedClientId || ''}
                              onChange={(e) =>
                                updateFamilyMember(mem.id, { linkedClientId: e.target.value || undefined })
                              }
                            >
                              <option value="">Select Client...</option>
                              {state.clients
                                .filter((c) => c.id !== draft.id && !c.isArchived)
                                .map((c) => (
                                  <option key={c.id} value={c.id}>
                                    {c.id} — {c.fullName}
                                  </option>
                                ))}
                            </NativeSelect>
                          </div>
                        )}

                        {mem.financiallyDependent && (
                          <div className="sm:col-span-2">
                            <FieldLabel>Financial Support / Goal Note</FieldLabel>
                            <Input
                              value={mem.financialSupportNote || ''}
                              onChange={(e) => updateFamilyMember(mem.id, { financialSupportNote: e.target.value })}
                              placeholder="e.g. Education fund, Senior healthcare support"
                            />
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </TabsContent>

          {/* TAB 5: NOMINEE DETAILS (Integrated inside Client Master) */}
          <TabsContent value="nominees" className="space-y-4">
            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#0F1929] border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-4 flex-wrap">
                <div>
                  <FieldLabel>Nominee Status</FieldLabel>
                  <NativeSelect
                    value={draft.nomineeStatus}
                    onChange={(e) => setDraft((p) => ({ ...p, nomineeStatus: e.target.value as NomineeStatus }))}
                    className="h-8 text-xs w-44"
                  >
                    <option value="Available">Available</option>
                    <option value="Pending">Pending</option>
                    <option value="Not Available">Not Available</option>
                    <option value="Not Applicable">Not Applicable</option>
                  </NativeSelect>
                </div>
                {draft.nomineeStatus === 'Available' && (
                  <div className="text-xs">
                    <div className="text-slate-500">Total Allocation</div>
                    <div
                      className={cn(
                        'font-mono-num font-bold text-sm',
                        Math.abs(nomineeAllocTotal - 100) < 0.01 ? 'text-[#16A34A]' : 'text-[#DC2626]'
                      )}
                    >
                      {nomineeAllocTotal}% / 100%
                    </div>
                  </div>
                )}
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                {draft.familyMembers.length > 0 && (
                  <NativeSelect
                    value=""
                    onChange={(e) => {
                      if (e.target.value) addNomineeFromFamily(e.target.value);
                    }}
                    className="h-8 text-xs w-56"
                  >
                    <option value="">+ Link Existing Family Member...</option>
                    {draft.familyMembers.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.fullName} ({m.relationship})
                      </option>
                    ))}
                  </NativeSelect>
                )}
                <Button type="button" variant="accent" size="sm" onClick={addNewNominee}>
                  <Plus className="w-3.5 h-3.5" />
                  Add New Nominee
                </Button>
              </div>
            </div>

            {draft.nominees.map((nom, idx) => {
              const nomAge = calculateAge(nom.dob, today);
              const isMinor = nomAge !== null && nomAge < 18;
              const eighteenth = isMinor ? getEighteenthBirthdayISO(nom.dob) : null;
              return (
                <div
                  key={nom.id}
                  className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121E31] space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-xs font-semibold text-[#14243A] dark:text-white flex items-center gap-2">
                      <span>Nominee #{idx + 1}: {nom.fullName || 'Unnamed Nominee'}</span>
                      {nom.linkedFamilyMemberId && (
                        <span className="text-[11px] font-normal text-[#12A89D]">
                          · Linked to Family Record
                        </span>
                      )}
                      {nomAge !== null && (
                        <span className={cn('text-[11px] font-mono-num', isMinor ? 'text-[#D97706]' : 'text-slate-500')}>
                          · Age {nomAge} {isMinor ? '(Minor — Guardian Required)' : '(Adult)'}
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => removeNominee(nom.id)}
                      className="text-slate-400 hover:text-[#DC2626] p-1 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
                    <div>
                      <FieldLabel required>Nominee Full Name</FieldLabel>
                      <Input
                        value={nom.fullName}
                        onChange={(e) => updateNominee(nom.id, { fullName: e.target.value })}
                      />
                    </div>
                    <div>
                      <FieldLabel required>Relationship</FieldLabel>
                      <Input
                        value={nom.relationship}
                        onChange={(e) => updateNominee(nom.id, { relationship: e.target.value })}
                      />
                    </div>
                    <div>
                      <FieldLabel required>Date of Birth</FieldLabel>
                      <Input
                        type="date"
                        value={nom.dob}
                        onChange={(e) => updateNominee(nom.id, { dob: e.target.value })}
                      />
                    </div>
                    <div>
                      <FieldLabel required>Allocation (%)</FieldLabel>
                      <Input
                        type="number"
                        min={1}
                        max={100}
                        value={nom.allocationPct}
                        onChange={(e) =>
                          updateNominee(nom.id, { allocationPct: Math.max(0, Math.min(100, Number(e.target.value) || 0)) })
                        }
                      />
                    </div>
                    <div>
                      <FieldLabel>Contact Number</FieldLabel>
                      <Input
                        value={nom.phone || ''}
                        onChange={(e) => updateNominee(nom.id, { phone: e.target.value })}
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <FieldLabel>Institution Confirmation Ref</FieldLabel>
                      <Input
                        value={nom.confirmationReference || ''}
                        onChange={(e) => updateNominee(nom.id, { confirmationReference: e.target.value })}
                        placeholder="AMC / RTA / Insurer ACK Ref"
                      />
                    </div>
                    <div className="flex items-end pb-1.5">
                      <label className="inline-flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={nom.institutionConfirmed}
                          onChange={(e) => updateNominee(nom.id, { institutionConfirmed: e.target.checked })}
                          className="accent-[#12A89D]"
                        />
                        <span>Institution Confirmed</span>
                      </label>
                    </div>
                  </div>

                  {/* Minor (<18) Guardian Requirement */}
                  {isMinor && (
                    <div className="p-3.5 rounded-lg bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 space-y-2.5">
                      <div className="text-xs font-semibold text-amber-900 dark:text-amber-200 flex items-center justify-between gap-2 flex-wrap">
                        <span>Minor Nominee Guardian Details (Mandatory because Age &lt; 18)</span>
                        {eighteenth && (
                          <span className="font-mono-num text-[11px]">
                            Turns 18 on {eighteenth} (auto-review triggered)
                          </span>
                        )}
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
                        <div>
                          <FieldLabel required>Guardian Name</FieldLabel>
                          <Input
                            value={nom.guardianName || ''}
                            onChange={(e) => updateNominee(nom.id, { guardianName: e.target.value })}
                          />
                        </div>
                        <div>
                          <FieldLabel required>Guardian Relationship</FieldLabel>
                          <Input
                            value={nom.guardianRelationship || ''}
                            onChange={(e) => updateNominee(nom.id, { guardianRelationship: e.target.value })}
                            placeholder="Father / Mother / Legal Guardian"
                          />
                        </div>
                        <div>
                          <FieldLabel required>Guardian Contact</FieldLabel>
                          <Input
                            value={nom.guardianContact || ''}
                            onChange={(e) => updateNominee(nom.id, { guardianContact: e.target.value })}
                            placeholder="+91 98..."
                          />
                        </div>
                        <div>
                          <FieldLabel>Supporting Doc Ref</FieldLabel>
                          <Input
                            value={nom.guardianDocumentRef || ''}
                            onChange={(e) => updateNominee(nom.id, { guardianDocumentRef: e.target.value })}
                            placeholder="PAN / Birth Cert Ref"
                          />
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}

            <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#0F1929] border border-slate-200 dark:border-slate-800 text-[11px] text-slate-500">
              Compliance Note: Nominee records in iYojana CRM assist advisory &amp; operational tracking and do not replace formal nominee registration &amp; OTP/e-sign confirmation with respective AMCs, RTAs, Depositories, or Insurers.
            </div>
          </TabsContent>

          {/* TAB 6: KYC, ACCOUNT OPENING & EMPLOYEE ASSIGNMENTS */}
          <TabsContent value="kyc" className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <FieldLabel>PAN Reference (Demo / Masked)</FieldLabel>
                <Input
                  value={draft.panMasked}
                  onChange={(e) => setDraft((p) => ({ ...p, panMasked: e.target.value.toUpperCase() }))}
                  placeholder="ABCDE1234F"
                />
              </div>
              <div>
                <FieldLabel>CKYC Number</FieldLabel>
                <Input
                  value={draft.kycDetails.ckycNumber || ''}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      kycDetails: { ...p.kycDetails, ckycNumber: e.target.value },
                    }))
                  }
                  placeholder="14-digit CKYC Ref"
                />
              </div>
              <div>
                <FieldLabel>KYC Status</FieldLabel>
                <NativeSelect
                  value={draft.kycDetails.kycStatus}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      kycStatus: e.target.value as Client['kycStatus'],
                      kycDetails: { ...p.kycDetails, kycStatus: e.target.value as Client['kycStatus'] },
                    }))
                  }
                >
                  {CLIENT_KYC_STATUSES.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </NativeSelect>
              </div>

              <div>
                <FieldLabel>Account Opening Status</FieldLabel>
                <NativeSelect
                  value={draft.kycDetails.accountOpeningStatus}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      accountOpeningStatus: e.target.value as Client['accountOpeningStatus'],
                      kycDetails: {
                        ...p.kycDetails,
                        accountOpeningStatus: e.target.value as Client['accountOpeningStatus'],
                      },
                    }))
                  }
                >
                  {CLIENT_ACCOUNT_OPENING_STATUSES.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </NativeSelect>
              </div>
              <div>
                <FieldLabel>Submission / Kra Reference</FieldLabel>
                <Input
                  value={draft.kycDetails.submissionReference || ''}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      kycDetails: { ...p.kycDetails, submissionReference: e.target.value },
                    }))
                  }
                />
              </div>
              <div>
                <FieldLabel>Reverification Due Date</FieldLabel>
                <Input
                  type="date"
                  value={draft.kycDetails.reverificationDueDate || ''}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      kycDetails: { ...p.kycDetails, reverificationDueDate: e.target.value },
                    }))
                  }
                />
              </div>

              {(draft.kycDetails.kycStatus === 'Rejected' ||
                draft.kycDetails.kycStatus === 'Additional Information Required' ||
                draft.kycDetails.accountOpeningStatus === 'Rejected') && (
                <div className="sm:col-span-3">
                  <FieldLabel>Rejection / Additional Information Reason</FieldLabel>
                  <Input
                    value={draft.kycDetails.rejectionReason || ''}
                    onChange={(e) =>
                      setDraft((p) => ({
                        ...p,
                        kycDetails: { ...p.kycDetails, rejectionReason: e.target.value },
                      }))
                    }
                    placeholder="Specify missing document, signature mismatch, or entity resolution needed..."
                  />
                </div>
              )}
            </div>

            <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#0F1929] border border-slate-200 dark:border-slate-800 space-y-3">
              <div className="text-xs font-semibold text-[#14243A] dark:text-white">
                Section 10: 5-Role Employee Assignments (Ownership &amp; Escalation)
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                {[
                  { key: 'primaryRmId' as const, label: 'Primary Relationship Manager' },
                  { key: 'secondaryAdvisorId' as const, label: 'Secondary Advisor' },
                  { key: 'operationsEmployeeId' as const, label: 'Operations Employee' },
                  { key: 'kycReviewerId' as const, label: 'KYC Reviewer' },
                  { key: 'reportingManagerId' as const, label: 'Reporting Manager (Escalations)' },
                ].map((role) => (
                  <div key={role.key}>
                    <FieldLabel>{role.label}</FieldLabel>
                    <NativeSelect
                      value={draft.assignments[role.key] || ''}
                      onChange={(e) =>
                        setDraft((p) => ({
                          ...p,
                          relationshipManagerId:
                            role.key === 'primaryRmId' ? e.target.value || p.relationshipManagerId : p.relationshipManagerId,
                          investmentHeadId:
                            role.key === 'reportingManagerId'
                              ? e.target.value || p.investmentHeadId
                              : p.investmentHeadId,
                          assignments: { ...p.assignments, [role.key]: e.target.value || undefined },
                        }))
                      }
                    >
                      <option value="">Unassigned</option>
                      {state.employees.map((emp) => (
                        <option key={emp.id} value={emp.id}>
                          {emp.name} ({emp.role}){emp.isActive === false ? ' [INACTIVE]' : ''}
                        </option>
                      ))}
                    </NativeSelect>
                  </div>
                ))}
              </div>
            </div>
          </TabsContent>
        </Tabs>
      </form>
    </ModalDialog>
  );
}
