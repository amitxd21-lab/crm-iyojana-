import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { FortnightlyReportSnapshot } from '../types/crm.ts';
import { formatDateIN, formatINR } from './formatters.ts';

function formatRowValue(val: number, unit: 'Count' | 'INR' | 'Percent'): string {
  if (unit === 'INR') return formatINR(val);
  if (unit === 'Percent') return `${val}%`;
  return String(val);
}

export function downloadFortnightlyReportPdf(report: FortnightlyReportSnapshot): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });

  doc.setFillColor(20, 36, 58);
  doc.rect(0, 0, 210, 30, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(15);
  doc.setFont('helvetica', 'bold');
  doc.text('iYojana CRM — Fortnightly Business Performance Report', 14, 14);
  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');
  doc.text(
    `${report.employeeName} | ${report.periodType}: ${report.periodLabel} | Generated: ${formatDateIN(report.createdAt.slice(0, 10))}`,
    14,
    22
  );

  autoTable(doc, {
    startY: 36,
    theme: 'grid',
    headStyles: { fillColor: [18, 168, 157], textColor: 255 },
    styles: { fontSize: 8.5 },
    head: [['Category', 'Parameter', 'Target', 'Previous', 'Current', 'Ach %', 'Change', 'Status']],
    body: report.rows.map((r) => [
      r.category,
      r.parameter,
      formatRowValue(r.targetValue, r.unit),
      formatRowValue(r.previousValue, r.unit),
      formatRowValue(r.currentValue, r.unit),
      r.achievementPct !== null ? `${r.achievementPct}%` : 'N/A',
      r.changeLabel,
      r.status,
    ]),
  });

  const y = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 140;
  doc.setTextColor(20, 36, 58);
  doc.setFontSize(10.5);
  doc.setFont('helvetica', 'bold');
  doc.text('AI Performance Analysis & Operational Recommendations', 14, y + 10);

  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'normal');
  const lines = [
    `Summary: ${report.aiAnalysis.summaryText}`,
    '',
    `Highlights: ${report.aiAnalysis.highlights.slice(0, 3).join(' ')}`,
    `Missed / Attention Targets: ${report.aiAnalysis.missedTargets.join(' ') || 'None'}`,
    `Pending Work Impact: ${report.aiAnalysis.pendingWorkImpact.join(' ')}`,
    `Recommendations: ${report.aiAnalysis.recommendations.join(' ')}`,
  ].join('\n');
  doc.text(doc.splitTextToSize(lines, 182), 14, y + 16);

  const safeName = report.employeeName.replace(/[^a-zA-Z0-9]+/g, '_').toLowerCase();
  doc.save(`iyojana_fortnightly_report_${safeName}_${report.periodStart}.pdf`);
}
