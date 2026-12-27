import test from 'node:test';
import assert from 'node:assert/strict';
import * as XLSX from 'xlsx';
import {
  groupPdfSpansIntoLines,
  parsePdfLinesToWorkbook,
} from '../src/lib/pdfImport.ts';
import {
  autoDetectColumnMappings,
  parseWorkbookArrayBuffer,
  validateMappedImportRows,
} from '../src/lib/excelImport.ts';

test('PDF parser converts tabular Client PDF lines into mappable import rows', () => {
  const spans = [
    // Title banner row
    { str: 'iYojana Client List Export', x: 40, y: 780, width: 150 },
    // Header row
    { str: 'Client Name', x: 40, y: 740, width: 65 },
    { str: 'Phone Number', x: 180, y: 740, width: 70 },
    { str: 'Email', x: 300, y: 740, width: 35 },
    { str: 'City', x: 460, y: 740, width: 25 },
    // Row 1
    { str: 'Ramesh Kulkarni', x: 40, y: 710, width: 85 },
    { str: '9876543210', x: 180, y: 710, width: 60 },
    { str: 'ramesh@example.com', x: 300, y: 710, width: 100 },
    { str: 'Pune', x: 460, y: 710, width: 30 },
    // Row 2
    { str: 'Sneha Joshi', x: 40, y: 680, width: 60 },
    { str: '9123456789', x: 180, y: 680, width: 60 },
    { str: 'sneha@example.com', x: 300, y: 680, width: 95 },
    { str: 'Mumbai', x: 460, y: 680, width: 40 },
  ];

  const lines = groupPdfSpansIntoLines(spans);
  const wb = parsePdfLinesToWorkbook('clients.pdf', [lines]);
  assert.equal(wb.sheets.length, 1);
  assert.equal(wb.sheets[0].rows.length, 2);
  assert.equal(wb.sheets[0].skippedTitleBanner, 'iYojana Client List Export');

  const mapping = autoDetectColumnMappings(wb.sheets[0].headers, 'Clients');
  assert.equal(mapping.fullName, 'Client Name');
  assert.equal(mapping.mobile, 'Phone Number');
  assert.equal(mapping.email, 'Email');
  assert.equal(mapping.city, 'City');

  const report = validateMappedImportRows(
    wb.sheets[0].rows,
    mapping,
    'Clients',
    'skip',
    [],
    [],
    [],
    []
  );
  assert.equal(report.rows.length, 2);
  assert.equal(report.errorCount, 0);
  assert.equal(report.validCount, 2);
});

test('PDF parser converts free-form Lead directory lines without headers', () => {
  const wb = parsePdfLinesToWorkbook('leads_list.pdf', [
    [
      ['1. Vikram Deshmukh | 9820012345 | vikram@example.com | ABCDE1234F | 14/08/1988'],
      ['2. Meera Nair 9892011122 meera@example.com'],
    ],
  ]);
  assert.equal(wb.sheets.length, 1);
  assert.equal(wb.sheets[0].rows.length, 2);
  assert.equal(wb.sheets[0].rows[0]['Full Name'], 'Vikram Deshmukh');
  assert.equal(wb.sheets[0].rows[0]['Phone Number'], '9820012345');
  assert.equal(wb.sheets[0].rows[0]['Email'], 'vikram@example.com');
  assert.equal(wb.sheets[0].rows[1]['Full Name'], 'Meera Nair');
  assert.equal(wb.sheets[0].rows[1]['Phone Number'], '9892011122');

  const mapping = autoDetectColumnMappings(wb.sheets[0].headers, 'Leads');
  const report = validateMappedImportRows(
    wb.sheets[0].rows,
    mapping,
    'Leads',
    'skip',
    [],
    [],
    [],
    []
  );
  assert.equal(report.rows.length, 2);
  assert.equal(report.errorCount, 0);
});

test('PDF parser rejects empty/scanned PDF cleanly', () => {
  assert.throws(
    () => parsePdfLinesToWorkbook('scanned.pdf', [[]]),
    /No selectable text found/i
  );
});

test('Excel .xlsx round-trip works for both Clients and Leads', () => {
  // Clients workbook
  const clientWs = XLSX.utils.aoa_to_sheet([
    ['Client Name', 'Mobile', 'Email', 'City', 'Segment'],
    ['Anil Verma', '9811122233', 'anil@example.com', 'Thane', 'HNI'],
  ]);
  const clientWb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(clientWb, clientWs, 'Clients');
  const clientBuf = XLSX.write(clientWb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
  const parsedClients = parseWorkbookArrayBuffer('clients.xlsx', clientBuf);
  assert.equal(parsedClients.sheets[0].rows.length, 1);
  const cMap = autoDetectColumnMappings(parsedClients.sheets[0].headers, 'Clients');
  const cReport = validateMappedImportRows(
    parsedClients.sheets[0].rows,
    cMap,
    'Clients',
    'skip',
    [],
    [],
    [],
    []
  );
  assert.equal(cReport.validCount, 1);
  assert.equal(cReport.errorCount, 0);

  // Leads workbook
  const leadWs = XLSX.utils.aoa_to_sheet([
    ['Lead Name', 'Phone Number', 'Email', 'Lead Source', 'Expected Investment'],
    ['Priya Patwardhan', '9822334455', 'priya@example.com', 'Referral', '500000'],
  ]);
  const leadWb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(leadWb, leadWs, 'Leads');
  const leadBuf = XLSX.write(leadWb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
  const parsedLeads = parseWorkbookArrayBuffer('leads.xlsx', leadBuf);
  assert.equal(parsedLeads.sheets[0].rows.length, 1);
  const lMap = autoDetectColumnMappings(parsedLeads.sheets[0].headers, 'Leads');
  const lReport = validateMappedImportRows(
    parsedLeads.sheets[0].rows,
    lMap,
    'Leads',
    'skip',
    [],
    [],
    [],
    []
  );
  assert.equal(lReport.validCount, 1);
  assert.equal(lReport.errorCount, 0);
});
