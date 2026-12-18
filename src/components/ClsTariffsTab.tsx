import { useMemo, useState } from 'react';
import {
  Building2,
  Download,
  Eye,
  FileSpreadsheet,
  Handshake,
  LayoutGrid,
  Pencil,
  Plus,
  Search,
  Table2,
  Trash2,
  Upload,
} from 'lucide-react';
import { resolveAgreementFileUrl } from '../lib/api';
import {
  convertCurrency,
  formatCurrency,
  getBilingualLabel,
  resolveDefaultOpticMeta,
} from '../lib/tariffLogic';
import type {
  AccessRole,
  AgreementRecord,
  ClsClientRecord,
  LanguageMode,
  TariffRecord,
  ViewMode,
} from '../lib/types';

interface ClsTariffsTabProps {
  clsClients: ClsClientRecord[];
  clsTariffs: TariffRecord[];
  agreements: AgreementRecord[];
  selectedClsId: string;
  roe: number;
  language: LanguageMode;
  role: AccessRole;
  onSelectCls: (clsId: string) => void;
  onEditTariff: (tariff: TariffRecord) => void;
  onDeleteTariff: (tariff: TariffRecord) => void;
  onAddClsTariff: (
    clsId: string,
    preset?: { chapter: string; cargoService: string; concept?: string }
  ) => void;
  onUploadAgreementForCls: (clsId: string) => void;
  onPreviewAgreement: (agreement: AgreementRecord) => void;
  onOpenGoogleSheets: () => void;
  onOpenManageCls: () => void;
}

function getClsDisplayHeading(tariff: TariffRecord, primaryLabel: string): {
  headline: string;
  sublabel?: string;
} {
  const cleanChapter = tariff.chapter.trim();
  const cleanOptic = tariff.optic.trim();
  const cleanPrimary = primaryLabel.trim();
  const isGenericConcept =
    !cleanPrimary ||
    /^(tarifa|tariff|tarrif)\b/i.test(cleanPrimary) ||
    cleanPrimary.toLowerCase() === '20% agency fee';

  if (isGenericConcept) {
    if (
      cleanChapter &&
      cleanOptic &&
      cleanChapter.toLowerCase() !== cleanOptic.toLowerCase()
    ) {
      return {
        headline: `${cleanChapter} — ${cleanOptic}`,
        sublabel: cleanPrimary || undefined,
      };
    }
    return {
      headline: cleanChapter || cleanOptic || cleanPrimary,
      sublabel: cleanPrimary || undefined,
    };
  }

  if (
    cleanChapter &&
    !cleanPrimary.toLowerCase().includes(cleanChapter.toLowerCase()) &&
    cleanChapter.toLowerCase() !== 'agenciamiento'
  ) {
    return {
      headline: `${cleanChapter} — ${cleanPrimary}`,
    };
  }

  return { headline: cleanPrimary };
}

export function ClsTariffsTab({
  clsClients,
  clsTariffs,
  agreements,
  selectedClsId,
  roe,
  language,
  role,
  onSelectCls,
  onEditTariff,
  onDeleteTariff,
  onAddClsTariff,
  onUploadAgreementForCls,
  onPreviewAgreement,
  onOpenGoogleSheets,
  onOpenManageCls,
}: ClsTariffsTabProps) {
  const [search, setSearch] = useState('');
  const [clsDirectoryQuery, setClsDirectoryQuery] = useState('');
  const [viewMode, setViewMode] = useState<ViewMode>('ledger');
  const isAdmin = role === 'admin';
  const canCreate = role === 'user' || role === 'admin';

  const realClsClients = useMemo(
    () => clsClients.filter((c) => !c.isDirect && c.id !== 'cls-direct'),
    [clsClients]
  );

  // Count how many tariffs each CLS client has
  const tariffCountByClsId = useMemo(() => {
    const map = new Map<string, number>();
    for (const t of clsTariffs) {
      if (!t.clsClientId) continue;
      map.set(t.clsClientId, (map.get(t.clsClientId) ?? 0) + 1);
    }
    return map;
  }, [clsTariffs]);

  // Resolve active CLS client — defaults to the first registered CLS client so right side always shows its tariffs
  const activeClsClient = useMemo(() => {
    if (realClsClients.length === 0) return null;
    const found = realClsClients.find((c) => c.id === selectedClsId);
    return found ?? realClsClients[0];
  }, [realClsClients, selectedClsId]);

  const filteredDirectoryClients = useMemo(() => {
    const q = clsDirectoryQuery.trim().toLowerCase();
    if (!q) return realClsClients;
    return realClsClients.filter((c) => c.name.toLowerCase().includes(q));
  }, [realClsClients, clsDirectoryQuery]);

  // ALL tariffs that apply to the currently selected CLS client
  const activeClientTariffs = useMemo(() => {
    if (!activeClsClient) return [];
    const q = search.trim().toLowerCase();
    return clsTariffs.filter((t) => {
      if (t.clsClientId !== activeClsClient.id) return false;
      if (!q) return true;
      return [
        t.conceptEs,
        t.conceptEn,
        t.chapter,
        t.code,
        t.optic,
        t.description,
        t.unitBase,
        t.conditionNote,
        t.cargoService,
        t.operatorRef,
      ]
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [clsTariffs, activeClsClient, search]);

  const activeClientAgreements = useMemo(() => {
    if (!activeClsClient) return [];
    return agreements.filter(
      (a) => a.clsClientId === activeClsClient.id && (isAdmin || a.isPublic)
    );
  }, [agreements, activeClsClient, isAdmin]);

  return (
    <div className="space-y-6">
      {/* Executive Header Bar */}
      <div className="rounded-2xl border border-white/10 bg-[#0C131D] p-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-xl font-semibold text-white">
              Tarifas CLS · Acuerdos Especiales por Cliente
            </h2>
            <p className="text-xs text-[#8FA0B5] mt-0.5">
              Seleccione un cliente CLS en el directorio izquierdo para consultar todas las tarifas negociadas que le aplican (en cualquier puerto de México).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <div className="relative w-full sm:w-60">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#64748B]"
                aria-hidden="true"
              />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar tarifa, concepto, código Optic..."
                className="w-full rounded-lg border border-white/15 bg-[#070B10] pl-8 pr-3 py-1.5 text-xs text-white placeholder-[#64748B] focus:border-[#C6A15B] focus:outline-none"
              />
            </div>

            <div
              role="group"
              aria-label="Modo de vista CLS"
              className="inline-flex rounded-lg border border-white/15 bg-[#070B10] p-0.5"
            >
              <button
                type="button"
                onClick={() => setViewMode('ledger')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                  viewMode === 'ledger'
                    ? 'bg-[#C6A15B] text-[#070B10]'
                    : 'text-[#8FA0B5] hover:text-white'
                }`}
              >
                <LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />
                Fichas
              </button>
              <button
                type="button"
                onClick={() => setViewMode('matrix')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                  viewMode === 'matrix'
                    ? 'bg-[#C6A15B] text-[#070B10]'
                    : 'text-[#8FA0B5] hover:text-white'
                }`}
              >
                <Table2 className="h-3.5 w-3.5" aria-hidden="true" />
                Matriz
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Black Ledger 2-Column Layout: Left Directory = CLS Client Names -> Right = ALL Tariffs of Selected CLS */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <aside
          id="cls-index-sidebar"
          className="lg:col-span-3 lg:sticky lg:top-20 rounded-2xl border border-white/10 bg-[#0C131D] p-4 space-y-3"
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[#C6A15B]">
                Directorio CLS
              </div>
              <h3 className="font-display text-lg font-semibold text-white mt-0.5">
                Clientes CLS ({realClsClients.length})
              </h3>
            </div>
          </div>

          {realClsClients.length > 5 && (
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#64748B]"
                aria-hidden="true"
              />
              <input
                type="search"
                value={clsDirectoryQuery}
                onChange={(e) => setClsDirectoryQuery(e.target.value)}
                placeholder="Filtrar cliente CLS..."
                className="w-full rounded-lg border border-white/10 bg-[#070B10] pl-8 pr-2.5 py-1.5 text-xs text-white placeholder-[#64748B] focus:border-[#C6A15B] focus:outline-none"
              />
            </div>
          )}

          {realClsClients.length === 0 ? (
            <div className="rounded-xl border border-white/10 bg-[#070B10] p-3 text-xs text-[#8FA0B5] leading-relaxed">
              No hay clientes CLS registrados todavía.
            </div>
          ) : filteredDirectoryClients.length === 0 ? (
            <div className="rounded-xl border border-white/10 bg-[#070B10] p-3 text-xs text-[#8FA0B5]">
              Sin coincidencias para &ldquo;{clsDirectoryQuery}&rdquo;.
            </div>
          ) : (
            <div className="space-y-1 max-h-[60vh] overflow-y-auto pr-0.5">
              {filteredDirectoryClients.map((client, idx) => {
                const active = activeClsClient?.id === client.id;
                const count = tariffCountByClsId.get(client.id) ?? 0;
                const indexLabel = String(idx + 1).padStart(2, '0');
                return (
                  <button
                    key={client.id}
                    type="button"
                    id={`cls-dir-client-${client.id}`}
                    onClick={() => onSelectCls(client.id)}
                    className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-lg text-xs transition-colors cursor-pointer text-left ${
                      active
                        ? 'bg-[#C6A15B]/15 text-[#E3C890] border border-[#C6A15B]/45 font-semibold'
                        : 'text-[#B2C2D4] hover:text-white hover:bg-white/[0.04] border border-transparent'
                    }`}
                  >
                    <span className="truncate flex items-center gap-1.5 min-w-0">
                      <span className="font-mono text-[#C6A15B] shrink-0">{indexLabel}</span>
                      <span className="truncate">{client.name}</span>
                    </span>
                    <span
                      className={`font-mono text-[11px] tabular-nums shrink-0 ${
                        active ? 'text-[#E3C890]' : 'text-[#8FA0B5]'
                      }`}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {isAdmin && (
            <div className="pt-2 border-t border-white/10">
              <button
                type="button"
                onClick={onOpenManageCls}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-[#C6A15B]/40 bg-[#C6A15B]/10 text-[#E3C890] hover:bg-[#C6A15B]/20 transition-colors cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Administrar Clientes CLS
              </button>
            </div>
          )}
        </aside>

        {/* Right Panel: ALL Tariffs Applying to the Selected CLS Client */}
        <div className="lg:col-span-9 space-y-6">
          {!activeClsClient ? (
            <div className="rounded-2xl border border-white/10 bg-[#0C131D] p-10 text-center space-y-4">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-[#C6A15B]/30 bg-[#C6A15B]/10 text-[#C6A15B]">
                <Handshake className="h-6 w-6" aria-hidden="true" />
              </div>
              <div className="space-y-1.5 max-w-lg mx-auto">
                <h3 className="font-display text-lg font-semibold text-white">
                  Sin clientes CLS registrados todavía
                </h3>
                <p className="text-xs text-[#8FA0B5] leading-relaxed">
                  Conecte su Google Sheets maestro para importar sus clientes y tarifas CLS reales, o agregue manualmente un cliente CLS.
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={onOpenGoogleSheets}
                  className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-lg bg-[#2DD4BF] text-[#070B10] hover:bg-[#5EEAD4] cursor-pointer"
                >
                  <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />
                  Conectar Google Sheets y leer CLS
                </button>
                {isAdmin && (
                  <button
                    type="button"
                    onClick={onOpenManageCls}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold rounded-lg border border-[#C6A15B]/50 bg-[#C6A15B]/15 text-[#E3C890] hover:bg-[#C6A15B]/25 cursor-pointer"
                  >
                    <Plus className="h-4 w-4" aria-hidden="true" />
                    Agregar Cliente CLS
                  </button>
                )}
              </div>
            </div>
          ) : (
            <section className="rounded-2xl border border-white/10 bg-[#0C131D] overflow-hidden">
              {/* Selected CLS Client Header */}
              <header className="flex flex-col xl:flex-row xl:items-center justify-between gap-4 border-b border-white/10 bg-[#0F1824] px-5 sm:px-6 py-4">
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.14em]">
                    <span className="inline-flex items-center gap-1.5 text-[#C6A15B]">
                      <Building2 className="h-3.5 w-3.5" aria-hidden="true" />
                      Acuerdo CLS Vigente
                    </span>
                    <span className="text-[#475569]">·</span>
                    <span className="font-mono text-[#2DD4BF]">
                      {activeClientTariffs.length} tarifa
                      {activeClientTariffs.length === 1 ? '' : 's'} aplicables
                    </span>
                    <span className="text-[#475569]">·</span>
                    <span className="font-mono text-[#8FA0B5]">ROE {roe.toFixed(2)}</span>
                  </div>
                  <h3 className="font-display text-2xl font-semibold text-white truncate">
                    {activeClsClient.name}
                  </h3>
                  {activeClsClient.notes && (
                    <p className="text-xs text-[#8FA0B5]">{activeClsClient.notes}</p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {activeClientAgreements.map((agr) => (
                    <div key={agr.id} className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onPreviewAgreement(agr)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-white/15 bg-[#070B10] text-white hover:border-white/30 cursor-pointer"
                      >
                        <Eye className="h-3.5 w-3.5 text-[#2DD4BF]" aria-hidden="true" />
                        Ver Acuerdo
                      </button>
                      <a
                        href={resolveAgreementFileUrl(agr.id, 'download')}
                        download={agr.fileName}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#C6A15B] text-[#070B10] hover:bg-[#D5B26E]"
                      >
                        <Download className="h-3.5 w-3.5" aria-hidden="true" />
                        Descargar PDF
                      </a>
                    </div>
                  ))}

                  {activeClientAgreements.length === 0 && (
                    <span className="text-[11px] text-[#64748B] px-2">
                      Sin acuerdo PDF adjunto
                    </span>
                  )}

                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() => onUploadAgreementForCls(activeClsClient.id)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-[#2DD4BF]/40 bg-[#2DD4BF]/10 text-[#2DD4BF] hover:bg-[#2DD4BF]/20 cursor-pointer"
                    >
                      <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                      Subir Acuerdo CLS
                    </button>
                  )}

                  {canCreate && (
                    <button
                      type="button"
                      onClick={() =>
                        onAddClsTariff(activeClsClient.id, {
                          chapter: 'Agenciamiento',
                          cargoService: 'Agenciamiento (Agency Fee)',
                        })
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-[#C6A15B]/45 bg-[#C6A15B]/15 text-[#E3C890] hover:bg-[#C6A15B]/25 cursor-pointer"
                    >
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      Agregar Tarifa a {activeClsClient.name}
                    </button>
                  )}
                </div>
              </header>

              {/* ALL Tariffs of the Selected CLS */}
              {activeClientTariffs.length === 0 ? (
                <div className="px-6 py-12 text-center space-y-3">
                  <p className="text-sm font-medium text-white">
                    {search.trim()
                      ? `Sin tarifas que coincidan con "${search}" para ${activeClsClient.name}.`
                      : `Aún no hay tarifas registradas para ${activeClsClient.name}.`}
                  </p>
                  {canCreate && !search.trim() && (
                    <button
                      type="button"
                      onClick={() =>
                        onAddClsTariff(activeClsClient.id, {
                          chapter: 'Agenciamiento',
                          cargoService: 'Agenciamiento (Agency Fee)',
                        })
                      }
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[#C6A15B] text-[#070B10] hover:bg-[#D5B26E] cursor-pointer"
                    >
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      Registrar primera tarifa CLS
                    </button>
                  )}
                </div>
              ) : viewMode === 'ledger' ? (
                <div className="divide-y divide-white/10">
                  {activeClientTariffs.map((tariff, idx) => {
                    const label = getBilingualLabel(
                      tariff.conceptEs,
                      tariff.conceptEn,
                      language
                    );
                    const dual = convertCurrency(
                      tariff.rateAmount,
                      tariff.currency,
                      roe
                    );
                    const isPercent = tariff.unitBase.includes('%');
                    const fallbackOptic = resolveDefaultOpticMeta(
                      `${tariff.chapter} ${tariff.optic}`
                    );
                    const opticCode = tariff.code || fallbackOptic.code;
                    const opticRubro = tariff.optic || tariff.chapter;
                    const opticDesc =
                      tariff.description || fallbackOptic.description;
                    const heading = getClsDisplayHeading(tariff, label.primary);
                    const idxLabel = String(idx + 1).padStart(2, '0');

                    return (
                      <article
                        key={tariff.id}
                        className="p-5 sm:p-6 hover:bg-white/[0.018] transition-colors space-y-4"
                      >
                        <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex flex-wrap items-center gap-x-2 text-xs">
                              <span className="font-mono font-bold text-[#C6A15B]">
                                {idxLabel}
                              </span>
                              <span className="font-semibold text-[#C6A15B]">
                                {tariff.chapter || 'Acuerdo CLS'}
                              </span>
                              <span className="text-[#475569]">·</span>
                              <span className="text-[#94A3B8]">
                                {activeClsClient.name}
                              </span>
                              <span className="text-[#475569]">·</span>
                              <span className="text-[#2DD4BF]">
                                {tariff.portName || 'Cualquier puerto MX'}
                              </span>
                            </div>

                            <h4 className="font-display text-lg font-semibold text-white leading-snug">
                              {heading.headline}
                            </h4>
                            {heading.sublabel && (
                              <p className="text-xs font-medium text-[#E3C890]">
                                {heading.sublabel}
                              </p>
                            )}
                            <p className="text-xs text-[#94A3B8] leading-relaxed">
                              {opticDesc}
                            </p>
                          </div>

                          <div className="flex items-start md:items-end justify-between md:flex-col gap-2 shrink-0 md:text-right">
                            {tariff.rateAmount !== null ? (
                              isPercent ? (
                                <div>
                                  <div className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[#8FA0B5]">
                                    Comisión Pactada
                                  </div>
                                  <div className="font-mono text-xl font-bold text-[#E3C890] tabular-nums">
                                    {tariff.rateAmount}%
                                  </div>
                                </div>
                              ) : (
                                <div className="flex items-baseline gap-5">
                                  <div>
                                    <div className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[#8FA0B5]">
                                      USD (Base)
                                    </div>
                                    <div className="font-mono text-lg sm:text-xl font-bold text-[#E3C890] tabular-nums">
                                      {formatCurrency(dual.usd, 'USD')}
                                    </div>
                                  </div>
                                  <div>
                                    <div className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[#8FA0B5]">
                                      MXN
                                    </div>
                                    <div className="font-mono text-lg sm:text-xl font-bold text-white tabular-nums">
                                      {formatCurrency(dual.mxn, 'MXN')}
                                    </div>
                                  </div>
                                </div>
                              )
                            ) : (
                              <span className="font-mono text-sm font-semibold text-[#C6A15B]">
                                Por cotizar
                              </span>
                            )}
                            <div className="font-mono text-[11px] text-[#64748B] tabular-nums">
                              Vigencia {tariff.effectiveDate}
                            </div>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3 rounded-xl border border-white/10 bg-[#070B10]/80 p-3.5">
                          <div className="space-y-0.5">
                            <div className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[#8FA0B5]">
                              Cómo se calcula
                            </div>
                            <div className="text-xs font-semibold text-white">
                              {tariff.unitBase}
                            </div>
                            {tariff.formulaExpr && (
                              <div className="font-mono text-[11px] text-[#2DD4BF]">
                                {tariff.formulaExpr}
                              </div>
                            )}
                          </div>
                          <div className="space-y-0.5">
                            <div className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[#8FA0B5]">
                              Código Optic
                            </div>
                            <div className="font-mono text-xs font-semibold text-[#E3C890]">
                              {opticCode}
                            </div>
                          </div>
                          <div className="space-y-0.5">
                            <div className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[#8FA0B5]">
                              Rubro de Optic
                            </div>
                            <div className="font-mono text-xs font-medium text-[#CBD5E1]">
                              {opticRubro}
                            </div>
                          </div>
                          <div className="space-y-0.5">
                            <div className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[#8FA0B5]">
                              Alcance / Condición
                            </div>
                            <div className="text-xs text-[#CBD5E1] leading-snug">
                              {tariff.conditionNote ||
                                'Aplica en cualquier puerto mexicano'}
                            </div>
                          </div>
                        </div>

                        {isAdmin && (
                          <div className="flex items-center justify-end gap-2">
                            <button
                              type="button"
                              aria-label={`Editar ${tariff.conceptEs}`}
                              onClick={() => onEditTariff(tariff)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs rounded-lg border border-white/15 bg-[#070B10] text-[#B2C2D4] hover:text-white cursor-pointer"
                            >
                              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                              Editar
                            </button>
                            <button
                              type="button"
                              aria-label={`Eliminar ${tariff.conceptEs}`}
                              onClick={() => onDeleteTariff(tariff)}
                              className="p-1.5 rounded-lg border border-white/15 bg-[#070B10] text-[#8FA0B5] hover:text-rose-400 cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          </div>
                        )}
                      </article>
                    );
                  })}
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-white/10 bg-[#0A1018] text-[11px] font-semibold uppercase tracking-[0.1em] text-[#8FA0B5]">
                        <th className="px-4 py-3">Capítulo / Concepto</th>
                        <th className="px-3 py-3">Código · Optic</th>
                        <th className="px-4 py-3">Cómo se calcula</th>
                        <th className="px-4 py-3 text-right">Tarifa USD</th>
                        <th className="px-4 py-3 text-right">Equiv. MXN</th>
                        {isAdmin && <th className="px-3 py-3 text-right">Acción</th>}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/10 text-xs">
                      {activeClientTariffs.map((t) => {
                        const dual = convertCurrency(t.rateAmount, t.currency, roe);
                        const isPercent = t.unitBase.includes('%');
                        const fallbackOptic = resolveDefaultOpticMeta(
                          `${t.chapter} ${t.optic}`
                        );
                        const heading = getClsDisplayHeading(t, t.conceptEs);
                        return (
                          <tr key={t.id} className="hover:bg-white/[0.025]">
                            <td className="px-4 py-3">
                              <div className="font-medium text-white">
                                {heading.headline}
                              </div>
                              <div className="text-[11px] text-[#8FA0B5]">
                                {t.chapter}
                                {t.conditionNote ? ` · ${t.conditionNote}` : ''}
                              </div>
                            </td>
                            <td className="px-3 py-3 whitespace-nowrap">
                              <div className="font-mono text-[#E3C890]">
                                {t.code || fallbackOptic.code}
                              </div>
                              <div className="font-mono text-[10px] text-[#8FA0B5]">
                                {t.optic || t.chapter}
                              </div>
                            </td>
                            <td className="px-4 py-3 text-[#CBD5E1]">
                              <div>{t.unitBase}</div>
                              <div className="font-mono text-[10px] text-[#2DD4BF]">
                                {t.formulaExpr}
                              </div>
                            </td>
                            <td className="px-4 py-3 text-right font-mono font-semibold text-[#E3C890] tabular-nums whitespace-nowrap">
                              {t.rateAmount !== null
                                ? isPercent
                                  ? `${t.rateAmount}%`
                                  : formatCurrency(dual.usd, 'USD')
                                : 'Por cotizar'}
                            </td>
                            <td className="px-4 py-3 text-right font-mono text-white tabular-nums whitespace-nowrap">
                              {t.rateAmount !== null && !isPercent
                                ? formatCurrency(dual.mxn, 'MXN')
                                : '—'}
                            </td>
                            {isAdmin && (
                              <td className="px-3 py-3 text-right whitespace-nowrap">
                                <div className="inline-flex items-center gap-1">
                                  <button
                                    type="button"
                                    aria-label={`Editar ${t.conceptEs}`}
                                    onClick={() => onEditTariff(t)}
                                    className="p-1.5 rounded border border-white/10 text-[#8FA0B5] hover:text-white cursor-pointer"
                                  >
                                    <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                                  </button>
                                  <button
                                    type="button"
                                    aria-label={`Eliminar ${t.conceptEs}`}
                                    onClick={() => onDeleteTariff(t)}
                                    className="p-1.5 rounded border border-white/10 text-[#8FA0B5] hover:text-rose-400 cursor-pointer"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                                  </button>
                                </div>
                              </td>
                            )}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
