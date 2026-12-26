import type {
  InsuranceAuditLogEntry,
  InsuranceDocumentCategory,
  InsuranceDocumentStatus,
  InsuranceFollowUp,
  InsuranceMasterConfig,
  InsuranceOverviewPayload,
  InsurancePolicyRecord,
  InsuranceProposal,
  InsuranceProposalStatus,
} from '@/src/types/insurance';
import type { Client, TaskItem } from '@/src/types/crm';
import type { InsuranceFieldMappingRow } from '@/src/lib/insuranceFieldMapping';

export type AuthorizedFetchFn = (url: string, init?: RequestInit) => Promise<Response>;

async function parseJsonOrThrow<T>(res: Response): Promise<T> {
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

export interface InsuranceOverviewResponse extends InsuranceOverviewPayload {
  fieldMappings: InsuranceFieldMappingRow[];
}

export async function fetchInsuranceOverview(
  apiFetch: AuthorizedFetchFn
): Promise<InsuranceOverviewResponse> {
  const res = await apiFetch('/api/insurance/overview');
  return parseJsonOrThrow<InsuranceOverviewResponse>(res);
}

export async function fetchInsuranceProposalDetail(
  apiFetch: AuthorizedFetchFn,
  proposalId: string
): Promise<{ proposal: InsuranceProposal; auditLogs: InsuranceAuditLogEntry[] }> {
  const res = await apiFetch(`/api/insurance/proposals/${encodeURIComponent(proposalId)}`);
  return parseJsonOrThrow(res);
}

export async function createInsuranceProposal(
  apiFetch: AuthorizedFetchFn,
  payload: {
    proposal: InsuranceProposal;
    createClientPayload?: Partial<Client> & { fullName?: string; firstName?: string };
  }
): Promise<{ proposal: InsuranceProposal; createdClient: Client | null }> {
  const res = await apiFetch('/api/insurance/proposals', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow(res);
}

export async function updateInsuranceProposal(
  apiFetch: AuthorizedFetchFn,
  proposalId: string,
  payload: { proposal: InsuranceProposal; confirmClientSync?: boolean }
): Promise<{
  proposal: InsuranceProposal;
  auditLogs: InsuranceAuditLogEntry[];
  clientSynced: boolean;
}> {
  const res = await apiFetch(`/api/insurance/proposals/${encodeURIComponent(proposalId)}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow(res);
}

export async function transitionInsuranceProposalStatus(
  apiFetch: AuthorizedFetchFn,
  proposalId: string,
  payload: { toStatus: InsuranceProposalStatus; policyNumber?: string; remarks?: string }
): Promise<{
  proposal: InsuranceProposal;
  auditLogs: InsuranceAuditLogEntry[];
  issuedPolicy: InsurancePolicyRecord | null;
}> {
  const res = await apiFetch(`/api/insurance/proposals/${encodeURIComponent(proposalId)}/status`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow(res);
}

export async function uploadInsuranceDocument(
  apiFetch: AuthorizedFetchFn,
  proposalId: string,
  payload: {
    category: InsuranceDocumentCategory;
    fileName: string;
    mimeType: string;
    fileBase64: string;
    remarks?: string;
  }
): Promise<{
  proposal: InsuranceProposal;
  auditLogs: InsuranceAuditLogEntry[];
}> {
  const res = await apiFetch(`/api/insurance/proposals/${encodeURIComponent(proposalId)}/documents`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow(res);
}

export async function updateInsuranceDocumentStatus(
  apiFetch: AuthorizedFetchFn,
  proposalId: string,
  docId: string,
  payload: { status: InsuranceDocumentStatus; remarks?: string }
): Promise<{
  proposal: InsuranceProposal;
  auditLogs: InsuranceAuditLogEntry[];
}> {
  const res = await apiFetch(
    `/api/insurance/proposals/${encodeURIComponent(proposalId)}/documents/${encodeURIComponent(docId)}`,
    {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }
  );
  return parseJsonOrThrow(res);
}

export async function fetchInsuranceDocumentFile(
  apiFetch: AuthorizedFetchFn,
  proposalId: string,
  docId: string
): Promise<{
  docId: string;
  fileName: string;
  mimeType: string;
  fileSizeBytes: number;
  fileBase64: string;
}> {
  const res = await apiFetch(
    `/api/insurance/proposals/${encodeURIComponent(proposalId)}/documents/${encodeURIComponent(docId)}/file`
  );
  return parseJsonOrThrow(res);
}

export async function createInsuranceFollowUp(
  apiFetch: AuthorizedFetchFn,
  proposalId: string,
  payload: {
    followUpType: InsuranceFollowUp['followUpType'];
    title: string;
    dueDate: string;
    dueTime?: string;
    assignedToId: string;
    priority: 'High' | 'Medium' | 'Low';
    reminderEnabled?: boolean;
    reminderDaysBefore?: number;
    notes?: string;
  }
): Promise<{ followUp: InsuranceFollowUp; syncedTask: TaskItem }> {
  const res = await apiFetch(`/api/insurance/proposals/${encodeURIComponent(proposalId)}/follow-ups`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow(res);
}

export async function updateInsuranceFollowUp(
  apiFetch: AuthorizedFetchFn,
  followUpId: string,
  payload: Partial<Pick<InsuranceFollowUp, 'status' | 'dueDate' | 'notes'>>
): Promise<{ followUp: InsuranceFollowUp }> {
  const res = await apiFetch(`/api/insurance/follow-ups/${encodeURIComponent(followUpId)}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow(res);
}

export async function auditInsurancePdfEvent(
  apiFetch: AuthorizedFetchFn,
  proposalId: string,
  payload: {
    eventType: 'PDF Previewed' | 'PDF Downloaded' | 'PDF Printed';
    format: 'original' | 'professional';
    blankMode: boolean;
  }
): Promise<{ logged: boolean; entry: InsuranceAuditLogEntry }> {
  const res = await apiFetch(`/api/insurance/proposals/${encodeURIComponent(proposalId)}/audit-pdf`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow(res);
}

export async function syncInsuranceProposalToClient(
  apiFetch: AuthorizedFetchFn,
  proposalId: string
): Promise<{ synced: boolean; client: Client }> {
  const res = await apiFetch(`/api/insurance/proposals/${encodeURIComponent(proposalId)}/sync-client`, {
    method: 'POST',
    body: JSON.stringify({ confirm: true }),
  });
  return parseJsonOrThrow(res);
}

export async function updateInsuranceMasterConfig(
  apiFetch: AuthorizedFetchFn,
  config: InsuranceMasterConfig
): Promise<{ config: InsuranceMasterConfig }> {
  const res = await apiFetch('/api/insurance/config', {
    method: 'PUT',
    body: JSON.stringify(config),
  });
  return parseJsonOrThrow(res);
}

export function buildGoogleCalendarUrl(params: {
  title: string;
  dateISO: string;
  details: string;
}): string {
  const ymd = (params.dateISO || '').replace(/-/g, '');
  if (!/^\d{8}$/.test(ymd)) {
    return 'https://calendar.google.com/calendar/render?action=TEMPLATE';
  }
  const start = `${ymd}T093000`;
  const end = `${ymd}T100000`;
  const q = new URLSearchParams({
    action: 'TEMPLATE',
    text: params.title,
    dates: `${start}/${end}`,
    details: params.details,
    ctz: 'Asia/Kolkata',
  });
  return `https://calendar.google.com/calendar/render?${q.toString()}`;
}
