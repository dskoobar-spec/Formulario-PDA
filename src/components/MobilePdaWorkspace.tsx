import { useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Calculator,
  Download,
  FileSpreadsheet,
  HardDriveUpload,
  History,
  Layers,
  LogOut,
  Save,
  ShieldCheck,
  SlidersHorizontal,
  UserCheck,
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
import type { CustomUserAccount } from '../lib/customAuth';
import { OFFICIAL_PDA_LOGO_DATA_URI } from '../lib/pdaBrandAssets';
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
  resolveHarborMasterScheduleTariffs,
} from '../lib/pdaEngine';
import {
  downloadOfficialPdaPdf,
  generateOfficialPdaPdfBlob,
} from '../lib/pdaPdfExporter';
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
import { APP_INCHCAPE_LOGO_URL } from './MobileAccessGate';
import { MobilePdaConceptsView } from './MobilePdaConceptsView';
import { MobilePdaFormView } from './MobilePdaFormView';
import { MobilePdaHistoryView } from './MobilePdaHistoryView';
import {
  MobilePdaOptionsView,
  type MobileOptionsSubTab,
} from './MobilePdaOptionsView';
import { MobilePdaSheetsView } from './MobilePdaSheetsView';
import { PdaConceptEditModal } from './PdaAdminConfigModal';
import {
  PdaFormulaBuilderModal,
  type PdaFormulaBuilderTarget,
} from './PdaFormulaBuilderModal';
import { PdaOfficialPdfModal } from './PdaOfficialPdfModal';
import { PdaSaveDriveModal } from './PdaSaveDriveModal';
import { classifyDedicatedService } from './ServiceTariffsTab';

export type MobileNavTab = 'pda' | 'concepts' | 'options' | 'history' | 'sheets';

interface MobilePdaWorkspaceProps {
  role: AccessRole;
  authUser: User | null;
  customUser?: CustomUserAccount | null;
  ports: PortRecord[];
  terminals: TerminalRecord[];
  clsClients: ClsClientRecord[];
  allTariffs: TariffRecord[];
  settings: PortalSettings;
  defaultRoe: number;
  pdaConfig: PdaWorkspaceConfig | null;
  savedRecords: PdaSavedRecord[];
  opsRates: PdaOpsRateRecord[];
  onPdaConfigChanged: (cfg: PdaWorkspaceConfig) => void;
  onPdaRecordAdded: (rec: PdaSavedRecord) => void;
  onPdaRecordUpdated: (rec: PdaSavedRecord) => void;
  onPdaRecordDeleted: (id: string) => void;
  onOpsRateUpserted: (rate: PdaOpsRateRecord) => void;
  onOpsRateDeleted: (id: string) => void;
  onMasterSheetUrlSaved: (settings: PortalSettings) => void;
  onReloadAllData: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onNotify: (msg: string) => void;
}

function normProduct(value: string): string {
  return value.trim().toUpperCase().replace(/\s+/g, ' ');
}

function fmtUsd(val: number): string {
  return `$${val.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

const isCrewTransportConcept = (conceptId: string) =>
  conceptId === 'pda-crew-tr-local-on' ||
  conceptId === 'pda-crew-tr-local-off' ||
  conceptId === 'pda-crew-tr-foraneo-on' ||
  conceptId === 'pda-crew-tr-foraneo-off';

export function MobilePdaWorkspace({
  role,
  authUser,
  customUser,
  ports,
  terminals,
  clsClients,
  allTariffs,
  settings,
  defaultRoe,
  pdaConfig,
  savedRecords,
  opsRates,
  onPdaConfigChanged,
  onPdaRecordAdded,
  onPdaRecordUpdated,
  onPdaRecordDeleted,
  onOpsRateUpserted,
  onOpsRateDeleted,
  onMasterSheetUrlSaved,
  onReloadAllData,
  onSignOut,
  onNotify,
}: MobilePdaWorkspaceProps) {
  const isAdmin = role === 'admin';
  const selectablePorts = useMemo(() => ports.filter((p) => p.id !== 'general'), [ports]);
  const defaultPortId = useMemo(
    () =>
      selectablePorts.find((p) => p.id === 'coatzacoalcos')?.id ||
      selectablePorts[0]?.id ||
      'coatzacoalcos',
    [selectablePorts]
  );

  // Navigation state (First view = PDA form)
  const [activeTab, setActiveTab] = useState<MobileNavTab>('pda');
  const [selectedRubroId, setSelectedRubroId] = useState<string>('port');
  const [optionsSubTab, setOptionsSubTab] = useState<MobileOptionsSubTab>('lists');

  // Guard admin-only tabs if user role is not admin
  useEffect(() => {
    if (!isAdmin && (activeTab === 'options' || activeTab === 'sheets')) {
      setActiveTab('pda');
    }
  }, [isAdmin, activeTab]);

  // Core PDA state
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

  const [dirty, setDirty] = useState(false);
  const [autoLoadedRecord, setAutoLoadedRecord] = useState<PdaSavedRecord | null>(null);
  const lastAppliedConfigAt = useRef<string | undefined>(pdaConfig?.updatedAt);

  // Modals & busy states
  const [pdfModalOpen, setPdfModalOpen] = useState(false);
  const [saveDriveModalOpen, setSaveDriveModalOpen] = useState(false);
  const [editingConcept, setEditingConcept] = useState<PdaConcept | null>(null);
  const [formulaBuilderTarget, setFormulaBuilderTarget] =
    useState<PdaFormulaBuilderTarget | null>(null);
  const [savingSheet, setSavingSheet] = useState(false);
  const [savingConfig, setSavingConfig] = useState(false);
  const [savingOpsRate, setSavingOpsRate] = useState(false);

  const formRef = useRef(form);
  formRef.current = form;
  const autoLoadedRef = useRef(autoLoadedRecord);
  autoLoadedRef.current = autoLoadedRecord;
  const isFirstTariffsMount = useRef(true);

  function navigateTab(next: MobileNavTab) {
    if (!isAdmin && (next === 'options' || next === 'sheets')) {
      setActiveTab('pda');
      return;
    }
    setActiveTab(next);
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
    }
  }

  // Sync live tariffs automatically into PDA whenever allTariffs changes (e.g. Google Sheets import)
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

  // Sync incoming real-time remote config from Firestore/App whenever Admin saves updates
  useEffect(() => {
    if (!pdaConfig) return;
    if (pdaConfig.updatedAt && pdaConfig.updatedAt === lastAppliedConfigAt.current) return;
    lastAppliedConfigAt.current = pdaConfig.updatedAt;
    setConfig((prev) => ({ ...createDefaultPdaWorkspaceConfig(), ...prev, ...pdaConfig }));
    if (
      Array.isArray(pdaConfig.defaultConcepts) &&
      pdaConfig.defaultConcepts.length > 0 &&
      !autoLoadedRecord &&
      !dirty
    ) {
      setConcepts(
        applyLiveTariffsToConcepts(pdaConfig.defaultConcepts, allTariffs, form, ports, terminals)
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pdaConfig]);

  // Derived data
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

  const harborMasterScheduleTariffs = useMemo(
    () => resolveHarborMasterScheduleTariffs(allTariffs, form),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [allTariffs, form.portId, form.grt, form.vesselType]
  );

  // Handlers
  function updateForm(patch: Partial<PdaFormData>, resyncTariffs = false) {
    setForm((prev) => {
      const next: PdaFormData = { ...prev, ...patch };
      if (
        (patch.quantity !== undefined ||
          patch.opsRate !== undefined ||
          patch.manualPortStay === false) &&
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
        : `Acuerdo CLS "${clsObj?.name || nextId}" aplicado (${appliedCount} tarifa${appliedCount === 1 ? '' : 's'}).`
    );
  }

  function syncTariffsFromDatabase() {
    setAutoLoadedRecord(null);
    setConcepts((prev) =>
      applyLiveTariffsToConcepts(prev, allTariffs, form, ports, terminals)
    );
    onNotify('Tarifas sincronizadas con los valores vigentes en la nube.');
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

  function handleProductChange(nextProductValue: string) {
    const key = normProduct(nextProductValue);
    const matched = key ? latestRecordByProduct.get(key) : undefined;
    if (matched && matched.id !== autoLoadedRecord?.id) {
      applySavedRecordToWorkspace(
        matched,
        `Cargada última PDA de ${matched.product} (${matched.vesselName} · ${matched.portName}).`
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
        `Rate aplicado: ${r.opsRate} ${r.opsRateUnit} (${r.product} en ${r.portName}).`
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
        ? `Nueva PDA iniciada con rate (${rateMatch.record.opsRate} ${rateMatch.record.opsRateUnit}) y tarifas de ${activePort?.name || 'puerto'}.`
        : 'Nueva PDA iniciada con tarifas vigentes del puerto actual.'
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
        `Rate aplicado para ${r.product} en ${r.portName}: ${r.opsRate} ${r.opsRateUnit}.`
      );
    } else {
      updateForm(patch, resyncTariffs);
    }
  }

  async function handleQuickSaveCurrentOpsRate() {
    if (!isAdmin) return;
    if (!form.product.trim() || !(form.opsRate > 0)) {
      onNotify('Indique un Producto y un Rate mayor a 0 para guardarlo.');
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

  function toggleRubroEnabled(rubroId: string) {
    const currentlyEnabled = form.enabledRubros?.[rubroId] !== false;
    setForm((prev) => ({
      ...prev,
      enabledRubros: {
        port: true,
        crew: true,
        husbandry: true,
        agency: true,
        ...(prev.enabledRubros || {}),
        [rubroId]: !currentlyEnabled,
      },
    }));
  }

  function patchConcept(conceptId: string, patch: Partial<PdaConcept>) {
    setConcepts((prev) => prev.map((c) => (c.id === conceptId ? { ...c, ...patch } : c)));
    if (isAdmin) setDirty(true);
  }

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
    if (isAdmin) setDirty(true);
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
    if (isAdmin) setDirty(true);
  }

  function addSubItemQuick(conceptId: string) {
    if (!isAdmin) return;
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
    setDirty(true);
  }

  function deleteSubItem(conceptId: string, subId: string) {
    if (!isAdmin) return;
    setConcepts((prev) =>
      prev.map((c) => {
        if (c.id !== conceptId) return c;
        return { ...c, subItems: c.subItems.filter((s) => s.id !== subId) };
      })
    );
    setDirty(true);
  }

  function moveSubItem(conceptId: string, subIdx: number, dir: -1 | 1) {
    if (!isAdmin) return;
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
    setDirty(true);
  }

  function addConceptToRubro(rubroId: string): string {
    if (!isAdmin) return '';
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
    setEditingConcept(newConcept);
    setDirty(true);
    return newId;
  }

  function handleImportTariffToPda(
    tariff: TariffRecord,
    target: { rubroId: string; conceptId?: string }
  ) {
    if (!isAdmin) return;
    const { rubroId, conceptId } = target;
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
    } else {
      const created = createPdaConceptFromTariff(tariff, rubroId);
      setConcepts((prev) => [...prev, created]);
    }
    setDirty(true);
    onNotify(
      `Enlazado desde Sheets: "${tariff.optic || tariff.conceptEs}" (${tariff.currency} $${(tariff.rateAmount ?? 0).toLocaleString('en-US')}).`
    );
  }

  function moveConceptInRubro(rubroId: string, conceptId: string, dir: -1 | 1) {
    if (!isAdmin) return;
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
    setDirty(true);
  }

  function deleteConcept(conceptId: string) {
    if (!isAdmin) return;
    setConcepts((prev) => prev.filter((c) => c.id !== conceptId));
    setDirty(true);
  }

  async function handleSaveTemplateForAll() {
    if (!isAdmin) return;
    setSavingConfig(true);
    try {
      const payload: PdaWorkspaceConfig = {
        ...config,
        defaultConcepts: concepts,
      };
      const saved = await savePdaConfig(payload, role);
      setConfig(saved);
      onPdaConfigChanged(saved);
      setDirty(false);
      onNotify('Plantilla y opciones PDA sincronizadas en tiempo real para todos los usuarios.');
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
      setDirty(false);
      onNotify('Opciones y plantilla PDA restablecidas a valores originales.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Error al restablecer plantilla.');
    }
  }

  async function handleSaveDriveFolderPreference(folderUrl: string, folderName: string) {
    if (!isAdmin) return;
    const res = await savePdaDriveFolder(folderUrl, folderName, role);
    const updatedCfg: PdaWorkspaceConfig = {
      ...config,
      pdaDriveFolderUrl: res.pdaDriveFolderUrl,
      pdaDriveFolderName: res.pdaDriveFolderName,
    };
    setConfig(updatedCfg);
    onPdaConfigChanged(updatedCfg);
    await savePdaConfig({ ...updatedCfg, defaultConcepts: concepts }, role).catch(() => {});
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
    if (isAdmin && result.opsRate) {
      onOpsRateUpserted(result.opsRate);
    }
    setAutoLoadedRecord(result.record);
    return result;
  }

  async function triggerLocalOfficialPdfDownload() {
    await downloadOfficialPdaPdf({
      filename: officialFilename,
      portName: activePort?.name || form.portId,
      terminalName: activeTerminal?.name || '',
      form,
      calc,
      pdfSettings: config.pdfSettings,
      logoUrl: settings.logoImageUrl,
    });
  }

  async function handleConfirmSaveDbOnly(downloadLocalPdf: boolean) {
    setSavingSheet(true);
    try {
      const { record, opsRate } = await persistRecordInDb();
      if (downloadLocalPdf) {
        await triggerLocalOfficialPdfDownload();
      }
      setSaveDriveModalOpen(false);
      onNotify(
        isAdmin && opsRate
          ? `PDA guardada en la nube (${record.vesselName} · ${record.product})${downloadLocalPdf ? ' y PDF descargado' : ''}. Rate ${opsRate.opsRate} ${opsRate.opsRateUnit} memorizado.`
          : `PDA guardada en el Historial compartido (${record.vesselName} · ${record.product})${downloadLocalPdf ? ' y PDF descargado' : ''}.`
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
    downloadLocalPdf: boolean;
  }) {
    setSavingSheet(true);
    try {
      const { record: saved, opsRate: learnedRate } = await persistRecordInDb();
      let sheetUrl: string | null = opts.masterSheetUrl || settings.sheetsSpreadsheetUrl || null;
      let drivePdfUrl: string | null = null;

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

      if (opts.downloadLocalPdf) {
        await triggerLocalOfficialPdfDownload();
      }

      const recordForSheet: PdaSavedRecord = { ...saved, drivePdfUrl };
      const allRecordsForSheet = [
        recordForSheet,
        ...savedRecords.filter((r) => r.id !== saved.id),
      ];
      const allRatesForSheet =
        isAdmin && learnedRate
          ? [learnedRate, ...opsRates.filter((r) => r.id !== learnedRate.id)]
          : opsRates;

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
        } else if (isAdmin) {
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

        if (isAdmin && sheetUrl && sheetUrl !== settings.sheetsSpreadsheetUrl) {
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
        `PDA de ${form.product} guardada en la nube${opts.syncToMasterSheet ? ` y sincronizada en ${syncedBookLabel}` : ''}${opts.uploadPdf ? ` + PDF en Drive` : ''}${opts.downloadLocalPdf ? ` + copia local` : ''}.`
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
    if (!isAdmin) {
      onNotify('Solo el Administrador puede eliminar PDAs del historial.');
      return;
    }
    try {
      await deletePdaRecord(id, role);
      onPdaRecordDeleted(id);
      if (autoLoadedRecord?.id === id) setAutoLoadedRecord(null);
      onNotify('Registro PDA eliminado del historial.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'No se pudo eliminar el registro.');
    }
  }

  async function handleSaveOpsRateFromOptions(input: {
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
  }) {
    if (!isAdmin) return;
    try {
      const saved = await upsertPdaOpsRate(input, role);
      onOpsRateUpserted(saved);
      onNotify(`Rate guardado: ${saved.product} · ${saved.opsRate} ${saved.opsRateUnit}.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'No se pudo guardar el rate.');
    }
  }

  async function handleDeleteOpsRateFromOptions(id: string) {
    if (!isAdmin) return;
    try {
      await deletePdaOpsRate(id, role);
      onOpsRateDeleted(id);
      onNotify('Rate operativo eliminado.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'No se pudo eliminar el rate.');
    }
  }

  function handleApplyOpsRateFromOptions(rate: PdaOpsRateRecord) {
    updateForm(
      {
        portId: rate.portId,
        terminalId: rate.terminalId || 'all',
        product: rate.product,
        purpose: rate.purpose && rate.purpose !== 'ALL' ? rate.purpose : form.purpose,
        opsRate: rate.opsRate,
        opsRateUnit: rate.opsRateUnit || form.opsRateUnit,
        quantityUnit: rate.quantityUnit || form.quantityUnit,
        manualPortStay: false,
      },
      true
    );
    navigateTab('pda');
    onNotify(`Rate aplicado a la PDA: ${rate.product} (${rate.opsRate} ${rate.opsRateUnit}).`);
  }

  const activeConceptCount = useMemo(
    () =>
      calc.rubros.reduce(
        (acc, r) => acc + (r.enabled ? r.concepts.filter((c) => c.concept.active).length : 0),
        0
      ),
    [calc.rubros]
  );

  const navItems: Array<{
    id: MobileNavTab;
    label: string;
    icon: typeof Calculator;
    count?: number;
  }> = isAdmin
    ? [
        { id: 'pda', label: 'PDA', icon: Calculator },
        { id: 'concepts', label: 'Conceptos', icon: Layers, count: activeConceptCount },
        { id: 'options', label: 'Opciones', icon: SlidersHorizontal },
        { id: 'history', label: 'Historial', icon: History, count: savedRecords.length },
        { id: 'sheets', label: 'Sheets', icon: FileSpreadsheet },
      ]
    : [
        { id: 'pda', label: 'PDA', icon: Calculator },
        { id: 'concepts', label: 'Conceptos', icon: Layers, count: activeConceptCount },
        { id: 'history', label: 'Historial', icon: History, count: savedRecords.length },
      ];

  const userDisplayLabel =
    customUser?.displayName ||
    authUser?.displayName ||
    authUser?.email?.split('@')[0] ||
    (isAdmin ? 'Admin' : 'Usuario');
  const userIdentitySubtitle = customUser ? `@${customUser.username}` : authUser?.email || '';

  return (
    <div className="min-h-screen bg-[#F4F6F9] text-[#072146]">
      {/* ==================== DESKTOP LEFT BBVA NAVY RAIL ==================== */}
      <aside className="hidden lg:flex lg:fixed lg:inset-y-0 lg:left-0 lg:w-64 lg:flex-col bg-[#072146] text-white z-30 print:hidden">
        {/* Integrated Inchcape Brand Header */}
        <div className="bg-[#041527] px-5 pt-5 pb-4 border-b border-white/10 space-y-3">
          <img
            src={APP_INCHCAPE_LOGO_URL}
            alt="Inchcape Shipping Services"
            onError={(e) => {
              const img = e.currentTarget;
              if (img.src !== OFFICIAL_PDA_LOGO_DATA_URI) {
                img.src = OFFICIAL_PDA_LOGO_DATA_URI;
              }
            }}
            className="h-16 w-auto max-w-full object-contain object-left select-none"
            style={{
              maskImage: 'linear-gradient(to right, black 88%, transparent 100%)',
              WebkitMaskImage: 'linear-gradient(to right, black 88%, transparent 100%)',
            }}
          />
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-[#A6C8EB] truncate">
              {activePort?.name || 'Proforma PDA'}
            </span>
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#2DCCCD] shrink-0">
              {isAdmin ? (
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              {isAdmin ? 'Admin' : 'Usuario'}
            </span>
          </div>
        </div>

        {/* Live Total Box */}
        <div className="mx-4 mt-4 rounded-2xl bg-[#0B2E5E] border border-white/10 px-4 py-3.5">
          <div className="text-[11px] font-medium text-[#A6C8EB]">Total Estimado PDA</div>
          <div className="font-mono text-2xl font-bold text-white tabular-nums tracking-tight mt-0.5">
            {fmtUsd(calc.grandTotalUsd)}
          </div>
          <div className="text-[11px] font-mono text-[#2DCCCD] tabular-nums mt-0.5">
            USD · MXN {fmtUsd(calc.grandTotalMxn)}
          </div>
        </div>

        {/* Navigation Links */}
        <nav aria-label="Navegación principal PDA" className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigateTab(item.id)}
                className={`w-full min-h-[44px] px-3.5 rounded-xl flex items-center justify-between gap-3 text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-[#1973B8] text-white shadow-sm'
                    : 'text-[#CBD5E1] hover:bg-white/10 hover:text-white'
                }`}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <Icon
                    className={`h-4 w-4 shrink-0 ${active ? 'text-[#2DCCCD]' : 'text-[#A6C8EB]'}`}
                    aria-hidden="true"
                  />
                  <span className="truncate">{item.label}</span>
                </span>
                {typeof item.count === 'number' && item.count > 0 && (
                  <span
                    className={`font-mono text-xs tabular-nums ${
                      active ? 'text-white/90' : 'text-[#A6C8EB]'
                    }`}
                  >
                    {item.count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Unsaved Template Reminder on Desktop (Admin only) */}
        {isAdmin && dirty && (
          <div className="mx-4 mb-3">
            <button
              type="button"
              disabled={savingConfig}
              onClick={() => void handleSaveTemplateForAll()}
              className="w-full min-h-[40px] px-3 rounded-xl bg-[#2DCCCD] text-[#072146] text-xs font-bold flex items-center justify-center gap-2 hover:bg-[#53DBDC] disabled:opacity-60 whitespace-nowrap cursor-pointer"
            >
              <Save className="h-3.5 w-3.5" aria-hidden="true" />
              {savingConfig ? 'Guardando...' : 'Publicar cambios PDA'}
            </button>
          </div>
        )}

        {/* Quick Actions + Account Footer */}
        <div className="p-4 border-t border-white/10 space-y-3">
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setPdfModalOpen(true)}
              className="min-h-[40px] px-3 rounded-xl bg-white text-[#072146] text-xs font-bold flex items-center justify-center gap-1.5 hover:bg-[#F1F5F9] whitespace-nowrap cursor-pointer"
            >
              <Download className="h-3.5 w-3.5 text-[#1973B8]" aria-hidden="true" />
              PDF
            </button>
            <button
              type="button"
              onClick={() => setSaveDriveModalOpen(true)}
              className="min-h-[40px] px-3 rounded-xl bg-[#1973B8] text-white text-xs font-bold flex items-center justify-center gap-1.5 hover:bg-[#1464A5] whitespace-nowrap cursor-pointer"
            >
              <HardDriveUpload className="h-3.5 w-3.5" aria-hidden="true" />
              Guardar
            </button>
          </div>

          <div className="pt-2 border-t border-white/10 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-xs font-semibold text-white truncate">{userDisplayLabel}</div>
              <div className="text-[10px] font-mono text-[#A6C8EB] truncate">
                {userIdentitySubtitle}
              </div>
            </div>
            <button
              type="button"
              onClick={() => void onSignOut()}
              title="Cerrar sesión"
              aria-label="Cerrar sesión"
              className="min-h-[36px] min-w-[36px] rounded-xl text-[#A6C8EB] hover:bg-white/10 hover:text-white flex items-center justify-center shrink-0 cursor-pointer"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </aside>

      {/* ==================== MOBILE COMPACT TOP BAR (INTEGRATED INCHCAPE LOGO) ==================== */}
      <header className="lg:hidden bg-[#041527] text-white px-4 py-2.5 min-h-[72px] flex items-center justify-between gap-2 border-b border-white/10 print:hidden">
        <div className="min-w-0 flex items-center gap-2.5">
          <img
            src={APP_INCHCAPE_LOGO_URL}
            alt="Inchcape Shipping Services"
            onError={(e) => {
              const img = e.currentTarget;
              if (img.src !== OFFICIAL_PDA_LOGO_DATA_URI) {
                img.src = OFFICIAL_PDA_LOGO_DATA_URI;
              }
            }}
            className="h-12 sm:h-14 w-auto max-w-[190px] sm:max-w-[240px] object-contain object-left select-none shrink-0"
            style={{
              maskImage: 'linear-gradient(to right, black 88%, transparent 100%)',
              WebkitMaskImage: 'linear-gradient(to right, black 88%, transparent 100%)',
            }}
          />
          <div className="min-w-0 leading-tight hidden min-[400px]:block border-l border-white/15 pl-2.5">
            <div className="text-xs font-bold text-white truncate">
              {activePort?.name || 'ISS PDA'}
            </div>
            <div className="text-[10px] font-semibold text-[#2DCCCD]">
              {isAdmin ? 'Administrador' : 'Usuario PDA'}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {isAdmin && dirty && (
            <button
              type="button"
              disabled={savingConfig}
              onClick={() => void handleSaveTemplateForAll()}
              className="min-h-[36px] px-2.5 rounded-lg bg-[#2DCCCD] text-[#072146] text-xs font-bold flex items-center gap-1 whitespace-nowrap cursor-pointer"
            >
              <Save className="h-3.5 w-3.5" aria-hidden="true" />
              Guardar
            </button>
          )}
          {isAdmin && (
            <button
              type="button"
              onClick={() => navigateTab('sheets')}
              aria-label="Sincronizar tarifas desde Google Sheets"
              className="min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center text-[#A6C8EB] hover:bg-white/10 hover:text-white cursor-pointer"
            >
              <FileSpreadsheet className="h-5 w-5" aria-hidden="true" />
            </button>
          )}
          <button
            type="button"
            onClick={() => void onSignOut()}
            aria-label="Cerrar sesión"
            className="min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center text-[#A6C8EB] hover:bg-white/10 hover:text-white cursor-pointer"
          >
            <LogOut className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
      </header>

      {/* ==================== MAIN CONTENT AREA ==================== */}
      <main className="lg:pl-64 pb-24 lg:pb-10">
        <div className="mx-auto w-full max-w-6xl lg:px-6 lg:pt-6">
          {activeTab === 'pda' && (
            <MobilePdaFormView
              role={role}
              form={form}
              config={config}
              calc={calc}
              selectablePorts={selectablePorts}
              scopedTerminals={scopedTerminals}
              activePort={activePort}
              activeTerminal={activeTerminal}
              clsClients={clsClients}
              realClsClients={realClsClients}
              clsTariffCountById={clsTariffCountById}
              activeClsClient={activeClsClient}
              activeClsTariffs={activeClsTariffs}
              allProductOptions={allProductOptions}
              latestRecordByProduct={latestRecordByProduct}
              savedRecords={savedRecords}
              opsRates={opsRates}
              matchedOpsRate={matchedOpsRate}
              autoLoadedRecord={autoLoadedRecord}
              crewTotalCount={crewTotalCount}
              savingOpsRate={savingOpsRate}
              savingSheet={savingSheet}
              onUpdateForm={updateForm}
              onProductChange={handleProductChange}
              onPortOrTerminalOrPurposeChange={handlePortOrTerminalOrPurposeChange}
              onSelectCls={handleSelectClsInPda}
              onToggleVisibility={toggleVisibility}
              onToggleRubroEnabled={toggleRubroEnabled}
              onUpdateCrewCounter={updateCrewCounter}
              onStartFreshPda={handleStartFreshPda}
              onQuickSaveOpsRate={handleQuickSaveCurrentOpsRate}
              onSyncTariffs={syncTariffsFromDatabase}
              onApplySavedRecord={applySavedRecordToWorkspace}
              onOpenPdf={() => setPdfModalOpen(true)}
              onOpenSaveDrive={() => setSaveDriveModalOpen(true)}
              onGoToConcepts={(rubroId) => {
                if (rubroId) setSelectedRubroId(rubroId);
                navigateTab('concepts');
              }}
              onGoToOptions={(subTab) => {
                if (!isAdmin) return;
                if (subTab) setOptionsSubTab(subTab);
                navigateTab('options');
              }}
              onGoToHistory={() => navigateTab('history')}
              onGoToSheets={() => {
                if (isAdmin) navigateTab('sheets');
              }}
            />
          )}

          {activeTab === 'concepts' && (
            <MobilePdaConceptsView
              role={role}
              form={form}
              config={config}
              calc={calc}
              allTariffs={allTariffs}
              selectedRubroId={selectedRubroId}
              onSelectRubroId={setSelectedRubroId}
              onToggleRubroEnabled={toggleRubroEnabled}
              onPatchConcept={patchConcept}
              onPatchSubItem={patchSubItem}
              onToggleHarborMasterSchedule={toggleHarborMasterSchedule}
              onAddSubItemQuick={addSubItemQuick}
              onDeleteSubItem={deleteSubItem}
              onMoveSubItem={moveSubItem}
              onAddConceptToRubro={addConceptToRubro}
              onMoveConceptInRubro={moveConceptInRubro}
              onDeleteConcept={deleteConcept}
              onImportTariffToPda={handleImportTariffToPda}
              onOpenFormulaBuilder={setFormulaBuilderTarget}
              onOpenConceptEditModal={setEditingConcept}
            />
          )}

          {isAdmin && activeTab === 'options' && (
            <MobilePdaOptionsView
              activeSubTab={optionsSubTab}
              onSubTabChange={setOptionsSubTab}
              config={config}
              form={form}
              ports={ports}
              terminals={terminals}
              opsRates={opsRates}
              dirty={dirty}
              savingConfig={savingConfig}
              onConfigChange={(next) => {
                setConfig(next);
                setDirty(true);
              }}
              onCustomFieldsChange={(nextFields: PdaCustomField[]) => {
                setForm((prev) => ({ ...prev, customFields: nextFields }));
                setDirty(true);
              }}
              onSavePersistent={handleSaveTemplateForAll}
              onResetDefaults={handleResetFactory}
              onSaveOpsRate={handleSaveOpsRateFromOptions}
              onDeleteOpsRate={handleDeleteOpsRateFromOptions}
              onApplyOpsRate={handleApplyOpsRateFromOptions}
              authUser={authUser}
              customUser={customUser}
              brandName={settings.brandName || 'ISS PDA Móvil'}
              onNotify={onNotify}
            />
          )}

          {activeTab === 'history' && (
            <MobilePdaHistoryView
              role={role}
              records={savedRecords}
              ports={ports}
              terminals={terminals}
              pdaConfig={config}
              settings={settings}
              onLoadInCalculator={(rec) => {
                applySavedRecordToWorkspace(
                  rec,
                  `Cargada PDA "${rec.vesselName} · ${rec.product}" en el formulario.`
                );
                navigateTab('pda');
              }}
              onNewPda={() => {
                handleStartFreshPda();
                navigateTab('pda');
              }}
              onDeleteRecord={handleDeleteSavedRecord}
              onNotify={onNotify}
            />
          )}

          {isAdmin && activeTab === 'sheets' && (
            <MobilePdaSheetsView
              settings={settings}
              allTariffs={allTariffs}
              clsClients={clsClients}
              pdaRecords={savedRecords}
              opsRates={opsRates}
              totalPorts={selectablePorts.length}
              onImported={async (msg) => {
                setAutoLoadedRecord(null);
                await onReloadAllData();
                onNotify(msg);
              }}
              onMasterSheetUrlSaved={onMasterSheetUrlSaved}
            />
          )}
        </div>
      </main>

      {/* ==================== MOBILE FIXED BBVA BOTTOM TAB BAR ==================== */}
      <nav
        aria-label="Navegación inferior PDA"
        className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur-md border-t border-[#E2E8F0] pb-safe shadow-[0_-4px_16px_rgba(7,33,70,0.06)] print:hidden"
      >
        <div className={`grid h-16 ${isAdmin ? 'grid-cols-5' : 'grid-cols-3'}`}>
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigateTab(item.id)}
                className={`relative flex flex-col items-center justify-center gap-1 text-[11px] font-semibold transition-colors cursor-pointer ${
                  active ? 'text-[#1973B8]' : 'text-[#64748B]'
                }`}
              >
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute top-0 inset-x-4 h-0.5 rounded-full bg-[#1973B8]"
                  />
                )}
                <Icon
                  className={`h-5 w-5 ${active ? 'text-[#1973B8]' : 'text-[#64748B]'}`}
                  strokeWidth={active ? 2.25 : 1.9}
                  aria-hidden="true"
                />
                <span className="leading-none whitespace-nowrap">{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* ==================== MODALS ==================== */}
      <PdaSaveDriveModal
        open={saveDriveModalOpen}
        role={role}
        filename={officialFilename}
        vesselName={form.vesselName || 'TBN'}
        portName={activePort?.name || form.portId}
        product={form.product || 'SIN PRODUCTO'}
        opsRateLabel={`${form.opsRate} ${form.opsRateUnit}`}
        totalUsd={calc.grandTotalUsd}
        initialMasterSheetUrl={settings.sheetsSpreadsheetUrl || ''}
        initialFolderUrl={config.pdaDriveFolderUrl || ''}
        initialFolderName={config.pdaDriveFolderName || ''}
        busy={savingSheet}
        onClose={() => setSaveDriveModalOpen(false)}
        onSaveFolderConfig={handleSaveDriveFolderPreference}
        onConfirmSaveDbOnly={handleConfirmSaveDbOnly}
        onConfirmSaveDbAndDrive={handleConfirmSaveDbAndDrive}
      />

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
            ? (nextPdf) => {
                setConfig((prev) => ({ ...prev, pdfSettings: nextPdf }));
                setDirty(true);
              }
            : undefined
        }
      />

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

      {isAdmin && editingConcept && (
        <PdaConceptEditModal
          key={editingConcept.id}
          concept={editingConcept}
          rubros={config.rubros}
          onClose={() => setEditingConcept(null)}
          onSave={(updated) => {
            setConcepts((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
            setDirty(true);
            setEditingConcept(null);
          }}
          onDelete={(id) => {
            deleteConcept(id);
            setEditingConcept(null);
          }}
        />
      )}
    </div>
  );
}
