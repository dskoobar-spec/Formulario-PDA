import { useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Download,
  Eye,
  FileSpreadsheet,
  Gauge,
  Handshake,
  HardDriveUpload,
  History,
  Minus,
  Plus,
  RefreshCw,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Users,
} from 'lucide-react';
import type { OpsRateMatchResult } from '../lib/pdaEngine';
import type {
  PdaCalculationResult,
  PdaFormData,
  PdaOpsRateRecord,
  PdaSavedRecord,
  PdaWorkspaceConfig,
} from '../lib/pdaTypes';
import type {
  AccessRole,
  ClsClientRecord,
  PortRecord,
  TariffRecord,
  TerminalRecord,
} from '../lib/types';

function fmtUsd(val: number): string {
  return `$${val.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function fmtMxn(val: number): string {
  return `$${val.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function normProduct(value: string): string {
  return value.trim().toUpperCase().replace(/\s+/g, ' ');
}

interface MobilePdaFormViewProps {
  role: AccessRole;
  form: PdaFormData;
  config: PdaWorkspaceConfig;
  calc: PdaCalculationResult;
  selectablePorts: PortRecord[];
  scopedTerminals: TerminalRecord[];
  activePort?: PortRecord;
  activeTerminal: TerminalRecord | null;
  clsClients: ClsClientRecord[];
  realClsClients: ClsClientRecord[];
  clsTariffCountById: Map<string, number>;
  activeClsClient: ClsClientRecord | null;
  activeClsTariffs: TariffRecord[];
  allProductOptions: string[];
  latestRecordByProduct: Map<string, PdaSavedRecord>;
  savedRecords: PdaSavedRecord[];
  opsRates: PdaOpsRateRecord[];
  matchedOpsRate: OpsRateMatchResult | null;
  autoLoadedRecord: PdaSavedRecord | null;
  crewTotalCount: number;
  savingOpsRate: boolean;
  savingSheet: boolean;
  onUpdateForm: (patch: Partial<PdaFormData>, resyncTariffs?: boolean) => void;
  onProductChange: (value: string) => void;
  onPortOrTerminalOrPurposeChange: (
    patch: Partial<Pick<PdaFormData, 'portId' | 'terminalId' | 'purpose'>>,
    resyncTariffs: boolean
  ) => void;
  onSelectCls: (clsId: string) => void;
  onToggleVisibility: (key: keyof PdaFormData['visibility']) => void;
  onToggleRubroEnabled: (rubroId: string) => void;
  onUpdateCrewCounter: (
    field: 'crewOn' | 'crewOff' | 'inspectors' | 'technicians',
    value: number
  ) => void;
  onStartFreshPda: () => void;
  onQuickSaveOpsRate: () => Promise<void>;
  onSyncTariffs: () => void;
  onApplySavedRecord: (rec: PdaSavedRecord, reason?: string) => void;
  onOpenPdf: () => void;
  onOpenSaveDrive: () => void;
  onGoToConcepts: (rubroId?: string) => void;
  onGoToOptions: (subTab?: 'lists' | 'structure' | 'rates' | 'pdf') => void;
  onGoToHistory: () => void;
  onGoToSheets: () => void;
}

export function MobilePdaFormView({
  role,
  form,
  config,
  calc,
  selectablePorts,
  scopedTerminals,
  activePort,
  activeTerminal,
  clsClients,
  realClsClients,
  clsTariffCountById,
  activeClsClient,
  activeClsTariffs,
  allProductOptions,
  latestRecordByProduct,
  savedRecords,
  opsRates,
  matchedOpsRate,
  autoLoadedRecord,
  crewTotalCount,
  savingOpsRate,
  savingSheet,
  onUpdateForm,
  onProductChange,
  onPortOrTerminalOrPurposeChange,
  onSelectCls,
  onToggleVisibility,
  onToggleRubroEnabled,
  onUpdateCrewCounter,
  onStartFreshPda,
  onQuickSaveOpsRate,
  onSyncTariffs,
  onApplySavedRecord,
  onOpenPdf,
  onOpenSaveDrive,
  onGoToConcepts,
  onGoToOptions,
  onGoToHistory,
  onGoToSheets,
}: MobilePdaFormViewProps) {
  const [formSegment, setFormSegment] = useState<'basic' | 'crew'>('basic');
  const [showPdfVisibility, setShowPdfVisibility] = useState(false);

  const isAdmin = role === 'admin';
  const L = config.fieldLabels;

  const inputBase =
    'w-full min-h-[44px] rounded-xl border border-[#CBD5E1] bg-white px-3.5 py-2.5 text-sm font-medium text-[#072146] placeholder-[#94A3B8] focus:border-[#1973B8] focus:ring-2 focus:ring-[#1973B8]/15 focus:outline-none transition-colors';

  const selectBase =
    'w-full min-h-[44px] rounded-xl border border-[#CBD5E1] bg-white px-3 py-2.5 text-sm font-medium text-[#072146] focus:border-[#1973B8] focus:ring-2 focus:ring-[#1973B8]/15 focus:outline-none transition-colors cursor-pointer';

  const monoInputBase =
    'w-full min-h-[44px] rounded-xl border border-[#CBD5E1] bg-white px-3.5 py-2.5 font-mono text-sm font-semibold text-[#072146] tabular-nums focus:border-[#1973B8] focus:ring-2 focus:ring-[#1973B8]/15 focus:outline-none transition-colors';

  const visibilityItems: Array<{ key: keyof PdaFormData['visibility']; label: string }> = [
    { key: 'product', label: L.product },
    { key: 'vesselType', label: L.vesselType },
    { key: 'purpose', label: L.purpose },
    { key: 'port', label: L.port },
    { key: 'terminal', label: L.terminal },
    { key: 'principal', label: L.principal },
    { key: 'invoice', label: L.invoice },
    { key: 'vessel', label: L.vessel },
    { key: 'dwt', label: L.dwt },
    { key: 'grt', label: L.grt },
    { key: 'loa', label: L.loa },
    { key: 'beam', label: L.beam },
    { key: 'quantity', label: L.quantity },
    { key: 'opsRate', label: L.opsRate },
    { key: 'portStay', label: L.portStay },
    { key: 'roe', label: L.roe },
    { key: 'eta', label: L.eta },
  ];

  return (
    <div className="space-y-5">
      {/* ==================== BBVA NAVY TOTAL HERO + 4 CIRCULAR QUICK ACTIONS ==================== */}
      <section
        aria-label="Resumen de Proforma Disbursement Account"
        className="bg-gradient-to-b from-[#072146] via-[#062C5B] to-[#004481] text-white px-4 pt-4 pb-6 sm:px-6 lg:rounded-3xl lg:px-8 lg:py-7 shadow-[0_6px_24px_rgba(7,33,70,0.16)]"
      >
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
          <div className="min-w-0">
            <div className="text-xs font-medium text-[#A6C8EB] flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span>Total estimado PDA</span>
              <span aria-hidden="true">·</span>
              <span>{form.vesselType}</span>
              <span aria-hidden="true">·</span>
              <span>{form.purpose}</span>
            </div>

            <div className="mt-1.5 flex items-baseline gap-2 flex-wrap">
              <span className="font-mono text-3xl sm:text-4xl font-bold tracking-tight tabular-nums text-white">
                {fmtUsd(calc.grandTotalUsd)}
              </span>
              <span className="text-base font-semibold text-[#2DCCCD]">USD</span>
            </div>

            <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#C7DDF5]">
              <span className="font-mono font-semibold tabular-nums text-white">
                {fmtMxn(calc.grandTotalMxn)} MXN
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">ROE {form.roe.toFixed(2)}</span>
              <span aria-hidden="true">·</span>
              <span className="truncate">
                {form.vesselName || 'TBN'} · {activePort?.name || form.portId}
                {activeTerminal ? ` (${activeTerminal.name})` : ''}
              </span>
            </div>

            {activeClsClient && (
              <div className="mt-2 inline-flex items-center gap-1.5 text-xs font-medium text-[#2DCCCD]">
                <Handshake className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>
                  Acuerdo CLS: {activeClsClient.name} ({activeClsTariffs.length} tarifas)
                </span>
              </div>
            )}
          </div>

          {/* 4 BBVA Circular Quick Actions */}
          <div className="grid grid-cols-4 gap-2 sm:gap-4 lg:w-auto lg:min-w-[320px]">
            <button
              type="button"
              id="bbva-quick-pdf"
              onClick={onOpenPdf}
              className="flex flex-col items-center gap-1.5 group cursor-pointer focus-visible:outline-none"
            >
              <span className="h-12 w-12 rounded-full bg-[#1973B8] group-hover:bg-[#2484CE] group-active:scale-95 transition-all flex items-center justify-center shadow-sm text-white">
                <Download className="h-5 w-5" aria-hidden="true" />
              </span>
              <span className="text-[11px] font-medium text-[#E2EEF9] whitespace-nowrap">
                PDF Oficial
              </span>
            </button>

            <button
              type="button"
              id="bbva-quick-save"
              disabled={savingSheet}
              onClick={onOpenSaveDrive}
              className="flex flex-col items-center gap-1.5 group cursor-pointer disabled:opacity-60 focus-visible:outline-none"
            >
              <span className="h-12 w-12 rounded-full bg-[#1973B8] group-hover:bg-[#2484CE] group-active:scale-95 transition-all flex items-center justify-center shadow-sm text-white">
                <HardDriveUpload className="h-5 w-5" aria-hidden="true" />
              </span>
              <span className="text-[11px] font-medium text-[#E2EEF9] whitespace-nowrap">
                {savingSheet ? 'Guardando' : 'Guardar'}
              </span>
            </button>

            {isAdmin ? (
              <button
                type="button"
                id="bbva-quick-sheets"
                onClick={onGoToSheets}
                className="flex flex-col items-center gap-1.5 group cursor-pointer focus-visible:outline-none"
              >
                <span className="h-12 w-12 rounded-full bg-[#1973B8] group-hover:bg-[#2484CE] group-active:scale-95 transition-all flex items-center justify-center shadow-sm text-white">
                  <FileSpreadsheet className="h-5 w-5" aria-hidden="true" />
                </span>
                <span className="text-[11px] font-medium text-[#E2EEF9] whitespace-nowrap">
                  Sheets
                </span>
              </button>
            ) : (
              <button
                type="button"
                id="bbva-quick-history"
                onClick={onGoToHistory}
                className="flex flex-col items-center gap-1.5 group cursor-pointer focus-visible:outline-none"
              >
                <span className="h-12 w-12 rounded-full bg-[#1973B8] group-hover:bg-[#2484CE] group-active:scale-95 transition-all flex items-center justify-center shadow-sm text-white">
                  <History className="h-5 w-5" aria-hidden="true" />
                </span>
                <span className="text-[11px] font-medium text-[#E2EEF9] whitespace-nowrap">
                  Historial
                </span>
              </button>
            )}

            <button
              type="button"
              id="bbva-quick-fresh"
              onClick={onStartFreshPda}
              className="flex flex-col items-center gap-1.5 group cursor-pointer focus-visible:outline-none"
            >
              <span className="h-12 w-12 rounded-full bg-white/14 group-hover:bg-white/22 group-active:scale-95 transition-all flex items-center justify-center text-white">
                <RotateCcw className="h-5 w-5" aria-hidden="true" />
              </span>
              <span className="text-[11px] font-medium text-[#E2EEF9] whitespace-nowrap">
                Nueva PDA
              </span>
            </button>
          </div>
        </div>
      </section>

      {/* ==================== MAIN CONTENT GRID (FORM FIRST ON MOBILE, 2-COL ON DESKTOP) ==================== */}
      <div className="px-4 sm:px-6 lg:px-0 grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* PRIMARY COLUMN: FORMULARIO PDA */}
        <div className="lg:col-span-7 space-y-4">
          {/* Segmented Switch: Datos PDA | Crew Change */}
          <div className="bg-white rounded-2xl border border-[#E2E8F0] p-1.5 shadow-[0_1px_3px_rgba(7,33,70,0.05)] grid grid-cols-2 gap-1.5">
            <button
              type="button"
              id="pda-form-tab-basic"
              onClick={() => setFormSegment('basic')}
              className={`min-h-[44px] rounded-xl px-4 text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                formSegment === 'basic'
                  ? 'bg-[#072146] text-white shadow-sm'
                  : 'text-[#5A6B7C] hover:text-[#072146] hover:bg-[#F4F6F9]'
              }`}
            >
              Datos de la PDA
            </button>
            <button
              type="button"
              id="pda-form-tab-crew"
              onClick={() => setFormSegment('crew')}
              className={`min-h-[44px] rounded-xl px-4 text-sm font-semibold transition-colors cursor-pointer inline-flex items-center justify-center gap-2 whitespace-nowrap ${
                formSegment === 'crew'
                  ? 'bg-[#072146] text-white shadow-sm'
                  : 'text-[#5A6B7C] hover:text-[#072146] hover:bg-[#F4F6F9]'
              }`}
            >
              <Users className="h-4 w-4" aria-hidden="true" />
              <span>Crew Change</span>
              {crewTotalCount > 0 && (
                <span
                  className={`font-mono text-xs tabular-nums ${
                    formSegment === 'crew' ? 'text-[#2DCCCD]' : 'text-[#1973B8]'
                  }`}
                >
                  ({crewTotalCount})
                </span>
              )}
            </button>
          </div>

          {formSegment === 'basic' ? (
            <div className="space-y-4">
              {/* Card 1: Acuerdo CLS */}
              <div className="bg-white rounded-2xl border border-[#E2E8F0] p-4 sm:p-5 shadow-[0_1px_3px_rgba(7,33,70,0.05)] space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="pda-field-cls-tariff"
                    className="text-sm font-bold text-[#072146] inline-flex items-center gap-2"
                  >
                    <Handshake className="h-4 w-4 text-[#1973B8]" aria-hidden="true" />
                    Acuerdo CLS
                  </label>
                  <span className="text-xs font-medium text-[#028484]">
                    {activeClsClient
                      ? `${activeClsTariffs.length} tarifa${activeClsTariffs.length === 1 ? '' : 's'} aplicada${activeClsTariffs.length === 1 ? '' : 's'}`
                      : 'Tarifa directa'}
                  </span>
                </div>

                <select
                  id="pda-field-cls-tariff"
                  value={form.clsClientId || 'cls-direct'}
                  onChange={(e) => onSelectCls(e.target.value)}
                  className={selectBase}
                >
                  <option value="cls-direct">
                    Sin CLS · Tarifa Directa (Agenciamiento / Husbandry / Crew)
                  </option>
                  {realClsClients.map((cl) => {
                    const cnt = clsTariffCountById.get(cl.id) ?? 0;
                    return (
                      <option key={cl.id} value={cl.id}>
                        CLS · {cl.name} ({cnt} tarifa{cnt === 1 ? '' : 's'})
                      </option>
                    );
                  })}
                </select>

                {activeClsClient && activeClsTariffs.length > 0 && (
                  <div className="text-xs text-[#5A6B7C] leading-relaxed">
                    {activeClsTariffs
                      .slice(0, 4)
                      .map(
                        (t) =>
                          `${t.optic || t.chapter}: $${(t.rateAmount ?? 0).toLocaleString('en-US')}`
                      )
                      .join(' · ')}
                    {activeClsTariffs.length > 4
                      ? ` · +${activeClsTariffs.length - 4} más`
                      : ''}
                  </div>
                )}
              </div>

              {/* Card 2: Operación y Puerto */}
              <div className="bg-white rounded-2xl border border-[#E2E8F0] p-4 sm:p-5 shadow-[0_1px_3px_rgba(7,33,70,0.05)] space-y-4">
                <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#EEF2F6]">
                  <h2 className="text-sm font-bold text-[#072146]">Operación y Puerto</h2>
                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() => onGoToOptions('lists')}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1973B8] hover:text-[#004481] cursor-pointer whitespace-nowrap min-h-[36px] px-2"
                    >
                      <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                      Editar listas
                    </button>
                  )}
                </div>

                {/* Producto (Cargo) */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor="pda-field-product"
                      className="text-xs font-semibold text-[#475569]"
                    >
                      {L.product}
                    </label>
                    {latestRecordByProduct.size > 0 && (
                      <span className="text-[11px] font-medium text-[#028484]">
                        Auto-carga activa
                      </span>
                    )}
                  </div>
                  <input
                    id="pda-field-product"
                    list="pda-products-datalist"
                    type="text"
                    value={form.product}
                    onChange={(e) => onProductChange(e.target.value)}
                    placeholder="Seleccione o escriba producto (ej. VEG OIL)"
                    className={inputBase}
                  />
                  <datalist id="pda-products-datalist">
                    {allProductOptions.map((p) => (
                      <option key={p} value={p} />
                    ))}
                  </datalist>

                  {latestRecordByProduct.size > 0 && (
                    <div className="pt-1 flex flex-wrap gap-1.5">
                      {Array.from(latestRecordByProduct.values())
                        .slice(0, 6)
                        .map((rec) => {
                          const isCurrent =
                            normProduct(form.product) === normProduct(rec.product);
                          return (
                            <button
                              key={rec.id}
                              type="button"
                              onClick={() =>
                                onApplySavedRecord(
                                  rec,
                                  `Cargada última PDA de ${rec.product} (${rec.vesselName} · ${rec.portName}).`
                                )
                              }
                              className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                                isCurrent
                                  ? 'border-[#1973B8] bg-[#EBF4FC] text-[#004481]'
                                  : 'border-[#E2E8F0] bg-[#F8FAFC] text-[#475569] hover:border-[#1973B8]/50 hover:text-[#072146]'
                              }`}
                            >
                              {rec.product}
                            </button>
                          );
                        })}
                    </div>
                  )}

                  {autoLoadedRecord && (
                    <div className="mt-2 rounded-xl border border-[#2DCCCD]/40 bg-[#F0FDFD] px-3.5 py-2.5 text-xs text-[#072146] flex items-center justify-between gap-2">
                      <div className="min-w-0 flex items-center gap-2">
                        <Sparkles
                          className="h-4 w-4 text-[#028484] shrink-0"
                          aria-hidden="true"
                        />
                        <span className="truncate">
                          Base: <strong>{autoLoadedRecord.vesselName}</strong> ·{' '}
                          {autoLoadedRecord.portName}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={onStartFreshPda}
                        className="text-xs font-semibold text-[#1973B8] hover:underline shrink-0 cursor-pointer"
                      >
                        Limpiar
                      </button>
                    </div>
                  )}
                </div>

                {/* Tipo de Buque + Propósito */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div className="space-y-1.5">
                    <label
                      htmlFor="pda-field-vtype"
                      className="block text-xs font-semibold text-[#475569]"
                    >
                      {L.vesselType}
                    </label>
                    <select
                      id="pda-field-vtype"
                      value={form.vesselType}
                      onChange={(e) => onUpdateForm({ vesselType: e.target.value }, true)}
                      className={selectBase}
                    >
                      {config.vesselTypes.map((vt) => (
                        <option key={vt} value={vt}>
                          {vt}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="pda-field-purpose"
                      className="block text-xs font-semibold text-[#475569]"
                    >
                      {L.purpose}
                    </label>
                    <select
                      id="pda-field-purpose"
                      value={form.purpose}
                      onChange={(e) =>
                        onPortOrTerminalOrPurposeChange({ purpose: e.target.value }, false)
                      }
                      className={selectBase}
                    >
                      {config.purposes.map((pu) => (
                        <option key={pu} value={pu}>
                          {pu}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Puerto + Terminal */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div className="space-y-1.5">
                    <label
                      htmlFor="pda-field-port"
                      className="block text-xs font-semibold text-[#475569]"
                    >
                      {L.port}
                    </label>
                    <select
                      id="pda-field-port"
                      value={form.portId}
                      onChange={(e) =>
                        onPortOrTerminalOrPurposeChange(
                          { portId: e.target.value, terminalId: 'all' },
                          true
                        )
                      }
                      className={selectBase}
                    >
                      {selectablePorts.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="pda-field-terminal"
                      className="block text-xs font-semibold text-[#475569]"
                    >
                      {L.terminal}
                    </label>
                    <select
                      id="pda-field-terminal"
                      value={form.terminalId}
                      onChange={(e) =>
                        onPortOrTerminalOrPurposeChange({ terminalId: e.target.value }, true)
                      }
                      className={selectBase}
                    >
                      <option value="all">Todas / General del Puerto</option>
                      {scopedTerminals.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              {/* Card 3: Cliente y Buque */}
              <div className="bg-white rounded-2xl border border-[#E2E8F0] p-4 sm:p-5 shadow-[0_1px_3px_rgba(7,33,70,0.05)] space-y-4">
                <h2 className="text-sm font-bold text-[#072146] pb-2 border-b border-[#EEF2F6]">
                  Cliente y Buque
                </h2>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div className="space-y-1.5">
                    <label
                      htmlFor="pda-field-principal"
                      className="block text-xs font-semibold text-[#475569]"
                    >
                      {L.principal}
                    </label>
                    <input
                      id="pda-field-principal"
                      list="pda-cls-datalist"
                      type="text"
                      value={form.principal}
                      onChange={(e) => {
                        const val = e.target.value;
                        const matchedCls = clsClients.find(
                          (cl) => cl.name.toLowerCase() === val.trim().toLowerCase()
                        );
                        const nextClsId = matchedCls ? matchedCls.id : 'cls-direct';
                        const clsChanged = nextClsId !== form.clsClientId;
                        onUpdateForm(
                          { principal: val, clsClientId: nextClsId },
                          clsChanged
                        );
                      }}
                      className={inputBase}
                    />
                    <datalist id="pda-cls-datalist">
                      {clsClients.map((cl) => (
                        <option key={cl.id} value={cl.name} />
                      ))}
                    </datalist>
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="pda-field-vessel"
                      className="block text-xs font-semibold text-[#475569]"
                    >
                      {L.vessel}
                    </label>
                    <input
                      id="pda-field-vessel"
                      type="text"
                      value={form.vesselName}
                      onChange={(e) => onUpdateForm({ vesselName: e.target.value })}
                      placeholder="Nombre del buque"
                      className={inputBase}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3.5">
                  <div className="space-y-1.5">
                    <label
                      htmlFor="pda-field-invoice"
                      className="block text-xs font-semibold text-[#475569]"
                    >
                      {L.invoice}
                    </label>
                    <input
                      id="pda-field-invoice"
                      type="text"
                      value={form.invoiceNumber}
                      onChange={(e) => onUpdateForm({ invoiceNumber: e.target.value })}
                      className={monoInputBase}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="pda-field-eta"
                      className="block text-xs font-semibold text-[#475569]"
                    >
                      {L.eta}
                    </label>
                    <input
                      id="pda-field-eta"
                      type="text"
                      value={form.eta}
                      onChange={(e) => onUpdateForm({ eta: e.target.value })}
                      placeholder="TBAD / Fecha"
                      className={inputBase}
                    />
                  </div>
                </div>
              </div>

              {/* Card 4: Dimensiones, Carga y Estadía */}
              <div className="bg-white rounded-2xl border border-[#E2E8F0] p-4 sm:p-5 shadow-[0_1px_3px_rgba(7,33,70,0.05)] space-y-4">
                <h2 className="text-sm font-bold text-[#072146] pb-2 border-b border-[#EEF2F6]">
                  Dimensiones, Carga y Estadía
                </h2>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="space-y-1.5">
                    <label
                      htmlFor="pda-field-dwt"
                      className="block text-xs font-semibold text-[#475569] truncate"
                    >
                      {L.dwt}
                    </label>
                    <input
                      id="pda-field-dwt"
                      type="number"
                      value={form.dwt}
                      onChange={(e) => onUpdateForm({ dwt: Number(e.target.value) || 0 })}
                      className={monoInputBase}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="pda-field-grt"
                      className="block text-xs font-semibold text-[#475569] truncate"
                    >
                      {L.grt}
                    </label>
                    <input
                      id="pda-field-grt"
                      type="number"
                      value={form.grt}
                      onChange={(e) => onUpdateForm({ grt: Number(e.target.value) || 0 }, true)}
                      className={monoInputBase}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="pda-field-loa"
                      className="block text-xs font-semibold text-[#475569] truncate"
                    >
                      {L.loa}
                    </label>
                    <input
                      id="pda-field-loa"
                      type="number"
                      step="any"
                      value={form.loa}
                      onChange={(e) => onUpdateForm({ loa: Number(e.target.value) || 0 })}
                      className={monoInputBase}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="pda-field-beam"
                      className="block text-xs font-semibold text-[#475569] truncate"
                    >
                      {L.beam}
                    </label>
                    <input
                      id="pda-field-beam"
                      type="number"
                      step="any"
                      value={form.beam}
                      onChange={(e) => onUpdateForm({ beam: Number(e.target.value) || 0 })}
                      className={monoInputBase}
                    />
                  </div>
                </div>

                {/* Quantity + Ops Rate + Port Stay */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="space-y-1.5">
                    <label
                      htmlFor="pda-field-qty"
                      className="block text-xs font-semibold text-[#475569]"
                    >
                      {L.quantity}
                    </label>
                    <div className="flex gap-1.5">
                      <input
                        id="pda-field-qty"
                        type="number"
                        step="any"
                        value={form.quantity}
                        onChange={(e) =>
                          onUpdateForm({
                            quantity: Number(e.target.value) || 0,
                            manualPortStay: false,
                          })
                        }
                        className={monoInputBase}
                      />
                      <select
                        aria-label="Unidad de cantidad"
                        value={form.quantityUnit}
                        onChange={(e) => onUpdateForm({ quantityUnit: e.target.value })}
                        className="min-h-[44px] rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] px-2.5 text-xs font-semibold text-[#072146] shrink-0 cursor-pointer"
                      >
                        <option value="MT">MT</option>
                        <option value="CBM">CBM</option>
                        <option value="UNITS">U</option>
                      </select>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="pda-field-rate"
                      className="block text-xs font-semibold text-[#475569]"
                    >
                      {L.opsRate}
                    </label>
                    <input
                      id="pda-field-rate"
                      type="number"
                      step="any"
                      value={form.opsRate}
                      onChange={(e) =>
                        onUpdateForm({
                          opsRate: Number(e.target.value) || 0,
                          manualPortStay: false,
                        })
                      }
                      className={monoInputBase}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="pda-field-stay"
                      className="block text-xs font-semibold text-[#475569]"
                    >
                      {L.portStay}
                    </label>
                    <input
                      id="pda-field-stay"
                      type="number"
                      step="any"
                      value={calc.effectivePortStayHours}
                      onChange={(e) =>
                        onUpdateForm({
                          portStayHours: Math.max(0, Number(e.target.value) || 0),
                          manualPortStay: true,
                        })
                      }
                      className={monoInputBase}
                    />
                  </div>
                </div>

                {/* Operational Rate Strip */}
                <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="min-w-0 flex items-center gap-2 text-[#475569]">
                    <Gauge
                      className={`h-4 w-4 shrink-0 ${
                        matchedOpsRate ? 'text-[#028484]' : 'text-[#1973B8]'
                      }`}
                      aria-hidden="true"
                    />
                    {matchedOpsRate ? (
                      <span className="truncate">
                        Rate guardado ({matchedOpsRate.record.portName}):{' '}
                        <strong className="font-mono text-[#072146]">
                          {matchedOpsRate.record.opsRate} {matchedOpsRate.record.opsRateUnit}
                        </strong>
                      </span>
                    ) : (
                      <span className="truncate">
                        Estadía estimada:{' '}
                        <strong className="font-mono text-[#072146]">
                          {calc.effectivePortStayHours} hrs ({calc.effectivePortStayDays} días)
                        </strong>
                      </span>
                    )}
                  </div>

                  {isAdmin && (
                    <div className="flex items-center gap-2 shrink-0">
                      {(!matchedOpsRate ||
                        Math.abs(matchedOpsRate.record.opsRate - form.opsRate) > 0.001) && (
                        <button
                          type="button"
                          disabled={savingOpsRate || !(form.opsRate > 0) || !form.product.trim()}
                          onClick={() => void onQuickSaveOpsRate()}
                          className="min-h-[34px] px-3 rounded-lg bg-[#EBF4FC] text-[#004481] text-xs font-semibold hover:bg-[#D8EBF9] disabled:opacity-50 cursor-pointer whitespace-nowrap"
                        >
                          {savingOpsRate ? '...' : matchedOpsRate ? 'Actualizar rate' : 'Guardar rate'}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onGoToOptions('rates')}
                        className="min-h-[34px] px-2 text-xs font-semibold text-[#1973B8] hover:underline cursor-pointer whitespace-nowrap"
                      >
                        Rates ({opsRates.length})
                      </button>
                    </div>
                  )}
                </div>

                {/* ROE + Hrs Remolque */}
                <div className="grid grid-cols-2 gap-3.5">
                  <div className="space-y-1.5">
                    <label
                      htmlFor="pda-field-roe"
                      className="block text-xs font-semibold text-[#475569]"
                    >
                      {L.roe}
                    </label>
                    <input
                      id="pda-field-roe"
                      type="number"
                      step="0.01"
                      min="0.01"
                      value={form.roe}
                      onChange={(e) => onUpdateForm({ roe: Number(e.target.value) || 19.5 })}
                      className={monoInputBase}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="pda-field-tugs"
                      className="block text-xs font-semibold text-[#475569]"
                    >
                      Horas de Remolque
                    </label>
                    <input
                      id="pda-field-tugs"
                      type="number"
                      step="0.5"
                      min="0.5"
                      value={form.tugHours}
                      onChange={(e) => onUpdateForm({ tugHours: Number(e.target.value) || 2 })}
                      className={monoInputBase}
                    />
                  </div>
                </div>

                {/* Extra Custom Fields */}
                {form.customFields.length > 0 && (
                  <div className="pt-3 border-t border-[#EEF2F6] grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {form.customFields.map((cf, idx) => (
                      <div key={cf.id} className="space-y-1.5">
                        <label className="block text-xs font-semibold text-[#475569]">
                          {cf.label}
                        </label>
                        <input
                          type="text"
                          value={cf.value}
                          onChange={(e) => {
                            const next = [...form.customFields];
                            next[idx] = { ...cf, value: e.target.value };
                            onUpdateForm({ customFields: next });
                          }}
                          className={inputBase}
                        />
                      </div>
                    ))}
                  </div>
                )}

                {/* Footer utility actions: Resync port tariffs + PDF field visibility drawer */}
                <div className="pt-3 border-t border-[#EEF2F6] flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setShowPdfVisibility((v) => !v)}
                    className="min-h-[40px] inline-flex items-center gap-1.5 px-3 rounded-xl text-xs font-semibold text-[#475569] hover:text-[#072146] hover:bg-[#F4F6F9] cursor-pointer"
                  >
                    <Eye className="h-4 w-4 text-[#1973B8]" aria-hidden="true" />
                    <span>Campos visibles en PDF</span>
                    <ChevronDown
                      className={`h-3.5 w-3.5 transition-transform ${
                        showPdfVisibility ? 'rotate-180' : ''
                      }`}
                      aria-hidden="true"
                    />
                  </button>

                  <button
                    type="button"
                    onClick={onSyncTariffs}
                    className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 rounded-xl border border-[#CBD5E1] bg-white text-xs font-semibold text-[#072146] hover:bg-[#F4F6F9] cursor-pointer whitespace-nowrap"
                  >
                    <RefreshCw className="h-3.5 w-3.5 text-[#1973B8]" aria-hidden="true" />
                    Actualizar tarifas
                  </button>
                </div>

                {showPdfVisibility && (
                  <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {visibilityItems.map((item) => (
                      <label
                        key={item.key}
                        className="flex items-center gap-2 text-xs font-medium text-[#334155] cursor-pointer min-h-[34px]"
                      >
                        <input
                          type="checkbox"
                          checked={form.visibility[item.key]}
                          onChange={() => onToggleVisibility(item.key)}
                          className="h-4 w-4 rounded border-[#CBD5E1] accent-[#1973B8] cursor-pointer shrink-0"
                        />
                        <span className="truncate">{item.label}</span>
                      </label>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : (
            /* ==================== CREW CHANGE SEGMENT ==================== */
            <div className="bg-white rounded-2xl border border-[#E2E8F0] p-4 sm:p-5 shadow-[0_1px_3px_rgba(7,33,70,0.05)] space-y-4">
              <p className="text-xs text-[#5A6B7C] leading-relaxed">
                Indique la cantidad de personal que embarca o desembarca. Los totales de{' '}
                <strong className="text-[#072146]">Crew Charges</strong>,{' '}
                <strong className="text-[#072146]">Husbandry Charges</strong> y{' '}
                <strong className="text-[#072146]">DNR Migración</strong> se calculan automáticamente.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {(
                  [
                    {
                      key: 'crewOn' as const,
                      label: L.crewOn,
                      hint: 'ON-Signers y OKTB',
                      value: form.crewOn,
                    },
                    {
                      key: 'crewOff' as const,
                      label: L.crewOff,
                      hint: 'OFF-Signers, Shore Pass y DNR',
                      value: form.crewOff,
                    },
                    {
                      key: 'inspectors' as const,
                      label: L.inspectors,
                      hint: 'Asistencia Inspectores (Husbandry)',
                      value: form.inspectors,
                    },
                    {
                      key: 'technicians' as const,
                      label: L.technicians,
                      hint: 'Asistencia Técnicos (Husbandry)',
                      value: form.technicians,
                    },
                  ] as const
                ).map((item) => (
                  <div
                    key={item.key}
                    className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 flex flex-col justify-between gap-3"
                  >
                    <div>
                      <div className="text-sm font-bold text-[#072146]">{item.label}</div>
                      <div className="text-xs text-[#5A6B7C] mt-0.5">{item.hint}</div>
                    </div>
                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        aria-label={`Restar ${item.label}`}
                        onClick={() => onUpdateCrewCounter(item.key, item.value - 1)}
                        className="h-11 w-11 rounded-xl border border-[#CBD5E1] bg-white hover:bg-[#EEF2F6] flex items-center justify-center text-[#072146] cursor-pointer"
                      >
                        <Minus className="h-4 w-4" aria-hidden="true" />
                      </button>
                      <input
                        type="number"
                        min={0}
                        aria-label={item.label}
                        value={item.value}
                        onChange={(e) => onUpdateCrewCounter(item.key, Number(e.target.value))}
                        className="w-16 h-11 rounded-xl border border-[#CBD5E1] bg-white text-center font-mono text-base font-bold text-[#072146] tabular-nums focus:border-[#1973B8] focus:outline-none"
                      />
                      <button
                        type="button"
                        aria-label={`Sumar ${item.label}`}
                        onClick={() => onUpdateCrewCounter(item.key, item.value + 1)}
                        className="h-11 w-11 rounded-xl bg-[#1973B8] hover:bg-[#1464A5] flex items-center justify-center text-white cursor-pointer"
                      >
                        <Plus className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 grid grid-cols-2 gap-3 text-xs">
                <div>
                  <div className="text-[#5A6B7C]">Crew Charges</div>
                  <div className="mt-0.5 font-mono text-base font-bold text-[#072146] tabular-nums">
                    {fmtUsd(calc.rubros.find((r) => r.rubro.id === 'crew')?.subtotalUsd || 0)}
                  </div>
                </div>
                <div className="border-l border-[#E2E8F0] pl-3">
                  <div className="text-[#5A6B7C]">Husbandry Charges</div>
                  <div className="mt-0.5 font-mono text-base font-bold text-[#072146] tabular-nums">
                    {fmtUsd(calc.rubros.find((r) => r.rubro.id === 'husbandry')?.subtotalUsd || 0)}
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    onUpdateCrewCounter('crewOn', 0);
                    onUpdateCrewCounter('crewOff', 0);
                    onUpdateCrewCounter('inspectors', 0);
                    onUpdateCrewCounter('technicians', 0);
                  }}
                  className="min-h-[44px] px-4 rounded-xl border border-[#CBD5E1] bg-white text-xs font-semibold text-[#475569] hover:text-[#072146] cursor-pointer"
                >
                  Reiniciar a 0
                </button>
                <button
                  type="button"
                  onClick={() => onGoToConcepts('crew')}
                  className="min-h-[44px] px-4 rounded-xl bg-[#1973B8] hover:bg-[#1464A5] text-xs font-semibold text-white cursor-pointer inline-flex items-center gap-1.5"
                >
                  Ver conceptos Crew
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>
          )}
        </div>

        {/* SECONDARY COLUMN (BBVA "TUS RUBROS" + RECENT PDAs) */}
        <div className="lg:col-span-5 space-y-4">
          {/* BBVA "Tus Rubros" Account-Style List Card */}
          <div className="bg-white rounded-2xl border border-[#E2E8F0] overflow-hidden shadow-[0_1px_3px_rgba(7,33,70,0.05)]">
            <div className="px-4 sm:px-5 py-3.5 border-b border-[#EEF2F6] flex items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-[#072146]">Desglose por rubro</h2>
                <p className="text-xs text-[#5A6B7C]">
                  {isAdmin
                    ? 'Toque cualquier rubro para editar conceptos y tarifas'
                    : 'Toque cualquier rubro para consultar tarifas y ajustar cantidades'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onGoToConcepts()}
                className="text-xs font-semibold text-[#1973B8] hover:underline cursor-pointer whitespace-nowrap min-h-[36px] px-1"
              >
                Ver todos
              </button>
            </div>

            <div className="divide-y divide-[#EEF2F6]">
              {calc.rubros.map((r) => {
                const activeCount = r.concepts.filter((c) => c.concept.active).length;
                return (
                  <div
                    key={r.rubro.id}
                    className={`px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3 transition-colors ${
                      r.enabled ? 'bg-white hover:bg-[#F8FAFC]' : 'bg-[#F8FAFC] opacity-60'
                    }`}
                  >
                    <label
                      className="flex items-center justify-center min-h-[44px] min-w-[36px] cursor-pointer shrink-0"
                      title={
                        r.enabled
                          ? `Omitir ${r.rubro.title} de la PDA`
                          : `Incluir ${r.rubro.title} en la PDA`
                      }
                    >
                      <input
                        type="checkbox"
                        checked={r.enabled}
                        onChange={() => onToggleRubroEnabled(r.rubro.id)}
                        className="h-5 w-5 rounded border-[#CBD5E1] accent-[#1973B8] cursor-pointer"
                      />
                    </label>

                    <button
                      type="button"
                      onClick={() => onGoToConcepts(r.rubro.id)}
                      className="min-w-0 flex-1 flex items-center justify-between gap-3 text-left cursor-pointer min-h-[44px]"
                    >
                      <div className="min-w-0">
                        <div
                          className={`text-sm font-semibold truncate ${
                            r.enabled ? 'text-[#072146]' : 'text-[#64748B] line-through'
                          }`}
                        >
                          {r.rubro.title}
                        </div>
                        <div className="text-xs text-[#5A6B7C] truncate">
                          {r.enabled
                            ? `${activeCount} de ${r.concepts.length} conceptos activos`
                            : 'Omitido en esta proforma'}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className="font-mono text-sm font-bold text-[#072146] tabular-nums whitespace-nowrap">
                          {r.enabled ? fmtUsd(r.subtotalUsd) : '$0.00'}
                        </span>
                        <ChevronRight className="h-4 w-4 text-[#94A3B8]" aria-hidden="true" />
                      </div>
                    </button>
                  </div>
                );
              })}
            </div>

            <div className="px-4 sm:px-5 py-3.5 bg-[#F8FAFC] border-t border-[#EEF2F6] flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#475569]">Grand Total Estimate</span>
              <span className="font-mono text-base font-bold text-[#004481] tabular-nums">
                {fmtUsd(calc.grandTotalUsd)} USD
              </span>
            </div>
          </div>

          {/* Recent Saved PDAs Card */}
          <div className="bg-white rounded-2xl border border-[#E2E8F0] overflow-hidden shadow-[0_1px_3px_rgba(7,33,70,0.05)]">
            <div className="px-4 sm:px-5 py-3.5 border-b border-[#EEF2F6] flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <History className="h-4 w-4 text-[#1973B8]" aria-hidden="true" />
                <h2 className="text-sm font-bold text-[#072146]">
                  PDAs recientes ({savedRecords.length})
                </h2>
              </div>
              <button
                type="button"
                onClick={onGoToHistory}
                className="text-xs font-semibold text-[#1973B8] hover:underline cursor-pointer whitespace-nowrap"
              >
                Ver historial
              </button>
            </div>

            {savedRecords.length === 0 ? (
              <div className="px-5 py-6 text-xs text-[#5A6B7C] leading-relaxed">
                Al guardar una proforma aparecerá aquí para reutilizarla con un toque.
              </div>
            ) : (
              <div className="divide-y divide-[#EEF2F6]">
                {savedRecords.slice(0, 4).map((rec) => (
                  <button
                    key={rec.id}
                    type="button"
                    onClick={() =>
                      onApplySavedRecord(
                        rec,
                        `Cargada PDA "${rec.vesselName} · ${rec.product}".`
                      )
                    }
                    className="w-full px-4 sm:px-5 py-3 text-left hover:bg-[#F8FAFC] transition-colors flex items-center justify-between gap-3 cursor-pointer min-h-[56px]"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-[#072146] truncate">
                        {rec.vesselName || 'TBN'} ·{' '}
                        <span className="text-[#028484]">{rec.product || 'Cargo'}</span>
                      </div>
                      <div className="text-xs text-[#5A6B7C] truncate">
                        {rec.portName} · {rec.principal || 'TBA'}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="font-mono text-sm font-bold text-[#072146] tabular-nums">
                        {fmtUsd(rec.totalUsd)}
                      </span>
                      <ChevronRight className="h-4 w-4 text-[#94A3B8]" aria-hidden="true" />
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
