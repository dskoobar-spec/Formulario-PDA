import { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  AlertTriangle,
  ArrowDownToLine,
  ArrowUpFromLine,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  FileSpreadsheet,
  Folder,
  FolderOpen,
  Link2,
  Loader2,
  LogOut,
  RefreshCw,
  Upload,
} from 'lucide-react';
import { PRIMARY_ADMIN_EMAIL } from '../lib/accessLinks';
import { importLiveGoogleSheets, updatePortalSettings } from '../lib/api';
import {
  clearCachedGoogleAccessToken,
  formatGoogleAuthError,
  getCachedGoogleAccessToken,
  getCurrentFirebaseUser,
  getGoogleCloudAudienceUrl,
  isGoogleVerificationBlockedError,
  signInWithGoogleWorkspace,
  signOutGoogleWorkspace,
  subscribeGoogleAuthState,
} from '../lib/googleAuth';
import {
  DEFAULT_TARIFF_DRIVE_FOLDER_ID,
  DEFAULT_TARIFF_DRIVE_FOLDER_URL,
  extractDriveFolderId,
  extractSpreadsheetId,
  isDriveFolderMime,
  isExcelOrCsvMime,
  isGoogleSpreadsheetMime,
  listFilesInDriveFolder,
  listGoogleSpreadsheets,
  parseLocalExcelWorkbook,
  parseTabRows,
  readDriveExcelOrCsvWorkbook,
  readFullGoogleWorkbook,
  readSharedGoogleSheetWithoutOAuth,
  writePortalToGoogleSheet,
  type DiscoveredGoogleWorkbook,
  type DriveFileItem,
  type SheetImportTarget,
} from '../lib/googleSheetsClient';
import type { PdaOpsRateRecord, PdaSavedRecord } from '../lib/pdaTypes';
import type { ClsClientRecord, PortalSettings, TariffRecord } from '../lib/types';
import { classifyDedicatedService } from './ServiceTariffsTab';

interface MobilePdaSheetsViewProps {
  settings: PortalSettings;
  allTariffs: TariffRecord[];
  clsClients: ClsClientRecord[];
  pdaRecords: PdaSavedRecord[];
  opsRates: PdaOpsRateRecord[];
  totalPorts: number;
  onImported: (summaryMessage: string) => Promise<void>;
  onMasterSheetUrlSaved: (settings: PortalSettings) => void;
}

const TARGET_OPTIONS: Array<{ value: SheetImportTarget; label: string }> = [
  { value: 'port_tariffs', label: 'Tarifas Portuarias (PDA)' },
  { value: 'agency', label: 'Agenciamiento (PDA)' },
  { value: 'husbandry', label: 'Husbandry Services (PDA)' },
  { value: 'crew_change', label: 'Crew Change (PDA)' },
  { value: 'cls_tariffs', label: 'Tarifas CLS (PDA)' },
  { value: 'product_rates', label: 'Rates por Producto y Puerto' },
  { value: 'skip', label: 'Omitir esta pestaña' },
];

export function MobilePdaSheetsView({
  settings,
  allTariffs,
  clsClients,
  pdaRecords,
  opsRates,
  totalPorts,
  onImported,
  onMasterSheetUrlSaved,
}: MobilePdaSheetsViewProps) {
  const [googleUser, setGoogleUser] = useState<User | null>(() => getCurrentFirebaseUser());
  const [accessToken, setAccessToken] = useState<string | null>(() =>
    getCachedGoogleAccessToken()
  );

  const [urlInput, setUrlInput] = useState(
    settings.sheetsSpreadsheetUrl || DEFAULT_TARIFF_DRIVE_FOLDER_URL
  );
  const [directSheetUrl, setDirectSheetUrl] = useState(() =>
    settings.sheetsSpreadsheetUrl?.includes('/spreadsheets/d/')
      ? settings.sheetsSpreadsheetUrl
      : ''
  );
  const [activeFolderName, setActiveFolderName] = useState('Carpeta Tarifario Drive');
  const [folderFiles, setFolderFiles] = useState<DriveFileItem[]>([]);
  const [recentFiles, setRecentFiles] = useState<DriveFileItem[]>([]);

  const [workbook, setWorkbook] = useState<DiscoveredGoogleWorkbook | null>(null);
  const [tabTargets, setTabTargets] = useState<Record<string, SheetImportTarget>>({});
  const [previewTabTitle, setPreviewTabTitle] = useState<string | null>(null);
  const [replaceExisting, setReplaceExisting] = useState(true);

  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [oauth403Blocked, setOauth403Blocked] = useState(false);
  const [copiedAdminEmail, setCopiedAdminEmail] = useState(false);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [confirmWriteOpen, setConfirmWriteOpen] = useState(false);

  useEffect(() => {
    const unsub = subscribeGoogleAuthState((u) => {
      setGoogleUser(u);
      if (!u) {
        setAccessToken(null);
        setFolderFiles([]);
        setRecentFiles([]);
        setWorkbook(null);
      }
    });
    return unsub;
  }, []);

  function applyDiscoveredWorkbook(discovered: DiscoveredGoogleWorkbook) {
    setWorkbook(discovered);
    if (discovered.spreadsheetUrl) setUrlInput(discovered.spreadsheetUrl);
    const initialTargets: Record<string, SheetImportTarget> = {};
    for (const tab of discovered.tabs) {
      initialTargets[tab.title] = tab.suggestedTarget;
    }
    setTabTargets(initialTargets);
    setPreviewTabTitle(discovered.tabs[0]?.title ?? null);
  }

  async function openDriveFolder(token: string, folderId: string) {
    setBusyAction('drive');
    setError(null);
    try {
      const [{ folderName, files }, recents] = await Promise.all([
        listFilesInDriveFolder(token, folderId),
        listGoogleSpreadsheets(token).catch(() => [] as DriveFileItem[]),
      ]);
      setActiveFolderName(folderName);
      setFolderFiles(files);
      setRecentFiles(recents);

      const firstTariffFile = files.find(
        (f) => isGoogleSpreadsheetMime(f.mimeType) || isExcelOrCsvMime(f.mimeType, f.name)
      );
      if (firstTariffFile) {
        await handleOpenDriveFile(firstTariffFile, token);
      }
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'No se pudo leer la carpeta de Google Drive.';
      if (msg.includes('expiró')) {
        clearCachedGoogleAccessToken();
        setAccessToken(null);
      }
      setError(msg);
    } finally {
      setBusyAction(null);
    }
  }

  async function handleSignIn() {
    setBusyAction('auth');
    setError(null);
    setOauth403Blocked(false);
    setSuccessMsg(null);
    try {
      const session = await signInWithGoogleWorkspace();
      setGoogleUser(session.user);
      setAccessToken(session.accessToken);
      const folderId = extractDriveFolderId(urlInput) || DEFAULT_TARIFF_DRIVE_FOLDER_ID;
      await openDriveFolder(session.accessToken, folderId);
    } catch (err) {
      setOauth403Blocked(isGoogleVerificationBlockedError(err));
      setError(
        formatGoogleAuthError(err, { allowLocalExcelHint: true, isWorkspaceOAuth: true })
      );
    } finally {
      setBusyAction(null);
    }
  }

  async function handleReadDirectSheetLink() {
    if (!directSheetUrl.trim()) {
      setError('Pegue el enlace completo de su Google Sheet para leer las tarifas.');
      return;
    }
    setBusyAction('direct');
    setError(null);
    setOauth403Blocked(false);
    setSuccessMsg(null);
    try {
      const discovered = await readSharedGoogleSheetWithoutOAuth(directSheetUrl.trim());
      applyDiscoveredWorkbook(discovered);
      setSuccessMsg(
        `Google Sheet leído correctamente (${discovered.tabs.length} pestañas detectadas). Revise el mapeo y pulse "Importar tarifas a la PDA".`
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'No se pudo leer el Google Sheet desde el enlace proporcionado.'
      );
    } finally {
      setBusyAction(null);
    }
  }

  async function handleCopyAdminEmail() {
    try {
      await navigator.clipboard.writeText(PRIMARY_ADMIN_EMAIL);
      setCopiedAdminEmail(true);
      setTimeout(() => setCopiedAdminEmail(false), 2000);
    } catch {
      // Clipboard fallback not needed; email is displayed inline
    }
  }

  async function handleSignOut() {
    setBusyAction('signout');
    try {
      await signOutGoogleWorkspace();
      setGoogleUser(null);
      setAccessToken(null);
      setFolderFiles([]);
      setRecentFiles([]);
      setWorkbook(null);
      setSuccessMsg(null);
      setError(null);
    } finally {
      setBusyAction(null);
    }
  }

  async function handleOpenDriveFile(file: DriveFileItem, tokenOverride?: string) {
    const token = tokenOverride || accessToken;
    if (!token) return;

    if (isDriveFolderMime(file.mimeType)) {
      setUrlInput(`https://drive.google.com/drive/folders/${file.id}`);
      await openDriveFolder(token, file.id);
      return;
    }

    setBusyAction('read');
    setError(null);
    setSuccessMsg(null);
    try {
      if (isGoogleSpreadsheetMime(file.mimeType)) {
        const discovered = await readFullGoogleWorkbook(token, file.id);
        applyDiscoveredWorkbook(discovered);
      } else if (isExcelOrCsvMime(file.mimeType, file.name)) {
        const discovered = await readDriveExcelOrCsvWorkbook(token, file);
        applyDiscoveredWorkbook(discovered);
      } else {
        setError(`"${file.name}" no es una hoja de Google Sheets ni Excel/CSV.`);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : `No se pudo leer "${file.name}".`;
      if (msg.includes('expiró')) {
        clearCachedGoogleAccessToken();
        setAccessToken(null);
      }
      setError(msg);
    } finally {
      setBusyAction(null);
    }
  }

  async function handleInspectInputUrl() {
    if (!accessToken) {
      setError('Inicie sesión con Google primero para abrir carpetas o archivos de Drive.');
      return;
    }
    const folderId = extractDriveFolderId(urlInput);
    if (folderId) {
      await openDriveFolder(accessToken, folderId);
      return;
    }
    const sheetId = extractSpreadsheetId(urlInput);
    if (sheetId) {
      setBusyAction('read');
      setError(null);
      try {
        const discovered = await readFullGoogleWorkbook(accessToken, sheetId);
        applyDiscoveredWorkbook(discovered);
      } catch (err) {
        try {
          const discovered = await readDriveExcelOrCsvWorkbook(accessToken, {
            id: sheetId,
            name: 'Tarifario Drive',
            webViewLink: urlInput,
          });
          applyDiscoveredWorkbook(discovered);
        } catch {
          setError(err instanceof Error ? err.message : 'No se pudo leer el archivo indicado.');
        }
      } finally {
        setBusyAction(null);
      }
      return;
    }
    setError('Pegue una URL de carpeta de Google Drive o una hoja de Google Sheets.');
  }

  async function handleLocalExcelUpload(file: File) {
    setBusyAction('read');
    setError(null);
    setSuccessMsg(null);
    try {
      const discovered = await parseLocalExcelWorkbook(file);
      applyDiscoveredWorkbook(discovered);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo leer el archivo Excel.');
    } finally {
      setBusyAction(null);
    }
  }

  async function handleImportIntoPortal() {
    if (!workbook) return;
    const selectedTabs = workbook.tabs
      .map((tab) => {
        const chosenTarget = tabTargets[tab.title] ?? tab.suggestedTarget;
        const rowsToImport =
          chosenTarget !== 'skip' && tab.rawValues && chosenTarget !== tab.suggestedTarget
            ? parseTabRows(tab.title, tab.rawValues, chosenTarget).parsedRows
            : tab.parsedRows;
        return {
          title: tab.title,
          target: chosenTarget,
          rows: rowsToImport as unknown as Array<Record<string, unknown>>,
        };
      })
      .filter((t) => t.target !== 'skip' && t.rows.length > 0);

    if (selectedTabs.length === 0) {
      setError('No hay pestañas seleccionadas con filas válidas para importar.');
      return;
    }

    setBusyAction('import');
    setError(null);
    setSuccessMsg(null);
    try {
      const res = await importLiveGoogleSheets({
        spreadsheetUrl: workbook.spreadsheetUrl,
        replaceExisting,
        tabs: selectedTabs,
      });
      if (res.settings) onMasterSheetUrlSaved(res.settings);
      const totalImported =
        res.counts.portTariffs +
        res.counts.agency +
        res.counts.husbandry +
        res.counts.crewChange +
        res.counts.clsTariffs;
      const ratesCount = res.counts.productRates ?? 0;
      const summaryText = `Tarifas actualizadas para la PDA: ${totalImported} tarifas cargadas${ratesCount > 0 ? ` y ${ratesCount} rates operativos` : ''}.`;
      setSuccessMsg(summaryText);
      await onImported(summaryText);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al importar datos al motor PDA.');
    } finally {
      setBusyAction(null);
    }
  }

  const portTariffs = allTariffs.filter((t) => t.tariffCategory === 'port');
  const directServiceTariffs = allTariffs.filter(
    (t) => t.tariffCategory === 'cls' && t.clsClientId === 'cls-direct'
  );
  const agencyTariffs = directServiceTariffs.filter((t) => classifyDedicatedService(t) === 'agency');
  const husbandryTariffs = directServiceTariffs.filter(
    (t) => classifyDedicatedService(t) === 'husbandry'
  );
  const crewChangeTariffs = directServiceTariffs.filter(
    (t) => classifyDedicatedService(t) === 'crew_change'
  );
  const clsClientTariffs = allTariffs.filter(
    (t) => t.tariffCategory === 'cls' && t.clsClientId !== 'cls-direct'
  );

  async function handleConfirmWriteToSheet() {
    if (
      !accessToken ||
      !workbook ||
      (workbook.sourceKind !== 'google_sheet' && workbook.sourceKind !== 'drive_excel')
    ) {
      return;
    }
    setConfirmWriteOpen(false);
    setBusyAction('write');
    setError(null);
    setSuccessMsg(null);
    try {
      const result = await writePortalToGoogleSheet(accessToken, workbook.spreadsheetId, {
        portTariffs,
        agencyTariffs,
        husbandryTariffs,
        crewChangeTariffs,
        clsTariffs: clsClientTariffs,
        clsClients,
        pdaRecords,
        opsRates,
      });
      if (workbook.spreadsheetUrl) {
        const updated = await updatePortalSettings({
          sheetsSpreadsheetUrl: workbook.spreadsheetUrl,
        }).catch(() => null);
        if (updated?.settings) onMasterSheetUrlSaved(updated.settings);
      }
      setSuccessMsg(
        `Libro maestro "${workbook.title}" sincronizado (${result.totalRows} filas escritas en ${result.tabsWritten.join(', ')}).`
      );
      const refreshed =
        workbook.sourceKind === 'drive_excel'
          ? await readDriveExcelOrCsvWorkbook(accessToken, {
              id: workbook.spreadsheetId,
              name: workbook.title,
              webViewLink: workbook.spreadsheetUrl,
            })
          : await readFullGoogleWorkbook(accessToken, workbook.spreadsheetId);
      applyDiscoveredWorkbook(refreshed);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al escribir en Google Sheets.');
    } finally {
      setBusyAction(null);
    }
  }

  const activePreviewTab = workbook?.tabs.find((t) => t.title === previewTabTitle) ?? null;

  return (
    <div className="space-y-4">
      {/* BBVA Navy Header with Live Tariff Feed Summary */}
      <div className="bg-gradient-to-r from-[#072146] to-[#004481] text-white px-4 py-5 sm:px-6 lg:rounded-3xl shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-lg font-bold text-white">Conexión Google Sheets</h1>
            <p className="text-xs text-[#B8D4F0]">
              Fuente de tarifas en vivo para la calculadora PDA (Google Sheets, Drive y Excel)
            </p>
          </div>
          {settings.sheetsSpreadsheetUrl && (
            <a
              href={settings.sheetsSpreadsheetUrl}
              target="_blank"
              rel="noreferrer"
              className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-white/14 px-3.5 text-xs font-semibold text-white hover:bg-white/22 whitespace-nowrap"
            >
              <ExternalLink className="h-3.5 w-3.5 text-[#2DCCCD]" aria-hidden="true" />
              Abrir libro vinculado
            </a>
          )}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-white/15">
          <div>
            <div className="text-[11px] text-[#A6C8EB]">Tarifas en motor PDA</div>
            <div className="font-mono text-lg font-bold tabular-nums">{allTariffs.length}</div>
          </div>
          <div>
            <div className="text-[11px] text-[#A6C8EB]">Puertos</div>
            <div className="font-mono text-lg font-bold text-[#2DCCCD] tabular-nums">
              {totalPorts}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-[#A6C8EB]">Acuerdos CLS</div>
            <div className="font-mono text-lg font-bold tabular-nums">
              {clsClients.filter((c) => !c.isDirect).length}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-[#A6C8EB]">Rates Ops</div>
            <div className="font-mono text-lg font-bold tabular-nums">{opsRates.length}</div>
          </div>
        </div>
      </div>

      {/* Main Content */}
      <div className="px-4 sm:px-6 lg:px-0 space-y-4">
        {!accessToken ? (
          <div className="space-y-4">
            {/* Direct Shared Google Sheet Link Card (Works without OAuth / Zero 403) */}
            <div className="bg-white rounded-2xl border border-[#028484]/30 p-5 sm:p-6 shadow-[0_1px_3px_rgba(7,33,70,0.05)] space-y-3.5">
              <div className="space-y-1">
                <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#028484]">
                  <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Lectura directa sin permisos OAuth (Recomendado en Vercel)
                </div>
                <h2 className="text-base font-bold text-[#072146]">
                  Leer Google Sheet por enlace compartido
                </h2>
                <p className="text-xs text-[#5A6B7C] leading-relaxed">
                  Pegue el enlace de su hoja de cálculo de Google Sheets (con acceso &ldquo;Cualquier persona con el enlace: Lector&rdquo;) para importar todas las pestañas de tarifas al motor PDA al instante, sin necesidad de verificación de Google.
                </p>
              </div>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  id="bbva-direct-sheet-url"
                  type="url"
                  value={directSheetUrl}
                  onChange={(e) => setDirectSheetUrl(e.target.value)}
                  placeholder="https://docs.google.com/spreadsheets/d/..."
                  className="flex-1 min-h-[44px] rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] px-3.5 font-mono text-xs text-[#072146] focus:border-[#028484] focus:bg-white focus:outline-none"
                />
                <button
                  type="button"
                  disabled={Boolean(busyAction) || !directSheetUrl.trim()}
                  onClick={() => void handleReadDirectSheetLink()}
                  className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#028484] hover:bg-[#026E6E] px-5 text-xs font-semibold text-white disabled:opacity-50 cursor-pointer shrink-0"
                >
                  {busyAction === 'direct' ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />
                  )}
                  {busyAction === 'direct' ? 'Leyendo hoja...' : 'Leer Google Sheet ahora'}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              {/* Google Workspace OAuth Card */}
              <div className="lg:col-span-7 bg-white rounded-2xl border border-[#E2E8F0] p-6 shadow-[0_1px_3px_rgba(7,33,70,0.05)] space-y-4 flex flex-col justify-center">
                <div className="space-y-1.5">
                  <div className="text-xs font-semibold text-[#028484]">
                    Conexión completa con Google Drive y Sheets
                  </div>
                  <h2 className="text-base font-bold text-[#072146]">
                    Conectar cuenta Google (lectura y escritura)
                  </h2>
                  <p className="text-xs text-[#5A6B7C] leading-relaxed">
                    Inicie sesión con Google para explorar carpetas privadas en Drive, abrir archivos protegidos y sincronizar cambios de regreso a su libro maestro.
                  </p>
                </div>

                <div>
                  <button
                    type="button"
                    id="google-signin-btn"
                    disabled={busyAction === 'auth'}
                    onClick={() => void handleSignIn()}
                    className="min-h-[46px] inline-flex items-center justify-center gap-3 rounded-xl border border-[#CBD5E1] bg-white px-5 py-2.5 text-sm font-semibold text-[#072146] shadow-sm hover:bg-[#F8FAFC] transition-colors disabled:opacity-60 cursor-pointer"
                  >
                    {busyAction === 'auth' ? (
                      <Loader2 className="h-5 w-5 animate-spin text-[#1973B8]" aria-hidden="true" />
                    ) : (
                      <svg className="h-5 w-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                        <path
                          fill="#4285F4"
                          d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                        />
                        <path
                          fill="#34A853"
                          d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                        />
                        <path
                          fill="#FBBC05"
                          d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                        />
                        <path
                          fill="#EA4335"
                          d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                        />
                      </svg>
                    )}
                    <span>
                      {busyAction === 'auth' ? 'Conectando...' : 'Iniciar sesión con Google'}
                    </span>
                  </button>
                </div>
              </div>

              {/* Local Excel Upload Card */}
              <div className="lg:col-span-5 bg-white rounded-2xl border border-[#E2E8F0] p-6 shadow-[0_1px_3px_rgba(7,33,70,0.05)] space-y-4 flex flex-col justify-center">
                <div className="space-y-1.5">
                  <div className="text-xs font-semibold text-[#1973B8]">Carga local directa</div>
                  <h2 className="text-base font-bold text-[#072146]">
                    Subir Excel (.xlsx) o CSV
                  </h2>
                  <p className="text-xs text-[#5A6B7C] leading-relaxed">
                    Cargue su archivo Excel desde el teléfono o computadora para actualizar las tarifas de la PDA al instante.
                  </p>
                </div>
                <div>
                  <label className="min-h-[46px] inline-flex items-center gap-2 rounded-xl bg-[#1973B8] hover:bg-[#1464A5] px-5 text-xs font-semibold text-white cursor-pointer">
                    <Upload className="h-4 w-4" aria-hidden="true" />
                    Seleccionar .xlsx / .xls / .csv
                    <input
                      type="file"
                      accept=".xlsx,.xls,.csv"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) void handleLocalExcelUpload(f);
                      }}
                      className="hidden"
                    />
                  </label>
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div className="bg-white rounded-2xl border border-[#E2E8F0] p-4 sm:p-5 shadow-[0_1px_3px_rgba(7,33,70,0.05)] space-y-4">
            {/* Connected Account Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#028484]/25 bg-[#F0FDFD] px-4 py-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#072146]">
                <CheckCircle2 className="h-4 w-4 text-[#028484] shrink-0" aria-hidden="true" />
                <span>
                  Conectado: {googleUser?.email || googleUser?.displayName || 'Cuenta Google'}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={Boolean(busyAction)}
                  onClick={() => {
                    setUrlInput(DEFAULT_TARIFF_DRIVE_FOLDER_URL);
                    if (accessToken)
                      void openDriveFolder(accessToken, DEFAULT_TARIFF_DRIVE_FOLDER_ID);
                  }}
                  className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border border-[#CBD5E1] bg-white px-3 text-xs font-semibold text-[#072146] hover:bg-[#F4F6F9] cursor-pointer"
                >
                  <FolderOpen className="h-3.5 w-3.5 text-[#1973B8]" aria-hidden="true" />
                  Carpeta Tarifario
                </button>
                <button
                  type="button"
                  disabled={Boolean(busyAction)}
                  onClick={() => {
                    const folderId =
                      extractDriveFolderId(urlInput) || DEFAULT_TARIFF_DRIVE_FOLDER_ID;
                    if (accessToken) void openDriveFolder(accessToken, folderId);
                  }}
                  className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border border-[#CBD5E1] bg-white px-3 text-xs font-semibold text-[#072146] hover:bg-[#F4F6F9] cursor-pointer"
                >
                  <RefreshCw className="h-3.5 w-3.5 text-[#1973B8]" aria-hidden="true" />
                  Actualizar
                </button>
                <button
                  type="button"
                  disabled={Boolean(busyAction)}
                  onClick={() => void handleSignOut()}
                  className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border border-[#FECACA] bg-white px-3 text-xs font-semibold text-[#DC2626] hover:bg-[#FEF2F2] cursor-pointer"
                >
                  <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                  Salir
                </button>
              </div>
            </div>

            {/* URL Bar */}
            <div className="space-y-1.5">
              <label htmlFor="bbva-sheet-url" className="block text-xs font-semibold text-[#475569]">
                URL de Carpeta de Google Drive o Google Sheet
              </label>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  id="bbva-sheet-url"
                  type="text"
                  value={urlInput}
                  onChange={(e) => setUrlInput(e.target.value)}
                  placeholder="https://docs.google.com/spreadsheets/d/..."
                  className="flex-1 min-h-[44px] rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] px-3.5 font-mono text-xs text-[#072146] focus:border-[#1973B8] focus:bg-white focus:outline-none"
                />
                <button
                  type="button"
                  disabled={Boolean(busyAction) || !urlInput.trim()}
                  onClick={() => void handleInspectInputUrl()}
                  className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#1973B8] hover:bg-[#1464A5] px-5 text-xs font-semibold text-white disabled:opacity-50 cursor-pointer shrink-0"
                >
                  {busyAction === 'read' || busyAction === 'drive' ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <FolderOpen className="h-4 w-4" aria-hidden="true" />
                  )}
                  Abrir / Leer
                </button>
              </div>
            </div>

            {/* Folder / Recent Files */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#072146]">
                  Archivos en &ldquo;{activeFolderName}&rdquo; ({folderFiles.length})
                </span>
                <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1973B8] hover:underline cursor-pointer">
                  <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                  Subir Excel local
                  <input
                    type="file"
                    accept=".xlsx,.xls,.csv"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void handleLocalExcelUpload(f);
                    }}
                    className="hidden"
                  />
                </label>
              </div>

              {(folderFiles.length > 0 ? folderFiles : recentFiles).length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-48 overflow-y-auto pr-1">
                  {(folderFiles.length > 0 ? folderFiles : recentFiles).map((file) => {
                    const selected = workbook?.spreadsheetId === file.id;
                    const isFolder = isDriveFolderMime(file.mimeType);
                    return (
                      <button
                        key={file.id}
                        type="button"
                        disabled={Boolean(busyAction)}
                        onClick={() => void handleOpenDriveFile(file)}
                        className={`min-h-[54px] flex items-center justify-between gap-2 rounded-xl border p-3 text-left transition-colors cursor-pointer ${
                          selected
                            ? 'border-[#1973B8] bg-[#EBF4FC] text-[#072146]'
                            : 'border-[#E2E8F0] bg-[#F8FAFC] text-[#334155] hover:border-[#1973B8]/50'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="truncate text-xs font-bold">{file.name}</div>
                          <div className="font-mono text-[10px] text-[#64748B]">
                            {isFolder ? 'Carpeta' : 'Hoja / Excel'}
                            {file.modifiedTime ? ` · ${file.modifiedTime.slice(0, 10)}` : ''}
                          </div>
                        </div>
                        {isFolder ? (
                          <Folder className="h-4 w-4 shrink-0 text-[#1973B8]" aria-hidden="true" />
                        ) : (
                          <FileSpreadsheet
                            className="h-4 w-4 shrink-0 text-[#028484]"
                            aria-hidden="true"
                          />
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Discovered Workbook Mapping & Import */}
        {workbook && (
          <div className="bg-white rounded-2xl border border-[#E2E8F0] p-4 sm:p-5 shadow-[0_1px_3px_rgba(7,33,70,0.05)] space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#EEF2F6]">
              <div>
                <div className="text-xs font-semibold text-[#028484]">
                  Libro detectado · {workbook.tabs.length} pestañas
                </div>
                <h3 className="text-base font-bold text-[#072146]">{workbook.title}</h3>
              </div>
              {workbook.spreadsheetUrl && (
                <a
                  href={workbook.spreadsheetUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#1973B8] hover:underline"
                >
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  Abrir en Drive
                </a>
              )}
            </div>

            <div className="divide-y divide-[#EEF2F6] rounded-xl border border-[#E2E8F0]">
              {workbook.tabs.map((tab) => {
                const target = tabTargets[tab.title] ?? tab.suggestedTarget;
                return (
                  <div
                    key={`${tab.sheetId}-${tab.title}`}
                    className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                  >
                    <button
                      type="button"
                      onClick={() => setPreviewTabTitle(tab.title)}
                      className="text-left min-w-0 flex-1 cursor-pointer"
                    >
                      <div className="text-sm font-semibold text-[#072146]">
                        {tab.title}{' '}
                        <span className="font-mono text-xs text-[#5A6B7C] tabular-nums">
                          ({tab.parsedRows.length} filas)
                        </span>
                      </div>
                      {tab.headers.length > 0 && (
                        <div className="text-[11px] font-mono text-[#64748B] truncate">
                          {tab.headers.filter(Boolean).slice(0, 6).join(' · ')}
                        </div>
                      )}
                    </button>

                    <select
                      aria-label={`Destino de ${tab.title}`}
                      value={target}
                      onChange={(e) => {
                        const nextTarget = e.target.value as SheetImportTarget;
                        setTabTargets((prev) => ({ ...prev, [tab.title]: nextTarget }));
                        if (tab.rawValues && nextTarget !== 'skip') {
                          const reparsed = parseTabRows(tab.title, tab.rawValues, nextTarget);
                          setWorkbook((prev) =>
                            prev
                              ? {
                                  ...prev,
                                  tabs: prev.tabs.map((item) =>
                                    item.title === tab.title
                                      ? {
                                          ...item,
                                          suggestedTarget: nextTarget,
                                          headers: reparsed.headers,
                                          parsedRows: reparsed.parsedRows,
                                          sampleRawRows: reparsed.sampleRawRows,
                                        }
                                      : item
                                  ),
                                }
                              : prev
                          );
                        }
                      }}
                      className="min-h-[40px] rounded-xl border border-[#CBD5E1] bg-white px-3 text-xs font-semibold text-[#072146]"
                    >
                      {TARGET_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                );
              })}
            </div>

            {activePreviewTab && activePreviewTab.sampleRawRows.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-xs font-semibold text-[#475569]">
                  Vista previa · {activePreviewTab.title}
                </div>
                <div className="overflow-x-auto rounded-xl border border-[#E2E8F0]">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[#475569]">
                        {activePreviewTab.headers.slice(0, 6).map((h, i) => (
                          <th key={i} className="px-3 py-2 font-semibold whitespace-nowrap">
                            {h || `Col ${i + 1}`}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EEF2F6] text-[#072146]">
                      {activePreviewTab.sampleRawRows.map((row, rIdx) => (
                        <tr key={rIdx}>
                          {activePreviewTab.headers.slice(0, 6).map((_, cIdx) => (
                            <td
                              key={cIdx}
                              className="px-3 py-2 whitespace-nowrap max-w-[180px] truncate"
                            >
                              {row[cIdx] ?? ''}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            <div className="pt-2 border-t border-[#EEF2F6] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <label className="inline-flex items-center gap-2 text-xs text-[#475569] cursor-pointer">
                <input
                  type="checkbox"
                  checked={replaceExisting}
                  onChange={(e) => setReplaceExisting(e.target.checked)}
                  className="h-4 w-4 rounded accent-[#1973B8]"
                />
                Reemplazar tarifas anteriores (evita duplicados)
              </label>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={Boolean(busyAction)}
                  onClick={() => void handleImportIntoPortal()}
                  className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl bg-[#1973B8] hover:bg-[#1464A5] px-5 text-xs font-semibold text-white disabled:opacity-50 cursor-pointer"
                >
                  {busyAction === 'import' ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <ArrowDownToLine className="h-4 w-4" aria-hidden="true" />
                  )}
                  Importar tarifas a la PDA
                </button>

                {(workbook.sourceKind === 'google_sheet' ||
                  workbook.sourceKind === 'drive_excel') &&
                  accessToken && (
                    <button
                      type="button"
                      disabled={Boolean(busyAction)}
                      onClick={() => setConfirmWriteOpen(true)}
                      className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl border border-[#1973B8]/40 bg-[#EBF4FC] px-4 text-xs font-semibold text-[#004481] hover:bg-[#D8EBF9] disabled:opacity-50 cursor-pointer"
                    >
                      {busyAction === 'write' ? (
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      ) : (
                        <ArrowUpFromLine className="h-4 w-4" aria-hidden="true" />
                      )}
                      Sincronizar → Sheets
                    </button>
                  )}
              </div>
            </div>
          </div>
        )}

        {error && (
          <div className="rounded-2xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-3.5 text-xs font-medium text-[#B91C1C] space-y-3">
            <div>{error}</div>
            {oauth403Blocked && (
              <div className="rounded-xl border border-[#FCA5A5] bg-white p-3.5 text-[#072146] space-y-2.5">
                <div className="text-xs font-bold text-[#072146]">
                  Cómo desbloquear Google Drive / Sheets (Error 403: access_denied) en 30 segundos:
                </div>
                <ol className="list-decimal list-inside text-[11px] text-[#475569] space-y-1 leading-relaxed">
                  <li>
                    Abre <strong>Google Cloud Console → Público (Audience)</strong> con el botón de abajo.
                  </li>
                  <li>
                    En la sección <strong>Usuarios de prueba (Test users)</strong>, haz clic en <strong>+ Add users</strong> y agrega tu correo{' '}
                    <span className="font-mono font-semibold text-[#072146]">{PRIMARY_ADMIN_EMAIL}</span> (y cualquier otro correo que use Drive).
                  </li>
                  <li>
                    Guarda y vuelve aquí. Mientras tanto, puedes usar <strong>Leer Google Sheet por enlace compartido</strong> arriba sin esperar.
                  </li>
                </ol>
                <div className="flex flex-wrap items-center gap-2 pt-0.5">
                  <button
                    type="button"
                    onClick={() => void handleCopyAdminEmail()}
                    className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] px-3 text-xs font-semibold text-[#072146] hover:bg-[#EEF2F6] cursor-pointer"
                  >
                    {copiedAdminEmail ? (
                      <Check className="h-3.5 w-3.5 text-[#028484]" aria-hidden="true" />
                    ) : (
                      <Copy className="h-3.5 w-3.5 text-[#1973B8]" aria-hidden="true" />
                    )}
                    {copiedAdminEmail ? 'Correo copiado' : `Copiar ${PRIMARY_ADMIN_EMAIL}`}
                  </button>
                  <a
                    href={getGoogleCloudAudienceUrl()}
                    target="_blank"
                    rel="noreferrer"
                    className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-[#072146] hover:bg-[#004481] px-3.5 text-xs font-semibold text-white"
                  >
                    <ExternalLink className="h-3.5 w-3.5 text-[#2DCCCD]" aria-hidden="true" />
                    Abrir Google Cloud Console (Usuarios de prueba)
                  </a>
                </div>
              </div>
            )}
          </div>
        )}

        {successMsg && (
          <div className="rounded-2xl border border-[#99F6E4] bg-[#F0FDFD] px-4 py-3 text-xs font-semibold text-[#0F766E]">
            {successMsg}
          </div>
        )}
      </div>

      {/* Confirmation Dialog before writing back to Google Sheets */}
      {confirmWriteOpen && workbook && (
        <div
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="bbva-confirm-write-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#072146]/60 p-4 backdrop-blur-sm"
        >
          <div className="w-full max-w-md rounded-2xl bg-white p-6 space-y-4 shadow-2xl">
            <div className="flex items-start gap-3">
              <AlertTriangle
                className="h-5 w-5 text-[#1973B8] shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <div className="space-y-1">
                <h3
                  id="bbva-confirm-write-title"
                  className="text-base font-bold text-[#072146]"
                >
                  Confirmar escritura en Google Sheets
                </h3>
                <p className="text-xs text-[#5A6B7C] leading-relaxed">
                  Se actualizará el libro maestro{' '}
                  <strong className="text-[#072146]">{workbook.title}</strong> con las tarifas, historial de PDAs ({pdaRecords.length}) y rates operativos ({opsRates.length}).
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmWriteOpen(false)}
                className="min-h-[42px] px-4 rounded-xl border border-[#CBD5E1] text-xs font-semibold text-[#475569] hover:text-[#072146] cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmWriteToSheet()}
                className="min-h-[42px] px-4 rounded-xl bg-[#1973B8] text-xs font-semibold text-white hover:bg-[#1464A5] cursor-pointer"
              >
                Confirmar y Escribir
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
