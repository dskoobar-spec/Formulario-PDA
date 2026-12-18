import type {
  AgreementRecord,
  CurrencyCode,
  FilterState,
  LanguageMode,
  SurchargeFormInput,
  SurchargeRecord,
  TariffFormInput,
  TariffRecord,
  VesselFormulaVars,
} from './types';

export interface DualCurrencyAmounts {
  mxn: number;
  usd: number;
}

export interface TariffChapterGroup {
  chapter: string;
  indexLabel: string;
  items: TariffRecord[];
  clsCount: number;
  portCount: number;
}

export interface ParsedCsvRow {
  puerto: string;
  terminal: string;
  conceptoPrincipal: string;
  code: string;
  optic: string;
  descripcion: string;
  rubroCondicion: string;
  tarifa: number | null;
  unidadMedida: string;
}

const ALLOWED_UPLOAD_EXTENSIONS = new Set(['.pdf', '.docx', '.xlsx', '.png', '.jpg', '.jpeg']);
export const MAX_AGREEMENT_FILE_BYTES = 15 * 1024 * 1024; // 15 MB

export const DEFAULT_VESSEL_VARS: VesselFormulaVars = {
  TRB: 18500,
  LOA: 180,
  horas: 24,
  dias: 2,
  remolcadores: 2,
  toneladas: 1000,
  personas: 4,
  cabos: 12,
  cantidad: 1,
  montoCTM: 15000,
};

export function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function sanitizeRoe(rawRoe: number): number {
  if (!Number.isFinite(rawRoe) || rawRoe <= 0) {
    return 19.5;
  }
  return Math.min(Math.max(Number(rawRoe.toFixed(4)), 0.01), 500);
}

export function convertCurrency(
  amount: number | null,
  baseCurrency: CurrencyCode,
  roe: number
): DualCurrencyAmounts {
  const safeRoe = sanitizeRoe(roe);
  const safeAmount = amount !== null && Number.isFinite(amount) && amount >= 0 ? amount : 0;

  if (baseCurrency === 'USD') {
    return {
      usd: round2(safeAmount),
      mxn: round2(safeAmount * safeRoe),
    };
  }

  return {
    mxn: round2(safeAmount),
    usd: round2(safeAmount / safeRoe),
  };
}

/**
 * Infers a standard maritime formula expression from a unit description
 * (e.g. from the user's real Excel/CSV "UNIDAD DE MEDIDA / CUOTA").
 */
export function inferFormulaFromUnit(unitBase: string): string {
  const u = unitBase.toLowerCase();
  if (u.includes('loa') && u.includes('hrs')) return 'LOA * tarifa * horas';
  if (u.includes('trb') && u.includes('hr')) return 'TRB * tarifa * horas';
  if (u.includes('trb') && u.includes('factor')) return 'TRB * tarifa';
  if (u.includes('remolcador')) return 'tarifa * horas * remolcadores';
  if (u.includes('tonelada')) return 'toneladas * tarifa';
  if (u.includes('persona') || u.includes('tripulante')) return 'personas * tarifa';
  if (u.includes('cabos')) return 'cabos * tarifa';
  if (u.includes('diaria') || u.includes('por día') || u.includes('por dia')) return 'dias * tarifa';
  if (u.includes('por hora')) return 'horas * tarifa';
  if (u.includes('%') || u.includes('ctm')) return 'montoCTM * (tarifa / 100)';
  return 'tarifa * cantidad';
}

/**
 * Safe deterministic arithmetic parser for maritime tariff formulas.
 * Supports +, -, *, /, parentheses, numeric literals, and whitelisted vessel variables:
 * tarifa, TRB, LOA, horas, dias, remolcadores, toneladas, personas, cabos, cantidad, montoCTM.
 * Never uses eval() or new Function().
 */
export function evaluateTariffFormula(
  formulaExpr: string,
  rateAmount: number | null,
  vars: VesselFormulaVars
): number {
  if (rateAmount === null || !Number.isFinite(rateAmount)) return 0;

  const env: Record<string, number> = {
    tarifa: rateAmount,
    factor: rateAmount,
    TRB: vars.TRB,
    trb: vars.TRB,
    LOA: vars.LOA,
    loa: vars.LOA,
    horas: vars.horas,
    hrs: vars.horas,
    dias: vars.dias,
    remolcadores: vars.remolcadores,
    toneladas: vars.toneladas,
    personas: vars.personas,
    cabos: vars.cabos,
    cantidad: vars.cantidad,
    montoCTM: vars.montoCTM,
  };

  const expr = (formulaExpr || 'tarifa').trim();
  const tokens: string[] = [];
  let i = 0;

  while (i < expr.length) {
    const ch = expr[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if ('+-*/()'.includes(ch)) {
      tokens.push(ch);
      i++;
      continue;
    }
    if (/[0-9.]/.test(ch)) {
      let num = '';
      while (i < expr.length && /[0-9.]/.test(expr[i])) {
        num += expr[i++];
      }
      tokens.push(num);
      continue;
    }
    if (/[a-zA-Z_]/.test(ch)) {
      let ident = '';
      while (i < expr.length && /[a-zA-Z0-9_]/.test(expr[i])) {
        ident += expr[i++];
      }
      tokens.push(ident);
      continue;
    }
    // Unsupported character -> fall back safely to rateAmount * cantidad
    return round2(rateAmount * (vars.cantidad || 1));
  }

  let pos = 0;
  function peek() {
    return tokens[pos];
  }
  function consume() {
    return tokens[pos++];
  }

  function parseExpression(): number {
    let left = parseTerm();
    while (peek() === '+' || peek() === '-') {
      const op = consume();
      const right = parseTerm();
      left = op === '+' ? left + right : left - right;
    }
    return left;
  }

  function parseTerm(): number {
    let left = parseFactor();
    while (peek() === '*' || peek() === '/') {
      const op = consume();
      const right = parseFactor();
      if (op === '/') {
        left = right === 0 ? 0 : left / right;
      } else {
        left = left * right;
      }
    }
    return left;
  }

  function parseFactor(): number {
    const tok = peek();
    if (!tok) return 0;
    if (tok === '(') {
      consume();
      const val = parseExpression();
      if (peek() === ')') consume();
      return val;
    }
    if (tok === '-') {
      consume();
      return -parseFactor();
    }
    consume();
    if (/^[0-9.]+$/.test(tok)) {
      const parsed = parseFloat(tok);
      return Number.isFinite(parsed) ? parsed : 0;
    }
    if (Object.prototype.hasOwnProperty.call(env, tok)) {
      return env[tok];
    }
    return 0;
  }

  const result = parseExpression();
  if (!Number.isFinite(result) || result < 0) return 0;
  return round2(result);
}

/**
 * Parses the user's real 6-column CSV format:
 * PUERTO,TERMINAL,CONCEPTO PRINCIPAL,RUBRO / RANGO / CONDICIÓN,TARIFA ($),UNIDAD DE MEDIDA / CUOTA
 */
export function parseTariffCsv(csvText: string): ParsedCsvRow[] {
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentField = '';
  let inQuotes = false;

  const cleanText = csvText.replace(/^\uFEFF/, '');

  for (let i = 0; i < cleanText.length; i++) {
    const ch = cleanText[i];
    const next = cleanText[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        currentField += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        currentField += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        currentRow.push(currentField.trim());
        currentField = '';
      } else if (ch === '\r' && next === '\n') {
        currentRow.push(currentField.trim());
        rows.push(currentRow);
        currentRow = [];
        currentField = '';
        i++;
      } else if (ch === '\n' || ch === '\r') {
        currentRow.push(currentField.trim());
        rows.push(currentRow);
        currentRow = [];
        currentField = '';
      } else {
        currentField += ch;
      }
    }
  }
  if (currentField.length > 0 || currentRow.length > 0) {
    currentRow.push(currentField.trim());
    rows.push(currentRow);
  }

  // Detect whether CSV uses the updated 9-column format (with Code, Optic, Descripcion) or legacy 6-column format
  const headerCols = (rows[0] ?? []).map((c) => c.trim().toLowerCase());
  const isNineCol =
    headerCols.includes('code') ||
    headerCols.includes('optic') ||
    headerCols.includes('descripcion') ||
    (rows[0] && rows[0].length >= 9);

  const parsed: ParsedCsvRow[] = [];
  for (let r = 0; r < rows.length; r++) {
    const cols = rows[r];
    if (cols.length < 4) continue;
    const puerto = (cols[0] ?? '').trim();
    const terminal = (cols[1] ?? '').trim();
    const concepto = (cols[2] ?? '').trim();

    let code = '';
    let optic = '';
    let descripcion = '';
    let rubro = '';
    let tarifaRaw = '';
    let unidad = '';

    if (isNineCol) {
      code = (cols[3] ?? '').trim();
      optic = (cols[4] ?? '').trim();
      descripcion = (cols[5] ?? '').trim();
      rubro = (cols[6] ?? '').trim();
      tarifaRaw = (cols[7] ?? '').trim();
      unidad = (cols[8] ?? '').trim();
    } else {
      rubro = (cols[3] ?? '').trim();
      tarifaRaw = (cols[4] ?? '').trim();
      unidad = (cols[5] ?? '').trim();
    }

    // Skip header or blank separator rows
    if (!puerto && !concepto && !rubro) continue;
    if (r === 0 && puerto.toUpperCase() === 'PUERTO') continue;

    let tarifa: number | null = null;
    if (tarifaRaw) {
      const cleanedNum = tarifaRaw.replace(/[$,\s]/g, '');
      const n = parseFloat(cleanedNum);
      if (Number.isFinite(n)) tarifa = n;
    }

    parsed.push({
      puerto,
      terminal,
      conceptoPrincipal: concepto || 'Pilotaje / Factor UAB',
      code,
      optic,
      descripcion,
      rubroCondicion: rubro || 'General',
      tarifa,
      unidadMedida: unidad || (tarifa !== null && tarifa < 2 ? 'TRB x Factor' : 'Por servicio'),
    });
  }

  return parsed;
}

export function filterPortTariffs(
  tariffs: TariffRecord[],
  filters: FilterState
): TariffRecord[] {
  const q = filters.searchQuery.trim().toLowerCase();

  return tariffs.filter((t) => {
    if (t.tariffCategory !== 'port') return false;

    if (filters.portId !== 'all') {
      const isGeneralFederal = t.portId === 'general';
      if (isGeneralFederal) {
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

    if (filters.subterminalId !== 'all') {
      if (t.subterminalId !== null && t.subterminalId !== filters.subterminalId) {
        return false;
      }
    }

    if (filters.chapter && filters.chapter !== 'all' && t.chapter !== filters.chapter) {
      return false;
    }

    if (filters.cargoService !== 'all' && t.cargoService !== filters.cargoService) {
      return false;
    }

    if (q) {
      const haystack = [
        t.conceptEs,
        t.conceptEn,
        t.chapter,
        t.code,
        t.optic,
        t.description,
        t.cargoService,
        t.unitBase,
        t.conditionNote,
        t.formulaExpr,
        t.portName ?? '',
        t.terminalName ?? '',
        t.subterminalName ?? '',
      ]
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(q)) return false;
    }
    return true;
  }).sort((a, b) => {
    const pa = chapterPriority(a.chapter);
    const pb = chapterPriority(b.chapter);
    if (pa !== pb) return pa - pb;
    const chCmp = a.chapter.localeCompare(b.chapter, 'es');
    if (chCmp !== 0) return chCmp;
    return (a.portName ?? '').localeCompare(b.portName ?? '', 'es');
  });
}

/**
 * CLS tariffs (Agency & Husbandry) are NOT locked to a port!
 * A CLS can send a vessel to ANY Mexican port, so filtering shows the selected CLS's rates
 * (or all CLS rates if clsClientId === 'all').
 */
export function filterClsTariffs(
  tariffs: TariffRecord[],
  filters: Pick<FilterState, 'clsClientId' | 'portId' | 'cargoService' | 'searchQuery'>
): TariffRecord[] {
  const q = filters.searchQuery.trim().toLowerCase();

  return tariffs.filter((t) => {
    if (t.tariffCategory !== 'cls') return false;

    if (filters.clsClientId !== 'all' && t.clsClientId !== filters.clsClientId) {
      return false;
    }

    // Optional port-specific CLS override: if a CLS rate specifies a port, only show it for that port
    if (filters.portId !== 'all' && t.portId !== null && t.portId !== filters.portId) {
      return false;
    }

    if (q) {
      const haystack = [
        t.conceptEs,
        t.conceptEn,
        t.chapter,
        t.cargoService,
        t.unitBase,
        t.conditionNote,
        t.clsClientName ?? '',
        t.operatorRef,
      ]
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(q)) return false;
    }

    return true;
  });
}

export function filterSurcharges(
  surcharges: SurchargeRecord[],
  filters: Pick<FilterState, 'portId' | 'clsClientId' | 'searchQuery'>
): SurchargeRecord[] {
  const q = filters.searchQuery.trim().toLowerCase();
  return surcharges.filter((s) => {
    if (filters.portId !== 'all' && s.portId !== null && s.portId !== filters.portId) {
      return false;
    }
    if (
      filters.clsClientId !== 'all' &&
      s.clsClientId !== null &&
      s.clsClientId !== filters.clsClientId
    ) {
      return false;
    }
    if (q) {
      const haystack = [
        s.nameEs,
        s.nameEn,
        s.cargoService,
        s.triggerCondition,
        s.clsClientName ?? '',
        s.portName ?? '',
      ]
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(q)) return false;
    }
    return true;
  });
}

export function filterAgreements(
  agreements: AgreementRecord[],
  filters: Pick<FilterState, 'clsClientId' | 'searchQuery'>,
  publicOnly: boolean
): AgreementRecord[] {
  const q = filters.searchQuery.trim().toLowerCase();
  return agreements.filter((a) => {
    if (publicOnly && !a.isPublic) return false;
    if (
      filters.clsClientId !== 'all' &&
      a.clsClientId !== null &&
      a.clsClientId !== filters.clsClientId
    ) {
      return false;
    }
    if (q) {
      const haystack = [
        a.title,
        a.referenceCode,
        a.cargoService,
        a.fileName,
        a.clsClientName ?? '',
        a.portName ?? '',
      ]
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(q)) return false;
    }
    return true;
  });
}

const MARITIME_CHAPTER_ORDER: string[] = [
  'arribo, despacho o fondeo ordinario',
  'arribo, despacho o fondeo extra-ordinario',
  'puerto fijo',
  'puerto variable',
  'atraque',
  'pilotaje',
  'lanchaje',
  'amarradores',
  'remolcadores',
  'inami',
  'anam',
  'sanidad internacional',
  'senasica',
  'puerto diario',
  'muellaje',
  'agenciamiento',
  'husbandry services',
  'crew change services',
];

export function chapterPriority(name: string): number {
  const lower = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
  const idx = MARITIME_CHAPTER_ORDER.findIndex((k) => {
    const kn = k
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();
    // Exact match or careful extra-ordinario distinction
    if (kn.includes('extra-ordinario')) {
      return lower.includes('extra-ordinario') || lower.includes('extraordinario');
    }
    if (kn.includes('ordinario')) {
      return (
        lower.includes('ordinario') &&
        !lower.includes('extra-ordinario') &&
        !lower.includes('extraordinario')
      );
    }
    if (kn === 'sanidad internacional') {
      return lower.includes('sanidad');
    }
    return lower === kn || lower.startsWith(kn) || lower.includes(kn);
  });
  return idx === -1 ? 999 : idx;
}

export function groupTariffsByChapter(tariffs: TariffRecord[]): TariffChapterGroup[] {
  const map = new Map<string, TariffRecord[]>();
  for (const item of tariffs) {
    const key = item.chapter.trim() || 'Tarifas Generales';
    const existing = map.get(key);
    if (existing) {
      existing.push(item);
    } else {
      map.set(key, [item]);
    }
  }

  return Array.from(map.entries())
    .sort(([a], [b]) => {
      const pa = chapterPriority(a);
      const pb = chapterPriority(b);
      if (pa !== pb) return pa - pb;
      return a.localeCompare(b, 'es');
    })
    .map(([chapter, items], idx) => ({
      chapter,
      indexLabel: String(idx + 1).padStart(2, '0'),
      items,
      clsCount: items.filter((i) => i.tariffCategory === 'cls').length,
      portCount: items.filter((i) => i.tariffCategory === 'port').length,
    }));
}

export function getBilingualLabel(
  es: string,
  en: string,
  lang: LanguageMode
): { primary: string; secondary?: string } {
  if (lang === 'en') {
    return { primary: en || es };
  }
  if (lang === 'both') {
    return {
      primary: es,
      secondary: en && en !== es ? en : undefined,
    };
  }
  return { primary: es };
}

export function formatCurrency(amount: number | null, currency: CurrencyCode): string {
  if (amount === null || !Number.isFinite(amount)) return 'Por cotizar';
  const decimals = amount > 0 && amount < 10 ? 3 : 2;
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency,
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(amount);
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function validateTariffInput(input: Partial<TariffFormInput>): string[] {
  const errors: string[] = [];
  if (input.tariffCategory !== 'port' && input.tariffCategory !== 'cls') {
    errors.push('Seleccione una categoría válida (Gasto Portuario o Tarifa CLS).');
  }
  if (input.tariffCategory === 'port' && (!input.portId || !input.portId.trim())) {
    errors.push('Seleccione un puerto para los gastos portuarios.');
  }
  if (input.tariffCategory === 'cls' && (!input.clsClientId || !input.clsClientId.trim())) {
    errors.push('Seleccione el cliente CLS o Atención Directa.');
  }
  if (!input.chapter || !input.chapter.trim()) errors.push('El concepto principal / capítulo es obligatorio.');
  if (!input.conceptEs || !input.conceptEs.trim()) {
    errors.push('El rubro o descripción en español es obligatorio.');
  }
  if (!input.unitBase || !input.unitBase.trim()) {
    errors.push('La unidad o cuota de medida es obligatoria.');
  }
  if (input.currency !== 'USD' && input.currency !== 'MXN') {
    errors.push('La moneda debe ser USD o MXN.');
  }
  if (
    input.rateAmount !== null &&
    input.rateAmount !== undefined &&
    (typeof input.rateAmount !== 'number' || !Number.isFinite(input.rateAmount) || input.rateAmount < 0)
  ) {
    errors.push('La tarifa debe ser un número mayor o igual a 0.');
  }
  return errors;
}

export function validateSurchargeInput(input: Partial<SurchargeFormInput>): string[] {
  const errors: string[] = [];
  if (!input.nameEs || !input.nameEs.trim()) errors.push('El nombre del recargo es obligatorio.');
  if (input.surchargeType !== 'percentage' && input.surchargeType !== 'fixed') {
    errors.push('El tipo de recargo debe ser porcentaje o monto fijo.');
  }
  if (typeof input.value !== 'number' || !Number.isFinite(input.value) || input.value <= 0) {
    errors.push('El valor del recargo debe ser mayor a 0.');
  }
  if (!input.triggerCondition || !input.triggerCondition.trim()) {
    errors.push('Especifique la condición de aplicación.');
  }
  return errors;
}

export function validateAgreementUpload(meta: {
  title?: string;
  clsClientId?: string;
  fileName?: string;
  fileSize?: number;
}): string[] {
  const errors: string[] = [];
  if (!meta.title || !meta.title.trim()) errors.push('El título del acuerdo es obligatorio.');
  if (!meta.clsClientId || !meta.clsClientId.trim()) {
    errors.push('Seleccione el CLS correspondiente al acuerdo.');
  }
  if (!meta.fileName || !meta.fileName.trim()) {
    errors.push('Seleccione un archivo para cargar.');
  } else {
    const extIdx = meta.fileName.lastIndexOf('.');
    const ext = extIdx >= 0 ? meta.fileName.slice(extIdx).toLowerCase() : '';
    if (!ALLOWED_UPLOAD_EXTENSIONS.has(ext)) {
      errors.push('Formato no permitido. Use PDF, DOCX, XLSX, PNG o JPG.');
    }
  }
  if (typeof meta.fileSize === 'number') {
    if (meta.fileSize <= 0) errors.push('El archivo está vacío.');
    if (meta.fileSize > MAX_AGREEMENT_FILE_BYTES) {
      errors.push('El archivo excede el límite máximo de 15 MB.');
    }
  }
  return errors;
}

function escapeCsvCell(val: string | number | null | undefined): string {
  const str = String(val ?? '');
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function generateCsvContent(tariffs: TariffRecord[], roe: number): string {
  const safeRoe = sanitizeRoe(roe);
  const headers = [
    'TIPO',
    'PUERTO',
    'TERMINAL',
    'SUBTERMINAL',
    'CLS / CLIENTE',
    'CONCEPTO PRINCIPAL',
    'Code',
    'Optic',
    'Descripcion',
    'RUBRO / RANGO / CONDICIÓN',
    'MONEDA',
    'TARIFA ($)',
    'UNIDAD DE MEDIDA / CUOTA',
    'FÓRMULA',
    `MXN (ROE ${safeRoe})`,
    `USD (ROE ${safeRoe})`,
  ];

  const rows = tariffs.map((t) => {
    const dual = convertCurrency(t.rateAmount, t.currency, safeRoe);
    return [
      t.tariffCategory === 'cls' ? 'CLS Agenciamiento / Husbandry' : 'Gasto Portuario',
      t.portName ?? 'Todos los puertos',
      t.terminalName ?? 'Todas',
      t.subterminalName ?? '',
      t.clsClientName ?? 'Todos (Portuario)',
      t.chapter,
      t.code ?? '',
      t.optic ?? '',
      t.description ?? '',
      t.conceptEs,
      t.currency,
      t.rateAmount !== null ? t.rateAmount : '',
      t.unitBase,
      t.formulaExpr,
      t.rateAmount !== null ? dual.mxn.toFixed(2) : '',
      t.rateAmount !== null ? dual.usd.toFixed(2) : '',
    ]
      .map(escapeCsvCell)
      .join(',');
  });

  return [headers.map(escapeCsvCell).join(','), ...rows].join('\r\n');
}

/**
 * Resolves standard ISS Optic code, rubric, and description for Mexican maritime port chapters
 * when the imported spreadsheet leaves Code / Optic / Descripcion blank.
 */
export function resolveDefaultOpticMeta(chapter: string): {
  code: string;
  optic: string;
  description: string;
} {
  const c = chapter.toLowerCase();
  if (c.includes('puerto fijo')) {
    return {
      code: 'OPT-PF01',
      optic: 'PORT DUES - FIXED',
      description: 'Derecho de puerto cuota fija por arribo ante ASIPONA',
    };
  }
  if (c.includes('puerto variable')) {
    return {
      code: 'OPT-PV02',
      optic: 'PORT DUES - VARIABLE',
      description: 'Derecho de puerto cuota variable calculada sobre TRB o estancia',
    };
  }
  if (c.includes('puerto diario')) {
    return {
      code: 'OPT-PD03',
      optic: 'PORT DUES - DAILY',
      description: 'Derecho de puerto cuota diaria por permanencia en puerto',
    };
  }
  if (c.includes('atraque')) {
    return {
      code: 'OPT-BER04',
      optic: 'BERTHAGE / DOCKAGE',
      description: 'Uso de infraestructura portuaria de atraque por eslora (LOA) y horas de estadía',
    };
  }
  if (c.includes('muellaje')) {
    return {
      code: 'OPT-WHF05',
      optic: 'WHARFAGE',
      description: 'Cuota de uso de muelle por tonelada de carga o embarque/desembarque de personal',
    };
  }
  if (c.includes('pilotaje') || c.includes('uab')) {
    return {
      code: 'OPT-PIL06',
      optic: 'PILOTAGE / PRACTICAJE',
      description: 'Servicio de pilotaje de entrada, salida y movimientos interiores por TRB',
    };
  }
  if (c.includes('lanchaje')) {
    return {
      code: 'OPT-LNC07',
      optic: 'LAUNCH / BOAT SERVICE',
      description: 'Servicio de lancha para pilotos, autoridades marítimas, tripulación y agencia',
    };
  }
  if (c.includes('amarradores')) {
    return {
      code: 'OPT-LIN08',
      optic: 'LINESMEN / MOORING',
      description: 'Servicio de amarre y desamarre de cabos según rango de TRB o número de cabos',
    };
  }
  if (c.includes('remolcadores')) {
    return {
      code: 'OPT-TUG09',
      optic: 'TOWAGE / TUGBOATS',
      description: 'Asistencia de remolcadores portuarios por hora, unidades y rango de TRB',
    };
  }
  if (c.includes('extra-ordinario') || c.includes('extraordinario')) {
    return {
      code: 'OPT-CAP11',
      optic: 'HARBOUR MASTER - OVERTIME',
      description: 'Derechos federales de Capitanía de Puerto en horario extraordinario / inhábil',
    };
  }
  if (c.includes('arribo, despacho') || c.includes('fondeo')) {
    return {
      code: 'OPT-CAP10',
      optic: 'HARBOUR MASTER - ORDINARY',
      description: 'Derechos federales de Capitanía de Puerto (SEMAR) en horario ordinario',
    };
  }
  if (c.includes('inami')) {
    return {
      code: 'OPT-IMM12',
      optic: 'IMMIGRATION (INAMI)',
      description: 'Derechos de inspección migratoria de arribo/zarpe, DNR y visitas técnicas',
    };
  }
  if (c.includes('anam')) {
    return {
      code: 'OPT-CUS13',
      optic: 'CUSTOMS MANIFEST (ANAM)',
      description: 'Transmisión y validación de manifiesto electrónico ante Aduana de México',
    };
  }
  if (c.includes('sanidad')) {
    return {
      code: 'OPT-SAN14',
      optic: 'MARITIME SANITATION',
      description: 'Servicio de sanidad internacional, certificados y fumigación portuaria',
    };
  }
  if (c.includes('senasica')) {
    return {
      code: 'OPT-SEN15',
      optic: 'QUARANTINE (SENASICA)',
      description: 'Inspección fitozoosanitaria y servicio extraordinario de cuarentena',
    };
  }
  if (c.includes('agenciamiento') || c.includes('agency')) {
    return {
      code: 'OPT-AGY01',
      optic: 'AGENCY FEE',
      description: 'Honorarios de agenciamiento consignatario marítimo',
    };
  }
  if (c.includes('oktb') || c.includes('ok to board')) {
    return {
      code: '1010012',
      optic: 'Issue _ OKTB',
      description: 'Emisión y gestión de carta OK to Board para embarque o viaje de tripulantes',
    };
  }
  if (c.includes('transporte') || c.includes('transportation')) {
    return {
      code: '1010002',
      optic: 'Crew Shore Transportation',
      description: 'Transporte terrestre de tripulantes entre puerto, aeropuerto, hotel o migración',
    };
  }
  if (c.includes('crew')) {
    return {
      code: 'OPT-CRW01',
      optic: 'CREW CHANGE SERVICES',
      description: 'Asistencia operativa y migratoria de cambio de tripulación',
    };
  }
  if (c.includes('husbandry')) {
    return {
      code: 'OPT-HUS01',
      optic: 'HUSBANDRY SERVICES',
      description: 'Servicios de atención al armador (Husbandry)',
    };
  }
  return {
    code: 'OPT-GEN00',
    optic: 'PORT / AGENCY EXPENSE',
    description: 'Concepto tarifario marítimo registrado en base ISS',
  };
}

/**
 * Matches a vessel TRB against real Mexican maritime tariff range strings,
 * gracefully handling real-world CSV typos like "1300a a 15000 TRB" or "150001 a 25000 TRB".
 */
export function matchTrbBracket(label: string, trb: number): boolean {
  const s = label.toLowerCase().replace(/,/g, '').trim();

  // "menores a 500 TRB", "menores a 3500 TRB"
  const ltMatch = s.match(/menor(?:es)?\s+a\s+(\d+)/);
  if (ltMatch) {
    const upper = parseInt(ltMatch[1], 10);
    return trb <= upper;
  }

  // "mayores a 3500 TRB"
  const gtMatch = s.match(/mayor(?:es)?\s+a\s+(\d+)/);
  if (gtMatch) {
    const lower = parseInt(gtMatch[1], 10);
    return trb > lower;
  }

  // "27001 o mayor", "50001 o mas", "30001 en adelante", "100001 en adelante"
  const openUpper = s.match(/(\d+)\s*(?:o\s*mayor|o\s*m[aá]s|en\s*adelante)/);
  if (openUpper) {
    const lower = parseInt(openUpper[1], 10);
    return trb >= lower;
  }

  // Handle known CSV typo "1300a a 15000 TRB" -> 13001 a 15000
  const fixedStr = s.replace(/1300a\s*a\s*15000/, '13001 a 15000');

  // Range "X a Y" (including CSV typo "150001 a 25000" -> 15001 a 25000)
  const rangeMatch = fixedStr.match(/(\d+)\s*(?:a|-)\s*(\d+)/);
  if (rangeMatch) {
    let low = parseInt(rangeMatch[1], 10);
    const high = parseInt(rangeMatch[2], 10);
    if (low > high && low === 150001 && high === 25000) {
      low = 15001;
    }
    return trb >= low && trb <= high;
  }

  return false;
}
