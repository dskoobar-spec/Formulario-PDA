import { useEffect, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Database,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FolderOpen,
  HardDriveUpload,
  Loader2,
  Search,
  X,
} from 'lucide-react';
import { PRIMARY_ADMIN_EMAIL } from '../lib/accessLinks';
import type { AccessRole } from '../lib/types';
import {
  formatGoogleAuthError,
  getCachedGoogleAccessToken,
  getCurrentFirebaseUser,
  getGoogleCloudAudienceUrl,
  isGoogleVerificationBlockedError,
  signInWithGoogleWorkspace,
} from '../lib/googleAuth';
import {
  extractDriveFolderId,
  extractSpreadsheetId,
  isDriveExcelMime,
  isGoogleSpreadsheetMime,
  listGoogleDriveFolders,
  listGoogleSpreadsheets,
  MASTER_PDA_HISTORY_TAB,
  MASTER_PRODUCT_RATES_TAB,
  type DriveFileItem,
} from '../lib/googleSheetsClient';

interface PdaSaveDriveModalProps {
  open: boolean;
  role: AccessRole;
  filename: string;
  vesselName: string;
  portName: string;
  product: string;
  opsRateLabel: string;
  totalUsd: number;
  initialMasterSheetUrl: string;
  initialFolderUrl: string;
  initialFolderName: string;
  busy: boolean;
  onClose: () => void;
  onSaveFolderConfig: (folderUrl: string, folderName: string) => Promise<void>;
  onConfirmSaveDbOnly: (downloadLocalPdf: boolean) => Promise<void>;
  onConfirmSaveDbAndDrive: (opts: {
    accessToken: string;
    masterSheetUrl: string;
    masterSheetId: string | null;
    syncToMasterSheet: boolean;
    folderId: string | null;
    folderUrl: string;
    folderName: string;
    uploadPdf: boolean;
    downloadLocalPdf: boolean;
  }) => Promise<void>;
}

export function PdaSaveDriveModal({
  open,
  role,
  filename,
  vesselName,
  portName,
  product,
  opsRateLabel,
  totalUsd,
  initialMasterSheetUrl,
  initialFolderUrl,
  initialFolderName,
  busy,
  onClose,
  onSaveFolderConfig,
  onConfirmSaveDbOnly,
  onConfirmSaveDbAndDrive,
}: PdaSaveDriveModalProps) {
  const isAdmin = role === 'admin';
  const [masterSheetUrl, setMasterSheetUrl] = useState(initialMasterSheetUrl);
  const [folderUrl, setFolderUrl] = useState(initialFolderUrl);
  const [folderName, setFolderName] = useState(initialFolderName);
  const [syncToMasterSheet, setSyncToMasterSheet] = useState(true);
  const [uploadPdf, setUploadPdf] = useState(true);
  const [downloadLocalPdf, setDownloadLocalPdf] = useState(true);

  const [accessToken, setAccessToken] = useState<string | null>(() => getCachedGoogleAccessToken());
  const [userEmail, setUserEmail] = useState<string | null>(
    () => getCurrentFirebaseUser()?.email ?? null
  );
  const [signingIn, setSigningIn] = useState(false);

  const [showSheetBrowser, setShowSheetBrowser] = useState(false);
  const [sheetsList, setSheetsList] = useState<DriveFileItem[]>([]);
  const [loadingSheets, setLoadingSheets] = useState(false);

  const [showFolderBrowser, setShowFolderBrowser] = useState(false);
  const [folderSearch, setFolderSearch] = useState('');
  const [folders, setFolders] = useState<DriveFileItem[]>([]);
  const [loadingFolders, setLoadingFolders] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [oauth403Blocked, setOauth403Blocked] = useState(false);
  const [copiedEmail, setCopiedEmail] = useState(false);

  useEffect(() => {
    if (!open) return;
    setMasterSheetUrl(initialMasterSheetUrl);
    setFolderUrl(initialFolderUrl);
    setFolderName(initialFolderName);
    setAccessToken(getCachedGoogleAccessToken());
    setUserEmail(getCurrentFirebaseUser()?.email ?? null);
    setErrorMsg(null);
    setOauth403Blocked(false);
    setCopiedEmail(false);
    setShowSheetBrowser(false);
    setShowFolderBrowser(false);
  }, [open, initialMasterSheetUrl, initialFolderUrl, initialFolderName]);

  if (!open) return null;

  const parsedMasterSheetId = extractSpreadsheetId(masterSheetUrl);
  const parsedFolderId =
    extractDriveFolderId(folderUrl) ||
    (/^[a-zA-Z0-9-_]{18,}$/.test(folderUrl.trim()) ? folderUrl.trim() : null);

  async function handleCopyEmail() {
    try {
      await navigator.clipboard.writeText(PRIMARY_ADMIN_EMAIL);
      setCopiedEmail(true);
      setTimeout(() => setCopiedEmail(false), 2000);
    } catch {
      // Email is already shown inline
    }
  }

  async function handleGoogleSignIn(): Promise<string | null> {
    setSigningIn(true);
    setErrorMsg(null);
    setOauth403Blocked(false);
    try {
      const session = await signInWithGoogleWorkspace();
      setAccessToken(session.accessToken);
      setUserEmail(session.user.email ?? session.user.displayName ?? 'Cuenta Google');
      return session.accessToken;
    } catch (err) {
      setOauth403Blocked(isGoogleVerificationBlockedError(err));
      setErrorMsg(formatGoogleAuthError(err, { isWorkspaceOAuth: true }));
      return null;
    } finally {
      setSigningIn(false);
    }
  }

  async function handleBrowseSheets() {
    setErrorMsg(null);
    let token = accessToken || getCachedGoogleAccessToken();
    if (!token) {
      token = await handleGoogleSignIn();
      if (!token) return;
    }
    setShowSheetBrowser(true);
    setLoadingSheets(true);
    try {
      const all = await listGoogleSpreadsheets(token);
      setSheetsList(
        all.filter((f) => isGoogleSpreadsheetMime(f.mimeType) || isDriveExcelMime(f.mimeType, f.name))
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'No se pudieron listar libros de Google Sheets.'
      );
    } finally {
      setLoadingSheets(false);
    }
  }

  async function handleBrowseFolders(query = folderSearch) {
    setErrorMsg(null);
    let token = accessToken || getCachedGoogleAccessToken();
    if (!token) {
      token = await handleGoogleSignIn();
      if (!token) return;
    }
    setShowFolderBrowser(true);
    setLoadingFolders(true);
    try {
      const list = await listGoogleDriveFolders(token, query);
      setFolders(list);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudieron listar carpetas de Drive.');
    } finally {
      setLoadingFolders(false);
    }
  }

  async function handlePickFolder(folder: DriveFileItem) {
    const nextUrl = folder.webViewLink || `https://drive.google.com/drive/folders/${folder.id}`;
    setFolderUrl(nextUrl);
    setFolderName(folder.name);
    setShowFolderBrowser(false);
    await onSaveFolderConfig(nextUrl, folder.name).catch(() => {});
  }

  async function handleProceedDriveSave() {
    setErrorMsg(null);
    if (!uploadPdf && !syncToMasterSheet) {
      setErrorMsg('Seleccione al menos el Libro Maestro Google Sheet o subir PDF a Drive.');
      return;
    }
    let token = accessToken || getCachedGoogleAccessToken();
    if (!token) {
      token = await handleGoogleSignIn();
      if (!token) return;
    }
    const cleanUrl = folderUrl.trim();
    const cleanName = folderName.trim() || (parsedFolderId ? 'Carpeta PDA Drive' : 'Mi Unidad');
    if (isAdmin && (cleanUrl !== initialFolderUrl || cleanName !== initialFolderName)) {
      await onSaveFolderConfig(cleanUrl, cleanName).catch(() => {});
    }
    try {
      await onConfirmSaveDbAndDrive({
        accessToken: token,
        masterSheetUrl: masterSheetUrl.trim(),
        masterSheetId: parsedMasterSheetId,
        syncToMasterSheet: isAdmin ? syncToMasterSheet : Boolean(syncToMasterSheet && parsedMasterSheetId),
        folderId: parsedFolderId,
        folderUrl: cleanUrl,
        folderName: cleanName,
        uploadPdf,
        downloadLocalPdf,
      });
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'No se pudo sincronizar con el libro en Google Drive. Intente nuevamente.'
      );
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Confirmar guardado de PDA en Base de Datos, Libro Maestro Google Sheets y Drive"
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
    >
      <div className="w-full max-w-2xl rounded-2xl border border-white/15 bg-[#0C131D] text-[#F1F5F9] shadow-2xl overflow-hidden my-auto">
        {/* Header */}
        <div className="px-6 py-4 bg-[#101A28] border-b border-white/10 flex items-center justify-between gap-3">
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#C6A15B]">
              Guardar PDA · BD + Libro Maestro Único + PDF Drive
            </div>
            <h3 className="text-base font-bold text-white mt-0.5">
              Confirmar destino de guardado
            </h3>
          </div>
          <button
            type="button"
            aria-label="Cerrar diálogo de guardado"
            onClick={onClose}
            disabled={busy}
            className="p-1.5 rounded-lg text-[#94A3B8] hover:text-white hover:bg-white/10 cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="p-6 space-y-4 max-h-[75vh] overflow-y-auto">
          {/* PDA Summary Card */}
          <div className="rounded-xl border border-white/10 bg-[#070B10] p-4 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div>
              <span className="text-[#64748B] font-semibold">ARCHIVO:</span>
              <div className="font-mono text-[#E2E8F0] font-semibold truncate mt-0.5">
                {filename}
              </div>
            </div>
            <div className="sm:text-right">
              <span className="text-[#64748B] font-semibold">TOTAL ESTIMADO:</span>
              <div className="font-mono text-base font-bold text-[#C6A15B] tabular-nums mt-0.5">
                ${totalUsd.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} USD
              </div>
            </div>
            <div className="text-[#94A3B8]">
              <strong className="text-white">{vesselName || 'TBN'}</strong> · {portName}
            </div>
            <div className="sm:text-right text-[#94A3B8]">
              Producto: <strong className="text-[#2DD4BF]">{product || 'N/A'}</strong> ·{' '}
              <span className="font-mono text-[#E3C890]">{opsRateLabel}</span>
            </div>
          </div>

          {/* Google Account Row */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#101A28] px-4 py-3">
            <div className="text-xs text-[#CBD5E1]">
              Cuenta de Google Workspace para Libro Maestro y Drive
            </div>
            {accessToken ? (
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#2DD4BF]">
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                {userEmail || 'Conectado a Google'}
              </span>
            ) : (
              <button
                type="button"
                onClick={() => void handleGoogleSignIn()}
                disabled={signingIn}
                className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-white text-[#1f1f1f] hover:bg-[#f1f3f4] text-xs font-semibold shadow-xs cursor-pointer disabled:opacity-60"
              >
                <svg viewBox="0 0 48 48" className="w-4 h-4 shrink-0" aria-hidden="true">
                  <path
                    fill="#EA4335"
                    d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                  />
                  <path
                    fill="#4285F4"
                    d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                  />
                  <path
                    fill="#34A853"
                    d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l7.98 6.19C6.51 42.62 14.62 48 24 48z"
                  />
                </svg>
                <span>{signingIn ? 'Conectando...' : 'Sign in with Google'}</span>
              </button>
            )}
          </div>

          {/* SECTION 1: SINGLE MASTER GOOGLE SHEET (Tarifas + Historial_PDA + Rates_Productos_Puerto) */}
          <div className="rounded-xl border border-[#2DD4BF]/25 bg-[#101A28] p-4 space-y-3">
            <label className="flex items-start gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={syncToMasterSheet}
                onChange={(e) => setSyncToMasterSheet(e.target.checked)}
                className="h-4 w-4 mt-0.5 accent-[#C6A15B] cursor-pointer"
              />
              <div>
                <div className="text-xs font-bold text-white">
                  Actualizar en tiempo real el mismo libro de tarifas en Google Drive (Google Sheet o Excel .xlsx)
                </div>
                <p className="text-[11px] text-[#94A3B8] mt-0.5">
                  Actualiza las pestañas <span className="font-mono text-[#2DD4BF]">{MASTER_PDA_HISTORY_TAB}</span> y{' '}
                  <span className="font-mono text-[#2DD4BF]">{MASTER_PRODUCT_RATES_TAB}</span> directamente dentro del mismo archivo conectado de tus tarifas (compatible con Google Sheets y Excel .xlsx en Drive).
                </p>
              </div>
            </label>

            {syncToMasterSheet && (
              <div className="space-y-2.5 pl-6">
                {isAdmin ? (
                  <>
                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="text"
                        id="pda-master-sheet-input"
                        value={masterSheetUrl}
                        onChange={(e) => setMasterSheetUrl(e.target.value)}
                        placeholder="Enlace del libro de tarifas en Drive (Google Sheet o Excel .xlsx)"
                        className="flex-1 rounded-xl border border-white/15 bg-[#070B10] px-3 py-2 text-xs text-white placeholder-[#64748B] focus:border-[#C6A15B] focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => void handleBrowseSheets()}
                        disabled={loadingSheets}
                        className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-xl border border-[#2DD4BF]/40 bg-[#2DD4BF]/10 text-[#2DD4BF] hover:bg-[#2DD4BF]/20 cursor-pointer whitespace-nowrap"
                      >
                        <FileSpreadsheet className="h-3.5 w-3.5" aria-hidden="true" />
                        {loadingSheets ? 'Buscando...' : 'Elegir libro Drive'}
                      </button>
                    </div>

                    {parsedMasterSheetId ? (
                      <div className="flex items-center justify-between text-[11px] text-[#2DD4BF] bg-[#2DD4BF]/10 border border-[#2DD4BF]/25 rounded-lg px-3 py-1.5">
                        <span className="truncate">
                          Libro maestro vinculado · Mismo archivo que el Tarifario (actualización en tiempo real)
                        </span>
                        <a
                          href={
                            masterSheetUrl.trim().startsWith('http')
                              ? masterSheetUrl.trim()
                              : `https://drive.google.com/file/d/${parsedMasterSheetId}/view`
                          }
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 underline shrink-0 ml-2"
                        >
                          Abrir <ExternalLink className="h-3 w-3" aria-hidden="true" />
                        </a>
                      </div>
                    ) : (
                      <div className="text-[11px] text-[#E3C890] bg-[#C6A15B]/10 border border-[#C6A15B]/25 rounded-lg px-3 py-1.5">
                        Sin libro vinculado aún: elija su archivo de tarifas en Drive arriba o confirme para crear un único Libro Maestro (Tarifas + PDAs + Rates).
                      </div>
                    )}
                  </>
                ) : (
                  <div className="text-[11px] text-[#2DD4BF] bg-[#2DD4BF]/10 border border-[#2DD4BF]/25 rounded-lg px-3 py-2">
                    {parsedMasterSheetId
                      ? 'Libro Maestro configurado por el Administrador · La PDA se registrará automáticamente en Historial_PDA.'
                      : 'La PDA se guardará en el Historial compartido en la nube para todo el equipo.'}
                  </div>
                )}

                {showSheetBrowser && (
                  <div className="rounded-xl border border-white/15 bg-[#070B10] p-2.5 max-h-36 overflow-y-auto divide-y divide-white/5">
                    {loadingSheets ? (
                      <div className="py-3 text-center text-xs text-[#94A3B8] inline-flex items-center justify-center gap-2 w-full">
                        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                        Cargando libros de Google Drive...
                      </div>
                    ) : sheetsList.length === 0 ? (
                      <div className="py-3 text-center text-xs text-[#64748B]">
                        No se encontraron libros Google Sheets o Excel (.xlsx) en su cuenta.
                      </div>
                    ) : (
                      sheetsList.map((s) => {
                        const isExcel = isDriveExcelMime(s.mimeType, s.name);
                        return (
                          <button
                            key={s.id}
                            type="button"
                            onClick={() => {
                              setMasterSheetUrl(
                                s.webViewLink ||
                                  (isExcel
                                    ? `https://drive.google.com/file/d/${s.id}/view`
                                    : `https://docs.google.com/spreadsheets/d/${s.id}/edit`)
                              );
                              setShowSheetBrowser(false);
                            }}
                            className="w-full text-left px-2.5 py-2 hover:bg-white/5 flex items-center justify-between gap-2 text-xs cursor-pointer"
                          >
                            <span className="inline-flex items-center gap-2 text-white font-medium truncate">
                              <FileSpreadsheet
                                className={`h-3.5 w-3.5 shrink-0 ${
                                  isExcel ? 'text-[#C6A15B]' : 'text-[#2DD4BF]'
                                }`}
                                aria-hidden="true"
                              />
                              <span className="truncate">{s.name}</span>
                              <span className="text-[10px] font-mono text-[#64748B] shrink-0">
                                {isExcel ? '.xlsx' : 'Sheet'}
                              </span>
                            </span>
                            <span className="text-[10px] font-semibold text-[#C6A15B] shrink-0">
                              Usar libro
                            </span>
                          </button>
                        );
                      })
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* SECTION 2: GOOGLE DRIVE FOLDER FOR OFFICIAL PDF */}
          <div className="rounded-xl border border-white/10 bg-[#101A28] p-4 space-y-3">
            <label className="flex items-start gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={uploadPdf}
                onChange={(e) => setUploadPdf(e.target.checked)}
                className="h-4 w-4 mt-0.5 accent-[#C6A15B] cursor-pointer"
              />
              <div>
                <div className="text-xs font-bold text-white">
                  Subir PDF Oficial (.pdf) a tu carpeta de Google Drive para PDAs
                </div>
                <p className="text-[11px] text-[#94A3B8] mt-0.5">
                  Guarda la copia oficial en PDF lista para cliente dentro de tu carpeta de Drive.
                </p>
              </div>
            </label>

            {uploadPdf && (
              <div className="space-y-2.5 pl-6">
                {isAdmin ? (
                  <>
                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="text"
                        id="pda-drive-folder-input"
                        value={folderUrl}
                        onChange={(e) => {
                          setFolderUrl(e.target.value);
                          if (!e.target.value.trim()) setFolderName('');
                        }}
                        placeholder="https://drive.google.com/drive/folders/..."
                        className="flex-1 rounded-xl border border-white/15 bg-[#070B10] px-3 py-2 text-xs text-white placeholder-[#64748B] focus:border-[#C6A15B] focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => void handleBrowseFolders()}
                        disabled={loadingFolders}
                        className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-xl border border-[#C6A15B]/40 bg-[#C6A15B]/10 text-[#E3C890] hover:bg-[#C6A15B]/20 cursor-pointer whitespace-nowrap"
                      >
                        <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
                        {loadingFolders ? 'Buscando...' : 'Elegir carpeta Drive'}
                      </button>
                    </div>

                    {parsedFolderId && (
                      <div className="flex items-center justify-between text-[11px] text-[#E3C890] bg-[#C6A15B]/10 border border-[#C6A15B]/25 rounded-lg px-3 py-1.5">
                        <span className="truncate">
                          Carpeta PDF: <strong>{folderName || parsedFolderId}</strong>
                        </span>
                        <a
                          href={`https://drive.google.com/drive/folders/${parsedFolderId}`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 underline shrink-0 ml-2"
                        >
                          Abrir <ExternalLink className="h-3 w-3" aria-hidden="true" />
                        </a>
                      </div>
                    )}
                  </>
                ) : (
                  <div className="text-[11px] text-[#E3C890] bg-[#C6A15B]/10 border border-[#C6A15B]/25 rounded-lg px-3 py-2">
                    {parsedFolderId
                      ? `Carpeta de PDAs en Drive configurada: ${folderName || 'Carpeta PDAs'}`
                      : 'El PDF oficial se subirá a la carpeta de PDAs en tu Google Drive.'}
                  </div>
                )}

                {showFolderBrowser && (
                  <div className="rounded-xl border border-white/15 bg-[#070B10] p-3 space-y-2.5">
                    <div className="flex gap-2">
                      <div className="relative flex-1">
                        <Search className="h-3.5 w-3.5 text-[#64748B] absolute left-2.5 top-2.5" aria-hidden="true" />
                        <input
                          type="text"
                          value={folderSearch}
                          onChange={(e) => setFolderSearch(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') void handleBrowseFolders(folderSearch);
                          }}
                          placeholder="Buscar carpeta (ej. PDA, Proformas)..."
                          className="w-full rounded-lg border border-white/10 bg-[#0C131D] pl-8 pr-3 py-1.5 text-xs text-white focus:border-[#C6A15B] focus:outline-none"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleBrowseFolders(folderSearch)}
                        className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#131E2E] text-white hover:bg-[#1C2C42] cursor-pointer"
                      >
                        Buscar
                      </button>
                    </div>

                    {loadingFolders ? (
                      <div className="py-3 text-center text-xs text-[#94A3B8] inline-flex items-center justify-center gap-2 w-full">
                        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                        Cargando carpetas de Google Drive...
                      </div>
                    ) : folders.length === 0 ? (
                      <div className="py-3 text-center text-xs text-[#64748B]">
                        No se encontraron carpetas con ese nombre.
                      </div>
                    ) : (
                      <div className="max-h-36 overflow-y-auto divide-y divide-white/5">
                        {folders.map((f) => (
                          <button
                            key={f.id}
                            type="button"
                            onClick={() => void handlePickFolder(f)}
                            className="w-full text-left px-2.5 py-2 hover:bg-white/5 flex items-center justify-between gap-2 text-xs cursor-pointer"
                          >
                            <span className="inline-flex items-center gap-2 text-white font-medium truncate">
                              <FolderOpen className="h-3.5 w-3.5 text-[#C6A15B] shrink-0" aria-hidden="true" />
                              <span className="truncate">{f.name}</span>
                            </span>
                            <span className="text-[10px] font-semibold text-[#C6A15B] shrink-0">
                              Seleccionar
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* SECTION 3: LOCAL PDF DOWNLOAD ON SAVE */}
          <div className="rounded-xl border border-white/10 bg-[#101A28] px-4 py-3">
            <label className="flex items-start gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={downloadLocalPdf}
                onChange={(e) => setDownloadLocalPdf(e.target.checked)}
                className="h-4 w-4 mt-0.5 accent-[#2DD4BF] cursor-pointer"
              />
              <div>
                <div className="text-xs font-bold text-white inline-flex items-center gap-1.5">
                  <Download className="h-3.5 w-3.5 text-[#2DD4BF]" aria-hidden="true" />
                  Descargar copia del PDF Oficial en este dispositivo al guardar
                </div>
                <p className="text-[11px] text-[#94A3B8] mt-0.5">
                  Además quedará guardada en el Historial compartido de la app para volver a descargarla las veces que necesites.
                </p>
              </div>
            </label>
          </div>

          {errorMsg && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-200 space-y-2.5">
              <div>{errorMsg}</div>
              {oauth403Blocked && (
                <div className="rounded-lg border border-white/15 bg-[#070B10] p-3 text-[#E2E8F0] space-y-2">
                  <div className="font-bold text-white">
                    Solución rápida para Error 403 (Google Drive / Sheets):
                  </div>
                  <p className="text-[11px] text-[#94A3B8] leading-relaxed">
                    Agrega <span className="font-mono text-[#2DD4BF]">{PRIMARY_ADMIN_EMAIL}</span> en{' '}
                    <strong className="text-white">Google Cloud Console → Público → Usuarios de prueba (Test users)</strong>. Mientras tanto, puedes usar{' '}
                    <strong className="text-white">&ldquo;Guardar en App + PDF&rdquo;</strong> abajo de inmediato sin conectar Google Drive.
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleCopyEmail()}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-white/20 bg-[#131E2E] px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-[#1C2C42] cursor-pointer"
                    >
                      {copiedEmail ? (
                        <Check className="h-3.5 w-3.5 text-[#2DD4BF]" aria-hidden="true" />
                      ) : (
                        <Copy className="h-3.5 w-3.5 text-[#C6A15B]" aria-hidden="true" />
                      )}
                      {copiedEmail ? 'Correo copiado' : `Copiar ${PRIMARY_ADMIN_EMAIL}`}
                    </button>
                    <a
                      href={getGoogleCloudAudienceUrl()}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#C6A15B] px-3 py-1.5 text-[11px] font-semibold text-[#070B10] hover:bg-[#D5B26E]"
                    >
                      <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                      Abrir Google Cloud Console (Usuarios de prueba)
                    </a>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Mandatory Explicit Confirmation Notice */}
          <p className="text-[11px] text-[#94A3B8] leading-relaxed">
            Al confirmar, la PDA se guardará en tiempo real en el <strong>Historial compartido de la app</strong> para todo el equipo y, si eliges Google, se registrará en el <strong>Libro Maestro</strong> y se subirá el PDF oficial a la carpeta de PDAs en Drive.
          </p>
        </div>

        {/* Footer Actions */}
        <div className="px-6 py-4 bg-[#101A28] border-t border-white/10 flex flex-wrap items-center justify-between gap-2.5">
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="px-4 py-2 text-xs font-semibold rounded-xl border border-white/15 text-[#CBD5E1] hover:bg-white/5 cursor-pointer"
          >
            Cancelar
          </button>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              id="pda-confirm-save-db-only"
              disabled={busy}
              onClick={() => void onConfirmSaveDbOnly(downloadLocalPdf)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-xl border border-white/20 bg-[#131E2E] text-white hover:bg-[#1C2C42] disabled:opacity-60 cursor-pointer"
            >
              <Database className="h-3.5 w-3.5 text-[#2DD4BF]" aria-hidden="true" />
              {busy ? 'Guardando...' : 'Guardar en App + PDF'}
            </button>

            <button
              type="button"
              id="pda-confirm-save-drive"
              disabled={busy}
              onClick={() => void handleProceedDriveSave()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-xl bg-[#C6A15B] text-[#070B10] hover:bg-[#D5B26E] disabled:opacity-60 cursor-pointer"
            >
              {busy ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <HardDriveUpload className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              {busy ? 'Sincronizando...' : 'Confirmar y guardar en BD + Google'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
