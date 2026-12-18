import * as XLSX from 'xlsx';
import { inferFormulaFromUnit } from './tariffLogic';
import type { ClsClientRecord, CurrencyCode, TariffRecord } from './types';

export const DEFAULT_TARIFF_DRIVE_FOLDER_ID = '13w9m2F5Fz0wjEn4EqbS8h1sxNTXxERyw';
export const DEFAULT_TARIFF_DRIVE_FOLDER_URL = `https://drive.google.com/drive/folders/${DEFAULT_TARIFF_DRIVE_FOLDER_ID}`;

export type SheetImportTarget =
  | 'port_tariffs'
  | 'agency'
  | 'husbandry'
  | 'crew_change'
  | 'cls_tariffs'
  | 'product_rates'
  | 'skip';

export interface DriveFileItem {
  id: string;
  name: string;
  mimeType: string;
  modifiedTime: string;
  webViewLink: string;
}

export interface ParsedSheetRow {
  portName: string;
  terminalName: string;
  clsName: string;
  chapter: string;
  code: string;
  optic: string;
  description: string;
  conceptEs: string;
  conceptEn: string;
  unitBase: string;
  formulaExpr: string;
  conditionNote: string;
  currency: CurrencyCode;
  rateAmount: number | null;
  operatorRef: string;
  rawCells: string[];
}

export interface DiscoveredSheetTab {
  sheetId: number;
  title: string;
  suggestedTarget: SheetImportTarget;
  headers: string[];
  totalRows: number;
  parsedRows: ParsedSheetRow[];
  sampleRawRows: string[][];
  rawValues?: string[][];
}

export interface DiscoveredGoogleWorkbook {
  spreadsheetId: string;
  title: string;
  spreadsheetUrl: string;
  sourceKind: 'google_sheet' | 'drive_excel' | 'local_excel';
  tabs: DiscoveredSheetTab[];
}

export function extractSpreadsheetId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  const urlMatch = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  if (urlMatch?.[1]) return urlMatch[1];
  const fileMatch = trimmed.match(/\/file\/d\/([a-zA-Z0-9-_]+)/);
  if (fileMatch?.[1]) return fileMatch[1];
  const openIdMatch = trimmed.match(/[?&]id=([a-zA-Z0-9-_]+)/);
  if (openIdMatch?.[1]) return openIdMatch[1];
  if (!trimmed.includes('/folders/') && /^[a-zA-Z0-9-_]{20,}$/.test(trimmed)) return trimmed;
  return null;
}

export function extractDriveFolderId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  const folderMatch = trimmed.match(/\/folders\/([a-zA-Z0-9-_]+)/);
  if (folderMatch?.[1]) return folderMatch[1];
  return null;
}

export function isGoogleSpreadsheetMime(mimeType: string): boolean {
  return mimeType === 'application/vnd.google-apps.spreadsheet';
}

export function isDriveFolderMime(mimeType: string): boolean {
  return mimeType === 'application/vnd.google-apps.folder';
}

export function isExcelOrCsvMime(mimeType: string, name = ''): boolean {
  const lower = name.toLowerCase();
  return (
    mimeType === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' ||
    mimeType === 'application/vnd.ms-excel' ||
    mimeType === 'text/csv' ||
    lower.endsWith('.xlsx') ||
    lower.endsWith('.xls') ||
    lower.endsWith('.csv')
  );
}

export function isDriveExcelMime(mimeType: string, name = ''): boolean {
  const lower = name.toLowerCase();
  return (
    mimeType === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' ||
    mimeType === 'application/vnd.ms-excel' ||
    lower.endsWith('.xlsx') ||
    lower.endsWith('.xls')
  );
}

function norm(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function parseAmountCell(raw: string): { amount: number | null; currencyHint: CurrencyCode | null } {
  const text = raw.trim();
  if (!text) return { amount: null, currencyHint: null };
  const upper = text.toUpperCase();
  if (
    upper.includes('COTIZAR') ||
    upper.includes('TBC') ||
    upper.includes('N/A') ||
    upper.includes('PENDIENTE') ||
    upper === '-'
  ) {
    return { amount: null, currencyHint: null };
  }

  let currencyHint: CurrencyCode | null = null;
  if (upper.includes('USD') || upper.includes('US$') || upper.includes('DOLAR')) {
    currencyHint = 'USD';
  } else if (upper.includes('MXN') || upper.includes('M.N.') || upper.includes('PESO')) {
    currencyHint = 'MXN';
  }

  const cleaned = text.replace(/[^0-9.,-]/g, '');
  if (!cleaned) return { amount: null, currencyHint };

  let normalized = cleaned;
  const lastComma = cleaned.lastIndexOf(',');
  const lastDot = cleaned.lastIndexOf('.');
  if (lastComma > lastDot && cleaned.length - lastComma <= 3) {
    normalized = cleaned.replace(/\./g, '').replace(',', '.');
  } else {
    normalized = cleaned.replace(/,/g, '');
  }

  const parsed = Number(normalized);
  if (!Number.isFinite(parsed) || parsed < 0) return { amount: null, currencyHint };
  return { amount: parsed, currencyHint };
}

function detectCurrency(rawCurrency: string, fallback: CurrencyCode): CurrencyCode {
  const u = rawCurrency.trim().toUpperCase();
  if (u.includes('USD') || u.includes('US$') || u.includes('DOLAR')) return 'USD';
  if (u.includes('MXN') || u.includes('M.N') || u.includes('PESO')) return 'MXN';
  return fallback;
}

export function suggestTargetForTab(title: string, headers: string[]): SheetImportTarget {
  const t = norm(title);
  const h = headers.map(norm).join(' | ');

  if (
    t.includes('rates_productos') ||
    t.includes('rate_producto') ||
    t.includes('ops_rate') ||
    t.includes('product_rate') ||
    t.includes('rendimiento')
  ) {
    return 'product_rates';
  }
  if (
    t.includes('historial_pda') ||
    t.includes('pda_history') ||
    t.includes('control_pda') ||
    t === 'proforma pda'
  ) {
    return 'skip';
  }

  if (
    t.includes('crew') ||
    t.includes('tripul') ||
    t.includes('embarco') ||
    t.includes('desembarco')
  ) {
    return 'crew_change';
  }
  if (
    t.includes('husbandry') ||
    t.includes('hsubandry') ||
    t.includes('husban') ||
    t.includes('ctm') ||
    t.includes('avituall') ||
    t.includes('servicios a buque')
  ) {
    return 'husbandry';
  }
  if (
    t.includes('agenciamiento') ||
    t.includes('agency') ||
    t.includes('honorarios')
  ) {
    return 'agency';
  }
  if (
    t.includes('cls') ||
    t.includes('acuerdo') ||
    t.includes('contrato') ||
    t.includes('clientes')
  ) {
    return 'cls_tariffs';
  }
  if (
    t.includes('base_tarifas') ||
    t.includes('base tarifas') ||
    t.includes('portuar') ||
    t.includes('gastos') ||
    t.includes('tarifario') ||
    t.includes('puerto') ||
    t.includes('pda') ||
    t.includes('coatzacoalcos') ||
    t.includes('veracruz') ||
    t.includes('altamira') ||
    t.includes('tuxpan') ||
    t.includes('dos bocas') ||
    t.includes('manzanillo') ||
    t.includes('lazaro') ||
    t.includes('tampico')
  ) {
    return 'port_tariffs';
  }

  if (h.includes('cls') || h.includes('naviera') || h.includes('acuerdo')) {
    return 'cls_tariffs';
  }
  if (h.includes('puerto') && (h.includes('tarifa') || h.includes('concepto') || h.includes('rubro'))) {
    return 'port_tariffs';
  }
  if (h.includes('tarifa') || h.includes('precio') || h.includes('costo') || h.includes('rate')) {
    return 'port_tariffs';
  }
  return 'skip';
}

interface ColumnMap {
  port: number;
  terminal: number;
  cls: number;
  chapter: number;
  code: number;
  optic: number;
  description: number;
  concept: number;
  conceptEn: number;
  rate: number;
  rateUsd: number;
  currency: number;
  unit: number;
  formula: number;
  condition: number;
  ref: number;
}

function findHeaderRowAndColumns(
  rows: string[][],
  suggestedTarget?: SheetImportTarget
): { headerRowIndex: number; headers: string[]; map: ColumnMap } {
  let bestRowIdx = 0;
  let bestScore = -1;

  const limit = Math.min(rows.length, 12);
  for (let i = 0; i < limit; i++) {
    const cells = rows[i] ?? [];
    let score = 0;
    for (const c of cells) {
      const n = norm(c);
      if (!n) continue;
      if (
        n.includes('puerto') ||
        n.includes('port') ||
        n.includes('terminal') ||
        n === 'tipo' ||
        n.includes('tipo') ||
        n.includes('concepto') ||
        n.includes('rubro') ||
        n.includes('servicio') ||
        n.includes('service') ||
        n.includes('tarifa') ||
        n.includes('precio') ||
        n.includes('costo') ||
        n.includes('rate') ||
        n.includes('fee') ||
        n.includes('unidad') ||
        n.includes('unit') ||
        n.includes('optic') ||
        n.includes('code') ||
        n.includes('codigo') ||
        n.includes('cls') ||
        n.includes('cliente') ||
        n.includes('moneda') ||
        n.includes('currency') ||
        n.includes('descripcion')
      ) {
        score += 2;
      }
    }
    if (score > bestScore) {
      bestScore = score;
      bestRowIdx = i;
    }
  }

  const headers = (rows[bestRowIdx] ?? []).map((c) => c.trim());
  const normalizedHeaders = headers.map(norm);

  const findCol = (predicates: Array<(h: string) => boolean>, exclude: number[] = []): number => {
    for (const pred of predicates) {
      const idx = normalizedHeaders.findIndex((h, i) => !exclude.includes(i) && h.length > 0 && pred(h));
      if (idx >= 0) return idx;
    }
    return -1;
  };

  const port = findCol([(h) => h === 'puerto' || h === 'port', (h) => h.includes('puerto') || h.includes('port')]);
  const terminal = findCol([(h) => h.includes('terminal') || h.includes('muelle')]);
  const code = findCol([
    (h) => h === 'code' || h === 'codigo' || h === 'codigo optic' || h === 'cod',
    (h) => h.includes('codigo') || h === 'code',
  ]);
  const optic = findCol([
    (h) => h === 'optic' || h.includes('rubro optic') || h.includes('optic') || h.includes('unidad cantidad'),
  ]);
  const isTipoDirectoryTarget =
    suggestedTarget === 'husbandry' || suggestedTarget === 'crew_change';
  // For Husbandry & Crew Change tabs, prioritize the "Tipo" column first for the left directory (chapter).
  // For other tabs, resolve CONCEPTO PRINCIPAL / chapter BEFORE cls so "CONCEPTO PRINCIPAL" is never mistaken for CLS "Principal".
  const chapter = findCol(
    isTipoDirectoryTarget
      ? [
          (h) =>
            h === 'tipo' ||
            h === 'type' ||
            h === 'tipo servicio' ||
            h === 'tipo de servicio' ||
            h === 'tipo concepto',
          (h) =>
            h.includes('tipo') &&
            !h.includes('buque') &&
            !h.includes('vessel') &&
            !h.includes('cambio'),
          (h) =>
            h.includes('concepto principal') ||
            h === 'capitulo' ||
            h === 'categoria' ||
            h === 'category' ||
            h.includes('proposito') ||
            h === 'purpose',
          (h) => h === 'grupo' || h === 'concepto' || h === 'concept',
        ]
      : [
          (h) =>
            h.includes('concepto principal') ||
            h === 'capitulo' ||
            h === 'categoria' ||
            h === 'category' ||
            h.includes('proposito') ||
            h === 'purpose',
          (h) => h === 'tipo' || h === 'grupo',
          (h) => h === 'concepto' || h === 'concept',
        ],
    [code, optic]
  );
  const cls = findCol(
    [
      (h) => h === 'cls' || h.includes('cliente cls') || h.includes('nombre cls'),
      (h) =>
        h.includes('cls') ||
        h.includes('cliente') ||
        h.includes('client') ||
        h.includes('naviera') ||
        h === 'principal',
    ],
    [chapter, code, optic]
  );
  const concept = findCol(
    [
      (h) => h === 'producto' || h === 'product' || h === 'cargo' || h === 'rubro' || h === 'servicio' || h === 'service' || h === 'item' || h === 'concepto' || h === 'concept',
      (h) => h.includes('producto') || h.includes('rubro') || h.includes('servicio') || h.includes('rango') || h.includes('concepto'),
    ],
    [chapter, optic, code, cls]
  );
  const conceptEn = findCol(
    [(h) => h.includes('english') || h.includes('ingles') || h.endsWith('_en') || h.includes('concept_en')],
    [concept, chapter]
  );
  const description = findCol(
    [(h) => h.includes('tipo buque') || h.includes('vessel type') || h.includes('descripcion') || h.includes('description') || h.includes('detalle')],
    [concept, chapter, conceptEn]
  );
  const rateUsd = findCol([
    (h) =>
      (h.includes('usd') || h.includes('dolar')) &&
      (h.includes('tarifa') || h.includes('rate') || h.includes('fee') || h.includes('costo') || h.includes('precio') || h === 'usd'),
  ]);
  const rate = findCol(
    [
      (h) => h.includes('tarifa') || h.includes('precio') || h.includes('costo') || h.includes('cuota') || h.includes('importe') || h.includes('monto'),
      (h) => h.includes('rate') || h.includes('fee') || h.includes('price') || h.includes('amount') || h.includes('cost') || h.includes('$'),
    ],
    [rateUsd]
  );
  const currency = findCol([(h) => h.includes('moneda') || h.includes('currency') || h === 'divisa']);
  const unit = findCol([
    (h) => h.includes('unidad') || h.includes('unit') || h.includes('base') || h.includes('medida') || h.includes('calculo'),
  ]);
  const formula = findCol([(h) => h.includes('formula')]);
  const condition = findCol([
    (h) => h.includes('condicion') || h.includes('nota') || h.includes('observ') || h.includes('remark') || h.includes('aplica') || h.includes('coment'),
  ]);
  const ref = findCol([(h) => h.includes('referencia') || h === 'ref' || h.includes('vigencia') || h.includes('acuerdo')]);

  return {
    headerRowIndex: bestScore > 0 ? bestRowIdx : 0,
    headers,
    map: {
      port,
      terminal,
      cls,
      chapter,
      code,
      optic,
      description,
      concept,
      conceptEn,
      rate,
      rateUsd,
      currency,
      unit,
      formula,
      condition,
      ref,
    },
  };
}

export function parseTabRows(
  title: string,
  rawRows: string[][],
  suggestedTarget: SheetImportTarget
): { headers: string[]; parsedRows: ParsedSheetRow[]; sampleRawRows: string[][] } {
  if (rawRows.length === 0) {
    return { headers: [], parsedRows: [], sampleRawRows: [] };
  }

  const { headerRowIndex, headers, map } = findHeaderRowAndColumns(rawRows, suggestedTarget);
  const dataRows = rawRows.slice(headerRowIndex + 1);
  const defaultCurrency: CurrencyCode = suggestedTarget === 'port_tariffs' ? 'MXN' : 'USD';

  const defaultChapterByTarget: Record<SheetImportTarget, string> = {
    port_tariffs: title,
    agency: 'Agenciamiento',
    husbandry: 'Husbandry Services',
    crew_change: 'Crew Change Services',
    cls_tariffs: 'Agenciamiento',
    product_rates: 'ALL',
    skip: title,
  };

  let lastPort = '';
  let lastTerminal = '';
  let lastChapter = '';
  let lastCls = '';

  const parsedRows: ParsedSheetRow[] = [];

  for (const row of dataRows) {
    const trimmedRow = row.map((c) => String(c ?? '').trim());
    if (trimmedRow.every((c) => c === '')) continue;

    const get = (idx: number) => (idx >= 0 ? trimmedRow[idx] ?? '' : '');

    const rawPort = get(map.port);
    const rawTerminal = get(map.terminal);
    const rawCls = get(map.cls);
    const rawChapter = get(map.chapter);
    const rawCode = get(map.code);
    const rawOptic = get(map.optic);
    const rawDesc = get(map.description);
    const rawConcept = get(map.concept);
    const rawConceptEn = get(map.conceptEn);
    const rawUnit = get(map.unit);
    const rawFormula = get(map.formula);
    const rawCondition = get(map.condition);
    const rawRef = get(map.ref);

    if (rawPort) lastPort = rawPort;
    if (rawTerminal) lastTerminal = rawTerminal;
    if (rawCls) {
      if (
        suggestedTarget === 'cls_tariffs' &&
        lastCls &&
        rawCls.toLowerCase() !== lastCls.toLowerCase()
      ) {
        // Switching to a different CLS client must never inherit the previous client's CONCEPTO PRINCIPAL
        lastChapter = '';
      }
      lastCls = rawCls;
    }
    if (rawChapter) lastChapter = rawChapter;

    const primaryRateRaw = get(map.rate) || get(map.rateUsd);
    const parsedPrimary = parseAmountCell(primaryRateRaw);
    const parsedUsdFallback =
      map.rateUsd >= 0 && map.rate >= 0
        ? parseAmountCell(get(map.rateUsd))
        : { amount: null, currencyHint: null };

    const amount = parsedPrimary.amount !== null ? parsedPrimary.amount : parsedUsdFallback.amount;
    const rawCurrCell = get(map.currency);
    const currency: CurrencyCode = rawCurrCell
      ? detectCurrency(rawCurrCell, defaultCurrency)
      : parsedPrimary.currencyHint
        ? parsedPrimary.currencyHint
        : map.rate < 0 && map.rateUsd >= 0
          ? 'USD'
          : defaultCurrency;

    const isTipoSheet = suggestedTarget === 'husbandry' || suggestedTarget === 'crew_change';
    const isGenericRubro = /^(tarifa|tariff|tarrif)\b/i.test(rawConcept);

    // Skip phantom blank/template rows (e.g. trailing rows that only contain "Todas", currency,
    // unit, or a pre-filled generic dropdown like "Tarifa Fija" with no actual tariff identity or rate)
    if (
      amount === null &&
      !rawCode &&
      !rawOptic &&
      !rawChapter &&
      !rawDesc &&
      (!rawConcept || isGenericRubro)
    ) {
      continue;
    }

    let conceptEs = '';
    if (isTipoSheet) {
      // For Husbandry & Crew Change, rawChapter is the "Tipo" directory column; keep the concept name separate from Tipo
      conceptEs = isGenericRubro
        ? rawOptic || rawDesc || rawConcept || rawChapter
        : rawConcept || rawOptic || rawDesc || rawChapter || '';
    } else if (suggestedTarget !== 'port_tariffs' && isGenericRubro) {
      if (rawChapter && rawOptic && rawChapter.toLowerCase() !== rawOptic.toLowerCase()) {
        conceptEs = `${rawChapter} — ${rawOptic}`;
      } else {
        conceptEs = rawChapter || rawOptic || rawConcept;
      }
    } else {
      const excludedFallbackCols = new Set([
        map.port,
        map.terminal,
        map.cls,
        map.rate,
        map.rateUsd,
        map.currency,
        map.unit,
        map.formula,
        map.condition,
        map.ref,
      ]);
      conceptEs =
        rawConcept ||
        (suggestedTarget !== 'port_tariffs' && (rawChapter || rawOptic) ? rawChapter || rawOptic : '') ||
        rawDesc ||
        rawChapter ||
        trimmedRow.find((c, i) => !excludedFallbackCols.has(i) && c.length > 2) ||
        '';
    }

    if (!conceptEs) continue;
    if (norm(conceptEs) === 'rubro' || norm(conceptEs) === 'concepto' || norm(conceptEs) === 'servicio') {
      continue;
    }
    // Skip accidental trailing email/note paragraphs that have no rate, no code, and no optic
    if (amount === null && !rawCode && !rawOptic && !rawChapter && conceptEs.length > 120) {
      continue;
    }

    // For port_tariffs with blank CONCEPTO PRINCIPAL (e.g. Mexican UAB pilotage factor rows),
    // do not inherit an unrelated previous chapter like ANAM — assign "Pilotaje / Factor UAB"
    let chapter: string;
    if (suggestedTarget === 'port_tariffs') {
      if (rawChapter) {
        chapter = rawChapter;
      } else if (rawPort) {
        chapter = 'Pilotaje / Factor UAB';
      } else {
        chapter = lastChapter || 'Pilotaje / Factor UAB';
      }
    } else if (suggestedTarget === 'cls_tariffs') {
      chapter = rawChapter || lastChapter || defaultChapterByTarget.cls_tariffs;
    } else {
      chapter = rawChapter || lastChapter || defaultChapterByTarget[suggestedTarget] || title;
    }

    const unitBase =
      rawUnit ||
      (suggestedTarget === 'port_tariffs'
        ? amount !== null && amount < 2
          ? 'TRB x Factor'
          : 'Por servicio'
        : 'Por servicio / escala');
    const formulaExpr = rawFormula || inferFormulaFromUnit(unitBase);
    const effectiveCondition =
      rawCondition || (suggestedTarget !== 'port_tariffs' && isGenericRubro ? rawConcept : '');

    parsedRows.push({
      portName: rawPort || (suggestedTarget === 'port_tariffs' ? lastPort : ''),
      terminalName: rawTerminal || (suggestedTarget === 'port_tariffs' ? lastTerminal : ''),
      clsName: rawCls || (suggestedTarget === 'cls_tariffs' ? lastCls : ''),
      chapter,
      code: rawCode,
      optic: rawOptic,
      description: rawDesc,
      conceptEs,
      conceptEn: rawConceptEn || conceptEs,
      unitBase,
      formulaExpr,
      conditionNote: effectiveCondition,
      currency,
      rateAmount: amount,
      operatorRef: rawRef || title,
      rawCells: trimmedRow,
    });
  }

  return {
    headers: headers.length > 0 ? headers : rawRows[0] ?? [],
    parsedRows,
    sampleRawRows: dataRows.slice(0, 6).map((r) => r.map((c) => String(c ?? '').trim())),
  };
}

function buildDiscoveredFromXlsxWorkbook(
  wb: XLSX.WorkBook,
  meta: {
    spreadsheetId: string;
    title: string;
    spreadsheetUrl: string;
    sourceKind: 'google_sheet' | 'drive_excel' | 'local_excel';
  }
): DiscoveredGoogleWorkbook {
  const tabs: DiscoveredSheetTab[] = wb.SheetNames.map((sheetName, idx) => {
    const ws = wb.Sheets[sheetName];
    const matrix = XLSX.utils.sheet_to_json<unknown[]>(ws, {
      header: 1,
      raw: false,
      defval: '',
    });
    const rawValues: string[][] = matrix.map((row) =>
      Array.isArray(row) ? row.map((cell) => String(cell ?? '').trim()) : []
    );
    const { headerRowIndex } = findHeaderRowAndColumns(rawValues);
    const provisionalHeaders = rawValues[headerRowIndex] ?? rawValues[0] ?? [];
    const suggestedTarget =
      rawValues.length > 1 ? suggestTargetForTab(sheetName, provisionalHeaders) : 'skip';
    const parsed = parseTabRows(sheetName, rawValues, suggestedTarget);

    return {
      sheetId: idx + 1,
      title: sheetName,
      suggestedTarget,
      headers: parsed.headers,
      totalRows: Math.max(0, rawValues.length - 1),
      parsedRows: parsed.parsedRows,
      sampleRawRows: parsed.sampleRawRows,
      rawValues,
    };
  });

  return {
    ...meta,
    tabs,
  };
}

async function googleApiFetch<T>(url: string, accessToken: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
      ...(init?.headers ?? {}),
    },
  });

  if (res.status === 401) {
    throw new Error('La sesión de Google expiró. Haga clic nuevamente en "Sign in with Google".');
  }
  if (res.status === 403) {
    const errBody = await res.json().catch(() => ({}));
    const detail = (errBody as { error?: { message?: string } })?.error?.message;
    throw new Error(
      detail
        ? `Sin permiso en Google Sheets/Drive: ${detail}`
        : 'Sin permiso para acceder a este archivo o carpeta. Verifique que su cuenta de Google tenga acceso.'
    );
  }
  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    const detail = (errBody as { error?: { message?: string } })?.error?.message;
    throw new Error(detail || `Error de Google API (${res.status})`);
  }
  return (await res.json()) as T;
}

export async function listFilesInDriveFolder(
  accessToken: string,
  folderId: string
): Promise<{ folderName: string; files: DriveFileItem[] }> {
  const folderMetaUrl = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
    folderId
  )}?fields=id,name,mimeType&supportsAllDrives=true`;
  const folderMeta = await googleApiFetch<{ id: string; name?: string }>(
    folderMetaUrl,
    accessToken
  ).catch(() => ({ id: folderId, name: 'Carpeta de Google Drive' }));

  const q = encodeURIComponent(`'${folderId}' in parents and trashed=false`);
  const fields = encodeURIComponent('files(id,name,mimeType,modifiedTime,webViewLink)');
  const url = `https://www.googleapis.com/drive/v3/files?q=${q}&fields=${fields}&orderBy=folder,modifiedTime%20desc&pageSize=50&supportsAllDrives=true&includeItemsFromAllDrives=true`;

  const data = await googleApiFetch<{ files?: DriveFileItem[] }>(url, accessToken);
  return {
    folderName: folderMeta.name || 'Carpeta de Google Drive',
    files: data.files ?? [],
  };
}

export async function listGoogleSpreadsheets(accessToken: string): Promise<DriveFileItem[]> {
  const query = encodeURIComponent(
    "(mimeType='application/vnd.google-apps.spreadsheet' or mimeType='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' or mimeType='application/vnd.ms-excel') and trashed=false"
  );
  const fields = encodeURIComponent('files(id,name,mimeType,modifiedTime,webViewLink)');
  const url = `https://www.googleapis.com/drive/v3/files?q=${query}&fields=${fields}&orderBy=modifiedTime%20desc&pageSize=30&supportsAllDrives=true&includeItemsFromAllDrives=true`;

  const data = await googleApiFetch<{ files?: DriveFileItem[] }>(url, accessToken);
  return data.files ?? [];
}

export async function readDriveExcelOrCsvWorkbook(
  accessToken: string,
  file: Pick<DriveFileItem, 'id' | 'name' | 'webViewLink'>
): Promise<DiscoveredGoogleWorkbook> {
  const url = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
    file.id
  )}?alt=media&supportsAllDrives=true`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (res.status === 401) {
    throw new Error('La sesión de Google expiró. Haga clic nuevamente en "Sign in with Google".');
  }
  if (!res.ok) {
    throw new Error(`No se pudo descargar "${file.name}" desde Google Drive (${res.status}).`);
  }
  const buffer = await res.arrayBuffer();
  const wb = XLSX.read(buffer, { type: 'array' });
  return buildDiscoveredFromXlsxWorkbook(wb, {
    spreadsheetId: file.id,
    title: file.name,
    spreadsheetUrl: file.webViewLink || `https://drive.google.com/file/d/${file.id}/view`,
    sourceKind: 'drive_excel',
  });
}

export async function parseLocalExcelWorkbook(file: File): Promise<DiscoveredGoogleWorkbook> {
  const buffer = await file.arrayBuffer();
  const wb = XLSX.read(buffer, { type: 'array' });
  return buildDiscoveredFromXlsxWorkbook(wb, {
    spreadsheetId: `local-${Date.now()}`,
    title: file.name,
    spreadsheetUrl: '',
    sourceKind: 'local_excel',
  });
}

export async function readSharedGoogleSheetWithoutOAuth(
  spreadsheetUrlOrId: string
): Promise<DiscoveredGoogleWorkbook> {
  const spreadsheetId = extractSpreadsheetId(spreadsheetUrlOrId);
  if (!spreadsheetId) {
    throw new Error(
      'Pega el enlace completo de una hoja de Google Sheets (ej. https://docs.google.com/spreadsheets/d/...).'
    );
  }

  const res = await fetch(`/api/sheets-export?id=${encodeURIComponent(spreadsheetId)}`);
  const contentType = (res.headers.get('content-type') || '').toLowerCase();

  if (!res.ok || contentType.includes('application/json') || contentType.includes('text/html')) {
    if (contentType.includes('application/json')) {
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(
        data.error ||
          'No se pudo leer la hoja. Compártela como "Cualquier persona con el enlace (Lector)" o sube el archivo Excel.'
      );
    }
    throw new Error(
      'No se pudo leer la hoja directamente. Verifica que el enlace sea un Google Sheet compartido para lectura o sube el archivo Excel (.xlsx).'
    );
  }

  const buffer = await res.arrayBuffer();
  const wb = XLSX.read(buffer, { type: 'array' });
  return buildDiscoveredFromXlsxWorkbook(wb, {
    spreadsheetId,
    title: 'Google Sheet (Enlace directo)',
    spreadsheetUrl: `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`,
    sourceKind: 'google_sheet',
  });
}

export async function readFullGoogleWorkbook(
  accessToken: string,
  spreadsheetId: string
): Promise<DiscoveredGoogleWorkbook> {
  const metaUrl = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
    spreadsheetId
  )}?fields=spreadsheetId,properties.title,spreadsheetUrl,sheets.properties(sheetId,title)`;

  const meta = await googleApiFetch<{
    spreadsheetId: string;
    properties?: { title?: string };
    spreadsheetUrl?: string;
    sheets?: Array<{ properties?: { sheetId?: number; title?: string } }>;
  }>(metaUrl, accessToken);

  const sheetDefs = (meta.sheets ?? [])
    .map((s) => ({
      sheetId: s.properties?.sheetId ?? 0,
      title: s.properties?.title ?? '',
    }))
    .filter((s) => s.title.length > 0);

  if (sheetDefs.length === 0) {
    throw new Error('El libro de Google Sheets no contiene pestañas legibles.');
  }

  const rangeParams = sheetDefs
    .map((s) => {
      const escaped = s.title.replace(/'/g, "''");
      return `ranges=${encodeURIComponent(`'${escaped}'!A1:Z2000`)}`;
    })
    .join('&');

  const batchUrl = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
    spreadsheetId
  )}/values:batchGet?${rangeParams}&valueRenderOption=FORMATTED_VALUE`;

  const batchData = await googleApiFetch<{
    valueRanges?: Array<{ range?: string; values?: string[][] }>;
  }>(batchUrl, accessToken);

  const valueRanges = batchData.valueRanges ?? [];

  const tabs: DiscoveredSheetTab[] = sheetDefs.map((def, idx) => {
    const rawValues = valueRanges[idx]?.values ?? [];
    const { headerRowIndex } = findHeaderRowAndColumns(rawValues);
    const provisionalHeaders = rawValues[headerRowIndex] ?? rawValues[0] ?? [];
    const suggestedTarget =
      rawValues.length > 1 ? suggestTargetForTab(def.title, provisionalHeaders) : 'skip';
    const parsed = parseTabRows(def.title, rawValues, suggestedTarget);

    return {
      sheetId: def.sheetId,
      title: def.title,
      suggestedTarget,
      headers: parsed.headers,
      totalRows: Math.max(0, rawValues.length - 1),
      parsedRows: parsed.parsedRows,
      sampleRawRows: parsed.sampleRawRows,
      rawValues,
    };
  });

  return {
    spreadsheetId: meta.spreadsheetId,
    title: meta.properties?.title || 'Libro Google Sheets',
    spreadsheetUrl:
      meta.spreadsheetUrl || `https://docs.google.com/spreadsheets/d/${meta.spreadsheetId}/edit`,
    sourceKind: 'google_sheet',
    tabs,
  };
}

export interface PortalToSheetsWritePayload {
  portTariffs: TariffRecord[];
  agencyTariffs: TariffRecord[];
  husbandryTariffs: TariffRecord[];
  crewChangeTariffs: TariffRecord[];
  clsTariffs: TariffRecord[];
  clsClients: ClsClientRecord[];
  pdaRecords?: import('./pdaTypes').PdaSavedRecord[];
  opsRates?: import('./pdaTypes').PdaOpsRateRecord[];
}

export const MASTER_PDA_HISTORY_TAB = 'Historial_PDA';
export const MASTER_PRODUCT_RATES_TAB = 'Rates_Productos_Puerto';

export function buildPdaHistorySheetRows(
  pdaRecords: import('./pdaTypes').PdaSavedRecord[]
): Array<Array<string | number>> {
  return [
    [
      'ID',
      'FECHA',
      'FOLIO / ARCHIVO',
      'PUERTO',
      'TERMINAL',
      'PRODUCTO',
      'BUQUE',
      'TIPO BUQUE',
      'PROPOSITO',
      'PRINCIPAL',
      'DWT',
      'GRT',
      'LOA',
      'BEAM',
      'CANTIDAD',
      'UNIDAD',
      'OPS RATE',
      'UNIDAD RATE',
      'PORT STAY (HRS)',
      'ROE',
      'ETA',
      'CREW (ON/OFF/INSP/TECH)',
      'TOTAL USD',
      'TOTAL MXN',
      'PDF DRIVE',
    ],
    ...pdaRecords.map((rec) => {
      const fd = rec.formData;
      const crewSummary = fd
        ? `${fd.crewOn || 0}/${fd.crewOff || 0}/${fd.inspectors || 0}/${fd.technicians || 0}`
        : '0/0/0/0';
      return [
        rec.id,
        rec.createdAt.slice(0, 19).replace('T', ' '),
        rec.filename,
        rec.portName,
        fd?.terminalId && fd.terminalId !== 'all' ? fd.terminalId : 'Todas',
        rec.product,
        rec.vesselName,
        rec.vesselType,
        rec.purpose,
        rec.principal,
        fd?.dwt ?? 0,
        fd?.grt ?? 0,
        fd?.loa ?? 0,
        fd?.beam ?? 0,
        fd?.quantity ?? 0,
        fd?.quantityUnit ?? 'MT',
        fd?.opsRate ?? 0,
        fd?.opsRateUnit ?? 'MT/HR',
        fd?.portStayHours ?? 0,
        fd?.roe ?? 19.5,
        fd?.eta ?? '',
        crewSummary,
        Number(rec.totalUsd.toFixed(2)),
        Number(rec.totalMxn.toFixed(2)),
        rec.drivePdfUrl || '',
      ];
    }),
  ];
}

export function buildOpsRatesSheetRows(
  opsRates: import('./pdaTypes').PdaOpsRateRecord[]
): Array<Array<string | number>> {
  return [
    [
      'PUERTO',
      'TERMINAL',
      'PRODUCTO',
      'PROPOSITO',
      'TIPO BUQUE',
      'OPS RATE',
      'UNIDAD RATE',
      'UNIDAD CANTIDAD',
      'NOTAS',
      'ACTUALIZADO',
    ],
    ...opsRates.map((r) => [
      r.portName,
      r.terminalName || 'Todas',
      r.product,
      r.purpose || 'ALL',
      r.vesselType || 'ALL',
      r.opsRate,
      r.opsRateUnit || 'MT/HR',
      r.quantityUnit || 'MT',
      r.notes || '',
      r.updatedAt.slice(0, 19).replace('T', ' '),
    ]),
  ];
}

interface DriveFileMeta {
  id: string;
  name: string;
  mimeType: string;
  webViewLink: string;
}

async function getDriveFileMeta(accessToken: string, fileId: string): Promise<DriveFileMeta> {
  const url = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
    fileId
  )}?fields=id,name,mimeType,webViewLink&supportsAllDrives=true`;
  const meta = await googleApiFetch<{
    id: string;
    name?: string;
    mimeType?: string;
    webViewLink?: string;
  }>(url, accessToken);
  return {
    id: meta.id || fileId,
    name: meta.name || 'Libro Maestro ISS',
    mimeType: meta.mimeType || '',
    webViewLink: meta.webViewLink || `https://drive.google.com/file/d/${fileId}/view`,
  };
}

/**
 * Updates specific sheets inside an existing Office Excel (.xlsx/.xls) file stored in Google Drive
 * in-place via Drive API v3, preserving every other tariff sheet untouched.
 */
async function updateDriveExcelWorkbookSheets(
  accessToken: string,
  fileMeta: DriveFileMeta,
  sheetsToWrite: Array<{ title: string; rows: Array<Array<string | number>> }>
): Promise<{
  spreadsheetId: string;
  spreadsheetUrl: string;
  title: string;
  tabsWritten: string[];
  totalRows: number;
}> {
  const downloadUrl = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
    fileMeta.id
  )}?alt=media&supportsAllDrives=true`;
  const downloadRes = await fetch(downloadUrl, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (downloadRes.status === 401) {
    throw new Error('La sesión de Google expiró. Haga clic nuevamente en "Sign in with Google".');
  }
  if (!downloadRes.ok) {
    throw new Error(
      `No se pudo leer "${fileMeta.name}" desde Google Drive (${downloadRes.status}).`
    );
  }

  const buffer = await downloadRes.arrayBuffer();
  const wb = XLSX.read(buffer, { type: 'array' });

  for (const sheet of sheetsToWrite) {
    const safeTitle = sheet.title.slice(0, 31);
    const existingName = wb.SheetNames.find(
      (n) => n.trim().toLowerCase() === safeTitle.trim().toLowerCase()
    );
    const targetName = existingName || safeTitle;
    const ws = XLSX.utils.aoa_to_sheet(sheet.rows);
    wb.Sheets[targetName] = ws;
    if (!existingName) {
      wb.SheetNames.push(targetName);
    }
  }

  const outArray = XLSX.write(wb, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer;
  const uploadUrl = `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(
    fileMeta.id
  )}?uploadType=media&supportsAllDrives=true&fields=id,name,webViewLink`;

  const uploadRes = await fetch(uploadUrl, {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type':
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    },
    body: new Uint8Array(outArray),
  });

  if (uploadRes.status === 401) {
    throw new Error('La sesión de Google expiró. Vuelva a iniciar sesión con Google.');
  }
  if (uploadRes.status === 403) {
    const errBody = await uploadRes.json().catch(() => ({}));
    const detail = (errBody as { error?: { message?: string } })?.error?.message;
    throw new Error(
      detail
        ? `Sin permiso de escritura en "${fileMeta.name}": ${detail}`
        : `Sin permiso de escritura sobre "${fileMeta.name}" en Google Drive. Verifique que su cuenta tenga rol de Editor.`
    );
  }
  if (!uploadRes.ok) {
    const errBody = await uploadRes.json().catch(() => ({}));
    const detail = (errBody as { error?: { message?: string } })?.error?.message;
    throw new Error(
      detail || `No se pudo actualizar "${fileMeta.name}" en Google Drive (${uploadRes.status}).`
    );
  }

  const uploaded = (await uploadRes.json().catch(() => ({}))) as {
    id?: string;
    name?: string;
    webViewLink?: string;
  };
  const totalRows = sheetsToWrite.reduce((acc, s) => acc + Math.max(0, s.rows.length - 1), 0);

  return {
    spreadsheetId: uploaded.id || fileMeta.id,
    spreadsheetUrl: uploaded.webViewLink || fileMeta.webViewLink,
    title: uploaded.name || fileMeta.name,
    tabsWritten: sheetsToWrite.map((s) => s.title),
    totalRows,
  };
}

export async function writePortalToGoogleSheet(
  accessToken: string,
  spreadsheetId: string,
  payload: PortalToSheetsWritePayload
): Promise<{ tabsWritten: string[]; totalRows: number }> {
  const fileMeta = await getDriveFileMeta(accessToken, spreadsheetId).catch(() => null);

  const sheetsToWrite: Array<{ title: string; rows: Array<Array<string | number>> }> = [
    {
      title: 'Gastos_Portuarios',
      rows: [
        [
          'PUERTO',
          'TERMINAL',
          'CONCEPTO PRINCIPAL',
          'Code',
          'Optic',
          'Descripcion',
          'RUBRO',
          'TARIFA ($)',
          'MONEDA',
          'UNIDAD / FORMULA',
          'CONDICION',
        ],
        ...payload.portTariffs.map((t) => [
          t.portName || 'General (Federal)',
          t.terminalName || 'General',
          t.chapter,
          t.code || '',
          t.optic || '',
          t.description || '',
          t.conceptEs,
          t.rateAmount ?? 'Por cotizar',
          t.currency,
          t.unitBase,
          t.conditionNote || '',
        ]),
      ],
    },
    {
      title: 'Agenciamiento',
      rows: [
        [
          'CAPITULO',
          'Code',
          'Optic',
          'Descripcion',
          'SERVICIO',
          'TARIFA ($)',
          'MONEDA',
          'UNIDAD',
          'FORMULA',
          'CONDICION',
        ],
        ...payload.agencyTariffs.map((t) => [
          t.chapter,
          t.code || '',
          t.optic || '',
          t.description || '',
          t.conceptEs,
          t.rateAmount ?? 'Por cotizar',
          t.currency,
          t.unitBase,
          t.formulaExpr || '',
          t.conditionNote || '',
        ]),
      ],
    },
    {
      title: 'Husbandry',
      rows: [
        [
          'TIPO',
          'Code',
          'Optic',
          'Descripcion',
          'SERVICIO',
          'TARIFA ($)',
          'MONEDA',
          'UNIDAD',
          'FORMULA',
          'CONDICION',
        ],
        ...payload.husbandryTariffs.map((t) => [
          t.chapter,
          t.code || '',
          t.optic || '',
          t.description || '',
          t.conceptEs,
          t.rateAmount ?? 'Por cotizar',
          t.currency,
          t.unitBase,
          t.formulaExpr || '',
          t.conditionNote || '',
        ]),
      ],
    },
    {
      title: 'Crew_Change',
      rows: [
        [
          'TIPO',
          'Code',
          'Optic',
          'Descripcion',
          'SERVICIO',
          'TARIFA ($)',
          'MONEDA',
          'UNIDAD',
          'FORMULA',
          'CONDICION',
        ],
        ...payload.crewChangeTariffs.map((t) => [
          t.chapter,
          t.code || '',
          t.optic || '',
          t.description || '',
          t.conceptEs,
          t.rateAmount ?? 'Por cotizar',
          t.currency,
          t.unitBase,
          t.formulaExpr || '',
          t.conditionNote || '',
        ]),
      ],
    },
    {
      title: 'Tarifas_CLS',
      rows: [
        [
          'CLIENTE CLS',
          'RUBRO / CAPITULO',
          'Code',
          'Optic',
          'Descripcion',
          'SERVICIO',
          'TARIFA ($)',
          'MONEDA',
          'UNIDAD',
          'CONDICION',
        ],
        ...payload.clsTariffs.map((t) => [
          t.clsClientName || 'CLS',
          t.chapter,
          t.code || '',
          t.optic || '',
          t.description || '',
          t.conceptEs,
          t.rateAmount ?? 'Por cotizar',
          t.currency,
          t.unitBase,
          t.conditionNote || '',
        ]),
      ],
    },
    {
      title: 'Clientes_CLS',
      rows: [
        ['CODIGO', 'NOMBRE CLS', 'CATEGORIA', 'MONEDA', 'NOTAS'],
        ...payload.clsClients
          .filter((c) => !c.isDirect)
          .map((c) => [c.code, c.name, c.category, c.billingCurrency, c.notes || '']),
      ],
    },
  ];

  if (payload.pdaRecords) {
    sheetsToWrite.push({
      title: MASTER_PDA_HISTORY_TAB,
      rows: buildPdaHistorySheetRows(payload.pdaRecords),
    });
  }
  if (payload.opsRates) {
    sheetsToWrite.push({
      title: MASTER_PRODUCT_RATES_TAB,
      rows: buildOpsRatesSheetRows(payload.opsRates),
    });
  }

  if (fileMeta && isDriveExcelMime(fileMeta.mimeType, fileMeta.name)) {
    const updated = await updateDriveExcelWorkbookSheets(accessToken, fileMeta, sheetsToWrite);
    return {
      tabsWritten: updated.tabsWritten,
      totalRows: updated.totalRows,
    };
  }

  const metaUrl = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
    spreadsheetId
  )}?fields=sheets.properties(title)`;
  const meta = await googleApiFetch<{
    sheets?: Array<{ properties?: { title?: string } }>;
  }>(metaUrl, accessToken);

  const existingTitles = new Set(
    (meta.sheets ?? []).map((s) => s.properties?.title ?? '').filter(Boolean)
  );

  const missingTitles = sheetsToWrite
    .map((s) => s.title)
    .filter((t) => !existingTitles.has(t));

  if (missingTitles.length > 0) {
    await googleApiFetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}:batchUpdate`,
      accessToken,
      {
        method: 'POST',
        body: JSON.stringify({
          requests: missingTitles.map((title) => ({
            addSheet: { properties: { title } },
          })),
        }),
      }
    );
  }

  await googleApiFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values:batchClear`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({
        ranges: sheetsToWrite.map((s) => `'${s.title}'!A1:Z5000`),
      }),
    }
  );

  await googleApiFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values:batchUpdate`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({
        valueInputOption: 'USER_ENTERED',
        data: sheetsToWrite.map((s) => ({
          range: `'${s.title}'!A1`,
          majorDimension: 'ROWS',
          values: s.rows,
        })),
      }),
    }
  );

  const totalRows = sheetsToWrite.reduce((acc, s) => acc + Math.max(0, s.rows.length - 1), 0);
  return {
    tabsWritten: sheetsToWrite.map((s) => s.title),
    totalRows,
  };
}

/**
 * Lists Google Drive folders accessible to the user so they can pick their PDA destination folder.
 */
export async function listGoogleDriveFolders(
  accessToken: string,
  searchTerm = ''
): Promise<DriveFileItem[]> {
  const trimmed = searchTerm.trim().replace(/'/g, "\\'");
  const baseQ = "mimeType='application/vnd.google-apps.folder' and trashed=false";
  const q = trimmed ? `${baseQ} and name contains '${trimmed}'` : baseQ;
  const fields = encodeURIComponent('files(id,name,mimeType,modifiedTime,webViewLink)');
  const url = `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(
    q
  )}&fields=${fields}&orderBy=modifiedTime%20desc&pageSize=30&supportsAllDrives=true&includeItemsFromAllDrives=true`;
  const data = await googleApiFetch<{ files?: DriveFileItem[] }>(url, accessToken);
  return data.files ?? [];
}

/**
 * Resolves metadata (id + name) for a specific Google Drive folder ID.
 */
export async function getDriveFolderMeta(
  accessToken: string,
  folderId: string
): Promise<{ id: string; name: string; webViewLink: string }> {
  const url = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
    folderId
  )}?fields=id,name,webViewLink&supportsAllDrives=true`;
  const meta = await googleApiFetch<{ id: string; name?: string; webViewLink?: string }>(
    url,
    accessToken
  );
  return {
    id: meta.id,
    name: meta.name || 'Carpeta PDA',
    webViewLink: meta.webViewLink || `https://drive.google.com/drive/folders/${meta.id}`,
  };
}

/**
 * Moves a newly created Google Drive file (e.g. a Google Sheet) into the target Drive folder.
 */
async function moveFileToDriveFolder(
  accessToken: string,
  fileId: string,
  folderId: string
): Promise<void> {
  const existing = await googleApiFetch<{ parents?: string[] }>(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
      fileId
    )}?fields=parents&supportsAllDrives=true`,
    accessToken
  ).catch(() => ({ parents: [] as string[] }));

  const removeParents = (existing.parents || []).filter((p) => p !== folderId).join(',');
  const params = new URLSearchParams({
    addParents: folderId,
    supportsAllDrives: 'true',
  });
  if (removeParents) params.set('removeParents', removeParents);

  await googleApiFetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?${params.toString()}`,
    accessToken,
    { method: 'PATCH', body: JSON.stringify({}) }
  );
}

/**
 * Uploads an Official Inchcape PDA PDF Blob directly into the user's Google Drive PDA folder.
 */
export async function uploadPdfToGoogleDriveFolder(
  accessToken: string,
  params: {
    filename: string;
    blob: Blob;
    folderId?: string | null;
  }
): Promise<{ fileId: string; webViewLink: string; name: string }> {
  const safeName = params.filename.endsWith('.pdf') ? params.filename : `${params.filename}.pdf`;
  const metadata: Record<string, unknown> = {
    name: safeName,
    mimeType: 'application/pdf',
  };
  if (params.folderId) {
    metadata.parents = [params.folderId];
  }

  const formData = new FormData();
  formData.append(
    'metadata',
    new Blob([JSON.stringify(metadata)], { type: 'application/json' })
  );
  formData.append('file', params.blob, safeName);

  const res = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,webViewLink&supportsAllDrives=true',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
      body: formData,
    }
  );

  if (res.status === 401) {
    throw new Error('La sesión de Google expiró. Vuelva a iniciar sesión con Google.');
  }
  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    const detail = (errBody as { error?: { message?: string } })?.error?.message;
    throw new Error(detail || `No se pudo subir el PDF a Google Drive (${res.status}).`);
  }

  const uploaded = (await res.json()) as { id: string; name?: string; webViewLink?: string };
  return {
    fileId: uploaded.id,
    name: uploaded.name || safeName,
    webViewLink: uploaded.webViewLink || `https://drive.google.com/file/d/${uploaded.id}/view`,
  };
}

/**
 * Creates a formatted Official Proforma Disbursement Account (PDA) Google Sheet
 * in the user's Google Drive (optionally placed directly inside their PDA Drive folder).
 */
export async function createOfficialPdaGoogleSheet(
  accessToken: string,
  params: {
    filename: string;
    portName: string;
    terminalName: string;
    folderId?: string | null;
    form: import('./pdaTypes').PdaFormData;
    calc: import('./pdaTypes').PdaCalculationResult;
    pdfSettings: import('./pdaTypes').PdaPdfTemplateSettings;
  }
): Promise<{ spreadsheetId: string; spreadsheetUrl: string; title: string }> {
  const title = params.filename;
  const created = await googleApiFetch<{
    spreadsheetId: string;
    spreadsheetUrl?: string;
  }>('https://sheets.googleapis.com/v4/spreadsheets', accessToken, {
    method: 'POST',
    body: JSON.stringify({
      properties: { title },
      sheets: [
        {
          properties: {
            title: 'PROFORMA PDA',
            gridProperties: { rowCount: 120, columnCount: 8 },
          },
        },
      ],
    }),
  });

  const dateLabel = new Date().toLocaleDateString('en-US', {
    month: 'short',
    day: '2-digit',
    year: 'numeric',
  });

  const rows: (string | number)[][] = [
    ['INCHCAPE SHIPPING SERVICES MEXICO', '', '', 'Date:', dateLabel],
    params.form.visibility.invoice ? ['INVOICE NUMBER:', params.form.invoiceNumber] : [''],
    [params.pdfSettings.documentTitle],
    ['PRINCIPAL', params.form.principal, '', 'VESSEL', params.form.vesselName],
    [
      'PORT',
      `${params.portName}${params.terminalName ? ` · ${params.terminalName}` : ''}`,
      '',
      'DWT',
      `${params.form.dwt} MT`,
    ],
    ['PURPOSE', params.form.purpose, '', 'GRT', `${params.form.grt} MT`],
    ['CARGO / PRODUCT', params.form.product, '', 'LOA', `${params.form.loa} MTS`],
    [
      'QUANTITY',
      `${params.form.quantity} ${params.form.quantityUnit}`,
      '',
      'BEAM',
      `${params.form.beam} MTS`,
    ],
    [
      'OPS RATE',
      `${params.form.opsRate} ${params.form.opsRateUnit}`,
      '',
      'ETA',
      params.form.eta,
    ],
    [
      'PORT STAY',
      `${params.calc.effectivePortStayHours} HRS (${params.calc.effectivePortStayDays} days aprox)`,
      '',
      'ROE (MXN/USD)',
      params.form.roe,
    ],
  ];

  if (
    params.form.crewOn > 0 ||
    params.form.crewOff > 0 ||
    params.form.inspectors > 0 ||
    params.form.technicians > 0
  ) {
    rows.push([
      'CREW / HUSBANDRY',
      `ON: ${params.form.crewOn} · OFF: ${params.form.crewOff} · Inspectors: ${params.form.inspectors} · Technicians: ${params.form.technicians}`,
    ]);
  }

  rows.push(['']);

  for (const r of params.calc.rubros) {
    if (r.enabled === false) continue;
    const activeItems = r.concepts.filter((c) => c.concept.active && c.totalUsd > 0);
    if (activeItems.length === 0) continue;
    rows.push([r.rubro.pdfHeader || r.rubro.title, 'Remarks', 'USD', 'MXN']);
    for (const item of activeItems) {
      rows.push([
        item.concept.pdfTitle || item.concept.title,
        item.remarks,
        item.totalUsd,
        item.totalMxn,
      ]);
    }
    if (r.rubro.id === 'agency' && params.pdfSettings.advanceNotice) {
      rows.push(['', params.pdfSettings.advanceNotice, '', '']);
    }
    rows.push(['Sub Total:', '', r.subtotalUsd, r.subtotalMxn]);
    rows.push(['']);
  }

  rows.push(['Grand Total Estimate:', '', params.calc.grandTotalUsd, params.calc.grandTotalMxn]);
  rows.push(['']);
  rows.push([params.pdfSettings.indicativeNote]);
  rows.push(['']);
  rows.push([params.pdfSettings.officeTitle, '', params.pdfSettings.bankTitle]);
  const maxFooter = Math.max(
    params.pdfSettings.officeLines.length,
    params.pdfSettings.bankLines.length
  );
  for (let i = 0; i < maxFooter; i++) {
    rows.push([
      params.pdfSettings.officeLines[i] || '',
      '',
      params.pdfSettings.bankLines[i] || '',
    ]);
  }

  await googleApiFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(created.spreadsheetId)}/values:batchUpdate`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({
        valueInputOption: 'USER_ENTERED',
        data: [
          {
            range: `'PROFORMA PDA'!A1`,
            majorDimension: 'ROWS',
            values: rows,
          },
        ],
      }),
    }
  );

  // Place Sheet directly inside the user's configured Google Drive PDA folder if provided
  if (params.folderId) {
    await moveFileToDriveFolder(accessToken, created.spreadsheetId, params.folderId).catch(() => {
      // Non-fatal: Sheet is still created in My Drive even if folder lacks move permission
    });
  }

  return {
    spreadsheetId: created.spreadsheetId,
    spreadsheetUrl:
      created.spreadsheetUrl ||
      `https://docs.google.com/spreadsheets/d/${created.spreadsheetId}/edit`,
    title,
  };
}

/**
 * Syncs Historial_PDA and Rates_Productos_Puerto tabs inside the SAME Master Workbook in Google Drive
 * that already holds all port/service tariffs — works seamlessly for BOTH native Google Sheets
 * and Office Excel (.xlsx) files stored in Google Drive (no duplicate files created!).
 */
export async function syncPdaAndRatesToMasterSheet(
  accessToken: string,
  spreadsheetId: string,
  params: {
    pdaRecords: import('./pdaTypes').PdaSavedRecord[];
    opsRates: import('./pdaTypes').PdaOpsRateRecord[];
  }
): Promise<{
  spreadsheetId: string;
  spreadsheetUrl: string;
  title: string;
  pdaCount: number;
  ratesCount: number;
  fileKind: 'google_sheet' | 'drive_excel';
}> {
  const tabsToWrite = [
    {
      title: MASTER_PDA_HISTORY_TAB,
      rows: buildPdaHistorySheetRows(params.pdaRecords),
    },
    {
      title: MASTER_PRODUCT_RATES_TAB,
      rows: buildOpsRatesSheetRows(params.opsRates),
    },
  ];

  // Inspect file MIME type via Drive API v3 first so Office Excel (.xlsx) workbooks
  // are updated directly via Drive API instead of failing on Sheets API v4.
  const fileMeta = await getDriveFileMeta(accessToken, spreadsheetId).catch(() => null);
  if (fileMeta && isDriveExcelMime(fileMeta.mimeType, fileMeta.name)) {
    const updated = await updateDriveExcelWorkbookSheets(accessToken, fileMeta, tabsToWrite);
    return {
      spreadsheetId: updated.spreadsheetId,
      spreadsheetUrl: updated.spreadsheetUrl,
      title: updated.title,
      pdaCount: params.pdaRecords.length,
      ratesCount: params.opsRates.length,
      fileKind: 'drive_excel',
    };
  }

  const metaUrl = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
    spreadsheetId
  )}?fields=spreadsheetId,properties.title,spreadsheetUrl,sheets.properties(title)`;

  const meta = await googleApiFetch<{
    spreadsheetId: string;
    properties?: { title?: string };
    spreadsheetUrl?: string;
    sheets?: Array<{ properties?: { title?: string } }>;
  }>(metaUrl, accessToken);

  const existingTitles = new Set(
    (meta.sheets ?? []).map((s) => s.properties?.title ?? '').filter(Boolean)
  );

  const missingTitles = tabsToWrite
    .map((t) => t.title)
    .filter((title) => !existingTitles.has(title));

  if (missingTitles.length > 0) {
    await googleApiFetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}:batchUpdate`,
      accessToken,
      {
        method: 'POST',
        body: JSON.stringify({
          requests: missingTitles.map((title) => ({
            addSheet: { properties: { title } },
          })),
        }),
      }
    );
  }

  await googleApiFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values:batchClear`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({
        ranges: tabsToWrite.map((t) => `'${t.title}'!A1:Z5000`),
      }),
    }
  );

  await googleApiFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values:batchUpdate`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({
        valueInputOption: 'USER_ENTERED',
        data: tabsToWrite.map((t) => ({
          range: `'${t.title}'!A1`,
          majorDimension: 'ROWS',
          values: t.rows,
        })),
      }),
    }
  );

  return {
    spreadsheetId: meta.spreadsheetId,
    spreadsheetUrl:
      meta.spreadsheetUrl ||
      `https://docs.google.com/spreadsheets/d/${meta.spreadsheetId}/edit`,
    title: meta.properties?.title || 'Libro Maestro ISS',
    pdaCount: params.pdaRecords.length,
    ratesCount: params.opsRates.length,
    fileKind: 'google_sheet',
  };
}

/**
 * Creates a single unified Master Google Sheet workbook (Tarifas + Historial_PDA + Rates_Productos_Puerto)
 * if the user has not linked a Master Sheet yet, and places it inside their configured Drive folder.
 */
export async function createMasterTariffAndPdaWorkbook(
  accessToken: string,
  params: {
    title?: string;
    folderId?: string | null;
    payload: PortalToSheetsWritePayload;
  }
): Promise<{ spreadsheetId: string; spreadsheetUrl: string; title: string }> {
  const title = params.title || 'ISS Mexico — Libro Maestro Tarifario y PDAs';
  const created = await googleApiFetch<{
    spreadsheetId: string;
    spreadsheetUrl?: string;
  }>('https://sheets.googleapis.com/v4/spreadsheets', accessToken, {
    method: 'POST',
    body: JSON.stringify({
      properties: { title },
      sheets: [
        { properties: { title: 'Gastos_Portuarios' } },
        { properties: { title: 'Agenciamiento' } },
        { properties: { title: 'Husbandry' } },
        { properties: { title: 'Crew_Change' } },
        { properties: { title: 'Tarifas_CLS' } },
        { properties: { title: 'Clientes_CLS' } },
        { properties: { title: MASTER_PDA_HISTORY_TAB } },
        { properties: { title: MASTER_PRODUCT_RATES_TAB } },
      ],
    }),
  });

  await writePortalToGoogleSheet(accessToken, created.spreadsheetId, params.payload);

  if (params.folderId) {
    await moveFileToDriveFolder(accessToken, created.spreadsheetId, params.folderId).catch(() => {});
  }

  return {
    spreadsheetId: created.spreadsheetId,
    spreadsheetUrl:
      created.spreadsheetUrl ||
      `https://docs.google.com/spreadsheets/d/${created.spreadsheetId}/edit`,
    title,
  };
}


