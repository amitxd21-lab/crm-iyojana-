import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { CRMState } from '@/src/types/crm';
import {
  getFirebaseAuthInstance,
  getFirestoreInstance,
  handleFirestoreError,
  OperationType,
} from '@/src/lib/firebaseClient';

const BACKUPS_COLLECTION = 'crmBackups';
const CHUNKS_SUBCOLLECTION = 'chunks';

// Defensive payload limits kept strictly below Firestore & security rule caps.
const MAX_RECORDS_PER_CHUNK = 120;
const MAX_CHUNK_BYTES = 550_000;
const MAX_TOTAL_CHUNKS = 500;
const MAX_LABEL_LENGTH = 100;
const MAX_NOTE_LENGTH = 400;

const ARRAY_SECTIONS = [
  'leads',
  'clients',
  'goals',
  'products',
  'investments',
  'revenues',
  'businessGoals',
  'employees',
  'tasks',
  'reviews',
  'businessRules',
  'importBatches',
  'contacts',
  'partners',
  'partnerOnboardings',
  'approvedBaskets',
  'docTemplates',
  'aiAuditLogs',
  'aiGoalPlans',
  'meetings',
  'rescheduleRequests',
  'communicationLogs',
  'employeeTargets',
  'fortnightlyReports',
  'googleAccounts',
  'googleEventLinks',
  'riskAssessments',
  'sipProposals',
] as const;

type ArraySectionKey = (typeof ARRAY_SECTIONS)[number];

export interface CloudBackupSummary {
  id: string;
  ownerUid: string;
  ownerEmail: string;
  label: string;
  note: string;
  schemaVersion: number;
  status: 'uploading' | 'ready' | 'archived';
  chunkCount: number;
  clientCount: number;
  leadCount: number;
  investmentCount: number;
  productCount: number;
  partnerCount: number;
  approxBytes: number;
  createdAtMs: number;
  updatedAtMs: number;
}

interface PreparedChunk {
  chunkId: string;
  section: string;
  chunkIndex: number;
  records: Record<string, unknown>[];
  payloadMap: Record<string, unknown>;
  approxBytes: number;
}

/**
 * Recursively strips `undefined` and non-finite numbers so native Maps/Lists
 * remain valid Firestore values (never using JSON.stringify for storage).
 */
function sanitizeValue(value: unknown): unknown {
  if (value === undefined) return undefined;
  if (value === null) return null;
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null;
  }
  if (typeof value === 'boolean' || typeof value === 'string') {
    return value;
  }
  if (value instanceof Date) {
    return value.toISOString();
  }
  if (Array.isArray(value)) {
    return value
      .map((item) => sanitizeValue(item))
      .filter((item) => item !== undefined);
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (!k) continue;
      const cleaned = sanitizeValue(v);
      if (cleaned !== undefined) {
        out[k] = cleaned;
      }
    }
    return out;
  }
  return String(value);
}

function estimateUtf8Bytes(value: unknown): number {
  try {
    const encoded = new TextEncoder().encode(JSON.stringify(value));
    return encoded.byteLength;
  } catch {
    return 1024;
  }
}

function generateBackupId(): string {
  const stamp = new Date()
    .toISOString()
    .replace(/[-:.TZ]/g, '')
    .slice(0, 14);
  const rand = Math.random().toString(36).slice(2, 8);
  return `bkp_${stamp}_${rand}`;
}

function timestampToMs(val: unknown): number {
  if (val instanceof Timestamp) {
    return val.toMillis();
  }
  if (val && typeof (val as { toMillis?: () => number }).toMillis === 'function') {
    return (val as { toMillis: () => number }).toMillis();
  }
  if (typeof val === 'number' && Number.isFinite(val)) {
    return val;
  }
  return 0;
}

function prepareBackupChunks(state: CRMState): {
  chunks: PreparedChunk[];
  totalBytes: number;
} {
  const chunks: PreparedChunk[] = [];
  let totalBytes = 0;

  // Singleton settings map chunk
  const sanitizedSettings =
    (sanitizeValue(state.settings || {}) as Record<string, unknown>) || {};
  const settingsBytes = estimateUtf8Bytes(sanitizedSettings);
  if (settingsBytes > MAX_CHUNK_BYTES) {
    throw new Error('Organization settings payload exceeds safe Firestore document size.');
  }
  chunks.push({
    chunkId: 'settings_000',
    section: 'settings',
    chunkIndex: 0,
    records: [],
    payloadMap: sanitizedSettings,
    approxBytes: settingsBytes,
  });
  totalBytes += settingsBytes;

  // Array sections split safely by record count and UTF-8 byte budget
  for (const section of ARRAY_SECTIONS) {
    const rawList = state[section as keyof CRMState];
    if (!Array.isArray(rawList) || rawList.length === 0) continue;

    let currentBatch: Record<string, unknown>[] = [];
    let currentBytes = 0;
    let chunkIndex = 0;

    const flush = () => {
      if (currentBatch.length === 0) return;
      const paddedIdx = String(chunkIndex).padStart(3, '0');
      chunks.push({
        chunkId: `${section}_${paddedIdx}`,
        section,
        chunkIndex,
        records: currentBatch,
        payloadMap: {},
        approxBytes: currentBytes,
      });
      totalBytes += currentBytes;
      chunkIndex += 1;
      currentBatch = [];
      currentBytes = 0;
    };

    for (const rawItem of rawList) {
      if (!rawItem || typeof rawItem !== 'object' || Array.isArray(rawItem)) {
        continue;
      }
      const cleaned = sanitizeValue(rawItem) as Record<string, unknown>;
      const itemBytes = estimateUtf8Bytes(cleaned);
      if (itemBytes > MAX_CHUNK_BYTES) {
        throw new Error(
          `A single record in "${section}" is too large (${Math.round(itemBytes / 1024)} KB) for a cloud backup chunk.`
        );
      }

      if (
        currentBatch.length > 0 &&
        (currentBatch.length >= MAX_RECORDS_PER_CHUNK ||
          currentBytes + itemBytes > MAX_CHUNK_BYTES)
      ) {
        flush();
      }
      currentBatch.push(cleaned);
      currentBytes += itemBytes;
    }

    flush();
  }

  if (chunks.length > MAX_TOTAL_CHUNKS) {
    throw new Error(
      `Backup requires ${chunks.length} chunks, which exceeds the safe limit of ${MAX_TOTAL_CHUNKS}. Please use Export JSON instead.`
    );
  }

  return { chunks, totalBytes };
}

export async function saveCrmBackupToCloud(
  state: CRMState,
  options?: { label?: string; note?: string; onProgress?: (done: number, total: number) => void }
): Promise<CloudBackupSummary> {
  const auth = getFirebaseAuthInstance();
  const db = getFirestoreInstance();
  const user = auth.currentUser;
  if (!user || !user.email) {
    throw new Error('Please sign in with an authorized Google account before saving a cloud backup.');
  }

  const backupId = generateBackupId();
  const labelRaw = (options?.label || '').trim();
  const defaultLabel = `CRM Backup (${new Date().toLocaleDateString('en-IN')})`;
  const label = (labelRaw || defaultLabel).slice(0, MAX_LABEL_LENGTH);
  const note = (options?.note || '').trim().slice(0, MAX_NOTE_LENGTH);

  const { chunks, totalBytes } = prepareBackupChunks(state);
  const backupPath = `${BACKUPS_COLLECTION}/${backupId}`;
  const backupDocRef = doc(db, BACKUPS_COLLECTION, backupId);

  const clientCount = Array.isArray(state.clients) ? state.clients.length : 0;
  const leadCount = Array.isArray(state.leads) ? state.leads.length : 0;
  const investmentCount = Array.isArray(state.investments) ? state.investments.length : 0;
  const productCount = Array.isArray(state.products) ? state.products.length : 0;
  const partnerCount = Array.isArray(state.partners) ? state.partners.length : 0;
  const schemaVersion = Math.max(1, Math.min(1000, Math.round(Number(state.schemaVersion) || 1)));

  // Step 1: Create parent backup header in 'uploading' state
  try {
    await setDoc(backupDocRef, {
      ownerUid: user.uid,
      ownerEmail: user.email,
      label,
      note,
      schemaVersion,
      status: 'uploading',
      chunkCount: 0,
      clientCount,
      leadCount,
      investmentCount,
      productCount,
      partnerCount,
      approxBytes: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, backupPath);
  }

  // Step 2: Write native Map/List chunk documents in small batches
  const writtenChunkIds: string[] = [];
  const BATCH_SIZE = 15;

  try {
    for (let i = 0; i < chunks.length; i += BATCH_SIZE) {
      const slice = chunks.slice(i, i + BATCH_SIZE);
      const batch = writeBatch(db);
      for (const chunk of slice) {
        const chunkRef = doc(db, BACKUPS_COLLECTION, backupId, CHUNKS_SUBCOLLECTION, chunk.chunkId);
        batch.set(chunkRef, {
          backupId,
          ownerUid: user.uid,
          section: chunk.section,
          chunkIndex: chunk.chunkIndex,
          records: chunk.records,
          payloadMap: chunk.payloadMap,
          createdAt: serverTimestamp(),
        });
      }
      await batch.commit();
      for (const chunk of slice) {
        writtenChunkIds.push(chunk.chunkId);
      }
      options?.onProgress?.(writtenChunkIds.length, chunks.length);
    }
  } catch (error) {
    // Best-effort cleanup so partial 'uploading' backups don't pile up
    for (let i = 0; i < writtenChunkIds.length; i += 50) {
      try {
        const cleanupBatch = writeBatch(db);
        for (const cid of writtenChunkIds.slice(i, i + 50)) {
          cleanupBatch.delete(doc(db, BACKUPS_COLLECTION, backupId, CHUNKS_SUBCOLLECTION, cid));
        }
        await cleanupBatch.commit();
      } catch {
        // Ignore cleanup failure
      }
    }
    try {
      await deleteDoc(backupDocRef);
    } catch {
      // Ignore cleanup failure
    }
    handleFirestoreError(
      error,
      OperationType.CREATE,
      `${backupPath}/${CHUNKS_SUBCOLLECTION}`
    );
  }

  // Step 3: Finalize header -> 'ready'
  try {
    await updateDoc(backupDocRef, {
      status: 'ready',
      chunkCount: chunks.length,
      approxBytes: Math.max(0, Math.min(50_000_000, Math.round(totalBytes))),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, backupPath);
  }

  const nowMs = Date.now();
  return {
    id: backupId,
    ownerUid: user.uid,
    ownerEmail: user.email,
    label,
    note,
    schemaVersion,
    status: 'ready',
    chunkCount: chunks.length,
    clientCount,
    leadCount,
    investmentCount,
    productCount,
    partnerCount,
    approxBytes: totalBytes,
    createdAtMs: nowMs,
    updatedAtMs: nowMs,
  };
}

export async function listCrmBackupsFromCloud(): Promise<CloudBackupSummary[]> {
  const auth = getFirebaseAuthInstance();
  const db = getFirestoreInstance();
  if (!auth.currentUser) {
    return [];
  }

  try {
    // Filter status == 'ready' (single-field auto index; satisfies allow list rule for all team members)
    const q = query(
      collection(db, BACKUPS_COLLECTION),
      where('status', '==', 'ready'),
      limit(20)
    );
    const snap = await getDocs(q);
    const items: CloudBackupSummary[] = snap.docs.map((docSnap) => {
      const d = docSnap.data();
      return {
        id: docSnap.id,
        ownerUid: String(d.ownerUid || ''),
        ownerEmail: String(d.ownerEmail || ''),
        label: String(d.label || 'CRM Backup'),
        note: String(d.note || ''),
        schemaVersion: Number(d.schemaVersion || 1),
        status: (d.status as CloudBackupSummary['status']) || 'ready',
        chunkCount: Number(d.chunkCount || 0),
        clientCount: Number(d.clientCount || 0),
        leadCount: Number(d.leadCount || 0),
        investmentCount: Number(d.investmentCount || 0),
        productCount: Number(d.productCount || 0),
        partnerCount: Number(d.partnerCount || 0),
        approxBytes: Number(d.approxBytes || 0),
        createdAtMs: timestampToMs(d.createdAt),
        updatedAtMs: timestampToMs(d.updatedAt),
      };
    });
    return items.sort((a, b) => b.createdAtMs - a.createdAtMs);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, BACKUPS_COLLECTION);
  }
}

export async function restoreCrmBackupFromCloud(backupId: string): Promise<CRMState> {
  const auth = getFirebaseAuthInstance();
  const db = getFirestoreInstance();
  if (!auth.currentUser) {
    throw new Error('Please sign in with an authorized Google account before restoring a backup.');
  }

  const backupPath = `${BACKUPS_COLLECTION}/${backupId}`;
  let schemaVersion = 5;

  try {
    const headerSnap = await getDoc(doc(db, BACKUPS_COLLECTION, backupId));
    if (!headerSnap.exists()) {
      throw new Error('Selected cloud backup was not found.');
    }
    schemaVersion = Number(headerSnap.data().schemaVersion || 5);
  } catch (error) {
    if (error instanceof Error && error.message.includes('not found')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.GET, backupPath);
  }

  const chunksPath = `${backupPath}/${CHUNKS_SUBCOLLECTION}`;
  try {
    const q = query(collection(db, BACKUPS_COLLECTION, backupId, CHUNKS_SUBCOLLECTION), limit(500));
    const chunkSnap = await getDocs(q);
    if (chunkSnap.empty) {
      throw new Error('This cloud backup has no data chunks to restore.');
    }

    const sortedDocs = [...chunkSnap.docs]
      .map((d) => d.data())
      .sort((a, b) => {
        const secCmp = String(a.section || '').localeCompare(String(b.section || ''));
        if (secCmp !== 0) return secCmp;
        return Number(a.chunkIndex || 0) - Number(b.chunkIndex || 0);
      });

    const sectionArrays = new Map<string, unknown[]>();
    let settingsObj: Record<string, unknown> = {};

    for (const chunk of sortedDocs) {
      const section = String(chunk.section || '');
      if (section === 'settings') {
        if (chunk.payloadMap && typeof chunk.payloadMap === 'object') {
          settingsObj = chunk.payloadMap as Record<string, unknown>;
        }
        continue;
      }
      if (Array.isArray(chunk.records)) {
        const existing = sectionArrays.get(section) || [];
        existing.push(...chunk.records);
        sectionArrays.set(section, existing);
      }
    }

    const restored: Record<string, unknown> = {
      schemaVersion,
      settings: settingsObj,
    };
    for (const section of ARRAY_SECTIONS) {
      restored[section as ArraySectionKey] = sectionArrays.get(section) || [];
    }

    if (!Array.isArray(restored.clients) || !Array.isArray(restored.leads)) {
      throw new Error('Restored backup is missing required clients or leads collections.');
    }

    return restored as unknown as CRMState;
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message.includes('no data chunks') || error.message.includes('missing required'))
    ) {
      throw error;
    }
    handleFirestoreError(error, OperationType.LIST, chunksPath);
  }
}

export async function deleteCrmBackupFromCloud(backupId: string): Promise<void> {
  const auth = getFirebaseAuthInstance();
  const db = getFirestoreInstance();
  if (!auth.currentUser) {
    throw new Error('Please sign in with an authorized Google account before deleting a backup.');
  }

  const backupPath = `${BACKUPS_COLLECTION}/${backupId}`;
  const chunksPath = `${backupPath}/${CHUNKS_SUBCOLLECTION}`;

  // Delete chunks first so no orphaned subcollection docs remain
  try {
    const q = query(collection(db, BACKUPS_COLLECTION, backupId, CHUNKS_SUBCOLLECTION), limit(500));
    const chunkSnap = await getDocs(q);
    const refs = chunkSnap.docs.map((d) => d.ref);
    for (let i = 0; i < refs.length; i += 100) {
      const batch = writeBatch(db);
      for (const ref of refs.slice(i, i + 100)) {
        batch.delete(ref);
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, chunksPath);
  }

  try {
    await deleteDoc(doc(db, BACKUPS_COLLECTION, backupId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, backupPath);
  }
}
