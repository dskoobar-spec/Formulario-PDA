import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Calculator,
  ChevronDown,
  ChevronRight,
  Download,
  FolderOpen,
  FunctionSquare,
  Gauge,
  Handshake,
  HardDriveUpload,
  History,
  Link2,
  Minus,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  deletePdaOpsRate,
  deletePdaRecord,
  resetPdaConfig,
  savePdaConfig,
  savePdaDriveFolder,
  savePdaRecord,
  updatePdaRecordLinks,
  updatePortalSettings,
  upsertPdaOpsRate,
} from '../lib/api';
import {
  createMasterTariffAndPdaWorkbook,
  syncPdaAndRatesToMasterSheet,
  uploadPdfToGoogleDriveFolder,
} from '../lib/googleSheetsClient';
import {
  applyLiveTariffsToConcepts,
  buildOfficialPdaFilename,
  calculatePda,
  createDefaultPdaFormData,
  createDefaultPdaWorkspaceConfig,
  createPdaConceptFromTariff,
  createPdaSubItemFromTariff,
  findBestOpsRate,
  formulaUsesCrewVars,
  getCalcModeShortLabel,
  resolveHarborMasterScheduleTariffs,
} from '../lib/pdaEngine';
import { generateOfficialPdaPdfBlob } from '../lib/pdaPdfExporter';
import type {
  PdaConcept,
  PdaCustomField,
  PdaFormData,
  PdaOpsRateRecord,
  PdaSavedRecord,
  PdaScheduleType,
  PdaSubItem,
  PdaWorkspaceConfig,
} from '../lib/pdaTypes';
import type {
  AccessRole,
  ClsClientRecord,
  PortRecord,
  PortalSettings,
  TariffRecord,
  TerminalRecord,
} from '../lib/types';
import { PdaAdminConfigModal, PdaConceptEditModal } from './PdaAdminConfigModal';
import {
  PdaFormulaBuilderModal,
  type PdaFormulaBuilderTarget,
} from './PdaFormulaBuilderModal';
import { PdaOfficialPdfModal } from './PdaOfficialPdfModal';
import { PdaOpsRatesModal } from './PdaOpsRatesModal';
import { PdaSaveDriveModal } from './PdaSaveDriveModal';
import { classifyDedicatedService } from './ServiceTariffsTab';

interface PdaCalculatorTabProps {
  role: AccessRole;
  ports: PortRecord[];
  terminals: TerminalRecord[];
  clsClients: ClsClientRecord[];
  allTariffs: TariffRecord[];
  settings: PortalSettings;
  defaultRoe: number;
  pdaConfig: PdaWorkspaceConfig | null;
  savedRecords: PdaSavedRecord[];
  opsRates: PdaOpsRateRecord[];
  recordToLoad: PdaSavedRecord | null;
  onRecordLoaded: () => void;
  onPdaConfigChanged: (cfg: PdaWorkspaceConfig) => void;
  onPdaRecordAdded: (rec: PdaSavedRecord) => void;
  onPdaRecordUpdated: (rec: PdaSavedRecord) => void;
  onPdaRecordDeleted: (id: string) => void;
  onOpsRateUpserted: (rate: PdaOpsRateRecord) => void;
  onOpsRateDeleted: (id: string) => void;
  onMasterSheetUrlSaved: (updated: PortalSettings) => void;
  onOpenPdaControl: () => void;
  onNotify: (msg: string) => void;
}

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

export function PdaCalculatorTab({
  role,
  ports,
  terminals,
  clsClients,
  allTariffs,
  settings,
  defaultRoe,
  pdaConfig,
  savedRecords,
  opsRates,
  recordToLoad,
  onRecordLoaded,
  onPdaConfigChanged,
  onPdaRecordAdded,
  onPdaRecordUpdated,
  onPdaRecordDeleted,
  onOpsRateUpserted,
  onOpsRateDeleted,
  onMasterSheetUrlSaved,
  onOpenPdaControl,
  onNotify,
}: PdaCalculatorTabProps) {
  const isAdmin = role === 'admin';
  const selectablePorts = useMemo(() => ports.filter((p) => p.id !== 'general'), [ports]);
  const defaultPortId = useMemo(
    () =>
      selectablePorts.find((p) => p.id === 'coatzacoalcos')?.id ||
      selectablePorts[0]?.id ||
      'coatzacoalcos',
    [selectablePorts]
  );

  // Core workspace config (editable & persisted by Admin; merged with remote pdaConfig)
  const [config, setConfig] = useState<PdaWorkspaceConfig>(
    () => pdaConfig || createDefaultPdaWorkspaceConfig()
  );
  const [form, setForm] = useState<PdaFormData>(() =>
    createDefaultPdaFormData(defaultRoe || 19.5, defaultPortId)
  );
  const [concepts, setConcepts] = useState<PdaConcept[]>(() =>
    applyLiveTariffsToConcepts(
      (pdaConfig || createDefaultPdaWorkspaceConfig()).defaultConcepts,
      allTariffs,
      createDefaultPdaFormData(defaultRoe || 19.5, defaultPortId),
      ports,
      terminals
    )
  );

  const [expandedConceptIds, setExpandedConceptIds] = useState<Record<string, boolean>>({
    'pda-harbor-master': true,
  });
  const [expandedRubroIds, setExpandedRubroIds] = useState<Record<string, boolean>>({});
  const [sidebarMode, setSidebarMode] = useState<'basic' | 'crew'>('basic');
  const [adminDirty, setAdminDirty] = useState(false);

  // Track auto-loaded product record so user sees clearly what was recalled
  const [autoLoadedRecord, setAutoLoadedRecord] = useState<PdaSavedRecord | null>(null);
  const lastAppliedConfigAt = useRef<string | undefined>(pdaConfig?.updatedAt);

  // Modals & busy states
  const [pdfModalOpen, setPdfModalOpen] = useState(false);
  const [saveDriveModalOpen, setSaveDriveModalOpen] = useState(false);
  const [opsRatesModalOpen, setOpsRatesModalOpen] = useState(false);
  const [adminModalOpen, setAdminModalOpen] = useState(false);
  const [editingConcept, setEditingConcept] = useState<PdaConcept | null>(null);
  const [formulaBuilderTarget, setFormulaBuilderTarget] =
    useState<PdaFormulaBuilderTarget | null>(null);
  const [tariffPickerTarget, setTariffPickerTarget] = useState<{
    rubroId: string;
    conceptId?: string;
  } | null>(null);
  const [tariffPickerQuery, setTariffPickerQuery] = useState('');
  const [savingSheet, setSavingSheet] = useState(false);
  const [savingConfig, setSavingConfig] = useState(false);
  const [savingOpsRate, setSavingOpsRate] = useState(false);

  const formRef = useRef(form);
  formRef.current = form;
  const autoLoadedRef = useRef(autoLoadedRecord);
  autoLoadedRef.current = autoLoadedRecord;
  const isFirstTariffsMount = useRef(true);

  // Sync live Tarifario edits automatically into PDA whenever allTariffs changes (unless viewing an archived snapshot)
  useEffect(() => {
    if (isFirstTariffsMount.current) {
      isFirstTariffsMount.current = false;
      if (allTariffs.length === 0) return;
    }
    if (autoLoadedRef.current) return;
    setConcepts((prev) =>
      applyLiveTariffsToConcepts(prev, allTariffs, formRef.current, ports, terminals)
    );
  }, [allTariffs, ports, terminals]);

  // Sync incoming remote config from App if it loaded after initial mount
  useEffect(() => {
    if (!pdaConfig) return;
    if (pdaConfig.updatedAt && pdaConfig.updatedAt === lastAppliedConfigAt.current) return;
    lastAppliedConfigAt.current = pdaConfig.updatedAt;
    setConfig((prev) => ({ ...createDefaultPdaWorkspaceConfig(), ...prev, ...pdaConfig }));
    if (Array.isArray(pdaConfig.defaultConcepts) && pdaConfig.defaultConcepts.length > 0 && !autoLoadedRecord) {
      setConcepts(
        applyLiveTariffsToConcepts(pdaConfig.defaultConcepts, allTariffs, form, ports, terminals)
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pdaConfig]);

  // Load a specific record triggered from "Control de PDA" ("Reutilizar")
  useEffect(() => {
    if (!recordToLoad) return;
    if (recordToLoad.formData) {
      setForm({
        ...createDefaultPdaFormData(defaultRoe || 19.5, defaultPortId),
        ...recordToLoad.formData,
        visibility: {
          ...createDefaultPdaFormData(defaultRoe || 19.5, defaultPortId).visibility,
          ...(recordToLoad.formData.visibility || {}),
        },
        customFields: Array.isArray(recordToLoad.formData.customFields)
          ? recordToLoad.formData.customFields
          : [],
      });
    }
    if (Array.isArray(recordToLoad.concepts) && recordToLoad.concepts.length > 0) {
      setConcepts(recordToLoad.concepts);
    }
    setAutoLoadedRecord(recordToLoad);
    onRecordLoaded();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recordToLoad]);

  // Map of normalized product name -> most recently saved PDA record (records are sorted newest-first)
  const latestRecordByProduct = useMemo(() => {
    const map = new Map<string, PdaSavedRecord>();
    for (const rec of savedRecords) {
      const key = normProduct(rec.product || rec.formData?.product || '');
      if (key && !map.has(key)) {
        map.set(key, rec);
      }
    }
    return map;
  }, [savedRecords]);

  // Combined product list (config products + saved PDAs + saved Product x Port rates)
  const allProductOptions = useMemo(() => {
    const seen = new Set<string>();
    const list: string[] = [];
    for (const r of opsRates) {
      const p = (r.product || '').trim();
      const k = normProduct(p);
      if (k && !seen.has(k)) {
        seen.add(k);
        list.push(p);
      }
    }
    for (const rec of savedRecords) {
      const p = (rec.product || '').trim();
      const k = normProduct(p);
      if (k && !seen.has(k)) {
        seen.add(k);
        list.push(p);
      }
    }
    for (const p of config.products) {
      const k = normProduct(p);
      if (k && !seen.has(k)) {
        seen.add(k);
        list.push(p);
      }
    }
    return list;
  }, [config.products, savedRecords, opsRates]);

  // Saved operational cargo rate matching current Port + Terminal + Product + Purpose
  const matchedOpsRate = useMemo(
    () =>
      findBestOpsRate(opsRates, {
        portId: form.portId,
        terminalId: form.terminalId,
        product: form.product,
        purpose: form.purpose,
      }),
    [opsRates, form.portId, form.terminalId, form.product, form.purpose]
  );

  const scopedTerminals = useMemo(
    () => terminals.filter((t) => t.portId === form.portId),
    [terminals, form.portId]
  );

  const activePort = useMemo(
    () => selectablePorts.find((p) => p.id === form.portId) || selectablePorts[0],
    [selectablePorts, form.portId]
  );

  const activeTerminal = useMemo(
    () => scopedTerminals.find((t) => t.id === form.terminalId) || null,
    [scopedTerminals, form.terminalId]
  );

  const calc = useMemo(
    () => calculatePda(form, concepts, config.rubros),
    [form, concepts, config.rubros]
  );

  const officialFilename = useMemo(
    () => buildOfficialPdaFilename(form, activePort?.code || 'MX'),
    [form, activePort?.code]
  );

  const crewTotalCount =
    (form.crewOn || 0) + (form.crewOff || 0) + (form.inspectors || 0) + (form.technicians || 0);

  const baseAgencyFeeUsd = useMemo(() => {
    const agencyFeeConcept = concepts.find(
      (c) => c.id === 'pda-agency-fee' || (c.rubroId === 'agency' && c.flatCalcMode === 'fixed')
    );
    if (!agencyFeeConcept) return 3500;
    return agencyFeeConcept.mode === 'flat'
      ? (agencyFeeConcept.flatRate ?? 3500) * (agencyFeeConcept.flatQty ?? 1)
      : agencyFeeConcept.subItems.reduce((acc, s) => acc + s.rate * s.qty, 0);
  }, [concepts]);

  const realClsClients = useMemo(
    () => clsClients.filter((cl) => !cl.isDirect && cl.id !== 'cls-direct'),
    [clsClients]
  );

  const clsTariffCountById = useMemo(() => {
    const map = new Map<string, number>();
    for (const t of allTariffs) {
      if (t.tariffCategory === 'cls' && t.clsClientId && t.rateAmount !== null && t.rateAmount > 0) {
        map.set(t.clsClientId, (map.get(t.clsClientId) ?? 0) + 1);
      }
    }
    return map;
  }, [allTariffs]);

  const activeClsClient = useMemo(
    () =>
      form.clsClientId && form.clsClientId !== 'cls-direct'
        ? realClsClients.find((cl) => cl.id === form.clsClientId) || null
        : null,
    [form.clsClientId, realClsClients]
  );

  const activeClsTariffs = useMemo(
    () =>
      activeClsClient
        ? allTariffs.filter(
            (t) =>
              t.tariffCategory === 'cls' &&
              t.clsClientId === activeClsClient.id &&
              t.rateAmount !== null &&
              t.rateAmount > 0
          )
        : [],
    [activeClsClient, allTariffs]
  );

  function handleSelectClsInPda(nextId: string) {
    const clsObj = realClsClients.find((cl) => cl.id === nextId);
    const wasClsNameOrDefault =
      !form.principal ||
      form.principal === 'TO BE ADVISED' ||
      realClsClients.some(
        (cl) => cl.name.toLowerCase() === form.principal.trim().toLowerCase()
      );
    setAutoLoadedRecord(null);
    updateForm(
      {
        clsClientId: nextId,
        principal:
          nextId !== 'cls-direct' && clsObj && wasClsNameOrDefault
            ? clsObj.name
            : nextId === 'cls-direct' && wasClsNameOrDefault
              ? 'TO BE ADVISED'
              : form.principal,
      },
      true
    );
    const appliedCount = clsTariffCountById.get(nextId) ?? 0;
    onNotify(
      nextId === 'cls-direct'
        ? 'Tarifas restablecidas a Agenciamiento Directo.'
        : `Acuerdo CLS "${clsObj?.name || nextId}" aplicado automáticamente (${appliedCount} tarifa${appliedCount === 1 ? '' : 's'}).`
    );
  }

  function syncTariffsFromDatabase(nextForm: PdaFormData) {
    setConcepts((prev) =>
      applyLiveTariffsToConcepts(prev, allTariffs, nextForm, ports, terminals)
    );
  }

  function applySavedRecordToWorkspace(rec: PdaSavedRecord, reason?: string) {
    const base = createDefaultPdaFormData(defaultRoe || 19.5, defaultPortId);
    const mergedForm: PdaFormData = {
      ...base,
      ...(rec.formData || {}),
      product: rec.formData?.product || rec.product || base.product,
      visibility: {
        ...base.visibility,
        ...(rec.formData?.visibility || {}),
      },
      enabledRubros: {
        ...(base.enabledRubros || {}),
        ...(rec.formData?.enabledRubros || {}),
      },
      customFields: Array.isArray(rec.formData?.customFields)
        ? rec.formData.customFields
        : [],
    };
    setForm(mergedForm);
    if (Array.isArray(rec.concepts) && rec.concepts.length > 0) {
      setConcepts(rec.concepts);
    }
    setAutoLoadedRecord(rec);
    if (reason) onNotify(reason);
  }

  /**
   * Handles selecting or typing a product in PRODUCTO (CARGO).
   * 1) If a previously saved PDA exists for that product, auto-loads the most recent PDA for reuse.
   * 2) Otherwise, if a saved operational rate exists for (Current Port + Product), auto-applies
   *    that rate and recalculates Port Stay & stay-dependent costs automatically!
   */
  function handleProductChange(nextProductValue: string) {
    const key = normProduct(nextProductValue);
    const matched = key ? latestRecordByProduct.get(key) : undefined;
    if (matched && matched.id !== autoLoadedRecord?.id) {
      applySavedRecordToWorkspace(
        matched,
        `Cargada automáticamente última PDA de ${matched.product} (${matched.vesselName} · ${matched.portName}).`
      );
      return;
    }

    const rateMatch = key
      ? findBestOpsRate(opsRates, {
          portId: form.portId,
          terminalId: form.terminalId,
          product: nextProductValue,
          purpose: form.purpose,
        })
      : null;

    if (rateMatch) {
      const r = rateMatch.record;
      setForm((prev) => {
        const nextStay =
          prev.quantity > 0 && r.opsRate > 0
            ? Math.ceil(prev.quantity / r.opsRate)
            : prev.portStayHours;
        return {
          ...prev,
          product: nextProductValue,
          opsRate: r.opsRate,
          opsRateUnit: r.opsRateUnit || prev.opsRateUnit,
          quantityUnit: r.quantityUnit || prev.quantityUnit,
          portStayHours: nextStay,
          manualPortStay: false,
        };
      });
      setAutoLoadedRecord(null);
      onNotify(
        `Rate automático aplicado: ${r.opsRate} ${r.opsRateUnit} (${r.product} en ${r.portName}). Estadía recalculada.`
      );
      return;
    }

    setForm((prev) => ({ ...prev, product: nextProductValue }));
    if (!matched) setAutoLoadedRecord(null);
  }

  function handleStartFreshPda() {
    const freshForm = createDefaultPdaFormData(defaultRoe || 19.5, form.portId || defaultPortId);
    freshForm.product = form.product;
    freshForm.terminalId = form.terminalId;
    freshForm.purpose = form.purpose;

    const rateMatch = findBestOpsRate(opsRates, {
      portId: freshForm.portId,
      terminalId: freshForm.terminalId,
      product: freshForm.product,
      purpose: freshForm.purpose,
    });
    if (rateMatch) {
      freshForm.opsRate = rateMatch.record.opsRate;
      freshForm.opsRateUnit = rateMatch.record.opsRateUnit || freshForm.opsRateUnit;
      freshForm.quantityUnit = rateMatch.record.quantityUnit || freshForm.quantityUnit;
      freshForm.manualPortStay = false;
      if (freshForm.quantity > 0 && freshForm.opsRate > 0) {
        freshForm.portStayHours = Math.ceil(freshForm.quantity / freshForm.opsRate);
      }
    }

    setForm(freshForm);
    setConcepts(
      applyLiveTariffsToConcepts(
        config.defaultConcepts,
        allTariffs,
        freshForm,
        ports,
        terminals
      )
    );
    setAutoLoadedRecord(null);
    onNotify(
      rateMatch
        ? `Nueva PDA iniciada con rate guardado (${rateMatch.record.opsRate} ${rateMatch.record.opsRateUnit}) y tarifas de ${activePort?.name || 'puerto'}.`
        : 'Formulario reiniciado con tarifas oficiales del puerto actual.'
    );
  }

  function handlePortOrTerminalOrPurposeChange(
    patch: Partial<Pick<PdaFormData, 'portId' | 'terminalId' | 'purpose'>>,
    resyncTariffs: boolean
  ) {
    const nextPortId = patch.portId ?? form.portId;
    const nextTerminalId = patch.terminalId ?? form.terminalId;
    const nextPurpose = patch.purpose ?? form.purpose;

    const rateMatch = findBestOpsRate(opsRates, {
      portId: nextPortId,
      terminalId: nextTerminalId,
      product: form.product,
      purpose: nextPurpose,
    });

    if (rateMatch) {
      const r = rateMatch.record;
      updateForm(
        {
          ...patch,
          opsRate: r.opsRate,
          opsRateUnit: r.opsRateUnit || form.opsRateUnit,
          quantityUnit: r.quantityUnit || form.quantityUnit,
          manualPortStay: false,
        },
        resyncTariffs
      );
      onNotify(
        `Rate automático aplicado para ${r.product} en ${r.portName}: ${r.opsRate} ${r.opsRateUnit} (estadía recalculada).`
      );
    } else {
      updateForm(patch, resyncTariffs);
    }
  }

  async function handleQuickSaveCurrentOpsRate() {
    if (!form.product.trim() || !(form.opsRate > 0)) {
      onNotify('Indique un Producto y un Ops Rate mayor a 0 para guardarlo.');
      return;
    }
    setSavingOpsRate(true);
    try {
      const saved = await upsertPdaOpsRate(
        {
          portId: form.portId,
          portName: activePort?.name || form.portId,
          terminalId: form.terminalId || 'all',
          terminalName: activeTerminal?.name || 'Todas',
          product: form.product.trim(),
          vesselType: form.vesselType,
          purpose: form.purpose,
          opsRate: form.opsRate,
          opsRateUnit: form.opsRateUnit,
          quantityUnit: form.quantityUnit,
        },
        role
      );
      onOpsRateUpserted(saved);
      onNotify(
        `Rate guardado: ${saved.opsRate} ${saved.opsRateUnit} para ${saved.product} en ${saved.portName}.`
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'No se pudo guardar el rate operativo.');
    } finally {
      setSavingOpsRate(false);
    }
  }

  function updateForm(patch: Partial<PdaFormData>, resyncTariffs = false) {
    setForm((prev) => {
      const next: PdaFormData = { ...prev, ...patch };
      if (
        (patch.quantity !== undefined || patch.opsRate !== undefined || patch.manualPortStay === false) &&
        !next.manualPortStay &&
        next.quantity > 0 &&
        next.opsRate > 0
      ) {
        next.portStayHours = Math.ceil(next.quantity / next.opsRate);
      }
      if (resyncTariffs) {
        setConcepts((curr) =>
          applyLiveTariffsToConcepts(curr, allTariffs, next, ports, terminals)
        );
      }
      return next;
    });
  }

  function updateCrewCounter(
    field: 'crewOn' | 'crewOff' | 'inspectors' | 'technicians',
    value: number
  ) {
    const cleanVal = Math.max(0, Math.floor(Number(value) || 0));
    setForm((prev) => ({ ...prev, [field]: cleanVal }));
    setConcepts((prev) =>
      prev.map((c) => ({
        ...c,
        subItems: c.subItems.map((s) => {
          const shouldSync =
            (field === 'crewOn' && (s.calcMode === 'crew_on' || s.calcMode === 'crew_total')) ||
            (field === 'crewOff' && (s.calcMode === 'crew_off' || s.calcMode === 'crew_total')) ||
            (field === 'inspectors' && s.calcMode === 'inspectors') ||
            (field === 'technicians' && s.calcMode === 'technicians');
          if (!shouldSync) return s;
          return { ...s, manualQtyOverride: false };
        }),
      }))
    );
  }

  function toggleVisibility(key: keyof PdaFormData['visibility']) {
    setForm((prev) => ({
      ...prev,
      visibility: { ...prev.visibility, [key]: !prev.visibility[key] },
    }));
  }

  function toggleExpand(conceptId: string) {
    setExpandedConceptIds((prev) => ({ ...prev, [conceptId]: !prev[conceptId] }));
  }

  function toggleRubroExpand(rubroId: string) {
    setExpandedRubroIds((prev) => ({ ...prev, [rubroId]: !prev[rubroId] }));
  }

  function toggleRubroEnabled(rubroId: string) {
    const currentlyEnabled = form.enabledRubros?.[rubroId] !== false;
    const nextEnabled = !currentlyEnabled;
    setForm((prev) => ({
      ...prev,
      enabledRubros: {
        port: true,
        crew: true,
        husbandry: true,
        agency: true,
        ...(prev.enabledRubros || {}),
        [rubroId]: nextEnabled,
      },
    }));
    setExpandedRubroIds((prev) => ({
      ...prev,
      [rubroId]: nextEnabled ? true : false,
    }));
  }

  function toggleAllRubros(expand: boolean) {
    if (!expand) {
      setExpandedRubroIds({});
      return;
    }
    const next: Record<string, boolean> = {};
    for (const r of calc.rubros) {
      if (r.enabled) {
        next[r.rubro.id] = true;
      }
    }
    setExpandedRubroIds(next);
  }

  function patchConcept(conceptId: string, patch: Partial<PdaConcept>) {
    setConcepts((prev) => prev.map((c) => (c.id === conceptId ? { ...c, ...patch } : c)));
    if (isAdmin) setAdminDirty(true);
  }

  const harborMasterScheduleTariffs = useMemo(
    () => resolveHarborMasterScheduleTariffs(allTariffs, form),
    [allTariffs, form.portId, form.grt, form.vesselType]
  );

  function toggleHarborMasterSchedule(
    conceptId: string,
    subId: string,
    nextSchedule: PdaScheduleType
  ) {
    const matched =
      nextSchedule === 'extraordinario'
        ? harborMasterScheduleTariffs.extraordinary
        : harborMasterScheduleTariffs.ordinary;
    const matchedSource =
      nextSchedule === 'extraordinario'
        ? harborMasterScheduleTariffs.extraordinarySource
        : harborMasterScheduleTariffs.ordinarySource;

    setConcepts((prev) =>
      prev.map((c) => {
        if (c.id !== conceptId) return c;
        return {
          ...c,
          currency: matched?.currency || c.currency,
          subItems: c.subItems.map((s) => {
            if (s.id !== subId) return s;
            const patch: Partial<PdaSubItem> = { scheduleType: nextSchedule };
            if (matched && matched.rateAmount !== null && matched.rateAmount > 0) {
              patch.rate = matched.rateAmount;
              patch.linkedTariffId = matched.id;
              patch.linkedSource = matchedSource || undefined;
            }
            return { ...s, ...patch };
          }),
        };
      })
    );
    if (isAdmin) setAdminDirty(true);
  }

  function patchSubItem(conceptId: string, subId: string, patch: Partial<PdaSubItem>) {
    setConcepts((prev) =>
      prev.map((c) => {
        if (c.id !== conceptId) return c;
        return {
          ...c,
          subItems: c.subItems.map((s) => (s.id === subId ? { ...s, ...patch } : s)),
        };
      })
    );
    if (isAdmin) setAdminDirty(true);
  }

  const isCrewTransportConcept = (conceptId: string) =>
    conceptId === 'pda-crew-tr-local-on' ||
    conceptId === 'pda-crew-tr-local-off' ||
    conceptId === 'pda-crew-tr-foraneo-on' ||
    conceptId === 'pda-crew-tr-foraneo-off';

  const isCrewHotelConcept = (conceptId: string) =>
    conceptId === 'pda-crew-hotel-local' || conceptId === 'pda-crew-hotel-cdmx';

  function addSubItemQuick(conceptId: string) {
    setConcepts((prev) =>
      prev.map((c) => {
        if (c.id !== conceptId) return c;
        const isTransport = isCrewTransportConcept(conceptId);
        const isOffTransport =
          conceptId === 'pda-crew-tr-local-off' || conceptId === 'pda-crew-tr-foraneo-off';
        const isForaneo =
          conceptId === 'pda-crew-tr-foraneo-on' || conceptId === 'pda-crew-tr-foraneo-off';
        const inheritedRate =
          c.subItems.find((s) => s.rate > 0)?.rate ?? (isForaneo ? 120 : 100);
        const defaultRouteLabel = isForaneo
          ? isOffTransport
            ? 'Coatzacoalcos city - Airport'
            : 'Airport - Coatzacoalcos city'
          : isOffTransport
            ? 'vessel - hotel'
            : 'hotel - vessel';

        const newSub: PdaSubItem = isTransport
          ? {
              id: `route_${Date.now().toString(36)}`,
              label: defaultRouteLabel,
              labelEn: defaultRouteLabel,
              unitLabel: isOffTransport ? 'USD / OFF-Signer / viaje' : 'USD / ON-Signer / viaje',
              calcMode: isOffTransport ? 'crew_off' : 'crew_on',
              rate: inheritedRate,
              qty: 0,
            }
          : {
              id: `sub_${Date.now().toString(36)}`,
              label: 'Nuevo sub-servicio',
              labelEn: 'Additional Service',
              unitLabel: 'Por servicio',
              calcMode: 'per_qty',
              rate: 0,
              qty: 1,
            };

        if (c.mode === 'flat' && c.subItems.length === 0) {
          const baseSub: PdaSubItem = {
            id: `${c.id}_base`,
            label: c.title,
            labelEn: c.pdfTitle || c.title,
            unitLabel: 'Por servicio',
            calcMode: c.flatCalcMode || 'fixed',
            customFormula: c.flatCustomFormula,
            rate: c.flatRate ?? 0,
            qty: c.flatQty ?? 1,
          };
          return { ...c, mode: 'breakdown', subItems: [baseSub, newSub] };
        }
        return { ...c, mode: 'breakdown', subItems: [...c.subItems, newSub] };
      })
    );
    setExpandedConceptIds((prev) => ({ ...prev, [conceptId]: true }));
    if (isAdmin) setAdminDirty(true);
  }

  function deleteSubItem(conceptId: string, subId: string) {
    setConcepts((prev) =>
      prev.map((c) => {
        if (c.id !== conceptId) return c;
        return { ...c, subItems: c.subItems.filter((s) => s.id !== subId) };
      })
    );
    if (isAdmin) setAdminDirty(true);
  }

  function moveSubItem(conceptId: string, subIdx: number, dir: -1 | 1) {
    setConcepts((prev) =>
      prev.map((c) => {
        if (c.id !== conceptId) return c;
        const target = subIdx + dir;
        if (target < 0 || target >= c.subItems.length) return c;
        const nextSubs = [...c.subItems];
        [nextSubs[subIdx], nextSubs[target]] = [nextSubs[target], nextSubs[subIdx]];
        return { ...c, subItems: nextSubs };
      })
    );
    if (isAdmin) setAdminDirty(true);
  }

  function addConceptToRubro(rubroId: string) {
    const newId = `pda_custom_${Date.now().toString(36)}`;
    const isUsdRubro = rubroId !== 'port';
    const newConcept: PdaConcept = {
      id: newId,
      rubroId,
      code: `${(activePort?.code || 'ISS').toUpperCase().slice(0, 3)}-NEW`,
      provider: 'Inchcape Shipping Services México',
      title: 'Nuevo concepto PDA',
      pdfTitle: 'Additional Port / Service Charge',
      currency: isUsdRubro ? 'USD' : 'MXN',
      vatPct: 0,
      active: true,
      mode: 'breakdown',
      subItems: [
        {
          id: `sub_${Date.now().toString(36)}`,
          label: 'Servicio principal',
          labelEn: 'Primary Service',
          unitLabel: 'Por servicio',
          calcMode: 'per_qty',
          rate: 0,
          qty: 1,
        },
      ],
    };
    setConcepts((prev) => [...prev, newConcept]);
    setExpandedRubroIds((prev) => ({ ...prev, [rubroId]: true }));
    setExpandedConceptIds((prev) => ({ ...prev, [newId]: true }));
    if (isAdmin) {
      setEditingConcept(newConcept);
      setAdminDirty(true);
    }
  }

  function handleImportTariffToPda(tariff: TariffRecord) {
    if (!tariffPickerTarget) return;
    const { rubroId, conceptId } = tariffPickerTarget;
    if (conceptId) {
      const newSub = createPdaSubItemFromTariff(tariff, 1);
      setConcepts((prev) =>
        prev.map((c) => {
          if (c.id !== conceptId) return c;
          if (c.mode === 'flat' && c.subItems.length === 0) {
            const baseSub: PdaSubItem = {
              id: `${c.id}_base`,
              label: c.title,
              labelEn: c.pdfTitle || c.title,
              unitLabel: 'Por servicio',
              calcMode: c.flatCalcMode || 'fixed',
              customFormula: c.flatCustomFormula,
              rate: c.flatRate ?? 0,
              qty: c.flatQty ?? 1,
              linkedTariffId: c.linkedTariffId,
              linkedSource: c.linkedSource,
            };
            return { ...c, mode: 'breakdown', subItems: [baseSub, newSub] };
          }
          const exists = c.subItems.some((s) => s.id === newSub.id);
          return {
            ...c,
            mode: 'breakdown',
            subItems: exists
              ? c.subItems.map((s) =>
                  s.id === newSub.id ? { ...s, rate: newSub.rate, qty: Math.max(1, s.qty) } : s
                )
              : [...c.subItems, newSub],
          };
        })
      );
      setExpandedRubroIds((prev) => ({ ...prev, [rubroId]: true }));
      setExpandedConceptIds((prev) => ({ ...prev, [conceptId]: true }));
    } else {
      const created = createPdaConceptFromTariff(tariff, rubroId);
      setConcepts((prev) => [...prev, created]);
      setExpandedRubroIds((prev) => ({ ...prev, [rubroId]: true }));
      setExpandedConceptIds((prev) => ({ ...prev, [created.id]: true }));
    }
    if (isAdmin) setAdminDirty(true);
    setTariffPickerTarget(null);
    setTariffPickerQuery('');
    onNotify(
      `Enlazado desde Tarifario: "${tariff.optic || tariff.conceptEs}" (${tariff.currency} $${(tariff.rateAmount ?? 0).toLocaleString('en-US')}).`
    );
  }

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
          return kind === 'husbandry' || ch.includes('husband') || ch.includes('technician') || ch.includes('vetting');
        }
        // agency or custom rubro
        if (t.tariffCategory !== 'cls') return false;
        return (
          t.clsClientId === form.clsClientId ||
          t.clsClientId === 'cls-direct'
        );
      })
      .slice(0, 60);
  }, [tariffPickerTarget, tariffPickerQuery, allTariffs, form.portId, form.clsClientId]);

  function moveConceptInRubro(rubroId: string, conceptId: string, dir: -1 | 1) {
    setConcepts((prev) => {
      const indices = prev
        .map((c, idx) => (c.rubroId === rubroId ? idx : -1))
        .filter((i) => i !== -1);
      const posInRubro = indices.findIndex((i) => prev[i].id === conceptId);
      const targetPos = posInRubro + dir;
      if (posInRubro === -1 || targetPos < 0 || targetPos >= indices.length) return prev;
      const idxA = indices[posInRubro];
      const idxB = indices[targetPos];
      const next = [...prev];
      [next[idxA], next[idxB]] = [next[idxB], next[idxA]];
      return next;
    });
    if (isAdmin) setAdminDirty(true);
  }

  function deleteConcept(conceptId: string) {
    setConcepts((prev) => prev.filter((c) => c.id !== conceptId));
    if (isAdmin) setAdminDirty(true);
  }

  async function handleSaveTemplateForAll(
    nextConfig: PdaWorkspaceConfig = { ...config, defaultConcepts: concepts },
    nextCustomFields: PdaCustomField[] = form.customFields
  ) {
    if (!isAdmin) return;
    setSavingConfig(true);
    try {
      const payload: PdaWorkspaceConfig = {
        ...nextConfig,
        defaultConcepts: concepts,
      };
      const saved = await savePdaConfig(payload, role);
      setConfig(saved);
      onPdaConfigChanged(saved);
      setForm((prev) => ({ ...prev, customFields: nextCustomFields }));
      setAdminDirty(false);
      setAdminModalOpen(false);
      onNotify('Plantilla PDA guardada permanentemente para todos los usuarios.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'No se pudo guardar la plantilla.');
    } finally {
      setSavingConfig(false);
    }
  }

  async function handleResetFactory() {
    if (!isAdmin) return;
    try {
      await resetPdaConfig(role);
      const fresh = createDefaultPdaWorkspaceConfig();
      setConfig(fresh);
      onPdaConfigChanged(fresh);
      setConcepts(
        applyLiveTariffsToConcepts(fresh.defaultConcepts, allTariffs, form, ports, terminals)
      );
      setForm((prev) => ({ ...prev, customFields: [] }));
      setAdminDirty(false);
      setAdminModalOpen(false);
      onNotify('Plantilla PDA restablecida a valores originales.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Error al restablecer plantilla.');
    }
  }

  async function handleSaveDriveFolderPreference(folderUrl: string, folderName: string) {
    const res = await savePdaDriveFolder(folderUrl, folderName, role);
    const updatedCfg: PdaWorkspaceConfig = {
      ...config,
      pdaDriveFolderUrl: res.pdaDriveFolderUrl,
      pdaDriveFolderName: res.pdaDriveFolderName,
    };
    setConfig(updatedCfg);
    onPdaConfigChanged(updatedCfg);
  }

  async function persistRecordInDb(): Promise<{
    record: PdaSavedRecord;
    opsRate: PdaOpsRateRecord | null;
  }> {
    const result = await savePdaRecord(
      {
        filename: officialFilename,
        portId: form.portId,
        portName: activePort?.name || form.portId,
        vesselName: form.vesselName || 'TBN',
        vesselType: form.vesselType,
        purpose: form.purpose,
        product: form.product,
        principal: form.principal,
        totalUsd: calc.grandTotalUsd,
        totalMxn: calc.grandTotalMxn,
        sheetUrl: settings.sheetsSpreadsheetUrl || null,
        drivePdfUrl: null,
        driveFolderId: null,
        formData: form,
        concepts,
      },
      role
    );
    onPdaRecordAdded(result.record);
    if (result.opsRate) {
      onOpsRateUpserted(result.opsRate);
    }
    setAutoLoadedRecord(result.record);
    return result;
  }

  async function handleConfirmSaveDbOnly() {
    setSavingSheet(true);
    try {
      const { record, opsRate } = await persistRecordInDb();
      setSaveDriveModalOpen(false);
      onNotify(
        opsRate
          ? `PDA guardada en BD (${record.vesselName} · ${record.product}) y rate ${opsRate.opsRate} ${opsRate.opsRateUnit} memorizado para ${opsRate.portName}.`
          : `PDA guardada en la base de datos (${record.vesselName} · ${record.product}). Disponible en Control de PDA.`
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Error al guardar la PDA.');
    } finally {
      setSavingSheet(false);
    }
  }

  async function handleConfirmSaveDbAndDrive(opts: {
    accessToken: string;
    masterSheetUrl: string;
    masterSheetId: string | null;
    syncToMasterSheet: boolean;
    folderId: string | null;
    folderUrl: string;
    folderName: string;
    uploadPdf: boolean;
  }) {
    setSavingSheet(true);
    try {
      const { record: saved, opsRate: learnedRate } = await persistRecordInDb();
      let sheetUrl: string | null = opts.masterSheetUrl || settings.sheetsSpreadsheetUrl || null;
      let drivePdfUrl: string | null = null;

      // 1. Upload Official PDF to Drive PDA folder FIRST so its Drive link is recorded in Historial_PDA!
      if (opts.uploadPdf) {
        const pdfBlob = await generateOfficialPdaPdfBlob({
          filename: officialFilename,
          portName: activePort?.name || form.portId,
          terminalName: activeTerminal?.name || '',
          form,
          calc,
          pdfSettings: config.pdfSettings,
          logoUrl: settings.logoImageUrl,
        });
        const uploaded = await uploadPdfToGoogleDriveFolder(opts.accessToken, {
          filename: officialFilename,
          blob: pdfBlob,
          folderId: opts.folderId,
        });
        drivePdfUrl = uploaded.webViewLink;
      }

      const recordForSheet: PdaSavedRecord = { ...saved, drivePdfUrl };
      const allRecordsForSheet = [
        recordForSheet,
        ...savedRecords.filter((r) => r.id !== saved.id),
      ];
      const allRatesForSheet = learnedRate
        ? [learnedRate, ...opsRates.filter((r) => r.id !== learnedRate.id)]
        : opsRates;

      // 2. Write Historial_PDA & Rates_Productos_Puerto into the SAME Master Workbook in Drive (Google Sheet or Excel .xlsx)!
      let syncedBookLabel = 'libro conectado en Google Drive';
      if (opts.syncToMasterSheet) {
        if (opts.masterSheetId) {
          const synced = await syncPdaAndRatesToMasterSheet(opts.accessToken, opts.masterSheetId, {
            pdaRecords: allRecordsForSheet,
            opsRates: allRatesForSheet,
          });
          sheetUrl = synced.spreadsheetUrl;
          syncedBookLabel =
            synced.fileKind === 'drive_excel'
              ? `Excel en Drive "${synced.title}"`
              : `Google Sheet "${synced.title}"`;
        } else {
          // No Master Sheet linked yet: create ONE unified workbook (Tariffs + Historial_PDA + Rates)
          const portTariffs = allTariffs.filter((t) => t.tariffCategory === 'port');
          const directServices = allTariffs.filter(
            (t) => t.tariffCategory === 'cls' && t.clsClientId === 'cls-direct'
          );
          const createdMaster = await createMasterTariffAndPdaWorkbook(opts.accessToken, {
            folderId: opts.folderId,
            payload: {
              portTariffs,
              agencyTariffs: directServices.filter((t) => classifyDedicatedService(t) === 'agency'),
              husbandryTariffs: directServices.filter(
                (t) => classifyDedicatedService(t) === 'husbandry'
              ),
              crewChangeTariffs: directServices.filter(
                (t) => classifyDedicatedService(t) === 'crew_change'
              ),
              clsTariffs: allTariffs.filter(
                (t) => t.tariffCategory === 'cls' && t.clsClientId !== 'cls-direct'
              ),
              clsClients,
              pdaRecords: allRecordsForSheet,
              opsRates: allRatesForSheet,
            },
          });
          sheetUrl = createdMaster.spreadsheetUrl;
          syncedBookLabel = `libro maestro "${createdMaster.title}"`;
        }

        if (sheetUrl && sheetUrl !== settings.sheetsSpreadsheetUrl) {
          const resSettings = await updatePortalSettings({ sheetsSpreadsheetUrl: sheetUrl }).catch(
            () => null
          );
          if (resSettings?.settings) onMasterSheetUrlSaved(resSettings.settings);
        }
      }

      const updated = await updatePdaRecordLinks(
        saved.id,
        {
          sheetUrl,
          drivePdfUrl,
          driveFolderId: opts.folderId,
        },
        role
      );
      onPdaRecordUpdated(updated);
      setAutoLoadedRecord(updated);
      setSaveDriveModalOpen(false);
      onNotify(
        `PDA y rate de ${form.product} guardados en BD${opts.syncToMasterSheet ? ` y actualizados en tiempo real en ${syncedBookLabel}` : ''}${opts.uploadPdf ? ` + PDF en Drive (${opts.folderName || 'Mi Unidad'})` : ''}.`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Error al guardar en Google Sheets/Drive.';
      onNotify(msg);
      throw err;
    } finally {
      setSavingSheet(false);
    }
  }

  async function handleDeleteSavedRecord(id: string) {
    try {
      await deletePdaRecord(id, role);
      onPdaRecordDeleted(id);
      if (autoLoadedRecord?.id === id) setAutoLoadedRecord(null);
      onNotify('Registro PDA eliminado del historial.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'No se pudo eliminar el registro.');
    }
  }

  const L = config.fieldLabels;

  return (
    <section
      id="pda-calculator-workspace"
      aria-label="Calculadora de Proforma Disbursement Account"
      className="rounded-2xl bg-[#090F17] text-[#F1F5F9] p-3.5 sm:p-5 border border-white/10 shadow-2xl"
    >
      {/* Admin persistent save ribbon */}
      {isAdmin && adminDirty && (
        <div className="mb-4 rounded-xl border border-[#C6A15B]/40 bg-[#C6A15B]/10 px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
          <span className="text-xs font-medium text-[#E3C890]">
            Has modificado la estructura, textos u orden de la PDA como Administrador.
          </span>
          <button
            type="button"
            disabled={savingConfig}
            onClick={() => void handleSaveTemplateForAll()}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-[#C6A15B] text-[#070B10] hover:bg-[#D5B26E] disabled:opacity-60 cursor-pointer"
          >
            <Save className="h-3.5 w-3.5" aria-hidden="true" />
            {savingConfig ? 'Guardando...' : 'Guardar cambios como plantilla predeterminada'}
          </button>
        </div>
      )}

      {/* MAIN 50/50 BLACK LABEL WORKSPACE: Proforma on LEFT (50%), Datos de la PDA on RIGHT (50%) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        {/* ==================== LEFT COLUMN (50%): PROFORMA DISBURSEMENT ACCOUNT ==================== */}
        <div className="min-w-0 space-y-0 rounded-2xl border border-white/10 bg-[#0C131D] overflow-hidden shadow-xl">
          {/* 1. ISS Black Label Executive Total Header */}
          <div className="bg-gradient-to-br from-[#0F1B2B] via-[#0B1420] to-[#070B10] border-b border-white/10 px-5 py-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2 min-w-0">
                <div className="text-[11px] font-semibold tracking-[0.12em] uppercase text-[#C6A15B]">
                  {config.pdfSettings.documentTitle} · {form.vesselType.toUpperCase()} ·{' '}
                  {form.purpose.toUpperCase()}
                </div>
                {activeClsClient && (
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#2DD4BF]">
                    <Handshake className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    CLS: {activeClsClient.name}
                  </span>
                )}
              </div>
              {config.pdaDriveFolderName && (
                <button
                  type="button"
                  onClick={() => setSaveDriveModalOpen(true)}
                  className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#2DD4BF] hover:underline cursor-pointer shrink-0"
                  title="Carpeta destino de Google Drive"
                >
                  <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
                  Drive: {config.pdaDriveFolderName}
                </button>
              )}
            </div>

            <div className="mt-3 flex flex-wrap items-end justify-between gap-3">
              <div className="min-w-0">
                <div className="font-mono text-2xl xl:text-3xl font-bold tracking-tight tabular-nums text-white">
                  {fmtUsd(calc.grandTotalUsd)}{' '}
                  <span className="text-base xl:text-lg font-semibold text-[#C6A15B]">USD</span>
                </div>
                <div className="mt-1.5 flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <span className="text-xs text-[#8FA0B5] font-mono tabular-nums">
                    ROE 1 USD = {form.roe.toFixed(2)} MXN
                  </span>
                  <span className="text-sm font-bold font-mono tabular-nums text-[#2DD4BF]">
                    {fmtMxn(calc.grandTotalMxn)} MXN
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  id="pda-save-sheet-btn"
                  disabled={savingSheet}
                  onClick={() => setSaveDriveModalOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-xl border border-[#2DD4BF]/40 bg-[#2DD4BF]/12 text-[#2DD4BF] hover:bg-[#2DD4BF]/22 disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <HardDriveUpload className="h-3.5 w-3.5" aria-hidden="true" />
                  {savingSheet ? 'Guardando...' : 'Guardar PDA / Drive'}
                </button>
                <button
                  type="button"
                  id="pda-open-pdf-btn"
                  onClick={() => setPdfModalOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-xl bg-[#C6A15B] text-[#070B10] hover:bg-[#D5B26E] transition-colors cursor-pointer whitespace-nowrap shadow-sm"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  PDF Oficial
                </button>
              </div>
            </div>
          </div>

          {/* 2. Rubros Master Selector Strip (Port / Crew / Husbandry / Agency) — independent checkbox per rubro */}
          <div
            className="grid border-b border-white/10 bg-[#0A1018] divide-y sm:divide-y-0 sm:divide-x divide-white/10"
            style={{
              gridTemplateColumns: `repeat(${Math.min(Math.max(calc.rubros.length, 2), 4)}, minmax(0, 1fr))`,
            }}
          >
            {calc.rubros.map((r) => {
              const isOpen = r.enabled && Boolean(expandedRubroIds[r.rubro.id]);
              return (
                <div
                  key={r.rubro.id}
                  className={`px-3 py-3 text-left transition-colors min-w-0 flex flex-col justify-between ${
                    !r.enabled
                      ? 'bg-[#070B10]/60 opacity-55 hover:opacity-80'
                      : isOpen
                        ? 'bg-[#121D2D]/80'
                        : 'hover:bg-white/[0.03]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <label
                      className="inline-flex items-center gap-1.5 min-w-0 cursor-pointer"
                      title={
                        r.enabled
                          ? `Desactivar ${r.rubro.title} de la PDA`
                          : `Activar ${r.rubro.title} en la PDA`
                      }
                    >
                      <input
                        type="checkbox"
                        id={`pda-rubro-toggle-${r.rubro.id}`}
                        checked={r.enabled}
                        onChange={() => toggleRubroEnabled(r.rubro.id)}
                        className="h-3.5 w-3.5 rounded accent-[#C6A15B] cursor-pointer shrink-0"
                      />
                      <span
                        className={`text-[11px] font-semibold truncate transition-colors ${
                          r.enabled ? 'text-[#E2E8F0]' : 'text-[#64748B] line-through'
                        }`}
                      >
                        {r.rubro.title}
                      </span>
                    </label>
                    {r.enabled && (
                      <button
                        type="button"
                        onClick={() => toggleRubroExpand(r.rubro.id)}
                        aria-expanded={isOpen}
                        aria-label={`Desplegar ${r.rubro.title}`}
                        className="p-0.5 rounded text-[#64748B] hover:text-[#C6A15B] cursor-pointer shrink-0"
                      >
                        {isOpen ? (
                          <ChevronDown className="h-3.5 w-3.5 text-[#C6A15B]" aria-hidden="true" />
                        ) : (
                          <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                      </button>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      r.enabled
                        ? toggleRubroExpand(r.rubro.id)
                        : toggleRubroEnabled(r.rubro.id)
                    }
                    className="mt-1.5 text-left cursor-pointer w-full"
                  >
                    {r.enabled ? (
                      <div className="font-mono text-sm xl:text-[15px] font-bold text-white tabular-nums truncate">
                        {fmtUsd(r.subtotalUsd)}
                      </div>
                    ) : (
                      <div className="text-[11px] font-medium text-[#64748B] truncate">
                        Omitido en PDA
                      </div>
                    )}
                  </button>
                </div>
              );
            })}
          </div>

          {/* 3. Compact Vessel Operation Metadata Summary */}
          <div className="px-5 py-3.5 bg-[#080D14] border-b border-white/10 grid grid-cols-2 xl:grid-cols-3 gap-x-4 gap-y-2 text-[11px] text-[#94A3B8]">
            <div className="truncate">
              <span className="font-semibold text-[#64748B]">PRINCIPAL:</span>{' '}
              <span className="font-semibold text-white">{form.principal || 'TO BE ADVISED'}</span>
            </div>
            <div className="truncate">
              <span className="font-semibold text-[#64748B]">PUERTO:</span>{' '}
              <span className="font-semibold text-white">
                {activePort?.name || form.portId}
                {activeTerminal ? ` · ${activeTerminal.name}` : ''}
              </span>
            </div>
            <div className="truncate">
              <span className="font-semibold text-[#64748B]">VESSEL:</span>{' '}
              <span className="font-semibold text-white">{form.vesselName || 'TBN'}</span>
            </div>
            <div className="truncate">
              <span className="font-semibold text-[#64748B]">CARGO:</span>{' '}
              <span className="font-semibold text-[#2DD4BF]">
                {form.product} ({Math.round(form.quantity).toLocaleString('en-US')} {form.quantityUnit})
              </span>
            </div>
            <div className="truncate font-mono tabular-nums">
              <span className="font-sans font-semibold text-[#64748B]">GRT/LOA:</span>{' '}
              <span className="font-semibold text-white">
                {Math.round(form.grt).toLocaleString('en-US')} / {form.loa}m
              </span>
            </div>
            <div className="truncate font-mono tabular-nums">
              <span className="font-sans font-semibold text-[#64748B]">DWT/BEAM:</span>{' '}
              <span className="font-semibold text-white">
                {Math.round(form.dwt).toLocaleString('en-US')} / {form.beam}m
              </span>
            </div>
            <div className="truncate font-mono tabular-nums">
              <span className="font-sans font-semibold text-[#64748B]">OPS RATE:</span>{' '}
              <span className="font-semibold text-white">
                {form.opsRate} {form.opsRateUnit}
              </span>
            </div>
            <div className="truncate font-mono tabular-nums">
              <span className="font-sans font-semibold text-[#64748B]">STAY:</span>{' '}
              <span className="font-semibold text-white">
                {calc.effectivePortStayHours} Hrs ({calc.effectivePortStayDays} Days)
              </span>
            </div>
            <div className="truncate">
              <span className="font-semibold text-[#64748B]">ETA:</span>{' '}
              <span className="font-semibold text-white">{form.eta || 'TBC'}</span>
              {crewTotalCount > 0 && (
                <span className="ml-2 text-[#C6A15B] font-semibold">
                  · Crew/Husb: {crewTotalCount}
                </span>
              )}
            </div>
          </div>

          {/* 4. Collapsible Rubro Sections & Concept Rows (independent from inner sub-item lists) */}
          {(() => {
            const enabledRubrosList = calc.rubros.filter((r) => r.enabled);
            const anyCollapsed = enabledRubrosList.some((r) => !expandedRubroIds[r.rubro.id]);
            return (
              <>
                <div className="px-5 py-2.5 bg-[#0A111B] border-b border-white/10 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-medium text-[#8FA0B5]">
                    Rubros activos en PDA: <strong className="text-white">{enabledRubrosList.length}/{calc.rubros.length}</strong> · Despliega para elegir conceptos ({enabledRubrosList.filter((r) => Boolean(expandedRubroIds[r.rubro.id])).length}/{enabledRubrosList.length} abiertos)
                  </span>
                  {enabledRubrosList.length > 0 && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => toggleAllRubros(anyCollapsed)}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold rounded-lg bg-white/5 hover:bg-white/10 text-[#CBD5E1] border border-white/10 transition-colors cursor-pointer"
                      >
                        {anyCollapsed ? (
                          <>
                            <ChevronDown className="h-3.5 w-3.5 text-[#C6A15B]" aria-hidden="true" />
                            Desplegar activos
                          </>
                        ) : (
                          <>
                            <ChevronRight className="h-3.5 w-3.5 text-[#C6A15B]" aria-hidden="true" />
                            Contraer todos
                          </>
                        )}
                      </button>
                    </div>
                  )}
                </div>

                <div>
                  {enabledRubrosList.length === 0 ? (
                    <div className="px-6 py-10 text-center space-y-2 bg-[#080D14]">
                      <div className="text-sm font-semibold text-white">
                        Ningún rubro activado en esta PDA
                      </div>
                      <p className="text-xs text-[#8FA0B5] max-w-md mx-auto">
                        Marca la casilla de <strong>Port Charges</strong>, <strong>Crew Charges</strong>, <strong>Husbandry Charges</strong> o <strong>Agency Charges</strong> en la barra superior para incluirlo en la Proforma.
                      </p>
                    </div>
                  ) : (
                    enabledRubrosList.map((rubroBlock) => {
                      const isRubroExpanded = Boolean(expandedRubroIds[rubroBlock.rubro.id]);
                      const activeCount = rubroBlock.concepts.filter((item) => item.concept.active).length;
                      const totalCount = rubroBlock.concepts.length;

                      return (
                      <div key={rubroBlock.rubro.id} className="border-b border-white/10 last:border-b-0">
                        {/* Black Label Collapsible Rubro Header Bar (Clean 2-row rhythm for 50/50 split) */}
                        <div
                          className={`bg-[#121D2D] ${isRubroExpanded ? 'border-b border-white/10' : ''} text-white px-4 py-3 space-y-2 transition-colors`}
                        >
                          <div className="flex items-center justify-between gap-3">
                            <div className="min-w-0 flex-1 flex items-center gap-2.5">
                              <input
                                type="checkbox"
                                checked={rubroBlock.enabled}
                                onChange={() => toggleRubroEnabled(rubroBlock.rubro.id)}
                                aria-label={`Incluir rubro ${rubroBlock.rubro.title} en la PDA`}
                                title={`Activar/desactivar todo ${rubroBlock.rubro.title} sin perder la selección interna`}
                                className="h-4 w-4 rounded accent-[#C6A15B] cursor-pointer shrink-0"
                              />
                              <button
                                type="button"
                                onClick={() => toggleRubroExpand(rubroBlock.rubro.id)}
                                aria-expanded={isRubroExpanded}
                                className="min-w-0 flex-1 flex items-center gap-2.5 text-left cursor-pointer group"
                              >
                                <span
                                  className={`h-7 w-7 rounded-lg border flex items-center justify-center shrink-0 transition-colors ${
                                    isRubroExpanded
                                      ? 'bg-[#C6A15B]/15 border-[#C6A15B]/45 text-[#C6A15B]'
                                      : 'bg-white/5 border-white/10 text-[#94A3B8] group-hover:text-white group-hover:border-white/25'
                                  }`}
                                >
                                  {isRubroExpanded ? (
                                    <ChevronDown className="h-4 w-4" aria-hidden="true" />
                                  ) : (
                                    <ChevronRight className="h-4 w-4" aria-hidden="true" />
                                  )}
                                </span>
                                <div className="min-w-0 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                                  <h3 className="text-sm font-bold tracking-tight text-white group-hover:text-[#F8FAFC]">
                                    {rubroBlock.rubro.title}
                                  </h3>
                                  <span className="text-[11px] font-mono text-[#64748B] tabular-nums">
                                    · {activeCount}/{totalCount} activos
                                  </span>
                                </div>
                              </button>
                            </div>

                            <span className="font-mono text-sm font-bold text-[#C6A15B] tabular-nums shrink-0 whitespace-nowrap">
                              {fmtUsd(rubroBlock.subtotalUsd)} USD
                            </span>
                          </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pl-9">
                    <span className="text-[11px] text-[#8FA0B5] truncate">
                      {rubroBlock.rubro.subtitle}
                    </span>

                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => toggleRubroExpand(rubroBlock.rubro.id)}
                        aria-expanded={isRubroExpanded}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-lg border transition-colors cursor-pointer whitespace-nowrap ${
                          isRubroExpanded
                            ? 'bg-[#C6A15B]/15 hover:bg-[#C6A15B]/25 text-[#FDE68A] border-[#C6A15B]/40'
                            : 'bg-white/8 hover:bg-white/15 text-white border-white/15'
                        }`}
                      >
                        {isRubroExpanded ? (
                          <>
                            <ChevronDown className="h-3 w-3" aria-hidden="true" />
                            Ocultar
                          </>
                        ) : (
                          <>
                            <ChevronRight className="h-3 w-3 text-[#C6A15B]" aria-hidden="true" />
                            Ver servicios
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setTariffPickerQuery('');
                          setTariffPickerTarget({ rubroId: rubroBlock.rubro.id });
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-lg bg-[#2DD4BF]/10 hover:bg-[#2DD4BF]/20 text-[#2DD4BF] border border-[#2DD4BF]/35 transition-colors cursor-pointer whitespace-nowrap"
                        title="Importar una tarifa enlazada directamente del Tarifario"
                      >
                        <Link2 className="h-3 w-3" aria-hidden="true" />
                        Del Tarifario
                      </button>
                      <button
                        type="button"
                        onClick={() => addConceptToRubro(rubroBlock.rubro.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-lg bg-white/8 hover:bg-white/15 text-[#E2E8F0] border border-white/15 transition-colors cursor-pointer whitespace-nowrap"
                      >
                        <Plus className="h-3 w-3 text-[#C6A15B]" aria-hidden="true" />
                        Agregar
                      </button>
                    </div>
                  </div>
                </div>

                {isRubroExpanded && (
                  <>
                {/* Table Column Header */}
                <div className="px-3.5 py-2 bg-[#080D14] border-b border-white/10 grid grid-cols-[24px_minmax(0,1.35fr)_96px_minmax(0,1fr)] gap-2.5 text-[11px] font-semibold text-[#64748B]">
                  <div className="text-center">Act</div>
                  <div>Concepto</div>
                  <div className="text-right">USD</div>
                  <div>Remarks</div>
                </div>

                {/* Concept Rows */}
                {rubroBlock.concepts.length === 0 ? (
                  <div className="px-5 py-6 text-center text-xs text-[#64748B]">
                    Sin conceptos en este rubro. Pulsa &ldquo;+ Agregar&rdquo; para añadir uno.
                  </div>
                ) : (
                  <div className="divide-y divide-white/8">
                    {rubroBlock.concepts.map((item, cIdx) => {
                      const c = item.concept;
                      const isExpanded = Boolean(expandedConceptIds[c.id]);

                      return (
                        <div
                          key={c.id}
                          className={c.active ? 'bg-[#0C131D]' : 'bg-[#080C12] opacity-55'}
                        >
                          {/* Collapsed / Main Row */}
                          <div className="px-3.5 py-2.5 grid grid-cols-[24px_minmax(0,1.35fr)_96px_minmax(0,1fr)] gap-2.5 items-start hover:bg-white/[0.025] transition-colors">
                            <div className="pt-0.5 flex justify-center">
                              <input
                                type="checkbox"
                                checked={c.active}
                                aria-label={`Activar ${c.title}`}
                                onChange={(e) => patchConcept(c.id, { active: e.target.checked })}
                                className="h-4 w-4 rounded border-white/20 accent-[#C6A15B] cursor-pointer"
                              />
                            </div>

                            <button
                              type="button"
                              onClick={() => toggleExpand(c.id)}
                              className="text-left flex items-start gap-2 min-w-0 cursor-pointer group"
                            >
                              <span className="mt-0.5 text-[#C6A15B] shrink-0">
                                {isExpanded ? (
                                  <ChevronDown className="h-4 w-4" aria-hidden="true" />
                                ) : (
                                  <ChevronRight
                                    className="h-4 w-4 text-[#64748B] group-hover:text-[#C6A15B]"
                                    aria-hidden="true"
                                  />
                                )}
                              </span>
                              <div className="min-w-0">
                                <div
                                  className={`text-[13px] font-semibold leading-snug ${
                                    isExpanded
                                      ? 'text-[#E3C890]'
                                      : 'text-[#F1F5F9] group-hover:text-[#E3C890]'
                                  }`}
                                >
                                  {c.title}
                                </div>
                                <div className="mt-0.5 text-[11px] text-[#8FA0B5] flex flex-wrap items-center gap-x-1.5">
                                  <span className="font-mono text-[10px] text-[#64748B]">
                                    {c.code}
                                  </span>
                                  <span>· {c.provider}</span>
                                  {c.mode === 'breakdown' && (
                                    <span className="text-[#2DD4BF] font-medium">
                                      · {c.subItems.length} concepto
                                      {c.subItems.length === 1 ? '' : 's'}
                                    </span>
                                  )}
                                  {c.linkedSource && (
                                    <span
                                      className="inline-flex items-center gap-1 text-[10px] text-[#2DD4BF]/90 font-medium"
                                      title={`Enlazado al tarifario (${c.linkedSource})`}
                                    >
                                      <Link2 className="h-2.5 w-2.5" aria-hidden="true" />
                                      Tarifario
                                    </span>
                                  )}
                                </div>
                              </div>
                            </button>

                            <div className="text-right font-mono text-[13px] font-bold text-[#C6A15B] tabular-nums whitespace-nowrap pt-0.5">
                              {item.totalUsd > 0 ? fmtUsd(item.totalUsd) : '-'}
                            </div>

                            <div className="text-[11px] text-[#94A3B8] leading-snug pt-0.5 break-words">
                              {item.remarks}
                            </div>
                          </div>

                          {/* Expanded Sub-Service Drawer */}
                          {isExpanded && (
                            <div className="px-4 sm:px-5 py-3.5 bg-[#080D14] border-t border-white/10 space-y-3">
                              {/* Controls Strip: Rubro selector, IVA%, Admin Edit & Reorder, + Add Sub-item */}
                              <div className="flex flex-wrap items-center justify-between gap-2.5">
                                <div className="flex flex-wrap items-center gap-2.5">
                                  <label className="inline-flex items-center gap-1.5 text-xs text-[#8FA0B5]">
                                    <span>Rubro:</span>
                                    <select
                                      value={c.rubroId}
                                      onChange={(e) =>
                                        patchConcept(c.id, { rubroId: e.target.value })
                                      }
                                      className="rounded-lg border border-white/15 bg-[#0C131D] px-2.5 py-1.5 text-xs font-medium text-white focus:border-[#C6A15B] focus:outline-none"
                                    >
                                      {config.rubros.map((rb) => (
                                        <option key={rb.id} value={rb.id}>
                                          {rb.title}
                                        </option>
                                      ))}
                                    </select>
                                  </label>

                                  <label className="inline-flex items-center gap-1.5 text-xs text-[#8FA0B5]">
                                    <span>IVA%:</span>
                                    <input
                                      type="number"
                                      min={0}
                                      max={100}
                                      value={c.vatPct}
                                      onChange={(e) =>
                                        patchConcept(c.id, {
                                          vatPct: Math.max(0, Number(e.target.value) || 0),
                                        })
                                      }
                                      className="w-16 rounded-lg border border-white/15 bg-[#0C131D] px-2 py-1.5 text-center font-mono text-xs text-white focus:border-[#C6A15B] focus:outline-none"
                                    />
                                  </label>

                                  {isAdmin && (
                                    <div className="inline-flex items-center gap-1">
                                      <button
                                        type="button"
                                        disabled={cIdx === 0}
                                        onClick={() =>
                                          moveConceptInRubro(rubroBlock.rubro.id, c.id, -1)
                                        }
                                        className="p-1.5 rounded-lg border border-white/15 bg-[#0C131D] text-[#94A3B8] hover:text-white disabled:opacity-30 cursor-pointer"
                                        title="Subir concepto"
                                      >
                                        <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                                      </button>
                                      <button
                                        type="button"
                                        disabled={cIdx === rubroBlock.concepts.length - 1}
                                        onClick={() =>
                                          moveConceptInRubro(rubroBlock.rubro.id, c.id, 1)
                                        }
                                        className="p-1.5 rounded-lg border border-white/15 bg-[#0C131D] text-[#94A3B8] hover:text-white disabled:opacity-30 cursor-pointer"
                                        title="Bajar concepto"
                                      >
                                        <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                                      </button>
                                    </div>
                                  )}
                                </div>

                                <div className="flex flex-wrap items-center gap-2">
                                  {isAdmin && (
                                    <button
                                      type="button"
                                      onClick={() => setEditingConcept(c)}
                                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-white/15 bg-[#0C131D] text-[#E2E8F0] hover:border-[#C6A15B]/50 hover:text-white cursor-pointer"
                                    >
                                      <Pencil className="h-3.5 w-3.5 text-[#C6A15B]" aria-hidden="true" />
                                      Editar concepto / categorías
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setTariffPickerQuery('');
                                      setTariffPickerTarget({
                                        rubroId: c.rubroId,
                                        conceptId: c.id,
                                      });
                                    }}
                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-[#2DD4BF]/35 bg-[#2DD4BF]/10 text-[#2DD4BF] hover:bg-[#2DD4BF]/20 cursor-pointer"
                                  >
                                    <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
                                    Enlazar del Tarifario
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => addSubItemQuick(c.id)}
                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-[#C6A15B]/40 bg-[#C6A15B]/12 text-[#E3C890] hover:bg-[#C6A15B]/20 cursor-pointer"
                                  >
                                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                                    {isCrewTransportConcept(c.id)
                                      ? 'Agregar ruta'
                                      : 'Agregar valor al desplegable'}
                                  </button>
                                </div>
                              </div>

                              {/* Flat Concept Inline Editor */}
                              {c.mode === 'flat' && c.subItems.length === 0 ? (
                                <div className="rounded-xl border border-white/10 bg-[#0C131D] px-4 py-3 flex flex-wrap items-center justify-between gap-4">
                                  <div className="min-w-0">
                                    <div className="text-xs font-semibold text-white">{c.title}</div>
                                    <div className="text-[11px] text-[#8FA0B5] flex flex-wrap items-center gap-x-2">
                                      <span>
                                        {getCalcModeShortLabel(c.flatCalcMode || 'fixed')} ·{' '}
                                        {c.currency}
                                      </span>
                                      {c.flatCalcMode === 'custom_formula' &&
                                        c.flatCustomFormula?.trim() && (
                                          <span className="font-mono text-[10px] text-[#E3C890]">
                                            ƒx {c.flatCustomFormula.trim()}
                                          </span>
                                        )}
                                      {c.flatCalcMode === 'custom_formula' &&
                                        formulaUsesCrewVars(c.flatCustomFormula) && (
                                          <span className="text-[#2DD4BF] font-semibold">
                                            (Auto Crew Change)
                                          </span>
                                        )}
                                      {c.linkedSource && (
                                        <span className="inline-flex items-center gap-1 text-[#2DD4BF] font-medium">
                                          <Link2 className="h-3 w-3" aria-hidden="true" />
                                          {c.linkedSource}
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                  <div className="flex flex-wrap items-center gap-3">
                                    <label className="inline-flex items-center gap-1.5 text-xs text-[#8FA0B5]">
                                      <span>Tarifa ({c.currency}):</span>
                                      <input
                                        type="number"
                                        step="any"
                                        value={c.flatRate ?? 0}
                                        onChange={(e) =>
                                          patchConcept(c.id, {
                                            flatRate: Number(e.target.value) || 0,
                                          })
                                        }
                                        className="w-28 rounded-lg border border-white/15 bg-[#070B10] px-2.5 py-1.5 text-right font-mono text-xs text-white focus:border-[#C6A15B] focus:outline-none"
                                      />
                                    </label>
                                    {(c.flatCalcMode === 'crew_total' ||
                                      c.flatCalcMode === 'crew_on' ||
                                      c.flatCalcMode === 'crew_off' ||
                                      c.flatCalcMode === 'inspectors' ||
                                      c.flatCalcMode === 'technicians') && (
                                      <span className="inline-flex items-center gap-1 rounded-md border border-[#2DD4BF]/30 bg-[#2DD4BF]/10 px-2 py-1 text-[11px] font-semibold text-[#2DD4BF] tabular-nums">
                                        {c.flatCalcMode === 'crew_total'
                                          ? `Auto: ${(form.crewOn || 0) + (form.crewOff || 0)} crew (${form.crewOn || 0} ON / ${form.crewOff || 0} OFF)`
                                          : c.flatCalcMode === 'crew_on'
                                            ? `Auto: ${form.crewOn || 0} ON`
                                            : c.flatCalcMode === 'crew_off'
                                              ? `Auto: ${form.crewOff || 0} OFF`
                                              : c.flatCalcMode === 'inspectors'
                                                ? `Auto: ${form.inspectors || 0} Insp`
                                                : `Auto: ${form.technicians || 0} Tech`}
                                      </span>
                                    )}
                                    {(c.flatCalcMode === 'per_qty' ||
                                      c.flatCalcMode === 'pct_agency' ||
                                      c.flatCalcMode === 'custom_formula') && (
                                      <label className="inline-flex items-center gap-1.5 text-xs text-[#8FA0B5]">
                                        <span>Cant.:</span>
                                        <input
                                          type="number"
                                          min={0}
                                          step="any"
                                          value={c.flatQty ?? 1}
                                          onChange={(e) =>
                                            patchConcept(c.id, {
                                              flatQty: Math.max(0, Number(e.target.value) || 0),
                                            })
                                          }
                                          className="w-16 rounded-lg border border-white/15 bg-[#070B10] px-2 py-1.5 text-center font-mono text-xs text-white focus:border-[#C6A15B] focus:outline-none"
                                        />
                                      </label>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setFormulaBuilderTarget({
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
                                      className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold transition-colors cursor-pointer ${
                                        c.flatCalcMode === 'custom_formula'
                                          ? 'border-[#C6A15B]/60 bg-[#C6A15B]/15 text-[#E3C890]'
                                          : 'border-white/15 bg-[#101A28] text-[#CBD5E1] hover:border-[#C6A15B]/50 hover:text-[#E3C890]'
                                      }`}
                                      title="Crear o editar fórmula libre (ON, OFF, Inspectors, Technicians, GRT, LOA, etc.)"
                                    >
                                      <FunctionSquare className="h-3.5 w-3.5" aria-hidden="true" />
                                      Fórmula
                                    </button>
                                    <div className="min-w-[92px] text-right font-mono text-sm font-bold text-[#C6A15B] tabular-nums">
                                      {item.totalUsd > 0 ? fmtUsd(item.totalUsd) : '-'}
                                    </div>
                                  </div>
                                </div>
                              ) : (
                                /* Breakdown Sub-Services Cards (Spacious 2-row design tailored for 50/50 split) */
                                <div className="space-y-2.5">
                                  {item.subItems.map((subComputed, subIdx) => {
                                    const s = subComputed.subItem;
                                    const effQty = subComputed.effectiveQty;
                                    const isCustomFormula = s.calcMode === 'custom_formula';
                                    return (
                                      <div
                                        key={s.id}
                                        className="rounded-xl border border-white/10 bg-[#0C131D] p-3 space-y-2.5"
                                      >
                                        {/* Row 1: Sub-service Name + Schedule/Nights + Formula & Admin Actions */}
                                        <div className="flex flex-wrap items-start justify-between gap-2">
                                          <div className="min-w-0 flex-1 space-y-1">
                                            <div className="flex flex-wrap items-center gap-2">
                                              {isCrewTransportConcept(c.id) ? (
                                                <input
                                                  type="text"
                                                  aria-label={`Ruta ${subIdx + 1} de ${c.title}`}
                                                  value={s.label}
                                                  onChange={(e) =>
                                                    patchSubItem(c.id, s.id, {
                                                      label: e.target.value,
                                                      labelEn: e.target.value,
                                                    })
                                                  }
                                                  placeholder="Ej. hotel - immigration"
                                                  className="w-full max-w-[260px] rounded-md border border-white/15 bg-[#070B10] px-2.5 py-1 text-xs font-semibold text-white focus:border-[#C6A15B] focus:outline-none"
                                                />
                                              ) : (
                                                <span className="text-xs font-semibold text-white leading-snug">
                                                  {s.label}
                                                </span>
                                              )}
                                              {(isCrewHotelConcept(c.id) ||
                                                typeof s.nights === 'number') && (
                                                <label className="inline-flex items-center gap-1.5 rounded-md border border-white/15 bg-[#070B10] px-2 py-0.5 text-[10px] font-semibold text-[#CBD5E1] shrink-0">
                                                  <span className="text-[#8FA0B5]">Noches:</span>
                                                  <input
                                                    type="number"
                                                    min={0}
                                                    step={1}
                                                    aria-label={`Noches de ${s.label}`}
                                                    value={s.nights ?? 1}
                                                    onChange={(e) =>
                                                      patchSubItem(c.id, s.id, {
                                                        nights: Math.max(
                                                          0,
                                                          Math.floor(Number(e.target.value) || 0)
                                                        ),
                                                      })
                                                    }
                                                    className="w-11 bg-transparent text-center font-mono text-xs text-[#E3C890] focus:outline-none tabular-nums"
                                                  />
                                                </label>
                                              )}
                                              {c.id === 'pda-harbor-master' &&
                                                (s.id === 'hm-arrival' ||
                                                  s.id === 'hm-anchorage' ||
                                                  s.id === 'hm-clearance') && (
                                                  <div
                                                    role="group"
                                                    aria-label={`Horario de ${s.label}`}
                                                    className="inline-flex items-center rounded-md border border-white/15 bg-[#070B10] p-0.5 shrink-0"
                                                  >
                                                    <button
                                                      type="button"
                                                      onClick={() =>
                                                        toggleHarborMasterSchedule(
                                                          c.id,
                                                          s.id,
                                                          'ordinario'
                                                        )
                                                      }
                                                      title={
                                                        harborMasterScheduleTariffs.ordinary
                                                          ?.rateAmount
                                                          ? `Horario Ordinario ($${harborMasterScheduleTariffs.ordinary.rateAmount.toLocaleString('en-US', { minimumFractionDigits: 2 })} ${harborMasterScheduleTariffs.ordinary.currency})`
                                                          : 'Aplicar tarifa Ordinaria'
                                                      }
                                                      className={`px-2 py-0.5 rounded text-[10px] font-semibold transition-colors cursor-pointer ${
                                                        (s.scheduleType || 'ordinario') ===
                                                        'ordinario'
                                                          ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/40'
                                                          : 'text-[#8FA0B5] hover:text-white border border-transparent'
                                                      }`}
                                                    >
                                                      Ordinario
                                                    </button>
                                                    <button
                                                      type="button"
                                                      onClick={() =>
                                                        toggleHarborMasterSchedule(
                                                          c.id,
                                                          s.id,
                                                          'extraordinario'
                                                        )
                                                      }
                                                      title={
                                                        harborMasterScheduleTariffs.extraordinary
                                                          ?.rateAmount
                                                          ? `Horario Extraordinario ($${harborMasterScheduleTariffs.extraordinary.rateAmount.toLocaleString('en-US', { minimumFractionDigits: 2 })} ${harborMasterScheduleTariffs.extraordinary.currency})`
                                                          : 'Aplicar tarifa Extraordinaria'
                                                      }
                                                      className={`px-2 py-0.5 rounded text-[10px] font-semibold transition-colors cursor-pointer ${
                                                        s.scheduleType === 'extraordinario'
                                                          ? 'bg-[#C6A15B]/25 text-[#F3D598] border border-[#C6A15B]/55'
                                                          : 'text-[#8FA0B5] hover:text-white border border-transparent'
                                                      }`}
                                                    >
                                                      Extraordinario
                                                    </button>
                                                  </div>
                                                )}
                                            </div>
                                            <div className="text-[11px] text-[#8FA0B5] flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                                              {isCustomFormula && s.customFormula?.trim() ? (
                                                <span
                                                  className="font-mono text-[10px] text-[#E3C890] truncate max-w-full"
                                                  title={s.customFormula}
                                                >
                                                  ƒx {s.customFormula.trim()}
                                                </span>
                                              ) : (
                                                <span>
                                                  {getCalcModeShortLabel(s.calcMode)} · {s.unitLabel}
                                                </span>
                                              )}
                                              {subComputed.isAutoLinkedCrew && (
                                                <span className="text-[#2DD4BF] font-semibold">
                                                  (Auto Crew Change)
                                                </span>
                                              )}
                                              {s.linkedSource && (
                                                <span
                                                  className="text-[#2DD4BF]/85 font-medium truncate"
                                                  title={`Enlazado desde ${s.linkedSource}`}
                                                >
                                                  · {s.linkedSource}
                                                </span>
                                              )}
                                            </div>
                                          </div>

                                          {/* Row Formula + Admin Actions */}
                                          <div className="flex items-center gap-1 shrink-0">
                                            <button
                                              type="button"
                                              onClick={() =>
                                                setFormulaBuilderTarget({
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
                                              className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border text-[10px] font-mono font-bold transition-colors cursor-pointer ${
                                                isCustomFormula
                                                  ? 'border-[#C6A15B]/65 bg-[#C6A15B]/15 text-[#E3C890]'
                                                  : 'border-white/15 bg-[#101A28] text-[#94A3B8] hover:border-[#C6A15B]/50 hover:text-[#E3C890]'
                                              }`}
                                              title="Crear o editar fórmula libre (ON, OFF, Inspectors, Technicians, etc.)"
                                            >
                                              <FunctionSquare className="h-3 w-3" aria-hidden="true" />
                                              fx
                                            </button>
                                            {isAdmin && (
                                              <>
                                                <button
                                                  type="button"
                                                  disabled={subIdx === 0}
                                                  onClick={() => moveSubItem(c.id, subIdx, -1)}
                                                  className="p-1 rounded text-[#64748B] hover:text-white disabled:opacity-25 cursor-pointer"
                                                  title="Subir"
                                                >
                                                  <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                                                </button>
                                                <button
                                                  type="button"
                                                  disabled={subIdx === item.subItems.length - 1}
                                                  onClick={() => moveSubItem(c.id, subIdx, 1)}
                                                  className="p-1 rounded text-[#64748B] hover:text-white disabled:opacity-25 cursor-pointer"
                                                  title="Bajar"
                                                >
                                                  <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                                                </button>
                                                <button
                                                  type="button"
                                                  onClick={() => setEditingConcept(c)}
                                                  className="p-1 rounded text-[#94A3B8] hover:text-[#C6A15B] cursor-pointer"
                                                  title="Editar sub-servicio y concepto"
                                                >
                                                  <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                                                </button>
                                                <button
                                                  type="button"
                                                  onClick={() => deleteSubItem(c.id, s.id)}
                                                  className="p-1 rounded text-[#64748B] hover:text-rose-400 cursor-pointer"
                                                  title="Eliminar sub-servicio"
                                                >
                                                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                                                </button>
                                              </>
                                            )}
                                            {!isAdmin && isCrewTransportConcept(c.id) && (
                                              <button
                                                type="button"
                                                onClick={() => deleteSubItem(c.id, s.id)}
                                                className="p-1 rounded text-[#64748B] hover:text-rose-400 cursor-pointer"
                                                title="Eliminar ruta"
                                              >
                                                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                                              </button>
                                            )}
                                          </div>
                                        </div>

                                        {/* Row 2: Clean 3-column Numeric Bar (Tarifa | Cantidad | Subtotal USD) */}
                                        <div className="pt-2 border-t border-white/8 grid grid-cols-3 gap-3 items-end">
                                          <div>
                                            <div className="text-[10px] font-semibold text-[#64748B] mb-1">
                                              Tarifa ({c.currency})
                                            </div>
                                            <input
                                              type="number"
                                              step="any"
                                              aria-label={`Tarifa de ${s.label}`}
                                              value={s.rate}
                                              onChange={(e) =>
                                                patchSubItem(c.id, s.id, {
                                                  rate: Number(e.target.value) || 0,
                                                })
                                              }
                                              className="w-full h-8 rounded-lg border border-white/15 bg-[#070B10] px-2.5 text-right font-mono text-xs text-white tabular-nums focus:border-[#C6A15B] focus:outline-none"
                                            />
                                          </div>

                                          <div>
                                            <div className="text-[10px] font-semibold text-[#64748B] mb-1 text-center">
                                              Cantidad
                                            </div>
                                            <div className="flex items-center justify-center gap-1">
                                              <button
                                                type="button"
                                                aria-label={`Disminuir cantidad de ${s.label}`}
                                                onClick={() =>
                                                  patchSubItem(c.id, s.id, {
                                                    qty: Math.max(0, effQty - 1),
                                                    manualQtyOverride: !isCustomFormula,
                                                  })
                                                }
                                                className="h-8 w-8 rounded-md border border-white/15 bg-[#101A28] hover:bg-[#19283D] flex items-center justify-center text-[#CBD5E1] cursor-pointer shrink-0"
                                              >
                                                <Minus className="h-3 w-3" aria-hidden="true" />
                                              </button>
                                              <input
                                                type="number"
                                                min={0}
                                                step="any"
                                                aria-label={`Cantidad de ${s.label}`}
                                                value={effQty}
                                                onChange={(e) =>
                                                  patchSubItem(c.id, s.id, {
                                                    qty: Math.max(0, Number(e.target.value) || 0),
                                                    manualQtyOverride: !isCustomFormula,
                                                  })
                                                }
                                                className="w-14 h-8 rounded-md border border-white/15 bg-[#070B10] text-center font-mono text-xs text-white tabular-nums focus:border-[#C6A15B] focus:outline-none"
                                              />
                                              <button
                                                type="button"
                                                aria-label={`Aumentar cantidad de ${s.label}`}
                                                onClick={() =>
                                                  patchSubItem(c.id, s.id, {
                                                    qty: effQty + 1,
                                                    manualQtyOverride: !isCustomFormula,
                                                  })
                                                }
                                                className="h-8 w-8 rounded-md border border-white/15 bg-[#101A28] hover:bg-[#19283D] flex items-center justify-center text-[#CBD5E1] cursor-pointer shrink-0"
                                              >
                                                <Plus className="h-3 w-3" aria-hidden="true" />
                                              </button>
                                            </div>
                                          </div>

                                          <div className="text-right">
                                            <div className="text-[10px] font-semibold text-[#64748B] mb-1">
                                              Subtotal USD
                                            </div>
                                            <div className="h-8 flex items-center justify-end font-mono text-sm font-bold text-[#C6A15B] tabular-nums whitespace-nowrap">
                                              {subComputed.amountUsd > 0
                                                ? fmtUsd(subComputed.amountUsd)
                                                : '-'}
                                            </div>
                                          </div>
                                        </div>
                                      </div>
                                    );
                                  })}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
                  </>
                )}
              </div>
              );
            }))}
          </div>
              </>
            );
          })()}

          {/* 5. Bottom Grand Total Estimate Bar */}
          <div className="bg-[#101B2B] border-t border-white/10 text-white px-5 sm:px-7 py-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-baseline gap-2.5">
              <span className="text-sm font-bold">Grand Total Estimate:</span>
              <span className="font-mono text-xs text-[#2DD4BF] tabular-nums">
                (ROE {form.roe.toFixed(2)} · {fmtMxn(calc.grandTotalMxn)} MXN)
              </span>
            </div>
            <div className="font-mono text-lg sm:text-xl font-bold text-[#C6A15B] tabular-nums">
              USD {fmtUsd(calc.grandTotalUsd)}
            </div>
          </div>
        </div>

        {/* ==================== RIGHT COLUMN (50%): DATOS DE LA PDA + CREW CHANGE MENU ==================== */}
        <aside className="min-w-0 rounded-2xl border border-white/10 bg-[#0C131D] shadow-xl lg:sticky lg:top-20 overflow-hidden">
          {/* Card Header */}
          <div className="px-5 sm:px-6 py-4 border-b border-white/10 bg-[#101A28] flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Calculator className="h-4 w-4 text-[#C6A15B]" aria-hidden="true" />
              <h2 className="text-base font-bold text-white">Datos de la PDA</h2>
            </div>
            {isAdmin && (
              <button
                type="button"
                id="pda-admin-edit-btn"
                onClick={() => setAdminModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-semibold rounded-lg border border-[#C6A15B]/40 bg-[#C6A15B]/10 text-[#E3C890] hover:bg-[#C6A15B]/20 cursor-pointer whitespace-nowrap"
              >
                <SlidersHorizontal className="h-3 w-3" aria-hidden="true" />
                Editar desplegables y rubros
              </button>
            )}
          </div>

          {/* Segmented Mode Switcher: Gastos Básicos | Menú Alterno Crew Change */}
          <div className="px-5 sm:px-6 pt-4">
            <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#070B10] border border-white/10">
              <button
                type="button"
                id="pda-sidebar-basic-tab"
                onClick={() => setSidebarMode('basic')}
                className={`py-2 px-3 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                  sidebarMode === 'basic'
                    ? 'bg-[#131E2E] text-white border border-white/15'
                    : 'text-[#8FA0B5] hover:text-white'
                }`}
              >
                Gastos Básicos
              </button>
              <button
                type="button"
                id="pda-sidebar-crew-tab"
                onClick={() => setSidebarMode('crew')}
                className={`py-2 px-3 text-xs font-semibold rounded-lg transition-colors cursor-pointer inline-flex items-center justify-center gap-1.5 ${
                  sidebarMode === 'crew'
                    ? 'bg-[#C6A15B] text-[#070B10]'
                    : 'text-[#8FA0B5] hover:text-white'
                }`}
              >
                <Users className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Crew Change</span>
                {crewTotalCount > 0 && (
                  <span
                    className={`font-mono text-[11px] tabular-nums ${
                      sidebarMode === 'crew' ? 'text-[#070B10]' : 'text-[#C6A15B]'
                    }`}
                  >
                    ({crewTotalCount})
                  </span>
                )}
              </button>
            </div>
          </div>

          {/* Dedicated Prominent CLS Agreement Selector (Applies all CLS tariffs automatically) */}
          <div className="px-5 sm:px-6 pt-4">
            <div
              className={`rounded-xl border p-3.5 space-y-2.5 transition-colors ${
                activeClsClient
                  ? 'border-[#2DD4BF]/45 bg-[#2DD4BF]/[0.06]'
                  : 'border-[#C6A15B]/30 bg-[#070B10]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="pda-field-cls-tariff"
                  className="text-[11px] font-bold uppercase tracking-wider text-[#E3C890] inline-flex items-center gap-1.5"
                >
                  <Handshake className="h-3.5 w-3.5 text-[#C6A15B]" aria-hidden="true" />
                  Escoger Acuerdo CLS
                </label>
                {activeClsClient ? (
                  <span className="text-[11px] font-semibold text-[#2DD4BF]">
                    {activeClsTariffs.length} tarifa{activeClsTariffs.length === 1 ? '' : 's'} aplicada
                    {activeClsTariffs.length === 1 ? '' : 's'}
                  </span>
                ) : (
                  <span className="text-[11px] text-[#8FA0B5]">Tarifa directa</span>
                )}
              </div>
              <select
                id="pda-field-cls-tariff"
                value={form.clsClientId || 'cls-direct'}
                onChange={(e) => handleSelectClsInPda(e.target.value)}
                className="w-full rounded-lg border border-white/15 bg-[#0C131D] px-3 py-2 text-xs font-semibold text-white focus:border-[#C6A15B] focus:outline-none cursor-pointer"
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
                <div className="pt-0.5 flex flex-wrap gap-1.5">
                  {activeClsTariffs.slice(0, 6).map((t) => (
                    <span
                      key={t.id}
                      className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-[#0C131D] border border-white/10 text-[11px] text-[#CBD5E1]"
                      title={`${t.chapter} — ${t.optic || t.conceptEs}`}
                    >
                      <span className="truncate max-w-[160px]">{t.optic || t.chapter}</span>
                      <span className="font-mono font-bold text-[#2DD4BF] tabular-nums">
                        ${(t.rateAmount ?? 0).toLocaleString('en-US')}
                      </span>
                    </span>
                  ))}
                  {activeClsTariffs.length > 6 && (
                    <span className="text-[11px] text-[#8FA0B5] self-center">
                      +{activeClsTariffs.length - 6} más
                    </span>
                  )}
                </div>
              )}
            </div>
          </div>

          {sidebarMode === 'basic' ? (
            <div className="p-5 sm:p-6 space-y-4">
              {/* ====== EXACT FIELD ORDER REQUESTED BY USER ====== */}
              {/* 1. PRODUCTO (WITH AUTOMATIC RECALL OF LAST SAVED PDA FOR THAT PRODUCT) */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label
                    htmlFor="pda-field-product"
                    className="text-[11px] font-bold text-[#CBD5E1]"
                  >
                    {L.product}
                  </label>
                  <div className="flex items-center gap-2">
                    {latestRecordByProduct.size > 0 && (
                      <span className="text-[10px] font-medium text-[#2DD4BF]">
                        Auto-carga activa
                      </span>
                    )}
                    <input
                      type="checkbox"
                      checked={form.visibility.product}
                      onChange={() => toggleVisibility('product')}
                      title="Mostrar en PDF"
                      className="h-3.5 w-3.5 accent-[#C6A15B] cursor-pointer"
                    />
                  </div>
                </div>
                <input
                  id="pda-field-product"
                  list="pda-products-datalist"
                  type="text"
                  value={form.product}
                  onChange={(e) => handleProductChange(e.target.value)}
                  placeholder="Seleccione o escriba producto (ej. VEG OIL, CARGO PROJECT...)"
                  className="w-full rounded-xl border border-white/15 bg-[#070B10] px-3 py-2 text-xs font-semibold text-white placeholder-[#64748B] focus:border-[#C6A15B] focus:outline-none"
                />
                <datalist id="pda-products-datalist">
                  {allProductOptions.map((p) => (
                    <option key={p} value={p} />
                  ))}
                </datalist>

                {/* Saved product quick-load chips (when DB has saved products) */}
                {latestRecordByProduct.size > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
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
                              applySavedRecordToWorkspace(
                                rec,
                                `Cargada última PDA de ${rec.product} (${rec.vesselName} · ${rec.portName}).`
                              )
                            }
                            className={`px-2 py-1 rounded-lg text-[10px] font-semibold border transition-colors cursor-pointer ${
                              isCurrent
                                ? 'border-[#C6A15B]/60 bg-[#C6A15B]/15 text-[#E3C890]'
                                : 'border-white/10 bg-[#080D14] text-[#94A3B8] hover:text-white hover:border-white/25'
                            }`}
                            title={`Cargar última PDA de ${rec.product} (${rec.vesselName})`}
                          >
                            {rec.product}
                          </button>
                        );
                      })}
                  </div>
                )}

                {/* Auto-loaded product notification strip */}
                {autoLoadedRecord && (
                  <div
                    id="pda-autoload-banner"
                    className="mt-2 rounded-xl border border-[#2DD4BF]/30 bg-[#2DD4BF]/8 px-3 py-2 text-[11px] text-[#99F6E4] flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0 flex items-center gap-1.5">
                      <Sparkles className="h-3.5 w-3.5 text-[#2DD4BF] shrink-0" aria-hidden="true" />
                      <span className="truncate">
                        Base: <strong>{autoLoadedRecord.vesselName}</strong> ·{' '}
                        {autoLoadedRecord.portName}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={handleStartFreshPda}
                      className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#E3C890] hover:underline shrink-0 cursor-pointer"
                      title="Iniciar desde cero con tarifas del puerto actual"
                    >
                      <RotateCcw className="h-3 w-3" aria-hidden="true" />
                      Limpiar
                    </button>
                  </div>
                )}
              </div>

              {/* 2. TIPO DE BUQUE + 3. PROPÓSITO */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label
                      htmlFor="pda-field-vtype"
                      className="text-[11px] font-bold text-[#94A3B8] truncate"
                    >
                      {L.vesselType}
                    </label>
                    <input
                      type="checkbox"
                      checked={form.visibility.vesselType}
                      onChange={() => toggleVisibility('vesselType')}
                      className="h-3.5 w-3.5 accent-[#C6A15B] cursor-pointer"
                    />
                  </div>
                  <select
                    id="pda-field-vtype"
                    value={form.vesselType}
                    onChange={(e) => updateForm({ vesselType: e.target.value }, true)}
                    className="w-full rounded-xl border border-white/15 bg-[#070B10] px-2.5 py-2 text-xs font-medium text-white focus:border-[#C6A15B] focus:outline-none"
                  >
                    {config.vesselTypes.map((vt) => (
                      <option key={vt} value={vt}>
                        {vt}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label
                      htmlFor="pda-field-purpose"
                      className="text-[11px] font-bold text-[#94A3B8] truncate"
                    >
                      {L.purpose}
                    </label>
                    <input
                      type="checkbox"
                      checked={form.visibility.purpose}
                      onChange={() => toggleVisibility('purpose')}
                      className="h-3.5 w-3.5 accent-[#C6A15B] cursor-pointer"
                    />
                  </div>
                  <select
                    id="pda-field-purpose"
                    value={form.purpose}
                    onChange={(e) =>
                      handlePortOrTerminalOrPurposeChange({ purpose: e.target.value }, false)
                    }
                    className="w-full rounded-xl border border-white/15 bg-[#070B10] px-2.5 py-2 text-xs font-medium text-white focus:border-[#C6A15B] focus:outline-none"
                  >
                    {config.purposes.map((pu) => (
                      <option key={pu} value={pu}>
                        {pu}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* 4. PUERTO + 5. TERMINAL */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label
                      htmlFor="pda-field-port"
                      className="text-[11px] font-bold text-[#94A3B8] truncate"
                    >
                      {L.port}
                    </label>
                    <input
                      type="checkbox"
                      checked={form.visibility.port}
                      onChange={() => toggleVisibility('port')}
                      className="h-3.5 w-3.5 accent-[#C6A15B] cursor-pointer"
                    />
                  </div>
                  <select
                    id="pda-field-port"
                    value={form.portId}
                    onChange={(e) =>
                      handlePortOrTerminalOrPurposeChange(
                        { portId: e.target.value, terminalId: 'all' },
                        true
                      )
                    }
                    className="w-full rounded-xl border border-white/15 bg-[#070B10] px-2.5 py-2 text-xs font-medium text-white focus:border-[#C6A15B] focus:outline-none"
                  >
                    {selectablePorts.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label
                      htmlFor="pda-field-terminal"
                      className="text-[11px] font-bold text-[#94A3B8] truncate"
                    >
                      {L.terminal}
                    </label>
                    <input
                      type="checkbox"
                      checked={form.visibility.terminal}
                      onChange={() => toggleVisibility('terminal')}
                      className="h-3.5 w-3.5 accent-[#C6A15B] cursor-pointer"
                    />
                  </div>
                  <select
                    id="pda-field-terminal"
                    value={form.terminalId}
                    onChange={(e) =>
                      handlePortOrTerminalOrPurposeChange({ terminalId: e.target.value }, true)
                    }
                    className="w-full rounded-xl border border-white/15 bg-[#070B10] px-2.5 py-2 text-xs font-medium text-white focus:border-[#C6A15B] focus:outline-none"
                  >
                    <option value="all">-- Todas / General del Puerto --</option>
                    {scopedTerminals.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* 6. PRINCIPAL + 7. INVOICE */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label
                      htmlFor="pda-field-principal"
                      className="text-[11px] font-bold text-[#94A3B8] truncate"
                    >
                      {L.principal}
                    </label>
                    <input
                      type="checkbox"
                      checked={form.visibility.principal}
                      onChange={() => toggleVisibility('principal')}
                      className="h-3.5 w-3.5 accent-[#C6A15B] cursor-pointer"
                    />
                  </div>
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
                      updateForm(
                        {
                          principal: val,
                          clsClientId: nextClsId,
                        },
                        clsChanged
                      );
                    }}
                    className="w-full rounded-xl border border-white/15 bg-[#070B10] px-2.5 py-2 text-xs font-medium text-white focus:border-[#C6A15B] focus:outline-none"
                  />
                  <datalist id="pda-cls-datalist">
                    {clsClients.map((cl) => (
                      <option key={cl.id} value={cl.name} />
                    ))}
                  </datalist>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label
                      htmlFor="pda-field-invoice"
                      className="text-[11px] font-bold text-[#94A3B8] truncate"
                    >
                      {L.invoice}
                    </label>
                    <input
                      type="checkbox"
                      checked={form.visibility.invoice}
                      onChange={() => toggleVisibility('invoice')}
                      className="h-3.5 w-3.5 accent-[#C6A15B] cursor-pointer"
                    />
                  </div>
                  <input
                    id="pda-field-invoice"
                    type="text"
                    value={form.invoiceNumber}
                    onChange={(e) => updateForm({ invoiceNumber: e.target.value })}
                    className="w-full rounded-xl border border-white/15 bg-[#070B10] px-2.5 py-2 text-xs font-mono text-white focus:border-[#C6A15B] focus:outline-none"
                  />
                </div>
              </div>

              {/* 8. BUQUE */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label
                    htmlFor="pda-field-vessel"
                    className="text-[11px] font-bold text-[#94A3B8]"
                  >
                    {L.vessel}
                  </label>
                  <input
                    type="checkbox"
                    checked={form.visibility.vessel}
                    onChange={() => toggleVisibility('vessel')}
                    className="h-3.5 w-3.5 accent-[#C6A15B] cursor-pointer"
                  />
                </div>
                <input
                  id="pda-field-vessel"
                  type="text"
                  value={form.vesselName}
                  onChange={(e) => updateForm({ vesselName: e.target.value })}
                  placeholder="Nombre del buque (Ej. HYUNDAI DUBAI)"
                  className="w-full rounded-xl border border-white/15 bg-[#070B10] px-3 py-2 text-xs font-semibold text-white placeholder-[#64748B] focus:border-[#C6A15B] focus:outline-none"
                />
              </div>

              {/* 9. DWT | 10. GRT | 11. LOA | 12. BEAM */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label
                      htmlFor="pda-field-dwt"
                      className="text-[11px] font-bold text-[#94A3B8] truncate"
                    >
                      {L.dwt}
                    </label>
                    <input
                      type="checkbox"
                      checked={form.visibility.dwt}
                      onChange={() => toggleVisibility('dwt')}
                      className="h-3.5 w-3.5 accent-[#C6A15B] cursor-pointer"
                    />
                  </div>
                  <input
                    id="pda-field-dwt"
                    type="number"
                    value={form.dwt}
                    onChange={(e) => updateForm({ dwt: Number(e.target.value) || 0 })}
                    className="w-full rounded-xl border border-white/15 bg-[#070B10] px-3 py-2 font-mono text-xs text-white tabular-nums focus:border-[#C6A15B] focus:outline-none"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label
                      htmlFor="pda-field-grt"
                      className="text-[11px] font-bold text-[#94A3B8] truncate"
                    >
                      {L.grt}
                    </label>
                    <input
                      type="checkbox"
                      checked={form.visibility.grt}
                      onChange={() => toggleVisibility('grt')}
                      className="h-3.5 w-3.5 accent-[#C6A15B] cursor-pointer"
                    />
                  </div>
                  <input
                    id="pda-field-grt"
                    type="number"
                    value={form.grt}
                    onChange={(e) => updateForm({ grt: Number(e.target.value) || 0 }, true)}
                    className="w-full rounded-xl border border-white/15 bg-[#070B10] px-3 py-2 font-mono text-xs text-white tabular-nums focus:border-[#C6A15B] focus:outline-none"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label
                      htmlFor="pda-field-loa"
                      className="text-[11px] font-bold text-[#94A3B8] truncate"
                    >
                      {L.loa}
                    </label>
                    <input
                      type="checkbox"
                      checked={form.visibility.loa}
                      onChange={() => toggleVisibility('loa')}
                      className="h-3.5 w-3.5 accent-[#C6A15B] cursor-pointer"
                    />
                  </div>
                  <input
                    id="pda-field-loa"
                    type="number"
                    step="any"
                    value={form.loa}
                    onChange={(e) => updateForm({ loa: Number(e.target.value) || 0 })}
                    className="w-full rounded-xl border border-white/15 bg-[#070B10] px-3 py-2 font-mono text-xs text-white tabular-nums focus:border-[#C6A15B] focus:outline-none"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label
                      htmlFor="pda-field-beam"
                      className="text-[11px] font-bold text-[#94A3B8] truncate"
                    >
                      {L.beam}
                    </label>
                    <input
                      type="checkbox"
                      checked={form.visibility.beam}
                      onChange={() => toggleVisibility('beam')}
                      className="h-3.5 w-3.5 accent-[#C6A15B] cursor-pointer"
                    />
                  </div>
                  <input
                    id="pda-field-beam"
                    type="number"
                    step="any"
                    value={form.beam}
                    onChange={(e) => updateForm({ beam: Number(e.target.value) || 0 })}
                    className="w-full rounded-xl border border-white/15 bg-[#070B10] px-3 py-2 font-mono text-xs text-white tabular-nums focus:border-[#C6A15B] focus:outline-none"
                  />
                </div>
              </div>

              {/* 13. QUANTITY | 14. OPS RATE | 15. PORT STAY */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label
                      htmlFor="pda-field-qty"
                      className="text-[11px] font-bold text-[#94A3B8] truncate"
                    >
                      {L.quantity}
                    </label>
                    <input
                      type="checkbox"
                      checked={form.visibility.quantity}
                      onChange={() => toggleVisibility('quantity')}
                      className="h-3.5 w-3.5 accent-[#C6A15B] cursor-pointer"
                    />
                  </div>
                  <div className="flex gap-1.5">
                    <input
                      id="pda-field-qty"
                      type="number"
                      step="any"
                      value={form.quantity}
                      onChange={(e) =>
                        updateForm({
                          quantity: Number(e.target.value) || 0,
                          manualPortStay: false,
                        })
                      }
                      className="w-full min-w-0 rounded-xl border border-white/15 bg-[#070B10] px-3 py-2 font-mono text-xs text-white tabular-nums focus:border-[#C6A15B] focus:outline-none"
                    />
                    <select
                      aria-label="Unidad de cantidad"
                      value={form.quantityUnit}
                      onChange={(e) => updateForm({ quantityUnit: e.target.value })}
                      className="rounded-xl border border-white/15 bg-[#101A28] px-2 py-1 text-[11px] font-semibold text-[#CBD5E1] shrink-0"
                    >
                      <option value="MT">MT</option>
                      <option value="CBM">CBM</option>
                      <option value="UNITS">U</option>
                    </select>
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label
                      htmlFor="pda-field-rate"
                      className="text-[11px] font-bold text-[#94A3B8] truncate"
                    >
                      {L.opsRate}
                    </label>
                    <input
                      type="checkbox"
                      checked={form.visibility.opsRate}
                      onChange={() => toggleVisibility('opsRate')}
                      className="h-3.5 w-3.5 accent-[#C6A15B] cursor-pointer"
                    />
                  </div>
                  <input
                    id="pda-field-rate"
                    type="number"
                    step="any"
                    value={form.opsRate}
                    onChange={(e) =>
                      updateForm({
                        opsRate: Number(e.target.value) || 0,
                        manualPortStay: false,
                      })
                    }
                    className="w-full rounded-xl border border-white/15 bg-[#070B10] px-3 py-2 font-mono text-xs text-white tabular-nums focus:border-[#C6A15B] focus:outline-none"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label
                      htmlFor="pda-field-stay"
                      className="text-[11px] font-bold text-[#94A3B8] truncate"
                    >
                      {L.portStay}
                    </label>
                    <input
                      type="checkbox"
                      checked={form.visibility.portStay}
                      onChange={() => toggleVisibility('portStay')}
                      className="h-3.5 w-3.5 accent-[#C6A15B] cursor-pointer"
                    />
                  </div>
                  <input
                    id="pda-field-stay"
                    type="number"
                    step="any"
                    value={calc.effectivePortStayHours}
                    onChange={(e) =>
                      updateForm({
                        portStayHours: Math.max(0, Number(e.target.value) || 0),
                        manualPortStay: true,
                      })
                    }
                    className="w-full rounded-xl border border-white/15 bg-[#070B10] px-3 py-2 font-mono text-xs text-white tabular-nums focus:border-[#C6A15B] focus:outline-none"
                  />
                </div>
              </div>

              {/* Product x Port Operational Rate Auto-Calc Strip */}
              <div
                id="pda-ops-rate-strip"
                className="rounded-xl border border-white/10 bg-[#080D14] px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px]"
              >
                <div className="min-w-0 flex items-center gap-1.5">
                  <Gauge
                    className={`h-3.5 w-3.5 shrink-0 ${
                      matchedOpsRate ? 'text-[#2DD4BF]' : 'text-[#C6A15B]'
                    }`}
                    aria-hidden="true"
                  />
                  {matchedOpsRate ? (
                    <span className="text-[#99F6E4] truncate">
                      Rate guardado ({matchedOpsRate.record.portName}):{' '}
                      <strong className="font-mono text-white">
                        {matchedOpsRate.record.opsRate} {matchedOpsRate.record.opsRateUnit}
                      </strong>
                    </span>
                  ) : (
                    <span className="text-[#94A3B8] truncate">
                      Sin rate guardado para {form.product || 'producto'} en{' '}
                      {activePort?.name || 'puerto'}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {(!matchedOpsRate ||
                    Math.abs(matchedOpsRate.record.opsRate - form.opsRate) > 0.001) && (
                    <button
                      type="button"
                      id="pda-save-ops-rate-btn"
                      disabled={savingOpsRate || !(form.opsRate > 0) || !form.product.trim()}
                      onClick={() => void handleQuickSaveCurrentOpsRate()}
                      className="px-2 py-1 text-[10px] font-semibold rounded-lg border border-[#2DD4BF]/40 bg-[#2DD4BF]/12 text-[#2DD4BF] hover:bg-[#2DD4BF]/22 disabled:opacity-50 cursor-pointer"
                    >
                      {savingOpsRate
                        ? '...'
                        : matchedOpsRate
                          ? 'Actualizar rate'
                          : 'Guardar rate'}
                    </button>
                  )}
                  <button
                    type="button"
                    id="pda-open-ops-rates-modal"
                    onClick={() => setOpsRatesModalOpen(true)}
                    className="text-[10px] font-semibold text-[#C6A15B] hover:underline cursor-pointer"
                  >
                    Rates ({opsRates.length})
                  </button>
                </div>
              </div>

              {/* 16. ROE + 17. ETA */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label
                      htmlFor="pda-field-roe"
                      className="text-[11px] font-bold text-[#94A3B8] truncate"
                    >
                      {L.roe}
                    </label>
                    <input
                      type="checkbox"
                      checked={form.visibility.roe}
                      onChange={() => toggleVisibility('roe')}
                      className="h-3.5 w-3.5 accent-[#C6A15B] cursor-pointer"
                    />
                  </div>
                  <input
                    id="pda-field-roe"
                    type="number"
                    step="0.01"
                    min="0.01"
                    value={form.roe}
                    onChange={(e) => updateForm({ roe: Number(e.target.value) || 19.5 })}
                    className="w-full rounded-xl border border-white/15 bg-[#070B10] px-3 py-2 font-mono text-xs font-semibold text-white tabular-nums focus:border-[#C6A15B] focus:outline-none"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label
                      htmlFor="pda-field-eta"
                      className="text-[11px] font-bold text-[#94A3B8] truncate"
                    >
                      {L.eta}
                    </label>
                    <input
                      type="checkbox"
                      checked={form.visibility.eta}
                      onChange={() => toggleVisibility('eta')}
                      className="h-3.5 w-3.5 accent-[#C6A15B] cursor-pointer"
                    />
                  </div>
                  <input
                    id="pda-field-eta"
                    type="text"
                    value={form.eta}
                    onChange={(e) => updateForm({ eta: e.target.value })}
                    placeholder="TBAD / Fecha"
                    className="w-full rounded-xl border border-white/15 bg-[#070B10] px-3 py-2 text-xs font-medium text-white placeholder-[#64748B] focus:border-[#C6A15B] focus:outline-none"
                  />
                </div>
              </div>

              {/* Admin Custom Extra Fields */}
              {form.customFields.length > 0 && (
                <div className="pt-2 border-t border-white/10 space-y-2.5">
                  {form.customFields.map((cf, idx) => (
                    <div key={cf.id}>
                      <div className="flex items-center justify-between mb-1">
                        <label className="text-[11px] font-bold text-[#94A3B8]">{cf.label}</label>
                        <input
                          type="checkbox"
                          checked={cf.visible}
                          onChange={() => {
                            const next = [...form.customFields];
                            next[idx] = { ...cf, visible: !cf.visible };
                            updateForm({ customFields: next });
                          }}
                          className="h-3.5 w-3.5 accent-[#C6A15B] cursor-pointer"
                        />
                      </div>
                      <input
                        type="text"
                        value={cf.value}
                        onChange={(e) => {
                          const next = [...form.customFields];
                          next[idx] = { ...cf, value: e.target.value };
                          updateForm({ customFields: next });
                        }}
                        className="w-full rounded-xl border border-white/15 bg-[#070B10] px-3 py-1.5 text-xs text-white"
                      />
                    </div>
                  ))}
                </div>
              )}

              {/* Utility Footer: Tug Hours + Resync Official Rates */}
              <div className="pt-3 border-t border-white/10 flex items-center justify-between gap-2">
                <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#94A3B8]">
                  <span>Hrs remolque:</span>
                  <input
                    type="number"
                    step="0.5"
                    min="0.5"
                    value={form.tugHours}
                    onChange={(e) => updateForm({ tugHours: Number(e.target.value) || 2 })}
                    className="w-14 rounded-lg border border-white/15 bg-[#070B10] px-2 py-1 font-mono text-xs text-center text-white tabular-nums"
                  />
                </label>
                <button
                  type="button"
                  onClick={() => {
                    syncTariffsFromDatabase(form);
                    onNotify(
                      `Tarifas sincronizadas con base oficial de ${activePort?.name || 'puerto'}.`
                    );
                  }}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-semibold rounded-lg border border-white/15 bg-[#101A28] text-[#E2E8F0] hover:border-[#C6A15B]/50 cursor-pointer"
                >
                  <RefreshCw className="h-3 w-3 text-[#C6A15B]" aria-hidden="true" />
                  Sincronizar tarifas
                </button>
              </div>

              {/* Compact Recent PDAs Strip with Link to Control de PDA */}
              <div className="rounded-xl border border-white/10 bg-[#080D14] p-3 space-y-2">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-bold text-white inline-flex items-center gap-1.5">
                    <History className="h-3.5 w-3.5 text-[#C6A15B]" aria-hidden="true" />
                    Últimas PDAs guardadas ({savedRecords.length})
                  </span>
                  <button
                    type="button"
                    onClick={onOpenPdaControl}
                    className="text-[11px] font-semibold text-[#C6A15B] hover:underline cursor-pointer"
                  >
                    Ver Control PDA →
                  </button>
                </div>
                {savedRecords.length === 0 ? (
                  <p className="text-[11px] text-[#64748B] leading-relaxed">
                    Al guardar con &ldquo;Guardar PDA / Drive&rdquo;, quedará registrada por producto para cargarse automáticamente la próxima vez.
                  </p>
                ) : (
                  <div className="space-y-1 max-h-32 overflow-y-auto pr-1">
                    {savedRecords.slice(0, 5).map((rec) => (
                      <div
                        key={rec.id}
                        className="flex items-center justify-between gap-2 rounded-lg bg-[#0C131D] border border-white/8 px-2.5 py-1.5 text-[11px]"
                      >
                        <button
                          type="button"
                          onClick={() =>
                            applySavedRecordToWorkspace(
                              rec,
                              `Cargada PDA "${rec.vesselName} · ${rec.product}".`
                            )
                          }
                          className="text-left min-w-0 flex-1 hover:text-[#E3C890] cursor-pointer"
                        >
                          <div className="font-semibold text-white truncate">
                            {rec.vesselName} ·{' '}
                            <span className="text-[#2DD4BF]">{rec.product}</span>
                          </div>
                          <div className="text-[10px] text-[#8FA0B5] font-mono tabular-nums">
                            {rec.portName} · {fmtUsd(rec.totalUsd)}
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteSavedRecord(rec.id)}
                          aria-label={`Eliminar ${rec.vesselName}`}
                          className="p-1 text-[#64748B] hover:text-rose-400 cursor-pointer"
                        >
                          <Trash2 className="h-3 w-3" aria-hidden="true" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : (
            /* ==================== ALTERNATE MENU: CREW CHANGE ==================== */
            <div className="p-5 sm:p-6 space-y-4">
              <div className="rounded-xl border border-[#C6A15B]/30 bg-[#C6A15B]/8 p-3.5 text-xs text-[#E3C890] leading-relaxed">
                Indique la cantidad de personal que sube o baja. Estos valores se multiplican automáticamente en las fórmulas de <strong>Crew Charges</strong>, <strong>Husbandry Charges</strong> y <strong>DNR Migración</strong>.
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {(
                  [
                    {
                      key: 'crewOn' as const,
                      label: L.crewOn,
                      hint: 'ON-Signers y Permiso/Visa INM',
                      value: form.crewOn,
                    },
                    {
                      key: 'crewOff' as const,
                      label: L.crewOff,
                      hint: 'OFF-Signers, Visa INM y DNR',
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
                  ]
                ).map((item) => (
                  <div
                    key={item.key}
                    className="rounded-xl border border-white/10 bg-[#080D14] p-3.5 flex flex-col justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-white">{item.label}</div>
                      <div className="text-[11px] text-[#8FA0B5] mt-0.5">{item.hint}</div>
                    </div>
                    <div className="flex items-center justify-end gap-1.5 shrink-0">
                      <button
                        type="button"
                        aria-label={`Restar ${item.label}`}
                        onClick={() => updateCrewCounter(item.key, item.value - 1)}
                        className="h-8 w-8 rounded-lg border border-white/15 bg-[#101A28] hover:bg-[#19283D] flex items-center justify-center text-white cursor-pointer"
                      >
                        <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      <input
                        type="number"
                        min={0}
                        id={`pda-crew-${item.key}`}
                        aria-label={item.label}
                        value={item.value}
                        onChange={(e) => updateCrewCounter(item.key, Number(e.target.value))}
                        className="w-16 h-8 rounded-lg border border-white/15 bg-[#070B10] text-center font-mono text-sm font-bold text-white tabular-nums focus:border-[#C6A15B] focus:outline-none"
                      />
                      <button
                        type="button"
                        aria-label={`Sumar ${item.label}`}
                        onClick={() => updateCrewCounter(item.key, item.value + 1)}
                        className="h-8 w-8 rounded-lg border border-white/15 bg-[#101A28] hover:bg-[#19283D] flex items-center justify-center text-white cursor-pointer"
                      >
                        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              {/* Auto-calculated Crew + Husbandry Live Summary */}
              <div className="rounded-xl border border-white/10 bg-[#080D14] p-3.5 grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#94A3B8] font-medium">Crew Charges:</span>
                  <span className="font-mono font-bold text-[#C6A15B] tabular-nums">
                    {fmtUsd(calc.rubros.find((r) => r.rubro.id === 'crew')?.subtotalUsd || 0)}
                  </span>
                </div>
                <div className="flex items-center justify-between text-xs sm:border-l sm:border-white/10 sm:pl-3">
                  <span className="text-[#94A3B8] font-medium">Husbandry Charges:</span>
                  <span className="font-mono font-bold text-[#C6A15B] tabular-nums">
                    {fmtUsd(calc.rubros.find((r) => r.rubro.id === 'husbandry')?.subtotalUsd || 0)}
                  </span>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    updateCrewCounter('crewOn', 0);
                    updateCrewCounter('crewOff', 0);
                    updateCrewCounter('inspectors', 0);
                    updateCrewCounter('technicians', 0);
                  }}
                  className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-white/15 bg-[#101A28] text-[#CBD5E1] hover:text-white cursor-pointer"
                >
                  Reiniciar a 0
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setForm((prev) => ({
                      ...prev,
                      enabledRubros: {
                        port: true,
                        agency: true,
                        ...(prev.enabledRubros || {}),
                        crew: true,
                        husbandry: true,
                      },
                    }));
                    setExpandedRubroIds((prev) => ({
                      ...prev,
                      crew: true,
                      husbandry: true,
                    }));
                    setExpandedConceptIds((prev) => ({
                      ...prev,
                      'pda-crew-main': true,
                      'pda-husbandry-main': true,
                    }));
                    setSidebarMode('basic');
                  }}
                  className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#C6A15B] text-[#070B10] hover:bg-[#D5B26E] cursor-pointer"
                >
                  Ver desglose en PDA
                </button>
              </div>
            </div>
          )}
        </aside>
      </div>

      {/* Save PDA to Database + Master Google Sheet + Google Drive PDF Modal */}
      <PdaSaveDriveModal
        open={saveDriveModalOpen}
        role={role}
        filename={officialFilename}
        vesselName={form.vesselName || 'TBN'}
        portName={activePort?.name || form.portId}
        product={form.product}
        opsRateLabel={`${form.opsRate} ${form.opsRateUnit}`}
        totalUsd={calc.grandTotalUsd}
        initialMasterSheetUrl={settings.sheetsSpreadsheetUrl || ''}
        initialFolderUrl={config.pdaDriveFolderUrl || ''}
        initialFolderName={config.pdaDriveFolderName || ''}
        busy={savingSheet}
        onClose={() => setSaveDriveModalOpen(false)}
        onSaveFolderConfig={handleSaveDriveFolderPreference}
        onConfirmSaveDbOnly={() => handleConfirmSaveDbOnly()}
        onConfirmSaveDbAndDrive={handleConfirmSaveDbAndDrive}
      />

      {/* Product x Port Operational Rates Catalog Modal */}
      <PdaOpsRatesModal
        open={opsRatesModalOpen}
        opsRates={opsRates}
        ports={ports}
        terminals={terminals}
        purposes={config.purposes}
        currentPortId={form.portId}
        currentTerminalId={form.terminalId}
        currentProduct={form.product}
        currentPurpose={form.purpose}
        currentOpsRate={form.opsRate}
        currentOpsRateUnit={form.opsRateUnit}
        currentQuantityUnit={form.quantityUnit}
        onClose={() => setOpsRatesModalOpen(false)}
        onSaveRate={async (input) => {
          const saved = await upsertPdaOpsRate(
            {
              ...input,
              vesselType: form.vesselType,
            },
            role
          );
          onOpsRateUpserted(saved);
          onNotify(
            `Rate guardado: ${saved.opsRate} ${saved.opsRateUnit} (${saved.product} · ${saved.portName}).`
          );
        }}
        onDeleteRate={async (id) => {
          await deletePdaOpsRate(id, role);
          onOpsRateDeleted(id);
          onNotify('Rate operativo eliminado.');
        }}
        onApplyRate={(rate) => {
          updateForm(
            {
              portId: rate.portId,
              terminalId: rate.terminalId || 'all',
              product: rate.product,
              opsRate: rate.opsRate,
              opsRateUnit: rate.opsRateUnit || 'MT/HR',
              quantityUnit: rate.quantityUnit || 'MT',
              manualPortStay: false,
            },
            true
          );
          onNotify(
            `Aplicado rate ${rate.opsRate} ${rate.opsRateUnit} (${rate.product} · ${rate.portName}). Estadía recalculada.`
          );
        }}
      />

      {/* Official PDF Preview & Download Modal */}
      <PdaOfficialPdfModal
        open={pdfModalOpen}
        role={role}
        filename={officialFilename}
        portName={activePort?.name || form.portId}
        terminalName={activeTerminal?.name || ''}
        form={form}
        calc={calc}
        pdfSettings={config.pdfSettings}
        logoUrl={settings.logoImageUrl}
        onClose={() => setPdfModalOpen(false)}
        onUpdatePdfSettings={
          isAdmin
            ? (nextPdfSettings) => {
                setConfig((prev) => ({ ...prev, pdfSettings: nextPdfSettings }));
                setAdminDirty(true);
              }
            : undefined
        }
      />

      {/* Admin Full Structure & Dropdowns Config Modal */}
      {isAdmin && adminModalOpen && (
        <PdaAdminConfigModal
          open={adminModalOpen}
          config={config}
          customFields={form.customFields}
          saving={savingConfig}
          onClose={() => setAdminModalOpen(false)}
          onApply={(nextCfg, nextFields) => {
            setConfig(nextCfg);
            setForm((prev) => ({ ...prev, customFields: nextFields }));
            setAdminDirty(true);
          }}
          onSavePersistent={(nextCfg, nextFields) =>
            handleSaveTemplateForAll(nextCfg, nextFields)
          }
          onResetDefaults={handleResetFactory}
        />
      )}

      {/* Direct Tarifario Picker Modal ("+ Del Tarifario") */}
      {tariffPickerTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Enlazar tarifa desde el Tarifario"
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div className="w-full max-w-2xl rounded-2xl border border-white/15 bg-[#0B121C] text-white shadow-2xl overflow-hidden flex flex-col max-h-[82vh]">
            <div className="px-5 py-4 border-b border-white/10 bg-[#101A28] flex items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                  <Link2 className="h-4 w-4 text-[#2DD4BF]" aria-hidden="true" />
                  Enlazar concepto desde el Tarifario
                </h3>
                <p className="text-[11px] text-[#8FA0B5] mt-0.5">
                  Seleccione cualquier tarifa vigente; su monto y moneda quedarán enlazados en vivo con la PDA.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setTariffPickerTarget(null)}
                aria-label="Cerrar selector de tarifario"
                className="p-1.5 rounded-lg text-[#94A3B8] hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="p-4 border-b border-white/10 bg-[#080D14]">
              <div className="relative">
                <Search
                  className="h-3.5 w-3.5 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2"
                  aria-hidden="true"
                />
                <input
                  type="text"
                  autoFocus
                  value={tariffPickerQuery}
                  onChange={(e) => setTariffPickerQuery(e.target.value)}
                  placeholder="Buscar por concepto, capítulo, puerto, terminal o cliente CLS..."
                  className="w-full rounded-xl border border-white/15 bg-[#070B10] pl-9 pr-3 py-2 text-xs text-white placeholder-[#64748B] focus:border-[#C6A15B] focus:outline-none"
                />
              </div>
            </div>

            <div className="overflow-y-auto divide-y divide-white/8 flex-1">
              {pickerTariffCandidates.length === 0 ? (
                <div className="px-5 py-10 text-center text-xs text-[#64748B]">
                  No se encontraron tarifas con monto registrado para este filtro. Escriba en el buscador para ver todo el tarifario.
                </div>
              ) : (
                pickerTariffCandidates.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => handleImportTariffToPda(t)}
                    className="w-full text-left px-5 py-3 hover:bg-white/[0.04] transition-colors flex items-center justify-between gap-4 cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-white truncate">
                        {t.optic || t.conceptEs}
                      </div>
                      <div className="text-[11px] text-[#8FA0B5] truncate mt-0.5">
                        {t.chapter}
                        {t.portName ? ` · ${t.portName}` : ''}
                        {t.terminalName ? ` · ${t.terminalName}` : ''}
                        {t.clsClientName && t.clsClientId !== 'cls-direct'
                          ? ` · CLS ${t.clsClientName}`
                          : ''}
                        {t.conceptEs && t.conceptEs !== t.optic ? ` · ${t.conceptEs}` : ''}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="font-mono text-xs font-bold text-[#C6A15B] tabular-nums">
                        {t.currency} ${(t.rateAmount ?? 0).toLocaleString('en-US', {
                          minimumFractionDigits: 2,
                          maximumFractionDigits: 2,
                        })}
                      </div>
                      <div className="text-[10px] text-[#64748B]">{t.unitBase || 'Por servicio'}</div>
                    </div>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Free Custom Formula Builder Modal (User & Admin) */}
      <PdaFormulaBuilderModal
        target={formulaBuilderTarget}
        form={form}
        baseAgencyFeeUsd={baseAgencyFeeUsd}
        onClose={() => setFormulaBuilderTarget(null)}
        onApply={({ conceptId, subItemId, calcMode, customFormula, qty }) => {
          if (subItemId) {
            patchSubItem(conceptId, subItemId, {
              calcMode,
              customFormula,
              manualQtyOverride: false,
              ...(qty !== undefined ? { qty } : {}),
            });
          } else {
            patchConcept(conceptId, {
              flatCalcMode: calcMode,
              flatCustomFormula: customFormula,
              ...(qty !== undefined ? { flatQty: qty } : {}),
            });
          }
          onNotify(
            calcMode === 'custom_formula'
              ? `Fórmula aplicada: ${customFormula}`
              : 'Fórmula restaurada a Tarifa × Cantidad.'
          );
        }}
      />

      {/* Admin Focused Concept Editor Modal */}
      {isAdmin && editingConcept && (
        <PdaConceptEditModal
          key={editingConcept.id}
          concept={editingConcept}
          rubros={config.rubros}
          onClose={() => setEditingConcept(null)}
          onSave={(updated) => {
            setConcepts((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
            setAdminDirty(true);
          }}
          onDelete={(id) => deleteConcept(id)}
        />
      )}
    </section>
  );
}
