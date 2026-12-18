import { useEffect, useMemo, useState } from 'react';
import {
  Briefcase,
  ChevronDown,
  ChevronRight,
  FileSpreadsheet,
  LayoutGrid,
  Pencil,
  Plus,
  Search,
  Table2,
  Trash2,
  Users,
  Wrench,
} from 'lucide-react';
import {
  AGENCY_FEE_CHAPTERS,
  buildAgencyChapterConceptGroups,
  buildTipoDirectoryGroups,
  classifyAgencyFeeChapter,
  classifyServiceKind,
  ORDERED_AGENCY_FEE_CHAPTERS,
  type AgencyFeeChapterKey,
  type DedicatedServiceKind,
} from '../lib/serviceDirectory';
import {
  convertCurrency,
  formatCurrency,
  getBilingualLabel,
  resolveDefaultOpticMeta,
} from '../lib/tariffLogic';
import type {
  AccessRole,
  LanguageMode,
  TariffRecord,
  ViewMode,
} from '../lib/types';

export type { DedicatedServiceKind };
export const classifyDedicatedService = classifyServiceKind;

interface ServiceTariffsTabProps {
  kind: DedicatedServiceKind;
  tariffs: TariffRecord[];
  roe: number;
  language: LanguageMode;
  role: AccessRole;
  onEditTariff: (tariff: TariffRecord) => void;
  onDeleteTariff: (tariff: TariffRecord) => void;
  onAddServiceTariff: (
    kind: DedicatedServiceKind,
    preset?: { chapter?: string; concept?: string }
  ) => void;
  onOpenGoogleSheets: () => void;
}

const SERVICE_META: Record<
  DedicatedServiceKind,
  {
    title: string;
    subtitle: string;
    emptyTitle: string;
    emptyBody: string;
    addLabel: string;
    badgeLabel: string;
    icon: typeof Briefcase;
  }
> = {
  agency: {
    title: 'Hoja Agenciamiento (Agency Fee · Husbandry Fee · Crew Change Fee)',
    subtitle:
      'Tarifario estándar de honorarios de agenciamiento portuario en puertos de México, organizado por Agency Fee, Husbandry Fee y Crew Change Fee.',
    emptyTitle: 'Sin tarifas de Agenciamiento cargadas todavía',
    emptyBody:
      'Conecte su Google Sheets para leer automáticamente su pestaña de Agenciamiento o registre tarifas directamente en cada concepto.',
    addLabel: 'Registrar tarifa de Agenciamiento',
    badgeLabel: 'Agenciamiento · Estándar ISS México',
    icon: Briefcase,
  },
  husbandry: {
    title: 'Hoja Husbandry Services',
    subtitle:
      'Servicios operativos a buque independientes al agenciamiento: CTM, refacciones, provisiones, lanchaje, basura y logística portuaria.',
    emptyTitle: 'Sin tarifas de Husbandry Services cargadas todavía',
    emptyBody:
      'Conecte su Google Sheets para leer su pestaña de Husbandry Services o registre nuevas tarifas operativas aquí.',
    addLabel: 'Registrar tarifa de Husbandry',
    badgeLabel: 'Husbandry Services · Cobertura Nacional',
    icon: Wrench,
  },
  crew_change: {
    title: 'Hoja Crew Change Services',
    subtitle:
      'Costos operativos de cambios de tripulación: traslados aeropuerto-puerto, hospedaje, cartas OK to Board y asistencia migratoria.',
    emptyTitle: 'Sin tarifas de Crew Change cargadas todavía',
    emptyBody:
      'Conecte su Google Sheets para importar su pestaña de Crew Change o registre los conceptos y costos operativos aquí.',
    addLabel: 'Registrar tarifa de Crew Change',
    badgeLabel: 'Crew Change · Cobertura Nacional',
    icon: Users,
  },
};

function getServiceDisplayHeading(tariff: TariffRecord, primaryLabel: string): {
  headline: string;
  sublabel?: string;
} {
  const cleanOptic = tariff.optic.trim();
  const cleanPrimary = primaryLabel.trim();
  const isGenericConcept =
    /^(tarifa|tariff|tarrif)\b/i.test(cleanPrimary) ||
    cleanPrimary.toLowerCase() === '20% agency fee' ||
    (tariff.description && cleanPrimary === tariff.description.trim());

  if (cleanOptic && isGenericConcept) {
    return {
      headline: cleanOptic,
      sublabel: cleanPrimary !== tariff.description.trim() ? cleanPrimary : undefined,
    };
  }
  if (
    cleanOptic &&
    !cleanPrimary.toLowerCase().includes(cleanOptic.toLowerCase()) &&
    cleanPrimary.length < 36
  ) {
    return {
      headline: `${cleanOptic} — ${cleanPrimary}`,
    };
  }
  return { headline: cleanPrimary || cleanOptic || tariff.chapter };
}

export function ServiceTariffsTab({
  kind,
  tariffs,
  roe,
  language,
  role,
  onEditTariff,
  onDeleteTariff,
  onAddServiceTariff,
  onOpenGoogleSheets,
}: ServiceTariffsTabProps) {
  const [search, setSearch] = useState('');
  const [selectedAgencyChapter, setSelectedAgencyChapter] =
    useState<AgencyFeeChapterKey>('agency_fee');
  const [selectedTipoKey, setSelectedTipoKey] = useState<string>('');
  const [collapsedChapters, setCollapsedChapters] = useState<Record<string, boolean>>({});
  const [viewMode, setViewMode] = useState<ViewMode>('ledger');
  const meta = SERVICE_META[kind];
  const Icon = meta.icon;
  const isAdmin = role === 'admin';
  const canCreate = role === 'user' || role === 'admin';

  useEffect(() => {
    setSearch('');
    setSelectedAgencyChapter('agency_fee');
    setSelectedTipoKey('');
    setCollapsedChapters({});
  }, [kind]);

  // =========================================================================
  // BRANCH A: AGENCIAMIENTO TAB
  // Left Index = ONLY 3 chapters (01 Agency Fee, 02 Husbandry Fee, 03 Crew Change Fee)
  // Right Side = ONLY the concepts belonging to the selected chapter!
  // =========================================================================
  const agencyChapterData = useMemo(() => {
    const byChapter: Record<AgencyFeeChapterKey, TariffRecord[]> = {
      agency_fee: [],
      husbandry_fee: [],
      crew_change_fee: [],
    };
    for (const t of tariffs) {
      byChapter[classifyAgencyFeeChapter(t)].push(t);
    }
    return byChapter;
  }, [tariffs]);

  const activeAgencySection = AGENCY_FEE_CHAPTERS[selectedAgencyChapter];

  const visibleAgencyConcepts = useMemo(() => {
    const baseGroups = buildAgencyChapterConceptGroups(
      agencyChapterData[selectedAgencyChapter],
      selectedAgencyChapter
    );
    const q = search.trim().toLowerCase();
    if (!q) return baseGroups;
    return baseGroups
      .map((group) => {
        if (group.label.toLowerCase().includes(q)) return group;
        const matchingItems = group.items.filter((t) =>
          [
            t.conceptEs,
            t.conceptEn,
            t.chapter,
            t.code,
            t.optic,
            t.description,
            t.unitBase,
            t.conditionNote,
            t.operatorRef,
          ]
            .join(' ')
            .toLowerCase()
            .includes(q)
        );
        return matchingItems.length > 0 ? { ...group, items: matchingItems } : null;
      })
      .filter((g): g is NonNullable<typeof g> => g !== null);
  }, [agencyChapterData, selectedAgencyChapter, search]);

  const agencyRegisteredCount = useMemo(
    () => visibleAgencyConcepts.reduce((acc, g) => acc + g.items.length, 0),
    [visibleAgencyConcepts]
  );

  // =========================================================================
  // BRANCH B: STANDALONE HUSBANDRY SERVICES & CREW CHANGE SERVICES TABS
  // Left directory = column "Tipo" (tariff.chapter).
  // Right panel = ONLY the concepts belonging to the selected Tipo.
  // =========================================================================
  const searchedStandaloneTariffs = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return tariffs;
    return tariffs.filter((t) =>
      [
        t.conceptEs,
        t.conceptEn,
        t.chapter,
        t.code,
        t.optic,
        t.description,
        t.unitBase,
        t.conditionNote,
        t.operatorRef,
      ]
        .join(' ')
        .toLowerCase()
        .includes(q)
    );
  }, [tariffs, search]);

  const standaloneTipoGroups = useMemo(
    () => buildTipoDirectoryGroups(searchedStandaloneTariffs),
    [searchedStandaloneTariffs]
  );

  const activeTipoGroup = useMemo(() => {
    if (standaloneTipoGroups.length === 0) return null;
    if (selectedTipoKey) {
      const found = standaloneTipoGroups.find((g) => g.key === selectedTipoKey);
      if (found) return found;
    }
    return standaloneTipoGroups[0];
  }, [standaloneTipoGroups, selectedTipoKey]);

  const visibleStandaloneTariffs = useMemo(
    () => activeTipoGroup?.items ?? [],
    [activeTipoGroup]
  );

  const hasLegacyFallbackTipoOnly = useMemo(() => {
    if (tariffs.length === 0 || standaloneTipoGroups.length !== 1) return false;
    const onlyKey = standaloneTipoGroups[0].key;
    return (
      onlyKey === 'crew change services' ||
      onlyKey === 'husbandry services'
    );
  }, [tariffs.length, standaloneTipoGroups]);

  function toggleChapter(key: string) {
    setCollapsedChapters((prev) => ({ ...prev, [key]: !prev[key] }));
  }

  return (
    <div className="space-y-6">
      {/* Header & Controls */}
      <div className="rounded-2xl border border-white/10 bg-[#0C131D] p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#C6A15B]">
              <Icon className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{meta.badgeLabel}</span>
              <span className="text-[#475569]">·</span>
              <span className="font-mono text-[#8FA0B5] tabular-nums">
                {kind === 'agency'
                  ? `${activeAgencySection.heading}: ${activeAgencySection.items.length} conceptos · ${agencyRegisteredCount} tarifas`
                  : activeTipoGroup
                    ? `Tipo: ${activeTipoGroup.title} · ${visibleStandaloneTariffs.length} conceptos`
                    : `${tariffs.length} conceptos`}{' '}
                · ROE {roe.toFixed(2)}
              </span>
            </div>
            <h2 className="font-display text-xl font-semibold text-white">{meta.title}</h2>
            <p className="text-xs text-[#8FA0B5]">{meta.subtitle}</p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <div className="relative w-full sm:w-56">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#64748B]"
                aria-hidden="true"
              />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar concepto, código Optic..."
                className="w-full rounded-lg border border-white/15 bg-[#070B10] pl-8 pr-3 py-1.5 text-xs text-white placeholder-[#64748B] focus:border-[#C6A15B] focus:outline-none"
              />
            </div>

            <div
              role="group"
              aria-label="Modo de vista"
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

            <button
              type="button"
              onClick={onOpenGoogleSheets}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-[#2DD4BF]/40 bg-[#2DD4BF]/10 text-[#2DD4BF] hover:bg-[#2DD4BF]/20 cursor-pointer"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" aria-hidden="true" />
              Sheets
            </button>

            {canCreate && (
              <button
                type="button"
                onClick={() =>
                  onAddServiceTariff(
                    kind,
                    kind === 'agency'
                      ? { chapter: activeAgencySection.heading }
                      : activeTipoGroup && !hasLegacyFallbackTipoOnly
                        ? { chapter: activeTipoGroup.title }
                        : undefined
                  )
                }
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-[#C6A15B] text-[#070B10] hover:bg-[#D5B26E] cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Agregar Tarifa
              </button>
            )}
          </div>
        </div>
      </div>

      {/* ===================================================================
          AGENCIAMIENTO VIEW: Left 3 Chapters -> Right Selected Chapter Concepts ONLY
      =================================================================== */}
      {kind === 'agency' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Sticky Sidebar: ONLY Agency Fee, Husbandry Fee, Crew Change Fee */}
          <aside
            id="service-index-sidebar-agency"
            className="lg:col-span-3 lg:sticky lg:top-20 rounded-2xl border border-white/10 bg-[#0C131D] p-4 space-y-3"
          >
            <div>
              <div className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[#C6A15B]">
                Índice Black Ledger
              </div>
              <h3 className="font-display text-lg font-semibold text-white mt-0.5">
                Capítulos tarifarios
              </h3>
            </div>

            <div className="space-y-1">
              {ORDERED_AGENCY_FEE_CHAPTERS.map((sec) => {
                const active = selectedAgencyChapter === sec.chapterKey;
                const regCount = agencyChapterData[sec.chapterKey].length;
                return (
                  <button
                    key={sec.chapterKey}
                    type="button"
                    onClick={() => setSelectedAgencyChapter(sec.chapterKey)}
                    className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-lg text-xs transition-colors cursor-pointer text-left ${
                      active
                        ? 'bg-[#C6A15B]/15 text-[#E3C890] border border-[#C6A15B]/40 font-semibold'
                        : 'text-[#B2C2D4] hover:text-white hover:bg-white/[0.04]'
                    }`}
                  >
                    <span className="truncate">
                      <span className="font-mono text-[#C6A15B] mr-1.5">
                        {sec.indexLabel}
                      </span>
                      {sec.heading}
                    </span>
                    <span className="font-mono text-[11px] text-[#8FA0B5] tabular-nums shrink-0">
                      {regCount > 0 ? regCount : sec.items.length}
                    </span>
                  </button>
                );
              })}
            </div>
          </aside>

          {/* Right Panel: ONLY the Concepts for the Selected Agenciamiento Chapter */}
          <div className="lg:col-span-9 space-y-5">
            {visibleAgencyConcepts.length === 0 ? (
              <div className="rounded-2xl border border-white/10 bg-[#0C131D] p-12 text-center space-y-2">
                <h3 className="font-display text-lg font-semibold text-white">
                  Sin conceptos que coincidan con &ldquo;{search}&rdquo;
                </h3>
                <p className="text-xs text-[#8FA0B5]">
                  Limpie la búsqueda para ver los conceptos de {activeAgencySection.heading}.
                </p>
              </div>
            ) : viewMode === 'ledger' ? (
              <section className="rounded-2xl border border-white/10 bg-[#0C131D] overflow-hidden">
                <button
                  type="button"
                  onClick={() => toggleChapter(activeAgencySection.chapterKey)}
                  className="w-full flex items-center justify-between gap-4 bg-[#0F1824] px-5 py-4 text-left hover:bg-[#131F2E] transition-colors cursor-pointer border-b border-white/10"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#C6A15B]/35 bg-[#C6A15B]/10 font-mono text-xs font-bold text-[#C6A15B] tabular-nums">
                      {activeAgencySection.indexLabel}
                    </div>
                    <div className="min-w-0">
                      <h3 className="font-display text-lg font-semibold text-white truncate">
                        {activeAgencySection.heading}
                      </h3>
                      <p className="text-xs text-[#8FA0B5]">
                        {visibleAgencyConcepts.length} conceptos · {agencyRegisteredCount}{' '}
                        {agencyRegisteredCount === 1
                          ? 'tarifa registrada'
                          : 'tarifas registradas'}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <span className="hidden sm:inline font-mono text-[11px] text-[#8FA0B5] tabular-nums">
                      ROE {roe.toFixed(2)} MXN/USD
                    </span>
                    {collapsedChapters[activeAgencySection.chapterKey] ? (
                      <ChevronRight className="h-4 w-4 text-[#C6A15B]" aria-hidden="true" />
                    ) : (
                      <ChevronDown className="h-4 w-4 text-[#C6A15B]" aria-hidden="true" />
                    )}
                  </div>
                </button>

                {!collapsedChapters[activeAgencySection.chapterKey] && (
                  <div className="divide-y divide-white/10">
                    {visibleAgencyConcepts.map((conceptGroup) => {
                      if (conceptGroup.items.length === 0) {
                        return (
                          <article
                            key={conceptGroup.id}
                            className="px-5 sm:px-6 py-4 hover:bg-white/[0.015] transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                          >
                            <div className="min-w-0 space-y-0.5">
                              <div className="flex items-center gap-2 text-xs">
                                <span className="font-mono font-bold text-[#C6A15B]">
                                  {conceptGroup.indexLabel}
                                </span>
                                <span className="text-[#475569]">·</span>
                                <span className="text-[#8FA0B5]">
                                  {activeAgencySection.heading}
                                </span>
                                <span className="text-[#475569]">·</span>
                                <span className="text-[#2DD4BF]">Cualquier puerto MX</span>
                              </div>
                              <h4 className="font-display text-base font-semibold text-white">
                                {conceptGroup.label}
                              </h4>
                            </div>

                            <div className="flex items-center gap-3 shrink-0">
                              <span className="font-mono text-xs text-[#64748B]">
                                Sin tarifa · Por cotizar
                              </span>
                              {canCreate && !conceptGroup.isOther && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    onAddServiceTariff('agency', {
                                      chapter: activeAgencySection.heading,
                                      concept: conceptGroup.label,
                                    })
                                  }
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-[#C6A15B]/40 bg-[#C6A15B]/10 text-[#E3C890] hover:bg-[#C6A15B]/20 cursor-pointer"
                                >
                                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                                  Registrar tarifa
                                </button>
                              )}
                            </div>
                          </article>
                        );
                      }

                      return conceptGroup.items.map((tariff) => {
                        const label = getBilingualLabel(
                          tariff.conceptEs,
                          tariff.conceptEn,
                          language
                        );
                        const dual = convertCurrency(tariff.rateAmount, tariff.currency, roe);
                        const isPercent = tariff.unitBase.includes('%');
                        const fallbackOptic = resolveDefaultOpticMeta(tariff.chapter);
                        const opticCode = tariff.code || fallbackOptic.code;
                        const opticRubro = tariff.optic || conceptGroup.label;
                        const opticDesc = tariff.description || fallbackOptic.description;
                        const heading = getServiceDisplayHeading(tariff, label.primary);

                        return (
                          <article
                            key={tariff.id}
                            className="p-5 sm:p-6 hover:bg-white/[0.018] transition-colors space-y-4"
                          >
                            <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
                              <div className="min-w-0 flex-1 space-y-1">
                                <div className="flex flex-wrap items-center gap-x-2 text-xs">
                                  <span className="font-mono font-bold text-[#C6A15B]">
                                    {conceptGroup.indexLabel}
                                  </span>
                                  <span className="font-semibold text-[#C6A15B]">
                                    {conceptGroup.label}
                                  </span>
                                  <span className="text-[#475569]">·</span>
                                  <span className="text-[#2DD4BF]">
                                    Cualquier puerto de México
                                  </span>
                                  {tariff.operatorRef && (
                                    <>
                                      <span className="text-[#475569]">·</span>
                                      <span className="font-mono text-[#8FA0B5]">
                                        {tariff.operatorRef}
                                      </span>
                                    </>
                                  )}
                                </div>
                                <h4 className="font-display text-lg font-semibold text-white leading-snug">
                                  {heading.headline}
                                </h4>
                                {heading.sublabel && (
                                  <p className="text-xs font-medium text-[#E3C890]">
                                    {heading.sublabel}
                                  </p>
                                )}
                                {label.secondary && (
                                  <p className="text-xs text-[#8FA0B5] italic">
                                    {label.secondary}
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
                                        Comisión
                                      </div>
                                      <div className="font-mono text-xl font-bold text-[#E3C890] tabular-nums">
                                        {tariff.rateAmount}%
                                      </div>
                                    </div>
                                  ) : (
                                    <div className="flex items-baseline gap-5">
                                      <div>
                                        <div className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[#8FA0B5]">
                                          USD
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
                                  Para qué se aplica
                                </div>
                                <div className="text-xs text-[#CBD5E1] leading-snug">
                                  {tariff.conditionNote ||
                                    'Aplica en cualquier puerto de México'}
                                </div>
                              </div>
                            </div>

                            {isAdmin && (
                              <div className="flex flex-wrap items-center justify-end gap-2">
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
                      });
                    })}
                  </div>
                )}
              </section>
            ) : (
              <div className="rounded-2xl border border-white/10 bg-[#0C131D] overflow-hidden">
                <div className="px-5 py-3.5 bg-[#0F1824] border-b border-white/10 flex items-center justify-between gap-3">
                  <div>
                    <h3 className="font-display text-base font-semibold text-white">
                      Matriz · {activeAgencySection.indexLabel} {activeAgencySection.heading}
                    </h3>
                    <p className="text-xs text-[#8FA0B5]">
                      Conceptos del capítulo con Código Optic, base de cálculo y ROE{' '}
                      {roe.toFixed(2)}.
                    </p>
                  </div>
                  <span className="font-mono text-xs text-[#C6A15B] tabular-nums">
                    {visibleAgencyConcepts.length} conceptos
                  </span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-white/10 bg-[#0A1018] text-[11px] font-semibold uppercase tracking-[0.1em] text-[#8FA0B5]">
                        <th className="px-4 py-3">Concepto / Servicio</th>
                        <th className="px-3 py-3">Código · Optic</th>
                        <th className="px-4 py-3">Cómo se calcula</th>
                        <th className="px-4 py-3 text-right">Tarifa USD</th>
                        <th className="px-4 py-3 text-right">Equiv. MXN</th>
                        {(isAdmin || canCreate) && (
                          <th className="px-3 py-3 text-right">Acción</th>
                        )}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/10 text-xs">
                      {visibleAgencyConcepts.flatMap((group) => {
                        if (group.items.length === 0) {
                          return [
                            <tr key={group.id} className="hover:bg-white/[0.02]">
                              <td className="px-4 py-3">
                                <div className="font-medium text-white">
                                  <span className="font-mono text-[#C6A15B] mr-2">
                                    {group.indexLabel}
                                  </span>
                                  {group.label}
                                </div>
                              </td>
                              <td className="px-3 py-3 font-mono text-[11px] text-[#64748B]">
                                —
                              </td>
                              <td className="px-4 py-3 text-[#64748B]">Por definir</td>
                              <td className="px-4 py-3 text-right font-mono text-[#64748B]">
                                Por cotizar
                              </td>
                              <td className="px-4 py-3 text-right font-mono text-[#64748B]">
                                —
                              </td>
                              {(isAdmin || canCreate) && (
                                <td className="px-3 py-3 text-right whitespace-nowrap">
                                  {canCreate && !group.isOther && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        onAddServiceTariff('agency', {
                                          chapter: activeAgencySection.heading,
                                          concept: group.label,
                                        })
                                      }
                                      className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold rounded border border-[#C6A15B]/40 text-[#E3C890] hover:bg-[#C6A15B]/15 cursor-pointer"
                                    >
                                      <Plus className="h-3 w-3" aria-hidden="true" />
                                      Registrar
                                    </button>
                                  )}
                                </td>
                              )}
                            </tr>,
                          ];
                        }

                        return group.items.map((t) => {
                          const dual = convertCurrency(t.rateAmount, t.currency, roe);
                          const isPercent = t.unitBase.includes('%');
                          const fallbackOptic = resolveDefaultOpticMeta(t.chapter);
                          const heading = getServiceDisplayHeading(t, t.conceptEs);
                          return (
                            <tr key={t.id} className="hover:bg-white/[0.025]">
                              <td className="px-4 py-3">
                                <div className="font-medium text-white">
                                  <span className="font-mono text-[#C6A15B] mr-2">
                                    {group.indexLabel}
                                  </span>
                                  {heading.headline}
                                </div>
                                <div className="text-[11px] text-[#8FA0B5]">
                                  {t.conditionNote || t.description}
                                </div>
                              </td>
                              <td className="px-3 py-3 whitespace-nowrap">
                                <div className="font-mono text-[#E3C890]">
                                  {t.code || fallbackOptic.code}
                                </div>
                                <div className="font-mono text-[10px] text-[#8FA0B5]">
                                  {t.optic || group.label}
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
                              {(isAdmin || canCreate) && (
                                <td className="px-3 py-3 text-right whitespace-nowrap">
                                  {isAdmin && (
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
                                  )}
                                </td>
                              )}
                            </tr>
                          );
                        });
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        </div>
      ) : (
        /* ===================================================================
           STANDALONE HUSBANDRY SERVICES & CREW CHANGE SERVICES VIEWS
           Left directory = columna "Tipo" (tariff.chapter).
           Right panel = ONLY the concepts belonging to the selected Tipo.
        =================================================================== */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Sticky Sidebar: Directory by column "Tipo" */}
          <aside
            id={`service-index-sidebar-${kind}`}
            className="lg:col-span-3 lg:sticky lg:top-20 rounded-2xl border border-white/10 bg-[#0C131D] p-4 space-y-3"
          >
            <div>
              <div className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[#C6A15B]">
                Directorio por Tipo
              </div>
              <h3 className="font-display text-lg font-semibold text-white mt-0.5">
                Tipo
              </h3>
              <p className="text-[11px] text-[#8FA0B5] mt-0.5">
                {standaloneTipoGroups.length}{' '}
                {standaloneTipoGroups.length === 1 ? 'tipo' : 'tipos'} ·{' '}
                {searchedStandaloneTariffs.length}{' '}
                {searchedStandaloneTariffs.length === 1 ? 'concepto' : 'conceptos'}
              </p>
            </div>

            <div className="space-y-1 max-h-[60vh] overflow-y-auto pr-1">
              {standaloneTipoGroups.map((tipoGroup) => {
                const active = activeTipoGroup?.key === tipoGroup.key;
                return (
                  <button
                    key={tipoGroup.key}
                    type="button"
                    onClick={() => setSelectedTipoKey(tipoGroup.key)}
                    className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-lg text-xs transition-colors cursor-pointer text-left ${
                      active
                        ? 'bg-[#C6A15B]/15 text-[#E3C890] border border-[#C6A15B]/45 font-semibold'
                        : 'text-[#B2C2D4] border border-transparent hover:text-white hover:bg-white/[0.04]'
                    }`}
                  >
                    <span className="truncate">
                      <span className="font-mono text-[#C6A15B] mr-1.5">
                        {tipoGroup.indexLabel}
                      </span>
                      {tipoGroup.title}
                    </span>
                    <span className="font-mono text-[11px] text-[#8FA0B5] tabular-nums shrink-0">
                      {tipoGroup.items.length}
                    </span>
                  </button>
                );
              })}

              {standaloneTipoGroups.length === 0 && (
                <p className="px-2 py-2 text-[11px] text-[#64748B]">
                  Los tipos aparecerán automáticamente al importar su hoja con columna Tipo o al
                  registrar conceptos de{' '}
                  {kind === 'husbandry' ? 'Husbandry Services' : 'Crew Change'}.
                </p>
              )}
            </div>
          </aside>

          {/* Right Main Content: ONLY the concepts belonging to the selected Tipo */}
          <div className="lg:col-span-9 space-y-4">
            {hasLegacyFallbackTipoOnly && (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-[#C6A15B]/35 bg-[#C6A15B]/10 px-4 py-3 text-xs">
                <p className="text-[#E3C890] leading-relaxed">
                  Estas tarifas se cargaron antes de activar la columna <strong className="text-white">Tipo</strong>. Re-importe su hoja desde Google Sheets para clasificar cada concepto por su Tipo real, o edite el campo Tipo en cada ficha.
                </p>
                <button
                  type="button"
                  onClick={onOpenGoogleSheets}
                  className="shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#2DD4BF] text-[#070B10] font-semibold hover:bg-[#5EEAD4] cursor-pointer"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5" aria-hidden="true" />
                  Sincronizar columna Tipo
                </button>
              </div>
            )}

            {!activeTipoGroup || visibleStandaloneTariffs.length === 0 ? (
              <div className="rounded-2xl border border-white/10 bg-[#0C131D] p-12 text-center space-y-4">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-[#C6A15B]/30 bg-[#C6A15B]/10 text-[#C6A15B]">
                  <Icon className="h-6 w-6" aria-hidden="true" />
                </div>
                <div className="space-y-1.5 max-w-lg mx-auto">
                  <h3 className="font-display text-lg font-semibold text-white">
                    {search.trim() ? 'Sin resultados para su búsqueda' : meta.emptyTitle}
                  </h3>
                  <p className="text-xs text-[#8FA0B5] leading-relaxed">{meta.emptyBody}</p>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                  <button
                    type="button"
                    onClick={onOpenGoogleSheets}
                    className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-lg bg-[#2DD4BF] text-[#070B10] hover:bg-[#5EEAD4] cursor-pointer"
                  >
                    <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />
                    Conectar Google Sheets y leer datos
                  </button>
                  {canCreate && (
                    <button
                      type="button"
                      onClick={() => onAddServiceTariff(kind)}
                      className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold rounded-lg border border-[#C6A15B]/50 bg-[#C6A15B]/15 text-[#E3C890] hover:bg-[#C6A15B]/25 cursor-pointer"
                    >
                      <Plus className="h-4 w-4" aria-hidden="true" />
                      {meta.addLabel}
                    </button>
                  )}
                </div>
              </div>
            ) : viewMode === 'ledger' ? (
              <section className="rounded-2xl border border-white/10 bg-[#0C131D] overflow-hidden">
                <div className="flex flex-wrap items-center justify-between gap-4 bg-[#0F1824] px-5 py-4 border-b border-white/10">
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#C6A15B]/35 bg-[#C6A15B]/10 font-mono text-xs font-bold text-[#C6A15B] tabular-nums">
                      {activeTipoGroup.indexLabel}
                    </div>
                    <div className="min-w-0">
                      <div className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#C6A15B]">
                        Tipo seleccionado
                      </div>
                      <h3 className="font-display text-lg font-semibold text-white truncate">
                        {activeTipoGroup.title}
                      </h3>
                      <p className="text-xs text-[#8FA0B5]">
                        {activeTipoGroup.items.length}{' '}
                        {activeTipoGroup.items.length === 1
                          ? 'concepto integrado en este tipo'
                          : 'conceptos integrados en este tipo'}
                      </p>
                    </div>
                  </div>
                  {canCreate && (
                    <button
                      type="button"
                      onClick={() =>
                        onAddServiceTariff(kind, {
                          chapter: hasLegacyFallbackTipoOnly ? undefined : activeTipoGroup.title,
                        })
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-[#C6A15B]/45 bg-[#C6A15B]/15 text-[#E3C890] hover:bg-[#C6A15B]/25 cursor-pointer"
                    >
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      Agregar concepto
                    </button>
                  )}
                </div>

                <div className="divide-y divide-white/10">
                  {activeTipoGroup.items.map((tariff) => {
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
                    const fallbackOptic = resolveDefaultOpticMeta(tariff.chapter);
                    const opticCode = tariff.code || fallbackOptic.code;
                    const opticRubro = tariff.optic || fallbackOptic.optic;
                    const opticDesc =
                      tariff.description || fallbackOptic.description;
                    const heading = getServiceDisplayHeading(tariff, label.primary);

                    return (
                      <article
                        key={tariff.id}
                        className="p-5 sm:p-6 hover:bg-white/[0.018] transition-colors space-y-4"
                      >
                        <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex flex-wrap items-center gap-x-2 text-xs">
                              <span className="font-semibold text-[#C6A15B]">
                                {tariff.chapter}
                              </span>
                              <span className="text-[#475569]">·</span>
                              <span className="text-[#2DD4BF]">
                                Cualquier puerto de México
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
                                <div className="font-mono text-xl font-bold text-[#E3C890] tabular-nums">
                                  {tariff.rateAmount}%
                                </div>
                              ) : (
                                <div className="flex items-baseline gap-5">
                                  <div>
                                    <div className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[#8FA0B5]">
                                      USD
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
                              Para qué se aplica
                            </div>
                            <div className="text-xs text-[#CBD5E1] leading-snug">
                              {tariff.conditionNote ||
                                'Aplica en cualquier puerto de México'}
                            </div>
                          </div>
                        </div>

                        {isAdmin && (
                          <div className="flex flex-wrap items-center justify-end gap-2">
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
              </section>
            ) : (
              <div className="rounded-2xl border border-white/10 bg-[#0C131D] overflow-hidden">
                <div className="flex flex-wrap items-center justify-between gap-3 bg-[#0F1824] px-5 py-3.5 border-b border-white/10">
                  <div className="flex items-center gap-2.5">
                    <span className="font-mono text-xs font-bold text-[#C6A15B]">
                      {activeTipoGroup.indexLabel}
                    </span>
                    <h3 className="font-display text-base font-semibold text-white">
                      {activeTipoGroup.title}
                    </h3>
                    <span className="font-mono text-[11px] text-[#8FA0B5]">
                      ({activeTipoGroup.items.length} conceptos)
                    </span>
                  </div>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-white/10 bg-[#0A1018] text-[11px] font-semibold uppercase tracking-[0.1em] text-[#8FA0B5]">
                        <th className="px-4 py-3">Concepto / Servicio</th>
                        <th className="px-3 py-3">Código · Optic</th>
                        <th className="px-4 py-3">Cómo se calcula</th>
                        <th className="px-4 py-3 text-right">Tarifa USD</th>
                        <th className="px-4 py-3 text-right">Equiv. MXN</th>
                        {isAdmin && <th className="px-3 py-3 text-right">Admin</th>}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/10 text-xs">
                      {visibleStandaloneTariffs.map((t) => {
                        const dual = convertCurrency(t.rateAmount, t.currency, roe);
                        const isPercent = t.unitBase.includes('%');
                        const fallbackOptic = resolveDefaultOpticMeta(t.chapter);
                        const heading = getServiceDisplayHeading(t, t.conceptEs);
                        return (
                          <tr key={t.id} className="hover:bg-white/[0.025]">
                            <td className="px-4 py-3">
                              <div className="font-medium text-white">{heading.headline}</div>
                              <div className="text-[11px] text-[#8FA0B5]">
                                {t.conditionNote || t.description}
                              </div>
                            </td>
                            <td className="px-3 py-3 whitespace-nowrap">
                              <div className="font-mono text-[#E3C890]">
                                {t.code || fallbackOptic.code}
                              </div>
                              <div className="font-mono text-[10px] text-[#8FA0B5]">
                                {t.optic || fallbackOptic.optic}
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
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
