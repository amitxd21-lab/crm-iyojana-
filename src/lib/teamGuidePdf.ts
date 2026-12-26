import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { formatDateIN, getTodayISO_IST } from './formatters.ts';

function addSectionHeader(
  doc: jsPDF,
  number: string,
  title: string,
  y: number,
  margin: number,
  width: number
): number {
  doc.setFillColor(240, 253, 251);
  doc.setDrawColor(18, 168, 157);
  doc.roundedRect(margin, y, width, 9.5, 1.5, 1.5, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(20, 36, 58);
  doc.text(`${number}. ${title}`, margin + 4, y + 6.4);
  return y + 14;
}

function addParagraph(
  doc: jsPDF,
  text: string,
  y: number,
  margin: number,
  width: number,
  fontSize = 9.3
): number {
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(fontSize);
  doc.setTextColor(51, 65, 85);
  const lines = doc.splitTextToSize(text, width);
  doc.text(lines, margin, y);
  return y + lines.length * (fontSize * 0.48) + 3.5;
}

function addStepList(
  doc: jsPDF,
  items: string[],
  y: number,
  margin: number,
  width: number
): number {
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.1);
  doc.setTextColor(40, 52, 70);
  let curY = y;
  for (const item of items) {
    const lines = doc.splitTextToSize(item, width - 6);
    doc.setFillColor(18, 168, 157);
    doc.circle(margin + 1.8, curY - 1.2, 0.85, 'F');
    doc.text(lines, margin + 5.5, curY);
    curY += lines.length * 4.5 + 2;
  }
  return curY + 2.5;
}

function ensureSpace(doc: jsPDF, y: number, needed: number): number {
  const pageH = doc.internal.pageSize.getHeight();
  if (y + needed > pageH - 18) {
    doc.addPage();
    return 18;
  }
  return y;
}

export function buildTeamWorkflowGuidePdf(): jsPDF {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 16;
  const contentW = pageW - margin * 2;
  const todayISO = getTodayISO_IST();

  // Clean, easy-to-read cover banner
  doc.setFillColor(20, 36, 58);
  doc.rect(0, 0, pageW, 38, 'F');
  doc.setFillColor(18, 168, 157);
  doc.rect(0, 38, pageW, 2, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(19);
  doc.text('iYojana CRM — Simple Team Guide', margin, 17);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10.5);
  doc.text('Step-by-Step Handbook for Daily Tasks, Calls, SIP Plans & Birthdays', margin, 25.5);

  doc.setFontSize(8.5);
  doc.setTextColor(203, 213, 225);
  doc.text(`Date: ${formatDateIN(todayISO)}   |   Easy Print & Share Guide`, margin, 32.5);

  let y = 47;

  // Quick Welcome
  y = addParagraph(
    doc,
    'Welcome! This short guide explains every step in plain, simple words so anyone on the team can comfortably add enquiries, plan SIPs, track documents, stay on top of daily calls, and never miss a client birthday.',
    y,
    margin,
    contentW
  );

  // Team Roles Table (3 RMs + Amit as Admin)
  y = addSectionHeader(doc, '1', 'Team Accounts & Roles', y, margin, contentW);
  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin },
    head: [['Name', 'Role', 'Google Email']],
    body: [
      ['Supriya Rajan Kubal', 'Relationship Manager (RM)', 'supriyaa@iyojana.com'],
      ['Aditya Hirve', 'Relationship Manager (RM)', 'adityahirve95@gmail.com'],
      ['Devashree Naik', 'Relationship Manager (RM)', 'naikdevashree22@gmail.com'],
      ['Amit Adkar', 'Admin', 'amitadkhar123@gmail.com'],
    ],
    styles: {
      fontSize: 9,
      cellPadding: 3,
      textColor: [20, 36, 58],
      lineColor: [226, 232, 240],
      lineWidth: 0.2,
    },
    headStyles: { fillColor: [20, 36, 58], textColor: [255, 255, 255], fontStyle: 'bold', fontSize: 9.2 },
    alternateRowStyles: { fillColor: [248, 250, 252] },
  });

  y = ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || y + 36) + 4;
  y = addParagraph(
    doc,
    'Privacy Note: Each person signs in with their own password and their own Google email. Nobody else can read your personal emails or private calendar.',
    y,
    margin,
    contentW,
    8.7
  );

  // Section 2: Quick Journey Overview
  y = ensureSpace(doc, y, 56);
  y = addSectionHeader(doc, '2', 'The Whole Process in 6 Simple Steps', y, margin, contentW);

  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin },
    head: [['Step', 'Menu Option', 'What You Do']],
    body: [
      ['1', 'Leads -> Add Lead', 'Save name, mobile number, and what the person wants.'],
      ['2', 'Open Lead -> Discovery', 'Pick a meeting date & time. Tick Completed after the call or visit.'],
      ['3', 'Propose SIP button', 'Choose Safe, Balanced, or Growth risk. Enter monthly amount & years. Save & download the neat PDF.'],
      ['4', 'Open Lead -> KYC Checklist', 'Tick each document received (even if only 1 or 2). It shows what is still pending.'],
      ['5', 'Open Lead -> Convert', 'Once ready, move the person to Client Master. All notes, docs, and SIP plans move together.'],
      ['6', 'Settings -> Sync Birthdays', 'Add your clients’ birthdays to your Google Calendar so Google sends you email & phone alerts every year.'],
    ],
    styles: {
      fontSize: 8.8,
      cellPadding: 2.8,
      textColor: [20, 36, 58],
      lineColor: [226, 232, 240],
      lineWidth: 0.2,
    },
    headStyles: { fillColor: [18, 168, 157], textColor: [255, 255, 255], fontStyle: 'bold', fontSize: 9 },
    columnStyles: {
      0: { cellWidth: 12, halign: 'center', fontStyle: 'bold' },
      1: { cellWidth: 50, fontStyle: 'bold' },
    },
    alternateRowStyles: { fillColor: [248, 250, 252] },
  });

  y = ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || y + 52) + 8;

  // Section 3: Daily Routine (Made very easy to scan!)
  y = ensureSpace(doc, y, 52);
  y = addSectionHeader(doc, '3', 'Easy Daily Routine (Start to Finish)', y, margin, contentW);
  y = addStepList(
    doc,
    [
      'Morning: Open the Tasks page to see who to call or follow up with today.',
      'Check Email: Any birthday reminders you synced will arrive right in your own Gmail inbox and phone notification.',
      'Calling a Client: Open the Lead or Client and click Call, WhatsApp, or Email directly — no need to type numbers again.',
      'After Every Call: Write one short line in Notes (for example: "Asked to call on Monday" or "Sent SIP PDF") and tick any task you finished.',
      'End of Day: Update the follow-up date for anyone who asked to speak later.',
    ],
    y,
    margin,
    contentW
  );

  // Section 4: Simple SIP Planner & Risk Appetite
  y = ensureSpace(doc, y, 58);
  y = addSectionHeader(doc, '4', 'Making a Simple SIP Plan & Clean PDF', y, margin, contentW);
  y = addStepList(
    doc,
    [
      'Click "Propose SIP" directly on any Lead row (or open SIP Planner from the left menu).',
      'Pick the person’s Risk Comfort: Conservative (Safe), Moderate (Balanced), or Aggressive (Growth). If you are unsure, click "Run 6-Question Risk Check" to calculate it step by step.',
      'Enter only the 4 simple numbers: Monthly SIP Amount, Years, One-Time Amount (if any), and Yearly Increase %.',
      'Look at the 3 boxes: Lower Estimate, Expected Middle, and Higher Estimate. Always share that these are examples only, not guaranteed returns.',
      'Click "Save on Lead" (or Save Proposal for a Client) and click "Download Clean PDF" to share a neat, tidy sheet with no extra clutter.',
    ],
    y,
    margin,
    contentW
  );

  // Section 5: KYC Document Checklist
  y = ensureSpace(doc, y, 52);
  y = addSectionHeader(doc, '5', 'Tracking Documents (Even When Partial)', y, margin, contentW);
  y = addStepList(
    doc,
    [
      'Open the Lead and look at the KYC Document Checklist (6 items: PAN Card, Aadhaar Card, Bank Statement / Cancelled Cheque, Passport Photo, Nominee Details, FATCA / CKYC).',
      'If a person gives only PAN and Bank Statement, simply tick those 2 boxes.',
      'The screen automatically shows "Partially Complete (2/6)" and lists the 4 items still pending so you never forget what to ask for next.',
      'When all 6 documents arrive, click "Select All". Everything transfers automatically when you convert the Lead into a Client.',
    ],
    y,
    margin,
    contentW
  );

  // Section 6: How to Connect Your Gmail & Google Calendar
  y = ensureSpace(doc, y, 76);
  y = addSectionHeader(doc, '6', 'How to Connect Your Gmail & Google Calendar', y, margin, contentW);
  y = addParagraph(
    doc,
    'Follow these 4 easy steps once on your computer so you can send emails, see upcoming meetings, and receive yearly birthday alerts right in your Gmail and phone:',
    y,
    margin,
    contentW
  );
  y = addStepList(
    doc,
    [
      'Step 1: Open Settings from the left menu and scroll to "Google Accounts (Gmail & Google Calendar)".',
      'Step 2: Find your own name in the list and click the white "Sign in with Google" button on your row.',
      'Step 3: A small Google window will pop up. Choose your registered email address (the exact email shown on your row) and click "Allow" to permit Gmail and Calendar.',
      'Step 4: Once your row turns green ("Connected"), click the teal "Sync My Birthdays" button. All your clients who have a Date of Birth saved will be added to your Google Calendar automatically.',
      'Good to Know: Clicking "Sync My Birthdays" again is completely safe — it never creates duplicate reminders. If Google asks you to sign in again later, simply repeat Step 2.',
    ],
    y,
    margin,
    contentW
  );

  // Section 7: How Birthday Alerts Work
  y = ensureSpace(doc, y, 50);
  y = addSectionHeader(doc, '7', 'How Birthday Reminders Reach You', y, margin, contentW);
  y = addStepList(
    doc,
    [
      'Save the client’s Date of Birth on their profile and make sure their RM is assigned.',
      'After you click "Sync My Birthdays" once, each birthday is saved as a yearly repeating date on your Google Calendar.',
      'Google automatically sends an email alert the day before and on the birthday morning, plus a reminder popup on your phone — even if the CRM is closed.',
      'On the birthday morning, open the client in the CRM, go to Communications, choose the Birthday Greeting message, and click WhatsApp or Send via Gmail.',
    ],
    y,
    margin,
    contentW
  );

  // Clean Page Footer
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p += 1) {
    doc.setPage(p);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.setTextColor(120, 132, 148);
    doc.text('iYojana CRM — Simple Team Guide', margin, pageH - 8.5);
    doc.text(`Page ${p} of ${totalPages}`, pageW - margin, pageH - 8.5, { align: 'right' });
  }

  return doc;
}

export function downloadTeamWorkflowGuidePdf(): void {
  const doc = buildTeamWorkflowGuidePdf();
  doc.save(`iYojana_CRM_Simple_Team_Guide_${getTodayISO_IST()}.pdf`);
}
