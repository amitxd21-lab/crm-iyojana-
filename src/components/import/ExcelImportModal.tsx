import React, { useEffect, useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FileText,
  History,
  RotateCcw,
  Upload,
} from 'lucide-react';
import { toast } from 'sonner';
import { useCRM } from '@/src/context/CRMContext';
import type { ImportDuplicatePolicy, ImportTargetModule } from '@/src/types/crm';
import {
  Button,
  FieldLabel,
  ModalDialog,
  NativeSelect,
  SemanticStatus,
} from '@/src/components/ui/primitives';
import {
  autoDetectColumnMappings,
  buildImportEntitiesFromValidation,
  MODULE_FIELD_SPECS,
  parseWorkbookArrayBuffer,
  type ParsedWorkbookResult,
  validateMappedImportRows,
} from '@/src/lib/excelImport';
import { parsePdfArrayBuffer } from '@/src/lib/pdfImport';
import { exportToCSV, formatDateIN, getTodayISO_IST } from '@/src/lib/formatters';
import { cn } from '@/src/lib/utils';

export function ExcelImportModal({
  open,
  onOpenChange,
  defaultModule = 'Clients',
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultModule?: ImportTargetModule;
}) {
  const {
    state,
    activeActor,
    getEmployeeName,
    executeDataImport,
    rollbackImportBatch,
  } = useCRM();

  const [tab, setTab] = useState<'wizard' | 'history'>('wizard');
  const [targetModule, setTargetModule] = useState<ImportTargetModule>(defaultModule);
  const [workbook, setWorkbook] = useState<ParsedWorkbookResult | null>(null);
  const [selectedSheetName, setSelectedSheetName] = useState('');
  const [columnMapping, setColumnMapping] = useState<Record<string, string>>({});
  const [duplicatePolicy, setDuplicatePolicy] = useState<ImportDuplicatePolicy>('skip');
  const [submitting, setSubmitting] = useState(false);
  const [parsingFile, setParsingFile] = useState(false);

  useEffect(() => {
    if (open) {
      setTargetModule(defaultModule);
      setTab('wizard');
    }
  }, [open, defaultModule]);

  const canImport = activeActor.accessRole !== 'Reviewer';
  const canRollback = activeActor.accessRole === 'Admin' || activeActor.accessRole === 'Manager';

  const activeSheet = useMemo(() => {
    if (!workbook || workbook.sheets.length === 0) return null;
    return workbook.sheets.find((s) => s.name === selectedSheetName) || workbook.sheets[0];
  }, [workbook, selectedSheetName]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const isPdf =
      file.name.toLowerCase().endsWith('.pdf') || file.type === 'application/pdf';
    setParsingFile(true);
    try {
      const buf = await file.arrayBuffer();
      const parsed = isPdf
        ? await parsePdfArrayBuffer(file.name, buf)
        : parseWorkbookArrayBuffer(file.name, buf);
      if (parsed.sheets.length === 0) {
        toast.error('No readable worksheets or tables found in this file.');
        return;
      }
      setWorkbook(parsed);
      const firstSheet = parsed.sheets[0];
      setSelectedSheetName(firstSheet.name);
      setColumnMapping(autoDetectColumnMappings(firstSheet.headers, targetModule));
      toast.success(
        `Parsed ${isPdf ? 'PDF' : 'file'} "${file.name}" (${firstSheet.rows.length} row${firstSheet.rows.length === 1 ? '' : 's'} detected).`
      );
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : 'Failed to parse file. Please upload a valid .pdf, .csv, .xls, or .xlsx file.'
      );
    } finally {
      setParsingFile(false);
      e.target.value = '';
    }
  };

  const handleModuleChange = (nextMod: ImportTargetModule) => {
    setTargetModule(nextMod);
    if (activeSheet) {
      setColumnMapping(autoDetectColumnMappings(activeSheet.headers, nextMod));
    }
  };

  const handleSheetChange = (sheetName: string) => {
    setSelectedSheetName(sheetName);
    const found = workbook?.sheets.find((s) => s.name === sheetName);
    if (found) {
      setColumnMapping(autoDetectColumnMappings(found.headers, targetModule));
    }
  };

  const validationReport = useMemo(() => {
    if (!activeSheet) return null;
    return validateMappedImportRows(
      activeSheet.rows,
      columnMapping,
      targetModule,
      duplicatePolicy,
      state.clients,
      state.investments,
      state.leads,
      state.contacts || []
    );
  }, [activeSheet, columnMapping, targetModule, duplicatePolicy, state.clients, state.investments, state.leads, state.contacts]);

  const requiredSpecs = MODULE_FIELD_SPECS[targetModule].filter((f) => f.required);
  const missingRequiredMappings = requiredSpecs.filter((f) => !columnMapping[f.key]);

  const handleDownloadValidationCSV = () => {
    if (!validationReport) return;
    exportToCSV(
      `iyojana_import_validation_${targetModule.toLowerCase()}_${getTodayISO_IST()}.csv`,
      validationReport.rows.map((r) => ({
        rowNumber: r.rowNumber,
        status: r.status.toUpperCase(),
        action: r.actionToTake.toUpperCase(),
        duplicateOf: r.duplicateOfId ? `${r.duplicateOfId} (${r.duplicateMatchBy})` : 'No',
        issues: r.messages.join(' | ') || 'Clean',
      })),
      [
        { key: 'rowNumber', label: 'Row #' },
        { key: 'status', label: 'Validation Status' },
        { key: 'action', label: 'Planned Action' },
        { key: 'duplicateOf', label: 'Duplicate Match' },
        { key: 'issues', label: 'Findings & Warnings' },
      ]
    );
    toast.success('Downloaded validation report CSV.');
  };

  const handleExecuteImport = async () => {
    if (!canImport) {
      toast.error('Reviewers cannot execute data imports.');
      return;
    }
    if (!workbook || !activeSheet || !validationReport) return;
    if (missingRequiredMappings.length > 0) {
      toast.error(`Map required fields first: ${missingRequiredMappings.map((m) => m.label).join(', ')}`);
      return;
    }

    const built = buildImportEntitiesFromValidation(
      validationReport,
      activeActor.employeeId,
      state.clients,
      state.investments,
      state.leads,
      state.contacts || []
    );

    const totalCommits =
      built.clientsToUpsert.length +
      built.investmentsToUpsert.length +
      built.leadsToUpsert.length +
      built.contactsToUpsert.length;
    if (totalCommits === 0) {
      toast.warning('No valid or non-skipped rows available to import.');
      return;
    }

    setSubmitting(true);
    try {
      const validationIssues = validationReport.rows
        .filter((r) => r.messages.length > 0)
        .slice(0, 150)
        .map((r) => ({
          rowNumber: r.rowNumber,
          severity: (r.status === 'error' ? 'error' : 'warning') as 'error' | 'warning',
          field: targetModule,
          message: r.messages.join(' | '),
        }));

      const batch = await executeDataImport({
        targetModule,
        fileName: workbook.fileName,
        sheetName: activeSheet.name,
        duplicatePolicy,
        totalRows: validationReport.rows.length,
        validRows: validationReport.validCount,
        warningRows: validationReport.warningCount,
        errorRows: validationReport.errorCount,
        skippedRows: built.skippedCount,
        validationIssues,
        clients: built.clientsToUpsert,
        investments: built.investmentsToUpsert,
        leads: built.leadsToUpsert,
        contacts: built.contactsToUpsert,
      });

      toast.success(
        `Batch ${batch.id}: ${batch.insertedIds.length} inserted, ${batch.updatedIds.length} updated, ${batch.skippedRows} skipped.`
      );
      setTab('history');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to execute import.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRollback = async (batchId: string) => {
    if (!canRollback) {
      toast.error('Only Admin or Manager roles can roll back import batches.');
      return;
    }
    try {
      await rollbackImportBatch(batchId);
      toast.success(`Rolled back import batch ${batchId}.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Rollback failed.');
    }
  };

  return (
    <ModalDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Import Center (PDF / Excel / CSV)"
      description="Upload a .pdf client/lead list or .xlsx, .xls, .csv workbook with automatic column matching, duplicate checks, and undo history."
      maxWidth="max-w-4xl"
      footer={
        tab === 'wizard' ? (
          <>
            {validationReport && (
              <Button variant="outline" size="sm" onClick={handleDownloadValidationCSV}>
                <Download className="w-3.5 h-3.5" />
                Validation CSV
              </Button>
            )}
            <Button variant="ghost" size="sm" onClick={() => onOpenChange(false)}>
              Close
            </Button>
            <Button
              variant="accent"
              size="sm"
              disabled={!workbook || !canImport || submitting || missingRequiredMappings.length > 0}
              onClick={handleExecuteImport}
            >
              <Upload className="w-3.5 h-3.5" />
              {submitting ? 'Importing...' : 'Execute Transactional Import'}
            </Button>
          </>
        ) : (
          <Button variant="ghost" size="sm" onClick={() => onOpenChange(false)}>
            Close
          </Button>
        )
      }
    >
      <div className="space-y-4">
        {/* Top Mode Tabs */}
        <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100 dark:border-slate-800">
          <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#0F1929] border border-slate-200/70 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setTab('wizard')}
              className={cn(
                'px-3 py-1 rounded-md text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer',
                tab === 'wizard'
                  ? 'bg-white dark:bg-[#1A2B44] text-[#14243A] dark:text-white shadow-xs'
                  : 'text-slate-500'
              )}
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              Upload &amp; Map Sheet
            </button>
            <button
              type="button"
              onClick={() => setTab('history')}
              className={cn(
                'px-3 py-1 rounded-md text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer',
                tab === 'history'
                  ? 'bg-white dark:bg-[#1A2B44] text-[#14243A] dark:text-white shadow-xs'
                  : 'text-slate-500'
              )}
            >
              <History className="w-3.5 h-3.5" />
              Import History ({(state.importBatches || []).length})
            </button>
          </div>
          {!canImport && (
            <SemanticStatus label={`Read-only for ${activeActor.accessRole}`} tone="amber" />
          )}
        </div>

        {tab === 'wizard' ? (
          <div className="space-y-4">
            {/* Step 1: File & Target Module */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0F1929]">
              <div>
                <FieldLabel required>Target CRM Module</FieldLabel>
                <NativeSelect
                  value={targetModule}
                  onChange={(e) => handleModuleChange(e.target.value as ImportTargetModule)}
                >
                  <option value="Clients">Client Master</option>
                  <option value="Investments">Investment Master (Policies / Holdings)</option>
                  <option value="Leads">Lead Master / Cohorts</option>
                  <option value="Contacts">Smart Contacts / Visiting Cards</option>
                </NativeSelect>
              </div>
              <div>
                <FieldLabel required>Upload File (.pdf / .xlsx / .xls / .csv)</FieldLabel>
                <label className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#121E31] text-xs font-medium flex items-center justify-between cursor-pointer hover:border-[#12A89D]">
                  <span className="truncate text-slate-600 dark:text-slate-300 inline-flex items-center gap-1.5">
                    {parsingFile ? (
                      'Reading file...'
                    ) : workbook ? (
                      <>
                        {workbook.fileName.toLowerCase().endsWith('.pdf') ? (
                          <FileText className="w-3.5 h-3.5 text-[#DC2626] shrink-0" />
                        ) : (
                          <FileSpreadsheet className="w-3.5 h-3.5 text-[#16A34A] shrink-0" />
                        )}
                        <span className="truncate">{workbook.fileName}</span>
                      </>
                    ) : (
                      'Choose PDF, Excel or CSV...'
                    )}
                  </span>
                  <Upload className="w-3.5 h-3.5 text-[#12A89D] shrink-0" />
                  <input
                    type="file"
                    accept=".pdf,.csv,.xls,.xlsx,application/pdf,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,text/csv"
                    onChange={handleFileChange}
                    disabled={parsingFile}
                    className="hidden"
                  />
                </label>
              </div>
              <div>
                <FieldLabel>Duplicate Policy</FieldLabel>
                <NativeSelect
                  value={duplicatePolicy}
                  onChange={(e) => setDuplicatePolicy(e.target.value as ImportDuplicatePolicy)}
                >
                  <option value="skip">Skip existing duplicates</option>
                  <option value="update">Update existing matched records</option>
                  <option value="create">Create new separate record</option>
                </NativeSelect>
              </div>
            </div>

            {/* Compact Preset & Sample Template Strip */}
            <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-[#121E31] text-[11px]">
              <div className="flex flex-wrap items-center gap-1.5 text-slate-500">
                <span className="font-semibold text-[#14243A] dark:text-slate-200">Quick Presets:</span>
                {(['Clients', 'Investments', 'Leads', 'Contacts'] as ImportTargetModule[]).map((mod) => (
                  <button
                    key={mod}
                    type="button"
                    onClick={() => handleModuleChange(mod)}
                    className={cn(
                      'px-2 py-0.5 rounded border transition cursor-pointer',
                      targetModule === mod
                        ? 'border-[#12A89D] bg-[#12A89D]/10 text-[#12A89D] font-semibold'
                        : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                    )}
                  >
                    {mod === 'Investments' ? 'MF / Insurance Folios' : mod}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => {
                    const specs = MODULE_FIELD_SPECS[targetModule];
                    const headerRow = specs.map((f) => f.label);
                    const sampleRow = specs.map((f) => (f.required ? `Sample ${f.label}` : ''));
                    const ws = XLSX.utils.aoa_to_sheet([headerRow, sampleRow]);
                    const wb = XLSX.utils.book_new();
                    XLSX.utils.book_append_sheet(wb, ws, targetModule);
                    XLSX.writeFile(wb, `iyojana_${targetModule.toLowerCase()}_template.xlsx`);
                    toast.success(`Downloaded ${targetModule} Excel template.`);
                  }}
                  className="inline-flex items-center gap-1 text-[#12A89D] font-medium hover:underline cursor-pointer"
                >
                  <FileSpreadsheet className="w-3 h-3" />
                  Excel Template
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const specs = MODULE_FIELD_SPECS[targetModule];
                    exportToCSV(
                      `iyojana_${targetModule.toLowerCase()}_template.csv`,
                      [Object.fromEntries(specs.map((f) => [f.key, f.required ? `Sample ${f.label}` : '']))],
                      specs.map((f) => ({ key: f.key, label: f.label }))
                    );
                    toast.success(`Downloaded ${targetModule} CSV template.`);
                  }}
                  className="inline-flex items-center gap-1 text-slate-500 hover:text-[#12A89D] font-medium hover:underline cursor-pointer"
                >
                  <Download className="w-3 h-3" />
                  CSV Template
                </button>
              </div>
            </div>

            {workbook && activeSheet && (
              <>
                {/* Sheet selector & Title Banner info */}
                <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div className="flex items-center gap-2">
                    <span className="text-slate-500">Worksheet:</span>
                    <NativeSelect
                      value={activeSheet.name}
                      onChange={(e) => handleSheetChange(e.target.value)}
                      className="h-8 w-52 text-xs"
                    >
                      {workbook.sheets.map((s) => (
                        <option key={s.name} value={s.name}>
                          {s.name} ({s.rows.length} rows)
                        </option>
                      ))}
                    </NativeSelect>
                  </div>
                  {activeSheet.skippedTitleBanner && (
                    <span className="text-[11px] text-slate-500">
                      Detected header row #{activeSheet.headerRowIndex + 1} (banner ignored: &ldquo;
                      {activeSheet.skippedTitleBanner}&rdquo;)
                    </span>
                  )}
                </div>

                {/* Step 2: Column Mapping */}
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-semibold text-[#14243A] dark:text-white">
                      Column Mapping ({targetModule})
                    </h3>
                    {missingRequiredMappings.length > 0 && (
                      <span className="text-[11px] text-[#DC2626] font-medium">
                        Missing required: {missingRequiredMappings.map((m) => m.label).join(', ')}
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                    {MODULE_FIELD_SPECS[targetModule].map((spec) => (
                      <div key={spec.key} className="text-xs">
                        <label className="block text-[11px] text-slate-500 mb-1">
                          {spec.label}
                          {spec.required && <span className="text-[#DC2626] ml-0.5">*</span>}
                        </label>
                        <NativeSelect
                          value={columnMapping[spec.key] || ''}
                          onChange={(e) =>
                            setColumnMapping((prev) => ({ ...prev, [spec.key]: e.target.value }))
                          }
                          className="h-8 text-xs"
                        >
                          <option value="">-- Unmapped --</option>
                          {activeSheet.headers.map((h) => (
                            <option key={h} value={h}>
                              {h}
                            </option>
                          ))}
                        </NativeSelect>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Step 3: Validation Summary & Preview */}
                {validationReport && (
                  <div className="space-y-2.5">
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                      <div className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800">
                        <div className="text-[11px] text-slate-500">Clean Valid</div>
                        <div className="font-mono-num font-bold text-[#16A34A] text-sm">
                          {validationReport.validCount}
                        </div>
                      </div>
                      <div className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800">
                        <div className="text-[11px] text-slate-500">Warnings</div>
                        <div className="font-mono-num font-bold text-[#D97706] text-sm">
                          {validationReport.warningCount}
                        </div>
                      </div>
                      <div className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800">
                        <div className="text-[11px] text-slate-500">Errors (Blocked)</div>
                        <div className="font-mono-num font-bold text-[#DC2626] text-sm">
                          {validationReport.errorCount}
                        </div>
                      </div>
                      <div className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800">
                        <div className="text-[11px] text-slate-500">Duplicates Found</div>
                        <div className="font-mono-num font-bold text-[#14243A] dark:text-white text-sm">
                          {validationReport.duplicateCount}
                        </div>
                      </div>
                    </div>

                    <div className="rounded-lg border border-slate-200 dark:border-slate-800 overflow-x-auto max-h-60">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead className="bg-slate-50 dark:bg-[#0F1929] sticky top-0">
                          <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] text-slate-500">
                            <th className="py-2 px-2.5">#</th>
                            <th className="py-2 px-2.5">Status</th>
                            <th className="py-2 px-2.5">Primary Record</th>
                            <th className="py-2 px-2.5">Action</th>
                            <th className="py-2 px-2.5">Validation Notes</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {validationReport.rows.slice(0, 50).map((row) => (
                            <tr key={row.rowNumber}>
                              <td className="py-2 px-2.5 font-mono-num text-slate-500">{row.rowNumber}</td>
                              <td className="py-2 px-2.5">
                                {row.status === 'valid' ? (
                                  <span className="inline-flex items-center gap-1 text-[#16A34A] font-medium">
                                    <CheckCircle2 className="w-3.5 h-3.5" /> Valid
                                  </span>
                                ) : row.status === 'warning' ? (
                                  <span className="inline-flex items-center gap-1 text-[#D97706] font-medium">
                                    <AlertTriangle className="w-3.5 h-3.5" /> Warning
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1 text-[#DC2626] font-medium">
                                    <AlertTriangle className="w-3.5 h-3.5" /> Error
                                  </span>
                                )}
                              </td>
                              <td className="py-2 px-2.5 font-medium text-[#14243A] dark:text-white">
                                {row.mapped.fullName || row.mapped.clientName || '—'}
                                {row.mapped.folioOrPolicyNo ? ` · ${row.mapped.folioOrPolicyNo}` : ''}
                              </td>
                              <td className="py-2 px-2.5 font-mono-num uppercase text-[11px]">
                                {row.actionToTake}
                              </td>
                              <td className="py-2 px-2.5 text-[11px] text-slate-500">
                                {row.duplicateOfId
                                  ? `Matched ${row.duplicateOfId} (${row.duplicateMatchBy}). `
                                  : ''}
                                {row.messages.join(' · ') || 'Clean'}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        ) : (
          <div className="space-y-3">
            {(state.importBatches || []).length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-500 border border-dashed border-slate-200 dark:border-slate-800 rounded-lg">
                No Excel/CSV import batches have been committed yet.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800 rounded-lg border border-slate-200 dark:border-slate-800">
                {(state.importBatches || []).map((batch) => (
                  <div
                    key={batch.id}
                    className="p-3 flex flex-wrap items-center justify-between gap-3 text-xs"
                  >
                    <div className="space-y-0.5">
                      <div className="font-semibold text-[#14243A] dark:text-white flex items-center gap-2">
                        <span>{batch.fileName}</span>
                        <span className="font-mono-num text-[11px] text-slate-400">({batch.id})</span>
                        <SemanticStatus
                          label={batch.rolledBackAt ? 'Rolled Back' : 'Committed'}
                          tone={batch.rolledBackAt ? 'neutral' : 'green'}
                        />
                      </div>
                      <div className="text-[11px] text-slate-500 font-mono-num">
                        {batch.targetModule} · Sheet: {batch.sheetName} · +{batch.insertedIds.length} inserted ·{' '}
                        {batch.updatedIds.length} updated · {batch.skippedRows} skipped · By{' '}
                        {getEmployeeName(batch.importedById)} on {formatDateIN(batch.importedAt.slice(0, 10))}
                      </div>
                    </div>
                    {!batch.rolledBackAt && (
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={!canRollback}
                        onClick={() => handleRollback(batch.id)}
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        Rollback
                      </Button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </ModalDialog>
  );
}
