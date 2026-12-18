import { useEffect, useState } from 'react';
import { Plus, Trash2, X } from 'lucide-react';
import {
  createClsClient,
  createPort,
  createSubterminal,
  createSurcharge,
  createTariff,
  createTerminal,
  deleteClsClient,
  deletePort,
  deleteSubterminal,
  deleteTerminal,
  updateTariff,
} from '../lib/api';
import { ALL_SERVICE_DIRECTORY_ITEMS } from '../lib/serviceDirectory';
import {
  evaluateTariffFormula,
  formatCurrency,
  inferFormulaFromUnit,
  validateSurchargeInput,
  validateTariffInput,
} from '../lib/tariffLogic';
import type {
  AccessRole,
  ClsClientRecord,
  CurrencyCode,
  DirectorySummary,
  PortRecord,
  SubterminalRecord,
  SurchargeRecord,
  TariffCategory,
  TariffRecord,
  TerminalRecord,
  VesselFormulaVars,
} from '../lib/types';

export type EditorModalMode = 'tariff' | 'surcharge' | 'hierarchy';

interface TariffEditorModalProps {
  open: boolean;
  mode: EditorModalMode;
  role: AccessRole;
  editingTariff: TariffRecord | null;
  defaultCategory: TariffCategory;
  defaultPortId: string;
  defaultClsId: string;
  defaultChapter?: string;
  defaultCargoService?: string;
  defaultConcept?: string;
  ports: PortRecord[];
  terminals: TerminalRecord[];
  subterminals: SubterminalRecord[];
  clsClients: ClsClientRecord[];
  cargoServices: string[];
  vesselVars: VesselFormulaVars;
  onClose: () => void;
  onTariffSaved: (tariff: TariffRecord, summary: DirectorySummary, isEdit: boolean) => void;
  onSurchargeCreated: (surcharge: SurchargeRecord, summary: DirectorySummary) => void;
  onHierarchyChanged: () => Promise<void>;
}

const FORMULA_PRESETS = [
  { label: 'Cuota fija', expr: 'tarifa' },
  { label: 'TRB × Factor', expr: 'TRB * tarifa' },
  { label: 'LOA × Factor × Hrs', expr: 'LOA * tarifa * horas' },
  { label: 'Tarifa × Hrs × Remolcadores', expr: 'tarifa * horas * remolcadores' },
  { label: 'Tarifa × Días', expr: 'dias * tarifa' },
  { label: 'Tarifa × Personas', expr: 'personas * tarifa' },
  { label: '% sobre CTM', expr: 'montoCTM * (tarifa / 100)' },
];

export function TariffEditorModal({
  open,
  mode,
  role,
  editingTariff,
  defaultCategory,
  defaultPortId,
  defaultClsId,
  defaultChapter,
  defaultCargoService,
  defaultConcept,
  ports,
  terminals,
  subterminals,
  clsClients,
  cargoServices,
  vesselVars,
  onClose,
  onTariffSaved,
  onSurchargeCreated,
  onHierarchyChanged,
}: TariffEditorModalProps) {
  const isAdmin = role === 'admin';
  const isEdit = Boolean(editingTariff && isAdmin);

  // Tariff Form State
  const [tariffCategory, setTariffCategory] = useState<TariffCategory>(defaultCategory);
  const [portId, setPortId] = useState<string>(defaultPortId || 'coatzacoalcos');
  const [terminalId, setTerminalId] = useState<string>('');
  const [subterminalId, setSubterminalId] = useState<string>('');
  const [clsClientId, setClsClientId] = useState<string>(defaultClsId || clsClients[0]?.id || 'cls-direct');
  const [chapter, setChapter] = useState('');
  const [code, setCode] = useState('');
  const [optic, setOptic] = useState('');
  const [description, setDescription] = useState('');
  const [conceptEs, setConceptEs] = useState('');
  const [conceptEn, setConceptEn] = useState('');
  const [cargoService, setCargoService] = useState(cargoServices[0] || 'Gastos Portuarios / Navegación');
  const [unitBase, setUnitBase] = useState('Cuota fija por escala');
  const [formulaExpr, setFormulaExpr] = useState('tarifa');
  const [conditionNote, setConditionNote] = useState('');
  const [currency, setCurrency] = useState<CurrencyCode>('MXN');
  const [rateAmount, setRateAmount] = useState<string>('');
  const [effectiveDate, setEffectiveDate] = useState(new Date().toISOString().slice(0, 10));
  const [operatorRef, setOperatorRef] = useState('');

  // Surcharge Form State
  const [surNameEs, setSurNameEs] = useState('');
  const [surNameEn, setSurNameEn] = useState('');
  const [surType, setSurType] = useState<'percentage' | 'fixed'>('percentage');
  const [surValue, setSurValue] = useState('25');
  const [surCurrency, setSurCurrency] = useState<CurrencyCode>('USD');
  const [surTrigger, setSurTrigger] = useState('');
  const [surScope, setSurScope] = useState<'cls' | 'port' | 'both'>('both');

  // Hierarchy Admin Tabs State
  const [hierarchyTab, setHierarchyTab] = useState<'ports' | 'terminals' | 'subterminals' | 'cls'>('ports');
  const [newPortName, setNewPortName] = useState('');
  const [newPortCode, setNewPortCode] = useState('');
  const [newPortState, setNewPortState] = useState('');
  const [newPortCoast, setNewPortCoast] = useState('Golfo de México');

  const [newTermPortId, setNewTermPortId] = useState('coatzacoalcos');
  const [newTermCode, setNewTermCode] = useState('');
  const [newTermName, setNewTermName] = useState('');
  const [newTermOperator, setNewTermOperator] = useState('');
  const [newTermSpecialty, setNewTermSpecialty] = useState('Multipropósito');

  const [newSubPortId, setNewSubPortId] = useState('coatzacoalcos');
  const [newSubTermId, setNewSubTermId] = useState('');
  const [newSubCode, setNewSubCode] = useState('');
  const [newSubName, setNewSubName] = useState('');
  const [newSubBerth, setNewSubBerth] = useState('');

  const [newClsCode, setNewClsCode] = useState('');
  const [newClsName, setNewClsName] = useState('');
  const [newClsCategory, setNewClsCategory] = useState('Naviera / Liner');
  const [newClsEmail, setNewClsEmail] = useState('');
  const [newClsNotes, setNewClsNotes] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setFeedback(null);

    if (mode === 'tariff') {
      if (editingTariff && isAdmin) {
        setTariffCategory(editingTariff.tariffCategory);
        setPortId(editingTariff.portId ?? '');
        setTerminalId(editingTariff.terminalId ?? '');
        setSubterminalId(editingTariff.subterminalId ?? '');
        setClsClientId(editingTariff.clsClientId ?? clsClients[0]?.id ?? 'cls-direct');
        setChapter(editingTariff.chapter);
        setCode(editingTariff.code ?? '');
        setOptic(editingTariff.optic ?? '');
        setDescription(editingTariff.description ?? '');
        setConceptEs(editingTariff.conceptEs);
        setConceptEn(editingTariff.conceptEn);
        setCargoService(editingTariff.cargoService);
        setUnitBase(editingTariff.unitBase);
        setFormulaExpr(editingTariff.formulaExpr || 'tarifa');
        setConditionNote(editingTariff.conditionNote);
        setCurrency(editingTariff.currency);
        setRateAmount(editingTariff.rateAmount !== null ? String(editingTariff.rateAmount) : '');
        setEffectiveDate(editingTariff.effectiveDate);
        setOperatorRef(editingTariff.operatorRef);
      } else {
        setTariffCategory(defaultCategory);
        setPortId(defaultCategory === 'port' ? (defaultPortId !== 'all' ? defaultPortId : 'coatzacoalcos') : '');
        setTerminalId('');
        setSubterminalId('');
        setClsClientId(defaultClsId !== 'all' ? defaultClsId : clsClients[0]?.id || 'cls-direct');
        setChapter(
          defaultChapter ||
            (defaultCategory === 'cls' ? 'Agenciamiento' : 'Puerto Fijo')
        );
        setCode('');
        setOptic(defaultConcept || '');
        setDescription('');
        setConceptEs(defaultConcept || '');
        setConceptEn(defaultConcept || '');
        setCargoService(
          defaultCargoService ||
            (defaultCategory === 'cls'
              ? 'Agenciamiento (Agency Fee)'
              : 'Gastos Portuarios / Navegación')
        );
        setUnitBase(defaultCategory === 'cls' ? 'Por escala' : 'TRB x Factor');
        setFormulaExpr(defaultCategory === 'cls' ? 'tarifa' : 'TRB * tarifa');
        setConditionNote('');
        setCurrency(defaultCategory === 'cls' ? 'USD' : 'MXN');
        setRateAmount('');
        setEffectiveDate(new Date().toISOString().slice(0, 10));
        setOperatorRef('');
      }
    }
  }, [
    open,
    mode,
    editingTariff,
    isAdmin,
    defaultCategory,
    defaultPortId,
    defaultClsId,
    defaultChapter,
    defaultCargoService,
    defaultConcept,
    clsClients,
  ]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, submitting, onClose]);

  if (!open) return null;

  const selectablePorts = ports.filter((p) => p.id !== 'general');
  const formTerminals = terminals.filter((t) => t.portId === portId);
  const formSubterminals = subterminals.filter((s) => s.terminalId === terminalId);

  const subTabTerminals = terminals.filter((t) => t.portId === newSubPortId);

  const numericRate = rateAmount.trim() === '' ? null : parseFloat(rateAmount);
  const liveFormulaResult =
    numericRate !== null && Number.isFinite(numericRate)
      ? evaluateTariffFormula(formulaExpr, numericRate, vesselVars)
      : null;

  async function handleSaveTariff(e: React.FormEvent) {
    e.preventDefault();
    const payload = {
      tariffCategory,
      portId: tariffCategory === 'port' ? portId || null : portId || null,
      terminalId: tariffCategory === 'port' ? terminalId || null : null,
      subterminalId: tariffCategory === 'port' ? subterminalId || null : null,
      clsClientId: tariffCategory === 'cls' ? clsClientId : null,
      chapter: chapter.trim(),
      code: code.trim(),
      optic: optic.trim(),
      description: description.trim(),
      conceptEs: conceptEs.trim(),
      conceptEn: conceptEn.trim() || conceptEs.trim(),
      cargoService,
      unitBase: unitBase.trim(),
      formulaExpr: (isAdmin ? formulaExpr.trim() : inferFormulaFromUnit(unitBase)) || 'tarifa',
      conditionNote: conditionNote.trim(),
      currency,
      rateAmount: numericRate,
      effectiveDate,
      validUntil: null,
      operatorRef: operatorRef.trim(),
      isPublic: true,
    };

    const errs = validateTariffInput(payload);
    if (errs.length > 0) {
      setError(errs.join(' '));
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      if (isEdit && editingTariff) {
        const res = await updateTariff(editingTariff.id, payload);
        onTariffSaved(res.tariff, res.summary, true);
      } else {
        const res = await createTariff(payload);
        onTariffSaved(res.tariff, res.summary, false);
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al guardar la tarifa.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSaveSurcharge(e: React.FormEvent) {
    e.preventDefault();
    const payload = {
      portId: null,
      terminalId: null,
      clsClientId: null,
      cargoService: 'Gastos Portuarios / Navegación',
      nameEs: surNameEs.trim(),
      nameEn: surNameEn.trim() || surNameEs.trim(),
      surchargeType: surType,
      value: parseFloat(surValue),
      currency: surCurrency,
      triggerCondition: surTrigger.trim(),
      appliesTo: surScope,
    };
    const errs = validateSurchargeInput(payload);
    if (errs.length > 0) {
      setError(errs.join(' '));
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const res = await createSurcharge(payload);
      onSurchargeCreated(res.surcharge, res.summary);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al guardar recargo.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleAddPort(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await createPort({
        name: newPortName,
        code: newPortCode,
        state: newPortState || 'México',
        coast: newPortCoast,
        authority: `ASIPONA ${newPortName}`,
      });
      setNewPortName('');
      setNewPortCode('');
      setNewPortState('');
      await onHierarchyChanged();
      setFeedback('Puerto creado y sincronizado.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al crear puerto.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleAddTerminal(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await createTerminal({
        portId: newTermPortId,
        code: newTermCode,
        name: newTermName,
        operator: newTermOperator || newTermName,
        specialty: newTermSpecialty,
        berths: 2,
        maxDraftM: 12,
        notes: '',
      });
      setNewTermCode('');
      setNewTermName('');
      setNewTermOperator('');
      await onHierarchyChanged();
      setFeedback('Terminal agregada correctamente.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al crear terminal.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleAddSubterminal(e: React.FormEvent) {
    e.preventDefault();
    const targetTermId = newSubTermId || subTabTerminals[0]?.id || '';
    if (!targetTermId) {
      setError('Seleccione una terminal padre primero.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await createSubterminal({
        portId: newSubPortId,
        terminalId: targetTermId,
        code: newSubCode,
        name: newSubName,
        berthPosition: newSubBerth,
        notes: '',
      });
      setNewSubCode('');
      setNewSubName('');
      setNewSubBerth('');
      await onHierarchyChanged();
      setFeedback('Subterminal agregada correctamente.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al crear subterminal.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleAddCls(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await createClsClient({
        code: newClsCode,
        name: newClsName,
        category: newClsCategory,
        contactEmail: newClsEmail,
        billingCurrency: 'USD',
        notes: newClsNotes,
      });
      setNewClsCode('');
      setNewClsName('');
      setNewClsEmail('');
      setNewClsNotes('');
      await onHierarchyChanged();
      setFeedback('Cliente CLS creado (aplicable en todos los puertos).');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al crear cliente CLS.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="editor-modal-heading"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
    >
      <div className="w-full max-w-2xl rounded-2xl border border-white/15 bg-[#0C131D] shadow-2xl overflow-hidden max-h-[92vh] flex flex-col">
        <div className="flex items-center justify-between border-b border-white/10 bg-[#0F1824] px-6 py-4">
          <div>
            <h2 id="editor-modal-heading" className="font-display text-lg font-semibold text-white">
              {mode === 'tariff'
                ? isEdit
                  ? 'Editar Tarifa y Fórmula'
                  : 'Registrar Nueva Tarifa'
                : mode === 'surcharge'
                  ? 'Registrar Recargo Adicional'
                  : 'Catálogo Maestro · Puertos, Terminales, Subterminales y CLS'}
            </h2>
            <p className="text-xs text-[#8FA0B5]">
              {mode === 'tariff' && !isAdmin
                ? 'Modo Usuario Capturista: el registro se guarda en base de datos y sincroniza con Google Sheets.'
                : 'Los cambios se persisten en SQLite y se sincronizan automáticamente con Google Sheets si está conectado.'}
            </p>
          </div>
          <button
            type="button"
            aria-label="Cerrar ventana"
            onClick={onClose}
            className="rounded-lg p-1.5 text-[#8FA0B5] hover:bg-white/5 hover:text-white cursor-pointer"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* MODE 1: TARIFF FORM (User Create + Admin Create/Edit) */}
        {mode === 'tariff' && (
          <form onSubmit={handleSaveTariff} className="overflow-y-auto p-6 space-y-4">
            {/* Category Switch */}
            <div className="grid grid-cols-2 gap-2 rounded-lg border border-white/10 bg-[#070B10] p-1">
              <button
                type="button"
                onClick={() => {
                  setTariffCategory('port');
                  if (!portId) setPortId('coatzacoalcos');
                  setCurrency('MXN');
                }}
                className={`py-2 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                  tariffCategory === 'port'
                    ? 'bg-[#172436] text-[#2DD4BF]'
                    : 'text-[#8FA0B5] hover:text-white'
                }`}
              >
                Gasto Portuario (Por Puerto / Terminal)
              </button>
              <button
                type="button"
                onClick={() => {
                  setTariffCategory('cls');
                  setPortId('');
                  setTerminalId('');
                  setSubterminalId('');
                  setCurrency('USD');
                }}
                className={`py-2 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                  tariffCategory === 'cls'
                    ? 'bg-[#C6A15B] text-[#070B10]'
                    : 'text-[#8FA0B5] hover:text-white'
                }`}
              >
                Tarifa CLS (Agenciamiento y Husbandry)
              </button>
            </div>

            {tariffCategory === 'port' ? (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <label htmlFor="tar-port" className="block text-xs font-semibold text-[#B2C2D4]">
                    Puerto *
                  </label>
                  <select
                    id="tar-port"
                    value={portId}
                    onChange={(e) => {
                      setPortId(e.target.value);
                      setTerminalId('');
                      setSubterminalId('');
                    }}
                    className="w-full rounded-lg border border-white/15 bg-[#070B10] px-3 py-2 text-xs text-white"
                  >
                    {selectablePorts.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                    <option value="general">General (Federal Nacional)</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label htmlFor="tar-term" className="block text-xs font-semibold text-[#B2C2D4]">
                    Terminal
                  </label>
                  <select
                    id="tar-term"
                    value={terminalId}
                    onChange={(e) => {
                      setTerminalId(e.target.value);
                      setSubterminalId('');
                    }}
                    className="w-full rounded-lg border border-white/15 bg-[#070B10] px-3 py-2 text-xs text-white"
                  >
                    <option value="">General del Puerto</option>
                    {formTerminals.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label htmlFor="tar-sub" className="block text-xs font-semibold text-[#B2C2D4]">
                    Subterminal
                  </label>
                  <select
                    id="tar-sub"
                    value={subterminalId}
                    onChange={(e) => setSubterminalId(e.target.value)}
                    disabled={!terminalId}
                    className="w-full rounded-lg border border-white/15 bg-[#070B10] px-3 py-2 text-xs text-white disabled:opacity-50"
                  >
                    <option value="">Toda la terminal</option>
                    {formSubterminals.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label htmlFor="tar-cls" className="block text-xs font-semibold text-[#C6A15B]">
                    Cliente CLS / Directo *
                  </label>
                  <select
                    id="tar-cls"
                    value={clsClientId}
                    onChange={(e) => setClsClientId(e.target.value)}
                    className="w-full rounded-lg border border-[#C6A15B]/40 bg-[#070B10] px-3 py-2 text-xs text-white"
                  >
                    {clsClients.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.isDirect ? 'Atención Directa (Sin CLS)' : `${c.name} (${c.code})`}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <label htmlFor="tar-cls-port" className="block text-xs font-semibold text-[#B2C2D4]">
                    Restricción de Puerto (Opcional)
                  </label>
                  <select
                    id="tar-cls-port"
                    value={portId}
                    onChange={(e) => setPortId(e.target.value)}
                    className="w-full rounded-lg border border-white/15 bg-[#070B10] px-3 py-2 text-xs text-white"
                  >
                    <option value="">Todos los puertos de México</option>
                    {selectablePorts.map((p) => (
                      <option key={p.id} value={p.id}>
                        Solo {p.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label htmlFor="tar-chapter" className="block text-xs font-semibold text-[#B2C2D4]">
                  {tariffCategory === 'cls' &&
                  (cargoService.toLowerCase().includes('crew') ||
                    cargoService.toLowerCase().includes('husband'))
                    ? 'Tipo (Directorio) *'
                    : 'Concepto Principal / Capítulo *'}
                </label>
                <input
                  id="tar-chapter"
                  type="text"
                  required
                  value={chapter}
                  onChange={(e) => setChapter(e.target.value)}
                  placeholder={
                    tariffCategory === 'cls' &&
                    (cargoService.toLowerCase().includes('crew') ||
                      cargoService.toLowerCase().includes('husband'))
                      ? 'Ej. Transporte / Alojamiento / Migración / Suministros'
                      : 'Ej. Muellaje / Pilotaje / Agenciamiento'
                  }
                  className="w-full rounded-lg border border-white/15 bg-[#070B10] px-3 py-2 text-xs text-white"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="tar-service" className="block text-xs font-semibold text-[#B2C2D4]">
                  Servicio
                </label>
                <select
                  id="tar-service"
                  value={cargoService}
                  onChange={(e) => setCargoService(e.target.value)}
                  className="w-full rounded-lg border border-white/15 bg-[#070B10] px-3 py-2 text-xs text-white"
                >
                  {cargoServices.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1">
                <label htmlFor="tar-code" className="block text-xs font-semibold text-[#B2C2D4]">
                  Code
                </label>
                <input
                  id="tar-code"
                  type="text"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  placeholder="Ej. PF-01"
                  className="w-full rounded-lg border border-white/15 bg-[#070B10] px-3 py-2 font-mono text-xs text-white"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="tar-optic" className="block text-xs font-semibold text-[#B2C2D4]">
                  Optic
                </label>
                <input
                  id="tar-optic"
                  type="text"
                  list={tariffCategory === 'cls' ? 'service-directory-concepts' : undefined}
                  value={optic}
                  onChange={(e) => setOptic(e.target.value)}
                  placeholder={tariffCategory === 'cls' ? 'Ej. Agency Fee - Extra Days' : 'Ej. OPT-100'}
                  className="w-full rounded-lg border border-white/15 bg-[#070B10] px-3 py-2 font-mono text-xs text-white"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="tar-desc" className="block text-xs font-semibold text-[#B2C2D4]">
                  Descripción
                </label>
                <input
                  id="tar-desc"
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Descripción del concepto"
                  className="w-full rounded-lg border border-white/15 bg-[#070B10] px-3 py-2 text-xs text-white"
                />
              </div>
            </div>

            {tariffCategory === 'cls' && (
              <datalist id="service-directory-concepts">
                {ALL_SERVICE_DIRECTORY_ITEMS.map((item) => (
                  <option key={item.id} value={item.label} />
                ))}
              </datalist>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label htmlFor="tar-concept-es" className="block text-xs font-semibold text-[#B2C2D4]">
                  Rubro / Rango / Condición (Español) *
                </label>
                <input
                  id="tar-concept-es"
                  type="text"
                  required
                  list={tariffCategory === 'cls' ? 'service-directory-concepts' : undefined}
                  value={conceptEs}
                  onChange={(e) => setConceptEs(e.target.value)}
                  placeholder="Ej. Muellaje Posición 2 · Cuota Ordinaria"
                  className="w-full rounded-lg border border-white/15 bg-[#070B10] px-3 py-2 text-xs text-white"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="tar-concept-en" className="block text-xs font-semibold text-[#B2C2D4]">
                  Description (English)
                </label>
                <input
                  id="tar-concept-en"
                  type="text"
                  value={conceptEn}
                  onChange={(e) => setConceptEn(e.target.value)}
                  placeholder="Optional English label"
                  className="w-full rounded-lg border border-white/15 bg-[#070B10] px-3 py-2 text-xs text-white"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1">
                <label htmlFor="tar-rate" className="block text-xs font-semibold text-[#B2C2D4]">
                  Tarifa ($) · Vacío = Por cotizar
                </label>
                <input
                  id="tar-rate"
                  type="number"
                  step="any"
                  min="0"
                  value={rateAmount}
                  onChange={(e) => setRateAmount(e.target.value)}
                  placeholder="Ej. 2450 o 10.64"
                  className="w-full rounded-lg border border-white/15 bg-[#070B10] px-3 py-2 font-mono text-xs text-white tabular-nums"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="tar-currency" className="block text-xs font-semibold text-[#B2C2D4]">
                  Moneda *
                </label>
                <select
                  id="tar-currency"
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
                  className="w-full rounded-lg border border-white/15 bg-[#070B10] px-3 py-2 text-xs text-white"
                >
                  <option value="MXN">MXN (Pesos)</option>
                  <option value="USD">USD (Dólares)</option>
                </select>
              </div>
              <div className="space-y-1">
                <label htmlFor="tar-unit" className="block text-xs font-semibold text-[#B2C2D4]">
                  Unidad de Medida / Cuota *
                </label>
                <input
                  id="tar-unit"
                  type="text"
                  required
                  value={unitBase}
                  onChange={(e) => {
                    setUnitBase(e.target.value);
                    if (!isEdit) setFormulaExpr(inferFormulaFromUnit(e.target.value));
                  }}
                  placeholder="Ej. LOA x Factor x Hrs Estadia"
                  className="w-full rounded-lg border border-white/15 bg-[#070B10] px-3 py-2 text-xs text-white"
                />
              </div>
            </div>

            {/* Formula Editor — Admin only editable; Users see auto-inferred formula read-only */}
            <div className="rounded-xl border border-white/10 bg-[#070B10] p-3.5 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label htmlFor="tar-formula" className="text-xs font-semibold text-[#C6A15B]">
                  Fórmula de Cálculo {isAdmin ? '(Editable por Administrador)' : '(Automática)'}
                </label>
                {liveFormulaResult !== null && (
                  <span className="font-mono text-xs text-[#2DD4BF] tabular-nums">
                    Prueba buque ref.: {formatCurrency(liveFormulaResult, currency)} {currency}
                  </span>
                )}
              </div>
              <input
                id="tar-formula"
                type="text"
                readOnly={!isAdmin}
                value={formulaExpr}
                onChange={(e) => setFormulaExpr(e.target.value)}
                className="w-full rounded-lg border border-white/15 bg-[#0C131D] px-3 py-2 font-mono text-xs text-white read-only:opacity-75"
              />
              {isAdmin && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {FORMULA_PRESETS.map((p) => (
                    <button
                      key={p.expr}
                      type="button"
                      onClick={() => setFormulaExpr(p.expr)}
                      className="px-2 py-1 text-[11px] rounded border border-white/10 bg-white/5 text-[#B2C2D4] hover:border-[#C6A15B]/50 hover:text-white cursor-pointer"
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              )}
              <div className="text-[11px] text-[#64748B]">
                Variables permitidas: <span className="font-mono text-[#8FA0B5]">tarifa, TRB, LOA, horas, dias, remolcadores, toneladas, personas, cabos, cantidad, montoCTM</span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label htmlFor="tar-cond" className="block text-xs font-semibold text-[#B2C2D4]">
                  Nota / Condición operativa
                </label>
                <input
                  id="tar-cond"
                  type="text"
                  value={conditionNote}
                  onChange={(e) => setConditionNote(e.target.value)}
                  placeholder="Ej. Aplica tarifa nocturna fuera de horario"
                  className="w-full rounded-lg border border-white/15 bg-[#070B10] px-3 py-2 text-xs text-white"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="tar-ref" className="block text-xs font-semibold text-[#B2C2D4]">
                  Referencia / Vigencia
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    id="tar-ref"
                    type="text"
                    value={operatorRef}
                    onChange={(e) => setOperatorRef(e.target.value)}
                    placeholder="Ref."
                    className="w-full rounded-lg border border-white/15 bg-[#070B10] px-2.5 py-2 text-xs text-white"
                  />
                  <input
                    type="date"
                    value={effectiveDate}
                    onChange={(e) => setEffectiveDate(e.target.value)}
                    className="w-full rounded-lg border border-white/15 bg-[#070B10] px-2.5 py-2 text-xs text-white"
                  />
                </div>
              </div>
            </div>

            {error && (
              <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
                {error}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-3 border-t border-white/10">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-medium rounded-lg border border-white/15 text-[#B2C2D4] hover:text-white cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#C6A15B] text-[#070B10] hover:bg-[#D5B26E] disabled:opacity-60 cursor-pointer"
              >
                {submitting ? 'Guardando...' : isEdit ? 'Guardar Cambios' : 'Registrar Tarifa'}
              </button>
            </div>
          </form>
        )}

        {/* MODE 2: SURCHARGE FORM (Admin) */}
        {mode === 'surcharge' && (
          <form onSubmit={handleSaveSurcharge} className="p-6 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="block text-xs font-semibold text-[#B2C2D4]">Nombre (Español) *</label>
                <input
                  type="text"
                  required
                  value={surNameEs}
                  onChange={(e) => setSurNameEs(e.target.value)}
                  placeholder="Ej. Recargo Tiempo Extra Domingo"
                  className="w-full rounded-lg border border-white/15 bg-[#070B10] px-3 py-2 text-xs text-white"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-semibold text-[#B2C2D4]">Name (English)</label>
                <input
                  type="text"
                  value={surNameEn}
                  onChange={(e) => setSurNameEn(e.target.value)}
                  placeholder="Sunday Overtime Surcharge"
                  className="w-full rounded-lg border border-white/15 bg-[#070B10] px-3 py-2 text-xs text-white"
                />
              </div>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1">
                <label className="block text-xs font-semibold text-[#B2C2D4]">Tipo</label>
                <select
                  value={surType}
                  onChange={(e) => setSurType(e.target.value as 'percentage' | 'fixed')}
                  className="w-full rounded-lg border border-white/15 bg-[#070B10] px-3 py-2 text-xs text-white"
                >
                  <option value="percentage">Porcentaje (%)</option>
                  <option value="fixed">Monto Fijo</option>
                </select>
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-semibold text-[#B2C2D4]">Valor *</label>
                <input
                  type="number"
                  step="any"
                  min="0.01"
                  required
                  value={surValue}
                  onChange={(e) => setSurValue(e.target.value)}
                  className="w-full rounded-lg border border-white/15 bg-[#070B10] px-3 py-2 font-mono text-xs text-white"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-semibold text-[#B2C2D4]">Moneda / Aplica</label>
                <select
                  value={surScope}
                  onChange={(e) => setSurScope(e.target.value as 'cls' | 'port' | 'both')}
                  className="w-full rounded-lg border border-white/15 bg-[#070B10] px-3 py-2 text-xs text-white"
                >
                  <option value="both">Total General</option>
                  <option value="port">Solo Portuario</option>
                  <option value="cls">Solo CLS</option>
                </select>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2 space-y-1">
                <label className="block text-xs font-semibold text-[#B2C2D4]">Condición *</label>
                <input
                  type="text"
                  required
                  value={surTrigger}
                  onChange={(e) => setSurTrigger(e.target.value)}
                  placeholder="Ej. Operaciones entre 18:00 y 08:00 hrs"
                  className="w-full rounded-lg border border-white/15 bg-[#070B10] px-3 py-2 text-xs text-white"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-semibold text-[#B2C2D4]">Moneda</label>
                <select
                  value={surCurrency}
                  onChange={(e) => setSurCurrency(e.target.value as CurrencyCode)}
                  className="w-full rounded-lg border border-white/15 bg-[#070B10] px-3 py-2 text-xs text-white"
                >
                  <option value="USD">USD</option>
                  <option value="MXN">MXN</option>
                </select>
              </div>
            </div>
            {error && (
              <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
                {error}
              </div>
            )}
            <div className="flex justify-end gap-2 pt-2 border-t border-white/10">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs rounded-lg border border-white/15 text-[#B2C2D4] cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#C6A15B] text-[#070B10] cursor-pointer"
              >
                Guardar Recargo
              </button>
            </div>
          </form>
        )}

        {/* MODE 3: HIERARCHY CATALOG (Admin: Ports, Terminals, Subterminals, CLS Clients) */}
        {mode === 'hierarchy' && (
          <div className="overflow-y-auto p-6 space-y-5">
            <div className="flex flex-wrap gap-1.5 rounded-lg border border-white/10 bg-[#070B10] p-1">
              {[
                { id: 'ports', label: `Puertos (${selectablePorts.length})` },
                { id: 'terminals', label: `Terminales (${terminals.length})` },
                { id: 'subterminals', label: `Subterminales (${subterminals.length})` },
                { id: 'cls', label: `Clientes CLS (${clsClients.length})` },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    setHierarchyTab(t.id as typeof hierarchyTab);
                    setError(null);
                    setFeedback(null);
                  }}
                  className={`flex-1 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                    hierarchyTab === t.id
                      ? 'bg-[#C6A15B] text-[#070B10]'
                      : 'text-[#8FA0B5] hover:text-white'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {feedback && (
              <div className="rounded-lg border border-[#2DD4BF]/40 bg-[#2DD4BF]/10 px-3 py-2 text-xs text-[#2DD4BF]">
                {feedback}
              </div>
            )}
            {error && (
              <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
                {error}
              </div>
            )}

            {/* Tab: Ports */}
            {hierarchyTab === 'ports' && (
              <div className="space-y-4">
                <form onSubmit={handleAddPort} className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                  <input
                    required
                    placeholder="Nombre puerto"
                    value={newPortName}
                    onChange={(e) => setNewPortName(e.target.value)}
                    className="rounded-lg border border-white/15 bg-[#070B10] px-3 py-2 text-xs text-white"
                  />
                  <input
                    required
                    placeholder="UN/LOCODE (MX...)"
                    value={newPortCode}
                    onChange={(e) => setNewPortCode(e.target.value)}
                    className="rounded-lg border border-white/15 bg-[#070B10] px-3 py-2 font-mono text-xs text-white"
                  />
                  <input
                    placeholder="Estado"
                    value={newPortState}
                    onChange={(e) => setNewPortState(e.target.value)}
                    className="rounded-lg border border-white/15 bg-[#070B10] px-3 py-2 text-xs text-white"
                  />
                  <button
                    type="submit"
                    disabled={submitting}
                    className="inline-flex items-center justify-center gap-1 rounded-lg bg-[#C6A15B] px-3 py-2 text-xs font-semibold text-[#070B10] cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    Agregar Puerto
                  </button>
                </form>
                <div className="max-h-56 overflow-y-auto divide-y divide-white/10 rounded-xl border border-white/10 bg-[#070B10]">
                  {selectablePorts.map((p) => (
                    <div key={p.id} className="flex items-center justify-between px-4 py-2 text-xs">
                      <div>
                        <span className="font-semibold text-white">{p.name}</span>
                        <span className="ml-2 font-mono text-[#8FA0B5]">{p.code}</span>
                      </div>
                      <button
                        type="button"
                        aria-label={`Eliminar puerto ${p.name}`}
                        onClick={async () => {
                          await deletePort(p.id);
                          await onHierarchyChanged();
                        }}
                        className="p-1 text-[#8FA0B5] hover:text-rose-400 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Tab: Terminals */}
            {hierarchyTab === 'terminals' && (
              <div className="space-y-4">
                <form onSubmit={handleAddTerminal} className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <select
                    value={newTermPortId}
                    onChange={(e) => setNewTermPortId(e.target.value)}
                    className="rounded-lg border border-white/15 bg-[#070B10] px-3 py-2 text-xs text-white"
                  >
                    {selectablePorts.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                  <input
                    required
                    placeholder="Código (ej. T4)"
                    value={newTermCode}
                    onChange={(e) => setNewTermCode(e.target.value)}
                    className="rounded-lg border border-white/15 bg-[#070B10] px-3 py-2 font-mono text-xs text-white"
                  />
                  <input
                    required
                    placeholder="Nombre de la terminal"
                    value={newTermName}
                    onChange={(e) => setNewTermName(e.target.value)}
                    className="rounded-lg border border-white/15 bg-[#070B10] px-3 py-2 text-xs text-white"
                  />
                  <input
                    placeholder="Operador portuario"
                    value={newTermOperator}
                    onChange={(e) => setNewTermOperator(e.target.value)}
                    className="rounded-lg border border-white/15 bg-[#070B10] px-3 py-2 text-xs text-white"
                  />
                  <input
                    placeholder="Especialidad"
                    value={newTermSpecialty}
                    onChange={(e) => setNewTermSpecialty(e.target.value)}
                    className="rounded-lg border border-white/15 bg-[#070B10] px-3 py-2 text-xs text-white"
                  />
                  <button
                    type="submit"
                    disabled={submitting}
                    className="inline-flex items-center justify-center gap-1 rounded-lg bg-[#C6A15B] px-3 py-2 text-xs font-semibold text-[#070B10] cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    Agregar Terminal
                  </button>
                </form>
                <div className="max-h-52 overflow-y-auto divide-y divide-white/10 rounded-xl border border-white/10 bg-[#070B10]">
                  {terminals.map((t) => (
                    <div key={t.id} className="flex items-center justify-between px-4 py-2 text-xs">
                      <div>
                        <span className="font-semibold text-white">{t.name}</span>
                        <span className="ml-2 text-[#8FA0B5]">({t.portId})</span>
                      </div>
                      <button
                        type="button"
                        aria-label={`Eliminar terminal ${t.name}`}
                        onClick={async () => {
                          await deleteTerminal(t.id);
                          await onHierarchyChanged();
                        }}
                        className="p-1 text-[#8FA0B5] hover:text-rose-400 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Tab: Subterminals */}
            {hierarchyTab === 'subterminals' && (
              <div className="space-y-4">
                <form onSubmit={handleAddSubterminal} className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <select
                    value={newSubPortId}
                    onChange={(e) => {
                      setNewSubPortId(e.target.value);
                      setNewSubTermId('');
                    }}
                    className="rounded-lg border border-white/15 bg-[#070B10] px-3 py-2 text-xs text-white"
                  >
                    {selectablePorts.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                  <select
                    value={newSubTermId || subTabTerminals[0]?.id || ''}
                    onChange={(e) => setNewSubTermId(e.target.value)}
                    className="rounded-lg border border-white/15 bg-[#070B10] px-3 py-2 text-xs text-white"
                  >
                    {subTabTerminals.length === 0 ? (
                      <option value="">Sin terminales en este puerto</option>
                    ) : (
                      subTabTerminals.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name}
                        </option>
                      ))
                    )}
                  </select>
                  <input
                    required
                    placeholder="Código subterminal (ej. MUE-2)"
                    value={newSubCode}
                    onChange={(e) => setNewSubCode(e.target.value)}
                    className="rounded-lg border border-white/15 bg-[#070B10] px-3 py-2 font-mono text-xs text-white"
                  />
                  <input
                    required
                    placeholder="Nombre subterminal (ej. Muelle 2 Norte)"
                    value={newSubName}
                    onChange={(e) => setNewSubName(e.target.value)}
                    className="rounded-lg border border-white/15 bg-[#070B10] px-3 py-2 text-xs text-white"
                  />
                  <input
                    placeholder="Posición de atraque"
                    value={newSubBerth}
                    onChange={(e) => setNewSubBerth(e.target.value)}
                    className="rounded-lg border border-white/15 bg-[#070B10] px-3 py-2 text-xs text-white"
                  />
                  <button
                    type="submit"
                    disabled={submitting}
                    className="inline-flex items-center justify-center gap-1 rounded-lg bg-[#C6A15B] px-3 py-2 text-xs font-semibold text-[#070B10] cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    Agregar Subterminal
                  </button>
                </form>
                <div className="max-h-52 overflow-y-auto divide-y divide-white/10 rounded-xl border border-white/10 bg-[#070B10]">
                  {subterminals.map((s) => (
                    <div key={s.id} className="flex items-center justify-between px-4 py-2 text-xs">
                      <div>
                        <span className="font-semibold text-white">{s.name}</span>
                        <span className="ml-2 font-mono text-[#2DD4BF]">{s.code}</span>
                        {s.berthPosition && (
                          <span className="ml-2 text-[#8FA0B5]">· {s.berthPosition}</span>
                        )}
                      </div>
                      <button
                        type="button"
                        aria-label={`Eliminar subterminal ${s.name}`}
                        onClick={async () => {
                          await deleteSubterminal(s.id);
                          await onHierarchyChanged();
                        }}
                        className="p-1 text-[#8FA0B5] hover:text-rose-400 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Tab: CLS Clients */}
            {hierarchyTab === 'cls' && (
              <div className="space-y-4">
                <form onSubmit={handleAddCls} className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <input
                    required
                    placeholder="Código CLS (ej. HAPAG)"
                    value={newClsCode}
                    onChange={(e) => setNewClsCode(e.target.value)}
                    className="rounded-lg border border-white/15 bg-[#070B10] px-3 py-2 font-mono text-xs text-white"
                  />
                  <input
                    required
                    placeholder="Nombre del CLS"
                    value={newClsName}
                    onChange={(e) => setNewClsName(e.target.value)}
                    className="rounded-lg border border-white/15 bg-[#070B10] px-3 py-2 text-xs text-white"
                  />
                  <input
                    placeholder="Categoría (Naviera / Trader / Hub)"
                    value={newClsCategory}
                    onChange={(e) => setNewClsCategory(e.target.value)}
                    className="rounded-lg border border-white/15 bg-[#070B10] px-3 py-2 text-xs text-white"
                  />
                  <input
                    placeholder="Correo comercial"
                    value={newClsEmail}
                    onChange={(e) => setNewClsEmail(e.target.value)}
                    className="rounded-lg border border-white/15 bg-[#070B10] px-3 py-2 text-xs text-white"
                  />
                  <input
                    placeholder="Notas del convenio CLS"
                    value={newClsNotes}
                    onChange={(e) => setNewClsNotes(e.target.value)}
                    className="rounded-lg border border-white/15 bg-[#070B10] px-3 py-2 text-xs text-white"
                  />
                  <button
                    type="submit"
                    disabled={submitting}
                    className="inline-flex items-center justify-center gap-1 rounded-lg bg-[#C6A15B] px-3 py-2 text-xs font-semibold text-[#070B10] cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    Agregar Cliente CLS
                  </button>
                </form>
                <div className="max-h-52 overflow-y-auto divide-y divide-white/10 rounded-xl border border-white/10 bg-[#070B10]">
                  {clsClients.map((c) => (
                    <div key={c.id} className="flex items-center justify-between px-4 py-2 text-xs">
                      <div>
                        <span className="font-semibold text-white">{c.name}</span>
                        <span className="ml-2 font-mono text-[#C6A15B]">{c.code}</span>
                        <span className="ml-2 text-[#8FA0B5]">· {c.category}</span>
                      </div>
                      {!c.isDirect && (
                        <button
                          type="button"
                          aria-label={`Eliminar CLS ${c.name}`}
                          onClick={async () => {
                            await deleteClsClient(c.id);
                            await onHierarchyChanged();
                          }}
                          className="p-1 text-[#8FA0B5] hover:text-rose-400 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
