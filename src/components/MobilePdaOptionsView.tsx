import { useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Gauge,
  Plus,
  RotateCcw,
  Save,
  Search,
  Trash2,
  Users,
} from 'lucide-react';
import type {
  PdaCustomField,
  PdaFieldLabels,
  PdaFormData,
  PdaOpsRateRecord,
  PdaRubroConfig,
  PdaWorkspaceConfig,
} from '../lib/pdaTypes';
import type { CustomUserAccount } from '../lib/customAuth';
import type { PortRecord, TerminalRecord } from '../lib/types';
import { MobileUsersAccessPanel } from './MobileUsersAccessPanel';

export type MobileOptionsSubTab = 'lists' | 'structure' | 'rates' | 'pdf' | 'users';

interface MobilePdaOptionsViewProps {
  activeSubTab: MobileOptionsSubTab;
  onSubTabChange: (tab: MobileOptionsSubTab) => void;
  config: PdaWorkspaceConfig;
  form: PdaFormData;
  ports: PortRecord[];
  terminals: TerminalRecord[];
  opsRates: PdaOpsRateRecord[];
  dirty: boolean;
  savingConfig: boolean;
  onConfigChange: (next: PdaWorkspaceConfig) => void;
  onCustomFieldsChange: (nextFields: PdaCustomField[]) => void;
  onSavePersistent: () => Promise<void>;
  onResetDefaults: () => Promise<void>;
  onSaveOpsRate: (input: {
    portId: string;
    portName: string;
    terminalId: string;
    terminalName: string;
    product: string;
    purpose: string;
    opsRate: number;
    opsRateUnit: string;
    quantityUnit: string;
    notes: string;
  }) => Promise<void>;
  onDeleteOpsRate: (id: string) => Promise<void>;
  onApplyOpsRate: (rate: PdaOpsRateRecord) => void;
  authUser: User | null;
  customUser?: CustomUserAccount | null;
  brandName: string;
  onNotify: (msg: string) => void;
}

const LABEL_KEYS: Array<{ key: keyof PdaFieldLabels; desc: string }> = [
  { key: 'product', desc: '1. Producto' },
  { key: 'vesselType', desc: '2. Tipo de buque' },
  { key: 'purpose', desc: '3. Propósito' },
  { key: 'port', desc: '4. Puerto' },
  { key: 'terminal', desc: '5. Terminal' },
  { key: 'principal', desc: '6. Principal' },
  { key: 'invoice', desc: '7. Invoice' },
  { key: 'vessel', desc: '8. Buque' },
  { key: 'dwt', desc: '9. DWT' },
  { key: 'grt', desc: '10. GRT' },
  { key: 'loa', desc: '11. LOA' },
  { key: 'beam', desc: '12. Beam' },
  { key: 'quantity', desc: '13. Quantity' },
  { key: 'opsRate', desc: '14. Rate' },
  { key: 'portStay', desc: '15. Port Stay' },
  { key: 'roe', desc: '16. ROE' },
  { key: 'eta', desc: '17. ETA' },
  { key: 'crewOn', desc: 'Crew: ON-Signers' },
  { key: 'crewOff', desc: 'Crew: OFF-Signers' },
  { key: 'inspectors', desc: 'Crew: Inspectors' },
  { key: 'technicians', desc: 'Crew: Technicians' },
];

export function MobilePdaOptionsView({
  activeSubTab,
  onSubTabChange,
  config,
  form,
  ports,
  terminals,
  opsRates,
  dirty,
  savingConfig,
  onConfigChange,
  onCustomFieldsChange,
  onSavePersistent,
  onResetDefaults,
  onSaveOpsRate,
  onDeleteOpsRate,
  onApplyOpsRate,
  authUser,
  customUser,
  brandName,
  onNotify,
}: MobilePdaOptionsViewProps) {
  const [newProduct, setNewProduct] = useState('');
  const [newVesselType, setNewVesselType] = useState('');
  const [newPurpose, setNewPurpose] = useState('');

  // Ops Rates Form State
  const selectablePorts = useMemo(() => ports.filter((p) => p.id !== 'general'), [ports]);
  const [ratePortId, setRatePortId] = useState(
    form.portId || selectablePorts[0]?.id || 'coatzacoalcos'
  );
  const [rateTerminalId, setRateTerminalId] = useState(form.terminalId || 'all');
  const [rateProduct, setRateProduct] = useState(form.product || '');
  const [ratePurpose, setRatePurpose] = useState(form.purpose || 'DISCHARGE');
  const [rateValue, setRateValue] = useState(String(form.opsRate || 150));
  const [rateUnit, setRateUnit] = useState(form.opsRateUnit || 'MT/HR');
  const [rateQtyUnit, setRateQtyUnit] = useState(form.quantityUnit || 'MT');
  const [rateNotes, setRateNotes] = useState('');
  const [savingRate, setSavingRate] = useState(false);
  const [rateSearch, setRateSearch] = useState('');

  const scopedTerminals = useMemo(
    () => terminals.filter((t) => t.portId === ratePortId),
    [terminals, ratePortId]
  );

  const filteredRates = useMemo(() => {
    const q = rateSearch.trim().toLowerCase();
    if (!q) return opsRates;
    return opsRates.filter(
      (r) =>
        r.product.toLowerCase().includes(q) ||
        r.portName.toLowerCase().includes(q) ||
        r.terminalName.toLowerCase().includes(q) ||
        r.purpose.toLowerCase().includes(q)
    );
  }, [opsRates, rateSearch]);

  const inputBase =
    'w-full min-h-[44px] rounded-xl border border-[#CBD5E1] bg-white px-3.5 py-2 text-sm text-[#072146] placeholder-[#94A3B8] focus:border-[#1973B8] focus:ring-2 focus:ring-[#1973B8]/15 focus:outline-none';

  function addItemToList(
    key: 'products' | 'vesselTypes' | 'purposes',
    rawValue: string,
    clearFn: () => void,
    uppercase = false
  ) {
    const val = uppercase ? rawValue.trim().toUpperCase() : rawValue.trim();
    if (!val) return;
    if (config[key].some((item) => item.toLowerCase() === val.toLowerCase())) {
      clearFn();
      return;
    }
    onConfigChange({ ...config, [key]: [...config[key], val] });
    clearFn();
  }

  function removeItemFromList(key: 'products' | 'vesselTypes' | 'purposes', value: string) {
    onConfigChange({
      ...config,
      [key]: config[key].filter((item) => item !== value),
    });
  }

  function addRubro() {
    const nextRubro: PdaRubroConfig = {
      id: `rubro_${Date.now().toString(36)}`,
      title: 'Nuevo Rubro',
      subtitle: 'Descripción operativa del rubro',
      pdfHeader: 'Other Charges',
    };
    onConfigChange({ ...config, rubros: [...config.rubros, nextRubro] });
  }

  function moveRubro(idx: number, dir: -1 | 1) {
    const target = idx + dir;
    if (target < 0 || target >= config.rubros.length) return;
    const next = [...config.rubros];
    [next[idx], next[target]] = [next[target], next[idx]];
    onConfigChange({ ...config, rubros: next });
  }

  function removeRubro(id: string) {
    if (config.rubros.length <= 1) return;
    onConfigChange({
      ...config,
      rubros: config.rubros.filter((r) => r.id !== id),
    });
  }

  function addCustomField() {
    onCustomFieldsChange([
      ...form.customFields,
      {
        id: `cf_${Date.now().toString(36)}`,
        label: 'CAMPO EXTRA',
        value: '',
        column: 'left',
        visible: true,
      },
    ]);
  }

  async function handleAddRateSubmit(e: React.FormEvent) {
    e.preventDefault();
    const numeric = Number(rateValue);
    if (!rateProduct.trim() || !Number.isFinite(numeric) || numeric <= 0) return;
    setSavingRate(true);
    try {
      const portObj = selectablePorts.find((p) => p.id === ratePortId);
      const termObj = scopedTerminals.find((t) => t.id === rateTerminalId);
      await onSaveOpsRate({
        portId: ratePortId,
        portName: portObj?.name || ratePortId,
        terminalId: rateTerminalId || 'all',
        terminalName: termObj?.name || 'Todas',
        product: rateProduct.trim().toUpperCase(),
        purpose: ratePurpose || 'ALL',
        opsRate: numeric,
        opsRateUnit: rateUnit || 'MT/HR',
        quantityUnit: rateQtyUnit || 'MT',
        notes: rateNotes.trim(),
      });
      setRateNotes('');
    } finally {
      setSavingRate(false);
    }
  }

  return (
    <div className="space-y-4">
      {/* BBVA Navy Header */}
      <div className="bg-gradient-to-r from-[#072146] to-[#004481] text-white px-4 py-4 sm:px-6 lg:rounded-3xl shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-lg font-bold text-white">Opciones y Desplegables</h1>
            <p className="text-xs text-[#B8D4F0]">
              Modifique o agregue listas, rubros, rates operativos y plantilla PDF
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={savingConfig}
              onClick={() => void onSavePersistent()}
              className="min-h-[42px] inline-flex items-center gap-1.5 rounded-xl bg-[#2DCCCD] px-4 text-xs font-bold text-[#072146] hover:bg-[#52D9DA] disabled:opacity-60 cursor-pointer whitespace-nowrap"
            >
              <Save className="h-4 w-4" aria-hidden="true" />
              {savingConfig ? 'Guardando...' : dirty ? 'Guardar cambios' : 'Guardar plantilla'}
            </button>
          </div>
        </div>

        {/* Sub-Tabs */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          {(
            [
              { id: 'lists', label: 'Desplegables' },
              { id: 'structure', label: 'Rubros y Campos' },
              { id: 'rates', label: `Rates Ops (${opsRates.length})` },
              { id: 'pdf', label: 'PDF y Bancos' },
              { id: 'users', label: 'Usuarios' },
            ] as const
          ).map((t) => {
            const active = activeSubTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => onSubTabChange(t.id)}
                className={`min-h-[40px] px-3.5 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer inline-flex items-center gap-1.5 ${
                  active
                    ? 'bg-white text-[#072146]'
                    : 'bg-white/10 text-[#E2EEF9] hover:bg-white/18'
                }`}
              >
                {t.id === 'users' && <Users className="h-3.5 w-3.5" aria-hidden="true" />}
                {t.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Body */}
      <div className="px-4 sm:px-6 lg:px-0 space-y-4">
        {/* ==================== SUB-TAB 1: DESPLEGABLES ==================== */}
        {activeSubTab === 'lists' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {/* Productos */}
            <div className="bg-white rounded-2xl border border-[#E2E8F0] p-4 sm:p-5 shadow-[0_1px_3px_rgba(7,33,70,0.05)] space-y-3.5">
              <div>
                <h2 className="text-sm font-bold text-[#072146]">
                  Productos / Cargo ({config.products.length})
                </h2>
                <p className="text-xs text-[#5A6B7C]">
                  Opciones disponibles en el desplegable de Producto
                </p>
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  addItemToList('products', newProduct, () => setNewProduct(''), true);
                }}
                className="flex gap-2"
              >
                <input
                  type="text"
                  value={newProduct}
                  onChange={(e) => setNewProduct(e.target.value)}
                  placeholder="Ej. AMMONIA, UREA..."
                  className={inputBase}
                />
                <button
                  type="submit"
                  className="min-h-[44px] min-w-[44px] rounded-xl bg-[#1973B8] hover:bg-[#1464A5] text-white flex items-center justify-center shrink-0 cursor-pointer"
                  aria-label="Agregar producto"
                >
                  <Plus className="h-5 w-5" aria-hidden="true" />
                </button>
              </form>
              <div className="divide-y divide-[#EEF2F6] max-h-80 overflow-y-auto">
                {config.products.map((item) => (
                  <div
                    key={item}
                    className="py-2.5 flex items-center justify-between gap-2 text-sm"
                  >
                    <span className="font-medium text-[#072146] truncate">{item}</span>
                    <button
                      type="button"
                      onClick={() => removeItemFromList('products', item)}
                      aria-label={`Eliminar ${item}`}
                      className="h-9 w-9 rounded-lg text-[#94A3B8] hover:text-[#DC2626] hover:bg-[#FEF2F2] flex items-center justify-center shrink-0 cursor-pointer"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                ))}
              </div>
            </div>

            {/* Tipos de Buque */}
            <div className="bg-white rounded-2xl border border-[#E2E8F0] p-4 sm:p-5 shadow-[0_1px_3px_rgba(7,33,70,0.05)] space-y-3.5">
              <div>
                <h2 className="text-sm font-bold text-[#072146]">
                  Tipos de Buque ({config.vesselTypes.length})
                </h2>
                <p className="text-xs text-[#5A6B7C]">
                  Lista de embarcaciones seleccionables en la PDA
                </p>
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  addItemToList('vesselTypes', newVesselType, () => setNewVesselType(''));
                }}
                className="flex gap-2"
              >
                <input
                  type="text"
                  value={newVesselType}
                  onChange={(e) => setNewVesselType(e.target.value)}
                  placeholder="Ej. Ro-Ro / Car Carrier..."
                  className={inputBase}
                />
                <button
                  type="submit"
                  className="min-h-[44px] min-w-[44px] rounded-xl bg-[#1973B8] hover:bg-[#1464A5] text-white flex items-center justify-center shrink-0 cursor-pointer"
                  aria-label="Agregar tipo de buque"
                >
                  <Plus className="h-5 w-5" aria-hidden="true" />
                </button>
              </form>
              <div className="divide-y divide-[#EEF2F6] max-h-80 overflow-y-auto">
                {config.vesselTypes.map((item) => (
                  <div
                    key={item}
                    className="py-2.5 flex items-center justify-between gap-2 text-sm"
                  >
                    <span className="font-medium text-[#072146] truncate">{item}</span>
                    <button
                      type="button"
                      onClick={() => removeItemFromList('vesselTypes', item)}
                      aria-label={`Eliminar ${item}`}
                      className="h-9 w-9 rounded-lg text-[#94A3B8] hover:text-[#DC2626] hover:bg-[#FEF2F2] flex items-center justify-center shrink-0 cursor-pointer"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                ))}
              </div>
            </div>

            {/* Propósitos */}
            <div className="bg-white rounded-2xl border border-[#E2E8F0] p-4 sm:p-5 shadow-[0_1px_3px_rgba(7,33,70,0.05)] space-y-3.5">
              <div>
                <h2 className="text-sm font-bold text-[#072146]">
                  Propósitos de Escala ({config.purposes.length})
                </h2>
                <p className="text-xs text-[#5A6B7C]">
                  Opciones disponibles para el motivo de arribo
                </p>
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  addItemToList('purposes', newPurpose, () => setNewPurpose(''), true);
                }}
                className="flex gap-2"
              >
                <input
                  type="text"
                  value={newPurpose}
                  onChange={(e) => setNewPurpose(e.target.value)}
                  placeholder="Ej. STS TRANSFER..."
                  className={inputBase}
                />
                <button
                  type="submit"
                  className="min-h-[44px] min-w-[44px] rounded-xl bg-[#1973B8] hover:bg-[#1464A5] text-white flex items-center justify-center shrink-0 cursor-pointer"
                  aria-label="Agregar propósito"
                >
                  <Plus className="h-5 w-5" aria-hidden="true" />
                </button>
              </form>
              <div className="divide-y divide-[#EEF2F6] max-h-80 overflow-y-auto">
                {config.purposes.map((item) => (
                  <div
                    key={item}
                    className="py-2.5 flex items-center justify-between gap-2 text-sm"
                  >
                    <span className="font-medium text-[#072146] truncate">{item}</span>
                    <button
                      type="button"
                      onClick={() => removeItemFromList('purposes', item)}
                      aria-label={`Eliminar ${item}`}
                      className="h-9 w-9 rounded-lg text-[#94A3B8] hover:text-[#DC2626] hover:bg-[#FEF2F2] flex items-center justify-center shrink-0 cursor-pointer"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* ==================== SUB-TAB 2: RUBROS Y CAMPOS ==================== */}
        {activeSubTab === 'structure' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
            {/* Rubros */}
            <div className="lg:col-span-6 bg-white rounded-2xl border border-[#E2E8F0] p-4 sm:p-5 shadow-[0_1px_3px_rgba(7,33,70,0.05)] space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-bold text-[#072146]">Rubros de la PDA</h2>
                  <p className="text-xs text-[#5A6B7C]">
                    Agregue, reordene o cambie los nombres de secciones
                  </p>
                </div>
                <button
                  type="button"
                  onClick={addRubro}
                  className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-[#1973B8] px-3.5 text-xs font-semibold text-white hover:bg-[#1464A5] cursor-pointer whitespace-nowrap"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  Nuevo rubro
                </button>
              </div>

              <div className="space-y-3">
                {config.rubros.map((rb, idx) => (
                  <div
                    key={rb.id}
                    className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs text-[#5A6B7C]">#{idx + 1}</span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => moveRubro(idx, -1)}
                          aria-label="Subir rubro"
                          className="h-9 w-9 rounded-lg border border-[#CBD5E1] bg-white flex items-center justify-center text-[#475569] disabled:opacity-30 cursor-pointer"
                        >
                          <ArrowUp className="h-4 w-4" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === config.rubros.length - 1}
                          onClick={() => moveRubro(idx, 1)}
                          aria-label="Bajar rubro"
                          className="h-9 w-9 rounded-lg border border-[#CBD5E1] bg-white flex items-center justify-center text-[#475569] disabled:opacity-30 cursor-pointer"
                        >
                          <ArrowDown className="h-4 w-4" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          disabled={config.rubros.length <= 1}
                          onClick={() => removeRubro(rb.id)}
                          aria-label="Eliminar rubro"
                          className="h-9 w-9 rounded-lg border border-[#FECACA] bg-white flex items-center justify-center text-[#DC2626] disabled:opacity-30 cursor-pointer"
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <input
                        type="text"
                        value={rb.title}
                        onChange={(e) => {
                          const next = config.rubros.map((item) =>
                            item.id === rb.id ? { ...item, title: e.target.value } : item
                          );
                          onConfigChange({ ...config, rubros: next });
                        }}
                        placeholder="Título del rubro"
                        className={inputBase}
                      />
                      <input
                        type="text"
                        value={rb.pdfHeader}
                        onChange={(e) => {
                          const next = config.rubros.map((item) =>
                            item.id === rb.id ? { ...item, pdfHeader: e.target.value } : item
                          );
                          onConfigChange({ ...config, rubros: next });
                        }}
                        placeholder="Encabezado en PDF"
                        className={inputBase}
                      />
                    </div>
                    <input
                      type="text"
                      value={rb.subtitle}
                      onChange={(e) => {
                        const next = config.rubros.map((item) =>
                          item.id === rb.id ? { ...item, subtitle: e.target.value } : item
                        );
                        onConfigChange({ ...config, rubros: next });
                      }}
                      placeholder="Subtítulo descriptivo"
                      className={inputBase}
                    />
                  </div>
                ))}
              </div>
            </div>

            {/* Campos Extra + Etiquetas */}
            <div className="lg:col-span-6 space-y-4">
              <div className="bg-white rounded-2xl border border-[#E2E8F0] p-4 sm:p-5 shadow-[0_1px_3px_rgba(7,33,70,0.05)] space-y-3.5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-bold text-[#072146]">
                      Campos Extra del Formulario ({form.customFields.length})
                    </h2>
                    <p className="text-xs text-[#5A6B7C]">
                      Campos personalizados que también aparecen en el PDF
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={addCustomField}
                    className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-[#1973B8] px-3.5 text-xs font-semibold text-white hover:bg-[#1464A5] cursor-pointer whitespace-nowrap"
                  >
                    <Plus className="h-4 w-4" aria-hidden="true" />
                    Agregar campo
                  </button>
                </div>

                {form.customFields.length === 0 ? (
                  <p className="text-xs text-[#5A6B7C]">
                    Sin campos adicionales configurados.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {form.customFields.map((cf, idx) => (
                      <div
                        key={cf.id}
                        className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3 flex flex-wrap items-center gap-2"
                      >
                        <input
                          type="text"
                          value={cf.label}
                          onChange={(e) => {
                            const next = [...form.customFields];
                            next[idx] = { ...cf, label: e.target.value };
                            onCustomFieldsChange(next);
                          }}
                          placeholder="Etiqueta"
                          className="flex-1 min-w-[140px] min-h-[40px] rounded-lg border border-[#CBD5E1] bg-white px-3 text-xs font-semibold text-[#072146]"
                        />
                        <select
                          value={cf.column}
                          onChange={(e) => {
                            const next = [...form.customFields];
                            next[idx] = {
                              ...cf,
                              column: e.target.value === 'right' ? 'right' : 'left',
                            };
                            onCustomFieldsChange(next);
                          }}
                          className="min-h-[40px] rounded-lg border border-[#CBD5E1] bg-white px-2.5 text-xs text-[#072146]"
                        >
                          <option value="left">Col. Izq PDF</option>
                          <option value="right">Col. Der PDF</option>
                        </select>
                        <button
                          type="button"
                          onClick={() =>
                            onCustomFieldsChange(
                              form.customFields.filter((item) => item.id !== cf.id)
                            )
                          }
                          aria-label={`Eliminar ${cf.label}`}
                          className="h-10 w-10 rounded-lg border border-[#FECACA] bg-white text-[#DC2626] flex items-center justify-center cursor-pointer"
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="bg-white rounded-2xl border border-[#E2E8F0] p-4 sm:p-5 shadow-[0_1px_3px_rgba(7,33,70,0.05)] space-y-3">
                <h2 className="text-sm font-bold text-[#072146]">Etiquetas del Formulario</h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-96 overflow-y-auto pr-1">
                  {LABEL_KEYS.map(({ key, desc }) => (
                    <div key={key} className="space-y-1">
                      <label className="block text-[11px] font-semibold text-[#5A6B7C]">
                        {desc}
                      </label>
                      <input
                        type="text"
                        value={config.fieldLabels[key]}
                        onChange={(e) =>
                          onConfigChange({
                            ...config,
                            fieldLabels: { ...config.fieldLabels, [key]: e.target.value },
                          })
                        }
                        className="w-full min-h-[40px] rounded-lg border border-[#CBD5E1] bg-white px-3 text-xs font-medium text-[#072146] focus:border-[#1973B8] focus:outline-none"
                      />
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ==================== SUB-TAB 3: RATES OPERATIVOS ==================== */}
        {activeSubTab === 'rates' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
            <form
              onSubmit={(e) => void handleAddRateSubmit(e)}
              className="lg:col-span-5 bg-white rounded-2xl border border-[#E2E8F0] p-4 sm:p-5 shadow-[0_1px_3px_rgba(7,33,70,0.05)] space-y-3.5"
            >
              <div className="flex items-center gap-2">
                <Gauge className="h-4 w-4 text-[#1973B8]" aria-hidden="true" />
                <h2 className="text-sm font-bold text-[#072146]">
                  Registrar Rate Producto × Puerto
                </h2>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-[#475569]">Puerto</label>
                  <select
                    value={ratePortId}
                    onChange={(e) => {
                      setRatePortId(e.target.value);
                      setRateTerminalId('all');
                    }}
                    className={inputBase}
                  >
                    {selectablePorts.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-[#475569]">Terminal</label>
                  <select
                    value={rateTerminalId}
                    onChange={(e) => setRateTerminalId(e.target.value)}
                    className={inputBase}
                  >
                    <option value="all">Todas</option>
                    {scopedTerminals.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-[#475569]">Producto</label>
                  <input
                    type="text"
                    value={rateProduct}
                    onChange={(e) => setRateProduct(e.target.value)}
                    placeholder="Ej. VEG OIL"
                    className={inputBase}
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-[#475569]">Propósito</label>
                  <select
                    value={ratePurpose}
                    onChange={(e) => setRatePurpose(e.target.value)}
                    className={inputBase}
                  >
                    <option value="ALL">Todos</option>
                    {config.purposes.map((pu) => (
                      <option key={pu} value={pu}>
                        {pu}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-[#475569]">Rate</label>
                  <input
                    type="number"
                    step="any"
                    value={rateValue}
                    onChange={(e) => setRateValue(e.target.value)}
                    className={inputBase}
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-[#475569]">Unidad Rate</label>
                  <select
                    value={rateUnit}
                    onChange={(e) => setRateUnit(e.target.value)}
                    className={inputBase}
                  >
                    <option value="MT/HR">MT/HR</option>
                    <option value="CBM/HR">CBM/HR</option>
                    <option value="U/HR">U/HR</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-[#475569]">Unidad Carga</label>
                  <select
                    value={rateQtyUnit}
                    onChange={(e) => setRateQtyUnit(e.target.value)}
                    className={inputBase}
                  >
                    <option value="MT">MT</option>
                    <option value="CBM">CBM</option>
                    <option value="UNITS">UNITS</option>
                  </select>
                </div>
              </div>

              <input
                type="text"
                value={rateNotes}
                onChange={(e) => setRateNotes(e.target.value)}
                placeholder="Notas opcionales..."
                className={inputBase}
              />

              <button
                type="submit"
                disabled={savingRate || !rateProduct.trim()}
                className="w-full min-h-[46px] rounded-xl bg-[#1973B8] hover:bg-[#1464A5] text-sm font-semibold text-white disabled:opacity-50 cursor-pointer"
              >
                {savingRate ? 'Guardando...' : 'Guardar rate operativo'}
              </button>
            </form>

            <div className="lg:col-span-7 bg-white rounded-2xl border border-[#E2E8F0] overflow-hidden shadow-[0_1px_3px_rgba(7,33,70,0.05)]">
              <div className="p-4 border-b border-[#EEF2F6] flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-[#072146]">
                  Catálogo guardado ({filteredRates.length})
                </h2>
                <div className="relative w-full sm:w-64">
                  <Search
                    className="h-4 w-4 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2"
                    aria-hidden="true"
                  />
                  <input
                    type="text"
                    value={rateSearch}
                    onChange={(e) => setRateSearch(e.target.value)}
                    placeholder="Buscar producto o puerto..."
                    className="w-full min-h-[40px] rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] pl-9 pr-3 text-xs text-[#072146]"
                  />
                </div>
              </div>

              {filteredRates.length === 0 ? (
                <div className="p-8 text-center text-xs text-[#5A6B7C]">
                  Aún no hay rates operativos registrados.
                </div>
              ) : (
                <div className="divide-y divide-[#EEF2F6]">
                  {filteredRates.map((r) => (
                    <div
                      key={r.id}
                      className="px-4 py-3.5 flex flex-wrap items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-[#072146]">
                          {r.product}{' '}
                          <span className="font-mono text-[#028484]">
                            · {r.opsRate} {r.opsRateUnit}
                          </span>
                        </div>
                        <div className="text-xs text-[#5A6B7C]">
                          {r.portName}
                          {r.terminalName && r.terminalName !== 'Todas'
                            ? ` · ${r.terminalName}`
                            : ''}
                          {r.purpose && r.purpose !== 'ALL' ? ` · ${r.purpose}` : ''}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => onApplyOpsRate(r)}
                          className="min-h-[38px] inline-flex items-center gap-1 rounded-xl bg-[#EBF4FC] px-3 text-xs font-semibold text-[#004481] hover:bg-[#D8EBF9] cursor-pointer"
                        >
                          <Check className="h-3.5 w-3.5" aria-hidden="true" />
                          Aplicar
                        </button>
                        <button
                          type="button"
                          onClick={() => void onDeleteOpsRate(r.id)}
                          aria-label={`Eliminar rate ${r.product}`}
                          className="h-9 w-9 rounded-lg border border-[#FECACA] text-[#DC2626] flex items-center justify-center hover:bg-[#FEF2F2] cursor-pointer"
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* ==================== SUB-TAB 4: PDF Y BANCOS ==================== */}
        {activeSubTab === 'pdf' && (
          <div className="bg-white rounded-2xl border border-[#E2E8F0] p-4 sm:p-6 shadow-[0_1px_3px_rgba(7,33,70,0.05)] space-y-4">
            <h2 className="text-sm font-bold text-[#072146] pb-2 border-b border-[#EEF2F6]">
              Plantilla Oficial de PDF y Datos Bancarios
            </h2>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-[#475569]">
                  Título del Documento
                </label>
                <input
                  type="text"
                  value={config.pdfSettings.documentTitle}
                  onChange={(e) =>
                    onConfigChange({
                      ...config,
                      pdfSettings: { ...config.pdfSettings, documentTitle: e.target.value },
                    })
                  }
                  className={inputBase}
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-[#475569]">
                  Aviso de Anticipo
                </label>
                <input
                  type="text"
                  value={config.pdfSettings.advanceNotice}
                  onChange={(e) =>
                    onConfigChange({
                      ...config,
                      pdfSettings: { ...config.pdfSettings, advanceNotice: e.target.value },
                    })
                  }
                  className={inputBase}
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-[#475569]">
                  Título Oficina ISS
                </label>
                <input
                  type="text"
                  value={config.pdfSettings.officeTitle}
                  onChange={(e) =>
                    onConfigChange({
                      ...config,
                      pdfSettings: { ...config.pdfSettings, officeTitle: e.target.value },
                    })
                  }
                  className={inputBase}
                />
                <textarea
                  rows={5}
                  value={config.pdfSettings.officeLines.join('\n')}
                  onChange={(e) =>
                    onConfigChange({
                      ...config,
                      pdfSettings: {
                        ...config.pdfSettings,
                        officeLines: e.target.value.split('\n'),
                      },
                    })
                  }
                  className="w-full rounded-xl border border-[#CBD5E1] bg-white p-3 text-xs text-[#072146] focus:border-[#1973B8] focus:outline-none"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-[#475569]">
                  Título Datos Bancarios
                </label>
                <input
                  type="text"
                  value={config.pdfSettings.bankTitle}
                  onChange={(e) =>
                    onConfigChange({
                      ...config,
                      pdfSettings: { ...config.pdfSettings, bankTitle: e.target.value },
                    })
                  }
                  className={inputBase}
                />
                <textarea
                  rows={5}
                  value={config.pdfSettings.bankLines.join('\n')}
                  onChange={(e) =>
                    onConfigChange({
                      ...config,
                      pdfSettings: {
                        ...config.pdfSettings,
                        bankLines: e.target.value.split('\n'),
                      },
                    })
                  }
                  className="w-full rounded-xl border border-[#CBD5E1] bg-white p-3 font-mono text-xs text-[#072146] focus:border-[#1973B8] focus:outline-none"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-[#475569]">
                Nota de Remesa (Remittance Notice)
              </label>
              <textarea
                rows={3}
                value={config.pdfSettings.remittanceNotice}
                onChange={(e) =>
                  onConfigChange({
                    ...config,
                    pdfSettings: { ...config.pdfSettings, remittanceNotice: e.target.value },
                  })
                }
                className="w-full rounded-xl border border-[#CBD5E1] bg-white p-3 text-xs text-[#072146] focus:border-[#1973B8] focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-[#475569]">Disclaimer</label>
              <textarea
                rows={3}
                value={config.pdfSettings.disclaimer}
                onChange={(e) =>
                  onConfigChange({
                    ...config,
                    pdfSettings: { ...config.pdfSettings, disclaimer: e.target.value },
                  })
                }
                className="w-full rounded-xl border border-[#CBD5E1] bg-white p-3 text-xs text-[#072146] focus:border-[#1973B8] focus:outline-none"
              />
            </div>

            <div className="pt-3 border-t border-[#EEF2F6] flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => void onResetDefaults()}
                className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl border border-[#FECACA] bg-white px-4 text-xs font-semibold text-[#DC2626] hover:bg-[#FEF2F2] cursor-pointer"
              >
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
                Restablecer valores originales
              </button>

              <button
                type="button"
                disabled={savingConfig}
                onClick={() => void onSavePersistent()}
                className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl bg-[#1973B8] hover:bg-[#1464A5] px-5 text-xs font-semibold text-white disabled:opacity-60 cursor-pointer"
              >
                <Save className="h-4 w-4" aria-hidden="true" />
                {savingConfig ? 'Guardando...' : 'Guardar plantilla PDF'}
              </button>
            </div>
          </div>
        )}

        {/* ==================== SUB-TAB 5: USUARIOS Y ACCESOS ==================== */}
        {activeSubTab === 'users' && (
          <MobileUsersAccessPanel
            authUser={authUser}
            customUser={customUser}
            brandName={brandName}
            onNotify={onNotify}
          />
        )}
      </div>
    </div>
  );
}
