import { initializeApp, getApps, type FirebaseApp, type FirebaseOptions } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  type Auth,
  type User,
} from 'firebase/auth';
import {
  doc,
  getDocFromServer,
  getFirestore,
  type Firestore,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

export const AUTHORIZED_ADMIN_EMAILS = [
  'amitxd21@gmail.com',
  'amitadkhar123@gmail.com',
  'supriyaa@iyojana.com',
] as const;

export const AUTHORIZED_TEAM_EMAILS = [
  ...AUTHORIZED_ADMIN_EMAILS,
  'adityahirve95@gmail.com',
  'naikdevashree22@gmail.com',
] as const;

export const firebaseProjectId = firebaseConfig?.projectId || '';
export const firebaseDatabaseId = firebaseConfig?.firestoreDatabaseId || '';

export const isFirebaseCloudConfigured = Boolean(
  firebaseConfig?.apiKey &&
    firebaseConfig?.projectId &&
    firebaseConfig?.firestoreDatabaseId &&
    firebaseConfig.projectId !== 'remixed-project-id'
);

let appInstance: FirebaseApp | null = null;
let authInstance: Auth | null = null;
let dbInstance: Firestore | null = null;
let connectionTested = false;

function ensureFirebase(): { app: FirebaseApp; auth: Auth; db: Firestore } {
  if (!isFirebaseCloudConfigured) {
    throw new Error('Firebase Cloud Backup is not configured for this workspace yet.');
  }
  if (!appInstance) {
    appInstance =
      getApps().length > 0
        ? getApps()[0]
        : initializeApp(firebaseConfig as FirebaseOptions);
  }
  if (!authInstance) {
    authInstance = getAuth(appInstance);
  }
  if (!dbInstance) {
    // Explicit firestoreDatabaseId is mandatory — never rely on (default).
    dbInstance = getFirestore(appInstance, firebaseConfig.firestoreDatabaseId);
  }
  return { app: appInstance, auth: authInstance, db: dbInstance };
}

export function getFirebaseAuthInstance(): Auth {
  return ensureFirebase().auth;
}

export function getFirestoreInstance(): Firestore {
  return ensureFirebase().db;
}

export function isAuthorizedTeamEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  return (AUTHORIZED_TEAM_EMAILS as readonly string[]).includes(email.trim().toLowerCase());
}

export function isAuthorizedAdminEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  return (AUTHORIZED_ADMIN_EMAILS as readonly string[]).includes(email.trim().toLowerCase());
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const user = authInstance?.currentUser ?? null;
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: user?.uid ?? null,
      email: user?.email ?? null,
      emailVerified: user?.emailVerified ?? null,
      isAnonymous: user?.isAnonymous ?? null,
      tenantId: user?.tenantId ?? null,
      providerInfo:
        user?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testConnection(): Promise<void> {
  if (connectionTested || !isFirebaseCloudConfigured) return;
  connectionTested = true;
  try {
    const { db } = ensureFirebase();
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.toLowerCase().includes('the client is offline')) {
      console.error('Please check your Firebase configuration — the client is offline.');
    }
    // Permission denied on /test/connection is expected under default-deny rules.
  }
}

// Run startup connectivity validation without blocking initial render.
if (typeof window !== 'undefined' && isFirebaseCloudConfigured) {
  void testConnection();
}

export async function signInForCloudBackup(loginHintEmail?: string): Promise<User> {
  const { auth } = ensureFirebase();
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({
    prompt: 'select_account',
    ...(loginHintEmail ? { login_hint: loginHintEmail } : {}),
  });
  const credential = await signInWithPopup(auth, provider);
  return credential.user;
}

export async function signOutFromCloudBackup(): Promise<void> {
  if (!isFirebaseCloudConfigured) return;
  const { auth } = ensureFirebase();
  await signOut(auth);
}

export function extractRawFirestoreMessage(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error ?? 'Unknown error');
  try {
    const parsed = JSON.parse(raw) as Partial<FirestoreErrorInfo>;
    if (parsed && typeof parsed.error === 'string') {
      return parsed.error;
    }
  } catch {
    // Plain error message
  }
  return raw;
}

export function isQuotaExceededError(error: unknown): boolean {
  const msg = extractRawFirestoreMessage(error).toLowerCase();
  return msg.includes('quota exceeded') || msg.includes('free daily');
}

export function getQuotaUpgradeUrl(): string {
  return `https://console.firebase.google.com/project/${firebaseProjectId}/firestore/databases/${firebaseDatabaseId}/data?openUpgradeDialog=true`;
}

export function formatCloudBackupErrorMessage(error: unknown): string {
  const msg = extractRawFirestoreMessage(error);
  const lower = msg.toLowerCase();

  if (lower.includes('popup-closed-by-user') || lower.includes('cancelled-popup-request')) {
    return 'Google sign-in popup was closed before finishing. Please try again.';
  }
  if (lower.includes('popup-blocked')) {
    return 'Browser blocked the Google sign-in popup. Please allow popups for this site and try again.';
  }
  if (isQuotaExceededError(error)) {
    return 'Daily free Firebase quota exceeded. Quota resets tomorrow (midnight Pacific).';
  }
  if (lower.includes('missing or insufficient permissions') || lower.includes('permission-denied')) {
    return 'Access denied. Sign in with a verified iYojana office Google account (Amit, Supriya, Aditya, or Devashree).';
  }
  if (lower.includes('the client is offline')) {
    return 'Could not reach Firebase Cloud. Please check your internet connection and try again.';
  }
  return msg || 'Cloud backup operation failed. Please try again.';
}
