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

interface PdaControlTabProps {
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

export function PdaControlTab({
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
}: PdaControlTabProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [portFilter, setPortFilter] = useState('all');
  const [clientFilter, setClientFilter] = useState('all');
  const [vesselFilter, setVesselFilter] = useState('all');

  const [previewRecord, setPreviewRecord] = useState<PdaSavedRecord | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  const effectiveConfig = useMemo(
    () => pdaConfig || createDefaultPdaWorkspaceConfig(),
    [pdaConfig]
  );

  // Unique filter values derived from stored PDA database
  const portOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const r of records) {
      if (r.portName) map.set(r.portName, r.portName);
    }
    return Array.from(map.values()).sort((a, b) => a.localeCompare(b));
  }, [records]);

  const clientOptions = useMemo(() => {
    const set = new Set<string>();
    for (const r of records) {
      if (r.principal?.trim()) set.add(r.principal.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [records]);

  const vesselOptions = useMemo(() => {
    const set = new Set<string>();
    for (const r of records) {
      if (r.vesselName?.trim()) set.add(r.vesselName.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [records]);

  const filteredRecords = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return records.filter((r) => {
      if (portFilter !== 'all' && r.portName !== portFilter) return false;
      if (clientFilter !== 'all' && (r.principal || '').trim() !== clientFilter) return false;
      if (vesselFilter !== 'all' && (r.vesselName || '').trim() !== vesselFilter) return false;
      if (!q) return true;
      const haystack = [
        r.filename,
        r.vesselName,
        r.principal,
        r.portName,
        r.product,
        r.purpose,
        r.vesselType,
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [records, searchQuery, portFilter, clientFilter, vesselFilter]);

  const hasFilters =
    searchQuery.trim() !== '' ||
    portFilter !== 'all' ||
    clientFilter !== 'all' ||
    vesselFilter !== 'all';

  const stats = useMemo(() => {
    const uniquePorts = new Set(records.map((r) => r.portName).filter(Boolean)).size;
    const uniqueClients = new Set(records.map((r) => r.principal).filter(Boolean)).size;
    const totalSum = records.reduce((acc, r) => acc + (Number(r.totalUsd) || 0), 0);
    const avgUsd = records.length > 0 ? totalSum / records.length : 0;
    return { uniquePorts, uniqueClients, avgUsd };
  }, [records]);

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
      const payload = buildExportPayloadForRecord(rec);
      await downloadOfficialPdaPdf(payload);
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
    <section
      id="pda-control-workspace"
      aria-label="Control de PDAs generadas"
      className="space-y-6"
    >
      {/* Top Executive KPI Strip */}
      <div className="rounded-2xl border border-white/10 bg-[#0C131D] overflow-hidden">
        <div className="px-6 py-5 border-b border-white/10 flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#C6A15B]">
              ISS Marine Services Mexico · Historial Centralizado
            </div>
            <h2 className="font-display text-2xl font-semibold text-white mt-0.5">
              Control de PDAs Generadas
            </h2>
            <p className="text-xs text-[#94A3B8] mt-1">
              Consulte, filtre por buque, cliente o puerto, reutilice cotizaciones anteriores o vuelva a descargar el PDF oficial.
            </p>
          </div>

          <button
            type="button"
            onClick={onNewPda}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-xl bg-[#C6A15B] text-[#070B10] hover:bg-[#D5B26E] transition-colors cursor-pointer shrink-0"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Nueva PDA en Calculadora
          </button>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-white/10 bg-[#090F17]">
          <div className="px-5 py-4">
            <div className="text-[11px] font-medium text-[#8FA0B5]">Total PDAs registradas</div>
            <div className="mt-1 font-mono text-xl font-bold text-white tabular-nums">
              {records.length}
            </div>
          </div>
          <div className="px-5 py-4">
            <div className="text-[11px] font-medium text-[#8FA0B5]">Puertos cotizados</div>
            <div className="mt-1 font-mono text-xl font-bold text-[#2DD4BF] tabular-nums">
              {stats.uniquePorts}
            </div>
          </div>
          <div className="px-5 py-4">
            <div className="text-[11px] font-medium text-[#8FA0B5]">Clientes / Principals</div>
            <div className="mt-1 font-mono text-xl font-bold text-white tabular-nums">
              {stats.uniqueClients}
            </div>
          </div>
          <div className="px-5 py-4">
            <div className="text-[11px] font-medium text-[#8FA0B5]">Promedio estimado USD</div>
            <div className="mt-1 font-mono text-xl font-bold text-[#C6A15B] tabular-nums">
              {fmtUsd(stats.avgUsd)}
            </div>
          </div>
        </div>
      </div>

      {/* Filter Bar (Buque, Cliente, Puerto + Search) */}
      <div className="rounded-2xl border border-white/10 bg-[#0C131D] p-4 sm:p-5">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-[minmax(0,1.5fr)_1fr_1fr_1fr_auto] gap-3 items-end">
          <div>
            <label
              htmlFor="pda-control-search"
              className="block text-[11px] font-semibold uppercase tracking-wider text-[#8FA0B5] mb-1.5"
            >
              Buscar PDA (Buque, Cliente, Puerto, Producto)
            </label>
            <div className="relative">
              <Search
                className="h-4 w-4 text-[#64748B] absolute left-3 top-2.5 pointer-events-none"
                aria-hidden="true"
              />
              <input
                id="pda-control-search"
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Ej. HYUNDAI DUBAI, VEG OIL, Coatzacoalcos..."
                className="w-full rounded-xl border border-white/15 bg-[#070B10] pl-9 pr-3 py-2 text-xs text-white placeholder-[#64748B] focus:border-[#C6A15B] focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="pda-control-port-filter"
              className="block text-[11px] font-semibold uppercase tracking-wider text-[#8FA0B5] mb-1.5"
            >
              Puerto
            </label>
            <select
              id="pda-control-port-filter"
              value={portFilter}
              onChange={(e) => setPortFilter(e.target.value)}
              className="w-full rounded-xl border border-white/15 bg-[#070B10] px-3 py-2 text-xs text-white focus:border-[#C6A15B] focus:outline-none"
            >
              <option value="all">Todos los puertos ({portOptions.length})</option>
              {portOptions.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="pda-control-client-filter"
              className="block text-[11px] font-semibold uppercase tracking-wider text-[#8FA0B5] mb-1.5"
            >
              Cliente / Principal
            </label>
            <select
              id="pda-control-client-filter"
              value={clientFilter}
              onChange={(e) => setClientFilter(e.target.value)}
              className="w-full rounded-xl border border-white/15 bg-[#070B10] px-3 py-2 text-xs text-white focus:border-[#C6A15B] focus:outline-none"
            >
              <option value="all">Todos los clientes ({clientOptions.length})</option>
              {clientOptions.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="pda-control-vessel-filter"
              className="block text-[11px] font-semibold uppercase tracking-wider text-[#8FA0B5] mb-1.5"
            >
              Buque
            </label>
            <select
              id="pda-control-vessel-filter"
              value={vesselFilter}
              onChange={(e) => setVesselFilter(e.target.value)}
              className="w-full rounded-xl border border-white/15 bg-[#070B10] px-3 py-2 text-xs text-white focus:border-[#C6A15B] focus:outline-none"
            >
              <option value="all">Todos los buques ({vesselOptions.length})</option>
              {vesselOptions.map((v) => (
                <option key={v} value={v}>
                  {v}
                </option>
              ))}
            </select>
          </div>

          {hasFilters && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setPortFilter('all');
                setClientFilter('all');
                setVesselFilter('all');
              }}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-xl border border-white/15 bg-white/5 text-[#CBD5E1] hover:text-white hover:bg-white/10 cursor-pointer whitespace-nowrap"
            >
              <FilterX className="h-3.5 w-3.5" aria-hidden="true" />
              Limpiar
            </button>
          )}
        </div>
      </div>

      {/* Ledger Table */}
      <div className="rounded-2xl border border-white/10 bg-[#0C131D] overflow-hidden">
        <div className="px-5 py-3.5 border-b border-white/10 bg-[#101A28] flex items-center justify-between gap-2 text-xs">
          <span className="font-semibold text-white">
            Listado de PDAs ({filteredRecords.length} de {records.length})
          </span>
          <span className="text-[11px] text-[#8FA0B5]">
            Ordenadas de la más reciente a la más antigua
          </span>
        </div>

        {filteredRecords.length === 0 ? (
          <div className="px-6 py-16 text-center space-y-3">
            <FileText className="h-9 w-9 text-[#334155] mx-auto" aria-hidden="true" />
            <div className="text-sm font-semibold text-white">
              {records.length === 0
                ? 'Aún no hay PDAs guardadas en la base de datos'
                : 'No se encontraron PDAs con los filtros actuales'}
            </div>
            <p className="text-xs text-[#8FA0B5] max-w-md mx-auto">
              {records.length === 0
                ? 'Cuando guarde una PDA desde la Calculadora PDA, aparecerá aquí lista para consultarse, reutilizarse o descargar su PDF nuevamente.'
                : 'Ajuste los filtros de buque, cliente o puerto para ver otras cotizaciones guardadas.'}
            </p>
            {records.length === 0 && (
              <button
                type="button"
                onClick={onNewPda}
                className="mt-2 inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-xl bg-[#C6A15B] text-[#070B10] hover:bg-[#D5B26E] cursor-pointer"
              >
                <Calculator className="h-3.5 w-3.5" aria-hidden="true" />
                Ir a Calculadora PDA
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[980px]">
              <thead>
                <tr className="border-b border-white/10 bg-[#090F17] text-[11px] font-semibold uppercase tracking-wider text-[#8FA0B5]">
                  <th className="py-3 px-4">Fecha / Folio</th>
                  <th className="py-3 px-4">Buque</th>
                  <th className="py-3 px-4">Cliente / Principal</th>
                  <th className="py-3 px-4">Puerto</th>
                  <th className="py-3 px-4">Producto</th>
                  <th className="py-3 px-4 text-right">Total USD</th>
                  <th className="py-3 px-4">Drive / Sheet</th>
                  <th className="py-3 px-4 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/8 text-xs">
                {filteredRecords.map((rec) => (
                  <tr
                    key={rec.id}
                    className="hover:bg-white/[0.03] transition-colors"
                  >
                    <td className="py-3.5 px-4 align-top">
                      <div className="font-mono text-[11px] font-semibold text-white truncate max-w-[210px]" title={rec.filename}>
                        {rec.filename}
                      </div>
                      <div className="text-[11px] text-[#8FA0B5] mt-0.5">
                        {fmtDateTime(rec.createdAt)}
                      </div>
                    </td>

                    <td className="py-3.5 px-4 align-top">
                      <div className="font-semibold text-white">{rec.vesselName || 'TBN'}</div>
                      <div className="text-[11px] text-[#8FA0B5] mt-0.5">
                        {rec.vesselType} · {rec.purpose}
                      </div>
                    </td>

                    <td className="py-3.5 px-4 align-top">
                      <div className="font-medium text-[#E2E8F0]">
                        {rec.principal || 'TO BE ADVISED'}
                      </div>
                    </td>

                    <td className="py-3.5 px-4 align-top">
                      <div className="font-medium text-white">{rec.portName}</div>
                      <div className="text-[11px] text-[#8FA0B5] font-mono tabular-nums mt-0.5">
                        GRT {Math.round(rec.formData?.grt || 0).toLocaleString('en-US')}
                      </div>
                    </td>

                    <td className="py-3.5 px-4 align-top">
                      <div className="font-semibold text-[#2DD4BF]">{rec.product || '—'}</div>
                      <div className="text-[11px] text-[#8FA0B5] font-mono tabular-nums mt-0.5">
                        {Math.round(rec.formData?.quantity || 0).toLocaleString('en-US')}{' '}
                        {rec.formData?.quantityUnit || 'MT'}
                      </div>
                    </td>

                    <td className="py-3.5 px-4 align-top text-right">
                      <div className="font-mono text-sm font-bold text-[#C6A15B] tabular-nums whitespace-nowrap">
                        {fmtUsd(rec.totalUsd)}
                      </div>
                      <div className="font-mono text-[10px] text-[#8FA0B5] tabular-nums whitespace-nowrap mt-0.5">
                        MX${Math.round(rec.totalMxn).toLocaleString('en-US')}
                      </div>
                    </td>

                    <td className="py-3.5 px-4 align-top">
                      <div className="flex flex-col gap-1">
                        {rec.drivePdfUrl && (
                          <a
                            href={rec.drivePdfUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-[11px] font-medium text-[#60A5FA] hover:underline whitespace-nowrap"
                          >
                            <FileText className="h-3 w-3 shrink-0" aria-hidden="true" />
                            PDF en Drive
                            <ExternalLink className="h-2.5 w-2.5" aria-hidden="true" />
                          </a>
                        )}
                        {rec.sheetUrl && (
                          <a
                            href={rec.sheetUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-[11px] font-medium text-[#2DD4BF] hover:underline whitespace-nowrap"
                          >
                            <FileSpreadsheet className="h-3 w-3 shrink-0" aria-hidden="true" />
                            Google Sheet
                            <ExternalLink className="h-2.5 w-2.5" aria-hidden="true" />
                          </a>
                        )}
                        {!rec.drivePdfUrl && !rec.sheetUrl && (
                          <span className="text-[11px] text-[#64748B]">Solo BD local</span>
                        )}
                      </div>
                    </td>

                    <td className="py-3.5 px-4 align-top text-right">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => void handleDownloadPdf(rec)}
                          disabled={downloadingId === rec.id}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-semibold rounded-lg bg-[#C6A15B] text-[#070B10] hover:bg-[#D5B26E] disabled:opacity-60 cursor-pointer whitespace-nowrap"
                          title="Descargar PDF Oficial"
                        >
                          <Download className="h-3.5 w-3.5" aria-hidden="true" />
                          {downloadingId === rec.id ? '...' : 'PDF'}
                        </button>

                        <button
                          type="button"
                          onClick={() => setPreviewRecord(rec)}
                          className="p-1.5 rounded-lg border border-white/15 bg-white/5 text-[#CBD5E1] hover:text-white hover:bg-white/10 cursor-pointer"
                          title="Vista previa PDF Oficial"
                          aria-label={`Ver PDF de ${rec.vesselName}`}
                        >
                          <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>

                        <button
                          type="button"
                          onClick={() => onLoadInCalculator(rec)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold rounded-lg border border-[#3B82F6]/40 bg-[#3B82F6]/15 text-[#93C5FD] hover:bg-[#3B82F6]/25 cursor-pointer whitespace-nowrap"
                          title="Reutilizar y editar en Calculadora PDA"
                        >
                          <Calculator className="h-3.5 w-3.5" aria-hidden="true" />
                          Reutilizar
                        </button>

                        <button
                          type="button"
                          onClick={() => void onDeleteRecord(rec.id)}
                          className="p-1.5 rounded-lg border border-white/10 text-[#64748B] hover:text-rose-400 hover:border-rose-500/30 cursor-pointer"
                          title="Eliminar registro PDA"
                          aria-label={`Eliminar PDA ${rec.vesselName}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Official PDF Preview Modal for any historical PDA */}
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
    </section>
  );
}
