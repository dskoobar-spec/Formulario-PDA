import { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Plus,
  RotateCcw,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import type {
  PdaConcept,
  PdaCustomField,
  PdaFieldLabels,
  PdaRubroConfig,
  PdaSubItem,
  PdaSubItemCalcMode,
  PdaWorkspaceConfig,
} from '../lib/pdaTypes';

type AdminModalTab = 'rubros' | 'lists' | 'fields' | 'pdf';

interface PdaAdminConfigModalProps {
  open: boolean;
  initialTab?: AdminModalTab;
  config: PdaWorkspaceConfig;
  customFields: PdaCustomField[];
  saving?: boolean;
  onClose: () => void;
  onApply: (nextConfig: PdaWorkspaceConfig, nextCustomFields: PdaCustomField[]) => void;
  onSavePersistent: (nextConfig: PdaWorkspaceConfig, nextCustomFields: PdaCustomField[]) => Promise<void>;
  onResetDefaults: () => Promise<void>;
}

export function PdaAdminConfigModal({
  open,
  initialTab = 'rubros',
  config,
  customFields,
  saving = false,
  onClose,
  onApply,
  onSavePersistent,
  onResetDefaults,
}: PdaAdminConfigModalProps) {
  const [tab, setTab] = useState<AdminModalTab>(initialTab);
  const [draft, setDraft] = useState<PdaWorkspaceConfig>(() => structuredClone(config));
  const [draftCustomFields, setDraftCustomFields] = useState<PdaCustomField[]>(() =>
    structuredClone(customFields)
  );

  // Quick-add inputs for lists
  const [newProduct, setNewProduct] = useState('');
  const [newVesselType, setNewVesselType] = useState('');
  const [newPurpose, setNewPurpose] = useState('');

  if (!open) return null;

  function moveRubro(idx: number, dir: -1 | 1) {
    const target = idx + dir;
    if (target < 0 || target >= draft.rubros.length) return;
    const next = [...draft.rubros];
    [next[idx], next[target]] = [next[target], next[idx]];
    setDraft({ ...draft, rubros: next });
  }

  function addRubro() {
    const id = `rubro_${Date.now().toString(36)}`;
    const nextRubro: PdaRubroConfig = {
      id,
      title: 'Nuevo Rubro',
      subtitle: 'Descripción operativa del rubro',
      pdfHeader: 'Other Charges',
    };
    setDraft({ ...draft, rubros: [...draft.rubros, nextRubro] });
  }

  function removeRubro(id: string) {
    if (draft.rubros.length <= 1) return;
    setDraft({ ...draft, rubros: draft.rubros.filter((r) => r.id !== id) });
  }

  function addCustomField() {
    setDraftCustomFields([
      ...draftCustomFields,
      {
        id: `cf_${Date.now().toString(36)}`,
        label: 'CAMPO EXTRA',
        value: '',
        column: 'left',
        visible: true,
      },
    ]);
  }

  function moveCustomField(idx: number, dir: -1 | 1) {
    const target = idx + dir;
    if (target < 0 || target >= draftCustomFields.length) return;
    const next = [...draftCustomFields];
    [next[idx], next[target]] = [next[target], next[idx]];
    setDraftCustomFields(next);
  }

  const labelKeys: Array<{ key: keyof PdaFieldLabels; desc: string }> = [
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
    { key: 'crewOn', desc: 'Crew: ON' },
    { key: 'crewOff', desc: 'Crew: OFF' },
    { key: 'inspectors', desc: 'Crew: Inspectors' },
    { key: 'technicians', desc: 'Crew: Technicians' },
  ];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Administrador de desplegables y rubros PDA"
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div className="bg-white text-slate-900 rounded-2xl border border-slate-200 w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="px-6 py-4 bg-[#042447] text-white flex items-center justify-between gap-4">
          <div>
            <div className="text-[11px] font-semibold text-[#93C5FD]">Modo Administrador PDA</div>
            <h2 className="text-base font-bold">Editar desplegables, rubros, campos y textos</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar editor"
            className="p-1.5 rounded-lg text-white/75 hover:text-white hover:bg-white/10 cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Tabs */}
        <div className="px-6 pt-3 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center gap-1">
          {(
            [
              { id: 'rubros', label: 'Rubros y Orden' },
              { id: 'lists', label: 'Listas Desplegables' },
              { id: 'fields', label: 'Etiquetas y Campos Extra' },
              { id: 'pdf', label: 'Textos del PDF Oficial' },
            ] as Array<{ id: AdminModalTab; label: string }>
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`px-3.5 py-2 text-xs font-semibold rounded-t-lg border-b-2 transition-colors cursor-pointer ${
                tab === t.id
                  ? 'border-[#1D4ED8] text-[#1D4ED8] bg-white'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {tab === 'rubros' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <p className="text-xs text-slate-600">
                  Reacomode el orden de los rubros, modifique sus títulos/subtítulos o agregue nuevos rubros.
                </p>
                <button
                  type="button"
                  onClick={addRubro}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#EFF6FF] text-[#1D4ED8] border border-[#BFDBFE] hover:bg-[#DBEAFE] cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  Agregar rubro
                </button>
              </div>
              <div className="space-y-3">
                {draft.rubros.map((rubro, idx) => (
                  <div
                    key={rubro.id}
                    className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 grid grid-cols-1 md:grid-cols-[auto_1fr_1fr_1fr_auto] gap-3 items-center"
                  >
                    <div className="flex md:flex-col gap-1">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => moveRubro(idx, -1)}
                        className="p-1 rounded border border-slate-300 bg-white text-slate-700 disabled:opacity-35 hover:bg-slate-100 cursor-pointer"
                        title="Subir"
                      >
                        <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === draft.rubros.length - 1}
                        onClick={() => moveRubro(idx, 1)}
                        className="p-1 rounded border border-slate-300 bg-white text-slate-700 disabled:opacity-35 hover:bg-slate-100 cursor-pointer"
                        title="Bajar"
                      >
                        <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                    <div>
                      <label className="block text-[10px] font-semibold text-slate-500 uppercase mb-1">
                        Título en pantalla
                      </label>
                      <input
                        type="text"
                        value={rubro.title}
                        onChange={(e) => {
                          const next = [...draft.rubros];
                          next[idx] = { ...rubro, title: e.target.value };
                          setDraft({ ...draft, rubros: next });
                        }}
                        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-semibold text-slate-500 uppercase mb-1">
                        Subtítulo descriptivo
                      </label>
                      <input
                        type="text"
                        value={rubro.subtitle}
                        onChange={(e) => {
                          const next = [...draft.rubros];
                          next[idx] = { ...rubro, subtitle: e.target.value };
                          setDraft({ ...draft, rubros: next });
                        }}
                        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-semibold text-slate-500 uppercase mb-1">
                        Encabezado PDF
                      </label>
                      <input
                        type="text"
                        value={rubro.pdfHeader}
                        onChange={(e) => {
                          const next = [...draft.rubros];
                          next[idx] = { ...rubro, pdfHeader: e.target.value };
                          setDraft({ ...draft, rubros: next });
                        }}
                        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                      />
                    </div>
                    <button
                      type="button"
                      disabled={draft.rubros.length <= 1}
                      onClick={() => removeRubro(rubro.id)}
                      className="p-2 rounded-lg border border-slate-200 bg-white text-slate-500 hover:text-rose-600 hover:border-rose-200 disabled:opacity-35 cursor-pointer"
                      title="Eliminar rubro"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === 'lists' && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              {/* Productos */}
              <div className="rounded-xl border border-slate-200 p-4 space-y-3">
                <h3 className="text-xs font-bold text-[#042447] uppercase">Productos (Cargo)</h3>
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={newProduct}
                    onChange={(e) => setNewProduct(e.target.value)}
                    placeholder="Agregar producto..."
                    className="flex-1 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const val = newProduct.trim();
                      if (!val) return;
                      setDraft({ ...draft, products: [...draft.products, val] });
                      setNewProduct('');
                    }}
                    className="px-2.5 py-1.5 rounded-lg bg-[#1D4ED8] text-white text-xs font-semibold cursor-pointer"
                  >
                    +
                  </button>
                </div>
                <div className="space-y-1.5 max-h-72 overflow-y-auto">
                  {draft.products.map((item, idx) => (
                    <div key={`${item}-${idx}`} className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={item}
                        onChange={(e) => {
                          const next = [...draft.products];
                          next[idx] = e.target.value;
                          setDraft({ ...draft, products: next });
                        }}
                        className="flex-1 rounded border border-slate-200 px-2 py-1 text-xs"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setDraft({
                            ...draft,
                            products: draft.products.filter((_, i) => i !== idx),
                          })
                        }
                        className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              {/* Tipos de Buque */}
              <div className="rounded-xl border border-slate-200 p-4 space-y-3">
                <h3 className="text-xs font-bold text-[#042447] uppercase">Tipos de Buque</h3>
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={newVesselType}
                    onChange={(e) => setNewVesselType(e.target.value)}
                    placeholder="Agregar tipo..."
                    className="flex-1 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const val = newVesselType.trim();
                      if (!val) return;
                      setDraft({ ...draft, vesselTypes: [...draft.vesselTypes, val] });
                      setNewVesselType('');
                    }}
                    className="px-2.5 py-1.5 rounded-lg bg-[#1D4ED8] text-white text-xs font-semibold cursor-pointer"
                  >
                    +
                  </button>
                </div>
                <div className="space-y-1.5 max-h-72 overflow-y-auto">
                  {draft.vesselTypes.map((item, idx) => (
                    <div key={`${item}-${idx}`} className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={item}
                        onChange={(e) => {
                          const next = [...draft.vesselTypes];
                          next[idx] = e.target.value;
                          setDraft({ ...draft, vesselTypes: next });
                        }}
                        className="flex-1 rounded border border-slate-200 px-2 py-1 text-xs"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setDraft({
                            ...draft,
                            vesselTypes: draft.vesselTypes.filter((_, i) => i !== idx),
                          })
                        }
                        className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              {/* Propósitos */}
              <div className="rounded-xl border border-slate-200 p-4 space-y-3">
                <h3 className="text-xs font-bold text-[#042447] uppercase">Propósitos</h3>
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={newPurpose}
                    onChange={(e) => setNewPurpose(e.target.value)}
                    placeholder="Agregar propósito..."
                    className="flex-1 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const val = newPurpose.trim();
                      if (!val) return;
                      setDraft({ ...draft, purposes: [...draft.purposes, val] });
                      setNewPurpose('');
                    }}
                    className="px-2.5 py-1.5 rounded-lg bg-[#1D4ED8] text-white text-xs font-semibold cursor-pointer"
                  >
                    +
                  </button>
                </div>
                <div className="space-y-1.5 max-h-72 overflow-y-auto">
                  {draft.purposes.map((item, idx) => (
                    <div key={`${item}-${idx}`} className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={item}
                        onChange={(e) => {
                          const next = [...draft.purposes];
                          next[idx] = e.target.value;
                          setDraft({ ...draft, purposes: next });
                        }}
                        className="flex-1 rounded border border-slate-200 px-2 py-1 text-xs"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setDraft({
                            ...draft,
                            purposes: draft.purposes.filter((_, i) => i !== idx),
                          })
                        }
                        className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {tab === 'fields' && (
            <div className="space-y-6">
              <div>
                <h3 className="text-xs font-bold text-[#042447] uppercase mb-3">
                  Renombrar etiquetas de Datos de la PDA
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                  {labelKeys.map(({ key, desc }) => (
                    <div key={key}>
                      <label className="block text-[10px] font-medium text-slate-500 mb-1">
                        {desc}
                      </label>
                      <input
                        type="text"
                        value={draft.fieldLabels[key]}
                        onChange={(e) =>
                          setDraft({
                            ...draft,
                            fieldLabels: { ...draft.fieldLabels, [key]: e.target.value },
                          })
                        }
                        className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-semibold"
                      />
                    </div>
                  ))}
                </div>
              </div>

              <div className="border-t border-slate-200 pt-5 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-xs font-bold text-[#042447] uppercase">
                      Campos adicionales personalizados
                    </h3>
                    <p className="text-[11px] text-slate-500">
                      Aparecen al final de Datos de la PDA y en la tabla del PDF Oficial.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={addCustomField}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#EFF6FF] text-[#1D4ED8] border border-[#BFDBFE] hover:bg-[#DBEAFE] cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    Agregar campo
                  </button>
                </div>

                {draftCustomFields.length === 0 ? (
                  <p className="text-xs text-slate-500 italic">Sin campos personalizados adicionales.</p>
                ) : (
                  <div className="space-y-2">
                    {draftCustomFields.map((cf, idx) => (
                      <div
                        key={cf.id}
                        className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 p-2.5"
                      >
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => moveCustomField(idx, -1)}
                          className="p-1 rounded border border-slate-300 bg-white disabled:opacity-35 cursor-pointer"
                        >
                          <ArrowUp className="h-3 w-3" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === draftCustomFields.length - 1}
                          onClick={() => moveCustomField(idx, 1)}
                          className="p-1 rounded border border-slate-300 bg-white disabled:opacity-35 cursor-pointer"
                        >
                          <ArrowDown className="h-3 w-3" aria-hidden="true" />
                        </button>
                        <input
                          type="text"
                          value={cf.label}
                          onChange={(e) => {
                            const next = [...draftCustomFields];
                            next[idx] = { ...cf, label: e.target.value };
                            setDraftCustomFields(next);
                          }}
                          placeholder="Etiqueta"
                          className="w-40 rounded border border-slate-300 bg-white px-2 py-1 text-xs font-semibold"
                        />
                        <input
                          type="text"
                          value={cf.value}
                          onChange={(e) => {
                            const next = [...draftCustomFields];
                            next[idx] = { ...cf, value: e.target.value };
                            setDraftCustomFields(next);
                          }}
                          placeholder="Valor por defecto"
                          className="flex-1 min-w-[140px] rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                        />
                        <select
                          value={cf.column}
                          onChange={(e) => {
                            const next = [...draftCustomFields];
                            next[idx] = { ...cf, column: e.target.value as 'left' | 'right' };
                            setDraftCustomFields(next);
                          }}
                          className="rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                        >
                          <option value="left">Columna Izq (PDF)</option>
                          <option value="right">Columna Der (PDF)</option>
                        </select>
                        <button
                          type="button"
                          onClick={() =>
                            setDraftCustomFields(draftCustomFields.filter((x) => x.id !== cf.id))
                          }
                          className="p-1.5 text-slate-400 hover:text-rose-600 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {tab === 'pdf' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Título del documento oficial
                </label>
                <input
                  type="text"
                  value={draft.pdfSettings.documentTitle}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      pdfSettings: { ...draft.pdfSettings, documentTitle: e.target.value },
                    })
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Nota de Port Stay
                </label>
                <input
                  type="text"
                  value={draft.pdfSettings.portStayFootnote}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      pdfSettings: { ...draft.pdfSettings, portStayFootnote: e.target.value },
                    })
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Aviso de anticipo (Agency Charges)
                </label>
                <input
                  type="text"
                  value={draft.pdfSettings.advanceNotice}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      pdfSettings: { ...draft.pdfSettings, advanceNotice: e.target.value },
                    })
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Nota indicativa roja
                </label>
                <input
                  type="text"
                  value={draft.pdfSettings.indicativeNote}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      pdfSettings: { ...draft.pdfSettings, indicativeNote: e.target.value },
                    })
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Título Oficina
                </label>
                <input
                  type="text"
                  value={draft.pdfSettings.officeTitle}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      pdfSettings: { ...draft.pdfSettings, officeTitle: e.target.value },
                    })
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs mb-2"
                />
                <textarea
                  rows={6}
                  value={draft.pdfSettings.officeLines.join('\n')}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      pdfSettings: {
                        ...draft.pdfSettings,
                        officeLines: e.target.value.split('\n'),
                      },
                    })
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Título Datos Bancarios
                </label>
                <input
                  type="text"
                  value={draft.pdfSettings.bankTitle}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      pdfSettings: { ...draft.pdfSettings, bankTitle: e.target.value },
                    })
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs mb-2"
                />
                <textarea
                  rows={6}
                  value={draft.pdfSettings.bankLines.join('\n')}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      pdfSettings: {
                        ...draft.pdfSettings,
                        bankLines: e.target.value.split('\n'),
                      },
                    })
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Instrucción de remesa (rojo)
                </label>
                <textarea
                  rows={2}
                  value={draft.pdfSettings.remittanceNotice}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      pdfSettings: { ...draft.pdfSettings, remittanceNotice: e.target.value },
                    })
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Disclaimer legal
                </label>
                <textarea
                  rows={4}
                  value={draft.pdfSettings.disclaimer}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      pdfSettings: { ...draft.pdfSettings, disclaimer: e.target.value },
                    })
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => void onResetDefaults()}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            Restablecer fábrica
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                onApply(draft, draftCustomFields);
                onClose();
              }}
              className="px-3.5 py-2 text-xs font-semibold rounded-lg border border-slate-300 bg-white text-slate-800 hover:bg-slate-100 cursor-pointer"
            >
              Aplicar solo aquí
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void onSavePersistent(draft, draftCustomFields)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[#1D4ED8] text-white hover:bg-[#1E40AF] disabled:opacity-60 cursor-pointer"
            >
              <Save className="h-3.5 w-3.5" aria-hidden="true" />
              {saving ? 'Guardando...' : 'Guardar para todos los usuarios'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ==================== FOCUSED CONCEPT & SUB-ITEM EDIT MODAL ==================== */

interface ConceptEditModalProps {
  concept: PdaConcept | null;
  rubros: PdaRubroConfig[];
  onClose: () => void;
  onSave: (updated: PdaConcept) => void;
  onDelete?: (conceptId: string) => void;
}

const CALC_MODE_OPTIONS: Array<{ value: PdaSubItemCalcMode; label: string }> = [
  { value: 'per_qty', label: 'Por servicio (Tarifa × Cant.)' },
  { value: 'fixed', label: 'Cuota fija (Tarifa × Cant.)' },
  { value: 'grt_rate', label: 'Por GRT (GRT × Factor × Cant.)' },
  { value: 'loa_hrs', label: 'Atraque (LOA × Factor × Port Stay Hrs)' },
  { value: 'tug_hrs', label: 'Remolcadores (Tarifa × Hrs Remolque × Cant.)' },
  { value: 'crew_on', label: 'Auto Crew ON (ON × Tarifa)' },
  { value: 'crew_off', label: 'Auto Crew OFF (OFF × Tarifa)' },
  { value: 'crew_total', label: 'Auto Crew ON+OFF ((ON+OFF) × Tarifa)' },
  { value: 'inspectors', label: 'Auto Inspectors (Inspectors × Tarifa)' },
  { value: 'technicians', label: 'Auto Technicians (Technicians × Tarifa)' },
  { value: 'agency_extra_days', label: 'Días adicionales (>72 hrs Port Stay)' },
  { value: 'pct_agency', label: '% de Honorarios de Agencia' },
  { value: 'custom_formula', label: 'Fórmula personalizada (GRT, LOA, HRS, ON, OFF...)' },
];

export function PdaConceptEditModal({
  concept,
  rubros,
  onClose,
  onSave,
  onDelete,
}: ConceptEditModalProps) {
  const [draft, setDraft] = useState<PdaConcept | null>(() =>
    concept ? structuredClone(concept) : null
  );

  if (!concept || !draft) return null;

  function addSubItem() {
    if (!draft) return;
    const sub: PdaSubItem = {
      id: `sub_${Date.now().toString(36)}`,
      label: 'Nuevo sub-servicio',
      labelEn: 'New Sub-service',
      unitLabel: 'Por servicio',
      calcMode: 'per_qty',
      rate: 0,
      qty: 1,
    };
    setDraft({ ...draft, mode: 'breakdown', subItems: [...draft.subItems, sub] });
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Editar concepto y sub-servicios PDA"
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div className="bg-white text-slate-900 rounded-2xl border border-slate-200 w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden shadow-2xl">
        <div className="px-5 py-3.5 bg-[#042447] text-white flex items-center justify-between">
          <div>
            <div className="text-[11px] text-[#93C5FD]">Editor de Concepto PDA</div>
            <h3 className="text-sm font-bold">{draft.title || 'Nuevo concepto'}</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-white/75 hover:text-white hover:bg-white/10 cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                Título en pantalla (ES)
              </label>
              <input
                type="text"
                value={draft.title}
                onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                Título en PDF Oficial (EN)
              </label>
              <input
                type="text"
                value={draft.pdfTitle}
                onChange={(e) => setDraft({ ...draft, pdfTitle: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">Código</label>
              <input
                type="text"
                value={draft.code}
                onChange={(e) => setDraft({ ...draft, code: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-mono"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                Proveedor / Autoridad
              </label>
              <input
                type="text"
                value={draft.provider}
                onChange={(e) => setDraft({ ...draft, provider: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">Rubro</label>
              <select
                value={draft.rubroId}
                onChange={(e) => setDraft({ ...draft, rubroId: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
              >
                {rubros.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.title}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Moneda</label>
                <select
                  value={draft.currency}
                  onChange={(e) =>
                    setDraft({ ...draft, currency: e.target.value as 'MXN' | 'USD' })
                  }
                  className="w-full rounded-lg border border-slate-300 px-2 py-1.5 text-xs"
                >
                  <option value="MXN">MXN</option>
                  <option value="USD">USD</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">IVA %</label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={draft.vatPct}
                  onChange={(e) => setDraft({ ...draft, vatPct: Number(e.target.value) || 0 })}
                  className="w-full rounded-lg border border-slate-300 px-2 py-1.5 text-xs font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Modo</label>
                <select
                  value={draft.mode}
                  onChange={(e) =>
                    setDraft({ ...draft, mode: e.target.value as 'breakdown' | 'flat' })
                  }
                  className="w-full rounded-lg border border-slate-300 px-2 py-1.5 text-xs"
                >
                  <option value="breakdown">Desplegable</option>
                  <option value="flat">Tarifa directa</option>
                </select>
              </div>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                Remarks personalizado (dejar vacío para generación automática con fórmulas)
              </label>
              <input
                type="text"
                value={draft.customRemarks || ''}
                onChange={(e) => setDraft({ ...draft, customRemarks: e.target.value })}
                placeholder="Ej. Basis vessel call attendance (72 hrs Port stay)"
                className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
              />
            </div>
          </div>

          {draft.mode === 'flat' ? (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Fórmula de cálculo
                </label>
                <select
                  value={draft.flatCalcMode || 'fixed'}
                  onChange={(e) =>
                    setDraft({ ...draft, flatCalcMode: e.target.value as PdaSubItemCalcMode })
                  }
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                >
                  {CALC_MODE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Tarifa ({draft.currency})
                </label>
                <input
                  type="number"
                  step="any"
                  value={draft.flatRate ?? 0}
                  onChange={(e) => setDraft({ ...draft, flatRate: Number(e.target.value) || 0 })}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Cantidad base
                </label>
                <input
                  type="number"
                  step="any"
                  value={draft.flatQty ?? 1}
                  onChange={(e) => setDraft({ ...draft, flatQty: Number(e.target.value) || 0 })}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-mono"
                />
              </div>
              {draft.flatCalcMode === 'custom_formula' && (
                <div className="sm:col-span-3">
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Expresión libre (Crew: ON, OFF, CREW, INSPECTORS, TECHNICIANS, PERSONAL · Fila: TARIFA, CANT, AGENCY_FEE · Buque: GRT, DWT, LOA, BEAM, QTY, HRS, DAYS, EXTRA_DAYS, TUG_HRS, ROE · Funciones: CEIL, FLOOR, ROUND, MAX, MIN)
                  </label>
                  <input
                    type="text"
                    value={draft.flatCustomFormula || ''}
                    onChange={(e) => setDraft({ ...draft, flatCustomFormula: e.target.value })}
                    placeholder="Ej. TARIFA * ON * CANT o CEIL(ON / 4) * TARIFA"
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-mono"
                  />
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-[#042447]">
                  Sub-servicios incluidos ({draft.subItems.length})
                </span>
                <button
                  type="button"
                  onClick={addSubItem}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-lg bg-[#EFF6FF] text-[#1D4ED8] border border-[#BFDBFE] cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  Agregar valor al desplegable
                </button>
              </div>
              {draft.subItems.map((sub, idx) => (
                <div
                  key={sub.id}
                  className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <input
                      type="text"
                      value={sub.label}
                      onChange={(e) => {
                        const next = [...draft.subItems];
                        next[idx] = { ...sub, label: e.target.value };
                        setDraft({ ...draft, subItems: next });
                      }}
                      placeholder="Nombre (ES)"
                      className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold"
                    />
                    <input
                      type="text"
                      value={sub.labelEn}
                      onChange={(e) => {
                        const next = [...draft.subItems];
                        next[idx] = { ...sub, labelEn: e.target.value };
                        setDraft({ ...draft, subItems: next });
                      }}
                      placeholder="Nombre en Remarks/PDF (EN)"
                      className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                    />
                    <input
                      type="text"
                      value={sub.unitLabel}
                      onChange={(e) => {
                        const next = [...draft.subItems];
                        next[idx] = { ...sub, unitLabel: e.target.value };
                        setDraft({ ...draft, subItems: next });
                      }}
                      placeholder="Etiqueta unidad (ej. Por servicio)"
                      className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-[1fr_110px_80px_auto] gap-2 items-center">
                    <select
                      value={sub.calcMode}
                      onChange={(e) => {
                        const next = [...draft.subItems];
                        next[idx] = {
                          ...sub,
                          calcMode: e.target.value as PdaSubItemCalcMode,
                          manualQtyOverride: false,
                        };
                        setDraft({ ...draft, subItems: next });
                      }}
                      className="rounded border border-slate-300 bg-white px-2 py-1.5 text-xs"
                    >
                      {CALC_MODE_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                    <input
                      type="number"
                      step="any"
                      value={sub.rate}
                      onChange={(e) => {
                        const next = [...draft.subItems];
                        next[idx] = { ...sub, rate: Number(e.target.value) || 0 };
                        setDraft({ ...draft, subItems: next });
                      }}
                      className="rounded border border-slate-300 bg-white px-2 py-1.5 text-xs font-mono"
                      placeholder="Tarifa"
                    />
                    <input
                      type="number"
                      step="any"
                      value={sub.qty}
                      onChange={(e) => {
                        const next = [...draft.subItems];
                        next[idx] = { ...sub, qty: Number(e.target.value) || 0 };
                        setDraft({ ...draft, subItems: next });
                      }}
                      className="rounded border border-slate-300 bg-white px-2 py-1.5 text-xs font-mono"
                      placeholder="Cant."
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setDraft({
                          ...draft,
                          subItems: draft.subItems.filter((s) => s.id !== sub.id),
                        })
                      }
                      className="p-1.5 rounded border border-slate-200 bg-white text-slate-400 hover:text-rose-600 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                  {sub.calcMode === 'custom_formula' && (
                    <input
                      type="text"
                      value={sub.customFormula || ''}
                      onChange={(e) => {
                        const next = [...draft.subItems];
                        next[idx] = { ...sub, customFormula: e.target.value };
                        setDraft({ ...draft, subItems: next });
                      }}
                      placeholder="Fórmula libre (ej. TARIFA * ON * CANT, TARIFA * INSPECTORS * CANT, TARIFA * CEIL(ON / 4))"
                      className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-mono"
                    />
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex items-center justify-between gap-2">
          {onDelete ? (
            <button
              type="button"
              onClick={() => {
                onDelete(draft.id);
                onClose();
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              Eliminar concepto
            </button>
          ) : (
            <span />
          )}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={() => {
                onSave(draft);
                onClose();
              }}
              className="px-4 py-1.5 text-xs font-semibold rounded-lg bg-[#1D4ED8] text-white hover:bg-[#1E40AF] cursor-pointer"
            >
              Guardar concepto
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
