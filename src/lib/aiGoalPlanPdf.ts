import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { AIGoalPlanRecord, Client } from '../types/crm.ts';
import { formatDateIN, formatINR, getTodayISO_IST } from './formatters.ts';

export function downloadAIGoalPlanPdf(params: {
  plan: AIGoalPlanRecord;
  client: Client;
  advisorName: string;
}): void {
  const { plan, client, advisorName } = params;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });

  doc.setFillColor(20, 36, 58);
  doc.rect(0, 0, 210, 32, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(16);
  doc.setFont('helvetica', 'bold');
  doc.text('iYojana Wealth Advisory — Goal Financial Plan', 14, 15);
  doc.setFontSize(9.5);
  doc.setFont('helvetica', 'normal');
  doc.text(
    `Client: ${client.fullName} (${client.id}) | Advisor: ${advisorName} | Generated: ${formatDateIN(getTodayISO_IST())}`,
    14,
    24
  );

  doc.setTextColor(20, 36, 58);
  doc.setFontSize(12);
  doc.setFont('helvetica', 'bold');
  doc.text(`Goal: ${plan.goalName} (${plan.goalTier})`, 14, 42);

  autoTable(doc, {
    startY: 46,
    theme: 'grid',
    headStyles: { fillColor: [18, 168, 157], textColor: 255 },
    styles: { fontSize: 9 },
    head: [['Parameter', 'Value', 'Parameter', 'Value']],
    body: [
      ['Goal Type', plan.goalType, 'Horizon / Target Age', `${plan.durationYears} yrs (Age ${plan.targetAge})`],
      ['Present Cost', formatINR(plan.presentCost), 'Inflation Assumption', `${plan.inflationPct}% p.a.`],
      ['Inflation-Adjusted Target', formatINR(plan.inflationAdjustedTarget), 'Expected Return (Non-Guaranteed)', `${plan.expectedReturnPct}% p.a.`],
      ['Existing Savings + Lumpsum', formatINR(plan.existingSavings + plan.lumpsumAvailable), 'Monthly SIP Capacity', formatINR(plan.monthlyCapacity)],
      ['Projected Total Value', formatINR(plan.projectedTotalValue), 'Required Monthly SIP', formatINR(plan.requiredMonthlySip)],
      ['Funding Completion', `${plan.goalCompletionPct}%`, 'Investment Gap / Shortfall', formatINR(plan.investmentGap)],
    ],
  });

  const yAfterSummary = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 110;
  doc.setFontSize(11);
  doc.setFont('helvetica', 'bold');
  doc.text('Scenario Modeling (Non-Guaranteed Projections)', 14, yAfterSummary + 10);

  autoTable(doc, {
    startY: yAfterSummary + 13,
    theme: 'striped',
    headStyles: { fillColor: [20, 36, 58], textColor: 255 },
    styles: { fontSize: 9 },
    head: [['Scenario', 'Expected Return', 'Projected Corpus', 'Required SIP/mo', 'Surplus / (Shortfall)']],
    body: plan.scenarios.map((s) => [
      s.label,
      `${s.expectedReturnPct}% p.a.`,
      formatINR(s.projectedCorpus),
      formatINR(s.requiredMonthlySip),
      formatINR(s.shortfallOrSurplus, true),
    ]),
  });

  const yAfterScenarios = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 165;
  doc.setFontSize(10.5);
  doc.setFont('helvetica', 'bold');
  doc.text('Advisory Explanation & Educational Fund Categories', 14, yAfterScenarios + 10);
  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');
  const wrapped = doc.splitTextToSize(
    `${plan.aiExplanation}\n\nIllustrative Starting Categories (Educational only, subject to risk profile & advisor approval): ${plan.illustrativeCategories.join(', ')}\n\nAdvisor Approval: ${plan.advisorApproved ? `Approved on ${formatDateIN(plan.advisorApprovedAt)}` : 'Pending Advisor Sign-Off'}`,
    182
  );
  doc.text(wrapped, 14, yAfterScenarios + 16);

  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text(
    'Disclaimer: Projected corpus values and expected returns are illustrative mathematical assumptions and are NOT guaranteed. Mutual fund investments are subject to market risks.',
    14,
    284,
    { maxWidth: 182 }
  );

  doc.save(`iyojana_goal_plan_${client.id}_${plan.id}.pdf`);
}
