import Database from 'better-sqlite3';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { inferFormulaFromUnit, parseTariffCsv, resolveDefaultOpticMeta } from '../src/lib/tariffLogic.ts';
import { generateAgreementPdfBuffer } from './pdfGenerator.ts';

const DATA_DIR = process.env.DATA_DIR
  ? path.resolve(process.env.DATA_DIR)
  : path.resolve(process.cwd(), 'data');
export const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');
export const MEDIA_DIR = path.join(DATA_DIR, 'media');
const DB_PATH = path.join(DATA_DIR, 'tariffs_v5.db');
const PRIMARY_SEED_CSV_PATH = path.resolve(process.cwd(), 'server/seed/tarifario_base.csv');
const LEGACY_SEED_CSV_PATH = path.resolve(process.cwd(), 'public/assets/aistudio/tarifario_e7f66be0');

fs.mkdirSync(UPLOADS_DIR, { recursive: true });
fs.mkdirSync(MEDIA_DIR, { recursive: true });

export const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

export function slugifyId(prefix: string, raw: string): string {
  const clean = raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return prefix ? `${prefix}-${clean || 'item'}` : clean || 'item';
}

export function initializeDatabase(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS ports (
      id TEXT PRIMARY KEY,
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      state TEXT NOT NULL DEFAULT 'México',
      coast TEXT NOT NULL DEFAULT 'Golfo / Pacífico',
      authority TEXT NOT NULL DEFAULT 'ASIPONA',
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS terminals (
      id TEXT PRIMARY KEY,
      port_id TEXT NOT NULL REFERENCES ports(id) ON DELETE CASCADE,
      code TEXT NOT NULL,
      name TEXT NOT NULL,
      operator TEXT NOT NULL,
      specialty TEXT NOT NULL DEFAULT 'Multipropósito',
      berths INTEGER NOT NULL DEFAULT 1,
      max_draft_m REAL NOT NULL DEFAULT 12.0,
      notes TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS subterminals (
      id TEXT PRIMARY KEY,
      port_id TEXT NOT NULL REFERENCES ports(id) ON DELETE CASCADE,
      terminal_id TEXT NOT NULL REFERENCES terminals(id) ON DELETE CASCADE,
      code TEXT NOT NULL,
      name TEXT NOT NULL,
      berth_position TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS cls_clients (
      id TEXT PRIMARY KEY,
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'Naviera / CLS',
      contact_email TEXT NOT NULL DEFAULT '',
      billing_currency TEXT NOT NULL DEFAULT 'USD' CHECK(billing_currency IN ('USD', 'MXN')),
      is_direct INTEGER NOT NULL DEFAULT 0,
      notes TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS tariffs (
      id TEXT PRIMARY KEY,
      port_id TEXT REFERENCES ports(id) ON DELETE CASCADE,
      terminal_id TEXT REFERENCES terminals(id) ON DELETE SET NULL,
      subterminal_id TEXT REFERENCES subterminals(id) ON DELETE SET NULL,
      cls_client_id TEXT REFERENCES cls_clients(id) ON DELETE CASCADE,
      tariff_category TEXT NOT NULL CHECK(tariff_category IN ('port', 'cls')),
      chapter TEXT NOT NULL,
      code TEXT NOT NULL DEFAULT '',
      optic TEXT NOT NULL DEFAULT '',
      description TEXT NOT NULL DEFAULT '',
      concept_es TEXT NOT NULL,
      concept_en TEXT NOT NULL,
      cargo_service TEXT NOT NULL,
      unit_base TEXT NOT NULL,
      formula_expr TEXT NOT NULL DEFAULT 'tarifa',
      condition_note TEXT NOT NULL DEFAULT '',
      currency TEXT NOT NULL CHECK(currency IN ('USD', 'MXN')),
      rate_amount REAL,
      effective_date TEXT NOT NULL,
      valid_until TEXT,
      operator_ref TEXT NOT NULL DEFAULT '',
      is_public INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS surcharges (
      id TEXT PRIMARY KEY,
      port_id TEXT REFERENCES ports(id) ON DELETE CASCADE,
      terminal_id TEXT REFERENCES terminals(id) ON DELETE SET NULL,
      cls_client_id TEXT REFERENCES cls_clients(id) ON DELETE CASCADE,
      cargo_service TEXT NOT NULL,
      name_es TEXT NOT NULL,
      name_en TEXT NOT NULL,
      surcharge_type TEXT NOT NULL CHECK(surcharge_type IN ('percentage', 'fixed')),
      value REAL NOT NULL,
      currency TEXT NOT NULL CHECK(currency IN ('USD', 'MXN')),
      trigger_condition TEXT NOT NULL,
      applies_to TEXT NOT NULL CHECK(applies_to IN ('cls', 'port', 'both')),
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS agreements (
      id TEXT PRIMARY KEY,
      cls_client_id TEXT REFERENCES cls_clients(id) ON DELETE CASCADE,
      port_id TEXT REFERENCES ports(id) ON DELETE SET NULL,
      terminal_id TEXT REFERENCES terminals(id) ON DELETE SET NULL,
      tariff_id TEXT REFERENCES tariffs(id) ON DELETE SET NULL,
      cargo_service TEXT NOT NULL,
      title TEXT NOT NULL,
      reference_code TEXT NOT NULL,
      effective_date TEXT NOT NULL,
      expiry_date TEXT,
      file_name TEXT NOT NULL,
      stored_path TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      file_size INTEGER NOT NULL,
      is_public INTEGER NOT NULL DEFAULT 1,
      uploaded_by TEXT NOT NULL DEFAULT 'ISS Operaciones México',
      uploaded_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS portal_settings (
      id INTEGER PRIMARY KEY CHECK(id = 1),
      brand_name TEXT NOT NULL,
      eyebrow_text TEXT NOT NULL,
      hero_title TEXT NOT NULL,
      hero_highlight TEXT NOT NULL,
      hero_subtitle TEXT NOT NULL,
      hero_image_url TEXT NOT NULL,
      logo_image_url TEXT NOT NULL,
      logo_opacity REAL NOT NULL DEFAULT 0.88,
      default_roe REAL NOT NULL DEFAULT 19.5,
      footer_text TEXT NOT NULL,
      sheets_bridge_url TEXT NOT NULL DEFAULT '',
      sheets_spreadsheet_url TEXT NOT NULL DEFAULT '',
      last_sync_at TEXT
    );

    CREATE TABLE IF NOT EXISTS pda_config (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      config_json TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS pda_records (
      id TEXT PRIMARY KEY,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      filename TEXT NOT NULL,
      port_id TEXT NOT NULL,
      port_name TEXT NOT NULL,
      vessel_name TEXT NOT NULL,
      vessel_type TEXT NOT NULL,
      purpose TEXT NOT NULL,
      product TEXT NOT NULL,
      principal TEXT NOT NULL,
      total_usd REAL NOT NULL DEFAULT 0,
      total_mxn REAL NOT NULL DEFAULT 0,
      sheet_url TEXT,
      drive_pdf_url TEXT,
      drive_folder_id TEXT,
      form_json TEXT NOT NULL,
      concepts_json TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS pda_ops_rates (
      id TEXT PRIMARY KEY,
      port_id TEXT NOT NULL,
      port_name TEXT NOT NULL,
      terminal_id TEXT NOT NULL DEFAULT 'all',
      terminal_name TEXT NOT NULL DEFAULT 'Todas',
      product TEXT NOT NULL,
      product_norm TEXT NOT NULL,
      vessel_type TEXT NOT NULL DEFAULT 'ALL',
      purpose TEXT NOT NULL DEFAULT 'ALL',
      ops_rate REAL NOT NULL,
      ops_rate_unit TEXT NOT NULL DEFAULT 'MT/HR',
      quantity_unit TEXT NOT NULL DEFAULT 'MT',
      notes TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS app_users (
      id TEXT PRIMARY KEY,
      username TEXT NOT NULL UNIQUE,
      display_name TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'user' CHECK(role IN ('user', 'admin')),
      office TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      password_hash TEXT NOT NULL,
      active INTEGER NOT NULL DEFAULT 1,
      token_version INTEGER NOT NULL DEFAULT 1,
      created_by TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      last_login_at TEXT
    );

    CREATE TABLE IF NOT EXISTS google_role_mirror (
      email TEXT PRIMARY KEY,
      role TEXT NOT NULL DEFAULT 'user' CHECK(role IN ('user', 'admin')),
      active INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_terminals_port ON terminals(port_id);
    CREATE INDEX IF NOT EXISTS idx_subterminals_terminal ON subterminals(terminal_id);
    CREATE INDEX IF NOT EXISTS idx_tariffs_port_cat ON tariffs(port_id, tariff_category);
    CREATE INDEX IF NOT EXISTS idx_tariffs_cls ON tariffs(cls_client_id);
    CREATE INDEX IF NOT EXISTS idx_agreements_cls ON agreements(cls_client_id, is_public);
    CREATE INDEX IF NOT EXISTS idx_pda_records_created ON pda_records(created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_pda_records_product ON pda_records(product);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_pda_ops_rates_unique ON pda_ops_rates(port_id, terminal_id, product_norm, purpose);
    CREATE INDEX IF NOT EXISTS idx_pda_ops_rates_port_prod ON pda_ops_rates(port_id, product_norm);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_app_users_username ON app_users(username);
  `);

  // Safe migration for existing pda_records tables
  const pdaCols = (
    db.prepare('PRAGMA table_info(pda_records)').all() as Array<{ name: string }>
  ).map((c) => c.name);
  if (!pdaCols.includes('drive_pdf_url')) {
    db.exec('ALTER TABLE pda_records ADD COLUMN drive_pdf_url TEXT');
  }
  if (!pdaCols.includes('drive_folder_id')) {
    db.exec('ALTER TABLE pda_records ADD COLUMN drive_folder_id TEXT');
  }

  const hasSettings = db.prepare('SELECT id FROM portal_settings WHERE id = 1').get();
  if (!hasSettings) {
    db.prepare(`
      INSERT INTO portal_settings (
        id, brand_name, eyebrow_text, hero_title, hero_highlight, hero_subtitle,
        hero_image_url, logo_image_url, logo_opacity, default_roe, footer_text,
        sheets_bridge_url, sheets_spreadsheet_url, last_sync_at
      ) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', '', NULL)
    `).run(
      'ISS Port Tariff Black Label',
      'ISS Marine Services Mexico · Inteligencia de costos marítimos',
      'Tarifario Portuario,',
      'Servicios Portuarios y Acuerdos CLS',
      'Gastos portuarios oficiales por puerto, terminal y subterminal separados de Agenciamiento, Husbandry Services, Crew Change, tarifas CLS y sincronización bidireccional con Google Sheets.',
      '/assets/hero_maritime_terminal.jpg',
      '/assets/inchcape_logo.png',
      0.88,
      19.5,
      'ISS Marine Services Mexico · Port Tariff Black Label · Tarifas sujetas a vigencia oficial y ROE aplicable'
    );
  } else {
    db.prepare(`
      UPDATE portal_settings
      SET hero_highlight = 'Servicios Portuarios y Acuerdos CLS',
          hero_subtitle = 'Gastos portuarios oficiales por puerto, terminal y subterminal separados de Agenciamiento, Husbandry Services, Crew Change, tarifas CLS y sincronización bidireccional con Google Sheets.'
      WHERE id = 1 AND (hero_highlight LIKE '%PDA%' OR hero_subtitle LIKE '%PDA%')
    `).run();
    db.prepare(`
      UPDATE portal_settings
      SET hero_image_url = '/assets/hero_maritime_terminal.jpg'
      WHERE id = 1 AND hero_image_url = '/src/assets/images/hero_maritime_terminal_1796409505981.jpg'
    `).run();
  }

  const clsCount = (db.prepare('SELECT COUNT(*) as c FROM cls_clients').get() as { c: number }).c;
  if (clsCount === 0) {
    seedInitialData();
  } else {
    ensureSeedAgreementFilesExist();
  }
}

export function importPortTariffCsvIntoDb(csvText: string): {
  portsAdded: number;
  terminalsAdded: number;
  tariffsAdded: number;
} {
  const rows = parseTariffCsv(csvText);
  const now = new Date().toISOString();

  let portsAdded = 0;
  let terminalsAdded = 0;
  let tariffsAdded = 0;

  const findPortById = db.prepare('SELECT id FROM ports WHERE id = ?');
  const insertPort = db.prepare(`
    INSERT INTO ports (id, code, name, state, coast, authority, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);

  const findTerminal = db.prepare('SELECT id FROM terminals WHERE port_id = ? AND LOWER(name) = LOWER(?)');
  const insertTerminal = db.prepare(`
    INSERT INTO terminals (id, port_id, code, name, operator, specialty, berths, max_draft_m, notes, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const insertTariff = db.prepare(`
    INSERT INTO tariffs (
      id, port_id, terminal_id, subterminal_id, cls_client_id, tariff_category,
      chapter, code, optic, description, concept_es, concept_en, cargo_service, unit_base, formula_expr,
      condition_note, currency, rate_amount, effective_date, valid_until,
      operator_ref, is_public, updated_at
    ) VALUES (?, ?, ?, ?, NULL, 'port', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'MXN', ?, ?, '2026-12-31', ?, 1, ?)
  `);

  const portCodeMap: Record<string, { code: string; state: string; coast: string }> = {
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

  const tx = db.transaction(() => {
    for (const row of rows) {
      let portName = row.puerto.trim();
      // Normalize "Progreso, Yuc." into "Progreso" so all Progreso tariffs unify cleanly
      if (portName.toLowerCase() === 'progreso, yuc.') {
        portName = 'Progreso';
      }
      const portId = slugifyId('', portName);

      if (!findPortById.get(portId)) {
        const meta = portCodeMap[portId];
        const fallbackCode =
          'MX' +
          portName
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .replace(/[^A-Za-z]/g, '')
            .slice(0, 3)
            .toUpperCase() +
          crypto.randomBytes(1).toString('hex').toUpperCase();
        const desiredCode = meta?.code || fallbackCode;
        const codeExists = db.prepare('SELECT id FROM ports WHERE code = ?').get(desiredCode);
        const finalCode = codeExists ? `${desiredCode.slice(0, 4)}${crypto.randomBytes(1).toString('hex').toUpperCase()}` : desiredCode;

        insertPort.run(
          portId,
          finalCode,
          portName === 'General' ? 'GENERAL (Tarifas Federales Nacionales)' : portName,
          meta?.state ?? 'México',
          meta?.coast ?? 'México',
          portName === 'General' ? 'SEMAR / INAMI / Federal' : `ASIPONA ${portName}`,
          now
        );
        portsAdded++;
      }

      let terminalId: string | null = null;
      const termClean = row.terminal.trim();
      if (termClean && termClean.toLowerCase() !== 'todas') {
        const existingTerm = findTerminal.get(portId, termClean) as { id: string } | undefined;
        if (existingTerm) {
          terminalId = existingTerm.id;
        } else {
          terminalId = slugifyId('term', `${portId}-${termClean}`);
          const shortCode = termClean.slice(0, 14).toUpperCase();
          insertTerminal.run(
            terminalId,
            portId,
            shortCode,
            termClean,
            termClean,
            'Gastos Portuarios / Operación',
            2,
            12.5,
            'Terminal importada de tarifario oficial',
            now
          );
          terminalsAdded++;
        }
      }

      const chapter = row.conceptoPrincipal.trim() || 'Pilotaje / Factor UAB';
      const formula = inferFormulaFromUnit(row.unidadMedida);
      const id = `tar_csv_${crypto.randomBytes(5).toString('hex')}`;
      const defaultOptic = resolveDefaultOpticMeta(chapter);

      insertTariff.run(
        id,
        portId,
        terminalId,
        null,
        chapter,
        row.code || defaultOptic.code,
        row.optic || defaultOptic.optic,
        row.descripcion || defaultOptic.description,
        row.rubroCondicion,
        row.rubroCondicion,
        'Gastos Portuarios / Navegación',
        row.unidadMedida,
        formula,
        row.tarifa === null ? 'Sin factor indicado · Sujeto a cotización directa' : `${row.rubroCondicion} · ${chapter}`,
        row.tarifa,
        '2026-01-01',
        portId.toUpperCase().slice(0, 12),
        now
      );
      tariffsAdded++;
    }
  });

  tx();
  return { portsAdded, terminalsAdded, tariffsAdded };
}

function seedInitialData(): void {
  const now = '2026-03-01T12:00:00.000Z';

  // 1. Import the user's REAL Excel/CSV tariff data!
  const seedCsvPath = fs.existsSync(PRIMARY_SEED_CSV_PATH)
    ? PRIMARY_SEED_CSV_PATH
    : LEGACY_SEED_CSV_PATH;
  if (fs.existsSync(seedCsvPath)) {
    const csvText = fs.readFileSync(seedCsvPath, 'utf8');
    importPortTariffCsvIntoDb(csvText);
  }

  // 2. Seed Subterminals on key real terminals from their CSV
  const insertSub = db.prepare(`
    INSERT OR IGNORE INTO subterminals (id, port_id, terminal_id, code, name, berth_position, notes, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const protexa = db.prepare("SELECT id, port_id FROM terminals WHERE LOWER(name) = 'protexa'").get() as
    | { id: string; port_id: string }
    | undefined;
  if (protexa) {
    insertSub.run('sub-protexa-p1', protexa.port_id, protexa.id, 'PROTEXA-1P', 'PROTEXA · 1a Posición de Atraque', 'Muelle 1a Posición', 'Atraque $10.64 LOA x Factor x Hrs', now);
    insertSub.run('sub-protexa-p2', protexa.port_id, protexa.id, 'PROTEXA-2P', 'PROTEXA · 2a Posición de Atraque', 'Muelle 2a Posición', 'Atraque $5.32 LOA x Factor x Hrs', now);
  }

  const pajaritos = db
    .prepare("SELECT id, port_id FROM terminals WHERE LOWER(name) LIKE '%pajaritos%'")
    .get() as { id: string; port_id: string } | undefined;
  if (pajaritos) {
    insertSub.run('sub-paj-m1', pajaritos.port_id, pajaritos.id, 'PAJ-M1', 'Pajaritos · Muelle 1 Petroquímicos', 'Banda Este Muelle 1', 'Fluidos petroquímicos y productos limpios', now);
    insertSub.run('sub-paj-m4', pajaritos.port_id, pajaritos.id, 'PAJ-M4', 'Pajaritos · Muelle 4 Amoniaco / Gas', 'Banda Oeste Muelle 4', 'Operación presurizada ISGOTT', now);
  }

  const tum = db.prepare("SELECT id, port_id FROM terminals WHERE LOWER(name) LIKE 'tum%'").get() as
    | { id: string; port_id: string }
    | undefined;
  if (tum) {
    insertSub.run('sub-tum-1', tum.port_id, tum.id, 'TUM-I', 'TUM I · Usos Múltiples y Car Carrier', 'Posición TUM I', 'Rampa Ro-Ro y carga general', now);
    insertSub.run('sub-tum-2', tum.port_id, tum.id, 'TUM-II', 'TUM II · Acero y Carga Proyecto', 'Posición TUM II', 'Grúas móviles y patio de acero', now);
    insertSub.run('sub-tum-3', tum.port_id, tum.id, 'TUM-III', 'TUM III · Granel y Contenedores', 'Posición TUM III', 'Acceso ferroviario intermodal', now);
  }

  // 3. Seed Port-Independent CLS Clients (Agency & Husbandry agreements!)
  const insertCls = db.prepare(`
    INSERT INTO cls_clients (id, code, name, category, contact_email, billing_currency, is_direct, notes, updated_at)
    VALUES (@id, @code, @name, @category, @contact_email, @billing_currency, @is_direct, @notes, @updated_at)
  `);

  const clsClients = [
    {
      id: 'cls-direct',
      code: 'DIRECTO',
      name: 'Atención Directa (Sin acuerdo CLS · Tarifa Estándar ISS)',
      category: 'Directo / Spot',
      contact_email: 'ops.mexico@iss-shipping.com',
      billing_currency: 'USD',
      is_direct: 1,
      notes: 'Tarifas estándar ISS para atención directa sin acuerdo CLS. Conecte su Google Sheets o agregue sus tarifas y clientes CLS reales.',
      updated_at: now,
    },
  ];

  // Zero invented CLS / Agency / Husbandry / Crew Change rates — only real data from the user's CSV/Sheets!
  const tx = db.transaction(() => {
    for (const c of clsClients) insertCls.run(c);
  });

  tx();
}

function ensureSeedAgreementFilesExist(): void {
  const rows = db
    .prepare(
      `SELECT a.id, a.title, a.reference_code, a.cargo_service, a.effective_date, a.expiry_date,
              a.stored_path, c.name AS cls_name
       FROM agreements a
       LEFT JOIN cls_clients c ON c.id = a.cls_client_id`
    )
    .all() as Array<{
    id: string;
    title: string;
    reference_code: string;
    cargo_service: string;
    effective_date: string;
    expiry_date: string | null;
    stored_path: string;
    cls_name: string | null;
  }>;

  for (const row of rows) {
    const target = path.join(UPLOADS_DIR, path.basename(row.stored_path));
    if (!fs.existsSync(target) && row.stored_path.startsWith('seed_')) {
      const pdfBuf = generateAgreementPdfBuffer({
        title: row.title,
        referenceCode: row.reference_code,
        portName: 'Todos los Puertos de México',
        terminalName: row.cls_name ?? 'Acuerdo CLS',
        operatorName: 'ISS Marine Services Mexico',
        cargoService: row.cargo_service,
        effectiveDate: row.effective_date,
        expiryDate: row.expiry_date ?? 'Vigente',
        clauses: [
          'Acuerdo oficial de Agenciamiento y Husbandry disponible para descarga publica.',
        ],
      });
      fs.writeFileSync(target, pdfBuf);
      db.prepare('UPDATE agreements SET file_size = ? WHERE id = ?').run(pdfBuf.length, row.id);
    }
  }
}
