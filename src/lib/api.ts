import {
  deleteSingleClsClientFromCloud,
  deleteSinglePdaOpsRateFromCloud,
  deleteSinglePortFromCloud,
  deleteSingleSubterminalFromCloud,
  deleteSingleSurchargeFromCloud,
  deleteSingleTariffFromCloud,
  deleteSingleTerminalFromCloud,
  fetchCloudCatalogSnapshot,
  publishFullCatalogToCloud,
  syncSettingsToCloud,
  syncSingleClsClientToCloud,
  syncSinglePdaOpsRateToCloud,
  syncSinglePortToCloud,
  syncSingleSubterminalToCloud,
  syncSingleSurchargeToCloud,
  syncSingleTariffToCloud,
  syncSingleTerminalToCloud,
} from './firebaseCatalog';
import { getActiveAuthHeaders } from './customAuth';
import {
  deleteCloudPdaRecord,
  fetchCloudPdaConfig,
  fetchCloudPdaRecords,
  resetCloudPdaConfig,
  saveCloudPdaConfig,
  saveCloudPdaRecord,
  updateCloudPdaRecordLinks,
} from './firebasePda';
import { getStaticAgreementDataUrl, staticStore } from './staticLocalStore';
import type {
  AgreementRecord,
  BootstrapPayload,
  ClsClientRecord,
  DirectorySummary,
  PortalSettings,
  PortRecord,
  SubterminalRecord,
  SurchargeFormInput,
  SurchargeRecord,
  TariffFormInput,
  TariffRecord,
  TerminalRecord,
} from './types';

// Automatically detects whether an Express backend is reachable (/api/bootstrap returns JSON)
// or if the app is running as a static deployment (e.g. Vercel / GitHub Pages).
let backendMode: 'unknown' | 'express' | 'static' = 'unknown';

// Cloud catalog hydration state for shared Firestore persistence across Admin, Users, and Public views
let cloudHydrationPromise: Promise<number | null> | null = null;
let lastCloudCatalogVersion: number | null = null;
let lastHydratedIncludePrivate = false;

export function getLastCloudCatalogVersion(): number | null {
  return lastCloudCatalogVersion;
}

export async function ensureCloudCatalogHydrated(
  includePrivate = false,
  forceRefresh = false
): Promise<number | null> {
  if (
    !forceRefresh &&
    cloudHydrationPromise &&
    (!includePrivate || lastHydratedIncludePrivate)
  ) {
    return cloudHydrationPromise;
  }
  lastHydratedIncludePrivate = includePrivate;
  cloudHydrationPromise = (async () => {
    try {
      const snapshot = await fetchCloudCatalogSnapshot(includePrivate);
      if (snapshot) {
        staticStore.applyCloudSnapshot(snapshot);
        lastCloudCatalogVersion = snapshot.catalogVersion;
        return snapshot.catalogVersion;
      }
      lastCloudCatalogVersion = 0;
      return 0;
    } catch (err) {
      console.warn('Cloud catalog hydration fallback to local cache:', err);
      return lastCloudCatalogVersion;
    }
  })();
  return cloudHydrationPromise;
}

export async function publishCurrentCatalogToCloud(): Promise<{
  version: number;
  tariffCount: number;
  clsClientCount: number;
}> {
  if (backendMode === 'express') {
    const [boot, allTariffs, allSurcharges, allOpsRates] = await Promise.all([
      fetchBootstrap(),
      fetchTariffs(true),
      fetchSurcharges(),
      fetchPdaOpsRates().catch(() => []),
    ]);
    const version = await publishFullCatalogToCloud({
      settings: boot.settings,
      ports: boot.ports,
      terminals: boot.terminals,
      subterminals: boot.subterminals,
      clsClients: boot.clsClients,
      tariffs: allTariffs,
      surcharges: allSurcharges,
      pdaOpsRates: allOpsRates,
    });
    lastCloudCatalogVersion = version;
    return {
      version,
      tariffCount: allTariffs.length,
      clsClientCount: boot.clsClients.filter((c) => !c.isDirect).length,
    };
  }
  const snap = staticStore.exportCatalogSnapshot();
  const version = await publishFullCatalogToCloud(snap);
  lastCloudCatalogVersion = version;
  return {
    version,
    tariffCount: snap.tariffs.length,
    clsClientCount: snap.clsClients.filter((c) => !c.isDirect).length,
  };
}

async function mirrorFullCatalogBestEffort(): Promise<void> {
  try {
    await publishCurrentCatalogToCloud();
  } catch (err) {
    console.warn('Background cloud catalog sync skipped:', err);
  }
}

async function tryExpressRequest<T>(
  requestFn: () => Promise<Response>,
  staticFallback: () => T | Promise<T>
): Promise<T> {
  if (backendMode === 'static') {
    return staticFallback();
  }

  let res: Response;
  try {
    res = await requestFn();
  } catch {
    if (backendMode === 'unknown') {
      backendMode = 'static';
      return staticFallback();
    }
    throw new Error('No se pudo conectar con el servidor.');
  }

  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  const isJson = contentType.includes('application/json');

  // On static hosts (GitHub Pages), /api/* returns 404/405 HTML instead of JSON
  if (!isJson && (res.status === 404 || res.status === 405 || !res.ok)) {
    backendMode = 'static';
    return staticFallback();
  }

  if (backendMode === 'unknown' && isJson) {
    backendMode = 'express';
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg =
      typeof (data as { error?: unknown }).error === 'string'
        ? (data as { error: string }).error
        : `Error de servidor (${res.status})`;
    throw new Error(msg);
  }
  return data as T;
}

export function isStaticHostingMode(): boolean {
  return backendMode === 'static';
}

export function resolveAgreementFileUrl(
  agreementId: string,
  mode: 'download' | 'preview'
): string {
  if (backendMode === 'static') {
    const dataUrl = getStaticAgreementDataUrl(agreementId);
    if (dataUrl) return dataUrl;
  }
  return `/api/agreements/${encodeURIComponent(agreementId)}/${mode}`;
}

export async function fetchBootstrap(): Promise<BootstrapPayload> {
  return tryExpressRequest(
    () => fetch('/api/bootstrap'),
    async () => {
      await ensureCloudCatalogHydrated(lastHydratedIncludePrivate);
      return staticStore.bootstrap();
    }
  );
}

export async function fetchTariffs(includePrivate = true): Promise<TariffRecord[]> {
  const data = await tryExpressRequest<{ tariffs: TariffRecord[] }>(
    () => fetch(`/api/tariffs?includePrivate=${includePrivate ? 'true' : 'false'}`),
    async () => {
      await ensureCloudCatalogHydrated(lastHydratedIncludePrivate);
      return { tariffs: staticStore.fetchTariffs(includePrivate) };
    }
  );
  return data.tariffs;
}

export async function createTariff(
  input: TariffFormInput
): Promise<{ tariff: TariffRecord; summary: DirectorySummary }> {
  const result = await tryExpressRequest(
    () =>
      fetch('/api/tariffs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      }),
    async () => {
      const created = staticStore.createTariff(input);
      await syncSingleTariffToCloud(created.tariff, staticStore.exportCatalogSnapshot().settings).catch(
        (err) => console.warn('Cloud tariff sync skipped:', err)
      );
      return created;
    }
  );
  if (backendMode === 'express') {
    void syncSingleTariffToCloud(result.tariff).catch(() => {});
  }
  return result;
}

export async function updateTariff(
  id: string,
  input: TariffFormInput
): Promise<{ tariff: TariffRecord; summary: DirectorySummary }> {
  const result = await tryExpressRequest(
    () =>
      fetch(`/api/tariffs/${encodeURIComponent(id)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      }),
    async () => {
      const updated = staticStore.updateTariff(id, input);
      await syncSingleTariffToCloud(updated.tariff, staticStore.exportCatalogSnapshot().settings).catch(
        (err) => console.warn('Cloud tariff update sync skipped:', err)
      );
      return updated;
    }
  );
  if (backendMode === 'express') {
    void syncSingleTariffToCloud(result.tariff).catch(() => {});
  }
  return result;
}

export async function deleteTariff(
  id: string
): Promise<{ deleted: boolean; summary: DirectorySummary }> {
  const result = await tryExpressRequest(
    () => fetch(`/api/tariffs/${encodeURIComponent(id)}`, { method: 'DELETE' }),
    async () => {
      const removed = staticStore.deleteTariff(id);
      await deleteSingleTariffFromCloud(id).catch((err) =>
        console.warn('Cloud tariff delete sync skipped:', err)
      );
      return removed;
    }
  );
  if (backendMode === 'express') {
    void deleteSingleTariffFromCloud(id).catch(() => {});
  }
  return result;
}

export async function createPort(input: {
  name: string;
  code: string;
  state: string;
  coast: string;
  authority: string;
}): Promise<{ port: PortRecord; summary: DirectorySummary }> {
  const result = await tryExpressRequest(
    () =>
      fetch('/api/ports', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      }),
    async () => {
      const created = staticStore.createPort(input);
      await syncSinglePortToCloud(created.port).catch(() => {});
      return created;
    }
  );
  if (backendMode === 'express') {
    void syncSinglePortToCloud(result.port).catch(() => {});
  }
  return result;
}

export async function deletePort(
  id: string
): Promise<{ deleted: boolean; summary: DirectorySummary }> {
  const result = await tryExpressRequest(
    () => fetch(`/api/ports/${encodeURIComponent(id)}`, { method: 'DELETE' }),
    async () => {
      const removed = staticStore.deletePort(id);
      await deleteSinglePortFromCloud(id).catch(() => {});
      return removed;
    }
  );
  if (backendMode === 'express') {
    void deleteSinglePortFromCloud(id).catch(() => {});
  }
  return result;
}

export async function createTerminal(input: {
  portId: string;
  code: string;
  name: string;
  operator: string;
  specialty: string;
  berths: number;
  maxDraftM: number;
  notes: string;
}): Promise<{ terminal: TerminalRecord; summary: DirectorySummary }> {
  const result = await tryExpressRequest(
    () =>
      fetch('/api/terminals', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      }),
    async () => {
      const created = staticStore.createTerminal(input);
      await syncSingleTerminalToCloud(created.terminal).catch(() => {});
      return created;
    }
  );
  if (backendMode === 'express') {
    void syncSingleTerminalToCloud(result.terminal).catch(() => {});
  }
  return result;
}

export async function deleteTerminal(
  id: string
): Promise<{ deleted: boolean; summary: DirectorySummary }> {
  const result = await tryExpressRequest(
    () => fetch(`/api/terminals/${encodeURIComponent(id)}`, { method: 'DELETE' }),
    async () => {
      const removed = staticStore.deleteTerminal(id);
      await deleteSingleTerminalFromCloud(id).catch(() => {});
      return removed;
    }
  );
  if (backendMode === 'express') {
    void deleteSingleTerminalFromCloud(id).catch(() => {});
  }
  return result;
}

export async function createSubterminal(input: {
  portId: string;
  terminalId: string;
  code: string;
  name: string;
  berthPosition: string;
  notes: string;
}): Promise<{ subterminal: SubterminalRecord; summary: DirectorySummary }> {
  const result = await tryExpressRequest(
    () =>
      fetch('/api/subterminals', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      }),
    async () => {
      const created = staticStore.createSubterminal(input);
      await syncSingleSubterminalToCloud(created.subterminal).catch(() => {});
      return created;
    }
  );
  if (backendMode === 'express') {
    void syncSingleSubterminalToCloud(result.subterminal).catch(() => {});
  }
  return result;
}

export async function deleteSubterminal(
  id: string
): Promise<{ deleted: boolean; summary: DirectorySummary }> {
  const result = await tryExpressRequest(
    () => fetch(`/api/subterminals/${encodeURIComponent(id)}`, { method: 'DELETE' }),
    async () => {
      const removed = staticStore.deleteSubterminal(id);
      await deleteSingleSubterminalFromCloud(id).catch(() => {});
      return removed;
    }
  );
  if (backendMode === 'express') {
    void deleteSingleSubterminalFromCloud(id).catch(() => {});
  }
  return result;
}

export async function createClsClient(input: {
  code: string;
  name: string;
  category: string;
  contactEmail: string;
  billingCurrency: 'USD' | 'MXN';
  notes: string;
}): Promise<{ clsClient: ClsClientRecord; summary: DirectorySummary }> {
  const result = await tryExpressRequest(
    () =>
      fetch('/api/cls-clients', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      }),
    async () => {
      const created = staticStore.createClsClient(input);
      await syncSingleClsClientToCloud(created.clsClient).catch(() => {});
      return created;
    }
  );
  if (backendMode === 'express') {
    void syncSingleClsClientToCloud(result.clsClient).catch(() => {});
  }
  return result;
}

export async function deleteClsClient(
  id: string
): Promise<{ deleted: boolean; summary: DirectorySummary }> {
  const result = await tryExpressRequest(
    () => fetch(`/api/cls-clients/${encodeURIComponent(id)}`, { method: 'DELETE' }),
    async () => {
      const removed = staticStore.deleteClsClient(id);
      await deleteSingleClsClientFromCloud(id).catch(() => {});
      return removed;
    }
  );
  if (backendMode === 'express') {
    void deleteSingleClsClientFromCloud(id).catch(() => {});
  }
  return result;
}

export async function fetchSurcharges(): Promise<SurchargeRecord[]> {
  const data = await tryExpressRequest<{ surcharges: SurchargeRecord[] }>(
    () => fetch('/api/surcharges'),
    async () => {
      await ensureCloudCatalogHydrated(lastHydratedIncludePrivate);
      return { surcharges: staticStore.fetchSurcharges() };
    }
  );
  return data.surcharges;
}

export async function createSurcharge(
  input: SurchargeFormInput
): Promise<{ surcharge: SurchargeRecord; summary: DirectorySummary }> {
  const result = await tryExpressRequest(
    () =>
      fetch('/api/surcharges', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      }),
    async () => {
      const created = staticStore.createSurcharge(input);
      await syncSingleSurchargeToCloud(created.surcharge).catch(() => {});
      return created;
    }
  );
  if (backendMode === 'express') {
    void syncSingleSurchargeToCloud(result.surcharge).catch(() => {});
  }
  return result;
}

export async function deleteSurcharge(
  id: string
): Promise<{ deleted: boolean; summary: DirectorySummary }> {
  const result = await tryExpressRequest(
    () => fetch(`/api/surcharges/${encodeURIComponent(id)}`, { method: 'DELETE' }),
    async () => {
      const removed = staticStore.deleteSurcharge(id);
      await deleteSingleSurchargeFromCloud(id).catch(() => {});
      return removed;
    }
  );
  if (backendMode === 'express') {
    void deleteSingleSurchargeFromCloud(id).catch(() => {});
  }
  return result;
}

export async function fetchAgreements(publicOnly = false): Promise<AgreementRecord[]> {
  const data = await tryExpressRequest<{ agreements: AgreementRecord[] }>(
    () => fetch(`/api/agreements?publicOnly=${publicOnly ? 'true' : 'false'}`),
    () => ({ agreements: staticStore.fetchAgreements(publicOnly) })
  );
  return data.agreements;
}

export function uploadAgreementWithProgress(
  payload: {
    file: File;
    title: string;
    clsClientId: string;
    portId: string | null;
    cargoService: string;
    referenceCode: string;
    effectiveDate: string;
    expiryDate: string | null;
    isPublic: boolean;
  },
  onProgress: (percent: number) => void
): Promise<{ agreement: AgreementRecord; summary: DirectorySummary }> {
  if (backendMode === 'static') {
    return staticStore.uploadAgreement(payload, onProgress);
  }
  return new Promise((resolve, reject) => {
    const formData = new FormData();
    formData.append('file', payload.file);
    formData.append('title', payload.title);
    formData.append('clsClientId', payload.clsClientId);
    if (payload.portId) formData.append('portId', payload.portId);
    formData.append('cargoService', payload.cargoService);
    formData.append('referenceCode', payload.referenceCode);
    formData.append('effectiveDate', payload.effectiveDate);
    if (payload.expiryDate) formData.append('expiryDate', payload.expiryDate);
    formData.append('isPublic', payload.isPublic ? 'true' : 'false');

    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/agreements/upload', true);

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) {
        onProgress(Math.round((event.loaded / event.total) * 100));
      }
    };

    xhr.onload = () => {
      const contentType = (xhr.getResponseHeader('content-type') || '').toLowerCase();
      if (!contentType.includes('application/json') && (xhr.status === 404 || xhr.status === 405)) {
        backendMode = 'static';
        staticStore.uploadAgreement(payload, onProgress).then(resolve, reject);
        return;
      }
      try {
        const data = JSON.parse(xhr.responseText || '{}');
        if (xhr.status >= 200 && xhr.status < 300) {
          onProgress(100);
          resolve(data as { agreement: AgreementRecord; summary: DirectorySummary });
        } else {
          reject(new Error(data.error || `Error al subir archivo (${xhr.status})`));
        }
      } catch {
        reject(new Error('Respuesta inesperada al subir el documento.'));
      }
    };

    xhr.onerror = () => reject(new Error('Error de red al cargar el acuerdo CLS.'));
    xhr.send(formData);
  });
}

export async function toggleAgreementVisibility(
  id: string,
  isPublic: boolean
): Promise<{ agreement: AgreementRecord; summary: DirectorySummary }> {
  return tryExpressRequest(
    () =>
      fetch(`/api/agreements/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isPublic }),
      }),
    () => staticStore.toggleAgreementVisibility(id, isPublic)
  );
}

export async function deleteAgreement(
  id: string
): Promise<{ deleted: boolean; summary: DirectorySummary }> {
  return tryExpressRequest(
    () => fetch(`/api/agreements/${encodeURIComponent(id)}`, { method: 'DELETE' }),
    () => staticStore.deleteAgreement(id)
  );
}

export async function updatePortalSettings(
  input: Partial<PortalSettings>
): Promise<{ settings: PortalSettings }> {
  const result = await tryExpressRequest(
    () =>
      fetch('/api/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      }),
    async () => {
      const updated = staticStore.updateSettings(input);
      await syncSettingsToCloud(updated.settings).catch(() => {});
      return updated;
    }
  );
  if (backendMode === 'express') {
    void syncSettingsToCloud(result.settings).catch(() => {});
  }
  return result;
}

export async function uploadPortalMedia(
  file: File,
  target: 'hero' | 'logo'
): Promise<{ url: string; settings: PortalSettings }> {
  const formData = new FormData();
  formData.append('file', file);
  formData.append('target', target);
  return tryExpressRequest(
    () =>
      fetch('/api/settings/upload-media', {
        method: 'POST',
        body: formData,
      }),
    () => staticStore.uploadMedia(file, target)
  );
}

export async function importCsvText(csvText: string): Promise<{
  portsCreated: number;
  terminalsCreated: number;
  tariffsInserted: number;
  summary: DirectorySummary;
}> {
  const result = await tryExpressRequest(
    () =>
      fetch('/api/import/csv', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ csvText }),
      }),
    async () => {
      const imported = staticStore.importCsv(csvText);
      const version = await publishFullCatalogToCloud(staticStore.exportCatalogSnapshot());
      lastCloudCatalogVersion = version;
      return imported;
    }
  );
  if (backendMode === 'express') {
    void mirrorFullCatalogBestEffort();
  }
  return result;
}

export async function fetchSheetsBridgeScript(): Promise<{ script: string }> {
  return tryExpressRequest(
    () => fetch('/api/sheets/script'),
    () => ({
      script:
        '// En GitHub Pages utilice la conexión directa con Google Sheets (OAuth) desde el botón "Conectar Google Sheets".',
    })
  );
}

export async function pushPortalToSheets(bridgeUrl: string): Promise<{
  ok: boolean;
  spreadsheetUrl?: string;
  counts?: Record<string, number>;
  message: string;
  settings: PortalSettings;
}> {
  return tryExpressRequest(
    () =>
      fetch('/api/sheets/push', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bridgeUrl }),
      }),
    () => {
      throw new Error(
        'El puente Apps Script requiere servidor Node. En GitHub Pages use la conexión directa de Google Sheets (OAuth).'
      );
    }
  );
}

export async function pullSheetsIntoPortal(bridgeUrl: string): Promise<{
  ok: boolean;
  updatedTariffs: number;
  insertedTariffs: number;
  updatedClsClients: number;
  message: string;
  settings: PortalSettings;
  summary: DirectorySummary;
}> {
  return tryExpressRequest(
    () =>
      fetch('/api/sheets/pull', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bridgeUrl }),
      }),
    () => {
      throw new Error(
        'El puente Apps Script requiere servidor Node. En GitHub Pages use la conexión directa de Google Sheets (OAuth).'
      );
    }
  );
}

export async function importLiveGoogleSheets(payload: {
  spreadsheetUrl: string;
  replaceExisting: boolean;
  tabs: Array<{
    title: string;
    target: string;
    rows: Array<Record<string, unknown>>;
  }>;
}): Promise<{
  ok: boolean;
  counts: {
    portTariffs: number;
    agency: number;
    husbandry: number;
    crewChange: number;
    clsTariffs: number;
    clsClientsCreated: number;
    portsCreated: number;
    terminalsCreated: number;
    productRates?: number;
  };
  settings: PortalSettings;
  summary: DirectorySummary;
}> {
  const result = await tryExpressRequest(
    () =>
      fetch('/api/sheets/import-live', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      }),
    async () => {
      const imported = staticStore.importLiveGoogleSheets(payload);
      const version = await publishFullCatalogToCloud(staticStore.exportCatalogSnapshot());
      lastCloudCatalogVersion = version;
      return imported;
    }
  );
  if (backendMode === 'express') {
    void mirrorFullCatalogBestEffort();
  }
  return result;
}

export async function fetchPdaConfig(): Promise<import('./pdaTypes').PdaWorkspaceConfig | null> {
  const cloudCfg = await fetchCloudPdaConfig().catch(() => null);
  if (cloudCfg) return cloudCfg;
  const data = await tryExpressRequest<{ config: import('./pdaTypes').PdaWorkspaceConfig | null }>(
    () => fetch('/api/pda/config'),
    () => ({ config: staticStore.fetchPdaConfig() })
  );
  return data.config;
}

export async function savePdaConfig(
  config: import('./pdaTypes').PdaWorkspaceConfig,
  role: string
): Promise<import('./pdaTypes').PdaWorkspaceConfig> {
  const headers = await getActiveAuthHeaders({
    'Content-Type': 'application/json',
    'x-portal-role': role,
  });
  const data = await tryExpressRequest<{ config: import('./pdaTypes').PdaWorkspaceConfig }>(
    () =>
      fetch('/api/pda/config', {
        method: 'PUT',
        headers,
        body: JSON.stringify({ config }),
      }),
    () => ({ config: staticStore.savePdaConfig(config) })
  );
  if (role === 'admin') {
    await saveCloudPdaConfig(data.config).catch((err) =>
      console.warn('Cloud PDA config sync warning:', err)
    );
  }
  return data.config;
}

export async function resetPdaConfig(role: string): Promise<void> {
  const headers = await getActiveAuthHeaders({ 'x-portal-role': role });
  await tryExpressRequest(
    () =>
      fetch('/api/pda/config', {
        method: 'DELETE',
        headers,
      }),
    () => {
      staticStore.resetPdaConfig();
      return { reset: true };
    }
  );
  if (role === 'admin') {
    await resetCloudPdaConfig().catch((err) =>
      console.warn('Cloud PDA config reset warning:', err)
    );
  }
}

export async function fetchPdaRecords(): Promise<import('./pdaTypes').PdaSavedRecord[]> {
  const headers = await getActiveAuthHeaders();
  const [cloudRecs, localRecs] = await Promise.all([
    fetchCloudPdaRecords().catch(() => null),
    tryExpressRequest<{ records: import('./pdaTypes').PdaSavedRecord[] }>(
      () => fetch('/api/pda/records', { headers }),
      () => ({ records: staticStore.fetchPdaRecords() })
    )
      .then((d) => d.records)
      .catch(() => [] as import('./pdaTypes').PdaSavedRecord[]),
  ]);
  if (cloudRecs && cloudRecs.length > 0) {
    const byId = new Map<string, import('./pdaTypes').PdaSavedRecord>();
    for (const r of localRecs) byId.set(r.id, r);
    for (const r of cloudRecs) byId.set(r.id, r);
    return Array.from(byId.values()).sort((a, b) =>
      (b.updatedAt || b.createdAt).localeCompare(a.updatedAt || a.createdAt)
    );
  }
  return localRecs;
}

export async function savePdaRecord(
  payload: Omit<import('./pdaTypes').PdaSavedRecord, 'id' | 'createdAt' | 'updatedAt'>,
  role: string
): Promise<{
  record: import('./pdaTypes').PdaSavedRecord;
  opsRate: import('./pdaTypes').PdaOpsRateRecord | null;
}> {
  const headers = await getActiveAuthHeaders({
    'Content-Type': 'application/json',
    'x-portal-role': role,
  });
  const result = await tryExpressRequest(
    () =>
      fetch('/api/pda/records', {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
      }),
    async () => {
      const saved = staticStore.savePdaRecord(payload);
      if (role === 'admin' && saved.opsRate) {
        await syncSinglePdaOpsRateToCloud(saved.opsRate).catch(() => {});
      }
      return role === 'admin' ? saved : { record: saved.record, opsRate: null };
    }
  );
  await saveCloudPdaRecord(result.record).catch((err) =>
    console.warn('Cloud PDA record sync warning:', err)
  );
  if (backendMode === 'express' && role === 'admin' && result.opsRate) {
    void syncSinglePdaOpsRateToCloud(result.opsRate).catch(() => {});
  }
  return result;
}

export async function savePdaDriveFolder(
  folderUrl: string,
  folderName: string,
  role: string
): Promise<{ pdaDriveFolderUrl: string; pdaDriveFolderName: string }> {
  const headers = await getActiveAuthHeaders({
    'Content-Type': 'application/json',
    'x-portal-role': role,
  });
  const res = await tryExpressRequest(
    () =>
      fetch('/api/pda/drive-folder', {
        method: 'PUT',
        headers,
        body: JSON.stringify({ folderUrl, folderName }),
      }),
    () => staticStore.savePdaDriveFolder(folderUrl, folderName)
  );
  return res;
}

export async function updatePdaRecordLinks(
  id: string,
  links: { sheetUrl?: string | null; drivePdfUrl?: string | null; driveFolderId?: string | null },
  role: string
): Promise<import('./pdaTypes').PdaSavedRecord> {
  const headers = await getActiveAuthHeaders({
    'Content-Type': 'application/json',
    'x-portal-role': role,
  });
  const data = await tryExpressRequest<{ record: import('./pdaTypes').PdaSavedRecord }>(
    () =>
      fetch(`/api/pda/records/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers,
        body: JSON.stringify(links),
      }),
    () => ({ record: staticStore.updatePdaRecordLinks(id, links) })
  );
  await updateCloudPdaRecordLinks(id, links).catch((err) =>
    console.warn('Cloud PDA links sync warning:', err)
  );
  return data.record;
}

export async function deletePdaRecord(id: string, role: string): Promise<void> {
  if (role !== 'admin') {
    throw new Error('Solo el Administrador puede eliminar PDAs.');
  }
  const headers = await getActiveAuthHeaders({ 'x-portal-role': role });
  await tryExpressRequest(
    () =>
      fetch(`/api/pda/records/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers,
      }),
    () => {
      staticStore.deletePdaRecord(id);
      return { deleted: true };
    }
  );
  await deleteCloudPdaRecord(id).catch((err) =>
    console.warn('Cloud PDA delete sync warning:', err)
  );
}

export async function fetchPdaOpsRates(): Promise<import('./pdaTypes').PdaOpsRateRecord[]> {
  const data = await tryExpressRequest<{ opsRates: import('./pdaTypes').PdaOpsRateRecord[] }>(
    () => fetch('/api/pda/ops-rates'),
    async () => {
      await ensureCloudCatalogHydrated(lastHydratedIncludePrivate);
      return { opsRates: staticStore.fetchPdaOpsRates() };
    }
  );
  return data.opsRates;
}

export async function upsertPdaOpsRate(
  input: {
    portId: string;
    portName?: string;
    terminalId?: string;
    terminalName?: string;
    product: string;
    vesselType?: string;
    purpose?: string;
    opsRate: number;
    opsRateUnit?: string;
    quantityUnit?: string;
    notes?: string;
  },
  role: string
): Promise<import('./pdaTypes').PdaOpsRateRecord> {
  const headers = await getActiveAuthHeaders({
    'Content-Type': 'application/json',
    'x-portal-role': role,
  });
  const data = await tryExpressRequest<{ opsRate: import('./pdaTypes').PdaOpsRateRecord }>(
    () =>
      fetch('/api/pda/ops-rates', {
        method: 'PUT',
        headers,
        body: JSON.stringify(input),
      }),
    async () => {
      const saved = staticStore.upsertPdaOpsRate(input);
      await syncSinglePdaOpsRateToCloud(saved).catch(() => {});
      return { opsRate: saved };
    }
  );
  if (backendMode === 'express') {
    void syncSinglePdaOpsRateToCloud(data.opsRate).catch(() => {});
  }
  return data.opsRate;
}

export async function deletePdaOpsRate(id: string, role: string): Promise<void> {
  const headers = await getActiveAuthHeaders({ 'x-portal-role': role });
  await tryExpressRequest(
    () =>
      fetch(`/api/pda/ops-rates/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers,
      }),
    async () => {
      staticStore.deletePdaOpsRate(id);
      await deleteSinglePdaOpsRateFromCloud(id).catch(() => {});
      return { deleted: true };
    }
  );
  if (backendMode === 'express') {
    void deleteSinglePdaOpsRateFromCloud(id).catch(() => {});
  }
}
