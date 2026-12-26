import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { InsuranceProposal } from '@/src/types/insurance';
import { formatDateIN, getTodayISO_IST } from '@/src/lib/formatters';
import { calculateAge } from '@/src/lib/validators';
import {
  hasMinorNominee,
  maskAadhaarDisplay,
  maskBankAccountDisplay,
} from '@/src/lib/insuranceValidators';
import { maskPanDisplay } from '@/src/lib/validators';

export type InsurancePdfFormat = 'original' | 'professional';

export interface GenerateInsurancePdfOptions {
  format: InsurancePdfFormat;
  blankMode?: boolean;
  maskSensitive?: boolean;
  advisorName?: string;
}

function pdfCurrency(val: number | '' | undefined, blank = false): string {
  if (blank || val === '' || val === undefined || val === null) return '';
  const num = Number(val);
  if (Number.isNaN(num)) return '';
  return `INR ${Math.round(num).toLocaleString('en-IN')}`;
}

function pdfDate(iso: string | undefined, blank = false): string {
  if (blank || !iso) return '';
  return formatDateIN(iso);
}

function valOrBlank(v: string | number | undefined | null, blank = false): string {
  if (blank || v === undefined || v === null) return '';
  return String(v);
}

function checkboxLabel(checked: boolean, label: string, blank = false): string {
  if (blank) return `[   ] ${label}`;
  return `${checked ? '[X]' : '[   ]'} ${label}`;
}

function safeFileDownloadName(proposal: InsuranceProposal, format: InsurancePdfFormat, blankMode: boolean): string {
  const suffix = blankMode ? 'Blank-Form' : format === 'original' ? 'Original-Style' : 'iYojana-Proposal';
  return `${proposal.id || 'Insurance-Proposal'}_${suffix}.pdf`;
}

export function buildInsuranceProposalPdfDoc(
  proposal: InsuranceProposal,
  options: GenerateInsurancePdfOptions
): jsPDF {
  const blank = Boolean(options.blankMode);
  const mask = options.maskSensitive !== false;
  const format = options.format;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 12;
  const contentWidth = pageWidth - margin * 2;
  const todayStr = formatDateIN(getTodayISO_IST());

  const navy: [number, number, number] = [20, 36, 58]; // #14243A
  const teal: [number, number, number] = [18, 168, 157]; // #12A89D
  const slateBorder: [number, number, number] = [100, 116, 139];
  const lightTint: [number, number, number] = format === 'professional' ? [241, 245, 249] : [248, 250, 252];

  let y = 12;

  const ensureSpace = (neededMm: number) => {
    if (y + neededMm > pageHeight - 16) {
      doc.addPage();
      y = 14;
    }
  };

  const drawSectionTitle = (partCode: string, title: string) => {
    ensureSpace(14);
    if (format === 'professional') {
      doc.setFillColor(...navy);
      doc.rect(margin, y, contentWidth, 6.5, 'F');
      doc.setFillColor(...teal);
      doc.rect(margin, y, 2.5, 6.5, 'F');
      doc.setTextColor(255, 255, 255);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9);
      doc.text(`${partCode}  ${title.toUpperCase()}`, margin + 5, y + 4.4);
    } else {
      doc.setFillColor(232, 236, 242);
      doc.setDrawColor(40, 48, 60);
      doc.setLineWidth(0.35);
      doc.rect(margin, y, contentWidth, 6.5, 'FD');
      doc.setTextColor(15, 23, 42);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9);
      doc.text(`${partCode}: ${title.toUpperCase()}`, margin + 2.5, y + 4.4);
    }
    y += 7.5;
  };

  // ---------- Document Header + Photograph Box ----------
  const photoBoxW = 28;
  const photoBoxH = 34;
  const headerTextW = contentWidth - photoBoxW - 4;

  if (format === 'professional') {
    doc.setFillColor(...navy);
    doc.rect(margin, y, headerTextW, 24, 'F');
    doc.setFillColor(...teal);
    doc.rect(margin, y + 22.5, headerTextW, 1.5, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.text('iYojana Advisory · Insurance Proposal Dossier', margin + 4, y + 8);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.text(
      blank
        ? 'Blank Proposal Form Worksheet (Life / Health Insurance)'
        : `${proposal.proposalDetails.insuranceProvider || 'Insurer'} · ${proposal.proposalDetails.insuranceType}`,
      margin + 4,
      y + 14.5
    );
    doc.text(
      `Proposal ID: ${blank ? '__________________' : proposal.id}   |   Client ID: ${
        blank ? '____________' : proposal.clientId || 'New Client'
      }`,
      margin + 4,
      y + 19.8
    );
  } else {
    doc.setDrawColor(30, 41, 59);
    doc.setLineWidth(0.45);
    doc.rect(margin, y, headerTextW, 24);
    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11.5);
    doc.text('PROPOSAL FOR INSURANCE (DIGITAL REPLICA WORKSHEET)', margin + 3, y + 7.5);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.text(
      `Insurer: ${blank ? '______________________________' : proposal.proposalDetails.insuranceProvider || ''}`,
      margin + 3,
      y + 13.5
    );
    doc.text(
      `Proposal Ref: ${blank ? '________________' : proposal.id}   |   Type: ${checkboxLabel(
        proposal.proposalDetails.insuranceType === 'Life Insurance',
        'Life',
        blank
      )}  ${checkboxLabel(proposal.proposalDetails.insuranceType === 'Health Insurance', 'Health', blank)}`,
      margin + 3,
      y + 19.5
    );
  }

  // Photo Box on top-right
  const photoX = margin + headerTextW + 4;
  doc.setDrawColor(51, 65, 85);
  doc.setLineWidth(0.35);
  doc.rect(photoX, y, photoBoxW, photoBoxH);
  const photoUrl = !blank ? proposal.personalDetails.photographDataUrl : '';
  let photoEmbedded = false;
  if (photoUrl && (photoUrl.startsWith('data:image/jpeg') || photoUrl.startsWith('data:image/png'))) {
    try {
      const imgFormat = photoUrl.startsWith('data:image/png') ? 'PNG' : 'JPEG';
      doc.addImage(photoUrl, imgFormat, photoX + 1, y + 1, photoBoxW - 2, photoBoxH - 2);
      photoEmbedded = true;
    } catch {
      photoEmbedded = false;
    }
  }
  if (!photoEmbedded) {
    doc.setTextColor(100, 116, 139);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.text('Affix Recent', photoX + photoBoxW / 2, y + 14, { align: 'center' });
    doc.text('Passport Size', photoX + photoBoxW / 2, y + 18, { align: 'center' });
    doc.text('Photograph', photoX + photoBoxW / 2, y + 22, { align: 'center' });
  }

  // Status / Advisor line below left header
  doc.setTextColor(51, 65, 85);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.text(
    `Assigned Advisor: ${blank ? '____________________' : options.advisorName || proposal.proposalDetails.assignedAdvisorId || ''}   |   Status: ${
      blank ? 'Draft / Physical' : proposal.proposalDetails.proposalStatus
    }`,
    margin,
    y + 30
  );

  y += 37;

  const commonTableOpts = {
    theme: 'grid' as const,
    margin: { left: margin, right: margin },
    styles: {
      font: 'helvetica',
      fontSize: 7.8,
      cellPadding: 1.7,
      lineColor: slateBorder,
      lineWidth: 0.2,
      textColor: [15, 23, 42] as [number, number, number],
      overflow: 'linebreak' as const,
    },
    headStyles: {
      fillColor: format === 'professional' ? navy : ([226, 232, 240] as [number, number, number]),
      textColor: format === 'professional' ? ([255, 255, 255] as [number, number, number]) : ([15, 23, 42] as [number, number, number]),
      fontStyle: 'bold' as const,
      fontSize: 7.6,
    },
    alternateRowStyles: {
      fillColor: lightTint,
    },
  };

  // ---------- PART I — PROPOSAL & POLICY DETAILS ----------
  drawSectionTitle('PART I', 'Proposal and Policy Details');
  autoTable(doc, {
    ...commonTableOpts,
    startY: y,
    body: [
      [
        'Proposal ID',
        valOrBlank(proposal.id, blank),
        'Insurance Provider',
        valOrBlank(proposal.proposalDetails.insuranceProvider, blank),
      ],
      [
        'Insurance Type',
        blank
          ? '[   ] Life Insurance   [   ] Health Insurance'
          : proposal.proposalDetails.insuranceType,
        'Proposal Status',
        valOrBlank(proposal.proposalDetails.proposalStatus, blank),
      ],
      [
        'Sum Proposed',
        pdfCurrency(proposal.proposalDetails.sumProposed, blank),
        'Premium Amount',
        pdfCurrency(proposal.proposalDetails.premium, blank),
      ],
      [
        'BOC Number',
        valOrBlank(proposal.proposalDetails.bocNumber, blank),
        'Plan and Term',
        valOrBlank(proposal.proposalDetails.planAndTerm, blank),
      ],
      [
        'Payment Date',
        pdfDate(proposal.proposalDetails.paymentDate, blank),
        'Policy Number',
        valOrBlank(proposal.proposalDetails.policyNumber, blank),
      ],
      [
        'Mode of Payment',
        valOrBlank(proposal.proposalDetails.paymentMode, blank),
        'Policy Term / PPT (Yrs)',
        blank
          ? 'Term: ______  PPT: ______'
          : `${proposal.proposalDetails.policyTerm || ''} / ${proposal.proposalDetails.premiumPaymentTerm || ''}`,
      ],
    ],
    columnStyles: {
      0: { fontStyle: 'bold', fillColor: lightTint, cellWidth: 36 },
      1: { cellWidth: 57 },
      2: { fontStyle: 'bold', fillColor: lightTint, cellWidth: 38 },
      3: { cellWidth: 55 },
    },
  });
  y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 5;

  // ---------- PART II — PERSONAL INFORMATION ----------
  drawSectionTitle('PART II', 'Personal Information of Life to be Assured / Proposer');
  const computedAge = blank ? '' : calculateAge(proposal.personalDetails.dob);
  const aadhaarDisplay = blank
    ? ''
    : mask
    ? maskAadhaarDisplay(proposal.personalDetails.aadhaarNumber)
    : proposal.personalDetails.aadhaarNumber;
  const panDisplay = blank
    ? ''
    : mask
    ? maskPanDisplay(proposal.personalDetails.panNumber)
    : proposal.personalDetails.panNumber;

  const personalRows: string[][] = [
    [
      'Full Name',
      valOrBlank(proposal.personalDetails.fullName, blank),
      'Gender',
      blank
        ? '[   ] Male  [   ] Female  [   ] Other'
        : proposal.personalDetails.gender || '',
    ],
    [
      'Date of Birth',
      pdfDate(proposal.personalDetails.dob, blank),
      'Age (Completed Yrs)',
      computedAge !== '' && computedAge !== null ? `${computedAge} Years` : '',
    ],
    [
      'Marital Status',
      blank
        ? '[   ] Married   [   ] Unmarried'
        : `${checkboxLabel(proposal.personalDetails.maritalStatus === 'Married', 'Married')}  ${checkboxLabel(
            proposal.personalDetails.maritalStatus === 'Unmarried',
            'Unmarried'
          )}`,
      'Spouse Full Name',
      blank
        ? ''
        : proposal.personalDetails.maritalStatus === 'Married'
        ? proposal.personalDetails.spouseFullName
        : 'N/A (Unmarried)',
    ],
    [
      "Father's Name",
      valOrBlank(proposal.personalDetails.fatherName, blank),
      "Mother's Name",
      valOrBlank(proposal.personalDetails.motherName, blank),
    ],
    [
      'Present Residential Address',
      valOrBlank(proposal.personalDetails.residentialAddress, blank),
      'Place of Birth',
      valOrBlank(proposal.personalDetails.placeOfBirth, blank),
    ],
    [
      'Aadhaar Number',
      aadhaarDisplay === '—' ? '' : aadhaarDisplay,
      'PAN Number',
      panDisplay === '—' ? '' : panDisplay,
    ],
    [
      'Telephone / Mobile',
      valOrBlank(proposal.personalDetails.mobile, blank),
      'Email ID',
      valOrBlank(proposal.personalDetails.email, blank),
    ],
    [
      'Educational Qualification',
      valOrBlank(proposal.personalDetails.educationalQualification, blank),
      'Client Master Ref',
      valOrBlank(proposal.clientId, blank),
    ],
  ];

  autoTable(doc, {
    ...commonTableOpts,
    startY: y,
    body: personalRows,
    columnStyles: {
      0: { fontStyle: 'bold', fillColor: lightTint, cellWidth: 38 },
      1: { cellWidth: 55 },
      2: { fontStyle: 'bold', fillColor: lightTint, cellWidth: 38 },
      3: { cellWidth: 55 },
    },
  });
  y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 5;

  // ---------- PART III — EMPLOYMENT INFORMATION ----------
  drawSectionTitle('PART III', 'Employment and Occupation Details');
  autoTable(doc, {
    ...commonTableOpts,
    startY: y,
    body: [
      [
        'Occupation',
        valOrBlank(proposal.employmentDetails.occupation, blank),
        'Employment Type',
        valOrBlank(proposal.employmentDetails.employmentType, blank),
      ],
      [
        'Nature of Duties',
        valOrBlank(proposal.employmentDetails.natureOfDuties, blank),
        'Length of Service',
        valOrBlank(proposal.employmentDetails.lengthOfService, blank),
      ],
      [
        'Employer / Org Name',
        valOrBlank(proposal.employmentDetails.employerName, blank),
        'Employer Office Address',
        valOrBlank(proposal.employmentDetails.employerOfficeAddress, blank),
      ],
      [
        'Designation',
        valOrBlank(proposal.employmentDetails.designation, blank),
        'Department',
        valOrBlank(proposal.employmentDetails.department, blank),
      ],
      [
        'Employee Number',
        valOrBlank(proposal.employmentDetails.employeeNumber, blank),
        'PA Code Department',
        valOrBlank(proposal.employmentDetails.paCodeDepartment, blank),
      ],
    ],
    columnStyles: {
      0: { fontStyle: 'bold', fillColor: lightTint, cellWidth: 38 },
      1: { cellWidth: 55 },
      2: { fontStyle: 'bold', fillColor: lightTint, cellWidth: 38 },
      3: { cellWidth: 55 },
    },
  });
  y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 5;

  // ---------- PART IV — NOMINEE AND APPOINTEE ----------
  drawSectionTitle('PART IV', 'Nomination and Appointee Particulars (Section 39)');
  const nomineeBody = blank
    ? [
        ['1', '', '', '', '', '', '', ''],
        ['2', '', '', '', '', '', '', ''],
      ]
    : proposal.nominees.length > 0
    ? proposal.nominees.map((n, idx) => {
        const age = calculateAge(n.dob);
        return [
          String(idx + 1),
          n.fullName,
          n.relationship,
          n.gender || '',
          pdfDate(n.dob),
          age !== null ? `${age} Yrs` : '',
          n.nominationPct !== '' ? `${n.nominationPct}%` : '',
          n.contactDetails || '',
        ];
      })
    : [['1', '', '', '', '', '', '', '']];

  autoTable(doc, {
    ...commonTableOpts,
    startY: y,
    head: [['#', 'Nominee Full Name', 'Relationship', 'Gender', 'DOB', 'Age', 'Share %', 'Contact Details']],
    body: nomineeBody,
  });
  y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 3;

  const showAppointee = blank || hasMinorNominee(proposal) || Boolean(proposal.appointee?.appointeeName);
  if (showAppointee) {
    const appAge = blank || !proposal.appointee?.dob ? '' : calculateAge(proposal.appointee.dob);
    autoTable(doc, {
      ...commonTableOpts,
      startY: y,
      body: [
        [
          'Appointee Name (Minor Nominee)',
          valOrBlank(proposal.appointee?.appointeeName, blank),
          'Relationship to Minor',
          valOrBlank(proposal.appointee?.relationship, blank),
        ],
        [
          'Appointee DOB / Age',
          blank
            ? ''
            : `${pdfDate(proposal.appointee?.dob)}${appAge ? ` (${appAge} Yrs)` : ''}`,
          'Appointee Signature Status',
          blank
            ? '[   ] Signed by Appointee'
            : proposal.appointee?.signed
            ? `Confirmed (${proposal.appointee.signatureName})`
            : 'Pending Physical / e-Sign',
        ],
      ],
      columnStyles: {
        0: { fontStyle: 'bold', fillColor: lightTint, cellWidth: 44 },
        1: { cellWidth: 49 },
        2: { fontStyle: 'bold', fillColor: lightTint, cellWidth: 42 },
        3: { cellWidth: 51 },
      },
    });
    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 5;
  } else {
    y += 2;
  }

  // ---------- PART V — FINANCIAL & BANKING DETAILS ----------
  drawSectionTitle('PART V', 'Financial Income and Bank Particulars');
  const acctDisplay = blank
    ? ''
    : mask
    ? maskBankAccountDisplay(proposal.bankDetails.accountNumber)
    : proposal.bankDetails.accountNumber;
  autoTable(doc, {
    ...commonTableOpts,
    startY: y,
    body: [
      [
        'Self Annual Income',
        pdfCurrency(proposal.bankDetails.selfIncome, blank),
        'Husband / Wife Income',
        pdfCurrency(proposal.bankDetails.spouseIncome, blank),
      ],
      [
        "Father's Income",
        pdfCurrency(proposal.bankDetails.fatherIncome, blank),
        'Account Type',
        blank
          ? '[   ] Savings (S/B)   [   ] Current (C/A)'
          : proposal.bankDetails.accountType || '',
      ],
      [
        'Bank Name',
        valOrBlank(proposal.bankDetails.bankName, blank),
        'Bank Address',
        valOrBlank(proposal.bankDetails.bankAddress, blank),
      ],
      [
        'Account Number',
        acctDisplay === '—' ? '' : acctDisplay,
        'Branch & IFSC Code',
        blank
          ? 'Branch: __________  IFSC: ___________'
          : `${proposal.bankDetails.branch || ''}  |  ${proposal.bankDetails.ifscCode || ''}`,
      ],
      [
        'Payment Details / Ref',
        valOrBlank(proposal.bankDetails.paymentDetails, blank),
        '',
        '',
      ],
    ],
    columnStyles: {
      0: { fontStyle: 'bold', fillColor: lightTint, cellWidth: 38 },
      1: { cellWidth: 55 },
      2: { fontStyle: 'bold', fillColor: lightTint, cellWidth: 38 },
      3: { cellWidth: 55 },
    },
  });
  y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 5;

  // ---------- PART VI — MEDICAL & HEALTH DECLARATION ----------
  drawSectionTitle('PART VI', 'Personal Health, Measurements and Medical Declaration');
  const med = proposal.medicalDetails;
  const medRestricted = !blank && med.restrictedAccess;
  const bpText =
    blank || medRestricted
      ? ''
      : med.bloodPressureSystolic && med.bloodPressureDiastolic
      ? `${med.bloodPressureSystolic}/${med.bloodPressureDiastolic} mmHg`
      : '';

  const medRows: string[][] = medRestricted
    ? [
        [
          'Medical Access Notice',
          'Clinical medical entries are restricted for this role.',
          'Authorized Person',
          'Restricted',
        ],
      ]
    : [
        [
          'Entered / Confirmed By',
          valOrBlank(med.enteredByAuthorizedPersonName, blank),
          'Doctor Name',
          valOrBlank(med.doctorName, blank),
        ],
        [
          'Identification Mark',
          valOrBlank(med.identificationMark, blank),
          'Height (cm) / Weight (kg)',
          blank
            ? '____ cm  /  ____ kg'
            : `${med.heightCm !== '' ? `${med.heightCm} cm` : ''} / ${med.weightKg !== '' ? `${med.weightKg} kg` : ''}`,
        ],
        [
          'Abdomen (cm)',
          blank ? '____ cm' : med.abdomenMeasurementCm !== '' ? `${med.abdomenMeasurementCm} cm` : '',
          'Chest Unexp / Exp (cm)',
          blank
            ? 'Unexp: ____ cm | Exp: ____ cm'
            : `${med.chestUnexpandedCm !== '' ? `${med.chestUnexpandedCm} cm` : ''} / ${
                med.chestExpandedCm !== '' ? `${med.chestExpandedCm} cm` : ''
              }`,
        ],
        [
          'Pulse (bpm)',
          blank ? '____ bpm' : med.pulseBpm !== '' ? `${med.pulseBpm} bpm` : '',
          'Blood Pressure (mmHg)',
          bpText,
        ],
        [
          'Operation History',
          blank ? '[   ] Yes  [   ] No' : `${med.operationHistory || ''} ${med.operationDetails ? `- ${med.operationDetails}` : ''}`.trim(),
          'Illness History',
          blank ? '[   ] Yes  [   ] No' : `${med.illnessHistory || ''} ${med.illnessDetails ? `- ${med.illnessDetails}` : ''}`.trim(),
        ],
        [
          'Sick Leave (Last 5 Yrs)',
          blank ? '[   ] Yes  [   ] No' : `${med.sickLeaveLast5Years || ''} ${med.sickLeaveDetails ? `- ${med.sickLeaveDetails}` : ''}`.trim(),
          'Teeth Lost / Spectacles',
          blank
            ? 'Teeth: ___ | Specs: [  ] Y [  ] N'
            : `Teeth: ${med.teethLost || '0'} | Specs: ${med.spectacles || ''} ${med.spectaclesDetails || ''}`.trim(),
        ],
      ];

  if (!medRestricted && (blank || proposal.personalDetails.gender === 'Female' || med.femaleQuestionsApplicable)) {
    medRows.push([
      'Female: Last Delivery Date',
      pdfDate(med.lastDeliveryDate, blank),
      'Date of Menstrual Cycle',
      pdfDate(med.dateOfMenstrualCycle, blank),
    ]);
    medRows.push([
      'Female: Currently Pregnant',
      blank ? '[   ] Yes  [   ] No' : med.currentlyPregnant || '',
      'Pregnancy Information',
      valOrBlank(med.pregnancyInformation, blank),
    ]);
  }

  autoTable(doc, {
    ...commonTableOpts,
    startY: y,
    body: medRows,
    columnStyles: {
      0: { fontStyle: 'bold', fillColor: lightTint, cellWidth: 40 },
      1: { cellWidth: 53 },
      2: { fontStyle: 'bold', fillColor: lightTint, cellWidth: 40 },
      3: { cellWidth: 53 },
    },
  });
  y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 5;

  // ---------- PART VII — PREVIOUS INSURANCE (EXACT 10 COLUMNS) ----------
  drawSectionTitle('PART VII', 'Previous Insurance Particulars (Exact 10-Column Register)');
  const prevRows = blank
    ? Array.from({ length: 3 }, () => Array(10).fill(''))
    : proposal.previousInsurance.length > 0
    ? proposal.previousInsurance.map((r) => [
        r.policyNumber,
        r.branchOrDo,
        pdfCurrency(r.sumAssured),
        r.planAndTerm,
        pdfDate(r.dateOfCommencement),
        r.paymentMode,
        r.orExtraLien,
        r.accidentBenefit,
        r.medicalOrNonMedical,
        r.policyStatus,
      ])
    : [Array(10).fill('')];

  autoTable(doc, {
    ...commonTableOpts,
    startY: y,
    styles: { ...commonTableOpts.styles, fontSize: 6.7, cellPadding: 1.2 },
    headStyles: { ...commonTableOpts.headStyles, fontSize: 6.5 },
    head: [
      [
        'Policy No.',
        'Branch / D.O.',
        'Sum Assured',
        'Plan & Term',
        'Date of Comm.',
        'Payment Mode',
        'OR / Extra / Lien',
        'Accident Benefit',
        'Med / Non-Med',
        'Position / Status',
      ],
    ],
    body: prevRows,
  });
  y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 5;

  // ---------- PART VIII — PARENT / SPOUSE INSURANCE ----------
  if (blank || proposal.parentOrSpouseInsurance.applicable || proposal.parentOrSpouseInsurance.policies.length > 0) {
    drawSectionTitle('PART VIII', 'Parent / Spouse Insurance Details');
    const psi = proposal.parentOrSpouseInsurance;
    autoTable(doc, {
      ...commonTableOpts,
      startY: y,
      body: [
        [
          'Husband / Father / Spouse Name',
          valOrBlank(psi.personName, blank),
          'Relationship & Occupation',
          blank ? '' : `${psi.relationRole || ''} ${psi.occupation ? `· ${psi.occupation}` : ''}`.trim(),
        ],
      ],
      columnStyles: {
        0: { fontStyle: 'bold', fillColor: lightTint, cellWidth: 46 },
        1: { cellWidth: 47 },
        2: { fontStyle: 'bold', fillColor: lightTint, cellWidth: 42 },
        3: { cellWidth: 51 },
      },
    });
    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 2;

    const psiRows = blank
      ? Array.from({ length: 2 }, () => Array(10).fill(''))
      : psi.policies.length > 0
      ? psi.policies.map((r) => [
          r.policyNumber,
          r.branchOrDo,
          pdfCurrency(r.sumAssured),
          r.planAndTerm,
          pdfDate(r.dateOfCommencement),
          r.paymentMode,
          r.orExtraLien,
          r.accidentBenefit,
          r.medicalOrNonMedical,
          r.policyStatus,
        ])
      : [Array(10).fill('')];

    autoTable(doc, {
      ...commonTableOpts,
      startY: y,
      styles: { ...commonTableOpts.styles, fontSize: 6.7, cellPadding: 1.2 },
      headStyles: { ...commonTableOpts.headStyles, fontSize: 6.5 },
      head: [
        [
          'Policy No.',
          'Branch / D.O.',
          'Sum Assured',
          'Plan & Term',
          'Date of Comm.',
          'Payment Mode',
          'OR / Extra / Lien',
          'Accident Benefit',
          'Med / Non-Med',
          'Position / Status',
        ],
      ],
      body: psiRows,
    });
    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 5;
  }

  // ---------- PART IX — FAMILY HISTORY & CHILDREN DOBs ----------
  drawSectionTitle('PART IX', 'Family History, Marriage Date and Children Dates of Birth');
  const defaultBlankFam = ['Father', 'Mother', 'Husband/Wife', 'Brother', 'Sister', 'Son', 'Daughter'];
  const famRows = blank
    ? defaultBlankFam.map((rel) => [rel, '', '[  ] Living [  ] Deceased', '', '', '', ''])
    : proposal.familyHistory.length > 0
    ? proposal.familyHistory.map((f) => [
        f.relationship,
        f.name,
        f.livingOrDeceased,
        f.livingOrDeceased === 'Living' && f.currentAge !== '' ? `${f.currentAge} Yrs` : '',
        f.livingOrDeceased === 'Living' ? f.presentHealthInfo : '',
        f.livingOrDeceased === 'Deceased' && f.ageAtDeath !== '' ? `${f.ageAtDeath} Yrs` : '',
        f.livingOrDeceased === 'Deceased' ? f.causeOfDeath : '',
      ])
    : [['Father', '', '', '', '', '', '']];

  autoTable(doc, {
    ...commonTableOpts,
    startY: y,
    head: [['Relation', 'Name', 'Living / Deceased', 'Current Age', 'Present Health Info', 'Age at Death', 'Cause of Death']],
    body: famRows,
  });
  y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 3;

  const childSummary = blank
    ? '1. ____________________ (DOB: __/__/____)   2. ____________________ (DOB: __/__/____)'
    : proposal.familySupplemental.children.length > 0
    ? proposal.familySupplemental.children
        .map((c, i) => `${i + 1}. ${c.name} (${pdfDate(c.dob) || 'DOB pending'})`)
        .join('   |   ')
    : 'None recorded';

  autoTable(doc, {
    ...commonTableOpts,
    startY: y,
    body: [
      [
        'Marriage Anniversary Date',
        pdfDate(proposal.familySupplemental.marriageDate, blank),
        'Spouse Date of Birth',
        pdfDate(proposal.familySupplemental.spouseDob, blank),
      ],
      ['Children Names & DOBs', childSummary, '', ''],
    ],
    columnStyles: {
      0: { fontStyle: 'bold', fillColor: lightTint, cellWidth: 42 },
      1: { cellWidth: 51 },
      2: { fontStyle: 'bold', fillColor: lightTint, cellWidth: 40 },
      3: { cellWidth: 53 },
    },
  });
  y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 5;

  // ---------- PART X — DOCUMENTS CHECKLIST ----------
  drawSectionTitle('PART X', 'Documents and Underwriting Requirements Checklist');
  autoTable(doc, {
    ...commonTableOpts,
    startY: y,
    head: [['Document Category', 'Status', 'File Name', 'Uploaded Date', 'Remarks']],
    body: proposal.documents.map((d) => [
      d.category,
      blank ? '[   ] Attached   [   ] N/A' : d.status,
      blank ? '' : d.fileName || '',
      blank ? '' : pdfDate(d.uploadedDate),
      blank ? '' : d.remarks || '',
    ]),
  });
  y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 5;

  // ---------- PART XI — DECLARATION & ALL 4+1 SIGNATURE AREAS ----------
  drawSectionTitle('PART XI', 'Declaration, Consent and Signatures');
  ensureSpace(58);
  doc.setTextColor(30, 41, 59);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.6);
  const declText =
    'I/We hereby declare that all answers, statements and particulars given in this digital proposal worksheet are true and complete to the best of my/our knowledge. Data privacy consent captured for policy underwriting, regulatory compliance, and servicing.';
  const wrappedDecl = doc.splitTextToSize(declText, contentWidth - 4);
  doc.text(wrappedDecl, margin + 2, y + 3);
  y += wrappedDecl.length * 3.6 + 3;

  doc.setFont('helvetica', 'bold');
  doc.text(
    `Place: ${blank ? '______________________' : proposal.signatures.place || '__________________'}     Date: ${
      blank ? '____ / ____ / ________' : pdfDate(proposal.signatures.date) || '____ / ____ / ________'
    }     Consent: ${
      blank ? '[   ] Confirmed' : checkboxLabel(proposal.signatures.consentCaptured, 'Captured')
    }     Retention: ${proposal.signatures.retentionPeriodYears || 10} Years`,
    margin + 2,
    y + 2
  );
  y += 6;

  // 4 Printed Signature Boxes (2x2 grid) + Optional Appointee Signature Box
  const sigBoxW = (contentWidth - 6) / 2;
  const sigBoxH = 21;
  const sigBoxes = [
    {
      title: '1. Signature of Proposer',
      box: proposal.signatures.proposerSignature,
    },
    {
      title: '2. Signature of Life Assured',
      box: proposal.signatures.lifeAssuredSignature,
    },
    {
      title: '3. Signature of Parent / Guardian (if minor)',
      box: proposal.signatures.parentGuardianSignature,
    },
    {
      title: '4. Signature of Witness / Advisor',
      box: proposal.signatures.witnessAdvisorSignature,
    },
  ];

  for (let i = 0; i < sigBoxes.length; i += 2) {
    ensureSpace(sigBoxH + 4);
    for (let j = 0; j < 2; j++) {
      const item = sigBoxes[i + j];
      const bx = margin + j * (sigBoxW + 6);
      doc.setDrawColor(71, 85, 105);
      doc.setLineWidth(0.3);
      doc.rect(bx, y, sigBoxW, sigBoxH);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.8);
      doc.setTextColor(15, 23, 42);
      doc.text(item.title, bx + 2.5, y + 4.5);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.4);
      if (!blank && item.box.signed) {
        doc.setTextColor(18, 120, 100);
        doc.text(`Signed: ${item.box.signatoryName || 'Confirmed'}`, bx + 2.5, y + 12.5);
        doc.setTextColor(71, 85, 105);
        doc.text(
          `${item.box.mode} ${item.box.signedAt ? `(${pdfDate(item.box.signedAt)})` : ''}`,
          bx + 2.5,
          y + 17.5
        );
      } else {
        doc.setTextColor(100, 116, 139);
        doc.text('Signature: _________________________________', bx + 2.5, y + 13.5);
        doc.text('Name / Date: _______________________________', bx + 2.5, y + 18.2);
      }
    }
    y += sigBoxH + 3.5;
  }

  if (showAppointee) {
    ensureSpace(20);
    doc.setDrawColor(71, 85, 105);
    doc.rect(margin, y, contentWidth, 17);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.8);
    doc.setTextColor(15, 23, 42);
    doc.text('5. Signature of Appointee (Mandatory when Nominee is Minor < 18 Years)', margin + 2.5, y + 4.5);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    if (!blank && proposal.appointee?.signed) {
      doc.text(
        `Appointee Signed: ${proposal.appointee.signatureName || proposal.appointee.appointeeName} (${pdfDate(
          proposal.appointee.signedAt
        )})`,
        margin + 2.5,
        y + 12.5
      );
    } else {
      doc.setTextColor(100, 116, 139);
      doc.text(
        'Appointee Signature: _____________________________    Appointee Full Name: ___________________________',
        margin + 2.5,
        y + 12.5
      );
    }
    y += 20;
  }

  // ---------- Footer on all pages ----------
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.2);
    doc.line(margin, pageHeight - 11.5, pageWidth - margin, pageHeight - 11.5);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `Proposal Worksheet — Official Insurer Format Applies Unless Approved | ID: ${
        blank ? 'BLANK' : proposal.id
      } | Generated: ${todayStr} IST`,
      margin,
      pageHeight - 7
    );
    doc.text(`Page ${p} of ${totalPages}`, pageWidth - margin, pageHeight - 7, { align: 'right' });
  }

  return doc;
}

export function generateInsuranceProposalPdfBytes(
  proposal: InsuranceProposal,
  options: GenerateInsurancePdfOptions
): ArrayBuffer {
  const doc = buildInsuranceProposalPdfDoc(proposal, options);
  return doc.output('arraybuffer');
}

export function generateInsuranceProposalPdfBlobUrl(
  proposal: InsuranceProposal,
  options: GenerateInsurancePdfOptions
): string {
  const doc = buildInsuranceProposalPdfDoc(proposal, options);
  const blob = doc.output('blob');
  return URL.createObjectURL(blob);
}

export function downloadInsuranceProposalPdf(
  proposal: InsuranceProposal,
  options: GenerateInsurancePdfOptions
): void {
  const doc = buildInsuranceProposalPdfDoc(proposal, options);
  doc.save(safeFileDownloadName(proposal, options.format, Boolean(options.blankMode)));
}
