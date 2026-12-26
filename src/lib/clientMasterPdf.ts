import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { formatDateIN, getTodayISO_IST } from './formatters.ts';

function pdfINR(amount: number | null | undefined, showSign = false): string {
  if (amount === null || amount === undefined || !Number.isFinite(amount)) return 'N/A';
  const abs = Math.abs(Math.round(amount)).toLocaleString('en-IN');
  if (amount < 0) return `-INR ${abs}`;
  if (showSign && amount > 0) return `+INR ${abs}`;
  return `INR ${abs}`;
}

export interface ClientReportPdfOptions {
  title: string;
  subtitle: string;
  generatedBy: string;
  summaryPairs: { label: string; value: string }[];
  headers: string[];
  rows: string[][];
  filename: string;
  orientation?: 'landscape' | 'portrait';
}

export function buildClientMasterReportPdf(options: ClientReportPdfOptions): jsPDF {
  const doc = new jsPDF({
    orientation: options.orientation || 'landscape',
    unit: 'mm',
    format: 'a4',
  });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 12;
  const todayStr = formatDateIN(getTodayISO_IST());

  // Header Banner
  doc.setFillColor(20, 36, 58); // #14243A
  doc.rect(0, 0, pageWidth, 22, 'F');
  doc.setFillColor(18, 168, 157); // #12A89D
  doc.rect(0, 22, pageWidth, 1.5, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text(`iYojana CRM — ${options.title}`, margin, 10.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(options.subtitle, margin, 16.8);
  doc.text(`Date: ${todayStr} IST | Prepared by: ${options.generatedBy}`, pageWidth - margin, 10.5, {
    align: 'right',
  });

  // Summary KPI Strip
  let y = 28;
  if (options.summaryPairs.length > 0) {
    const colW = (pageWidth - margin * 2) / Math.min(options.summaryPairs.length, 6);
    options.summaryPairs.slice(0, 6).forEach((pair, idx) => {
      const x = margin + idx * colW;
      doc.setFillColor(244, 247, 251);
      doc.setDrawColor(215, 223, 234);
      doc.rect(x, y, colW - 2, 13, 'FD');
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7);
      doc.setTextColor(100, 116, 139);
      doc.text(pair.label, x + 2.5, y + 4.5);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(20, 36, 58);
      doc.text(pair.value.slice(0, 28), x + 2.5, y + 10.2);
    });
    y += 17;
  }

  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin, bottom: 14 },
    head: [options.headers],
    body: options.rows,
    styles: {
      fontSize: 7.2,
      cellPadding: 2.2,
      textColor: [30, 41, 59],
      lineColor: [226, 232, 240],
      lineWidth: 0.15,
    },
    headStyles: {
      fillColor: [20, 36, 58],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
  });

  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p += 1) {
    doc.setPage(p);
    doc.setDrawColor(226, 232, 240);
    doc.line(margin, pageHeight - 10, pageWidth - margin, pageHeight - 10);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `iYojana CRM Client Master Report | Confidential Advisory Record | Generated ${todayStr} IST`,
      margin,
      pageHeight - 5.5
    );
    doc.text(`Page ${p} of ${totalPages}`, pageWidth - margin, pageHeight - 5.5, { align: 'right' });
  }

  return doc;
}

export function downloadClientMasterReportPdf(options: ClientReportPdfOptions): void {
  const doc = buildClientMasterReportPdf(options);
  doc.save(options.filename);
}

export { pdfINR };
