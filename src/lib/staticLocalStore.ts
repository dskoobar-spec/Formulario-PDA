import seedCsvRaw from '../../server/seed/tarifario_base.csv?raw';
import { classifyServiceKind } from './serviceDirectory';
import {
  inferFormulaFromUnit,
  parseTariffCsv,
  resolveDefaultOpticMeta,
  validateSurchargeInput,
  validateTariffInput,
} from './tariffLogic';
import {
  CARGO_SERVICES,
  type AgreementRecord,
  type BootstrapPayload,
  type ClsClientRecord,
  type DirectorySummary,
  type PortalSettings,
  type PortRecord,
  type SubterminalRecord,
  type SurchargeFormInput,
  type SurchargeRecord,
  type TariffFormInput,
  type TariffRecord,
  type TerminalRecord,
} from './types';
import type { PdaOpsRateRecord, PdaSavedRecord, PdaWorkspaceConfig } from './pdaTypes';

const STORAGE_KEY = 'iss_static_portal_db_v1';

interface StaticPortalDb {
  ports: PortRecord[];
  terminals: TerminalRecord[];
  subterminals: SubterminalRecord[];
  clsClients: ClsClientRecord[];
  tariffs: TariffRecord[];
  surcharges: SurchargeRecord[];
  agreements: AgreementRecord[];
  agreementDataUrls: Record<string, string>;
  settings: PortalSettings;
  pdaConfig: PdaWorkspaceConfig | null;
  pdaRecords: PdaSavedRecord[];
  pdaOpsRates: PdaOpsRateRecord[];
}

function makeId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 10)
      : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
  return `${prefix}_${rand}`;
}

function slugifyId(prefix: string, raw: string): string {
  const clean = raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return prefix ? `${prefix}-${clean || 'item'}` : clean || 'item';
}

const PORT_CODE_MAP: Record<string, { code: string; state: string; coast: string }> = {
  general: { code: 'MXGEN', state: 'Nacional Federal', coast: 'Todos los Litorales' },
  coatzacoalcos: { code: 'MXCOA', state: 'Veracruz', coast: 'Golfo de México' },
  'lazaro-cardenas': { code: 'MXLZC', state: 'Michoacán', coast: 'Pacífico' },
  progreso: { code: 'MXPGO', state: 'Yucatán', coast: 'Golfo de México' },
  'veracruz-ver': { code: 'MXVER', state: 'Veracruz', coast: 'Golfo de México' },
  'manzanillo-col': { code: 'MXZLO', state: 'Colima', coast: 'Pacífico' },
  'altamira-tamps': { code: 'MXATM', state: 'Tamaulipas', coast: 'Golfo de México' },
  'tampico-tamps': { code: 'MXTAM', state: 'Tamaulipas', coast: 'Golfo de México' },
  'tuxpan-ver': { code: 'MXTUX', state: 'Veracruz', coast: 'Golfo de México' },
  'dos-bocas-tab': { code: 'MXDBT', state: 'Tabasco', coast: 'Golfo de México' },
  'ensenada-b-c': { code: 'MXESE', state: 'Baja California', coast: 'Pacífico' },
  'salina-cruz-oax': { code: 'MXSCX', state: 'Oaxaca', coast: 'Pacífico' },
  'guaymas-son': { code: 'MXGYM', state: 'Sonora', coast: 'Pacífico' },
  'mazatlan-sin': { code: 'MXMZT', state: 'Sinaloa', coast: 'Pacífico' },
  'acapulco-gro': { code: 'MXACA', state: 'Guerrero', coast: 'Pacífico' },
  'cozumel-q-roo': { code: 'MXCZM', state: 'Quintana Roo', coast: 'Mar Caribe' },
};

function defaultPortalSettings(): PortalSettings {
  return {
    brandName: 'ISS Port Tariff Black Label',
    eyebrowText: 'ISS Marine Services Mexico · Inteligencia de costos marítimos',
    heroTitle: 'Tarifario Portuario,',
    heroHighlight: 'Servicios Portuarios y Acuerdos CLS',
    heroSubtitle:
      'Gastos portuarios oficiales por puerto, terminal y subterminal separados de Agenciamiento, Husbandry Services, Crew Change, tarifas CLS y sincronización bidireccional con Google Sheets.',
    heroImageUrl: '/assets/hero_maritime_terminal.jpg',
    logoImageUrl: '/assets/inchcape_logo.png',
    logoOpacity: 0.88,
    defaultRoe: 19.5,
    footerText:
      'ISS Marine Services Mexico · Port Tariff Black Label · Tarifas sujetas a vigencia oficial y ROE aplicable',
    sheetsBridgeUrl: '',
    sheetsSpreadsheetUrl: '',
    lastSyncAt: null,
  };
}

function importCsvIntoState(
  state: StaticPortalDb,
  csvText: string
): { portsCreated: number; terminalsCreated: number; tariffsInserted: number } {
  const rows = parseTariffCsv(csvText);
  const now = new Date().toISOString();
  let portsCreated = 0;
  let terminalsCreated = 0;
  let tariffsInserted = 0;

  for (const row of rows) {
    let portName = row.puerto.trim();
    if (portName.toLowerCase() === 'progreso, yuc.') portName = 'Progreso';
    const portId = slugifyId('', portName);

    if (!state.ports.some((p) => p.id === portId)) {
      const meta = PORT_CODE_MAP[portId];
      const baseCode =
        meta?.code ||
        `MX${portName
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .replace(/[^A-Za-z]/g, '')
          .slice(0, 3)
          .toUpperCase()
          .padEnd(3, 'X')}`;
      const codeExists = state.ports.some((p) => p.code === baseCode);
      const finalCode = codeExists
        ? `${baseCode.slice(0, 4)}${Math.floor(Math.random() * 90 + 10)}`
        : baseCode;
      state.ports.push({
        id: portId,
        code: finalCode,
        name: portName === 'General' ? 'GENERAL (Tarifas Federales Nacionales)' : portName,
        state: meta?.state ?? 'México',
        coast: meta?.coast ?? 'México',
        authority: portName === 'General' ? 'SEMAR / INAMI / Federal' : `ASIPONA ${portName}`,
        updatedAt: now,
      });
      portsCreated++;
    }

    let terminalId: string | null = null;
    const termClean = row.terminal.trim();
    if (termClean && termClean.toLowerCase() !== 'todas') {
      const existingTerm = state.terminals.find(
        (t) => t.portId === portId && t.name.toLowerCase() === termClean.toLowerCase()
      );
      if (existingTerm) {
        terminalId = existingTerm.id;
      } else {
        terminalId = slugifyId('term', `${portId}-${termClean}`);
        state.terminals.push({
          id: terminalId,
          portId,
          code: termClean.slice(0, 14).toUpperCase(),
          name: termClean,
          operator: termClean,
          specialty: 'Gastos Portuarios / Operación',
          berths: 2,
          maxDraftM: 12.5,
          notes: 'Terminal importada de tarifario oficial',
          updatedAt: now,
        });
        terminalsCreated++;
      }
    }

    const chapter = row.conceptoPrincipal.trim() || 'Pilotaje / Factor UAB';
    const formula = inferFormulaFromUnit(row.unidadMedida);
    const defaultOptic = resolveDefaultOpticMeta(chapter);

    state.tariffs.push({
      id: makeId('tar_csv'),
      portId,
      terminalId,
      subterminalId: null,
      clsClientId: null,
      tariffCategory: 'port',
      chapter,
      code: row.code || defaultOptic.code,
      optic: row.optic || defaultOptic.optic,
      description: row.descripcion || defaultOptic.description,
      conceptEs: row.rubroCondicion,
      conceptEn: row.rubroCondicion,
      cargoService: 'Gastos Portuarios / Navegación',
      unitBase: row.unidadMedida,
      formulaExpr: formula,
      conditionNote:
        row.tarifa === null
          ? 'Sin factor indicado · Sujeto a cotización directa'
          : `${row.rubroCondicion} · ${chapter}`,
      currency: 'MXN',
      rateAmount: row.tarifa,
      effectiveDate: '2026-01-01',
      validUntil: '2026-12-31',
      operatorRef: portId.toUpperCase().slice(0, 12),
      isPublic: true,
      updatedAt: now,
    });
    tariffsInserted++;
  }

  return { portsCreated, terminalsCreated, tariffsInserted };
}

function createSeededState(): StaticPortalDb {
  const now = '2026-03-01T12:00:00.000Z';
  const state: StaticPortalDb = {
    ports: [],
    terminals: [],
    subterminals: [],
    clsClients: [
      {
        id: 'cls-direct',
        code: 'DIRECTO',
        name: 'Atención Directa (Sin acuerdo CLS · Tarifa Estándar ISS)',
        category: 'Directo / Spot',
        contactEmail: 'ops.mexico@iss-shipping.com',
        billingCurrency: 'USD',
        isDirect: true,
        notes:
          'Tarifas estándar ISS para atención directa sin acuerdo CLS. Conecte su Google Sheets o agregue sus tarifas y clientes CLS reales.',
        updatedAt: now,
      },
    ],
    tariffs: [],
    surcharges: [],
    agreements: [],
    agreementDataUrls: {},
    settings: defaultPortalSettings(),
    pdaConfig: null,
    pdaRecords: [],
    pdaOpsRates: [],
  };

  if (seedCsvRaw && seedCsvRaw.trim()) {
    importCsvIntoState(state, seedCsvRaw);
  }

  const protexa = state.terminals.find((t) => t.name.toLowerCase() === 'protexa');
  if (protexa) {
    state.subterminals.push(
      {
        id: 'sub-protexa-p1',
        portId: protexa.portId,
        terminalId: protexa.id,
        code: 'PROTEXA-1P',
        name: 'PROTEXA · 1a Posición de Atraque',
        berthPosition: 'Muelle 1a Posición',
        notes: 'Atraque $10.64 LOA x Factor x Hrs',
        updatedAt: now,
      },
      {
        id: 'sub-protexa-p2',
        portId: protexa.portId,
        terminalId: protexa.id,
        code: 'PROTEXA-2P',
        name: 'PROTEXA · 2a Posición de Atraque',
        berthPosition: 'Muelle 2a Posición',
        notes: 'Atraque $5.32 LOA x Factor x Hrs',
        updatedAt: now,
      }
    );
  }

  const pajaritos = state.terminals.find((t) => t.name.toLowerCase().includes('pajaritos'));
  if (pajaritos) {
    state.subterminals.push(
      {
        id: 'sub-paj-m1',
        portId: pajaritos.portId,
        terminalId: pajaritos.id,
        code: 'PAJ-M1',
        name: 'Pajaritos · Muelle 1 Petroquímicos',
        berthPosition: 'Banda Este Muelle 1',
        notes: 'Fluidos petroquímicos y productos limpios',
        updatedAt: now,
      },
      {
        id: 'sub-paj-m4',
        portId: pajaritos.portId,
        terminalId: pajaritos.id,
        code: 'PAJ-M4',
        name: 'Pajaritos · Muelle 4 Amoniaco / Gas',
        berthPosition: 'Banda Oeste Muelle 4',
        notes: 'Operación presurizada ISGOTT',
        updatedAt: now,
      }
    );
  }

  const tum = state.terminals.find((t) => t.name.toLowerCase().startsWith('tum'));
  if (tum) {
    state.subterminals.push(
      {
        id: 'sub-tum-1',
        portId: tum.portId,
        terminalId: tum.id,
        code: 'TUM-I',
        name: 'TUM I · Usos Múltiples y Car Carrier',
        berthPosition: 'Posición TUM I',
        notes: 'Rampa Ro-Ro y carga general',
        updatedAt: now,
      },
      {
        id: 'sub-tum-2',
        portId: tum.portId,
        terminalId: tum.id,
        code: 'TUM-II',
        name: 'TUM II · Acero y Carga Proyecto',
        berthPosition: 'Posición TUM II',
        notes: 'Grúas móviles y patio de acero',
        updatedAt: now,
      },
      {
        id: 'sub-tum-3',
        portId: tum.portId,
        terminalId: tum.id,
        code: 'TUM-III',
        name: 'TUM III · Granel y Contenedores',
        berthPosition: 'Posición TUM III',
        notes: 'Acceso ferroviario intermodal',
        updatedAt: now,
      }
    );
  }

  return state;
}

let memoryDb: StaticPortalDb | null = null;

function loadDb(): StaticPortalDb {
  if (memoryDb) return memoryDb;
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<StaticPortalDb>;
        if (Array.isArray(parsed.ports) && Array.isArray(parsed.tariffs)) {
          memoryDb = {
            ports: parsed.ports,
            terminals: parsed.terminals ?? [],
            subterminals: parsed.subterminals ?? [],
            clsClients:
              Array.isArray(parsed.clsClients) && parsed.clsClients.length > 0
                ? parsed.clsClients
                : createSeededState().clsClients,
            tariffs: parsed.tariffs,
            surcharges: parsed.surcharges ?? [],
            agreements: parsed.agreements ?? [],
            agreementDataUrls: parsed.agreementDataUrls ?? {},
            settings: { ...defaultPortalSettings(), ...(parsed.settings ?? {}) },
            pdaConfig: parsed.pdaConfig ?? null,
            pdaRecords: parsed.pdaRecords ?? [],
            pdaOpsRates: parsed.pdaOpsRates ?? [],
          };
          return memoryDb;
        }
      }
    } catch {
      // Fall through to fresh seed
    }
  }
  memoryDb = createSeededState();
  saveDb(memoryDb);
  return memoryDb;
}

function saveDb(state: StaticPortalDb): void {
  memoryDb = state;
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore storage quota errors gracefully
    }
  }
}

function computeSummary(state: StaticPortalDb): DirectorySummary {
  return {
    totalPorts: state.ports.filter((p) => p.id !== 'general').length,
    totalTerminals: state.terminals.length,
    totalSubterminals: state.subterminals.length,
    totalPortTariffs: state.tariffs.filter((t) => t.tariffCategory === 'port').length,
    totalClsClients: state.clsClients.filter((c) => !c.isDirect).length,
    totalClsTariffs: state.tariffs.filter((t) => t.tariffCategory === 'cls').length,
    totalSurcharges: state.surcharges.length,
    publicAgreements: state.agreements.filter((a) => a.isPublic).length,
  };
}

function enrichTariff(state: StaticPortalDb, t: TariffRecord): TariffRecord {
  const port = t.portId ? state.ports.find((p) => p.id === t.portId) : null;
  const term = t.terminalId ? state.terminals.find((x) => x.id === t.terminalId) : null;
  const sub = t.subterminalId ? state.subterminals.find((x) => x.id === t.subterminalId) : null;
  const cls = t.clsClientId ? state.clsClients.find((x) => x.id === t.clsClientId) : null;
  return {
    ...t,
    portName: port?.name ?? null,
    portCode: port?.code ?? null,
    terminalName: term?.name ?? null,
    terminalOperator: term?.operator ?? null,
    subterminalName: sub?.name ?? null,
    clsClientName: cls?.name ?? null,
  };
}

function enrichSurcharge(state: StaticPortalDb, s: SurchargeRecord): SurchargeRecord {
  const port = s.portId ? state.ports.find((p) => p.id === s.portId) : null;
  const term = s.terminalId ? state.terminals.find((x) => x.id === s.terminalId) : null;
  const cls = s.clsClientId ? state.clsClients.find((x) => x.id === s.clsClientId) : null;
  return {
    ...s,
    portName: port?.name ?? null,
    terminalName: term?.name ?? null,
    clsClientName: cls?.name ?? null,
  };
}

function enrichAgreement(state: StaticPortalDb, a: AgreementRecord): AgreementRecord {
  const port = a.portId ? state.ports.find((p) => p.id === a.portId) : null;
  const term = a.terminalId ? state.terminals.find((x) => x.id === a.terminalId) : null;
  const cls = a.clsClientId ? state.clsClients.find((x) => x.id === a.clsClientId) : null;
  return {
    ...a,
    portName: port?.name ?? null,
    terminalName: term?.name ?? null,
    clsClientName: cls?.name ?? null,
  };
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('No se pudo leer el archivo seleccionado.'));
    reader.readAsDataURL(file);
  });
}

export function getStaticAgreementDataUrl(id: string): string | null {
  const db = loadDb();
  return db.agreementDataUrls[id] || null;
}

export const staticStore = {
  bootstrap(): BootstrapPayload {
    const db = loadDb();
    const ports = [...db.ports].sort((a, b) => {
      if (a.id === 'general') return 1;
      if (b.id === 'general') return -1;
      return a.name.localeCompare(b.name);
    });
    const terminals = [...db.terminals].sort((a, b) => a.name.localeCompare(b.name));
    const subterminals = [...db.subterminals].sort((a, b) => a.name.localeCompare(b.name));
    const clsClients = [...db.clsClients].sort((a, b) => {
      if (a.isDirect !== b.isDirect) return a.isDirect ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
    return {
      ports,
      terminals,
      subterminals,
      clsClients,
      cargoServices: [...CARGO_SERVICES],
      settings: db.settings,
      summary: computeSummary(db),
    };
  },

  fetchTariffs(includePrivate = true): TariffRecord[] {
    const db = loadDb();
    const list = includePrivate ? db.tariffs : db.tariffs.filter((t) => t.isPublic);
    return list.map((t) => enrichTariff(db, t));
  },

  createTariff(input: TariffFormInput): { tariff: TariffRecord; summary: DirectorySummary } {
    const db = loadDb();
    const errs = validateTariffInput(input);
    if (errs.length > 0) throw new Error(errs.join(' '));
    const now = new Date().toISOString();
    const created: TariffRecord = {
      id: makeId('tar'),
      portId: input.portId || null,
      terminalId: input.terminalId || null,
      subterminalId: input.subterminalId || null,
      clsClientId: input.tariffCategory === 'cls' ? input.clsClientId || null : null,
      tariffCategory: input.tariffCategory,
      chapter: input.chapter.trim(),
      code: (input.code || '').trim(),
      optic: (input.optic || '').trim(),
      description: (input.description || '').trim(),
      conceptEs: input.conceptEs.trim(),
      conceptEn: (input.conceptEn || input.conceptEs).trim(),
      cargoService: input.cargoService.trim(),
      unitBase: input.unitBase.trim(),
      formulaExpr: (input.formulaExpr || '').trim() || inferFormulaFromUnit(input.unitBase),
      conditionNote: (input.conditionNote || '').trim(),
      currency: input.currency,
      rateAmount: input.rateAmount,
      effectiveDate: input.effectiveDate || now.slice(0, 10),
      validUntil: input.validUntil || null,
      operatorRef: (input.operatorRef || '').trim(),
      isPublic: input.isPublic !== false,
      updatedAt: now,
    };
    db.tariffs.push(created);
    saveDb(db);
    return { tariff: enrichTariff(db, created), summary: computeSummary(db) };
  },

  updateTariff(
    id: string,
    input: TariffFormInput
  ): { tariff: TariffRecord; summary: DirectorySummary } {
    const db = loadDb();
    const idx = db.tariffs.findIndex((t) => t.id === id);
    if (idx < 0) throw new Error('Tarifa no encontrada.');
    const errs = validateTariffInput(input);
    if (errs.length > 0) throw new Error(errs.join(' '));
    const now = new Date().toISOString();
    const updated: TariffRecord = {
      ...db.tariffs[idx],
      ...input,
      code: (input.code ?? db.tariffs[idx].code ?? '').trim(),
      optic: (input.optic ?? db.tariffs[idx].optic ?? '').trim(),
      description: (input.description ?? db.tariffs[idx].description ?? '').trim(),
      formulaExpr: (input.formulaExpr || '').trim() || inferFormulaFromUnit(input.unitBase),
      updatedAt: now,
    };
    db.tariffs[idx] = updated;
    saveDb(db);
    return { tariff: enrichTariff(db, updated), summary: computeSummary(db) };
  },

  deleteTariff(id: string): { deleted: boolean; summary: DirectorySummary } {
    const db = loadDb();
    db.tariffs = db.tariffs.filter((t) => t.id !== id);
    saveDb(db);
    return { deleted: true, summary: computeSummary(db) };
  },

  createPort(input: {
    name: string;
    code: string;
    state: string;
    coast: string;
    authority: string;
  }): { port: PortRecord; summary: DirectorySummary } {
    const db = loadDb();
    const id = slugifyId('', input.name);
    const code = input.code.trim().toUpperCase();
    if (db.ports.some((p) => p.id === id || p.code === code)) {
      throw new Error('Ya existe un puerto con ese nombre o código.');
    }
    const port: PortRecord = {
      id,
      code,
      name: input.name.trim(),
      state: (input.state || 'México').trim(),
      coast: (input.coast || 'Golfo de México').trim(),
      authority: (input.authority || `ASIPONA ${input.name}`).trim(),
      updatedAt: new Date().toISOString(),
    };
    db.ports.push(port);
    saveDb(db);
    return { port, summary: computeSummary(db) };
  },

  deletePort(id: string): { deleted: boolean; summary: DirectorySummary } {
    if (id === 'general') throw new Error('No se puede eliminar la categoría Federal Nacional.');
    const db = loadDb();
    db.ports = db.ports.filter((p) => p.id !== id);
    db.terminals = db.terminals.filter((t) => t.portId !== id);
    db.subterminals = db.subterminals.filter((s) => s.portId !== id);
    db.tariffs = db.tariffs.filter((t) => t.portId !== id);
    saveDb(db);
    return { deleted: true, summary: computeSummary(db) };
  },

  createTerminal(input: {
    portId: string;
    code: string;
    name: string;
    operator: string;
    specialty: string;
    berths: number;
    maxDraftM: number;
    notes: string;
  }): { terminal: TerminalRecord; summary: DirectorySummary } {
    const db = loadDb();
    const terminal: TerminalRecord = {
      id: makeId('term'),
      portId: input.portId,
      code: input.code.trim().toUpperCase(),
      name: input.name.trim(),
      operator: (input.operator || input.name).trim(),
      specialty: (input.specialty || 'Multipropósito').trim(),
      berths: Number(input.berths) > 0 ? Math.round(Number(input.berths)) : 1,
      maxDraftM: Number(input.maxDraftM) > 0 ? Number(input.maxDraftM) : 12,
      notes: (input.notes || '').trim(),
      updatedAt: new Date().toISOString(),
    };
    db.terminals.push(terminal);
    saveDb(db);
    return { terminal, summary: computeSummary(db) };
  },

  deleteTerminal(id: string): { deleted: boolean; summary: DirectorySummary } {
    const db = loadDb();
    db.terminals = db.terminals.filter((t) => t.id !== id);
    db.subterminals = db.subterminals.filter((s) => s.terminalId !== id);
    saveDb(db);
    return { deleted: true, summary: computeSummary(db) };
  },

  createSubterminal(input: {
    portId: string;
    terminalId: string;
    code: string;
    name: string;
    berthPosition: string;
    notes: string;
  }): { subterminal: SubterminalRecord; summary: DirectorySummary } {
    const db = loadDb();
    const subterminal: SubterminalRecord = {
      id: makeId('sub'),
      portId: input.portId,
      terminalId: input.terminalId,
      code: input.code.trim().toUpperCase(),
      name: input.name.trim(),
      berthPosition: (input.berthPosition || '').trim(),
      notes: (input.notes || '').trim(),
      updatedAt: new Date().toISOString(),
    };
    db.subterminals.push(subterminal);
    saveDb(db);
    return { subterminal, summary: computeSummary(db) };
  },

  deleteSubterminal(id: string): { deleted: boolean; summary: DirectorySummary } {
    const db = loadDb();
    db.subterminals = db.subterminals.filter((s) => s.id !== id);
    saveDb(db);
    return { deleted: true, summary: computeSummary(db) };
  },

  createClsClient(input: {
    code: string;
    name: string;
    category: string;
    contactEmail: string;
    billingCurrency: 'USD' | 'MXN';
    notes: string;
  }): { clsClient: ClsClientRecord; summary: DirectorySummary } {
    const db = loadDb();
    const code = input.code.trim().toUpperCase();
    const id = slugifyId('cls', code);
    if (db.clsClients.some((c) => c.id === id || c.code === code)) {
      throw new Error('Ya existe un cliente CLS con ese código.');
    }
    const clsClient: ClsClientRecord = {
      id,
      code,
      name: input.name.trim(),
      category: (input.category || 'Naviera / CLS').trim(),
      contactEmail: (input.contactEmail || '').trim(),
      billingCurrency: input.billingCurrency === 'MXN' ? 'MXN' : 'USD',
      isDirect: false,
      notes: (input.notes || '').trim(),
      updatedAt: new Date().toISOString(),
    };
    db.clsClients.push(clsClient);
    saveDb(db);
    return { clsClient, summary: computeSummary(db) };
  },

  deleteClsClient(id: string): { deleted: boolean; summary: DirectorySummary } {
    if (id === 'cls-direct') {
      throw new Error('No se puede eliminar la tarifa base de Atención Directa.');
    }
    const db = loadDb();
    db.clsClients = db.clsClients.filter((c) => c.id !== id);
    db.tariffs = db.tariffs.filter((t) => t.clsClientId !== id);
    saveDb(db);
    return { deleted: true, summary: computeSummary(db) };
  },

  fetchSurcharges(): SurchargeRecord[] {
    const db = loadDb();
    return db.surcharges.map((s) => enrichSurcharge(db, s));
  },

  createSurcharge(
    input: SurchargeFormInput
  ): { surcharge: SurchargeRecord; summary: DirectorySummary } {
    const db = loadDb();
    const errs = validateSurchargeInput(input);
    if (errs.length > 0) throw new Error(errs.join(' '));
    const surcharge: SurchargeRecord = {
      id: makeId('sur'),
      ...input,
      updatedAt: new Date().toISOString(),
    };
    db.surcharges.push(surcharge);
    saveDb(db);
    return { surcharge: enrichSurcharge(db, surcharge), summary: computeSummary(db) };
  },

  deleteSurcharge(id: string): { deleted: boolean; summary: DirectorySummary } {
    const db = loadDb();
    db.surcharges = db.surcharges.filter((s) => s.id !== id);
    saveDb(db);
    return { deleted: true, summary: computeSummary(db) };
  },

  fetchAgreements(publicOnly = false): AgreementRecord[] {
    const db = loadDb();
    const list = publicOnly ? db.agreements.filter((a) => a.isPublic) : db.agreements;
    return list.map((a) => enrichAgreement(db, a));
  },

  async uploadAgreement(
    payload: {
      file: File;
      title: string;
      clsClientId: string;
      portId: string | null;
      cargoService: string;
      referenceCode: string;
      effectiveDate: string;
      expiryDate: string | null;
      isPublic: boolean;
    },
    onProgress: (percent: number) => void
  ): Promise<{ agreement: AgreementRecord; summary: DirectorySummary }> {
    const db = loadDb();
    onProgress(35);
    const dataUrl = await readFileAsDataUrl(payload.file);
    onProgress(85);
    const id = makeId('agr');
    const now = new Date().toISOString();
    const agreement: AgreementRecord = {
      id,
      clsClientId: payload.clsClientId,
      portId: payload.portId,
      terminalId: null,
      tariffId: null,
      cargoService: payload.cargoService || 'Agenciamiento (Agency Fee)',
      title: payload.title.trim(),
      referenceCode: payload.referenceCode.trim() || `CLS-AGR-${Date.now().toString().slice(-6)}`,
      effectiveDate: payload.effectiveDate || now.slice(0, 10),
      expiryDate: payload.expiryDate || null,
      fileName: payload.file.name,
      mimeType: payload.file.type || 'application/pdf',
      fileSize: payload.file.size,
      isPublic: payload.isPublic,
      uploadedBy: 'ISS Operaciones México',
      uploadedAt: now,
    };
    db.agreements.unshift(agreement);
    db.agreementDataUrls[id] = dataUrl;
    saveDb(db);
    onProgress(100);
    return { agreement: enrichAgreement(db, agreement), summary: computeSummary(db) };
  },

  toggleAgreementVisibility(
    id: string,
    isPublic: boolean
  ): { agreement: AgreementRecord; summary: DirectorySummary } {
    const db = loadDb();
    const idx = db.agreements.findIndex((a) => a.id === id);
    if (idx < 0) throw new Error('Acuerdo no encontrado.');
    db.agreements[idx] = { ...db.agreements[idx], isPublic };
    saveDb(db);
    return { agreement: enrichAgreement(db, db.agreements[idx]), summary: computeSummary(db) };
  },

  deleteAgreement(id: string): { deleted: boolean; summary: DirectorySummary } {
    const db = loadDb();
    db.agreements = db.agreements.filter((a) => a.id !== id);
    delete db.agreementDataUrls[id];
    saveDb(db);
    return { deleted: true, summary: computeSummary(db) };
  },

  updateSettings(input: Partial<PortalSettings>): { settings: PortalSettings } {
    const db = loadDb();
    db.settings = { ...db.settings, ...input };
    saveDb(db);
    return { settings: db.settings };
  },

  async uploadMedia(
    file: File,
    target: 'hero' | 'logo'
  ): Promise<{ url: string; settings: PortalSettings }> {
    const db = loadDb();
    const dataUrl = await readFileAsDataUrl(file);
    if (target === 'logo') db.settings.logoImageUrl = dataUrl;
    else db.settings.heroImageUrl = dataUrl;
    saveDb(db);
    return { url: dataUrl, settings: db.settings };
  },

  importCsv(csvText: string): {
    portsCreated: number;
    terminalsCreated: number;
    tariffsInserted: number;
    summary: DirectorySummary;
  } {
    const db = loadDb();
    const res = importCsvIntoState(db, csvText);
    saveDb(db);
    return { ...res, summary: computeSummary(db) };
  },

  importLiveGoogleSheets(payload: {
    spreadsheetUrl: string;
    replaceExisting: boolean;
    tabs: Array<{
      title: string;
      target: string;
      rows: Array<Record<string, unknown>>;
    }>;
  }) {
    const db = loadDb();
    const now = new Date().toISOString();
    const today = now.slice(0, 10);

    const counts = {
      portTariffs: 0,
      agency: 0,
      husbandry: 0,
      crewChange: 0,
      clsTariffs: 0,
      clsClientsCreated: 0,
      portsCreated: 0,
      terminalsCreated: 0,
      productRates: 0,
    };

    if (payload.replaceExisting) {
      const targets = new Set(payload.tabs.map((t) => String(t.target ?? '')));
      if (targets.has('port_tariffs')) {
        db.tariffs = db.tariffs.filter((t) => t.tariffCategory !== 'port');
      }
      if (targets.has('agency')) {
        db.tariffs = db.tariffs.filter(
          (t) =>
            !(
              t.tariffCategory === 'cls' &&
              t.clsClientId === 'cls-direct' &&
              classifyServiceKind(t) === 'agency'
            )
        );
      }
      if (targets.has('husbandry')) {
        db.tariffs = db.tariffs.filter(
          (t) =>
            !(
              t.tariffCategory === 'cls' &&
              t.clsClientId === 'cls-direct' &&
              classifyServiceKind(t) === 'husbandry'
            )
        );
      }
      if (targets.has('crew_change')) {
        db.tariffs = db.tariffs.filter(
          (t) =>
            !(
              t.tariffCategory === 'cls' &&
              t.clsClientId === 'cls-direct' &&
              classifyServiceKind(t) === 'crew_change'
            )
        );
      }
      if (targets.has('cls_tariffs')) {
        db.tariffs = db.tariffs.filter(
          (t) => !(t.tariffCategory === 'cls' && t.clsClientId !== 'cls-direct')
        );
      }
    }

    for (const tab of payload.tabs) {
      const target = String(tab.target ?? 'skip');
      const tabTitle = String(tab.title ?? 'Google Sheet').trim();
      const rows = Array.isArray(tab.rows) ? tab.rows : [];
      if (target === 'skip' || rows.length === 0) continue;

      for (const row of rows) {
        const conceptEs = String(row.conceptEs ?? '').trim();
        if (!conceptEs) continue;
        const conceptEn = String(row.conceptEn ?? conceptEs).trim() || conceptEs;
        const unitBase = String(row.unitBase ?? 'Por escala').trim() || 'Por escala';
        const formulaExpr = String(row.formulaExpr ?? '').trim() || inferFormulaFromUnit(unitBase);
        const currency: 'MXN' | 'USD' = row.currency === 'MXN' ? 'MXN' : 'USD';
        const rateAmount =
          row.rateAmount !== null &&
          row.rateAmount !== undefined &&
          Number.isFinite(Number(row.rateAmount))
            ? Number(row.rateAmount)
            : null;
        const code = String(row.code ?? '').trim();
        const optic = String(row.optic ?? '').trim();
        const description = String(row.description ?? '').trim();
        const conditionNote = String(row.conditionNote ?? '').trim();
        const operatorRef = String(row.operatorRef ?? tabTitle).trim();

        if (target === 'product_rates') {
          if (rateAmount === null || rateAmount <= 0) continue;
          let rawPort = String(row.portName ?? '').trim() || 'Coatzacoalcos';
          if (rawPort.toLowerCase() === 'progreso, yuc.') rawPort = 'Progreso';
          const portSlug = slugifyId('', rawPort);
          const existingPort = db.ports.find(
            (p) => p.id === portSlug || p.name.toLowerCase() === rawPort.toLowerCase()
          );
          const resolvedPortId = existingPort ? existingPort.id : portSlug;
          const rawTerm = String(row.terminalName ?? '').trim();
          const resolvedTerminalId =
            rawTerm && rawTerm.toLowerCase() !== 'todas' && rawTerm.toLowerCase() !== 'general'
              ? db.terminals.find(
                  (t) =>
                    t.portId === resolvedPortId && t.name.toLowerCase() === rawTerm.toLowerCase()
                )?.id ?? slugifyId(`term-${resolvedPortId}`, rawTerm)
              : 'all';
          const prodNorm = conceptEs.trim().toUpperCase().replace(/\s+/g, ' ');
          const purpose = String(row.chapter ?? 'ALL').trim().toUpperCase() || 'ALL';
          const opsRateUnit = unitBase || 'MT/HR';
          const quantityUnit = optic || (opsRateUnit.toUpperCase().includes('CBM') ? 'CBM' : 'MT');
          const nextRec: PdaOpsRateRecord = {
            id: makeId('opr'),
            portId: resolvedPortId,
            portName: rawPort,
            terminalId: resolvedTerminalId,
            terminalName: rawTerm || 'Todas',
            product: conceptEs,
            vesselType: String(row.description ?? 'ALL').trim() || 'ALL',
            purpose,
            opsRate: rateAmount,
            opsRateUnit,
            quantityUnit,
            notes: conditionNote,
            updatedAt: now,
          };
          const existingIdx = db.pdaOpsRates.findIndex(
            (r) =>
              r.portId === resolvedPortId &&
              r.terminalId === resolvedTerminalId &&
              r.product.trim().toUpperCase().replace(/\s+/g, ' ') === prodNorm &&
              r.purpose === purpose
          );
          if (existingIdx >= 0) db.pdaOpsRates[existingIdx] = nextRec;
          else db.pdaOpsRates.unshift(nextRec);
          counts.productRates++;
          continue;
        }

        if (target === 'port_tariffs') {
          let rawPort = String(row.portName ?? '').trim() || 'General (Federal)';
          if (rawPort.toLowerCase() === 'progreso, yuc.') rawPort = 'Progreso';
          const isGeneral =
            rawPort.toLowerCase().includes('general') ||
            rawPort.toLowerCase().includes('federal') ||
            rawPort.toLowerCase().includes('todos');
          let portId = 'general';
          if (!isGeneral) {
            const slug = slugifyId('', rawPort);
            const existing = db.ports.find(
              (p) => p.id === slug || p.name.toLowerCase() === rawPort.toLowerCase()
            );
            if (existing) {
              portId = existing.id;
            } else {
              portId = slug;
              const unCode = `MX${rawPort.replace(/[^A-Za-z]/g, '').slice(0, 3).toUpperCase().padEnd(3, 'X')}`;
              db.ports.push({
                id: portId,
                code: unCode,
                name: rawPort,
                state: 'México',
                coast: 'Golfo / Pacífico',
                authority: `ASIPONA ${rawPort}`,
                updatedAt: now,
              });
              counts.portsCreated++;
            }
          }
          const rawTerm = String(row.terminalName ?? '').trim();
          let terminalId: string | null = null;
          if (
            rawTerm &&
            rawTerm.toLowerCase() !== 'general' &&
            rawTerm.toLowerCase() !== 'todas' &&
            portId !== 'general'
          ) {
            const existingTerm = db.terminals.find(
              (t) => t.portId === portId && t.name.toLowerCase() === rawTerm.toLowerCase()
            );
            if (existingTerm) {
              terminalId = existingTerm.id;
            } else {
              terminalId = slugifyId(`term-${portId}`, rawTerm);
              db.terminals.push({
                id: terminalId,
                portId,
                code: rawTerm.replace(/[^A-Za-z0-9]/g, '').slice(0, 8).toUpperCase() || 'TERM',
                name: rawTerm,
                operator: rawTerm,
                specialty: 'Operación Portuaria',
                berths: 2,
                maxDraftM: 12,
                notes: `Importado desde hoja ${tabTitle}`,
                updatedAt: now,
              });
              counts.terminalsCreated++;
            }
          }
          const rawChapterStr = String(row.chapter ?? '').trim();
          const isGenericSheetName =
            !rawChapterStr ||
            /^base[_\s-]*tarifas$/i.test(rawChapterStr) ||
            /^hoja\s*\d+$/i.test(rawChapterStr) ||
            /^sheet\s*\d+$/i.test(rawChapterStr);
          const chapter = isGenericSheetName ? 'Pilotaje / Factor UAB' : rawChapterStr;
          const defaultOptic = resolveDefaultOpticMeta(chapter);
          db.tariffs.push({
            id: makeId('tar_gs'),
            portId,
            terminalId,
            subterminalId: null,
            clsClientId: null,
            tariffCategory: 'port',
            chapter,
            code: code || defaultOptic.code,
            optic: optic || defaultOptic.optic,
            description: description || defaultOptic.description,
            conceptEs,
            conceptEn,
            cargoService: 'Gastos Portuarios / Navegación',
            unitBase,
            formulaExpr,
            conditionNote,
            currency,
            rateAmount,
            effectiveDate: today,
            validUntil: null,
            operatorRef,
            isPublic: true,
            updatedAt: now,
          });
          counts.portTariffs++;
          continue;
        }

        // Agency, Husbandry, Crew Change, or CLS Tariffs
        let clsClientId = 'cls-direct';
        const rawClsName = String(row.clsName ?? row.clsClientName ?? '').trim();
        const resolveOrCreateClsClient = (clientName: string): string => {
          const targetId = slugifyId('cls', clientName);
          const existingCls = db.clsClients.find(
            (c) => c.name.toLowerCase() === clientName.toLowerCase() || c.id === targetId
          );
          if (existingCls) {
            return existingCls.id;
          }
          const baseCode =
            clientName
              .normalize('NFD')
              .replace(/[\u0300-\u036f]/g, '')
              .replace(/[^A-Za-z0-9]/g, '')
              .slice(0, 10)
              .toUpperCase() || 'CLS';
          let clientCode = baseCode;
          let suffix = 2;
          while (db.clsClients.some((c) => c.code.toLowerCase() === clientCode.toLowerCase())) {
            clientCode = `${baseCode.slice(0, 8)}${suffix}`;
            suffix++;
          }
          db.clsClients.push({
            id: targetId,
            code: clientCode,
            name: clientName,
            category: 'Cliente CLS (Google Sheets)',
            contactEmail: '',
            billingCurrency: currency,
            isDirect: false,
            notes: `Importado desde pestaña ${tabTitle}`,
            updatedAt: now,
          });
          counts.clsClientsCreated++;
          return targetId;
        };

        if (target === 'cls_tariffs' && rawClsName && !rawClsName.toLowerCase().includes('direct')) {
          clsClientId = resolveOrCreateClsClient(rawClsName);
        } else if (target === 'cls_tariffs' && !rawClsName) {
          const normTitle = tabTitle.toLowerCase();
          if (
            !normTitle.includes('tarif') &&
            !normTitle.includes('cls') &&
            !normTitle.includes('hoja') &&
            !normTitle.includes('sheet')
          ) {
            clsClientId = resolveOrCreateClsClient(tabTitle);
          }
        }

        let chapter = String(row.chapter ?? '').trim();
        let cargoService = 'Agenciamiento (Agency Fee)';
        if (target === 'agency') {
          chapter = chapter || 'Agenciamiento';
          cargoService = 'Agenciamiento (Agency Fee)';
          counts.agency++;
        } else if (target === 'husbandry') {
          chapter = chapter || 'Husbandry Services';
          cargoService = 'Husbandry Services';
          counts.husbandry++;
        } else if (target === 'crew_change') {
          chapter = chapter || 'Crew Change Services';
          cargoService = 'Crew Change Services';
          counts.crewChange++;
        } else {
          chapter = chapter || 'Agenciamiento';
          const hay = `${chapter} ${conceptEs} ${unitBase}`.toLowerCase();
          if (hay.includes('crew') || hay.includes('tripul') || hay.includes('oktb')) {
            cargoService = 'Crew Change Services';
          } else if (
            hay.includes('husband') ||
            hay.includes('hsuband') ||
            hay.includes('ctm') ||
            hay.includes('spares')
          ) {
            cargoService = 'Husbandry Services';
          } else {
            cargoService = 'Agenciamiento (Agency Fee)';
          }
          counts.clsTariffs++;
        }

        db.tariffs.push({
          id: makeId('tar_gs'),
          portId: null,
          terminalId: null,
          subterminalId: null,
          clsClientId,
          tariffCategory: 'cls',
          chapter,
          code,
          optic,
          description,
          conceptEs,
          conceptEn,
          cargoService,
          unitBase,
          formulaExpr,
          conditionNote,
          currency,
          rateAmount,
          effectiveDate: today,
          validUntil: null,
          operatorRef,
          isPublic: true,
          updatedAt: now,
        });
      }
    }

    if (
      payload.replaceExisting &&
      payload.tabs.some((t) => String(t.target ?? '') === 'cls_tariffs')
    ) {
      const usedClsIds = new Set<string>();
      for (const t of db.tariffs) {
        if (t.clsClientId) usedClsIds.add(t.clsClientId);
      }
      for (const a of db.agreements) {
        if (a.clsClientId) usedClsIds.add(a.clsClientId);
      }
      db.clsClients = db.clsClients.filter(
        (c) => c.isDirect || c.id === 'cls-direct' || usedClsIds.has(c.id)
      );
    }

    if (payload.spreadsheetUrl) {
      db.settings.sheetsSpreadsheetUrl = payload.spreadsheetUrl;
    }
    db.settings.lastSyncAt = now;
    saveDb(db);
    return {
      ok: true,
      counts,
      settings: db.settings,
      summary: computeSummary(db),
    };
  },

  fetchPdaConfig(): PdaWorkspaceConfig | null {
    return loadDb().pdaConfig;
  },

  savePdaConfig(config: PdaWorkspaceConfig): PdaWorkspaceConfig {
    const db = loadDb();
    const stamped: PdaWorkspaceConfig = { ...config, updatedAt: new Date().toISOString() };
    db.pdaConfig = stamped;
    saveDb(db);
    return stamped;
  },

  resetPdaConfig(): void {
    const db = loadDb();
    db.pdaConfig = null;
    saveDb(db);
  },

  fetchPdaRecords(): PdaSavedRecord[] {
    return [...loadDb().pdaRecords].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  },

  savePdaRecord(
    payload: Omit<PdaSavedRecord, 'id' | 'createdAt' | 'updatedAt'>
  ): { record: PdaSavedRecord; opsRate: PdaOpsRateRecord | null } {
    const db = loadDb();
    const now = new Date().toISOString();
    const record: PdaSavedRecord = {
      ...payload,
      id: makeId('pda'),
      createdAt: now,
      updatedAt: now,
    };
    db.pdaRecords.unshift(record);
    saveDb(db);

    let learnedRate: PdaOpsRateRecord | null = null;
    const fd = payload.formData;
    if (payload.product?.trim() && fd && Number(fd.opsRate) > 0) {
      learnedRate = staticStore.upsertPdaOpsRate({
        portId: payload.portId || fd.portId || 'coatzacoalcos',
        portName: payload.portName,
        terminalId: fd.terminalId || 'all',
        product: payload.product,
        vesselType: payload.vesselType || fd.vesselType || 'ALL',
        purpose: payload.purpose || fd.purpose || 'ALL',
        opsRate: Number(fd.opsRate),
        opsRateUnit: fd.opsRateUnit || 'MT/HR',
        quantityUnit: fd.quantityUnit || 'MT',
        notes: `Aprendido de PDA ${payload.vesselName || 'TBN'}`,
      });
    }

    return { record, opsRate: learnedRate };
  },

  savePdaDriveFolder(
    folderUrl: string,
    folderName: string
  ): { pdaDriveFolderUrl: string; pdaDriveFolderName: string } {
    const db = loadDb();
    if (db.pdaConfig) {
      db.pdaConfig = {
        ...db.pdaConfig,
        pdaDriveFolderUrl: folderUrl,
        pdaDriveFolderName: folderName,
        updatedAt: new Date().toISOString(),
      };
      saveDb(db);
    }
    return { pdaDriveFolderUrl: folderUrl, pdaDriveFolderName: folderName };
  },

  updatePdaRecordLinks(
    id: string,
    links: { sheetUrl?: string | null; drivePdfUrl?: string | null; driveFolderId?: string | null }
  ): PdaSavedRecord {
    const db = loadDb();
    const idx = db.pdaRecords.findIndex((r) => r.id === id);
    if (idx < 0) throw new Error('PDA no encontrada.');
    const updated: PdaSavedRecord = {
      ...db.pdaRecords[idx],
      ...(links.sheetUrl !== undefined ? { sheetUrl: links.sheetUrl } : {}),
      ...(links.drivePdfUrl !== undefined ? { drivePdfUrl: links.drivePdfUrl } : {}),
      ...(links.driveFolderId !== undefined ? { driveFolderId: links.driveFolderId } : {}),
      updatedAt: new Date().toISOString(),
    };
    db.pdaRecords[idx] = updated;
    saveDb(db);
    return updated;
  },

  deletePdaRecord(id: string): void {
    const db = loadDb();
    db.pdaRecords = db.pdaRecords.filter((r) => r.id !== id);
    saveDb(db);
  },

  fetchPdaOpsRates(): PdaOpsRateRecord[] {
    return [...loadDb().pdaOpsRates].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  },

  upsertPdaOpsRate(input: {
    portId: string;
    portName?: string;
    terminalId?: string;
    terminalName?: string;
    product: string;
    vesselType?: string;
    purpose?: string;
    opsRate: number;
    opsRateUnit?: string;
    quantityUnit?: string;
    notes?: string;
  }): PdaOpsRateRecord {
    const db = loadDb();
    const now = new Date().toISOString();
    const terminalId = (input.terminalId || 'all').trim() || 'all';
    const prodNorm = input.product.trim().toUpperCase().replace(/\s+/g, ' ');
    const purpose = (input.purpose || 'ALL').trim().toUpperCase() || 'ALL';
    const portObj = db.ports.find((p) => p.id === input.portId);
    const termObj = db.terminals.find((t) => t.id === terminalId);
    const record: PdaOpsRateRecord = {
      id: makeId('opr'),
      portId: input.portId,
      portName: input.portName || portObj?.name || input.portId,
      terminalId,
      terminalName: input.terminalName || termObj?.name || 'Todas',
      product: input.product.trim(),
      vesselType: (input.vesselType || 'ALL').trim() || 'ALL',
      purpose,
      opsRate: Number(input.opsRate),
      opsRateUnit: (input.opsRateUnit || 'MT/HR').trim(),
      quantityUnit: (input.quantityUnit || 'MT').trim(),
      notes: (input.notes || '').trim(),
      updatedAt: now,
    };
    const idx = db.pdaOpsRates.findIndex(
      (r) =>
        r.portId === record.portId &&
        r.terminalId === record.terminalId &&
        r.product.trim().toUpperCase().replace(/\s+/g, ' ') === prodNorm &&
        r.purpose === record.purpose
    );
    if (idx >= 0) db.pdaOpsRates[idx] = record;
    else db.pdaOpsRates.unshift(record);
    saveDb(db);
    return record;
  },

  deletePdaOpsRate(id: string): void {
    const db = loadDb();
    db.pdaOpsRates = db.pdaOpsRates.filter((r) => r.id !== id);
    saveDb(db);
  },

  exportCatalogSnapshot(): {
    settings: PortalSettings;
    ports: PortRecord[];
    terminals: TerminalRecord[];
    subterminals: SubterminalRecord[];
    clsClients: ClsClientRecord[];
    tariffs: TariffRecord[];
    surcharges: SurchargeRecord[];
    pdaOpsRates: PdaOpsRateRecord[];
  } {
    const db = loadDb();
    return {
      settings: { ...db.settings },
      ports: [...db.ports],
      terminals: [...db.terminals],
      subterminals: [...db.subterminals],
      clsClients: [...db.clsClients],
      tariffs: [...db.tariffs],
      surcharges: [...db.surcharges],
      pdaOpsRates: [...db.pdaOpsRates],
    };
  },

  applyCloudSnapshot(snapshot: {
    settings: PortalSettings;
    ports: PortRecord[];
    terminals: TerminalRecord[];
    subterminals: SubterminalRecord[];
    clsClients: ClsClientRecord[];
    tariffs: TariffRecord[];
    surcharges: SurchargeRecord[];
    pdaOpsRates: PdaOpsRateRecord[];
  }): void {
    const current = loadDb();
    const hasDirectCls = snapshot.clsClients.some((c) => c.id === 'cls-direct' || c.isDirect);
    const directFallback = current.clsClients.find((c) => c.id === 'cls-direct') ?? {
      id: 'cls-direct',
      code: 'DIRECTO',
      name: 'Atención Directa (Sin acuerdo CLS · Tarifa Estándar ISS)',
      category: 'Directo / Spot',
      contactEmail: 'ops.mexico@iss-shipping.com',
      billingCurrency: 'USD' as const,
      isDirect: true,
      notes: 'Tarifas estándar ISS para atención directa sin acuerdo CLS.',
      updatedAt: new Date().toISOString(),
    };
    const nextDb: StaticPortalDb = {
      ...current,
      settings: { ...current.settings, ...snapshot.settings },
      ports: snapshot.ports,
      terminals: snapshot.terminals,
      subterminals: snapshot.subterminals,
      clsClients: hasDirectCls ? snapshot.clsClients : [directFallback, ...snapshot.clsClients],
      tariffs: snapshot.tariffs,
      surcharges: snapshot.surcharges,
      pdaOpsRates: snapshot.pdaOpsRates,
    };
    saveDb(nextDb);
  },
};
