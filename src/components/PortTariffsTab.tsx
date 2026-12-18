import { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Download,
  LayoutGrid,
  Pencil,
  RotateCcw,
  Search,
  Table2,
  Trash2,
} from 'lucide-react';
import {
  convertCurrency,
  formatCurrency,
  getBilingualLabel,
  groupTariffsByChapter,
  resolveDefaultOpticMeta,
} from '../lib/tariffLogic';
import type {
  AccessRole,
  FilterState,
  LanguageMode,
  PortRecord,
  SubterminalRecord,
  TariffRecord,
  TerminalRecord,
  ViewMode,
} from '../lib/types';

interface PortTariffsTabProps {
  ports: PortRecord[];
  terminals: TerminalRecord[];
  subterminals: SubterminalRecord[];
  allPortTariffs: TariffRecord[];
  filteredTariffs: TariffRecord[];
  filters: FilterState;
  language: LanguageMode;
  viewMode: ViewMode;
  role: AccessRole;
  onFilterChange: (patch: Partial<FilterState>) => void;
  onResetFilters: () => void;
  onViewModeChange: (mode: ViewMode) => void;
  onExportCsv: () => void;
  onEditTariff: (tariff: TariffRecord) => void;
  onDeleteTariff: (tariff: TariffRecord) => void;
}

const PAGE_SIZE = 40;

export function PortTariffsTab({
  ports,
  terminals,
  subterminals,
  allPortTariffs,
  filteredTariffs,
  filters,
  language,
  viewMode,
  role,
  onFilterChange,
  onResetFilters,
  onViewModeChange,
  onExportCsv,
  onEditTariff,
  onDeleteTariff,
}: PortTariffsTabProps) {
  const isAdmin = role === 'admin';
  const [collapsedChapters, setCollapsedChapters] = useState<Record<string, boolean>>({});
  const [page, setPage] = useState(1);

  const selectablePorts = useMemo(
    () => ports.filter((p) => p.id !== 'general'),
    [ports]
  );

  const scopedTerminals = useMemo(
    () =>
      filters.portId === 'all'
        ? terminals
        : terminals.filter((t) => t.portId === filters.portId),
    [terminals, filters.portId]
  );

  const scopedSubterminals = useMemo(
    () =>
      filters.terminalId !== 'all' && filters.terminalId !== 'port-general'
        ? subterminals.filter((s) => s.terminalId === filters.terminalId)
        : [],
    [subterminals, filters.terminalId]
  );

  // Full list of chapters for the active port/terminal (used by left Black Ledger sidebar & dropdown)
  const sidebarChapters = useMemo(() => {
    const base = allPortTariffs.filter((t) => {
      if (filters.portId !== 'all') {
        if (t.portId === 'general') {
          if (!filters.includeGeneralFederal) return false;
        } else if (t.portId !== filters.portId) {
          return false;
        }
      }
      if (filters.terminalId !== 'all') {
        if (filters.terminalId === 'port-general') {
          if (t.terminalId !== null) return false;
        } else if (t.terminalId !== null && t.terminalId !== filters.terminalId) {
          return false;
        }
      }
      return true;
    });
    return groupTariffsByChapter(base);
  }, [allPortTariffs, filters.portId, filters.terminalId, filters.includeGeneralFederal]);

  const chapters = useMemo(
    () => groupTariffsByChapter(filteredTariffs),
    [filteredTariffs]
  );

  const totalPages = Math.max(1, Math.ceil(filteredTariffs.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paginatedRows = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return filteredTariffs.slice(start, start + PAGE_SIZE);
  }, [filteredTariffs, safePage]);

  const selectedPort = ports.find((p) => p.id === filters.portId) ?? null;

  function toggleChapter(chapter: string) {
    setCollapsedChapters((prev) => ({ ...prev, [chapter]: !prev[chapter] }));
  }

  return (
    <div className="space-y-6">
      {/* Executive Filter Panel */}
      <div className="rounded-2xl border border-white/10 bg-[#0C131D] p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-white/10">
          <div>
            <h2 className="font-display text-xl font-semibold text-white">
              Gastos Portuarios Oficiales · Defina la operación
            </h2>
            <p className="text-xs text-[#8FA0B5] mt-0.5">
              Tarifas fijas por puerto, terminal y subterminal (iguales para todo buque, con o sin acuerdo CLS).
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs text-[#8FA0B5]">
            <span>
              Mostrando{' '}
              <strong className="font-mono text-white tabular-nums">
                {filteredTariffs.length}
              </strong>{' '}
              tarifas{selectedPort ? ` en ${selectedPort.name}` : ''}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3">
          {/* 01 Puerto */}
          <div className="lg:col-span-3 space-y-1.5">
            <label
              htmlFor="filter-port"
              className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-[#8FA0B5]"
            >
              <span className="font-mono text-[#C6A15B]">01</span>
              Puerto de operación
            </label>
            <select
              id="filter-port"
              value={filters.portId}
              onChange={(e) => {
                setPage(1);
                onFilterChange({
                  portId: e.target.value,
                  terminalId: 'all',
                  subterminalId: 'all',
                  chapter: 'all',
                });
              }}
              className="w-full rounded-lg border border-white/15 bg-[#070B10] px-3 py-2.5 text-sm text-white focus:border-[#C6A15B] focus:outline-none cursor-pointer"
            >
              <option value="all">Todos los puertos ({selectablePorts.length})</option>
              {selectablePorts.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
              <option value="general">General (Federal Nacional)</option>
            </select>
          </div>

          {/* 02 Terminal */}
          <div className="lg:col-span-3 space-y-1.5">
            <label
              htmlFor="filter-terminal"
              className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-[#8FA0B5]"
            >
              <span className="font-mono text-[#C6A15B]">02</span>
              Terminal / Operador
            </label>
            <select
              id="filter-terminal"
              value={filters.terminalId}
              onChange={(e) => {
                setPage(1);
                onFilterChange({ terminalId: e.target.value, subterminalId: 'all' });
              }}
              className="w-full rounded-lg border border-white/15 bg-[#070B10] px-3 py-2.5 text-sm text-white focus:border-[#C6A15B] focus:outline-none cursor-pointer"
            >
              <option value="all">Todas las terminales ({scopedTerminals.length})</option>
              <option value="port-general">Generales del puerto / ASIPONA</option>
              {scopedTerminals.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </div>

          {/* 03 Concepto / Capítulo */}
          <div className="lg:col-span-3 space-y-1.5">
            <label
              htmlFor="filter-chapter"
              className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-[#8FA0B5]"
            >
              <span className="font-mono text-[#C6A15B]">03</span>
              Concepto Principal
            </label>
            <select
              id="filter-chapter"
              value={filters.chapter}
              onChange={(e) => {
                setPage(1);
                onFilterChange({ chapter: e.target.value });
              }}
              className="w-full rounded-lg border border-white/15 bg-[#070B10] px-3 py-2.5 text-sm text-white focus:border-[#C6A15B] focus:outline-none cursor-pointer"
            >
              <option value="all">Todos los conceptos ({sidebarChapters.length})</option>
              {sidebarChapters.map((ch) => (
                <option key={ch.chapter} value={ch.chapter}>
                  {ch.chapter} ({ch.items.length})
                </option>
              ))}
            </select>
          </div>

          {/* 04 ROE MXN/USD */}
          <div className="lg:col-span-3 space-y-1.5">
            <label
              htmlFor="filter-roe"
              className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-[#8FA0B5]"
            >
              <span className="font-mono text-[#C6A15B]">04</span>
              ROE · MXN / USD
            </label>
            <div className="flex items-center rounded-lg border border-[#C6A15B]/50 bg-[#070B10] px-3 py-2">
              <input
                id="filter-roe"
                type="number"
                step="0.05"
                min="1"
                max="500"
                value={filters.roe}
                onChange={(e) => {
                  const parsed = parseFloat(e.target.value);
                  if (Number.isFinite(parsed) && parsed > 0) {
                    onFilterChange({ roe: parsed });
                  }
                }}
                className="w-full bg-transparent font-mono text-sm font-semibold text-white tabular-nums focus:outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
              />
              <span className="font-mono text-xs font-semibold text-[#C6A15B] ml-2">MXN/USD</span>
            </div>
          </div>
        </div>

        {/* Subterminal Quick Selector (when terminal has subterminals) */}
        {scopedSubterminals.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#8FA0B5]">
              Subterminal / Posición:
            </span>
            <button
              type="button"
              onClick={() => onFilterChange({ subterminalId: 'all' })}
              className={`px-3 py-1 text-xs rounded-md border transition-colors cursor-pointer ${
                filters.subterminalId === 'all'
                  ? 'border-[#C6A15B] bg-[#C6A15B]/15 text-white font-semibold'
                  : 'border-white/10 bg-[#070B10] text-[#8FA0B5] hover:text-white'
              }`}
            >
              Todas
            </button>
            {scopedSubterminals.map((sub) => (
              <button
                key={sub.id}
                type="button"
                onClick={() =>
                  onFilterChange({
                    subterminalId: filters.subterminalId === sub.id ? 'all' : sub.id,
                  })
                }
                className={`px-3 py-1 text-xs rounded-md border transition-colors cursor-pointer ${
                  filters.subterminalId === sub.id
                    ? 'border-[#2DD4BF] bg-[#2DD4BF]/15 text-[#2DD4BF] font-semibold'
                    : 'border-white/10 bg-[#070B10] text-[#B2C2D4] hover:text-white'
                }`}
              >
                {sub.name}
              </button>
            ))}
          </div>
        )}

        {/* Search + View Toggle Row (Fichas vs Matriz Simplificada) */}
        <div className="pt-3 border-t border-white/10 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-col sm:flex-row sm:items-center gap-3 flex-1">
            <div className="relative flex-1 max-w-md">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#64748B]"
                aria-hidden="true"
              />
              <input
                id="filter-search"
                type="search"
                value={filters.searchQuery}
                onChange={(e) => {
                  setPage(1);
                  onFilterChange({ searchQuery: e.target.value });
                }}
                placeholder="Buscar por concepto, código Optic, rubro o terminal..."
                className="w-full rounded-lg border border-white/15 bg-[#070B10] pl-9 pr-3 py-2 text-xs sm:text-sm text-white placeholder-[#64748B] focus:border-[#C6A15B] focus:outline-none"
              />
            </div>

            <label className="inline-flex items-center gap-2 text-xs text-[#B2C2D4] cursor-pointer select-none whitespace-nowrap">
              <input
                type="checkbox"
                id="toggle-federal-general"
                checked={filters.includeGeneralFederal}
                onChange={(e) => {
                  setPage(1);
                  onFilterChange({ includeGeneralFederal: e.target.checked });
                }}
                className="h-3.5 w-3.5 rounded accent-[#C6A15B] cursor-pointer"
              />
              <span>Incluir cargos federales (Capitanía / INAMI)</span>
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <div
              role="group"
              aria-label="Modo de visualización del tarifario"
              className="inline-flex rounded-lg border border-white/15 bg-[#070B10] p-0.5"
            >
              <button
                type="button"
                id="view-mode-fichas"
                onClick={() => onViewModeChange('ledger')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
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
                id="view-mode-matriz"
                onClick={() => onViewModeChange('matrix')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                  viewMode === 'matrix'
                    ? 'bg-[#C6A15B] text-[#070B10]'
                    : 'text-[#8FA0B5] hover:text-white'
                }`}
              >
                <Table2 className="h-3.5 w-3.5" aria-hidden="true" />
                Matriz Simplificada
              </button>
            </div>

            <button
              type="button"
              onClick={onExportCsv}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-white/15 bg-white/5 text-white hover:bg-white/10 transition-colors cursor-pointer"
            >
              <Download className="h-3.5 w-3.5 text-[#C6A15B]" aria-hidden="true" />
              Exportar CSV
            </button>

            <button
              type="button"
              onClick={() => {
                setPage(1);
                onResetFilters();
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs text-[#8FA0B5] hover:text-white cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              Limpiar
            </button>
          </div>
        </div>
      </div>

      {/* Empty State */}
      {filteredTariffs.length === 0 ? (
        <div className="rounded-2xl border border-white/10 bg-[#0C131D] p-12 text-center space-y-1.5">
          <h3 className="font-display text-lg font-semibold text-white">
            Sin tarifas portuarias para este filtro
          </h3>
          <p className="text-sm text-[#8FA0B5]">
            Cambie de puerto, concepto principal o limpie la búsqueda.
          </p>
        </div>
      ) : viewMode === 'ledger' ? (
        /* ORIGINAL V1 BLACK LEDGER LAYOUT: STICKY CHAPTER INDEX + RICH EXECUTIVE FICHAS */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Sticky Sidebar: Índice Black Ledger */}
          <aside className="lg:col-span-3 lg:sticky lg:top-20 rounded-2xl border border-white/10 bg-[#0C131D] p-4 space-y-3">
            <div>
              <div className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[#C6A15B]">
                Índice Black Ledger
              </div>
              <h3 className="font-display text-lg font-semibold text-white mt-0.5">
                Capítulos tarifarios
              </h3>
            </div>

            <div className="space-y-1 max-h-[60vh] overflow-y-auto pr-1">
              <button
                type="button"
                onClick={() => onFilterChange({ chapter: 'all' })}
                className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  filters.chapter === 'all'
                    ? 'bg-[#172436] text-white border border-white/15'
                    : 'text-[#8FA0B5] hover:text-white hover:bg-white/[0.04]'
                }`}
              >
                <span>Todos los capítulos</span>
                <span className="font-mono text-[#C6A15B] tabular-nums">
                  {sidebarChapters.reduce((acc, g) => acc + g.items.length, 0)}
                </span>
              </button>

              {sidebarChapters.map((g) => {
                const active = filters.chapter === g.chapter;
                const cleanTitle = g.chapter.replace(/^\d+\s*[·.\-–]\s*/, '');
                return (
                  <button
                    key={g.chapter}
                    type="button"
                    onClick={() =>
                      onFilterChange({ chapter: active ? 'all' : g.chapter })
                    }
                    className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-xs transition-colors cursor-pointer text-left ${
                      active
                        ? 'bg-[#C6A15B]/15 text-[#E3C890] border border-[#C6A15B]/40 font-semibold'
                        : 'text-[#B2C2D4] hover:text-white hover:bg-white/[0.04]'
                    }`}
                  >
                    <span className="truncate">
                      <span className="font-mono text-[#C6A15B] mr-1.5">{g.indexLabel}</span>
                      {cleanTitle}
                    </span>
                    <span className="font-mono text-[11px] text-[#8FA0B5] tabular-nums shrink-0">
                      {g.items.length}
                    </span>
                  </button>
                );
              })}
            </div>
          </aside>

          {/* Right Main Ledger: Rich Executive Fichas */}
          <div className="lg:col-span-9 space-y-5">
            {chapters.map((group) => {
              const cleanTitle = group.chapter.replace(/^\d+\s*[·.\-–]\s*/, '');
              const isCollapsed = Boolean(collapsedChapters[group.chapter]);
              return (
                <section
                  key={group.chapter}
                  className="rounded-2xl border border-white/10 bg-[#0C131D] overflow-hidden"
                >
                  {/* Numbered Chapter Header (v1 Signature Style) */}
                  <button
                    type="button"
                    onClick={() => toggleChapter(group.chapter)}
                    className="w-full flex items-center justify-between gap-4 bg-[#0F1824] px-5 py-4 text-left hover:bg-[#131F2E] transition-colors cursor-pointer border-b border-white/10"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#C6A15B]/35 bg-[#C6A15B]/10 font-mono text-xs font-bold text-[#C6A15B] tabular-nums">
                        {group.indexLabel}
                      </div>
                      <div className="min-w-0">
                        <h3 className="font-display text-lg font-semibold text-white truncate">
                          {cleanTitle}
                        </h3>
                        <p className="text-xs text-[#8FA0B5]">
                          {group.items.length}{' '}
                          {group.items.length === 1 ? 'ficha tarifaria' : 'fichas tarifarias'} ·
                          Gastos Portuarios Oficiales
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      <span className="hidden sm:inline font-mono text-[11px] text-[#8FA0B5] tabular-nums">
                        ROE {filters.roe.toFixed(2)} MXN/USD
                      </span>
                      {isCollapsed ? (
                        <ChevronRight className="h-4 w-4 text-[#C6A15B]" aria-hidden="true" />
                      ) : (
                        <ChevronDown className="h-4 w-4 text-[#C6A15B]" aria-hidden="true" />
                      )}
                    </div>
                  </button>

                  {/* Rich Executive Fichas Inside Chapter */}
                  {!isCollapsed && (
                    <div className="divide-y divide-white/10">
                      {group.items.map((tariff) => {
                        const label = getBilingualLabel(
                          tariff.conceptEs,
                          tariff.conceptEn,
                          language
                        );
                        const dual = convertCurrency(
                          tariff.rateAmount,
                          tariff.currency,
                          filters.roe
                        );
                        const fallbackOptic = resolveDefaultOpticMeta(tariff.chapter);
                        const opticCode = tariff.code || fallbackOptic.code;
                        const opticRubro = tariff.optic || fallbackOptic.optic;
                        const opticDesc = tariff.description || fallbackOptic.description;

                        return (
                          <article
                            key={tariff.id}
                            className="p-5 sm:p-6 hover:bg-white/[0.018] transition-colors space-y-4"
                          >
                            {/* Top Row: Scope + Concept Title + Dual Currency Price */}
                            <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
                              <div className="min-w-0 flex-1 space-y-1">
                                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                                  <span className="font-semibold text-[#2DD4BF]">
                                    Tarifa Portuaria
                                  </span>
                                  <span className="text-[#475569]">·</span>
                                  <span className="font-semibold uppercase tracking-wide text-white">
                                    {tariff.portId === 'general'
                                      ? 'FEDERAL NACIONAL'
                                      : tariff.portName}
                                  </span>
                                  <span className="text-[#475569]">·</span>
                                  <span className="text-[#94A3B8]">
                                    {tariff.terminalName ?? 'Puerto General / ASIPONA'}
                                  </span>
                                  {tariff.subterminalName && (
                                    <>
                                      <span className="text-[#475569]">·</span>
                                      <span className="text-[#E3C890]">
                                        {tariff.subterminalName}
                                      </span>
                                    </>
                                  )}
                                </div>

                                <h4 className="font-display text-lg font-semibold text-white leading-snug">
                                  {cleanTitle} — {label.primary}
                                </h4>
                                {label.secondary && (
                                  <p className="text-xs text-[#8FA0B5] italic">{label.secondary}</p>
                                )}
                                <p className="text-xs text-[#94A3B8] leading-relaxed">
                                  {opticDesc}
                                </p>
                              </div>

                              {/* Right Dual-Currency Block (v1 Luminous Tabular Numbers) */}
                              <div className="flex items-start md:items-end justify-between md:flex-col gap-2 shrink-0 md:text-right">
                                {tariff.rateAmount !== null ? (
                                  <div className="flex items-baseline gap-5">
                                    <div>
                                      <div className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[#8FA0B5]">
                                        MXN {tariff.currency === 'MXN' ? '(Base)' : ''}
                                      </div>
                                      <div className="font-mono text-lg sm:text-xl font-bold text-white tabular-nums">
                                        {formatCurrency(dual.mxn, 'MXN')}
                                      </div>
                                    </div>
                                    <div>
                                      <div className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[#8FA0B5]">
                                        USD {tariff.currency === 'USD' ? '(Base)' : ''}
                                      </div>
                                      <div className="font-mono text-lg sm:text-xl font-bold text-[#2DD4BF] tabular-nums">
                                        {formatCurrency(dual.usd, 'USD')}
                                      </div>
                                    </div>
                                  </div>
                                ) : (
                                  <div className="font-mono text-sm font-semibold text-[#C6A15B]">
                                    Por cotizar · Sin factor
                                  </div>
                                )}
                                <div className="font-mono text-[11px] text-[#64748B] tabular-nums">
                                  Vigencia {tariff.effectiveDate}
                                  {tariff.validUntil ? ` / ${tariff.validUntil}` : ''}
                                </div>
                              </div>
                            </div>

                            {/* 4-Column Technical Spec Box inside every Ficha */}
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
                                {tariff.operatorRef && (
                                  <div className="font-mono text-[11px] text-[#64748B]">
                                    Ref. {tariff.operatorRef}
                                  </div>
                                )}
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
                                  Para qué se aplica
                                </div>
                                <div className="text-xs text-[#CBD5E1] leading-snug">
                                  {label.primary}
                                  {tariff.terminalName ? ` · ${tariff.terminalName}` : ''}
                                  {tariff.conditionNote &&
                                  tariff.conditionNote !== `${tariff.conceptEs} · ${tariff.chapter}`
                                    ? ` · ${tariff.conditionNote}`
                                    : ''}
                                </div>
                              </div>
                            </div>

                            {/* Bottom Utility Action Strip */}
                            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                              <span className="text-[11px] text-[#64748B]">
                                Tarifa portuaria oficial invariable · Aplica a atención directa y cualquier CLS
                              </span>

                              <div className="flex items-center gap-2">
                                {isAdmin && (
                                  <>
                                    <button
                                      type="button"
                                      aria-label={`Editar ${tariff.conceptEs}`}
                                      onClick={() => onEditTariff(tariff)}
                                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs rounded-lg border border-white/15 bg-[#070B10] text-[#B2C2D4] hover:text-white hover:border-white/30 cursor-pointer"
                                    >
                                      <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                                      Editar
                                    </button>
                                    <button
                                      type="button"
                                      aria-label={`Eliminar ${tariff.conceptEs}`}
                                      onClick={() => onDeleteTariff(tariff)}
                                      className="p-1.5 rounded-lg border border-white/15 bg-[#070B10] text-[#8FA0B5] hover:text-rose-400 hover:border-rose-500/40 cursor-pointer"
                                    >
                                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                                    </button>
                                  </>
                                )}
                              </div>
                            </div>
                          </article>
                        );
                      })}
                    </div>
                  )}
                </section>
              );
            })}
          </div>
        </div>
      ) : (
        /* MATRIZ SIMPLIFICADA (Streamlined Scannable Executive Table) */
        <div className="rounded-2xl border border-white/10 bg-[#0C131D] overflow-hidden">
          <div className="px-5 py-3.5 bg-[#0F1824] border-b border-white/10 flex items-center justify-between gap-3">
            <div>
              <h3 className="font-display text-base font-semibold text-white">
                Matriz Simplificada de Gastos Portuarios
              </h3>
              <p className="text-xs text-[#8FA0B5]">
                Vista resumida para consulta rápida con Código Optic, base de cálculo y conversión ROE {filters.roe.toFixed(2)}.
              </p>
            </div>
            <span className="font-mono text-xs text-[#C6A15B] tabular-nums">
              {filteredTariffs.length} conceptos
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-white/10 bg-[#0A1018] text-[11px] font-semibold uppercase tracking-[0.1em] text-[#8FA0B5]">
                  <th className="px-4 py-3">Concepto / Aplica a</th>
                  <th className="px-4 py-3">Puerto · Terminal</th>
                  <th className="px-3 py-3">Código · Optic</th>
                  <th className="px-4 py-3">Cómo se calcula</th>
                  <th className="px-4 py-3 text-right">Tarifa MXN</th>
                  <th className="px-4 py-3 text-right">Equiv. USD</th>
                  {isAdmin && <th className="px-3 py-3 text-right">Admin</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-white/10 text-xs">
                {paginatedRows.map((t) => {
                  const dual = convertCurrency(t.rateAmount, t.currency, filters.roe);
                  const fallbackOptic = resolveDefaultOpticMeta(t.chapter);
                  return (
                    <tr key={t.id} className="hover:bg-white/[0.025]">
                      <td className="px-4 py-3 max-w-xs">
                        <div className="font-semibold text-white">{t.chapter}</div>
                        <div className="text-[11px] text-[#94A3B8]">{t.conceptEs}</div>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <div className="text-[#CBD5E1] font-medium">
                          {t.portId === 'general' ? 'Federal Nacional' : t.portName}
                        </div>
                        <div className="text-[11px] text-[#64748B]">
                          {t.terminalName ?? 'Todas'}
                          {t.subterminalName ? ` · ${t.subterminalName}` : ''}
                        </div>
                      </td>
                      <td className="px-3 py-3 whitespace-nowrap">
                        <div className="font-mono text-[#E3C890] font-semibold">
                          {t.code || fallbackOptic.code}
                        </div>
                        <div className="font-mono text-[10px] text-[#8FA0B5]">
                          {t.optic || fallbackOptic.optic}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="text-[#CBD5E1]">{t.unitBase}</div>
                        {t.formulaExpr && (
                          <div className="font-mono text-[10px] text-[#2DD4BF]">
                            {t.formulaExpr}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-semibold text-white tabular-nums whitespace-nowrap">
                        {t.rateAmount !== null ? formatCurrency(dual.mxn, 'MXN') : 'Por cotizar'}
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-semibold text-[#2DD4BF] tabular-nums whitespace-nowrap">
                        {t.rateAmount !== null ? formatCurrency(dual.usd, 'USD') : '—'}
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

          {totalPages > 1 && (
            <div className="flex items-center justify-between border-t border-white/10 bg-[#0F1824] px-5 py-3 text-xs text-[#8FA0B5]">
              <span>
                Página <strong className="font-mono text-white">{safePage}</strong> de{' '}
                <strong className="font-mono text-white">{totalPages}</strong> (
                {filteredTariffs.length} registros)
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="px-3 py-1 rounded-md border border-white/15 text-white disabled:opacity-40 cursor-pointer"
                >
                  Anterior
                </button>
                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="px-3 py-1 rounded-md border border-white/15 text-white disabled:opacity-40 cursor-pointer"
                >
                  Siguiente
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
