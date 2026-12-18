import { db, slugifyId } from './db.ts';
import { inferFormulaFromUnit } from '../src/lib/tariffLogic.ts';

/**
 * Generates the exact ready-to-paste Google Apps Script (`Code.gs`) that users paste into
 * Extensions -> Apps Script in any Google Sheet to auto-create all tabs (including the new
 * Clientes_CLS and Tarifas_CLS_Agenciamiento tabs) and enable full two-way sync with the portal.
 */
export function buildGoogleAppsScriptBridgeCode(): string {
  return `/**
 * ISS Port Tariff Black Label — Puente Bidireccional Google Sheets <-> Portal
 * 1. Abra su Google Sheet (nuevo o existente) -> Extensiones -> Apps Script.
 * 2. Pegue este código completo y guarde.
 * 3. Implementar -> Nueva implementación -> Aplicación web:
 *    - Ejecutar como: Yo (su cuenta)
 *    - Quién tiene acceso: Cualquier persona
 * 4. Copie la URL de la Aplicación Web y péguela en el portal (Vista Administrador -> Google Sheets Sync).
 *    Al presionar "Enviar a Google Sheet", se crearán automáticamente las hojas:
 *    Gastos_Portuarios, Clientes_CLS, Tarifas_CLS_Agenciamiento, Puertos_Terminales, Subterminales y Recargos.
 */

const SHEETS_SCHEMA = {
  Gastos_Portuarios: [
    'ID', 'PUERTO', 'TERMINAL', 'SUBTERMINAL', 'CONCEPTO PRINCIPAL',
    'Code', 'Optic', 'Descripcion', 'RUBRO / RANGO / CONDICIÓN',
    'MONEDA', 'TARIFA ($)', 'UNIDAD DE MEDIDA / CUOTA', 'FÓRMULA', 'NOTAS', 'VIGENCIA'
  ],
  Clientes_CLS: [
    'ID', 'CODIGO', 'NOMBRE CLS', 'CATEGORIA', 'MONEDA', 'ES_DIRECTO', 'CORREO', 'NOTAS'
  ],
  Tarifas_CLS_Agenciamiento: [
    'ID', 'CLS_CODIGO', 'CLS_NOMBRE', 'PUERTO_ESPECIFICO', 'CAPITULO',
    'CONCEPTO_ES', 'CONCEPTO_EN', 'SERVICIO', 'MONEDA', 'TARIFA ($)',
    'UNIDAD / CUOTA', 'FÓRMULA', 'CONDICIÓN', 'REFERENCIA'
  ],
  Puertos_Terminales: [
    'PUERTO_ID', 'PUERTO_CODIGO', 'PUERTO_NOMBRE', 'ESTADO', 'LITORAL',
    'TERMINAL_ID', 'TERMINAL_CODIGO', 'TERMINAL_NOMBRE', 'OPERADOR', 'CALADO_M'
  ],
  Subterminales: [
    'ID', 'PUERTO', 'TERMINAL', 'CODIGO', 'NOMBRE', 'POSICION_ATRAQUE', 'NOTAS'
  ],
  Recargos: [
    'ID', 'PUERTO', 'CLS', 'SERVICIO', 'NOMBRE_ES', 'TIPO', 'VALOR', 'MONEDA', 'CONDICIÓN', 'APLICA_A'
  ],
  Historial_PDA: [
    'ID', 'FECHA', 'FOLIO / ARCHIVO', 'PUERTO', 'PRODUCTO', 'BUQUE', 'TIPO BUQUE',
    'PROPOSITO', 'PRINCIPAL', 'TOTAL USD', 'TOTAL MXN', 'PDF DRIVE'
  ],
  Rates_Productos_Puerto: [
    'PUERTO', 'TERMINAL', 'PRODUCTO', 'PROPOSITO', 'TIPO BUQUE',
    'OPS RATE', 'UNIDAD RATE', 'UNIDAD CANTIDAD', 'NOTAS', 'ACTUALIZADO'
  ]
};

function getOrCreateSheet(ss, name, headers) {
  let sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
  }
  if (sheet.getLastRow() === 0 && headers) {
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    sheet.getRange(1, 1, 1, headers.length).setFontWeight('bold').setBackground('#0B131D').setFontColor('#FFFFFF');
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function readSheetObjects(ss, name) {
  const sheet = ss.getSheetByName(name);
  if (!sheet || sheet.getLastRow() < 2) return [];
  const values = sheet.getDataRange().getValues();
  const headers = values[0].map(String);
  return values.slice(1).filter(row => row.some(c => String(c).trim() !== '')).map(row => {
    const obj = {};
    headers.forEach((h, idx) => { obj[h] = row[idx]; });
    return obj;
  });
}

function writeSheetRows(ss, name, headers, rows) {
  const sheet = getOrCreateSheet(ss, name, headers);
  sheet.clearContents();
  sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
  sheet.getRange(1, 1, 1, headers.length).setFontWeight('bold').setBackground('#0B131D').setFontColor('#FFFFFF');
  sheet.setFrozenRows(1);
  if (rows && rows.length > 0) {
    sheet.getRange(2, 1, rows.length, headers.length).setValues(rows);
  }
}

// GET: Portal lee datos directamente desde Google Sheets (Sheet -> Portal)
function doGet() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const payload = {
    spreadsheetUrl: ss.getUrl(),
    spreadsheetName: ss.getName(),
    syncedAt: new Date().toISOString(),
    Gastos_Portuarios: readSheetObjects(ss, 'Gastos_Portuarios'),
    Clientes_CLS: readSheetObjects(ss, 'Clientes_CLS'),
    Tarifas_CLS_Agenciamiento: readSheetObjects(ss, 'Tarifas_CLS_Agenciamiento'),
    Subterminales: readSheetObjects(ss, 'Subterminales'),
    Recargos: readSheetObjects(ss, 'Recargos')
  };
  return ContentService.createTextOutput(JSON.stringify(payload)).setMimeType(ContentService.MimeType.JSON);
}

// POST: Portal crea las hojas y envía todos los cambios hacia Google Sheets (Portal -> Sheet)
function doPost(e) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const body = JSON.parse(e.postData.contents || '{}');
  Object.keys(SHEETS_SCHEMA).forEach(function(tabName) {
    if (Array.isArray(body[tabName])) {
      writeSheetRows(ss, tabName, SHEETS_SCHEMA[tabName], body[tabName]);
    } else {
      getOrCreateSheet(ss, tabName, SHEETS_SCHEMA[tabName]);
    }
  });
  return ContentService.createTextOutput(JSON.stringify({
    ok: true,
    spreadsheetUrl: ss.getUrl(),
    syncedAt: new Date().toISOString()
  })).setMimeType(ContentService.MimeType.JSON);
}
`;
}

export function buildPortalExportPayload() {
  const portTariffs = db
    .prepare(
      `SELECT t.*, p.name AS port_name, term.name AS terminal_name, sub.name AS subterminal_name
       FROM tariffs t
       LEFT JOIN ports p ON p.id = t.port_id
       LEFT JOIN terminals term ON term.id = t.terminal_id
       LEFT JOIN subterminals sub ON sub.id = t.subterminal_id
       WHERE t.tariff_category = 'port'
       ORDER BY p.name ASC, t.chapter ASC`
    )
    .all() as Array<Record<string, unknown>>;

  const clsClients = db
    .prepare('SELECT * FROM cls_clients ORDER BY is_direct DESC, name ASC')
    .all() as Array<Record<string, unknown>>;

  const clsTariffs = db
    .prepare(
      `SELECT t.*, c.code AS cls_code, c.name AS cls_name, p.name AS port_name
       FROM tariffs t
       LEFT JOIN cls_clients c ON c.id = t.cls_client_id
       LEFT JOIN ports p ON p.id = t.port_id
       WHERE t.tariff_category = 'cls'
       ORDER BY c.name ASC, t.chapter ASC`
    )
    .all() as Array<Record<string, unknown>>;

  const portTerminals = db
    .prepare(
      `SELECT p.id AS port_id, p.code AS port_code, p.name AS port_name, p.state, p.coast,
              term.id AS terminal_id, term.code AS terminal_code, term.name AS terminal_name,
              term.operator, term.max_draft_m
       FROM ports p
       LEFT JOIN terminals term ON term.port_id = p.id
       ORDER BY p.name ASC, term.name ASC`
    )
    .all() as Array<Record<string, unknown>>;

  const subterminals = db
    .prepare(
      `SELECT s.*, p.name AS port_name, term.name AS terminal_name
       FROM subterminals s
       JOIN ports p ON p.id = s.port_id
       JOIN terminals term ON term.id = s.terminal_id
       ORDER BY p.name ASC, term.name ASC, s.name ASC`
    )
    .all() as Array<Record<string, unknown>>;

  const surcharges = db
    .prepare(
      `SELECT s.*, p.name AS port_name, c.name AS cls_name
       FROM surcharges s
       LEFT JOIN ports p ON p.id = s.port_id
       LEFT JOIN cls_clients c ON c.id = s.cls_client_id
       ORDER BY s.name_es ASC`
    )
    .all() as Array<Record<string, unknown>>;

  return {
    Gastos_Portuarios: portTariffs.map((r) => [
      r.id,
      r.port_name ?? '',
      r.terminal_name ?? 'Todas',
      r.subterminal_name ?? '',
      r.chapter,
      r.code ?? '',
      r.optic ?? '',
      r.description ?? '',
      r.concept_es,
      r.currency,
      r.rate_amount ?? '',
      r.unit_base,
      r.formula_expr,
      r.condition_note,
      r.effective_date,
    ]),
    Clientes_CLS: clsClients.map((c) => [
      c.id,
      c.code,
      c.name,
      c.category,
      c.billing_currency,
      c.is_direct ? 'SI' : 'NO',
      c.contact_email,
      c.notes,
    ]),
    Tarifas_CLS_Agenciamiento: clsTariffs.map((r) => [
      r.id,
      r.cls_code ?? '',
      r.cls_name ?? '',
      r.port_name ?? 'Todos los puertos',
      r.chapter,
      r.concept_es,
      r.concept_en,
      r.cargo_service,
      r.currency,
      r.rate_amount ?? '',
      r.unit_base,
      r.formula_expr,
      r.condition_note,
      r.operator_ref,
    ]),
    Puertos_Terminales: portTerminals.map((r) => [
      r.port_id,
      r.port_code,
      r.port_name,
      r.state,
      r.coast,
      r.terminal_id ?? '',
      r.terminal_code ?? '',
      r.terminal_name ?? '',
      r.operator ?? '',
      r.max_draft_m ?? '',
    ]),
    Subterminales: subterminals.map((s) => [
      s.id,
      s.port_name,
      s.terminal_name,
      s.code,
      s.name,
      s.berth_position,
      s.notes,
    ]),
    Recargos: surcharges.map((s) => [
      s.id,
      s.port_name ?? 'Todos',
      s.cls_name ?? 'Todos',
      s.cargo_service,
      s.name_es,
      s.surcharge_type,
      s.value,
      s.currency,
      s.trigger_condition,
      s.applies_to,
    ]),
    Historial_PDA: (
      db.prepare('SELECT * FROM pda_records ORDER BY created_at DESC LIMIT 300').all() as Array<
        Record<string, unknown>
      >
    ).map((r) => [
      r.id,
      String(r.created_at ?? '').slice(0, 19).replace('T', ' '),
      r.filename ?? '',
      r.port_name ?? '',
      r.product ?? '',
      r.vessel_name ?? '',
      r.vessel_type ?? '',
      r.purpose ?? '',
      r.principal ?? '',
      Number(r.total_usd ?? 0),
      Number(r.total_mxn ?? 0),
      r.drive_pdf_url ?? '',
    ]),
    Rates_Productos_Puerto: (
      db
        .prepare('SELECT * FROM pda_ops_rates ORDER BY updated_at DESC, port_name ASC, product ASC')
        .all() as Array<Record<string, unknown>>
    ).map((r) => [
      r.port_name ?? '',
      r.terminal_name ?? 'Todas',
      r.product ?? '',
      r.purpose ?? 'ALL',
      r.vessel_type ?? 'ALL',
      Number(r.ops_rate ?? 0),
      r.ops_rate_unit ?? 'MT/HR',
      r.quantity_unit ?? 'MT',
      r.notes ?? '',
      String(r.updated_at ?? '').slice(0, 19).replace('T', ' '),
    ]),
  };
}

export async function pushPortalToGoogleSheet(bridgeUrl: string): Promise<{
  ok: boolean;
  spreadsheetUrl?: string;
  syncedAt: string;
}> {
  if (!bridgeUrl || !/^https:\/\/script\.google\.com\/macros\/s\/.+/.test(bridgeUrl.trim())) {
    throw new Error('Ingrese una URL válida de Google Apps Script Web App (https://script.google.com/macros/s/...).');
  }

  const payload = buildPortalExportPayload();
  const res = await fetch(bridgeUrl.trim(), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    redirect: 'follow',
  });

  if (!res.ok) {
    throw new Error(`Google Sheets respondió con código HTTP ${res.status}. Verifique que el script esté publicado como "Cualquier persona".`);
  }

  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    spreadsheetUrl?: string;
    syncedAt?: string;
  };
  const syncedAt = data.syncedAt || new Date().toISOString();

  db.prepare(
    'UPDATE portal_settings SET last_sync_at = ?, sheets_spreadsheet_url = COALESCE(NULLIF(?, \'\'), sheets_spreadsheet_url) WHERE id = 1'
  ).run(syncedAt, data.spreadsheetUrl ?? '');

  return { ok: true, spreadsheetUrl: data.spreadsheetUrl, syncedAt };
}

export async function pullGoogleSheetIntoPortal(bridgeUrl: string): Promise<{
  portTariffsUpserted: number;
  clsClientsUpserted: number;
  clsTariffsUpserted: number;
  syncedAt: string;
  spreadsheetUrl?: string;
}> {
  if (!bridgeUrl || !/^https:\/\/script\.google\.com\/macros\/s\/.+/.test(bridgeUrl.trim())) {
    throw new Error('Ingrese una URL válida de Google Apps Script Web App.');
  }

  const res = await fetch(bridgeUrl.trim(), { method: 'GET', redirect: 'follow' });
  if (!res.ok) {
    throw new Error(`No se pudo leer el Google Sheet (HTTP ${res.status}).`);
  }

  const data = (await res.json()) as {
    spreadsheetUrl?: string;
    syncedAt?: string;
    Gastos_Portuarios?: Array<Record<string, unknown>>;
    Clientes_CLS?: Array<Record<string, unknown>>;
    Tarifas_CLS_Agenciamiento?: Array<Record<string, unknown>>;
  };

  const now = new Date().toISOString();
  let portTariffsUpserted = 0;
  let clsClientsUpserted = 0;
  let clsTariffsUpserted = 0;

  const upsertCls = db.prepare(`
    INSERT INTO cls_clients (id, code, name, category, contact_email, billing_currency, is_direct, notes, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      name = excluded.name,
      category = excluded.category,
      contact_email = excluded.contact_email,
      billing_currency = excluded.billing_currency,
      notes = excluded.notes,
      updated_at = excluded.updated_at
  `);

  const upsertTariff = db.prepare(`
    INSERT INTO tariffs (
      id, port_id, terminal_id, subterminal_id, cls_client_id, tariff_category,
      chapter, code, optic, description, concept_es, concept_en, cargo_service, unit_base, formula_expr,
      condition_note, currency, rate_amount, effective_date, valid_until,
      operator_ref, is_public, updated_at
    ) VALUES (?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '2026-12-31', ?, 1, ?)
    ON CONFLICT(id) DO UPDATE SET
      chapter = excluded.chapter,
      code = excluded.code,
      optic = excluded.optic,
      description = excluded.description,
      concept_es = excluded.concept_es,
      concept_en = excluded.concept_en,
      unit_base = excluded.unit_base,
      formula_expr = excluded.formula_expr,
      condition_note = excluded.condition_note,
      currency = excluded.currency,
      rate_amount = excluded.rate_amount,
      updated_at = excluded.updated_at
  `);

  const tx = db.transaction(() => {
    for (const c of data.Clientes_CLS ?? []) {
      const name = String(c['NOMBRE CLS'] ?? '').trim();
      if (!name) continue;
      const id = String(c['ID'] ?? '').trim() || slugifyId('cls', name);
      const code = String(c['CODIGO'] ?? '').trim() || id.toUpperCase();
      upsertCls.run(
        id,
        code,
        name,
        String(c['CATEGORIA'] ?? 'Naviera / CLS').trim(),
        String(c['CORREO'] ?? '').trim(),
        String(c['MONEDA'] ?? 'USD').toUpperCase() === 'MXN' ? 'MXN' : 'USD',
        String(c['ES_DIRECTO'] ?? '').toUpperCase() === 'SI' ? 1 : 0,
        String(c['NOTAS'] ?? '').trim(),
        now
      );
      clsClientsUpserted++;
    }

    for (const r of data.Gastos_Portuarios ?? []) {
      const portName = String(r['PUERTO'] ?? '').trim();
      const concept = String(r['RUBRO / RANGO / CONDICIÓN'] ?? '').trim();
      if (!portName || !concept) continue;

      const portId = slugifyId('', portName);
      const portExists = db.prepare('SELECT id FROM ports WHERE id = ?').get(portId);
      if (!portExists) {
        db.prepare(
          'INSERT INTO ports (id, code, name, state, coast, authority, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
        ).run(portId, portId.slice(0, 6).toUpperCase(), portName, 'México', 'México', `ASIPONA ${portName}`, now);
      }

      const rawRate = String(r['TARIFA ($)'] ?? '').replace(/[$,\s]/g, '');
      const parsedRate = rawRate ? parseFloat(rawRate) : null;
      const unitBase = String(r['UNIDAD DE MEDIDA / CUOTA'] ?? 'Por servicio').trim();
      const formula = String(r['FÓRMULA'] ?? '').trim() || inferFormulaFromUnit(unitBase);
      const id = String(r['ID'] ?? '').trim() || slugifyId('tar-gs', `${portId}-${concept}-${Math.random().toString(36).slice(2, 6)}`);

      upsertTariff.run(
        id,
        portId,
        null,
        null,
        'port',
        String(r['CONCEPTO PRINCIPAL'] ?? 'Gasto Portuario').trim(),
        String(r['Code'] ?? '').trim(),
        String(r['Optic'] ?? '').trim(),
        String(r['Descripcion'] ?? '').trim(),
        concept,
        concept,
        'Gastos Portuarios / Navegación',
        unitBase,
        formula,
        String(r['NOTAS'] ?? '').trim(),
        String(r['MONEDA'] ?? 'MXN').toUpperCase() === 'USD' ? 'USD' : 'MXN',
        parsedRate !== null && Number.isFinite(parsedRate) ? parsedRate : null,
        String(r['VIGENCIA'] ?? '2026-01-01').trim() || '2026-01-01',
        'GS-SYNC',
        now
      );
      portTariffsUpserted++;
    }

    for (const r of data.Tarifas_CLS_Agenciamiento ?? []) {
      const clsCode = String(r['CLS_CODIGO'] ?? '').trim();
      const conceptEs = String(r['CONCEPTO_ES'] ?? '').trim();
      if (!conceptEs) continue;

      const clsRow = db
        .prepare('SELECT id FROM cls_clients WHERE LOWER(code) = LOWER(?) OR LOWER(name) = LOWER(?)')
        .get(clsCode, String(r['CLS_NOMBRE'] ?? '').trim()) as { id: string } | undefined;
      if (!clsRow) continue;

      const rawRate = String(r['TARIFA ($)'] ?? '').replace(/[$,\s]/g, '');
      const parsedRate = rawRate ? parseFloat(rawRate) : null;
      const unitBase = String(r['UNIDAD / CUOTA'] ?? 'Por escala').trim();
      const formula = String(r['FÓRMULA'] ?? '').trim() || inferFormulaFromUnit(unitBase);
      const id = String(r['ID'] ?? '').trim() || slugifyId('clsr-gs', `${clsRow.id}-${conceptEs}-${Math.random().toString(36).slice(2, 6)}`);

      upsertTariff.run(
        id,
        null,
        null,
        clsRow.id,
        'cls',
        String(r['CAPITULO'] ?? 'Agenciamiento (Agency Fee)').trim(),
        String(r['Code'] ?? '').trim(),
        String(r['Optic'] ?? '').trim(),
        String(r['Descripcion'] ?? '').trim(),
        conceptEs,
        String(r['CONCEPTO_EN'] ?? conceptEs).trim(),
        String(r['SERVICIO'] ?? 'Agenciamiento (Agency Fee)').trim(),
        unitBase,
        formula,
        String(r['CONDICIÓN'] ?? '').trim(),
        String(r['MONEDA'] ?? 'USD').toUpperCase() === 'MXN' ? 'MXN' : 'USD',
        parsedRate !== null && Number.isFinite(parsedRate) ? parsedRate : null,
        '2026-01-01',
        String(r['REFERENCIA'] ?? 'GS-CLS').trim(),
        now
      );
      clsTariffsUpserted++;
    }
  });

  tx();

  const syncedAt = data.syncedAt || now;
  db.prepare(
    'UPDATE portal_settings SET last_sync_at = ?, sheets_spreadsheet_url = COALESCE(NULLIF(?, \'\'), sheets_spreadsheet_url) WHERE id = 1'
  ).run(syncedAt, data.spreadsheetUrl ?? '');

  return {
    portTariffsUpserted,
    clsClientsUpserted,
    clsTariffsUpserted,
    syncedAt,
    spreadsheetUrl: data.spreadsheetUrl,
  };
}
