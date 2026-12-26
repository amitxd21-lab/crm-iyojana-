import type { Client, Investment } from '../types/crm.ts';
import {
  INSURANCE_DOCUMENT_CATEGORIES,
  type InsuranceDocumentRecord,
  type InsuranceLineType,
  type InsurancePolicyTableRow,
  type InsuranceProposal,
} from '../types/insurance.ts';
import {
  calculateAge,
  isValidEmail,
  isValidIndianPhone,
  isValidPanFormat,
  maskPanDisplay,
} from './validators.ts';
import { getTodayISO_IST } from './formatters.ts';

export function isValidAadhaarFormat(aadhaar?: string): boolean {
  if (!aadhaar) return false;
  const trimmed = aadhaar.trim().toUpperCase();
  if (/^X{4}-?X{4}-?\d{4}$/.test(trimmed)) return true;
  const digits = trimmed.replace(/\D/g, '');
  return /^\d{12}$/.test(digits);
}

export function maskAadhaarDisplay(aadhaar?: string): string {
  if (!aadhaar) return '—';
  const trimmed = aadhaar.trim().toUpperCase();
  if (/^X{4}-X{4}-\d{4}$/.test(trimmed)) return trimmed;
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length === 12) {
    return `XXXX-XXXX-${digits.slice(8)}`;
  }
  return 'XXXX-XXXX-XXXX';
}

export function maskBankAccountDisplay(accountNumber?: string): string {
  if (!accountNumber) return '—';
  const trimmed = accountNumber.trim().toUpperCase();
  if (/^X{4,}-\d{4}$/.test(trimmed) || /^X+\d{4}$/.test(trimmed)) return trimmed;
  const clean = trimmed.replace(/\s+/g, '');
  if (clean.length <= 4) return 'XXXX';
  return `${'X'.repeat(Math.max(4, clean.length - 4))}${clean.slice(-4)}`;
}

export function isValidIfscFormat(ifsc?: string): boolean {
  if (!ifsc) return false;
  return /^[A-Z]{4}0[A-Z0-9]{6}$/.test(ifsc.trim().toUpperCase());
}

export function createEmptyDocumentChecklist(
  proposalId: string,
  options?: { isMinorProposal?: boolean; isSalarySaving?: boolean; requiresMedical?: boolean }
): InsuranceDocumentRecord[] {
  return INSURANCE_DOCUMENT_CATEGORIES.map((category, idx) => {
    let status: InsuranceDocumentRecord['status'] = 'Pending';
    if (category === 'School-going proof for minors' && !options?.isMinorProposal) {
      status = 'Not Required';
    } else if (category === 'Salary Saving/ECS form' && !options?.isSalarySaving) {
      status = 'Pending';
    } else if (category === 'Medical report' && options?.requiresMedical === false) {
      status = 'Not Required';
    } else if (category === 'Additional documents') {
      status = 'Not Required';
    }
    const sensitive =
      category === 'Aadhaar proof' ||
      category === 'PAN proof' ||
      category === 'Bank proof' ||
      category === 'Medical report' ||
      category === 'Income proof';

    return {
      id: `INSDOC-${proposalId}-${idx + 1}`,
      proposalId,
      category,
      status,
      fileName: '',
      mimeType: '',
      fileSizeBytes: 0,
      uploadedDate: '',
      uploadedById: '',
      uploadedByName: '',
      remarks: '',
      hasFileData: false,
      sensitive,
    };
  });
}

export function createBlankInsuranceProposal(
  proposalId = 'INS-PROP-NEW',
  assignedAdvisorId = 'EMP-03',
  insuranceType: InsuranceLineType = 'Life Insurance'
): InsuranceProposal {
  const today = getTodayISO_IST();
  return {
    id: proposalId,
    clientId: '',
    createdAt: today,
    updatedAt: today,
    createdById: assignedAdvisorId,
    dataRedactionStatus: 'Active',
    proposalDetails: {
      insuranceProvider: insuranceType === 'Life Insurance' ? 'LIC of India' : 'HDFC Ergo Health',
      insuranceType,
      sumProposed: '',
      premium: '',
      bocNumber: '',
      planAndTerm: '',
      paymentDate: '',
      policyNumber: '',
      paymentMode: 'Yearly',
      policyTerm: '',
      premiumPaymentTerm: '',
      assignedAdvisorId,
      proposalStatus: 'Draft',
    },
    personalDetails: {
      fullName: '',
      photographDataUrl: '',
      photographFileName: '',
      gender: '',
      dob: '',
      maritalStatus: 'Unmarried',
      spouseFullName: '',
      fatherName: '',
      motherName: '',
      residentialAddress: '',
      aadhaarNumber: '',
      panNumber: '',
      mobile: '',
      email: '',
      placeOfBirth: '',
      educationalQualification: '',
    },
    employmentDetails: {
      occupation: '',
      natureOfDuties: '',
      lengthOfService: '',
      employerName: '',
      employerOfficeAddress: '',
      designation: '',
      department: '',
      employeeNumber: '',
      paCodeDepartment: '',
      employmentType: '',
    },
    nominees: [
      {
        id: `INSNOM-${proposalId}-1`,
        proposalId,
        fullName: '',
        relationship: '',
        gender: '',
        dob: '',
        nominationPct: 100,
        contactDetails: '',
      },
    ],
    appointee: null,
    bankDetails: {
      id: `INSBNK-${proposalId}`,
      proposalId,
      selfIncome: '',
      spouseIncome: '',
      fatherIncome: '',
      bankName: '',
      bankAddress: '',
      accountType: 'Savings',
      accountNumber: '',
      branch: '',
      ifscCode: '',
      paymentDetails: '',
    },
    medicalDetails: {
      id: `INSMED-${proposalId}`,
      proposalId,
      enteredByAuthorizedPersonName: '',
      enteredByRole: '',
      medicalConfirmedAt: '',
      identificationMark: '',
      doctorName: '',
      heightCm: '',
      weightKg: '',
      abdomenMeasurementCm: '',
      chestUnexpandedCm: '',
      chestExpandedCm: '',
      pulseBpm: '',
      bloodPressureSystolic: '',
      bloodPressureDiastolic: '',
      operationHistory: '',
      operationDetails: '',
      illnessHistory: '',
      illnessDetails: '',
      sickLeaveLast5Years: '',
      sickLeaveDetails: '',
      teethLost: '',
      spectacles: '',
      spectaclesDetails: '',
      femaleQuestionsApplicable: false,
      lastDeliveryDate: '',
      dateOfMenstrualCycle: '',
      currentlyPregnant: '',
      pregnancyInformation: '',
    },
    previousInsurance: [],
    parentOrSpouseInsurance: {
      applicable: false,
      relationRole: '',
      personName: '',
      occupation: '',
      policies: [],
    },
    familyHistory: [
      {
        id: `INSFAM-${proposalId}-1`,
        proposalId,
        name: '',
        relationship: 'Father',
        livingOrDeceased: '',
        currentAge: '',
        presentHealthInfo: '',
        ageAtDeath: '',
        causeOfDeath: '',
      },
      {
        id: `INSFAM-${proposalId}-2`,
        proposalId,
        name: '',
        relationship: 'Mother',
        livingOrDeceased: '',
        currentAge: '',
        presentHealthInfo: '',
        ageAtDeath: '',
        causeOfDeath: '',
      },
    ],
    familySupplemental: {
      marriageDate: '',
      spouseDob: '',
      children: [],
    },
    documents: createEmptyDocumentChecklist(proposalId),
    signatures: {
      place: '',
      date: '',
      declarationAccepted: false,
      consentCaptured: false,
      consentTimestamp: '',
      retentionPeriodYears: 10,
      proposerSignature: { signed: false, signatoryName: '', signedAt: '', mode: 'Unsigned' },
      lifeAssuredSignature: { signed: false, signatoryName: '', signedAt: '', mode: 'Unsigned' },
      parentGuardianSignature: { signed: false, signatoryName: '', signedAt: '', mode: 'Unsigned' },
      witnessAdvisorSignature: { signed: false, signatoryName: '', signedAt: '', mode: 'Unsigned' },
    },
    payments: [],
    followUps: [],
    statusHistory: [],
    auditLogs: [],
  };
}

export function hasMinorNominee(proposal: Pick<InsuranceProposal, 'nominees'>, refDateISO?: string): boolean {
  return proposal.nominees.some((n) => {
    const age = calculateAge(n.dob, refDateISO);
    return age !== null && age < 18;
  });
}

export function buildProposalDraftFromClient(
  client: Client,
  clientInvestments: Investment[],
  existing?: InsuranceProposal
): InsuranceProposal {
  const base = existing
    ? structuredClone(existing)
    : createBlankInsuranceProposal('INS-PROP-NEW', client.assignments.primaryRmId || 'EMP-03');

  const father = client.familyMembers.find((f) => f.relationship === 'Father');
  const mother = client.familyMembers.find((f) => f.relationship === 'Mother');
  const spouse =
    client.familyMembers.find((f) => f.relationship === 'Wife' || f.relationship === 'Husband');

  const mappedPrevPolicies: InsurancePolicyTableRow[] = clientInvestments
    .filter(
      (i) =>
        i.productCategory === 'Life Insurance' ||
        i.productCategory === 'Health Insurance' ||
        i.productCategory === 'Insurance'
    )
    .map((inv, idx) => ({
      id: `PREVPOL-${inv.id}-${idx}`,
      policyNumber: inv.folioOrPolicyNo || inv.id,
      branchOrDo: inv.provider,
      sumAssured: inv.sumAssured || inv.currentValue || inv.investedAmount || '',
      planAndTerm: inv.planCode || inv.productName,
      dateOfCommencement: inv.investmentDate || '',
      paymentMode: inv.sipFrequency || 'Yearly',
      orExtraLien: '',
      accidentBenefit: '',
      medicalOrNonMedical: '',
      policyStatus: inv.transactionStatus || 'Active',
    }));

  const mappedNominees =
    client.nominees.length > 0
      ? client.nominees.map((n, idx) => ({
          id: `INSNOM-${base.id}-${idx + 1}`,
          proposalId: base.id,
          linkedFamilyMemberId: n.linkedFamilyMemberId,
          fullName: n.fullName,
          relationship: n.relationship,
          gender: '' as const,
          dob: n.dob,
          nominationPct: n.allocationPct,
          contactDetails: n.phone || n.email || '',
        }))
      : base.nominees;

  const firstMinor = client.nominees.find((n) => {
    const age = calculateAge(n.dob);
    return age !== null && age < 18;
  });

  const childrenRows = client.familyMembers
    .filter((f) => f.relationship === 'Son' || f.relationship === 'Daughter')
    .map((c, idx) => ({
      id: `INSCHILD-${idx + 1}`,
      name: c.fullName,
      dob: c.dob || '',
    }));

  const familyHistoryRows =
    client.familyMembers.length > 0
      ? client.familyMembers
          .filter((f) =>
            ['Father', 'Mother', 'Husband', 'Wife', 'Brother', 'Sister', 'Son', 'Daughter'].includes(
              f.relationship
            )
          )
          .map((f, idx) => ({
            id: `INSFAM-${base.id}-${idx + 1}`,
            proposalId: base.id,
            name: f.fullName,
            relationship: (f.relationship === 'Husband' || f.relationship === 'Wife'
              ? 'Husband/Wife'
              : f.relationship) as InsuranceProposal['familyHistory'][number]['relationship'],
            livingOrDeceased: (f.isAlive === false ? 'Deceased' : f.isAlive === true ? 'Living' : '') as
              | 'Living'
              | 'Deceased'
              | '',
            currentAge: (f.isAlive === false ? '' : calculateAge(f.dob) ?? '') as number | '',
            presentHealthInfo: '',
            ageAtDeath: '' as number | '',
            causeOfDeath: '',
          }))
      : base.familyHistory;

  const isMarried = client.maritalStatus === 'Married';

  return {
    ...base,
    clientId: client.id,
    proposalDetails: {
      ...base.proposalDetails,
      assignedAdvisorId:
        base.proposalDetails.assignedAdvisorId || client.assignments.primaryRmId || 'EMP-03',
    },
    personalDetails: {
      ...base.personalDetails,
      fullName: base.personalDetails.fullName || client.fullName,
      gender:
        base.personalDetails.gender ||
        (client.gender === 'Male' || client.gender === 'Female' || client.gender === 'Other'
          ? client.gender
          : ''),
      dob: base.personalDetails.dob || client.dob || '',
      maritalStatus: client.maritalStatus,
      spouseFullName:
        base.personalDetails.spouseFullName ||
        (isMarried ? client.spouseName || spouse?.fullName || '' : ''),
      fatherName: base.personalDetails.fatherName || father?.fullName || '',
      motherName: base.personalDetails.motherName || mother?.fullName || '',
      residentialAddress:
        base.personalDetails.residentialAddress || client.contact.residentialAddress || '',
      panNumber:
        base.personalDetails.panNumber ||
        (client.panMasked && client.panMasked !== 'Not Provided' ? client.panMasked : ''),
      mobile: base.personalDetails.mobile || client.contact.primaryMobile || client.mobile || '',
      email: base.personalDetails.email || client.contact.email || client.email || '',
    },
    employmentDetails: {
      ...base.employmentDetails,
      occupation: base.employmentDetails.occupation || client.professional.occupationType || '',
      employerName:
        base.employmentDetails.employerName || client.professional.employerOrBusinessName || '',
      designation:
        base.employmentDetails.designation || client.professional.designationOrRole || '',
      lengthOfService:
        base.employmentDetails.lengthOfService ||
        (client.professional.yearsInExperience ? `${client.professional.yearsInExperience} Years` : ''),
      employmentType:
        base.employmentDetails.employmentType ||
        (client.professional.occupationType === 'Salaried'
          ? 'Salaried'
          : client.professional.occupationType === 'Business Owner'
          ? 'Business Owner'
          : client.professional.occupationType === 'Professional'
          ? 'Professional'
          : client.professional.occupationType === 'Self-employed'
          ? 'Self-Employed'
          : client.professional.occupationType === 'Retired'
          ? 'Retired'
          : ''),
    },
    nominees: base.nominees.some((n) => n.fullName) ? base.nominees : mappedNominees,
    appointee:
      base.appointee ||
      (firstMinor?.guardianName
        ? {
            id: `INSAPP-${base.id}`,
            proposalId: base.id,
            appointeeName: firstMinor.guardianName,
            relationship: firstMinor.guardianRelationship || 'Guardian',
            dob: '',
            signatureName: '',
            signed: false,
          }
        : null),
    bankDetails: {
      ...base.bankDetails,
      selfIncome:
        base.bankDetails.selfIncome !== ''
          ? base.bankDetails.selfIncome
          : client.financial.annualIncome || client.professional.annualIncome || '',
    },
    previousInsurance:
      base.previousInsurance.length > 0 ? base.previousInsurance : mappedPrevPolicies,
    familyHistory:
      base.familyHistory.some((f) => f.name) ? base.familyHistory : familyHistoryRows,
    familySupplemental: {
      marriageDate:
        base.familySupplemental.marriageDate ||
        (isMarried ? client.marriageAnniversary || '' : ''),
      spouseDob:
        base.familySupplemental.spouseDob ||
        (isMarried ? client.spouseDob || spouse?.dob || '' : ''),
      children:
        base.familySupplemental.children.length > 0
          ? base.familySupplemental.children
          : childrenRows,
    },
  };
}

export interface ProposalValidationIssue {
  step: number;
  field: string;
  message: string;
}

export function validateInsuranceProposalStep(
  proposal: InsuranceProposal,
  step: number,
  options?: { allowDraftPartial?: boolean; refDateISO?: string }
): ProposalValidationIssue[] {
  const issues: ProposalValidationIssue[] = [];
  const partial = Boolean(options?.allowDraftPartial);
  const refDate = options?.refDateISO;

  if (step === 1) {
    if (!proposal.proposalDetails.insuranceProvider.trim()) {
      issues.push({ step: 1, field: 'insuranceProvider', message: 'Insurance Provider is required.' });
    }
    if (!proposal.proposalDetails.insuranceType) {
      issues.push({ step: 1, field: 'insuranceType', message: 'Insurance Type (Life or Health) is required.' });
    }
    if (!partial && (!proposal.proposalDetails.sumProposed || Number(proposal.proposalDetails.sumProposed) <= 0)) {
      issues.push({ step: 1, field: 'sumProposed', message: 'Sum Proposed must be greater than ₹0.' });
    }
    if (!partial && (!proposal.proposalDetails.premium || Number(proposal.proposalDetails.premium) <= 0)) {
      issues.push({ step: 1, field: 'premium', message: 'Premium amount must be greater than ₹0.' });
    }
  }

  if (step === 2) {
    if (!proposal.personalDetails.fullName.trim()) {
      issues.push({ step: 2, field: 'fullName', message: 'Proposer / Life Assured Full Name is required.' });
    }
    if (!partial && !proposal.personalDetails.gender) {
      issues.push({ step: 2, field: 'gender', message: 'Gender is required.' });
    }
    if (!partial && (!proposal.personalDetails.dob || calculateAge(proposal.personalDetails.dob, refDate) === null)) {
      issues.push({ step: 2, field: 'dob', message: 'Valid Date of Birth is required.' });
    }
    if (
      proposal.personalDetails.maritalStatus === 'Married' &&
      !partial &&
      !proposal.personalDetails.spouseFullName.trim()
    ) {
      issues.push({
        step: 2,
        field: 'spouseFullName',
        message: 'Spouse Full Name is required when Marital Status is Married.',
      });
    }
    if (proposal.personalDetails.mobile && !isValidIndianPhone(proposal.personalDetails.mobile)) {
      issues.push({ step: 2, field: 'mobile', message: 'Mobile number must be a valid 10-digit Indian number.' });
    }
    if (proposal.personalDetails.email && !isValidEmail(proposal.personalDetails.email)) {
      issues.push({ step: 2, field: 'email', message: 'Email ID must be a valid email address.' });
    }
    if (proposal.personalDetails.aadhaarNumber && !isValidAadhaarFormat(proposal.personalDetails.aadhaarNumber)) {
      issues.push({ step: 2, field: 'aadhaarNumber', message: 'Aadhaar number must be 12 digits (or masked XXXX-XXXX-1234).' });
    }
    if (proposal.personalDetails.panNumber && !isValidPanFormat(proposal.personalDetails.panNumber)) {
      issues.push({ step: 2, field: 'panNumber', message: 'PAN number must match Indian PAN format (e.g., ABCDE1234F).' });
    }
  }

  if (step === 4) {
    const activeNominees = proposal.nominees.filter((n) => n.fullName.trim() || n.dob);
    if (!partial && activeNominees.length === 0) {
      issues.push({ step: 4, field: 'nominees', message: 'At least one nominee is required.' });
    }
    if (activeNominees.length > 0) {
      const totalPct = activeNominees.reduce((s, n) => s + (Number(n.nominationPct) || 0), 0);
      if (Math.abs(totalPct - 100) > 0.01) {
        issues.push({
          step: 4,
          field: 'nominationPct',
          message: `Nominee allocation must total 100% (currently ${totalPct}%).`,
        });
      }
      if (hasMinorNominee({ nominees: activeNominees }, refDate)) {
        if (!proposal.appointee?.appointeeName?.trim() || !proposal.appointee?.relationship?.trim()) {
          issues.push({
            step: 4,
            field: 'appointee',
            message: 'A minor nominee (< 18 years) requires Appointee Name and Relationship.',
          });
        }
        if (proposal.appointee?.dob) {
          const appAge = calculateAge(proposal.appointee.dob, refDate);
          if (appAge !== null && appAge < 18) {
            issues.push({
              step: 4,
              field: 'appointee.dob',
              message: 'Appointee must be an adult (18 years or older).',
            });
          }
        }
      }
    }
  }

  if (step === 5) {
    if (proposal.bankDetails.ifscCode && !isValidIfscFormat(proposal.bankDetails.ifscCode)) {
      issues.push({
        step: 5,
        field: 'ifscCode',
        message: 'IFSC Code must follow 11-character format (e.g., HDFC0001234).',
      });
    }
  }

  if (step === 6) {
    const med = proposal.medicalDetails;
    const hasAnyMedicalEntry = Boolean(
      med.heightCm !== '' ||
        med.weightKg !== '' ||
        med.pulseBpm !== '' ||
        med.bloodPressureSystolic !== '' ||
        med.operationHistory ||
        med.illnessHistory
    );
    if (!partial && hasAnyMedicalEntry && !med.enteredByAuthorizedPersonName.trim()) {
      issues.push({
        step: 6,
        field: 'enteredByAuthorizedPersonName',
        message: 'Medical information must record the authorized person who entered or confirmed it.',
      });
    }
  }

  if (step === 11 && !partial) {
    if (!proposal.signatures.consentCaptured) {
      issues.push({
        step: 11,
        field: 'consentCaptured',
        message: 'Client data privacy consent must be explicitly captured.',
      });
    }
    if (!proposal.signatures.declarationAccepted) {
      issues.push({
        step: 11,
        field: 'declarationAccepted',
        message: 'Proposal declaration checkbox must be confirmed before completion.',
      });
    }
  }

  return issues;
}

export function validateFullInsuranceProposal(
  proposal: InsuranceProposal,
  refDateISO?: string
): ProposalValidationIssue[] {
  const isDraft = proposal.proposalDetails.proposalStatus === 'Draft';
  const stepsToCheck = isDraft ? [1, 2, 4, 5] : [1, 2, 4, 5, 6, 11];
  return stepsToCheck.flatMap((step) =>
    validateInsuranceProposalStep(proposal, step, {
      allowDraftPartial: isDraft,
      refDateISO,
    })
  );
}

export function maskSensitiveProposalForDisplay(proposal: InsuranceProposal): InsuranceProposal {
  return {
    ...proposal,
    personalDetails: {
      ...proposal.personalDetails,
      aadhaarNumber: maskAadhaarDisplay(proposal.personalDetails.aadhaarNumber),
      panNumber: maskPanDisplay(proposal.personalDetails.panNumber),
    },
    bankDetails: {
      ...proposal.bankDetails,
      accountNumber: maskBankAccountDisplay(proposal.bankDetails.accountNumber),
    },
  };
}
