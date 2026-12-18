import { useMemo, useState } from 'react';
import {
  Calculator,
  Download,
  ExternalLink,
  Eye,
  FileSpreadsheet,
  FileText,
  FilterX,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import { calculatePda, createDefaultPdaWorkspaceConfig } from '../lib/pdaEngine';
import { downloadOfficialPdaPdf } from '../lib/pdaPdfExporter';
import type { PdaSavedRecord, PdaWorkspaceConfig } from '../lib/pdaTypes';
import type { AccessRole, PortRecord, PortalSettings, TerminalRecord } from '../lib/types';
import { PdaOfficialPdfModal } from './PdaOfficialPdfModal';

interface MobilePdaHistoryViewProps {
  role: AccessRole;
  records: PdaSavedRecord[];
  ports: PortRecord[];
  terminals: TerminalRecord[];
  pdaConfig: PdaWorkspaceConfig | null;
  settings: PortalSettings;
  onLoadInCalculator: (record: PdaSavedRecord) => void;
  onNewPda: () => void;
  onDeleteRecord: (id: string) => Promise<void>;
  onNotify: (msg: string) => void;
}

function fmtUsd(val: number): string {
  return `$${val.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function fmtDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('es-MX', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function MobilePdaHistoryView({
  role,
  records,
  ports,
  terminals,
  pdaConfig,
  settings,
  onLoadInCalculator,
  onNewPda,
  onDeleteRecord,
  onNotify,
}: MobilePdaHistoryViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [portFilter, setPortFilter] = useState('all');
  const [clientFilter, setClientFilter] = useState('all');
  const [previewRecord, setPreviewRecord] = useState<PdaSavedRecord | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  const effectiveConfig = useMemo(
    () => pdaConfig || createDefaultPdaWorkspaceConfig(),
    [pdaConfig]
  );

  const portOptions = useMemo(() => {
    const set = new Set<string>();
    for (const r of records) if (r.portName) set.add(r.portName);
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [records]);

  const clientOptions = useMemo(() => {
    const set = new Set<string>();
    for (const r of records) if (r.principal?.trim()) set.add(r.principal.trim());
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [records]);

  const filteredRecords = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return records.filter((r) => {
      if (portFilter !== 'all' && r.portName !== portFilter) return false;
      if (clientFilter !== 'all' && (r.principal || '').trim() !== clientFilter) return false;
      if (!q) return true;
      return [
        r.filename,
        r.vesselName,
        r.principal,
        r.portName,
        r.product,
        r.purpose,
        r.vesselType,
      ]
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [records, searchQuery, portFilter, clientFilter]);

  const stats = useMemo(() => {
    const uniquePorts = new Set(records.map((r) => r.portName).filter(Boolean)).size;
    const uniqueClients = new Set(records.map((r) => r.principal).filter(Boolean)).size;
    const totalSum = records.reduce((acc, r) => acc + (Number(r.totalUsd) || 0), 0);
    return {
      uniquePorts,
      uniqueClients,
      avgUsd: records.length > 0 ? totalSum / records.length : 0,
    };
  }, [records]);

  const hasFilters =
    searchQuery.trim() !== '' || portFilter !== 'all' || clientFilter !== 'all';

  function buildExportPayloadForRecord(rec: PdaSavedRecord) {
    const calc = calculatePda(rec.formData, rec.concepts, effectiveConfig.rubros);
    const matchedPort = ports.find((p) => p.id === rec.portId);
    const matchedTerm = terminals.find((t) => t.id === rec.formData?.terminalId);
    return {
      filename: rec.filename,
      portName: matchedPort?.name || rec.portName || rec.portId,
      terminalName: matchedTerm?.name || '',
      form: rec.formData,
      calc,
      pdfSettings: effectiveConfig.pdfSettings,
      logoUrl: settings.logoImageUrl,
    };
  }

  async function handleDownloadPdf(rec: PdaSavedRecord) {
    setDownloadingId(rec.id);
    try {
      await downloadOfficialPdaPdf(buildExportPayloadForRecord(rec));
      onNotify(`PDF descargado: ${rec.filename}.pdf`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'No se pudo generar el PDF.');
    } finally {
      setDownloadingId(null);
    }
  }

  const previewPayload = useMemo(
    () => (previewRecord ? buildExportPayloadForRecord(previewRecord) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [previewRecord, effectiveConfig, ports, terminals, settings.logoImageUrl]
  );

  return (
    <div className="space-y-4">
      {/* BBVA Navy Header */}
      <div className="bg-gradient-to-r from-[#072146] to-[#004481] text-white px-4 py-5 sm:px-6 lg:rounded-3xl shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-lg font-bold text-white">Historial de PDAs</h1>
            <p className="text-xs text-[#B8D4F0]">
              Reutilice proformas anteriores o descargue su PDF oficial
            </p>
          </div>
          <button
            type="button"
            onClick={onNewPda}
            className="min-h-[42px] inline-flex items-center gap-1.5 rounded-xl bg-[#2DCCCD] px-4 text-xs font-bold text-[#072146] hover:bg-[#52D9DA] cursor-pointer whitespace-nowrap"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Nueva PDA
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-white/15">
          <div>
            <div className="text-[11px] text-[#A6C8EB]">PDAs guardadas</div>
            <div className="font-mono text-lg font-bold tabular-nums">{records.length}</div>
          </div>
          <div>
            <div className="text-[11px] text-[#A6C8EB]">Puertos</div>
            <div className="font-mono text-lg font-bold text-[#2DCCCD] tabular-nums">
              {stats.uniquePorts}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-[#A6C8EB]">Principals</div>
            <div className="font-mono text-lg font-bold tabular-nums">{stats.uniqueClients}</div>
          </div>
          <div>
            <div className="text-[11px] text-[#A6C8EB]">Promedio USD</div>
            <div className="font-mono text-lg font-bold tabular-nums">
              {fmtUsd(stats.avgUsd)}
            </div>
          </div>
        </div>
      </div>

      {/* Filters & List */}
      <div className="px-4 sm:px-6 lg:px-0 space-y-4">
        <div className="bg-white rounded-2xl border border-[#E2E8F0] p-4 shadow-[0_1px_3px_rgba(7,33,70,0.05)] grid grid-cols-1 md:grid-cols-[minmax(0,1.5fr)_1fr_1fr_auto] gap-3">
          <div className="relative">
            <Search
              className="h-4 w-4 text-[#94A3B8] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar buque, producto, puerto o cliente..."
              className="w-full min-h-[44px] rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] pl-10 pr-3 text-sm text-[#072146] placeholder-[#94A3B8] focus:border-[#1973B8] focus:bg-white focus:outline-none"
            />
          </div>

          <select
            aria-label="Filtrar por puerto"
            value={portFilter}
            onChange={(e) => setPortFilter(e.target.value)}
            className="min-h-[44px] rounded-xl border border-[#CBD5E1] bg-white px-3 text-sm text-[#072146] focus:border-[#1973B8] focus:outline-none"
          >
            <option value="all">Todos los puertos ({portOptions.length})</option>
            {portOptions.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>

          <select
            aria-label="Filtrar por cliente"
            value={clientFilter}
            onChange={(e) => setClientFilter(e.target.value)}
            className="min-h-[44px] rounded-xl border border-[#CBD5E1] bg-white px-3 text-sm text-[#072146] focus:border-[#1973B8] focus:outline-none"
          >
            <option value="all">Todos los clientes ({clientOptions.length})</option>
            {clientOptions.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          {hasFilters && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setPortFilter('all');
                setClientFilter('all');
              }}
              className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] px-4 text-xs font-semibold text-[#475569] hover:text-[#072146] cursor-pointer"
            >
              <FilterX className="h-4 w-4" aria-hidden="true" />
              Limpiar
            </button>
          )}
        </div>

        {/* BBVA Movements List */}
        {filteredRecords.length === 0 ? (
          <div className="bg-white rounded-2xl border border-[#E2E8F0] px-6 py-14 text-center space-y-3 shadow-[0_1px_3px_rgba(7,33,70,0.05)]">
            <FileText className="h-9 w-9 text-[#CBD5E1] mx-auto" aria-hidden="true" />
            <div className="text-sm font-bold text-[#072146]">
              {records.length === 0
                ? 'Aún no hay PDAs guardadas'
                : 'Sin resultados para estos filtros'}
            </div>
            <p className="text-xs text-[#5A6B7C] max-w-sm mx-auto">
              {records.length === 0
                ? 'Al pulsar "Guardar" en la vista PDA, sus cotizaciones aparecerán aquí.'
                : 'Ajuste la búsqueda o limpie los filtros para ver sus proformas.'}
            </p>
            {records.length === 0 && (
              <button
                type="button"
                onClick={onNewPda}
                className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-[#1973B8] px-5 text-xs font-semibold text-white hover:bg-[#1464A5] cursor-pointer"
              >
                <Calculator className="h-4 w-4" aria-hidden="true" />
                Ir al formulario PDA
              </button>
            )}
          </div>
        ) : (
          <div className="bg-white rounded-2xl border border-[#E2E8F0] overflow-hidden shadow-[0_1px_3px_rgba(7,33,70,0.05)] divide-y divide-[#EEF2F6]">
            {filteredRecords.map((rec) => (
              <div
                key={rec.id}
                className="p-4 sm:p-5 hover:bg-[#F8FAFC] transition-colors space-y-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-[#072146] truncate">
                      {rec.vesselName || 'TBN'} ·{' '}
                      <span className="text-[#028484]">{rec.product || 'Cargo'}</span>
                    </div>
                    <div className="text-xs text-[#5A6B7C] mt-0.5">
                      {rec.portName} · {rec.principal || 'TO BE ADVISED'} · {rec.purpose}
                    </div>
                    <div className="text-[11px] font-mono text-[#64748B] mt-0.5 truncate">
                      {fmtDateTime(rec.createdAt)} · {rec.filename}
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <div className="font-mono text-base font-bold text-[#004481] tabular-nums">
                      {fmtUsd(rec.totalUsd)}
                    </div>
                    <div className="font-mono text-[11px] text-[#5A6B7C] tabular-nums">
                      MX${Math.round(rec.totalMxn).toLocaleString('en-US')}
                    </div>
                  </div>
                </div>

                {/* Links + Actions Row */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#EEF2F6]">
                  <div className="flex flex-wrap items-center gap-3 text-xs">
                    {rec.drivePdfUrl && (
                      <a
                        href={rec.drivePdfUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 font-semibold text-[#1973B8] hover:underline"
                      >
                        <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                        PDF Drive
                        <ExternalLink className="h-3 w-3" aria-hidden="true" />
                      </a>
                    )}
                    {role === 'admin' && rec.sheetUrl && (
                      <a
                        href={rec.sheetUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 font-semibold text-[#028484] hover:underline"
                      >
                        <FileSpreadsheet className="h-3.5 w-3.5" aria-hidden="true" />
                        Sheet
                        <ExternalLink className="h-3 w-3" aria-hidden="true" />
                      </a>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onLoadInCalculator(rec)}
                      className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-[#EBF4FC] px-3.5 text-xs font-semibold text-[#004481] hover:bg-[#D8EBF9] cursor-pointer"
                    >
                      <Calculator className="h-3.5 w-3.5" aria-hidden="true" />
                      Reutilizar
                    </button>

                    <button
                      type="button"
                      onClick={() => void handleDownloadPdf(rec)}
                      disabled={downloadingId === rec.id}
                      className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-[#1973B8] px-3.5 text-xs font-semibold text-white hover:bg-[#1464A5] disabled:opacity-60 cursor-pointer"
                    >
                      <Download className="h-3.5 w-3.5" aria-hidden="true" />
                      {downloadingId === rec.id ? '...' : 'PDF'}
                    </button>

                    <button
                      type="button"
                      onClick={() => setPreviewRecord(rec)}
                      aria-label={`Vista previa ${rec.vesselName}`}
                      className="h-10 w-10 rounded-xl border border-[#CBD5E1] bg-white text-[#475569] hover:text-[#072146] flex items-center justify-center cursor-pointer"
                    >
                      <Eye className="h-4 w-4" aria-hidden="true" />
                    </button>

                    {role === 'admin' && (
                      <button
                        type="button"
                        onClick={() => void onDeleteRecord(rec.id)}
                        aria-label={`Eliminar ${rec.vesselName}`}
                        className="h-10 w-10 rounded-xl border border-[#FECACA] bg-white text-[#DC2626] hover:bg-[#FEF2F2] flex items-center justify-center cursor-pointer"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {previewRecord && previewPayload && (
        <PdaOfficialPdfModal
          open={Boolean(previewRecord)}
          role={role}
          filename={previewPayload.filename}
          portName={previewPayload.portName}
          terminalName={previewPayload.terminalName}
          form={previewPayload.form}
          calc={previewPayload.calc}
          pdfSettings={previewPayload.pdfSettings}
          logoUrl={previewPayload.logoUrl}
          onClose={() => setPreviewRecord(null)}
        />
      )}
    </div>
  );
}
