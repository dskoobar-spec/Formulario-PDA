import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  firestoreDb,
  handleFirestoreError,
  OperationType,
} from './firebaseAccess';
import { sanitizeCloudId } from './firebaseCatalog';
import { firebaseAuth } from './googleAuth';
import { createDefaultPdaWorkspaceConfig } from './pdaEngine';
import type { PdaSavedRecord, PdaWorkspaceConfig } from './pdaTypes';

function stripUndefinedDeep<T>(value: T): T {
  if (value === null || value === undefined) return value;
  if (Array.isArray(value)) {
    return value
      .filter((item) => item !== undefined)
      .map((item) => stripUndefinedDeep(item)) as unknown as T;
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefinedDeep(v);
      }
    }
    return out as T;
  }
  return value;
}

function clip(val: unknown, maxLen: number, fallback = ''): string {
  const s = String(val ?? '').trim();
  return (s || fallback).slice(0, maxLen);
}

function clipOpt(val: unknown, maxLen: number): string | null {
  if (val === null || val === undefined) return null;
  const s = String(val).trim();
  if (!s) return null;
  return s.slice(0, maxLen);
}

function clampNum(val: unknown, min: number, max: number, fallback = 0): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function tsToIso(val: unknown): string {
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (
    val &&
    typeof val === 'object' &&
    'toDate' in val &&
    typeof (val as { toDate: () => Date }).toDate === 'function'
  ) {
    return (val as { toDate: () => Date }).toDate().toISOString();
  }
  if (typeof val === 'string' && val.trim()) return val;
  return new Date().toISOString();
}

function requireVerifiedUser() {
  const user = firebaseAuth.currentUser;
  const email = (user?.email || '').trim().toLowerCase();
  const isCustomAccount = email.endsWith('@users.iss-pda.app');
  if (!user || !user.uid || (!user.emailVerified && !isCustomAccount)) return null;
  return {
    uid: sanitizeCloudId(user.uid, 'uid'),
    displayName: clip(user.displayName || email.split('@')[0] || 'Usuario', 120, 'Usuario'),
  };
}

function mapDocToPdaConfig(data: Record<string, unknown>): PdaWorkspaceConfig {
  const defaults = createDefaultPdaWorkspaceConfig();
  return {
    ...defaults,
    products: Array.isArray(data.products)
      ? data.products.map((x) => String(x)).filter(Boolean)
      : defaults.products,
    vesselTypes: Array.isArray(data.vesselTypes)
      ? data.vesselTypes.map((x) => String(x)).filter(Boolean)
      : defaults.vesselTypes,
    purposes: Array.isArray(data.purposes)
      ? data.purposes.map((x) => String(x)).filter(Boolean)
      : defaults.purposes,
    rubros:
      Array.isArray(data.rubros) && data.rubros.length > 0
        ? (data.rubros as PdaWorkspaceConfig['rubros'])
        : defaults.rubros,
    fieldLabels:
      data.fieldLabels && typeof data.fieldLabels === 'object'
        ? { ...defaults.fieldLabels, ...(data.fieldLabels as PdaWorkspaceConfig['fieldLabels']) }
        : defaults.fieldLabels,
    defaultConcepts:
      Array.isArray(data.defaultConcepts) && data.defaultConcepts.length > 0
        ? (data.defaultConcepts as PdaWorkspaceConfig['defaultConcepts'])
        : defaults.defaultConcepts,
    pdfSettings:
      data.pdfSettings && typeof data.pdfSettings === 'object'
        ? { ...defaults.pdfSettings, ...(data.pdfSettings as PdaWorkspaceConfig['pdfSettings']) }
        : defaults.pdfSettings,
    pdaDriveFolderUrl: typeof data.pdaDriveFolderUrl === 'string' ? data.pdaDriveFolderUrl : '',
    pdaDriveFolderName: typeof data.pdaDriveFolderName === 'string' ? data.pdaDriveFolderName : '',
    updatedAt: tsToIso(data.updatedAt),
  };
}

function mapDocToPdaRecord(id: string, data: Record<string, unknown>): PdaSavedRecord {
  return {
    id,
    filename: String(data.filename || id),
    portId: String(data.portId || 'coatzacoalcos'),
    portName: String(data.portName || ''),
    vesselName: String(data.vesselName || 'TBN'),
    vesselType: String(data.vesselType || ''),
    purpose: String(data.purpose || ''),
    product: String(data.product || ''),
    principal: String(data.principal || ''),
    totalUsd: Number(data.totalUsd || 0),
    totalMxn: Number(data.totalMxn || 0),
    sheetUrl: typeof data.sheetUrl === 'string' && data.sheetUrl ? data.sheetUrl : null,
    drivePdfUrl: typeof data.drivePdfUrl === 'string' && data.drivePdfUrl ? data.drivePdfUrl : null,
    driveFolderId:
      typeof data.driveFolderId === 'string' && data.driveFolderId ? data.driveFolderId : null,
    formData: (data.formData || {}) as PdaSavedRecord['formData'],
    concepts: Array.isArray(data.concepts)
      ? (data.concepts as PdaSavedRecord['concepts'])
      : [],
    createdAt: tsToIso(data.createdAt),
    updatedAt: tsToIso(data.updatedAt),
  };
}

export async function fetchCloudPdaConfig(): Promise<PdaWorkspaceConfig | null> {
  const path = 'portal_pda_config/default';
  try {
    const snap = await getDoc(doc(firestoreDb, 'portal_pda_config', 'default'));
    if (!snap.exists()) return null;
    return mapDocToPdaConfig(snap.data() as Record<string, unknown>);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveCloudPdaConfig(
  config: PdaWorkspaceConfig
): Promise<PdaWorkspaceConfig> {
  const actor = requireVerifiedUser();
  if (!actor) return config;

  const ref = doc(firestoreDb, 'portal_pda_config', 'default');
  const path = 'portal_pda_config/default';
  try {
    const existingSnap = await getDoc(ref);
    const prevVer = existingSnap.exists()
      ? Number((existingSnap.data() as { configVersion?: number }).configVersion || 0)
      : 0;

    const payload = {
      products: (config.products || []).slice(0, 300).map((s) => clip(s, 200)).filter(Boolean),
      vesselTypes: (config.vesselTypes || []).slice(0, 100).map((s) => clip(s, 200)).filter(Boolean),
      purposes: (config.purposes || []).slice(0, 100).map((s) => clip(s, 200)).filter(Boolean),
      rubros: stripUndefinedDeep((config.rubros || []).slice(0, 30)),
      fieldLabels: stripUndefinedDeep(config.fieldLabels || {}),
      defaultConcepts: stripUndefinedDeep((config.defaultConcepts || []).slice(0, 200)),
      pdfSettings: stripUndefinedDeep(config.pdfSettings || {}),
      pdaDriveFolderUrl: clip(config.pdaDriveFolderUrl, 500),
      pdaDriveFolderName: clip(config.pdaDriveFolderName, 200),
      configVersion: prevVer + 1,
      updatedByUid: actor.uid,
      updatedAt: serverTimestamp(),
    };

    await setDoc(ref, payload);
    return {
      ...config,
      updatedAt: new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function resetCloudPdaConfig(): Promise<void> {
  const actor = requireVerifiedUser();
  if (!actor) return;
  const path = 'portal_pda_config/default';
  try {
    await deleteDoc(doc(firestoreDb, 'portal_pda_config', 'default'));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeCloudPdaConfig(
  onConfig: (config: PdaWorkspaceConfig | null) => void
): () => void {
  const ref = doc(firestoreDb, 'portal_pda_config', 'default');
  return onSnapshot(
    ref,
    (snap) => {
      if (!snap.exists()) {
        onConfig(null);
        return;
      }
      onConfig(mapDocToPdaConfig(snap.data() as Record<string, unknown>));
    },
    (error) => {
      console.warn('Cloud PDA config listener warning:', error.message);
    }
  );
}

export async function fetchCloudPdaRecords(): Promise<PdaSavedRecord[]> {
  const path = 'portal_pda_records';
  try {
    const q = query(
      collection(firestoreDb, path),
      where('visibility', '==', 'team'),
      limit(200)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapDocToPdaRecord(d.id, d.data() as Record<string, unknown>))
      .sort((a, b) => (b.updatedAt || b.createdAt).localeCompare(a.updatedAt || a.createdAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export function subscribeCloudPdaRecords(
  onRecords: (records: PdaSavedRecord[]) => void
): () => void {
  const path = 'portal_pda_records';
  const q = query(
    collection(firestoreDb, path),
    where('visibility', '==', 'team'),
    limit(200)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => mapDocToPdaRecord(d.id, d.data() as Record<string, unknown>))
        .sort((a, b) => (b.updatedAt || b.createdAt).localeCompare(a.updatedAt || a.createdAt));
      onRecords(list);
    },
    (error) => {
      console.warn('Cloud PDA records listener warning:', error.message);
    }
  );
}

export async function saveCloudPdaRecord(record: PdaSavedRecord): Promise<PdaSavedRecord> {
  const actor = requireVerifiedUser();
  if (!actor) return record;

  const id = sanitizeCloudId(record.id, 'pda');
  const ref = doc(firestoreDb, 'portal_pda_records', id);
  const path = `portal_pda_records/${id}`;

  try {
    const payload = {
      id,
      filename: clip(record.filename, 240, id),
      portId: clip(record.portId, 128, 'coatzacoalcos'),
      portName: clip(record.portName, 160),
      vesselName: clip(record.vesselName, 160, 'TBN'),
      vesselType: clip(record.vesselType, 120),
      purpose: clip(record.purpose, 80),
      product: clip(record.product, 200),
      principal: clip(record.principal, 200),
      totalUsd: clampNum(record.totalUsd, 0, 1000000000, 0),
      totalMxn: clampNum(record.totalMxn, 0, 20000000000, 0),
      sheetUrl: clipOpt(record.sheetUrl, 500),
      drivePdfUrl: clipOpt(record.drivePdfUrl, 500),
      driveFolderId: clipOpt(record.driveFolderId, 160),
      formData: stripUndefinedDeep(record.formData || {}),
      concepts: stripUndefinedDeep((record.concepts || []).slice(0, 200)),
      visibility: 'team',
      createdByUid: actor.uid,
      createdByName: actor.displayName,
      updatedByUid: actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    await setDoc(ref, payload);
    return {
      ...record,
      id,
      updatedAt: new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateCloudPdaRecordLinks(
  id: string,
  links: { sheetUrl?: string | null; drivePdfUrl?: string | null; driveFolderId?: string | null }
): Promise<void> {
  const actor = requireVerifiedUser();
  if (!actor) return;

  const cleanId = sanitizeCloudId(id, 'pda');
  const ref = doc(firestoreDb, 'portal_pda_records', cleanId);
  const path = `portal_pda_records/${cleanId}`;

  try {
    const patch: Record<string, unknown> = {
      updatedByUid: actor.uid,
      updatedAt: serverTimestamp(),
    };
    if (links.sheetUrl !== undefined) patch.sheetUrl = clipOpt(links.sheetUrl, 500);
    if (links.drivePdfUrl !== undefined) patch.drivePdfUrl = clipOpt(links.drivePdfUrl, 500);
    if (links.driveFolderId !== undefined) patch.driveFolderId = clipOpt(links.driveFolderId, 160);
    await updateDoc(ref, patch);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteCloudPdaRecord(id: string): Promise<void> {
  const actor = requireVerifiedUser();
  if (!actor) return;

  const cleanId = sanitizeCloudId(id, 'pda');
  const path = `portal_pda_records/${cleanId}`;
  try {
    await deleteDoc(doc(firestoreDb, 'portal_pda_records', cleanId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
