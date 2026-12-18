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
  writeBatch,
} from 'firebase/firestore';
import { firebaseAuth } from './googleAuth';
import { firestoreDb, handleFirestoreError, OperationType } from './firebaseAccess';
import type { PdaOpsRateRecord } from './pdaTypes';
import type {
  ClsClientRecord,
  PortalSettings,
  PortRecord,
  SubterminalRecord,
  SurchargeRecord,
  TariffRecord,
  TerminalRecord,
} from './types';

export interface CloudCatalogSnapshot {
  catalogVersion: number;
  settings: PortalSettings;
  ports: PortRecord[];
  terminals: TerminalRecord[];
  subterminals: SubterminalRecord[];
  clsClients: ClsClientRecord[];
  tariffs: TariffRecord[];
  surcharges: SurchargeRecord[];
  pdaOpsRates: PdaOpsRateRecord[];
}

const DEFAULT_HERO_IMAGE = '/assets/hero_maritime_terminal.jpg';
const DEFAULT_LOGO_IMAGE = '/assets/inchcape_logo.png';
const BATCH_OP_LIMIT = 360;

export function sanitizeCloudId(raw: string, fallbackPrefix = 'item'): string {
  const cleaned = String(raw ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 128);
  return cleaned || `${fallbackPrefix}_1`;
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

function clampNum(val: unknown, min: number, max: number, fallback: number): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function optNum(val: unknown): number | null {
  if (val === null || val === undefined || val === '') return null;
  const n = Number(val);
  return Number.isFinite(n) ? n : null;
}

function safeImageUrl(raw: unknown, fallback: string): string {
  const s = String(raw ?? '').trim();
  if (!s || s.startsWith('data:') || s.length > 500) return fallback;
  return s;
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

function requireVerifiedUid(): string | null {
  const user = firebaseAuth.currentUser;
  const email = (user?.email || '').trim().toLowerCase();
  const isCustomAccount = email.endsWith('@users.iss-pda.app');
  if (!user || !user.uid || (!user.emailVerified && !isCustomAccount)) return null;
  return sanitizeCloudId(user.uid, 'uid');
}

export function buildCatalogMetaPayload(
  settings: PortalSettings,
  catalogVersion: number,
  uid: string
): Record<string, unknown> {
  return {
    brandName: clip(settings.brandName, 160, 'ISS Port Tariff Black Label'),
    eyebrowText: clip(settings.eyebrowText, 200),
    heroTitle: clip(settings.heroTitle, 160),
    heroHighlight: clip(settings.heroHighlight, 160),
    heroSubtitle: clip(settings.heroSubtitle, 500),
    heroImageUrl: safeImageUrl(settings.heroImageUrl, DEFAULT_HERO_IMAGE),
    logoImageUrl: safeImageUrl(settings.logoImageUrl, DEFAULT_LOGO_IMAGE),
    logoOpacity: clampNum(settings.logoOpacity, 0, 1, 0.88),
    defaultRoe: clampNum(settings.defaultRoe, 0.01, 500, 19.5),
    footerText: clip(settings.footerText, 300),
    sheetsBridgeUrl: clip(settings.sheetsBridgeUrl, 500),
    sheetsSpreadsheetUrl: clip(settings.sheetsSpreadsheetUrl, 500),
    lastSyncAt: clipOpt(settings.lastSyncAt, 64),
    catalogVersion: Math.max(1, Math.floor(catalogVersion)),
    visibility: 'public',
    updatedByUid: uid,
    updatedAt: serverTimestamp(),
  };
}

function buildPortPayload(port: PortRecord, uid: string): { id: string; data: Record<string, unknown> } {
  const id = sanitizeCloudId(port.id, 'port');
  return {
    id,
    data: {
      id,
      code: clip(port.code, 24, 'MXPRT'),
      name: clip(port.name, 160, 'Puerto'),
      state: clip(port.state, 120),
      coast: clip(port.coast, 120),
      authority: clip(port.authority, 160),
      visibility: 'public',
      updatedByUid: uid,
      updatedAt: serverTimestamp(),
    },
  };
}

function buildTerminalPayload(
  term: TerminalRecord,
  uid: string
): { id: string; data: Record<string, unknown> } {
  const id = sanitizeCloudId(term.id, 'term');
  return {
    id,
    data: {
      id,
      portId: sanitizeCloudId(term.portId, 'port'),
      code: clip(term.code, 32, 'TERM'),
      name: clip(term.name, 160, 'Terminal'),
      operator: clip(term.operator, 160),
      specialty: clip(term.specialty, 160),
      berths: clampNum(term.berths, 0, 200, 1),
      maxDraftM: clampNum(term.maxDraftM, 0, 100, 12),
      notes: clip(term.notes, 400),
      visibility: 'public',
      updatedByUid: uid,
      updatedAt: serverTimestamp(),
    },
  };
}

function buildSubterminalPayload(
  sub: SubterminalRecord,
  uid: string
): { id: string; data: Record<string, unknown> } {
  const id = sanitizeCloudId(sub.id, 'sub');
  return {
    id,
    data: {
      id,
      portId: sanitizeCloudId(sub.portId, 'port'),
      terminalId: sanitizeCloudId(sub.terminalId, 'term'),
      code: clip(sub.code, 32, 'SUB'),
      name: clip(sub.name, 160, 'Subterminal'),
      berthPosition: clip(sub.berthPosition, 160),
      notes: clip(sub.notes, 400),
      visibility: 'public',
      updatedByUid: uid,
      updatedAt: serverTimestamp(),
    },
  };
}

function buildClsClientPayload(
  cls: ClsClientRecord,
  uid: string
): { id: string; data: Record<string, unknown> } {
  const id = sanitizeCloudId(cls.id, 'cls');
  return {
    id,
    data: {
      id,
      code: clip(cls.code, 32, 'CLS'),
      name: clip(cls.name, 160, 'Cliente CLS'),
      category: clip(cls.category, 120),
      billingCurrency: cls.billingCurrency === 'MXN' ? 'MXN' : 'USD',
      isDirect: Boolean(cls.isDirect),
      notes: clip(cls.notes, 400),
      visibility: 'public',
      updatedByUid: uid,
      updatedAt: serverTimestamp(),
    },
  };
}

export function buildTariffPayload(
  t: TariffRecord,
  uid: string
): { id: string; data: Record<string, unknown> } {
  const id = sanitizeCloudId(t.id, 'tar');
  const conceptEs = clip(t.conceptEs, 400, 'Concepto');
  const conceptEn = clip(t.conceptEn || conceptEs, 400, conceptEs);
  return {
    id,
    data: {
      id,
      portId: t.portId ? sanitizeCloudId(t.portId, 'port') : null,
      terminalId: t.terminalId ? sanitizeCloudId(t.terminalId, 'term') : null,
      subterminalId: t.subterminalId ? sanitizeCloudId(t.subterminalId, 'sub') : null,
      clsClientId: t.clsClientId ? sanitizeCloudId(t.clsClientId, 'cls') : null,
      tariffCategory: t.tariffCategory === 'cls' ? 'cls' : 'port',
      chapter: clip(t.chapter, 200, 'General'),
      code: clip(t.code, 64),
      optic: clip(t.optic, 240),
      description: clip(t.description, 1000),
      conceptEs,
      conceptEn,
      cargoService: clip(t.cargoService, 160),
      unitBase: clip(t.unitBase, 160),
      formulaExpr: clip(t.formulaExpr, 300),
      conditionNote: clip(t.conditionNote, 600),
      currency: t.currency === 'MXN' ? 'MXN' : 'USD',
      rateAmount: optNum(t.rateAmount),
      effectiveDate: clip(t.effectiveDate, 32, new Date().toISOString().slice(0, 10)),
      validUntil: clipOpt(t.validUntil, 32),
      operatorRef: clip(t.operatorRef, 160),
      isPublic: t.isPublic !== false,
      updatedByUid: uid,
      updatedAt: serverTimestamp(),
    },
  };
}

function buildSurchargePayload(
  s: SurchargeRecord,
  uid: string
): { id: string; data: Record<string, unknown> } {
  const id = sanitizeCloudId(s.id, 'sur');
  const nameEs = clip(s.nameEs, 200, 'Recargo');
  const nameEn = clip(s.nameEn || nameEs, 200, nameEs);
  return {
    id,
    data: {
      id,
      portId: s.portId ? sanitizeCloudId(s.portId, 'port') : null,
      terminalId: s.terminalId ? sanitizeCloudId(s.terminalId, 'term') : null,
      clsClientId: s.clsClientId ? sanitizeCloudId(s.clsClientId, 'cls') : null,
      cargoService: clip(s.cargoService, 160),
      nameEs,
      nameEn,
      surchargeType: s.surchargeType === 'fixed' ? 'fixed' : 'percentage',
      value: clampNum(s.value, 0, 100000000, 0),
      currency: s.currency === 'USD' ? 'USD' : 'MXN',
      triggerCondition: clip(s.triggerCondition, 300),
      appliesTo:
        s.appliesTo === 'cls' || s.appliesTo === 'port' || s.appliesTo === 'both'
          ? s.appliesTo
          : 'both',
      visibility: 'public',
      updatedByUid: uid,
      updatedAt: serverTimestamp(),
    },
  };
}

function buildPdaOpsRatePayload(
  r: PdaOpsRateRecord,
  uid: string
): { id: string; data: Record<string, unknown> } {
  const id = sanitizeCloudId(r.id, 'opr');
  return {
    id,
    data: {
      id,
      portId: clip(r.portId, 128, 'coatzacoalcos'),
      portName: clip(r.portName, 160),
      terminalId: clip(r.terminalId, 128, 'all'),
      terminalName: clip(r.terminalName, 160),
      product: clip(r.product, 200, 'Producto'),
      vesselType: clip(r.vesselType, 120, 'ALL'),
      purpose: clip(r.purpose, 64, 'ALL'),
      opsRate: Math.max(0.0001, clampNum(r.opsRate, 0.0001, 10000000, 1)),
      opsRateUnit: clip(r.opsRateUnit, 64, 'MT/HR'),
      quantityUnit: clip(r.quantityUnit, 32, 'MT'),
      notes: clip(r.notes, 400),
      visibility: 'public',
      updatedByUid: uid,
      updatedAt: serverTimestamp(),
    },
  };
}

async function fetchCollectionDocs(
  collectionName: string,
  maxDocs: number,
  publicOnly: boolean,
  publicField: 'visibility' | 'isPublic' = 'visibility'
): Promise<Array<{ id: string; data: Record<string, unknown> }>> {
  const colRef = collection(firestoreDb, collectionName);
  const q = publicOnly
    ? query(
        colRef,
        where(publicField, '==', publicField === 'isPublic' ? true : 'public'),
        limit(maxDocs)
      )
    : query(colRef, limit(maxDocs));
  const snap = await getDocs(q);
  return snap.docs.map((d) => ({ id: d.id, data: d.data() as Record<string, unknown> }));
}

export async function fetchCloudCatalogSnapshot(
  includePrivate: boolean
): Promise<CloudCatalogSnapshot | null> {
  const metaPath = 'portal_catalog_meta/default';
  try {
    const metaSnap = await getDoc(doc(firestoreDb, 'portal_catalog_meta', 'default'));
    if (!metaSnap.exists()) {
      return null;
    }
    const m = metaSnap.data() as Record<string, unknown>;
    const settings: PortalSettings = {
      brandName: String(m.brandName || 'ISS Port Tariff Black Label'),
      eyebrowText: String(m.eyebrowText || 'ISS Marine Services Mexico · Inteligencia de costos marítimos'),
      heroTitle: String(m.heroTitle || 'Tarifario Portuario,'),
      heroHighlight: String(m.heroHighlight || 'Servicios Portuarios y Acuerdos CLS'),
      heroSubtitle: String(m.heroSubtitle || ''),
      heroImageUrl: String(m.heroImageUrl || DEFAULT_HERO_IMAGE),
      logoImageUrl: String(m.logoImageUrl || DEFAULT_LOGO_IMAGE),
      logoOpacity: Number.isFinite(Number(m.logoOpacity)) ? Number(m.logoOpacity) : 0.88,
      defaultRoe: Number.isFinite(Number(m.defaultRoe)) ? Number(m.defaultRoe) : 19.5,
      footerText: String(m.footerText || ''),
      sheetsBridgeUrl: String(m.sheetsBridgeUrl || ''),
      sheetsSpreadsheetUrl: String(m.sheetsSpreadsheetUrl || ''),
      lastSyncAt: typeof m.lastSyncAt === 'string' && m.lastSyncAt ? m.lastSyncAt : null,
    };
    const catalogVersion = Number.isFinite(Number(m.catalogVersion)) ? Number(m.catalogVersion) : 1;

    const readAll = async (publicOnly: boolean) =>
      Promise.all([
        fetchCollectionDocs('portal_ports', 500, publicOnly, 'visibility'),
        fetchCollectionDocs('portal_terminals', 500, publicOnly, 'visibility'),
        fetchCollectionDocs('portal_subterminals', 500, publicOnly, 'visibility'),
        fetchCollectionDocs('portal_cls_clients', 500, publicOnly, 'visibility'),
        fetchCollectionDocs('portal_tariffs', 2000, publicOnly, 'isPublic'),
        fetchCollectionDocs('portal_surcharges', 500, publicOnly, 'visibility'),
        fetchCollectionDocs('portal_pda_ops_rates', 500, publicOnly, 'visibility'),
      ]);

    let rawLists;
    try {
      rawLists = await readAll(!includePrivate);
    } catch (err) {
      // If a signed-in user isn't in portal_users yet, fall back cleanly to public catalog query
      if (includePrivate) {
        rawLists = await readAll(true);
      } else {
        throw err;
      }
    }

    const [portDocs, termDocs, subDocs, clsDocs, tariffDocs, surDocs, opsDocs] = rawLists;

    const ports: PortRecord[] = portDocs.map(({ id, data }) => ({
      id,
      code: String(data.code || ''),
      name: String(data.name || ''),
      state: String(data.state || ''),
      coast: String(data.coast || ''),
      authority: String(data.authority || ''),
      updatedAt: tsToIso(data.updatedAt),
    }));

    const terminals: TerminalRecord[] = termDocs.map(({ id, data }) => ({
      id,
      portId: String(data.portId || ''),
      code: String(data.code || ''),
      name: String(data.name || ''),
      operator: String(data.operator || ''),
      specialty: String(data.specialty || ''),
      berths: Number(data.berths || 0),
      maxDraftM: Number(data.maxDraftM || 0),
      notes: String(data.notes || ''),
      updatedAt: tsToIso(data.updatedAt),
    }));

    const subterminals: SubterminalRecord[] = subDocs.map(({ id, data }) => ({
      id,
      portId: String(data.portId || ''),
      terminalId: String(data.terminalId || ''),
      code: String(data.code || ''),
      name: String(data.name || ''),
      berthPosition: String(data.berthPosition || ''),
      notes: String(data.notes || ''),
      updatedAt: tsToIso(data.updatedAt),
    }));

    const clsClients: ClsClientRecord[] = clsDocs.map(({ id, data }) => ({
      id,
      code: String(data.code || ''),
      name: String(data.name || ''),
      category: String(data.category || ''),
      contactEmail: '',
      billingCurrency: data.billingCurrency === 'MXN' ? 'MXN' : 'USD',
      isDirect: Boolean(data.isDirect),
      notes: String(data.notes || ''),
      updatedAt: tsToIso(data.updatedAt),
    }));

    const tariffs: TariffRecord[] = tariffDocs.map(({ id, data }) => ({
      id,
      portId: typeof data.portId === 'string' && data.portId ? data.portId : null,
      terminalId: typeof data.terminalId === 'string' && data.terminalId ? data.terminalId : null,
      subterminalId:
        typeof data.subterminalId === 'string' && data.subterminalId ? data.subterminalId : null,
      clsClientId: typeof data.clsClientId === 'string' && data.clsClientId ? data.clsClientId : null,
      tariffCategory: data.tariffCategory === 'cls' ? 'cls' : 'port',
      chapter: String(data.chapter || ''),
      code: String(data.code || ''),
      optic: String(data.optic || ''),
      description: String(data.description || ''),
      conceptEs: String(data.conceptEs || ''),
      conceptEn: String(data.conceptEn || data.conceptEs || ''),
      cargoService: String(data.cargoService || ''),
      unitBase: String(data.unitBase || ''),
      formulaExpr: String(data.formulaExpr || ''),
      conditionNote: String(data.conditionNote || ''),
      currency: data.currency === 'MXN' ? 'MXN' : 'USD',
      rateAmount:
        data.rateAmount !== null && data.rateAmount !== undefined && Number.isFinite(Number(data.rateAmount))
          ? Number(data.rateAmount)
          : null,
      effectiveDate: String(data.effectiveDate || ''),
      validUntil: typeof data.validUntil === 'string' && data.validUntil ? data.validUntil : null,
      operatorRef: String(data.operatorRef || ''),
      isPublic: data.isPublic !== false,
      updatedAt: tsToIso(data.updatedAt),
    }));

    const surcharges: SurchargeRecord[] = surDocs.map(({ id, data }) => ({
      id,
      portId: typeof data.portId === 'string' && data.portId ? data.portId : null,
      terminalId: typeof data.terminalId === 'string' && data.terminalId ? data.terminalId : null,
      clsClientId: typeof data.clsClientId === 'string' && data.clsClientId ? data.clsClientId : null,
      cargoService: String(data.cargoService || ''),
      nameEs: String(data.nameEs || ''),
      nameEn: String(data.nameEn || data.nameEs || ''),
      surchargeType: data.surchargeType === 'fixed' ? 'fixed' : 'percentage',
      value: Number(data.value || 0),
      currency: data.currency === 'USD' ? 'USD' : 'MXN',
      triggerCondition: String(data.triggerCondition || ''),
      appliesTo:
        data.appliesTo === 'cls' || data.appliesTo === 'port' || data.appliesTo === 'both'
          ? data.appliesTo
          : 'both',
      updatedAt: tsToIso(data.updatedAt),
    }));

    const pdaOpsRates: PdaOpsRateRecord[] = opsDocs.map(({ id, data }) => ({
      id,
      portId: String(data.portId || ''),
      portName: String(data.portName || ''),
      terminalId: String(data.terminalId || 'all'),
      terminalName: String(data.terminalName || 'Todas'),
      product: String(data.product || ''),
      vesselType: String(data.vesselType || 'ALL'),
      purpose: String(data.purpose || 'ALL'),
      opsRate: Number(data.opsRate || 0),
      opsRateUnit: String(data.opsRateUnit || 'MT/HR'),
      quantityUnit: String(data.quantityUnit || 'MT'),
      notes: String(data.notes || ''),
      updatedAt: tsToIso(data.updatedAt),
    }));

    return {
      catalogVersion,
      settings,
      ports,
      terminals,
      subterminals,
      clsClients,
      tariffs,
      surcharges,
      pdaOpsRates,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, metaPath);
  }
}

type BatchOp =
  | { type: 'set'; collectionName: string; id: string; data: Record<string, unknown> }
  | { type: 'delete'; collectionName: string; id: string };

async function commitOpsInChunks(ops: BatchOp[]): Promise<void> {
  for (let i = 0; i < ops.length; i += BATCH_OP_LIMIT) {
    const chunk = ops.slice(i, i + BATCH_OP_LIMIT);
    const batch = writeBatch(firestoreDb);
    for (const op of chunk) {
      const ref = doc(firestoreDb, op.collectionName, op.id);
      if (op.type === 'set') {
        batch.set(ref, op.data);
      } else {
        batch.delete(ref);
      }
    }
    await batch.commit();
  }
}

async function bumpCatalogVersionOnly(uid: string, fallbackSettings?: PortalSettings): Promise<void> {
  const metaRef = doc(firestoreDb, 'portal_catalog_meta', 'default');
  try {
    const snap = await getDoc(metaRef);
    if (snap.exists()) {
      const prevVer = Number((snap.data() as { catalogVersion?: number }).catalogVersion || 1);
      await updateDoc(metaRef, {
        catalogVersion: prevVer + 1,
        updatedByUid: uid,
        updatedAt: serverTimestamp(),
      });
    } else if (fallbackSettings) {
      await setDoc(metaRef, buildCatalogMetaPayload(fallbackSettings, 1, uid));
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, 'portal_catalog_meta/default');
  }
}

export async function publishFullCatalogToCloud(
  snapshot: Omit<CloudCatalogSnapshot, 'catalogVersion'>
): Promise<number> {
  const uid = requireVerifiedUid();
  if (!uid) {
    throw new Error('Debe iniciar sesión como Administrador con Google para publicar tarifas en la nube.');
  }

  try {
    const [
      metaSnap,
      existingPorts,
      existingTerms,
      existingSubs,
      existingCls,
      existingTariffs,
      existingSurcharges,
      existingOpsRates,
    ] = await Promise.all([
      getDoc(doc(firestoreDb, 'portal_catalog_meta', 'default')),
      getDocs(query(collection(firestoreDb, 'portal_ports'), limit(500))),
      getDocs(query(collection(firestoreDb, 'portal_terminals'), limit(500))),
      getDocs(query(collection(firestoreDb, 'portal_subterminals'), limit(500))),
      getDocs(query(collection(firestoreDb, 'portal_cls_clients'), limit(500))),
      getDocs(query(collection(firestoreDb, 'portal_tariffs'), limit(2000))),
      getDocs(query(collection(firestoreDb, 'portal_surcharges'), limit(500))),
      getDocs(query(collection(firestoreDb, 'portal_pda_ops_rates'), limit(500))),
    ]);

    const ops: BatchOp[] = [];

    const enqueueSync = <T,>(
      collectionName: string,
      existingIds: string[],
      items: T[],
      builder: (item: T) => { id: string; data: Record<string, unknown> },
      protectedIds: string[] = []
    ) => {
      const keepIds = new Set<string>(protectedIds);
      for (const item of items) {
        const built = builder(item);
        keepIds.add(built.id);
        ops.push({ type: 'set', collectionName, id: built.id, data: built.data });
      }
      for (const oldId of existingIds) {
        if (!keepIds.has(oldId)) {
          ops.push({ type: 'delete', collectionName, id: oldId });
        }
      }
    };

    enqueueSync(
      'portal_ports',
      existingPorts.docs.map((d) => d.id),
      snapshot.ports,
      (p) => buildPortPayload(p, uid)
    );
    enqueueSync(
      'portal_terminals',
      existingTerms.docs.map((d) => d.id),
      snapshot.terminals,
      (t) => buildTerminalPayload(t, uid)
    );
    enqueueSync(
      'portal_subterminals',
      existingSubs.docs.map((d) => d.id),
      snapshot.subterminals,
      (s) => buildSubterminalPayload(s, uid)
    );
    enqueueSync(
      'portal_cls_clients',
      existingCls.docs.map((d) => d.id),
      snapshot.clsClients,
      (c) => buildClsClientPayload(c, uid),
      ['cls-direct']
    );
    enqueueSync(
      'portal_tariffs',
      existingTariffs.docs.map((d) => d.id),
      snapshot.tariffs,
      (t) => buildTariffPayload(t, uid)
    );
    enqueueSync(
      'portal_surcharges',
      existingSurcharges.docs.map((d) => d.id),
      snapshot.surcharges,
      (s) => buildSurchargePayload(s, uid)
    );
    enqueueSync(
      'portal_pda_ops_rates',
      existingOpsRates.docs.map((d) => d.id),
      snapshot.pdaOpsRates,
      (r) => buildPdaOpsRatePayload(r, uid)
    );

    await commitOpsInChunks(ops);

    const prevVersion = metaSnap.exists()
      ? Number((metaSnap.data() as { catalogVersion?: number }).catalogVersion || 0)
      : 0;
    const nextVersion = prevVersion + 1;
    await setDoc(
      doc(firestoreDb, 'portal_catalog_meta', 'default'),
      buildCatalogMetaPayload(snapshot.settings, nextVersion, uid)
    );
    return nextVersion;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'portal_catalog_meta/default');
  }
}

export async function syncSingleTariffToCloud(
  tariff: TariffRecord,
  fallbackSettings?: PortalSettings
): Promise<void> {
  const uid = requireVerifiedUid();
  if (!uid) return;
  const built = buildTariffPayload(tariff, uid);
  const path = `portal_tariffs/${built.id}`;
  try {
    await setDoc(doc(firestoreDb, 'portal_tariffs', built.id), built.data);
    await bumpCatalogVersionOnly(uid, fallbackSettings);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteSingleTariffFromCloud(id: string): Promise<void> {
  const uid = requireVerifiedUid();
  if (!uid) return;
  const cleanId = sanitizeCloudId(id, 'tar');
  const path = `portal_tariffs/${cleanId}`;
  try {
    await deleteDoc(doc(firestoreDb, 'portal_tariffs', cleanId));
    await bumpCatalogVersionOnly(uid);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function syncSinglePortToCloud(port: PortRecord): Promise<void> {
  const uid = requireVerifiedUid();
  if (!uid) return;
  const built = buildPortPayload(port, uid);
  try {
    await setDoc(doc(firestoreDb, 'portal_ports', built.id), built.data);
    await bumpCatalogVersionOnly(uid);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `portal_ports/${built.id}`);
  }
}

export async function deleteSinglePortFromCloud(id: string): Promise<void> {
  const uid = requireVerifiedUid();
  if (!uid) return;
  const cleanId = sanitizeCloudId(id, 'port');
  try {
    await deleteDoc(doc(firestoreDb, 'portal_ports', cleanId));
    await bumpCatalogVersionOnly(uid);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `portal_ports/${cleanId}`);
  }
}

export async function syncSingleTerminalToCloud(terminal: TerminalRecord): Promise<void> {
  const uid = requireVerifiedUid();
  if (!uid) return;
  const built = buildTerminalPayload(terminal, uid);
  try {
    await setDoc(doc(firestoreDb, 'portal_terminals', built.id), built.data);
    await bumpCatalogVersionOnly(uid);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `portal_terminals/${built.id}`);
  }
}

export async function deleteSingleTerminalFromCloud(id: string): Promise<void> {
  const uid = requireVerifiedUid();
  if (!uid) return;
  const cleanId = sanitizeCloudId(id, 'term');
  try {
    await deleteDoc(doc(firestoreDb, 'portal_terminals', cleanId));
    await bumpCatalogVersionOnly(uid);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `portal_terminals/${cleanId}`);
  }
}

export async function syncSingleSubterminalToCloud(sub: SubterminalRecord): Promise<void> {
  const uid = requireVerifiedUid();
  if (!uid) return;
  const built = buildSubterminalPayload(sub, uid);
  try {
    await setDoc(doc(firestoreDb, 'portal_subterminals', built.id), built.data);
    await bumpCatalogVersionOnly(uid);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `portal_subterminals/${built.id}`);
  }
}

export async function deleteSingleSubterminalFromCloud(id: string): Promise<void> {
  const uid = requireVerifiedUid();
  if (!uid) return;
  const cleanId = sanitizeCloudId(id, 'sub');
  try {
    await deleteDoc(doc(firestoreDb, 'portal_subterminals', cleanId));
    await bumpCatalogVersionOnly(uid);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `portal_subterminals/${cleanId}`);
  }
}

export async function syncSingleClsClientToCloud(cls: ClsClientRecord): Promise<void> {
  const uid = requireVerifiedUid();
  if (!uid) return;
  const built = buildClsClientPayload(cls, uid);
  try {
    await setDoc(doc(firestoreDb, 'portal_cls_clients', built.id), built.data);
    await bumpCatalogVersionOnly(uid);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `portal_cls_clients/${built.id}`);
  }
}

export async function deleteSingleClsClientFromCloud(id: string): Promise<void> {
  const uid = requireVerifiedUid();
  if (!uid) return;
  const cleanId = sanitizeCloudId(id, 'cls');
  if (cleanId === 'cls-direct') return;
  try {
    await deleteDoc(doc(firestoreDb, 'portal_cls_clients', cleanId));
    await bumpCatalogVersionOnly(uid);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `portal_cls_clients/${cleanId}`);
  }
}

export async function syncSingleSurchargeToCloud(s: SurchargeRecord): Promise<void> {
  const uid = requireVerifiedUid();
  if (!uid) return;
  const built = buildSurchargePayload(s, uid);
  try {
    await setDoc(doc(firestoreDb, 'portal_surcharges', built.id), built.data);
    await bumpCatalogVersionOnly(uid);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `portal_surcharges/${built.id}`);
  }
}

export async function deleteSingleSurchargeFromCloud(id: string): Promise<void> {
  const uid = requireVerifiedUid();
  if (!uid) return;
  const cleanId = sanitizeCloudId(id, 'sur');
  try {
    await deleteDoc(doc(firestoreDb, 'portal_surcharges', cleanId));
    await bumpCatalogVersionOnly(uid);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `portal_surcharges/${cleanId}`);
  }
}

export async function syncSinglePdaOpsRateToCloud(r: PdaOpsRateRecord): Promise<void> {
  const uid = requireVerifiedUid();
  if (!uid) return;
  const built = buildPdaOpsRatePayload(r, uid);
  try {
    await setDoc(doc(firestoreDb, 'portal_pda_ops_rates', built.id), built.data);
    await bumpCatalogVersionOnly(uid);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `portal_pda_ops_rates/${built.id}`);
  }
}

export async function deleteSinglePdaOpsRateFromCloud(id: string): Promise<void> {
  const uid = requireVerifiedUid();
  if (!uid) return;
  const cleanId = sanitizeCloudId(id, 'opr');
  try {
    await deleteDoc(doc(firestoreDb, 'portal_pda_ops_rates', cleanId));
    await bumpCatalogVersionOnly(uid);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `portal_pda_ops_rates/${cleanId}`);
  }
}

export async function syncSettingsToCloud(settings: PortalSettings): Promise<void> {
  const uid = requireVerifiedUid();
  if (!uid) return;
  const metaRef = doc(firestoreDb, 'portal_catalog_meta', 'default');
  try {
    const snap = await getDoc(metaRef);
    const prevVersion = snap.exists()
      ? Number((snap.data() as { catalogVersion?: number }).catalogVersion || 0)
      : 0;
    await setDoc(metaRef, buildCatalogMetaPayload(settings, prevVersion + 1, uid));
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'portal_catalog_meta/default');
  }
}

export function subscribeCloudCatalogVersion(onVersion: (version: number) => void): () => void {
  const metaRef = doc(firestoreDb, 'portal_catalog_meta', 'default');
  return onSnapshot(
    metaRef,
    (snap) => {
      if (!snap.exists()) return;
      const version = Number((snap.data() as { catalogVersion?: number }).catalogVersion || 0);
      if (Number.isFinite(version) && version > 0) {
        onVersion(version);
      }
    },
    (error) => {
      // Non-fatal: catalog still loads via one-time fetch if listener cannot subscribe
      console.warn('Cloud catalog listener warning:', error.message);
    }
  );
}
