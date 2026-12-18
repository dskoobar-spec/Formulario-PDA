import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import firebaseConfigJson from '../../firebase-applet-config.json';
import { firebaseApp, firebaseAuth } from './googleAuth';
import {
  DEFAULT_GITHUB_PAGES_URL,
  PRIMARY_ADMIN_EMAIL,
  buildMailtoShareUrl,
  buildPortalShareLinks,
  buildUsernameShareLink,
  buildWhatsAppShareUrl,
  detectDefaultShareBaseUrl,
  emailToAccessDocId,
  isValidAccessEmail,
  normalizeAccessEmail,
  resolveRequestedViewFromSearch,
  sanitizeShareBaseUrl,
  type PortalShareLinks,
} from './accessLinks';
import type { AccessRole } from './types';

export {
  DEFAULT_GITHUB_PAGES_URL,
  PRIMARY_ADMIN_EMAIL,
  buildMailtoShareUrl,
  buildPortalShareLinks,
  buildUsernameShareLink,
  buildWhatsAppShareUrl,
  detectDefaultShareBaseUrl,
  emailToAccessDocId,
  isValidAccessEmail,
  normalizeAccessEmail,
  resolveRequestedViewFromSearch,
  sanitizeShareBaseUrl,
  type PortalShareLinks,
};

export type AssignedRole = 'user' | 'admin';

export interface PortalUserAccessRecord {
  id: string;
  email: string;
  displayName: string;
  role: AssignedRole;
  office: string;
  notes: string;
  active: boolean;
  assignedByUid: string;
  assignedByEmail: string;
  createdAt: string | null;
  updatedAt: string | null;
}

export interface PortalAccessConfigRecord {
  shareBaseUrl: string;
  updatedByUid: string;
  updatedAt: string | null;
}

export interface ResolvedCustomUserProfile {
  id: string;
  username: string;
  displayName: string;
  role: AssignedRole;
  office: string;
  notes: string;
  active: boolean;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  lastLoginAt: string | null;
}

export interface ResolvedCloudAccess {
  role: AccessRole;
  authorized: boolean;
  isPrimaryAdmin: boolean;
  accessRecord: PortalUserAccessRecord | null;
  customAccount?: ResolvedCustomUserProfile | null;
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

interface FirestoreErrorInfo {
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
  const user = firebaseAuth.currentUser;
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: user?.uid,
      email: user?.email,
      emailVerified: user?.emailVerified,
      isAnonymous: user?.isAnonymous,
      tenantId: user?.tenantId,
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

const resolvedDatabaseId =
  (import.meta.env?.VITE_FIREBASE_DATABASE_ID as string | undefined) ||
  (firebaseConfigJson as { firestoreDatabaseId?: string }).firestoreDatabaseId;

export const firestoreDb = resolvedDatabaseId
  ? getFirestore(firebaseApp, resolvedDatabaseId)
  : getFirestore(firebaseApp);

let connectionTested = false;

export async function testFirestoreConnection(): Promise<void> {
  if (connectionTested) return;
  connectionTested = true;
  try {
    await getDocFromServer(doc(firestoreDb, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

function timestampToIso(val: unknown): string | null {
  if (val instanceof Timestamp) {
    return val.toDate().toISOString();
  }
  if (val && typeof val === 'object' && 'toDate' in val && typeof (val as { toDate: () => Date }).toDate === 'function') {
    return (val as { toDate: () => Date }).toDate().toISOString();
  }
  if (typeof val === 'string') return val;
  return null;
}

function mapUserAccessDoc(id: string, data: Record<string, unknown>): PortalUserAccessRecord {
  return {
    id,
    email: normalizeAccessEmail(String(data.email || '')),
    displayName: String(data.displayName || ''),
    role: data.role === 'admin' ? 'admin' : 'user',
    office: String(data.office || ''),
    notes: String(data.notes || ''),
    active: Boolean(data.active),
    assignedByUid: String(data.assignedByUid || ''),
    assignedByEmail: normalizeAccessEmail(String(data.assignedByEmail || '')),
    createdAt: timestampToIso(data.createdAt),
    updatedAt: timestampToIso(data.updatedAt),
  };
}

export async function resolveUserCloudRole(user: User | null): Promise<ResolvedCloudAccess> {
  if (!user || !user.uid) {
    return {
      role: 'public',
      authorized: false,
      isPrimaryAdmin: false,
      accessRecord: null,
      customAccount: null,
    };
  }

  const email = normalizeAccessEmail(user.email || '');
  const isCustomEmail = email.endsWith('@users.iss-pda.app');

  // 1) Admin-provisioned Username/Password Firebase Auth accounts (/portal_custom_users/{uid})
  if (isCustomEmail || !user.emailVerified) {
    const customPath = `portal_custom_users/${user.uid}`;
    try {
      const customSnap = await getDoc(doc(firestoreDb, 'portal_custom_users', user.uid));
      if (customSnap.exists()) {
        const data = customSnap.data() as Record<string, unknown>;
        const profile: ResolvedCustomUserProfile = {
          id: customSnap.id,
          username: String(data.username || '').trim().toLowerCase(),
          displayName: String(data.displayName || ''),
          role: data.role === 'admin' ? 'admin' : 'user',
          office: String(data.office || ''),
          notes: String(data.notes || ''),
          active: Boolean(data.active),
          createdBy: String(data.assignedByEmail || ''),
          createdAt: timestampToIso(data.createdAt) || new Date().toISOString(),
          updatedAt: timestampToIso(data.updatedAt) || new Date().toISOString(),
          lastLoginAt: null,
        };
        if (profile.active) {
          return {
            role: profile.role,
            authorized: true,
            isPrimaryAdmin: false,
            accessRecord: null,
            customAccount: profile,
          };
        }
        return {
          role: 'public',
          authorized: false,
          isPrimaryAdmin: false,
          accessRecord: null,
          customAccount: profile,
        };
      }
      return {
        role: 'public',
        authorized: false,
        isPrimaryAdmin: false,
        accessRecord: null,
        customAccount: null,
      };
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, customPath);
    }
  }

  if (!email) {
    return {
      role: 'public',
      authorized: false,
      isPrimaryAdmin: false,
      accessRecord: null,
      customAccount: null,
    };
  }

  const isPrimary = email === PRIMARY_ADMIN_EMAIL;
  const docId = emailToAccessDocId(email);
  const path = `portal_users/${docId}`;

  try {
    const snap = await getDoc(doc(firestoreDb, 'portal_users', docId));
    if (snap.exists()) {
      const record = mapUserAccessDoc(snap.id, snap.data() as Record<string, unknown>);
      if (isPrimary) {
        return {
          role: 'admin',
          authorized: true,
          isPrimaryAdmin: true,
          accessRecord: record,
          customAccount: null,
        };
      }
      if (record.active) {
        return {
          role: record.role,
          authorized: true,
          isPrimaryAdmin: false,
          accessRecord: record,
          customAccount: null,
        };
      }
      return {
        role: 'public',
        authorized: false,
        isPrimaryAdmin: false,
        accessRecord: record,
        customAccount: null,
      };
    }

    if (isPrimary) {
      return {
        role: 'admin',
        authorized: true,
        isPrimaryAdmin: true,
        accessRecord: null,
        customAccount: null,
      };
    }

    return {
      role: 'public',
      authorized: false,
      isPrimaryAdmin: false,
      accessRecord: null,
      customAccount: null,
    };
  } catch (error) {
    if (isPrimary) {
      return {
        role: 'admin',
        authorized: true,
        isPrimaryAdmin: true,
        accessRecord: null,
        customAccount: null,
      };
    }
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function listAssignedPortalUsers(): Promise<PortalUserAccessRecord[]> {
  const path = 'portal_users';
  try {
    const q = query(collection(firestoreDb, path), orderBy('email', 'asc'), limit(200));
    const snap = await getDocs(q);
    return snap.docs.map((d) => mapUserAccessDoc(d.id, d.data() as Record<string, unknown>));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function upsertAssignedPortalUser(
  input: {
    email: string;
    displayName: string;
    role: AssignedRole;
    office?: string;
    notes?: string;
    active?: boolean;
  },
  actingAdmin: User
): Promise<PortalUserAccessRecord> {
  const email = normalizeAccessEmail(input.email);
  if (!isValidAccessEmail(email)) {
    throw new Error('Ingrese un correo electrónico válido (ej. nombre@empresa.com).');
  }
  const displayName = String(input.displayName || '').trim().slice(0, 120);
  if (!displayName) {
    throw new Error('Ingrese el nombre del usuario.');
  }
  const office = String(input.office || '').trim().slice(0, 120);
  const notes = String(input.notes || '').trim().slice(0, 300);
  const role: AssignedRole = input.role === 'admin' ? 'admin' : 'user';
  const active = input.active !== false;

  const adminEmail = normalizeAccessEmail(actingAdmin.email || '');
  if (!actingAdmin.uid || !adminEmail) {
    throw new Error('Debe iniciar sesión como Administrador para asignar usuarios.');
  }

  const docId = emailToAccessDocId(email);
  const docRef = doc(firestoreDb, 'portal_users', docId);
  const path = `portal_users/${docId}`;

  try {
    const existingSnap = await getDoc(docRef);
    if (existingSnap.exists()) {
      await updateDoc(docRef, {
        displayName,
        role,
        office,
        notes,
        active,
        assignedByEmail: adminEmail,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(docRef, {
        email,
        displayName,
        role,
        office,
        notes,
        active,
        assignedByUid: actingAdmin.uid,
        assignedByEmail: adminEmail,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    const freshSnap = await getDoc(docRef);
    return mapUserAccessDoc(freshSnap.id, (freshSnap.data() || {}) as Record<string, unknown>);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateAssignedPortalUserFields(
  email: string,
  patch: {
    displayName?: string;
    role?: AssignedRole;
    office?: string;
    notes?: string;
    active?: boolean;
  },
  actingAdmin: User
): Promise<void> {
  const normalized = normalizeAccessEmail(email);
  const adminEmail = normalizeAccessEmail(actingAdmin.email || '');
  if (!isValidAccessEmail(normalized) || !adminEmail) {
    throw new Error('Datos inválidos para actualizar el usuario.');
  }
  const docId = emailToAccessDocId(normalized);
  const path = `portal_users/${docId}`;
  const updatePayload: Record<string, unknown> = {
    assignedByEmail: adminEmail,
    updatedAt: serverTimestamp(),
  };
  if (patch.displayName !== undefined) {
    const clean = patch.displayName.trim().slice(0, 120);
    if (!clean) throw new Error('El nombre no puede quedar vacío.');
    updatePayload.displayName = clean;
  }
  if (patch.role !== undefined) {
    updatePayload.role = patch.role === 'admin' ? 'admin' : 'user';
  }
  if (patch.office !== undefined) {
    updatePayload.office = patch.office.trim().slice(0, 120);
  }
  if (patch.notes !== undefined) {
    updatePayload.notes = patch.notes.trim().slice(0, 300);
  }
  if (patch.active !== undefined) {
    updatePayload.active = Boolean(patch.active);
  }

  try {
    await updateDoc(doc(firestoreDb, 'portal_users', docId), updatePayload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteAssignedPortalUser(email: string): Promise<void> {
  const normalized = normalizeAccessEmail(email);
  if (normalized === PRIMARY_ADMIN_EMAIL) {
    throw new Error('No es posible eliminar al Administrador principal.');
  }
  const docId = emailToAccessDocId(normalized);
  const path = `portal_users/${docId}`;
  try {
    await deleteDoc(doc(firestoreDb, 'portal_users', docId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function fetchPortalAccessConfig(): Promise<PortalAccessConfigRecord | null> {
  const path = 'portal_access_config/default';
  try {
    const snap = await getDoc(doc(firestoreDb, 'portal_access_config', 'default'));
    if (!snap.exists()) return null;
    const data = snap.data() as Record<string, unknown>;
    return {
      shareBaseUrl: String(data.shareBaseUrl || ''),
      updatedByUid: String(data.updatedByUid || ''),
      updatedAt: timestampToIso(data.updatedAt),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function savePortalAccessConfig(
  shareBaseUrl: string,
  actingAdmin: User
): Promise<PortalAccessConfigRecord> {
  const cleanUrl = sanitizeShareBaseUrl(shareBaseUrl);
  if (!cleanUrl) {
    throw new Error('Ingrese una URL válida que comience con https:// o http://');
  }
  if (!actingAdmin.uid) {
    throw new Error('Debe iniciar sesión como Administrador.');
  }
  const docRef = doc(firestoreDb, 'portal_access_config', 'default');
  const path = 'portal_access_config/default';
  try {
    await setDoc(docRef, {
      shareBaseUrl: cleanUrl,
      updatedByUid: actingAdmin.uid,
      updatedAt: serverTimestamp(),
    });
    return {
      shareBaseUrl: cleanUrl,
      updatedByUid: actingAdmin.uid,
      updatedAt: new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}
