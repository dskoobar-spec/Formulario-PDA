import { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  ChevronRight,
  FunctionSquare,
  Link2,
  Minus,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  formulaUsesCrewVars,
  getCalcModeShortLabel,
  resolveHarborMasterScheduleTariffs,
} from '../lib/pdaEngine';
import type {
  PdaCalculationResult,
  PdaComputedConcept,
  PdaConcept,
  PdaFormData,
  PdaScheduleType,
  PdaSubItem,
  PdaWorkspaceConfig,
} from '../lib/pdaTypes';
import type { AccessRole, TariffRecord } from '../lib/types';
import type { PdaFormulaBuilderTarget } from './PdaFormulaBuilderModal';
import { classifyDedicatedService } from './ServiceTariffsTab';

function fmtUsd(val: number): string {
  return `$${val.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

interface MobilePdaConceptsViewProps {
  role: AccessRole;
  form: PdaFormData;
  config: PdaWorkspaceConfig;
  calc: PdaCalculationResult;
  allTariffs: TariffRecord[];
  selectedRubroId: string;
  onSelectRubroId: (rubroId: string) => void;
  onToggleRubroEnabled: (rubroId: string) => void;
  onPatchConcept: (conceptId: string, patch: Partial<PdaConcept>) => void;
  onPatchSubItem: (conceptId: string, subId: string, patch: Partial<PdaSubItem>) => void;
  onToggleHarborMasterSchedule: (
    conceptId: string,
    subId: string,
    nextSchedule: PdaScheduleType
  ) => void;
  onAddSubItemQuick: (conceptId: string) => void;
  onDeleteSubItem: (conceptId: string, subId: string) => void;
  onMoveSubItem: (conceptId: string, subIdx: number, dir: -1 | 1) => void;
  onAddConceptToRubro: (rubroId: string) => string;
  onMoveConceptInRubro: (rubroId: string, conceptId: string, dir: -1 | 1) => void;
  onDeleteConcept: (conceptId: string) => void;
  onImportTariffToPda: (
    tariff: TariffRecord,
    target: { rubroId: string; conceptId?: string }
  ) => void;
  onOpenFormulaBuilder: (target: PdaFormulaBuilderTarget) => void;
  onOpenConceptEditModal: (concept: PdaConcept) => void;
}

const isCrewTransportConcept = (conceptId: string) =>
  conceptId === 'pda-crew-tr-local-on' ||
  conceptId === 'pda-crew-tr-local-off' ||
  conceptId === 'pda-crew-tr-foraneo-on' ||
  conceptId === 'pda-crew-tr-foraneo-off';

const isCrewHotelConcept = (conceptId: string) =>
  conceptId === 'pda-crew-hotel-local' || conceptId === 'pda-crew-hotel-cdmx';

export function MobilePdaConceptsView({
  role,
  form,
  config,
  calc,
  allTariffs,
  selectedRubroId,
  onSelectRubroId,
  onToggleRubroEnabled,
  onPatchConcept,
  onPatchSubItem,
  onToggleHarborMasterSchedule,
  onAddSubItemQuick,
  onDeleteSubItem,
  onMoveSubItem,
  onAddConceptToRubro,
  onMoveConceptInRubro,
  onDeleteConcept,
  onImportTariffToPda,
  onOpenFormulaBuilder,
  onOpenConceptEditModal,
}: MobilePdaConceptsViewProps) {
  const isAdmin = role === 'admin';
  const [selectedConceptId, setSelectedConceptId] = useState<string | null>(null);
  const [searchText, setSearchText] = useState('');
  const [tariffPickerTarget, setTariffPickerTarget] = useState<{
    rubroId: string;
    conceptId?: string;
  } | null>(null);
  const [tariffPickerQuery, setTariffPickerQuery] = useState('');

  const activeRubroBlock = useMemo(
    () => calc.rubros.find((r) => r.rubro.id === selectedRubroId) || calc.rubros[0],
    [calc.rubros, selectedRubroId]
  );

  // Ensure selectedConceptId stays valid when rubro changes
  useEffect(() => {
    if (!activeRubroBlock) return;
    if (
      selectedConceptId &&
      !activeRubroBlock.concepts.some((item) => item.concept.id === selectedConceptId)
    ) {
      setSelectedConceptId(null);
    }
  }, [activeRubroBlock, selectedConceptId]);

  const filteredConcepts = useMemo(() => {
    if (!activeRubroBlock) return [];
    const q = searchText.trim().toLowerCase();
    if (!q) return activeRubroBlock.concepts;
    return activeRubroBlock.concepts.filter((item) => {
      const c = item.concept;
      return `${c.title} ${c.pdfTitle} ${c.code} ${c.provider} ${item.remarks}`
        .toLowerCase()
        .includes(q);
    });
  }, [activeRubroBlock, searchText]);

  const selectedConceptItem: PdaComputedConcept | null = useMemo(() => {
    if (!activeRubroBlock || !selectedConceptId) return null;
    return (
      activeRubroBlock.concepts.find((item) => item.concept.id === selectedConceptId) || null
    );
  }, [activeRubroBlock, selectedConceptId]);

  const selectedConceptIndex = useMemo(() => {
    if (!activeRubroBlock || !selectedConceptId) return -1;
    return activeRubroBlock.concepts.findIndex((item) => item.concept.id === selectedConceptId);
  }, [activeRubroBlock, selectedConceptId]);

  const harborMasterScheduleTariffs = useMemo(
    () => resolveHarborMasterScheduleTariffs(allTariffs, form),
    [allTariffs, form]
  );

  const pickerTariffCandidates = useMemo(() => {
    if (!tariffPickerTarget) return [];
    const q = tariffPickerQuery.trim().toLowerCase();
    const rubroId = tariffPickerTarget.rubroId;

    return allTariffs
      .filter((t) => t.rateAmount !== null && t.rateAmount > 0)
      .filter((t) => {
        if (q) {
          const hay = [
            t.chapter,
            t.optic,
            t.conceptEs,
            t.conceptEn,
            t.portName || '',
            t.terminalName || '',
            t.clsClientName || '',
            t.cargoService,
          ]
            .join(' ')
            .toLowerCase();
          return hay.includes(q);
        }
        if (rubroId === 'port') {
          return (
            t.tariffCategory === 'port' &&
            (t.portId === form.portId || t.portId === 'general')
          );
        }
        if (rubroId === 'crew') {
          if (t.tariffCategory !== 'cls') return false;
          const kind = classifyDedicatedService(t);
          const ch = `${t.chapter} ${t.optic}`.toLowerCase();
          return (
            kind === 'crew_change' ||
            ch.includes('crew') ||
            ch.includes('oktb') ||
            ch.includes('shore') ||
            ch.includes('medical')
          );
        }
        if (rubroId === 'husbandry') {
          if (t.tariffCategory !== 'cls') return false;
          const kind = classifyDedicatedService(t);
          const ch = `${t.chapter} ${t.optic}`.toLowerCase();
          return (
            kind === 'husbandry' ||
            ch.includes('husband') ||
            ch.includes('technician') ||
            ch.includes('vetting')
          );
        }
        if (t.tariffCategory !== 'cls') return false;
        return t.clsClientId === form.clsClientId || t.clsClientId === 'cls-direct';
      })
      .slice(0, 60);
  }, [tariffPickerTarget, tariffPickerQuery, allTariffs, form.portId, form.clsClientId]);

  function renderConceptDetailEditor(item: PdaComputedConcept) {
    const c = item.concept;
    return (
      <div className="bg-white rounded-2xl border border-[#E2E8F0] shadow-[0_2px_12px_rgba(7,33,70,0.08)] overflow-hidden">
        {/* Detail Header */}
        <div className="bg-[#072146] text-white px-4 sm:px-5 py-4 flex items-start justify-between gap-3">
          <div className="min-w-0 flex items-start gap-2.5">
            <button
              type="button"
              onClick={() => setSelectedConceptId(null)}
              aria-label="Volver a la lista de conceptos"
              className="lg:hidden min-h-[40px] min-w-[40px] -ml-2 rounded-xl hover:bg-white/10 flex items-center justify-center shrink-0 cursor-pointer"
            >
              <ArrowLeft className="h-5 w-5" aria-hidden="true" />
            </button>
            <div className="min-w-0">
              <div className="text-[11px] text-[#A6C8EB] font-mono">
                {c.code} · {c.currency}
              </div>
              <h3 className="text-base font-bold leading-snug text-white mt-0.5">{c.title}</h3>
              <p className="text-xs text-[#C7DDF5] mt-0.5">{c.provider}</p>
            </div>
          </div>
          <div className="text-right shrink-0">
            <div className="text-[11px] text-[#A6C8EB]">Subtotal</div>
            <div className="font-mono text-lg font-bold text-[#2DCCCD] tabular-nums">
              {fmtUsd(item.totalUsd)}
            </div>
          </div>
        </div>

        {/* Concept Controls Bar */}
        <div className="p-4 sm:p-5 border-b border-[#EEF2F6] bg-[#F8FAFC] space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#072146] cursor-pointer min-h-[40px]">
              <input
                type="checkbox"
                checked={c.active}
                onChange={(e) => onPatchConcept(c.id, { active: e.target.checked })}
                className="h-5 w-5 rounded accent-[#1973B8] cursor-pointer"
              />
              <span>Incluir en PDA</span>
            </label>

            {isAdmin ? (
              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#475569]">
                  <span>Rubro</span>
                  <select
                    value={c.rubroId}
                    onChange={(e) => onPatchConcept(c.id, { rubroId: e.target.value })}
                    className="min-h-[38px] rounded-lg border border-[#CBD5E1] bg-white px-2.5 text-xs font-semibold text-[#072146] focus:border-[#1973B8] focus:outline-none"
                  >
                    {config.rubros.map((rb) => (
                      <option key={rb.id} value={rb.id}>
                        {rb.title}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#475569]">
                  <span>IVA %</span>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={c.vatPct}
                    onChange={(e) =>
                      onPatchConcept(c.id, {
                        vatPct: Math.max(0, Number(e.target.value) || 0),
                      })
                    }
                    className="w-16 min-h-[38px] rounded-lg border border-[#CBD5E1] bg-white px-2 text-center font-mono text-xs font-semibold text-[#072146] focus:border-[#1973B8] focus:outline-none"
                  />
                </label>
              </div>
            ) : (
              <div className="text-xs font-mono text-[#5A6B7C]">
                IVA {c.vatPct}% · {c.currency}
              </div>
            )}
          </div>

          {/* Admin-only Action buttons */}
          {isAdmin && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => onOpenConceptEditModal(c)}
                className="min-h-[40px] inline-flex items-center gap-1.5 px-3 rounded-xl border border-[#CBD5E1] bg-white text-xs font-semibold text-[#072146] hover:bg-[#EEF2F6] cursor-pointer"
              >
                <Pencil className="h-3.5 w-3.5 text-[#1973B8]" aria-hidden="true" />
                Editar detalle
              </button>

              <button
                type="button"
                onClick={() => {
                  setTariffPickerQuery('');
                  setTariffPickerTarget({ rubroId: c.rubroId, conceptId: c.id });
                }}
                className="min-h-[40px] inline-flex items-center gap-1.5 px-3 rounded-xl border border-[#028484]/30 bg-[#F0FDFD] text-xs font-semibold text-[#028484] hover:bg-[#E0FAFA] cursor-pointer"
              >
                <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
                Enlazar Sheets
              </button>

              <button
                type="button"
                onClick={() => onAddSubItemQuick(c.id)}
                className="min-h-[40px] inline-flex items-center gap-1.5 px-3 rounded-xl bg-[#1973B8] text-xs font-semibold text-white hover:bg-[#1464A5] cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                {isCrewTransportConcept(c.id) ? 'Agregar ruta' : 'Agregar servicio'}
              </button>

              <div className="ml-auto inline-flex items-center gap-1">
                <button
                  type="button"
                  disabled={selectedConceptIndex <= 0}
                  onClick={() =>
                    activeRubroBlock &&
                    onMoveConceptInRubro(activeRubroBlock.rubro.id, c.id, -1)
                  }
                  aria-label="Subir concepto"
                  className="h-9 w-9 rounded-lg border border-[#CBD5E1] bg-white flex items-center justify-center text-[#475569] hover:text-[#072146] disabled:opacity-30 cursor-pointer"
                >
                  <ArrowUp className="h-4 w-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  disabled={
                    !activeRubroBlock ||
                    selectedConceptIndex >= activeRubroBlock.concepts.length - 1
                  }
                  onClick={() =>
                    activeRubroBlock &&
                    onMoveConceptInRubro(activeRubroBlock.rubro.id, c.id, 1)
                  }
                  aria-label="Bajar concepto"
                  className="h-9 w-9 rounded-lg border border-[#CBD5E1] bg-white flex items-center justify-center text-[#475569] hover:text-[#072146] disabled:opacity-30 cursor-pointer"
                >
                  <ArrowDown className="h-4 w-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onDeleteConcept(c.id);
                    setSelectedConceptId(null);
                  }}
                  aria-label="Eliminar concepto"
                  className="h-9 w-9 rounded-lg border border-[#FECACA] bg-white flex items-center justify-center text-[#DC2626] hover:bg-[#FEF2F2] cursor-pointer"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Flat or Breakdown Editor Body */}
        <div className="p-4 sm:p-5 space-y-3">
          {c.mode === 'flat' && c.subItems.length === 0 ? (
            <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-sm font-bold text-[#072146]">{c.title}</div>
                  <div className="text-xs text-[#5A6B7C] mt-0.5">
                    {getCalcModeShortLabel(c.flatCalcMode || 'fixed')} · {c.currency}
                    {c.linkedSource ? ` · ${c.linkedSource}` : ''}
                  </div>
                  {c.flatCalcMode === 'custom_formula' && c.flatCustomFormula?.trim() && (
                    <div className="mt-1 font-mono text-xs text-[#1973B8]">
                      fx {c.flatCustomFormula.trim()}
                      {formulaUsesCrewVars(c.flatCustomFormula) ? ' (Auto Crew)' : ''}
                    </div>
                  )}
                </div>

                {isAdmin && (
                  <button
                    type="button"
                    onClick={() =>
                      onOpenFormulaBuilder({
                        conceptId: c.id,
                        conceptTitle: c.title,
                        itemLabel: c.title,
                        currency: c.currency,
                        vatPct: c.vatPct,
                        rate: c.flatRate ?? 0,
                        qty: c.flatQty ?? 1,
                        calcMode: c.flatCalcMode || 'fixed',
                        customFormula: c.flatCustomFormula,
                      })
                    }
                    className="min-h-[40px] inline-flex items-center gap-1.5 px-3 rounded-xl border border-[#1973B8]/30 bg-white text-xs font-semibold text-[#1973B8] hover:bg-[#EBF4FC] cursor-pointer"
                  >
                    <FunctionSquare className="h-4 w-4" aria-hidden="true" />
                    Fórmula
                  </button>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-[#475569]">
                    Tarifa ({c.currency})
                  </label>
                  {isAdmin ? (
                    <input
                      type="number"
                      step="any"
                      value={c.flatRate ?? 0}
                      onChange={(e) =>
                        onPatchConcept(c.id, { flatRate: Number(e.target.value) || 0 })
                      }
                      className="w-full min-h-[44px] rounded-xl border border-[#CBD5E1] bg-white px-3 text-right font-mono text-sm font-semibold text-[#072146] tabular-nums focus:border-[#1973B8] focus:outline-none"
                    />
                  ) : (
                    <div className="w-full min-h-[44px] rounded-xl border border-[#E2E8F0] bg-[#EEF2F6] px-3 flex items-center justify-end font-mono text-sm font-semibold text-[#072146] tabular-nums">
                      {(c.flatRate ?? 0).toLocaleString('en-US', {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                      })}
                    </div>
                  )}
                </div>

                {(c.flatCalcMode === 'per_qty' ||
                  c.flatCalcMode === 'pct_agency' ||
                  c.flatCalcMode === 'custom_formula') && (
                  <div className="space-y-1">
                    <label className="block text-xs font-semibold text-[#475569]">
                      Cantidad
                    </label>
                    <input
                      type="number"
                      min={0}
                      step="any"
                      value={c.flatQty ?? 1}
                      onChange={(e) =>
                        onPatchConcept(c.id, {
                          flatQty: Math.max(0, Number(e.target.value) || 0),
                        })
                      }
                      className="w-full min-h-[44px] rounded-xl border border-[#CBD5E1] bg-white px-3 text-center font-mono text-sm font-semibold text-[#072146] tabular-nums focus:border-[#1973B8] focus:outline-none"
                    />
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              {item.subItems.map((subComputed, subIdx) => {
                const s = subComputed.subItem;
                const effQty = subComputed.effectiveQty;
                const isCustomFormula = s.calcMode === 'custom_formula';

                return (
                  <div
                    key={s.id}
                    className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1 space-y-1.5">
                        {isAdmin && isCrewTransportConcept(c.id) ? (
                          <input
                            type="text"
                            aria-label={`Ruta ${subIdx + 1}`}
                            value={s.label}
                            onChange={(e) =>
                              onPatchSubItem(c.id, s.id, {
                                label: e.target.value,
                                labelEn: e.target.value,
                              })
                            }
                            className="w-full min-h-[40px] rounded-lg border border-[#CBD5E1] bg-white px-3 text-sm font-semibold text-[#072146] focus:border-[#1973B8] focus:outline-none"
                          />
                        ) : (
                          <div className="text-sm font-bold text-[#072146] leading-snug">
                            {s.label}
                          </div>
                        )}

                        <div className="text-xs text-[#5A6B7C] flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          {isCustomFormula && s.customFormula?.trim() ? (
                            <span className="font-mono text-[#1973B8]">
                              fx {s.customFormula.trim()}
                            </span>
                          ) : (
                            <span>
                              {getCalcModeShortLabel(s.calcMode)} · {s.unitLabel}
                            </span>
                          )}
                          {subComputed.isAutoLinkedCrew && (
                            <span className="font-semibold text-[#028484]">Auto Crew</span>
                          )}
                          {s.linkedSource && (
                            <span className="text-[#028484] truncate">· {s.linkedSource}</span>
                          )}
                        </div>

                        {/* Harbor Master Ordinario / Extraordinario Switch */}
                        {c.id === 'pda-harbor-master' &&
                          (s.id === 'hm-arrival' ||
                            s.id === 'hm-anchorage' ||
                            s.id === 'hm-clearance') && (
                            <div className="pt-1 inline-flex rounded-lg border border-[#CBD5E1] bg-white p-0.5">
                              <button
                                type="button"
                                onClick={() =>
                                  onToggleHarborMasterSchedule(c.id, s.id, 'ordinario')
                                }
                                title={
                                  harborMasterScheduleTariffs.ordinary?.rateAmount
                                    ? `Ordinario: $${harborMasterScheduleTariffs.ordinary.rateAmount}`
                                    : 'Ordinario'
                                }
                                className={`min-h-[34px] px-3 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                                  (s.scheduleType || 'ordinario') === 'ordinario'
                                    ? 'bg-[#072146] text-white'
                                    : 'text-[#5A6B7C] hover:text-[#072146]'
                                }`}
                              >
                                Ordinario
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  onToggleHarborMasterSchedule(c.id, s.id, 'extraordinario')
                                }
                                title={
                                  harborMasterScheduleTariffs.extraordinary?.rateAmount
                                    ? `Extraordinario: $${harborMasterScheduleTariffs.extraordinary.rateAmount}`
                                    : 'Extraordinario'
                                }
                                className={`min-h-[34px] px-3 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                                  s.scheduleType === 'extraordinario'
                                    ? 'bg-[#1973B8] text-white'
                                    : 'text-[#5A6B7C] hover:text-[#072146]'
                                }`}
                              >
                                Extraordinario
                              </button>
                            </div>
                          )}

                        {/* Hotel Nights Input */}
                        {(isCrewHotelConcept(c.id) || typeof s.nights === 'number') && (
                          <label className="pt-1 inline-flex items-center gap-2 text-xs font-semibold text-[#475569]">
                            <span>Noches:</span>
                            <input
                              type="number"
                              min={0}
                              step={1}
                              value={s.nights ?? 1}
                              onChange={(e) =>
                                onPatchSubItem(c.id, s.id, {
                                  nights: Math.max(0, Math.floor(Number(e.target.value) || 0)),
                                })
                              }
                              className="w-16 min-h-[36px] rounded-lg border border-[#CBD5E1] bg-white text-center font-mono text-xs font-bold text-[#072146]"
                            />
                          </label>
                        )}
                      </div>

                      {isAdmin && (
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() =>
                              onOpenFormulaBuilder({
                                conceptId: c.id,
                                subItemId: s.id,
                                conceptTitle: c.title,
                                itemLabel: s.label,
                                currency: c.currency,
                                vatPct: c.vatPct,
                                rate: s.rate,
                                qty: effQty,
                                calcMode: s.calcMode,
                                customFormula: s.customFormula,
                              })
                            }
                            className={`min-h-[36px] px-2.5 rounded-lg border text-xs font-mono font-bold cursor-pointer inline-flex items-center gap-1 ${
                              isCustomFormula
                                ? 'border-[#1973B8] bg-[#EBF4FC] text-[#004481]'
                                : 'border-[#CBD5E1] bg-white text-[#475569] hover:text-[#072146]'
                            }`}
                            title="Editar fórmula"
                          >
                            <FunctionSquare className="h-3.5 w-3.5" aria-hidden="true" />
                            fx
                          </button>

                          <button
                            type="button"
                            disabled={subIdx === 0}
                            onClick={() => onMoveSubItem(c.id, subIdx, -1)}
                            aria-label="Subir servicio"
                            className="h-9 w-8 rounded-lg border border-[#E2E8F0] bg-white flex items-center justify-center text-[#64748B] hover:text-[#072146] disabled:opacity-30 cursor-pointer"
                          >
                            <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            disabled={subIdx === item.subItems.length - 1}
                            onClick={() => onMoveSubItem(c.id, subIdx, 1)}
                            aria-label="Bajar servicio"
                            className="h-9 w-8 rounded-lg border border-[#E2E8F0] bg-white flex items-center justify-center text-[#64748B] hover:text-[#072146] disabled:opacity-30 cursor-pointer"
                          >
                            <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteSubItem(c.id, s.id)}
                            aria-label={`Eliminar ${s.label}`}
                            className="h-9 w-8 rounded-lg border border-[#FECACA] bg-white flex items-center justify-center text-[#DC2626] hover:bg-[#FEF2F2] cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      )}
                    </div>

                    {/* Numeric Controls: Tarifa | Cantidad Stepper | Subtotal USD */}
                    <div className="pt-2.5 border-t border-[#E2E8F0] grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                      <div className="space-y-1">
                        <label className="block text-[11px] font-semibold text-[#5A6B7C]">
                          Tarifa ({c.currency})
                        </label>
                        {isAdmin ? (
                          <input
                            type="number"
                            step="any"
                            aria-label={`Tarifa de ${s.label}`}
                            value={s.rate}
                            onChange={(e) =>
                              onPatchSubItem(c.id, s.id, {
                                rate: Number(e.target.value) || 0,
                              })
                            }
                            className="w-full min-h-[44px] rounded-xl border border-[#CBD5E1] bg-white px-3 text-right font-mono text-sm font-semibold text-[#072146] tabular-nums focus:border-[#1973B8] focus:outline-none"
                          />
                        ) : (
                          <div className="w-full min-h-[44px] rounded-xl border border-[#E2E8F0] bg-[#EEF2F6] px-3 flex items-center justify-end font-mono text-sm font-semibold text-[#072146] tabular-nums">
                            {s.rate.toLocaleString('en-US', {
                              minimumFractionDigits: 2,
                              maximumFractionDigits: 2,
                            })}
                          </div>
                        )}
                      </div>

                      <div className="space-y-1">
                        <div className="text-[11px] font-semibold text-[#5A6B7C] sm:text-center">
                          Cantidad
                        </div>
                        <div className="flex items-center sm:justify-center gap-1.5">
                          <button
                            type="button"
                            aria-label={`Disminuir ${s.label}`}
                            onClick={() =>
                              onPatchSubItem(c.id, s.id, {
                                qty: Math.max(0, effQty - 1),
                                manualQtyOverride: !isCustomFormula,
                              })
                            }
                            className="h-11 w-11 rounded-xl border border-[#CBD5E1] bg-white hover:bg-[#EEF2F6] flex items-center justify-center text-[#072146] cursor-pointer shrink-0"
                          >
                            <Minus className="h-4 w-4" aria-hidden="true" />
                          </button>
                          <input
                            type="number"
                            min={0}
                            step="any"
                            aria-label={`Cantidad de ${s.label}`}
                            value={effQty}
                            onChange={(e) =>
                              onPatchSubItem(c.id, s.id, {
                                qty: Math.max(0, Number(e.target.value) || 0),
                                manualQtyOverride: !isCustomFormula,
                              })
                            }
                            className="flex-1 sm:flex-none sm:w-16 h-11 rounded-xl border border-[#CBD5E1] bg-white text-center font-mono text-sm font-bold text-[#072146] tabular-nums focus:border-[#1973B8] focus:outline-none"
                          />
                          <button
                            type="button"
                            aria-label={`Aumentar ${s.label}`}
                            onClick={() =>
                              onPatchSubItem(c.id, s.id, {
                                qty: effQty + 1,
                                manualQtyOverride: !isCustomFormula,
                              })
                            }
                            className="h-11 w-11 rounded-xl bg-[#1973B8] hover:bg-[#1464A5] flex items-center justify-center text-white cursor-pointer shrink-0"
                          >
                            <Plus className="h-4 w-4" aria-hidden="true" />
                          </button>
                        </div>
                      </div>

                      <div className="flex sm:flex-col items-center sm:items-end justify-between sm:justify-end">
                        <span className="text-[11px] font-semibold text-[#5A6B7C]">
                          Subtotal USD
                        </span>
                        <span className="font-mono text-base font-bold text-[#004481] tabular-nums">
                          {subComputed.amountUsd > 0 ? fmtUsd(subComputed.amountUsd) : '$0.00'}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {item.remarks && (
            <div className="pt-2 text-xs text-[#5A6B7C]">
              <strong className="text-[#072146]">Observaciones PDF:</strong> {item.remarks}
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Compact BBVA Navy Header for Conceptos Tab */}
      <div className="bg-gradient-to-r from-[#072146] to-[#004481] text-white px-4 py-4 sm:px-6 lg:rounded-3xl shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-lg font-bold text-white">Conceptos y Tarifas PDA</h1>
            <p className="text-xs text-[#B8D4F0]">
              {isAdmin
                ? 'Active, ajuste tarifas, cantidades o fórmulas por rubro'
                : 'Consulte tarifas vigentes, active conceptos y ajuste cantidades para su PDA'}
            </p>
          </div>
          <div className="text-right">
            <div className="text-[11px] text-[#A6C8EB]">Total PDA</div>
            <div className="font-mono text-xl font-bold text-white tabular-nums">
              {fmtUsd(calc.grandTotalUsd)}{' '}
              <span className="text-xs font-semibold text-[#2DCCCD]">USD</span>
            </div>
          </div>
        </div>

        {/* Horizontal Scrollable Rubro Selector Tabs */}
        <div className="mt-4 flex items-center gap-2 overflow-x-auto pb-1 -mx-1 px-1">
          {calc.rubros.map((r) => {
            const isSelected = activeRubroBlock?.rubro.id === r.rubro.id;
            return (
              <button
                key={r.rubro.id}
                type="button"
                onClick={() => {
                  onSelectRubroId(r.rubro.id);
                  setSelectedConceptId(null);
                }}
                className={`min-h-[44px] px-3.5 py-2 rounded-xl text-left transition-all shrink-0 cursor-pointer border ${
                  isSelected
                    ? 'bg-white text-[#072146] border-white shadow-sm'
                    : 'bg-white/10 text-white border-white/15 hover:bg-white/18'
                }`}
              >
                <div className="text-xs font-bold whitespace-nowrap flex items-center gap-1.5">
                  <span className={!r.enabled ? 'line-through opacity-70' : ''}>
                    {r.rubro.title}
                  </span>
                </div>
                <div
                  className={`font-mono text-xs font-semibold tabular-nums mt-0.5 ${
                    isSelected ? 'text-[#1973B8]' : 'text-[#2DCCCD]'
                  }`}
                >
                  {r.enabled ? fmtUsd(r.subtotalUsd) : 'Omitido'}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Content */}
      {activeRubroBlock && (
        <div className="px-4 sm:px-6 lg:px-0 grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* LEFT: Concept List (hidden on mobile when a concept detail is open) */}
          <div
            className={`lg:col-span-5 space-y-3 ${
              selectedConceptItem ? 'hidden lg:block' : 'block'
            }`}
          >
            {/* Rubro Control Card */}
            <div className="bg-white rounded-2xl border border-[#E2E8F0] p-4 shadow-[0_1px_3px_rgba(7,33,70,0.05)] space-y-3">
              <div className="flex items-center justify-between gap-2">
                <label className="inline-flex items-center gap-2.5 cursor-pointer min-h-[40px]">
                  <input
                    type="checkbox"
                    checked={activeRubroBlock.enabled}
                    onChange={() => onToggleRubroEnabled(activeRubroBlock.rubro.id)}
                    className="h-5 w-5 rounded accent-[#1973B8] cursor-pointer"
                  />
                  <div>
                    <div className="text-sm font-bold text-[#072146]">
                      {activeRubroBlock.rubro.title}
                    </div>
                    <div className="text-xs text-[#5A6B7C]">
                      {activeRubroBlock.enabled ? 'Activo en la PDA' : 'Omitido en la PDA'}
                    </div>
                  </div>
                </label>

                <div className="font-mono text-base font-bold text-[#004481] tabular-nums">
                  {fmtUsd(activeRubroBlock.subtotalUsd)}
                </div>
              </div>

              {/* Search + Action Buttons */}
              <div className="relative">
                <Search
                  className="h-4 w-4 text-[#94A3B8] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  type="text"
                  value={searchText}
                  onChange={(e) => setSearchText(e.target.value)}
                  placeholder="Filtrar concepto..."
                  className="w-full min-h-[42px] rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] pl-10 pr-3 text-sm text-[#072146] placeholder-[#94A3B8] focus:border-[#1973B8] focus:bg-white focus:outline-none"
                />
              </div>

              {isAdmin && (
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setTariffPickerQuery('');
                      setTariffPickerTarget({ rubroId: activeRubroBlock.rubro.id });
                    }}
                    className="min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#028484]/35 bg-[#F0FDFD] px-3 text-xs font-semibold text-[#028484] hover:bg-[#E0FAFA] cursor-pointer whitespace-nowrap"
                  >
                    <Link2 className="h-4 w-4" aria-hidden="true" />
                    Del Tarifario
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const newId = onAddConceptToRubro(activeRubroBlock.rubro.id);
                      setSelectedConceptId(newId);
                    }}
                    className="min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#1973B8] px-3 text-xs font-semibold text-white hover:bg-[#1464A5] cursor-pointer whitespace-nowrap"
                  >
                    <Plus className="h-4 w-4" aria-hidden="true" />
                    Nuevo concepto
                  </button>
                </div>
              )}
            </div>

            {/* Concept Rows List */}
            <div className="bg-white rounded-2xl border border-[#E2E8F0] overflow-hidden shadow-[0_1px_3px_rgba(7,33,70,0.05)] divide-y divide-[#EEF2F6]">
              {filteredConcepts.length === 0 ? (
                <div className="px-5 py-10 text-center text-xs text-[#5A6B7C]">
                  No hay conceptos que coincidan en este rubro.
                </div>
              ) : (
                filteredConcepts.map((item) => {
                  const c = item.concept;
                  const isCurrent = selectedConceptId === c.id;
                  return (
                    <div
                      key={c.id}
                      className={`px-3.5 py-3 flex items-center gap-2.5 transition-colors ${
                        isCurrent
                          ? 'bg-[#EBF4FC]'
                          : c.active
                            ? 'bg-white hover:bg-[#F8FAFC]'
                            : 'bg-[#F8FAFC] opacity-60'
                      }`}
                    >
                      <label className="flex items-center justify-center min-h-[44px] min-w-[36px] cursor-pointer shrink-0">
                        <input
                          type="checkbox"
                          checked={c.active}
                          aria-label={`Activar ${c.title}`}
                          onChange={(e) => onPatchConcept(c.id, { active: e.target.checked })}
                          className="h-5 w-5 rounded accent-[#1973B8] cursor-pointer"
                        />
                      </label>

                      <button
                        type="button"
                        onClick={() => setSelectedConceptId(c.id)}
                        className="min-w-0 flex-1 flex items-center justify-between gap-2 text-left cursor-pointer min-h-[44px]"
                      >
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-[#072146] leading-snug line-clamp-2">
                            {c.title}
                          </div>
                          <div className="mt-0.5 text-xs text-[#5A6B7C] truncate">
                            {c.mode === 'breakdown'
                              ? `${c.subItems.length} servicio${c.subItems.length === 1 ? '' : 's'}`
                              : getCalcModeShortLabel(c.flatCalcMode || 'fixed')}
                            {c.linkedSource ? ' · Enlazado Sheets' : ''}
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <span className="font-mono text-sm font-bold text-[#072146] tabular-nums whitespace-nowrap">
                            {item.totalUsd > 0 ? fmtUsd(item.totalUsd) : '—'}
                          </span>
                          <ChevronRight className="h-4 w-4 text-[#94A3B8]" aria-hidden="true" />
                        </div>
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* RIGHT: Concept Detail Editor */}
          <div className="lg:col-span-7">
            {selectedConceptItem ? (
              renderConceptDetailEditor(selectedConceptItem)
            ) : (
              <div className="hidden lg:flex flex-col items-center justify-center bg-white rounded-2xl border border-[#E2E8F0] p-12 text-center shadow-[0_1px_3px_rgba(7,33,70,0.05)] min-h-[340px]">
                <div className="text-sm font-bold text-[#072146]">
                  Seleccione un concepto de {activeRubroBlock.rubro.title}
                </div>
                <p className="mt-1 text-xs text-[#5A6B7C] max-w-sm">
                  {isAdmin
                    ? 'Aquí podrá ajustar tarifas, cantidades, horarios, rutas, fórmulas personalizadas o enlazar tarifas importadas desde Google Sheets.'
                    : 'Aquí podrá consultar tarifas vigentes, activar conceptos y ajustar cantidades, horarios o noches para su PDA.'}
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Sheets Tariff Picker Modal ("+ Del Tarifario") — Admin Only */}
      {isAdmin && tariffPickerTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Enlazar tarifa desde Google Sheets"
          className="fixed inset-0 z-50 bg-[#072146]/60 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4"
        >
          <div className="w-full sm:max-w-2xl rounded-t-3xl sm:rounded-2xl bg-white text-[#072146] shadow-2xl overflow-hidden flex flex-col max-h-[86vh]">
            <div className="px-5 py-4 bg-[#072146] text-white flex items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold flex items-center gap-2">
                  <Link2 className="h-4 w-4 text-[#2DCCCD]" aria-hidden="true" />
                  Enlazar tarifa desde Sheets
                </h3>
                <p className="text-xs text-[#B8D4F0] mt-0.5">
                  Seleccione una tarifa vigente para agregarla al cálculo de la PDA.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setTariffPickerTarget(null)}
                aria-label="Cerrar selector"
                className="h-10 w-10 rounded-xl hover:bg-white/10 flex items-center justify-center cursor-pointer"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <div className="p-4 border-b border-[#EEF2F6] bg-[#F8FAFC]">
              <div className="relative">
                <Search
                  className="h-4 w-4 text-[#94A3B8] absolute left-3.5 top-1/2 -translate-y-1/2"
                  aria-hidden="true"
                />
                <input
                  type="text"
                  autoFocus
                  value={tariffPickerQuery}
                  onChange={(e) => setTariffPickerQuery(e.target.value)}
                  placeholder="Buscar por concepto, puerto, terminal o cliente CLS..."
                  className="w-full min-h-[44px] rounded-xl border border-[#CBD5E1] bg-white pl-10 pr-3 text-sm text-[#072146] placeholder-[#94A3B8] focus:border-[#1973B8] focus:outline-none"
                />
              </div>
            </div>

            <div className="overflow-y-auto divide-y divide-[#EEF2F6] flex-1">
              {pickerTariffCandidates.length === 0 ? (
                <div className="px-5 py-10 text-center text-xs text-[#5A6B7C]">
                  No se encontraron tarifas con monto registrado. Sincronice su archivo en la pestaña Sheets o escriba otro término.
                </div>
              ) : (
                pickerTariffCandidates.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      onImportTariffToPda(t, tariffPickerTarget);
                      setTariffPickerTarget(null);
                      setTariffPickerQuery('');
                    }}
                    className="w-full text-left px-5 py-3.5 hover:bg-[#F4F6F9] transition-colors flex items-center justify-between gap-4 cursor-pointer min-h-[60px]"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-[#072146] truncate">
                        {t.optic || t.conceptEs}
                      </div>
                      <div className="text-xs text-[#5A6B7C] truncate mt-0.5">
                        {t.chapter}
                        {t.portName ? ` · ${t.portName}` : ''}
                        {t.terminalName ? ` · ${t.terminalName}` : ''}
                        {t.clsClientName && t.clsClientId !== 'cls-direct'
                          ? ` · CLS ${t.clsClientName}`
                          : ''}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="font-mono text-sm font-bold text-[#004481] tabular-nums">
                        {t.currency} $
                        {(t.rateAmount ?? 0).toLocaleString('en-US', {
                          minimumFractionDigits: 2,
                          maximumFractionDigits: 2,
                        })}
                      </div>
                      <div className="text-[11px] text-[#5A6B7C]">
                        {t.unitBase || 'Por servicio'}
                      </div>
                    </div>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
