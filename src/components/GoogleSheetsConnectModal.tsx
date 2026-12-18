import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownToLine,
  ArrowUpFromLine,
  CheckCircle2,
  ExternalLink,
  FileSpreadsheet,
  Folder,
  FolderOpen,
  Loader2,
  LogOut,
  RefreshCw,
  Upload,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import { importLiveGoogleSheets, updatePortalSettings } from '../lib/api';
import {
  clearCachedGoogleAccessToken,
  formatGoogleAuthError,
  getCachedGoogleAccessToken,
  getCurrentFirebaseUser,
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
  writePortalToGoogleSheet,
  type DiscoveredGoogleWorkbook,
  type DriveFileItem,
  type SheetImportTarget,
} from '../lib/googleSheetsClient';
import { classifyDedicatedService } from './ServiceTariffsTab';
import type { PdaOpsRateRecord, PdaSavedRecord } from '../lib/pdaTypes';
import type { ClsClientRecord, PortalSettings, TariffRecord } from '../lib/types';

interface GoogleSheetsConnectModalProps {
  open: boolean;
  defaultSpreadsheetUrl: string;
  allTariffs: TariffRecord[];
  clsClients: ClsClientRecord[];
  pdaRecords: PdaSavedRecord[];
  opsRates: PdaOpsRateRecord[];
  onClose: () => void;
  onImported: (summaryMessage: string) => Promise<void>;
  onMasterSheetUrlSaved?: (settings: PortalSettings) => void;
}

const TARGET_OPTIONS: Array<{ value: SheetImportTarget; label: string }> = [
  { value: 'port_tariffs', label: 'Hoja: Gastos Portuarios' },
  { value: 'agency', label: 'Hoja: Agenciamiento' },
  { value: 'husbandry', label: 'Hoja: Husbandry Services' },
  { value: 'crew_change', label: 'Hoja: Crew Change' },
  { value: 'cls_tariffs', label: 'Hoja: Tarifas CLS' },
  { value: 'product_rates', label: 'Hoja: Rates por Producto y Puerto' },
  { value: 'skip', label: 'Omitir esta pestaña' },
];

export function GoogleSheetsConnectModal({
  open,
  defaultSpreadsheetUrl,
  allTariffs,
  clsClients,
  pdaRecords,
  opsRates,
  onClose,
  onImported,
  onMasterSheetUrlSaved,
}: GoogleSheetsConnectModalProps) {
  const [googleUser, setGoogleUser] = useState<User | null>(() => getCurrentFirebaseUser());
  const [accessToken, setAccessToken] = useState<string | null>(() => getCachedGoogleAccessToken());

  const [urlInput, setUrlInput] = useState(
    defaultSpreadsheetUrl || DEFAULT_TARIFF_DRIVE_FOLDER_URL
  );
  const [activeFolderName, setActiveFolderName] = useState<string>('Carpeta Tarifario Drive');
  const [folderFiles, setFolderFiles] = useState<DriveFileItem[]>([]);
  const [recentFiles, setRecentFiles] = useState<DriveFileItem[]>([]);

  const [workbook, setWorkbook] = useState<DiscoveredGoogleWorkbook | null>(null);
  const [tabTargets, setTabTargets] = useState<Record<string, SheetImportTarget>>({});
  const [previewTabTitle, setPreviewTabTitle] = useState<string | null>(null);
  const [replaceExisting, setReplaceExisting] = useState(true);

  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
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

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busyAction) {
        if (confirmWriteOpen) {
          setConfirmWriteOpen(false);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, busyAction, confirmWriteOpen, onClose]);

  if (!open) return null;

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

      // Auto-open the first spreadsheet/Excel file inside the folder for 1-click convenience!
      const firstTariffFile = files.find(
        (f) => isGoogleSpreadsheetMime(f.mimeType) || isExcelOrCsvMime(f.mimeType, f.name)
      );
      if (firstTariffFile) {
        await handleOpenDriveFile(firstTariffFile, token);
      }
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'No se pudo leer la carpeta de Google Drive.';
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
    setSuccessMsg(null);
    try {
      const session = await signInWithGoogleWorkspace();
      setGoogleUser(session.user);
      setAccessToken(session.accessToken);
      const folderId =
        extractDriveFolderId(urlInput) || DEFAULT_TARIFF_DRIVE_FOLDER_ID;
      await openDriveFolder(session.accessToken, folderId);
    } catch (err) {
      setError(formatGoogleAuthError(err, { allowLocalExcelHint: true }));
    } finally {
      setBusyAction(null);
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
      const msg =
        err instanceof Error ? err.message : `No se pudo leer "${file.name}".`;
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
      setError('Inicie sesión con Google primero para abrir carpetas o archivos de Google Drive.');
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
        // Fallback: try reading as Drive Excel file if user pasted /file/d/...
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
      if (res.settings) {
        onMasterSheetUrlSaved?.(res.settings);
      }
      const totalImported =
        res.counts.portTariffs +
        res.counts.agency +
        res.counts.husbandry +
        res.counts.crewChange +
        res.counts.clsTariffs;
      const ratesCount = res.counts.productRates ?? 0;
      const summaryText = `Importadas ${totalImported} tarifas (${res.counts.portTariffs} Portuarias, ${res.counts.agency} Agenciamiento, ${res.counts.husbandry} Husbandry, ${res.counts.crewChange} Crew Change, ${res.counts.clsTariffs} CLS)${ratesCount > 0 ? ` y ${ratesCount} rates de producto por puerto` : ''}.`;
      setSuccessMsg(summaryText);
      await onImported(summaryText);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al importar datos al portal.');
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
        if (updated?.settings) {
          onMasterSheetUrlSaved?.(updated.settings);
        }
      }
      setSuccessMsg(
        `Libro maestro sincronizado ("${workbook.title}"): ${result.totalRows} filas escritas en ${result.tabsWritten.join(', ')}. Este libro queda vinculado en tiempo real para Tarifas, Historial PDA y Rates por Producto/Puerto.`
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
      setError(err instanceof Error ? err.message : 'Error al escribir en el libro de Google Drive.');
    } finally {
      setBusyAction(null);
    }
  }

  const activePreviewTab = workbook?.tabs.find((t) => t.title === previewTabTitle) ?? null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="gsheets-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
    >
      <div className="w-full max-w-5xl rounded-2xl border border-white/15 bg-[#0C131D] shadow-2xl overflow-hidden max-h-[92vh] flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 bg-[#0F1824] px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#2DD4BF]/15 text-[#2DD4BF] border border-[#2DD4BF]/30">
              <FileSpreadsheet className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h2 id="gsheets-modal-title" className="font-display text-lg font-semibold text-white">
                Conexión en Vivo · Carpeta Drive, Google Sheets y Excel (.xlsx)
              </h2>
              <p className="text-xs text-[#8FA0B5]">
                Libro único maestro en Google Drive: sincroniza Tarifas, Clientes CLS, Historial PDA y Rates por Producto/Puerto en un solo Google Sheet.
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Cerrar conexión Google Sheets"
            onClick={onClose}
            className="rounded-lg p-1.5 text-[#8FA0B5] hover:bg-white/5 hover:text-white cursor-pointer"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* Body */}
        <div className="overflow-y-auto p-6 space-y-6">
          {!accessToken ? (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              {/* Primary: Google Workspace OAuth for Drive Folder */}
              <div className="lg:col-span-7 rounded-2xl border border-[#2DD4BF]/30 bg-[#070B10] p-6 text-center space-y-4 flex flex-col justify-center">
                <div className="space-y-1.5">
                  <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#2DD4BF]">
                    Carpeta Drive Pre-configurada
                  </div>
                  <h3 className="font-display text-base font-semibold text-white">
                    Abrir su Carpeta de Tarifario en Google Drive
                  </h3>
                  <p className="text-xs text-[#8FA0B5] leading-relaxed">
                    Al iniciar sesión con su cuenta Google, el portal abrirá automáticamente su carpeta <span className="font-mono text-white/90">.../folders/13w9m2F5...</span> y leerá tanto Google Sheets como archivos Excel (.xlsx) con todas sus pestañas.
                  </p>
                </div>

                {/* Official Sign in with Google button */}
                <div className="flex justify-center pt-1">
                  <button
                    type="button"
                    id="google-signin-btn"
                    disabled={busyAction === 'auth'}
                    onClick={() => void handleSignIn()}
                    className="inline-flex items-center justify-center gap-3 rounded-lg border border-[#747775] bg-white px-5 py-2.5 text-sm font-medium text-[#1F1F1F] shadow-sm hover:bg-[#F8FAFC] active:bg-[#F1F5F9] transition-colors disabled:opacity-60 cursor-pointer"
                  >
                    {busyAction === 'auth' ? (
                      <Loader2 className="h-5 w-5 animate-spin text-[#4285F4]" aria-hidden="true" />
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
                    <span>{busyAction === 'auth' ? 'Conectando...' : 'Sign in with Google'}</span>
                  </button>
                </div>
              </div>

              {/* Instant Local Excel (.xlsx / .csv) Multi-Sheet Upload */}
              <div className="lg:col-span-5 rounded-2xl border border-white/10 bg-[#070B10] p-6 text-center space-y-4 flex flex-col justify-center">
                <div className="space-y-1.5">
                  <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#C6A15B]">
                    Carga Local Instantánea
                  </div>
                  <h3 className="font-display text-base font-semibold text-white">
                    Subir Libro Excel (.xlsx) o CSV
                  </h3>
                  <p className="text-xs text-[#8FA0B5] leading-relaxed">
                    También puede cargar directamente su archivo Excel completo desde su equipo para importar todas sus pestañas en un solo paso.
                  </p>
                </div>
                <div className="flex justify-center">
                  <label className="inline-flex items-center gap-2 rounded-lg border border-[#C6A15B]/50 bg-[#C6A15B]/15 px-4 py-2.5 text-xs font-semibold text-[#E3C890] hover:bg-[#C6A15B]/25 cursor-pointer">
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
          ) : (
            <>
              {/* Connected Account Bar */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#2DD4BF]/30 bg-[#2DD4BF]/10 px-4 py-3">
                <div className="flex items-center gap-2.5 text-xs">
                  <CheckCircle2 className="h-4 w-4 text-[#2DD4BF] shrink-0" aria-hidden="true" />
                  <span className="text-white font-semibold">
                    Conectado como {googleUser?.email || googleUser?.displayName || 'Cuenta Google'}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={Boolean(busyAction)}
                    onClick={() => {
                      setUrlInput(DEFAULT_TARIFF_DRIVE_FOLDER_URL);
                      if (accessToken) void openDriveFolder(accessToken, DEFAULT_TARIFF_DRIVE_FOLDER_ID);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#2DD4BF]/40 bg-[#070B10] px-3 py-1.5 text-xs font-medium text-[#2DD4BF] hover:border-[#2DD4BF] cursor-pointer"
                  >
                    <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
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
                    className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-[#070B10] px-3 py-1.5 text-xs font-medium text-white hover:border-white/30 cursor-pointer"
                  >
                    <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                    Actualizar
                  </button>
                  <button
                    type="button"
                    disabled={Boolean(busyAction)}
                    onClick={() => void handleSignOut()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-[#070B10] px-3 py-1.5 text-xs font-medium text-[#CBD5E1] hover:text-white cursor-pointer"
                  >
                    <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                    Desconectar
                  </button>
                </div>
              </div>

              {/* URL Bar (accepts Drive Folder OR Spreadsheet URL) */}
              <div className="space-y-2">
                <label htmlFor="live-sheet-url" className="block text-xs font-semibold text-[#B2C2D4]">
                  URL de Carpeta de Google Drive o Archivo de Google Sheets
                </label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    id="live-sheet-url"
                    type="text"
                    value={urlInput}
                    onChange={(e) => setUrlInput(e.target.value)}
                    placeholder="https://drive.google.com/drive/folders/... o https://docs.google.com/spreadsheets/d/..."
                    className="flex-1 rounded-lg border border-white/15 bg-[#070B10] px-3.5 py-2 font-mono text-xs text-white placeholder-[#64748B] focus:border-[#C6A15B] focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={Boolean(busyAction) || !urlInput.trim()}
                    onClick={() => void handleInspectInputUrl()}
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#C6A15B] px-4 py-2 text-xs font-semibold text-[#070B10] hover:bg-[#D5B26E] disabled:opacity-50 cursor-pointer shrink-0"
                  >
                    {busyAction === 'read' || busyAction === 'drive' ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    Abrir / Leer
                  </button>
                </div>
              </div>

              {/* Files Inside Selected Drive Folder */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#2DD4BF]">
                    Archivos en &ldquo;{activeFolderName}&rdquo; ({folderFiles.length})
                  </span>
                  <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#E3C890] hover:underline cursor-pointer">
                    <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                    Subir Excel local (.xlsx)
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

                {folderFiles.length > 0 ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-44 overflow-y-auto pr-1">
                    {folderFiles.map((file) => {
                      const selected = workbook?.spreadsheetId === file.id;
                      const isFolder = isDriveFolderMime(file.mimeType);
                      const isSheet = isGoogleSpreadsheetMime(file.mimeType);
                      const isExcel = isExcelOrCsvMime(file.mimeType, file.name);
                      return (
                        <button
                          key={file.id}
                          type="button"
                          disabled={Boolean(busyAction)}
                          onClick={() => void handleOpenDriveFile(file)}
                          className={`flex items-center justify-between gap-2 rounded-xl border p-3 text-left transition-colors cursor-pointer ${
                            selected
                              ? 'border-[#C6A15B] bg-[#C6A15B]/15 text-white'
                              : 'border-white/10 bg-[#070B10] text-[#CBD5E1] hover:border-white/25 hover:text-white'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="truncate text-xs font-semibold">{file.name}</div>
                            <div className="font-mono text-[10px] text-[#64748B]">
                              {isFolder
                                ? 'Carpeta'
                                : isSheet
                                  ? 'Google Sheet'
                                  : isExcel
                                    ? 'Excel / CSV'
                                    : 'Archivo'}{' '}
                              {file.modifiedTime ? `· ${file.modifiedTime.slice(0, 10)}` : ''}
                            </div>
                          </div>
                          {isFolder ? (
                            <Folder className="h-4 w-4 shrink-0 text-[#C6A15B]" aria-hidden="true" />
                          ) : (
                            <FileSpreadsheet
                              className={`h-4 w-4 shrink-0 ${
                                selected ? 'text-[#C6A15B]' : 'text-[#2DD4BF]'
                              }`}
                              aria-hidden="true"
                            />
                          )}
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  recentFiles.length > 0 && (
                    <div className="space-y-2">
                      <div className="text-[11px] text-[#8FA0B5]">
                        Hojas recientes en su Google Drive:
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-40 overflow-y-auto">
                        {recentFiles.map((file) => (
                          <button
                            key={file.id}
                            type="button"
                            disabled={Boolean(busyAction)}
                            onClick={() => void handleOpenDriveFile(file)}
                            className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#070B10] p-3 text-left text-[#CBD5E1] hover:border-white/25 hover:text-white cursor-pointer"
                          >
                            <div className="min-w-0">
                              <div className="truncate text-xs font-semibold">{file.name}</div>
                              <div className="font-mono text-[10px] text-[#64748B]">
                                {file.modifiedTime?.slice(0, 10)}
                              </div>
                            </div>
                            <FileSpreadsheet className="h-4 w-4 shrink-0 text-[#2DD4BF]" aria-hidden="true" />
                          </button>
                        ))}
                      </div>
                    </div>
                  )
                )}
              </div>
            </>
          )}

          {/* Step 3: Discovered Tabs & Live Preview (works for Google Sheets, Drive Excel, AND Local Excel!) */}
          {workbook && (
            <div className="rounded-2xl border border-white/10 bg-[#070B10] p-5 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/10 pb-4">
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#2DD4BF]">
                    Libro leído · {workbook.tabs.length} pestañas detectadas
                  </div>
                  <h3 className="font-display text-base font-semibold text-white">
                    {workbook.title}
                  </h3>
                </div>
                {workbook.spreadsheetUrl && (
                  <a
                    href={workbook.spreadsheetUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-[#C6A15B] hover:underline"
                  >
                    <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                    Abrir en Google Drive
                  </a>
                )}
              </div>

              {/* Per-tab Destination Mapping */}
              <div className="space-y-2">
                <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#8FA0B5]">
                  Asigne cada pestaña de su libro a la hoja correspondiente del portal
                </div>
                <div className="divide-y divide-white/10 rounded-xl border border-white/10 bg-[#0C131D]">
                  {workbook.tabs.map((tab) => {
                    const target = tabTargets[tab.title] ?? tab.suggestedTarget;
                    const isPreviewing = previewTabTitle === tab.title;
                    return (
                      <div
                        key={`${tab.sheetId}-${tab.title}`}
                        className="flex flex-col md:flex-row md:items-center justify-between gap-3 px-4 py-3"
                      >
                        <div className="min-w-0 flex-1">
                          <button
                            type="button"
                            onClick={() => setPreviewTabTitle(tab.title)}
                            className="text-left cursor-pointer group"
                          >
                            <div className="flex items-center gap-2">
                              <span className="text-xs font-semibold text-white group-hover:text-[#C6A15B]">
                                {tab.title}
                              </span>
                              <span className="font-mono text-[11px] text-[#8FA0B5] tabular-nums">
                                ({tab.parsedRows.length} tarifas detectadas)
                              </span>
                              {isPreviewing && (
                                <span className="text-[10px] font-semibold uppercase tracking-wider text-[#2DD4BF]">
                                  · Vista previa
                                </span>
                              )}
                            </div>
                            {tab.headers.length > 0 && (
                              <div className="mt-0.5 truncate font-mono text-[10px] text-[#64748B]">
                                Columnas: {tab.headers.filter(Boolean).slice(0, 8).join(' · ')}
                              </div>
                            )}
                          </button>
                        </div>

                        <select
                          aria-label={`Destino para pestaña ${tab.title}`}
                          value={target}
                          onChange={(e) => {
                            const nextTarget = e.target.value as SheetImportTarget;
                            setTabTargets((prev) => ({
                              ...prev,
                              [tab.title]: nextTarget,
                            }));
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
                          className="rounded-lg border border-white/15 bg-[#070B10] px-3 py-1.5 text-xs text-white focus:border-[#C6A15B] focus:outline-none"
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
              </div>

              {/* Live Preview Table of Selected Sheet Tab */}
              {activePreviewTab && activePreviewTab.sampleRawRows.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#8FA0B5]">
                    Vista previa real · Pestaña &ldquo;{activePreviewTab.title}&rdquo;
                  </div>
                  <div className="overflow-x-auto rounded-xl border border-white/10 bg-[#0C131D]">
                    <table className="w-full text-left border-collapse text-[11px]">
                      <thead>
                        <tr className="border-b border-white/10 bg-[#0A1018] text-[#8FA0B5]">
                          {activePreviewTab.headers.slice(0, 8).map((h, i) => (
                            <th key={i} className="px-3 py-2 font-semibold whitespace-nowrap">
                              {h || `Col ${i + 1}`}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/10 text-[#CBD5E1]">
                        {activePreviewTab.sampleRawRows.map((row, rIdx) => (
                          <tr key={rIdx}>
                            {activePreviewTab.headers.slice(0, 8).map((_, cIdx) => (
                              <td
                                key={cIdx}
                                className="px-3 py-1.5 whitespace-nowrap max-w-[200px] truncate"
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

              {/* Sync Actions */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-white/10">
                <label className="inline-flex items-center gap-2 text-xs text-[#CBD5E1] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={replaceExisting}
                    onChange={(e) => setReplaceExisting(e.target.checked)}
                    className="rounded border-white/20 bg-[#0C131D] accent-[#C6A15B]"
                  />
                  Reemplazar tarifas existentes en las hojas importadas (evita duplicados)
                </label>

                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    disabled={Boolean(busyAction)}
                    onClick={() => void handleImportIntoPortal()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#2DD4BF] px-4 py-2 text-xs font-semibold text-[#070B10] hover:bg-[#5EEAD4] disabled:opacity-50 cursor-pointer"
                  >
                    {busyAction === 'import' ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <ArrowDownToLine className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    Importar Hojas al Portal
                  </button>

                  {(workbook.sourceKind === 'google_sheet' || workbook.sourceKind === 'drive_excel') &&
                    accessToken && (
                    <button
                      type="button"
                      disabled={Boolean(busyAction)}
                      onClick={() => setConfirmWriteOpen(true)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#C6A15B]/50 bg-[#C6A15B]/15 px-4 py-2 text-xs font-semibold text-[#E3C890] hover:bg-[#C6A15B]/25 disabled:opacity-50 cursor-pointer"
                    >
                      {busyAction === 'write' ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                      ) : (
                        <ArrowUpFromLine className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      {workbook.sourceKind === 'drive_excel'
                        ? 'Enviar Portal → Excel Drive'
                        : 'Enviar Portal → Google Sheets'}
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}

          {error && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-200">
              {error}
            </div>
          )}

          {successMsg && (
            <div className="rounded-xl border border-[#2DD4BF]/40 bg-[#2DD4BF]/10 px-4 py-3 text-xs text-[#2DD4BF]">
              {successMsg}
            </div>
          )}
        </div>
      </div>

      {/* Mandatory Explicit Confirmation Dialog Before Writing to Google Sheets */}
      {confirmWriteOpen && workbook && (
        <div
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="confirm-sheet-write-title"
          className="fixed inset-0 z-60 flex items-center justify-center bg-black/80 p-4"
        >
          <div className="w-full max-w-md rounded-2xl border border-[#C6A15B]/40 bg-[#0F1824] p-6 space-y-4 shadow-2xl">
            <div className="flex items-start gap-3">
              <AlertTriangle className="h-5 w-5 text-[#C6A15B] shrink-0 mt-0.5" aria-hidden="true" />
              <div className="space-y-1">
                <h3 id="confirm-sheet-write-title" className="font-display text-base font-semibold text-white">
                  Confirmar escritura en Google Sheets
                </h3>
                <p className="text-xs text-[#B2C2D4] leading-relaxed">
                  Se actualizarán o crearán las siguientes pestañas en{' '}
                  <strong className="text-white">{workbook.title}</strong>:
                </p>
              </div>
            </div>

            <ul className="rounded-xl border border-white/10 bg-[#070B10] p-3.5 space-y-1.5 font-mono text-xs text-[#CBD5E1]">
              <li>Gastos_Portuarios · {portTariffs.length} tarifas</li>
              <li>Agenciamiento · {agencyTariffs.length} tarifas</li>
              <li>Husbandry · {husbandryTariffs.length} tarifas</li>
              <li>Crew_Change · {crewChangeTariffs.length} tarifas</li>
              <li>Tarifas_CLS · {clsClientTariffs.length} tarifas</li>
              <li>Clientes_CLS · {clsClients.filter((c) => !c.isDirect).length} clientes</li>
              <li className="text-[#E3C890]">Historial_PDA · {pdaRecords.length} PDAs</li>
              <li className="text-[#2DD4BF]">Rates_Productos_Puerto · {opsRates.length} rates</li>
            </ul>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmWriteOpen(false)}
                className="px-4 py-2 text-xs font-medium rounded-lg border border-white/15 text-[#B2C2D4] hover:text-white cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmWriteToSheet()}
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#C6A15B] text-[#070B10] hover:bg-[#D5B26E] cursor-pointer"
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
