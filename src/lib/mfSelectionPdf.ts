import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { Client } from '../types/crm.ts';
import type {
  MFCriteriaAssessment,
  MFScheme,
  MFSuitabilityWarning,
} from '../types/mutualFund.ts';
import { formatDateIN, getTodayISO_IST } from './formatters.ts';
import { calculateAge } from './validators.ts';

function pdfINR(amount: number | null | undefined): string {
  if (amount === null || amount === undefined || !Number.isFinite(amount)) return 'N/A';
  return `INR ${Math.round(amount).toLocaleString('en-IN')}`;
}

export interface MfSelectionPdfOptions {
  client: Client;
  existingAum: number;
  advisorName: string;
  preparedBy: string;
  assessment: MFCriteriaAssessment;
  schemes: MFScheme[];
  warnings: MFSuitabilityWarning[];
}

export function buildMfSelectionPdf(options: MfSelectionPdfOptions): jsPDF {
  const { client, existingAum, advisorName, preparedBy, assessment, schemes, warnings } = options;
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
  });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 12;
  const todayISO = getTodayISO_IST();
  const age = calculateAge(client.dob, todayISO);

  // Header Banner
  doc.setFillColor(20, 36, 58); // #14243A
  doc.rect(0, 0, pageWidth, 21, 'F');
  doc.setFillColor(18, 168, 157); // #12A89D
  doc.rect(0, 21, pageWidth, 1.5, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text('iYojana CRM — Mutual Fund Selection & Suitability Assessment', margin, 10);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(
    `Client: ${client.fullName} (${client.id}) | Assessment: ${assessment.id} | Status: ${assessment.approvalStatus}`,
    margin,
    16
  );
  doc.text(`Date: ${formatDateIN(todayISO)} IST | Prepared by: ${preparedBy}`, pageWidth - margin, 10, {
    align: 'right',
  });

  // Client & Criteria Summary Grid
  let y = 27;
  const pairs = [
    { label: 'Client / Segment / Age', value: `${client.segment} | ${age ?? 'N/A'} yrs` },
    { label: 'Occupation / Income', value: `${client.professional.occupationType} | ${pdfINR(client.financial.annualIncome)}` },
    { label: 'Existing Client AUM', value: pdfINR(existingAum) },
    { label: 'Objective / Horizon', value: `${assessment.investmentObjective} | ${assessment.investmentHorizon}` },
    { label: 'Risk Profile / Type', value: `${assessment.riskProfile} | ${assessment.investmentType}` },
    {
      label: 'Expected Amt / Return*',
      value: `${pdfINR(assessment.expectedInvestmentAmount)} (${assessment.expectedReturnAssumptionPct}% non-guar.)`,
    },
  ];
  const colW = (pageWidth - margin * 2) / 3;
  pairs.forEach((p, idx) => {
    const col = idx % 3;
    const row = Math.floor(idx / 3);
    const x = margin + col * colW;
    const boxY = y + row * 13;
    doc.setFillColor(244, 247, 251);
    doc.setDrawColor(215, 223, 234);
    doc.rect(x, boxY, colW - 2, 11.5, 'FD');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    doc.text(p.label, x + 2.5, boxY + 4);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.2);
    doc.setTextColor(20, 36, 58);
    doc.text(p.value.slice(0, 44), x + 2.5, boxY + 9);
  });
  y += 28;

  // Rationale & Advisor Approval Strip
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(20, 36, 58);
  doc.text(`Assigned Advisor: ${advisorName} | Client Approval: ${assessment.clientApprovalStatus} | Follow-up: ${formatDateIN(assessment.nextFollowUpDate)}`, margin, y);
  y += 4.5;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(51, 65, 85);
  const rationaleLines = doc.splitTextToSize(
    `Selection Rationale: ${assessment.selectionRationale || 'Pending advisor rationale.'}${
      assessment.advisorRemarks ? ` | Advisor Remarks: ${assessment.advisorRemarks}` : ''
    }`,
    pageWidth - margin * 2
  );
  doc.text(rationaleLines.slice(0, 3), margin, y);
  y += Math.min(3, rationaleLines.length) * 4 + 3;

  // Shortlisted / Compared Schemes Table
  const rows = schemes.map((s) => [
    s.id === assessment.selectedSchemeId ? `PRIMARY: ${s.schemeName}` : s.schemeName,
    s.amcName,
    `${s.category} / ${s.subcategory}`,
    s.schemeAumCr !== null ? `INR ${s.schemeAumCr.toLocaleString('en-IN')} Cr` : 'N/A',
    s.riskometer,
    `${s.planType} / ${s.optionType}`,
    s.expenseRatioPct !== null ? `${s.expenseRatioPct}%` : 'N/A',
    `${s.return1Y ?? 'N/A'}% / ${s.return3Y ?? 'N/A'}% / ${s.return5Y ?? 'N/A'}%`,
    `SIP ${pdfINR(s.minSipAmount)} / LS ${pdfINR(s.minLumpSumAmount)}`,
    s.exitLoad,
    `${s.benchmark} (${formatDateIN(s.lastUpdatedDate)})`,
  ]);

  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin, bottom: 18 },
    head: [[
      'Scheme Name',
      'AMC',
      'Category',
      'Scheme AUM',
      'Riskometer',
      'Plan / Option',
      'Exp Ratio',
      'Hist. 1Y/3Y/5Y*',
      'Min Investment',
      'Exit Load',
      'Benchmark & Updated',
    ]],
    body: rows.length > 0 ? rows : [['No schemes shortlisted yet', '-', '-', '-', '-', '-', '-', '-', '-', '-', '-']],
    styles: {
      fontSize: 6.8,
      cellPadding: 1.8,
      textColor: [20, 36, 58],
      lineColor: [226, 232, 240],
      lineWidth: 0.15,
    },
    headStyles: {
      fillColor: [20, 36, 58],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 7,
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
  });

  // Warnings & Compliance Disclaimer Footer
  const afterTableY = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || y + 25;
  if (warnings.length > 0 && afterTableY < pageHeight - 28) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(180, 83, 9);
    doc.text('Suitability & Verification Alerts:', margin, afterTableY + 5);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    warnings.slice(0, 3).forEach((w, i) => {
      doc.text(`- [${w.severity.toUpperCase()}] ${w.title}: ${w.message}`.slice(0, 155), margin, afterTableY + 9 + i * 3.8);
    });
  }

  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    doc.text(
      '*Disclaimer: Mutual Fund investments are subject to market risks. Historical returns and expected return assumptions are strictly non-guaranteed. Scheme AUM is a screening filter only.',
      margin,
      pageHeight - 6
    );
    doc.text(`Page ${p} of ${totalPages}`, pageWidth - margin, pageHeight - 6, { align: 'right' });
  }

  return doc;
}

export function downloadMfSelectionPdf(options: MfSelectionPdfOptions): void {
  const doc = buildMfSelectionPdf(options);
  doc.save(`iYojana_MF_Selection_${options.client.id}_${options.assessment.id}.pdf`);
}
