import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { formatDateIN, getTodayISO_IST } from './formatters.ts';
import type { SIPProposalScenario } from '../types/crm.ts';

function pdfINR(amount: number | null | undefined): string {
  if (amount === null || amount === undefined || !Number.isFinite(amount)) return 'N/A';
  const sign = amount < 0 ? '-' : '';
  return `${sign}INR ${Math.round(Math.abs(amount)).toLocaleString('en-IN')}`;
}

function pdfINRCompact(amount: number): string {
  const abs = Math.abs(amount);
  const sign = amount < 0 ? '-' : '';
  if (abs >= 1_00_00_000) return `${sign}INR ${(abs / 1_00_00_000).toFixed(2)} Cr`;
  if (abs >= 1_00_000) return `${sign}INR ${(abs / 1_00_000).toFixed(2)} L`;
  return pdfINR(amount);
}

export interface SipProposalYearRow {
  year: string;
  yearNum: number;
  monthlySip: number;
  annualContribution: number;
  invested: number;
  projectedValue: number;
  wealthGain: number;
}

export interface SipProposalPdfInput {
  proposalRef?: string;
  recordType: 'Lead' | 'Client';
  recordId: string;
  recipientName: string;
  recipientMobile?: string;
  recipientEmail?: string;
  recipientCity?: string;
  segment: string;
  // Kept optional for caller compatibility, intentionally NOT printed on the neat client PDF
  advisorName?: string;
  advisorRole?: string;
  goalName: string;
  goalCategory: string;
  productName: string;
  productCategory: string;
  productProvider?: string;
  riskProfile?: string;
  lumpsum: number;
  monthlySip: number;
  stepUpPct: number;
  horizonYears: number;
  expectedCagrPct: number;
  targetCorpus: number;
  advisoryFeePct?: number;
  finalInvested: number;
  finalValue: number;
  wealthGain: number;
  gapOrSurplus: number;
  targetAchievedPct: number;
  requiredFlatSip: number;
  followUpDate?: string;
  scenarios?: SIPProposalScenario[];
  rows: SipProposalYearRow[];
}

export function buildSipProposalPdf(input: SipProposalPdfInput): jsPDF {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 15;
  const contentW = pageWidth - margin * 2;
  const todayISO = getTodayISO_IST();

  // Clean Top Header (NO RM / Advisor name)
  doc.setFillColor(20, 36, 58); // #14243A
  doc.rect(0, 0, pageWidth, 24, 'F');
  doc.setFillColor(18, 168, 157); // #12A89D
  doc.rect(0, 24, pageWidth, 1.5, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text('iYojana SIP Investment Proposal', margin, 11);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(`Prepared for: ${input.recipientName}`, margin, 18.2);
  doc.setFontSize(8.2);
  doc.text(formatDateIN(todayISO), pageWidth - margin, 11, { align: 'right' });
  if (input.riskProfile) {
    doc.text(`Risk Profile: ${input.riskProfile}`, pageWidth - margin, 18.2, { align: 'right' });
  }

  let y = 32;

  // Neat Plan Overview Strip
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(margin, y, contentW, 21, 2, 2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(20, 36, 58);
  doc.text(input.goalName || `${input.goalCategory} Plan`, margin + 4, y + 7);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.setTextColor(71, 85, 105);
  const planParts = [
    `Monthly SIP: ${pdfINR(input.monthlySip)}`,
    input.lumpsum > 0 ? `One-Time: ${pdfINR(input.lumpsum)}` : null,
    `Duration: ${input.horizonYears} Years`,
    input.stepUpPct > 0 ? `Yearly Step-Up: ${input.stepUpPct}%` : 'Fixed SIP',
  ]
    .filter(Boolean)
    .join('   |   ');
  doc.text(planParts, margin + 4, y + 13);

  const metaParts = [
    `Goal: ${input.goalCategory}`,
    input.targetCorpus > 0 ? `Target: ${pdfINRCompact(input.targetCorpus)}` : null,
    input.productName ? `Plan Type: ${input.productName}` : null,
  ]
    .filter(Boolean)
    .join('   |   ');
  doc.text(metaParts, margin + 4, y + 18);

  y += 27;

  // 4 Simple Summary Cards
  const gap = 3;
  const boxW = (contentW - gap * 3) / 4;
  const summaryBoxes = [
    {
      label: 'Total You Invest',
      value: pdfINRCompact(input.finalInvested),
      sub: pdfINR(input.finalInvested),
      accent: [20, 36, 58] as [number, number, number],
    },
    {
      label: `Possible Value (${input.horizonYears}Y)*`,
      value: pdfINRCompact(input.finalValue),
      sub: `At ${input.expectedCagrPct}% p.a.*`,
      accent: [18, 168, 157] as [number, number, number],
    },
    {
      label: 'Estimated Growth*',
      value: pdfINRCompact(input.wealthGain),
      sub: input.finalInvested > 0 ? `${(input.finalValue / input.finalInvested).toFixed(1)}x total money` : '-',
      accent: [22, 163, 74] as [number, number, number],
    },
    {
      label: 'Goal Status',
      value: input.targetCorpus > 0 ? `${Math.min(999, input.targetAchievedPct).toFixed(0)}%` : 'Open',
      sub:
        input.targetCorpus <= 0
          ? 'Wealth Building'
          : input.gapOrSurplus >= 0
          ? `Above by ${pdfINRCompact(input.gapOrSurplus)}`
          : `Short by ${pdfINRCompact(Math.abs(input.gapOrSurplus))}`,
      accent:
        input.targetCorpus <= 0
          ? ([20, 36, 58] as [number, number, number])
          : input.gapOrSurplus >= 0
          ? ([22, 163, 74] as [number, number, number])
          : ([217, 119, 6] as [number, number, number]),
    },
  ];

  summaryBoxes.forEach((b, i) => {
    const x = margin + i * (boxW + gap);
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(219, 226, 236);
    doc.roundedRect(x, y, boxW, 20, 1.5, 1.5, 'FD');

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(100, 116, 139);
    doc.text(b.label, x + 3, y + 5.5);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(b.accent[0], b.accent[1], b.accent[2]);
    doc.text(b.value, x + 3, y + 12.2);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    doc.text(b.sub, x + 3, y + 17.2);
  });

  y += 26;

  // Optional 3 Simple Scenarios Comparison (Conservative / Moderate / Optimistic)
  if (input.scenarios && input.scenarios.length > 0) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.2);
    doc.setTextColor(20, 36, 58);
    doc.text(`What Your Money Could Grow To (${input.riskProfile || 'Balanced'} Risk Profile)*`, margin, y);
    y += 3.5;

    const scW = (contentW - gap * 2) / 3;
    const labelMap: Record<string, string> = {
      Conservative: 'Lower Estimate',
      Moderate: 'Expected Middle',
      Optimistic: 'Higher Estimate',
    };
    input.scenarios.slice(0, 3).forEach((sc, idx) => {
      const x = margin + idx * (scW + gap);
      const isMiddle = sc.label === 'Moderate';
      doc.setFillColor(isMiddle ? 240 : 248, isMiddle ? 253 : 250, isMiddle ? 251 : 252);
      doc.setDrawColor(isMiddle ? 18 : 226, isMiddle ? 168 : 232, isMiddle ? 157 : 240);
      doc.roundedRect(x, y, scW, 20, 1.5, 1.5, 'FD');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.setTextColor(isMiddle ? 14 : 51, isMiddle ? 118 : 65, isMiddle ? 110 : 85);
      doc.text(`${labelMap[sc.label] || sc.label} (${sc.annualReturnPct}%*)`, x + 3, y + 5.8);

      doc.setFontSize(11);
      doc.setTextColor(20, 36, 58);
      doc.text(pdfINRCompact(sc.finalValue), x + 3, y + 12.6);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.1);
      doc.setTextColor(100, 116, 139);
      doc.text(`Gain*: ${pdfINRCompact(sc.wealthGain)}`, x + 3, y + 17.5);
    });
    y += 27;
  }

  // Helpful note if goal has shortfall
  if (input.targetCorpus > 0 && input.gapOrSurplus < 0 && input.requiredFlatSip > 0) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.setTextColor(180, 83, 9);
    doc.text(
      `Tip: To reach ${pdfINRCompact(input.targetCorpus)} in ${input.horizonYears} years, a flat SIP of ${pdfINR(input.requiredFlatSip)}/month (or a higher yearly step-up) is needed.`,
      margin,
      y
    );
    y += 5.5;
  }

  // Clean Year-by-Year Growth Table
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.2);
  doc.setTextColor(20, 36, 58);
  doc.text('Year-by-Year Growth Summary', margin, y);
  y += 3;

  const tableRows = input.rows
    .filter((r) => r.yearNum > 0)
    .map((r) => [
      r.year,
      pdfINR(r.monthlySip),
      pdfINR(r.invested),
      pdfINR(r.projectedValue),
      pdfINR(r.wealthGain),
    ]);

  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin, bottom: 16 },
    head: [['Year', 'Monthly SIP', 'Total Invested', 'Possible Value*', 'Estimated Growth*']],
    body: tableRows.length > 0 ? tableRows : [['Yr 1', pdfINR(input.monthlySip), '-', '-', '-']],
    styles: {
      fontSize: 8,
      cellPadding: 2.3,
      textColor: [20, 36, 58],
      lineColor: [226, 232, 240],
      lineWidth: 0.15,
    },
    headStyles: {
      fillColor: [20, 36, 58],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 8,
    },
    columnStyles: {
      0: { cellWidth: 20, fontStyle: 'bold' },
      1: { halign: 'right' },
      2: { halign: 'right' },
      3: { halign: 'right', fontStyle: 'bold' },
      4: { halign: 'right', textColor: [22, 163, 74] },
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
  });

  // Minimal clean footer line only (NO RM name, NO signature block, NO execution checklist)
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p += 1) {
    doc.setPage(p);
    doc.setFontSize(6.8);
    doc.setTextColor(120, 132, 148);
    doc.text(
      '*Illustrative only: Mutual fund & market-linked returns are subject to market risks and are not guaranteed.',
      margin,
      pageHeight - 8
    );
    if (totalPages > 1) {
      doc.text(`${p} / ${totalPages}`, pageWidth - margin, pageHeight - 8, { align: 'right' });
    }
  }

  return doc;
}

export function downloadSipProposalPdf(input: SipProposalPdfInput): void {
  const doc = buildSipProposalPdf(input);
  const safeName = input.recipientName.replace(/[^a-z0-9]+/gi, '_').replace(/^_|_$/g, '');
  doc.save(`iYojana_SIP_Proposal_${safeName || input.recordId}_${input.horizonYears}Y.pdf`);
}
