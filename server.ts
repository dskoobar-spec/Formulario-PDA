import 'dotenv/config';
import crypto from 'crypto';
import express, { type Request, type Response } from 'express';
import fs from 'fs';
import multer from 'multer';
import path from 'path';
import {
  clearFailedLogins,
  hashPassword,
  isLoginRateLimited,
  isValidUsername,
  mapAppUserRow,
  normalizeUsername,
  recordFailedLogin,
  resolveRequestActor,
  signCustomSessionToken,
  validatePasswordStrength,
  verifyPassword,
} from './server/auth.ts';
import {
  db,
  importPortTariffCsvIntoDb,
  initializeDatabase,
  MEDIA_DIR,
  slugifyId,
  UPLOADS_DIR,
} from './server/db.ts';
import {
  buildGoogleAppsScriptBridgeCode,
  pullGoogleSheetIntoPortal,
  pushPortalToGoogleSheet,
} from './server/sheetsSync.ts';
import {
  inferFormulaFromUnit,
  MAX_AGREEMENT_FILE_BYTES,
  resolveDefaultOpticMeta,
  validateAgreementUpload,
  validateSurchargeInput,
  validateTariffInput,
} from './src/lib/tariffLogic.ts';
import { CARGO_SERVICES } from './src/lib/types.ts';

initializeDatabase();

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '5mb' }));

// Health check endpoint for Render, Railway, Cloud Run, Fly.io, and Docker
app.get('/api/health', (_req: Request, res: Response) => {
  res.json({ ok: true, status: 'healthy', timestamp: new Date().toISOString() });
});

// ==============================================================================
// Authentication & Admin-Provisioned Username/Password Accounts
// ==============================================================================
app.post('/api/auth/login', (req: Request, res: Response) => {
  const ip = String(req.ip || req.socket.remoteAddress || 'unknown');
  const username = normalizeUsername(req.body?.username);
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  if (!username || !password) {
    res.status(400).json({ error: 'Ingresa tu usuario y contraseña.' });
    return;
  }

  if (isLoginRateLimited(ip, username)) {
    res.status(429).json({
      error: 'Demasiados intentos fallidos. Espera 15 minutos e intenta nuevamente.',
    });
    return;
  }

  const row = db
    .prepare('SELECT * FROM app_users WHERE username = ?')
    .get(username) as Record<string, unknown> | undefined;

  if (!row || !verifyPassword(password, String(row.password_hash || ''))) {
    recordFailedLogin(ip, username);
    res.status(401).json({ error: 'Usuario o contraseña incorrectos.' });
    return;
  }

  if (!row.active) {
    res.status(403).json({
      error: 'Tu cuenta se encuentra suspendida. Contacta al Administrador.',
    });
    return;
  }

  clearFailedLogins(ip, username);
  const now = new Date().toISOString();
  db.prepare('UPDATE app_users SET last_login_at = ? WHERE id = ?').run(now, String(row.id));

  const token = signCustomSessionToken({
    id: String(row.id),
    username: String(row.username),
    tokenVersion: Number(row.token_version || 1),
  });

  const user = mapAppUserRow({ ...row, last_login_at: now });
  res.json({ token, user });
});

app.get('/api/auth/me', async (req: Request, res: Response) => {
  const actor = await resolveRequestActor(req);
  if (!actor) {
    res.status(401).json({ error: 'Sesión inválida o expirada.' });
    return;
  }
  res.json({ actor });
});

app.post('/api/auth/logout', async (req: Request, res: Response) => {
  const actor = await resolveRequestActor(req);
  if (actor && actor.kind === 'custom') {
    db.prepare(
      'UPDATE app_users SET token_version = token_version + 1, updated_at = ? WHERE id = ?'
    ).run(new Date().toISOString(), actor.id);
  }
  res.json({ ok: true });
});

app.get('/api/sheets-export', async (req: Request, res: Response) => {
  const spreadsheetId = String(req.query.id ?? '').trim();
  if (!/^[a-zA-Z0-9_-]{10,120}$/.test(spreadsheetId)) {
    res.status(400).json({
      error: 'ID de Google Sheets inválido. Pega el enlace completo de tu hoja de cálculo.',
    });
    return;
  }

  const exportUrl = `https://docs.google.com/spreadsheets/d/${encodeURIComponent(spreadsheetId)}/export?format=xlsx`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);

  try {
    const upstream = await fetch(exportUrl, {
      method: 'GET',
      redirect: 'follow',
      signal: controller.signal,
      headers: { 'User-Agent': 'ISS-PDA-SheetsSync/1.0' },
    });
    const contentType = (upstream.headers.get('content-type') || '').toLowerCase();
    if (!upstream.ok || contentType.includes('text/html')) {
      res.status(403).json({
        error:
          'Esta hoja de Google Sheets es privada. En Google Sheets haz clic en "Compartir" → "Cualquier persona con el enlace (Lector)" y vuelve a intentar, o inicia sesión con Google.',
      });
      return;
    }
    const arrayBuffer = await upstream.arrayBuffer();
    if (arrayBuffer.byteLength === 0 || arrayBuffer.byteLength > 15 * 1024 * 1024) {
      res.status(413).json({ error: 'El archivo de Google Sheets excede el tamaño máximo permitido (15 MB).' });
      return;
    }
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader('Cache-Control', 'no-store');
    res.send(Buffer.from(arrayBuffer));
  } catch {
    res.status(502).json({
      error:
        'No se pudo descargar la hoja desde Google Sheets. Verifica que el enlace sea válido y compartido para lectura.',
    });
  } finally {
    clearTimeout(timeout);
  }
});

app.get('/api/auth/users', async (req: Request, res: Response) => {
  const actor = await resolveRequestActor(req);
  if (!actor || actor.role !== 'admin') {
    res.status(403).json({ error: 'Solo el Administrador puede consultar usuarios.' });
    return;
  }
  const rows = db
    .prepare('SELECT * FROM app_users ORDER BY username ASC')
    .all() as Array<Record<string, unknown>>;
  res.json({ users: rows.map(mapAppUserRow) });
});

app.post('/api/auth/users', async (req: Request, res: Response) => {
  const actor = await resolveRequestActor(req);
  if (!actor || actor.role !== 'admin') {
    res.status(403).json({ error: 'Solo el Administrador puede crear usuarios.' });
    return;
  }

  const b = req.body ?? {};
  const username = normalizeUsername(b.username);
  if (!isValidUsername(username)) {
    res.status(400).json({
      error:
        'El usuario debe tener entre 3 y 40 caracteres (solo letras minúsculas, números, punto, guion o guion bajo).',
    });
    return;
  }

  const password = typeof b.password === 'string' ? b.password : '';
  const pwError = validatePasswordStrength(password);
  if (pwError) {
    res.status(400).json({ error: pwError });
    return;
  }

  const displayName = String(b.displayName ?? '').trim().slice(0, 120);
  if (!displayName) {
    res.status(400).json({ error: 'Ingresa el nombre completo del usuario.' });
    return;
  }

  const role = b.role === 'admin' ? 'admin' : 'user';
  const office = String(b.office ?? '').trim().slice(0, 120);
  const notes = String(b.notes ?? '').trim().slice(0, 300);
  const active = b.active === false ? 0 : 1;

  const existing = db.prepare('SELECT id FROM app_users WHERE username = ?').get(username);
  if (existing) {
    res.status(409).json({
      error: `El usuario "${username}" ya existe. Elige otro nombre de usuario o edita el existente.`,
    });
    return;
  }

  const id = `usr_${crypto.randomBytes(6).toString('hex')}`;
  const now = new Date().toISOString();
  const passwordHash = hashPassword(password);
  const createdBy = actor.email || actor.username || actor.displayName;

  db.prepare(`
    INSERT INTO app_users (
      id, username, display_name, role, office, notes,
      password_hash, active, token_version, created_by, created_at, updated_at, last_login_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, NULL)
  `).run(id, username, displayName, role, office, notes, passwordHash, active, createdBy, now, now);

  const created = db.prepare('SELECT * FROM app_users WHERE id = ?').get(id) as Record<
    string,
    unknown
  >;
  res.status(201).json({ user: mapAppUserRow(created) });
});

app.patch('/api/auth/users/:id', async (req: Request, res: Response) => {
  const actor = await resolveRequestActor(req);
  if (!actor || actor.role !== 'admin') {
    res.status(403).json({ error: 'Solo el Administrador puede modificar usuarios.' });
    return;
  }

  const existing = db
    .prepare('SELECT * FROM app_users WHERE id = ?')
    .get(req.params.id) as Record<string, unknown> | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Usuario no encontrado.' });
    return;
  }

  const b = req.body ?? {};
  const nextDisplayName =
    b.displayName !== undefined
      ? String(b.displayName).trim().slice(0, 120)
      : String(existing.display_name);
  if (!nextDisplayName) {
    res.status(400).json({ error: 'El nombre del usuario no puede quedar vacío.' });
    return;
  }

  const nextRole =
    b.role !== undefined ? (b.role === 'admin' ? 'admin' : 'user') : String(existing.role);
  const nextOffice =
    b.office !== undefined ? String(b.office).trim().slice(0, 120) : String(existing.office ?? '');
  const nextNotes =
    b.notes !== undefined ? String(b.notes).trim().slice(0, 300) : String(existing.notes ?? '');
  const nextActive = b.active !== undefined ? (b.active ? 1 : 0) : Number(existing.active);

  // Prevent an admin logged in via custom account from locking themselves out
  if (actor.kind === 'custom' && actor.id === String(existing.id)) {
    if (!nextActive || nextRole !== 'admin') {
      res.status(400).json({
        error: 'No puedes suspender o quitar el rol de Administrador a tu propia cuenta activa.',
      });
      return;
    }
  }

  let nextPasswordHash = String(existing.password_hash);
  let bumpTokenVersion = false;

  if (b.password !== undefined && String(b.password).length > 0) {
    const pwError = validatePasswordStrength(String(b.password));
    if (pwError) {
      res.status(400).json({ error: pwError });
      return;
    }
    nextPasswordHash = hashPassword(String(b.password));
    bumpTokenVersion = true;
  }

  if (nextActive === 0 || nextRole !== String(existing.role)) {
    bumpTokenVersion = true;
  }

  const nextTokenVersion = Number(existing.token_version || 1) + (bumpTokenVersion ? 1 : 0);
  const now = new Date().toISOString();

  db.prepare(`
    UPDATE app_users
    SET display_name = ?, role = ?, office = ?, notes = ?,
        password_hash = ?, active = ?, token_version = ?, updated_at = ?
    WHERE id = ?
  `).run(
    nextDisplayName,
    nextRole,
    nextOffice,
    nextNotes,
    nextPasswordHash,
    nextActive,
    nextTokenVersion,
    now,
    req.params.id
  );

  const updated = db
    .prepare('SELECT * FROM app_users WHERE id = ?')
    .get(req.params.id) as Record<string, unknown>;
  res.json({ user: mapAppUserRow(updated) });
});

app.delete('/api/auth/users/:id', async (req: Request, res: Response) => {
  const actor = await resolveRequestActor(req);
  if (!actor || actor.role !== 'admin') {
    res.status(403).json({ error: 'Solo el Administrador puede eliminar usuarios.' });
    return;
  }

  if (actor.kind === 'custom' && actor.id === req.params.id) {
    res.status(400).json({ error: 'No puedes eliminar la cuenta con la que iniciaste sesión.' });
    return;
  }

  const info = db.prepare('DELETE FROM app_users WHERE id = ?').run(req.params.id);
  if (info.changes === 0) {
    res.status(404).json({ error: 'Usuario no encontrado.' });
    return;
  }
  res.json({ deleted: true });
});

app.post('/api/auth/google-roles/sync', async (req: Request, res: Response) => {
  const actor = await resolveRequestActor(req);
  if (!actor || actor.role !== 'admin') {
    res.status(403).json({ error: 'Solo el Administrador puede sincronizar roles de Google.' });
    return;
  }
  const items = Array.isArray(req.body?.users) ? req.body.users : [];
  const now = new Date().toISOString();
  const upsert = db.prepare(`
    INSERT INTO google_role_mirror (email, role, active, updated_at)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(email) DO UPDATE SET role = excluded.role, active = excluded.active, updated_at = excluded.updated_at
  `);
  const tx = db.transaction(() => {
    for (const item of items.slice(0, 500)) {
      const email = String(item?.email ?? '').trim().toLowerCase();
      if (!email || !email.includes('@')) continue;
      const role = item?.role === 'admin' ? 'admin' : 'user';
      const active = item?.active === false ? 0 : 1;
      upsert.run(email, role, active, now);
    }
  });
  tx();
  res.json({ ok: true, count: items.length });
});

// Serve uploaded custom Admin media images (hero photos / logos)
app.use('/api/media', express.static(MEDIA_DIR));

const ALLOWED_AGREEMENT_EXTS = new Set(['.pdf', '.docx', '.xlsx', '.png', '.jpg', '.jpeg']);
const ALLOWED_MEDIA_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.svg']);

const agreementUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => {
      fs.mkdirSync(UPLOADS_DIR, { recursive: true });
      cb(null, UPLOADS_DIR);
    },
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase();
      cb(null, `agr_${Date.now()}_${crypto.randomBytes(6).toString('hex')}${ALLOWED_AGREEMENT_EXTS.has(ext) ? ext : '.bin'}`);
    },
  }),
  limits: { fileSize: MAX_AGREEMENT_FILE_BYTES },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (!ALLOWED_AGREEMENT_EXTS.has(ext)) {
      cb(new Error('Formato no permitido. Use PDF, DOCX, XLSX, PNG o JPG.'));
      return;
    }
    cb(null, true);
  },
});

const mediaUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => {
      fs.mkdirSync(MEDIA_DIR, { recursive: true });
      cb(null, MEDIA_DIR);
    },
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase();
      cb(null, `media_${Date.now()}_${crypto.randomBytes(5).toString('hex')}${ALLOWED_MEDIA_EXTS.has(ext) ? ext : '.png'}`);
    },
  }),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (!ALLOWED_MEDIA_EXTS.has(ext)) {
      cb(new Error('Solo se permiten imágenes PNG, JPG, WEBP o SVG.'));
      return;
    }
    cb(null, true);
  },
});

// Auto-push helper when a Google Sheets Bridge URL is configured
async function triggerAutoSheetPushIfConfigured(): Promise<void> {
  const row = db
    .prepare('SELECT sheets_bridge_url FROM portal_settings WHERE id = 1')
    .get() as { sheets_bridge_url: string } | undefined;
  if (row?.sheets_bridge_url && row.sheets_bridge_url.trim()) {
    try {
      await pushPortalToGoogleSheet(row.sheets_bridge_url.trim());
    } catch (err) {
      console.warn('Auto-push to Google Sheets failed:', err instanceof Error ? err.message : err);
    }
  }
}

function mapPort(r: Record<string, unknown>) {
  return {
    id: r.id,
    code: r.code,
    name: r.name,
    state: r.state,
    coast: r.coast,
    authority: r.authority,
    updatedAt: r.updated_at,
  };
}

function mapTerminal(r: Record<string, unknown>) {
  return {
    id: r.id,
    portId: r.port_id,
    code: r.code,
    name: r.name,
    operator: r.operator,
    specialty: r.specialty,
    berths: r.berths,
    maxDraftM: r.max_draft_m,
    notes: r.notes,
    updatedAt: r.updated_at,
  };
}

function mapSubterminal(r: Record<string, unknown>) {
  return {
    id: r.id,
    portId: r.port_id,
    terminalId: r.terminal_id,
    code: r.code,
    name: r.name,
    berthPosition: r.berth_position,
    notes: r.notes,
    updatedAt: r.updated_at,
  };
}

function mapClsClient(r: Record<string, unknown>) {
  return {
    id: r.id,
    code: r.code,
    name: r.name,
    category: r.category,
    contactEmail: r.contact_email,
    billingCurrency: r.billing_currency,
    isDirect: Boolean(r.is_direct),
    notes: r.notes,
    updatedAt: r.updated_at,
  };
}

function mapTariff(r: Record<string, unknown>) {
  return {
    id: r.id,
    portId: r.port_id ?? null,
    portName: r.port_name ?? null,
    portCode: r.port_code ?? null,
    terminalId: r.terminal_id ?? null,
    terminalName: r.terminal_name ?? null,
    terminalOperator: r.terminal_operator ?? null,
    subterminalId: r.subterminal_id ?? null,
    subterminalName: r.subterminal_name ?? null,
    clsClientId: r.cls_client_id ?? null,
    clsClientName: r.cls_client_name ?? null,
    tariffCategory: r.tariff_category,
    chapter: r.chapter,
    code: String(r.code ?? ''),
    optic: String(r.optic ?? ''),
    description: String(r.description ?? ''),
    conceptEs: r.concept_es,
    conceptEn: r.concept_en,
    cargoService: r.cargo_service,
    unitBase: r.unit_base,
    formulaExpr: r.formula_expr,
    conditionNote: r.condition_note,
    currency: r.currency,
    rateAmount: r.rate_amount !== null && r.rate_amount !== undefined ? Number(r.rate_amount) : null,
    effectiveDate: r.effective_date,
    validUntil: r.valid_until ?? null,
    operatorRef: r.operator_ref,
    isPublic: Boolean(r.is_public),
    updatedAt: r.updated_at,
  };
}

function mapSurcharge(r: Record<string, unknown>) {
  return {
    id: r.id,
    portId: r.port_id ?? null,
    portName: r.port_name ?? null,
    terminalId: r.terminal_id ?? null,
    terminalName: r.terminal_name ?? null,
    clsClientId: r.cls_client_id ?? null,
    clsClientName: r.cls_client_name ?? null,
    cargoService: r.cargo_service,
    nameEs: r.name_es,
    nameEn: r.name_en,
    surchargeType: r.surcharge_type,
    value: Number(r.value),
    currency: r.currency,
    triggerCondition: r.trigger_condition,
    appliesTo: r.applies_to,
    updatedAt: r.updated_at,
  };
}

function mapAgreement(r: Record<string, unknown>) {
  return {
    id: r.id,
    clsClientId: r.cls_client_id ?? null,
    clsClientName: r.cls_client_name ?? null,
    portId: r.port_id ?? null,
    portName: r.port_name ?? null,
    terminalId: r.terminal_id ?? null,
    terminalName: r.terminal_name ?? null,
    tariffId: r.tariff_id ?? null,
    cargoService: r.cargo_service,
    title: r.title,
    referenceCode: r.reference_code,
    effectiveDate: r.effective_date,
    expiryDate: r.expiry_date ?? null,
    fileName: r.file_name,
    mimeType: r.mime_type,
    fileSize: Number(r.file_size),
    isPublic: Boolean(r.is_public),
    uploadedBy: r.uploaded_by,
    uploadedAt: r.uploaded_at,
  };
}

function getSettings() {
  const r = db.prepare('SELECT * FROM portal_settings WHERE id = 1').get() as Record<string, unknown>;
  return {
    brandName: String(r.brand_name),
    eyebrowText: String(r.eyebrow_text),
    heroTitle: String(r.hero_title),
    heroHighlight: String(r.hero_highlight),
    heroSubtitle: String(r.hero_subtitle),
    heroImageUrl: String(r.hero_image_url),
    logoImageUrl: String(r.logo_image_url),
    logoOpacity: Number(r.logo_opacity),
    defaultRoe: Number(r.default_roe),
    footerText: String(r.footer_text),
    sheetsBridgeUrl: String(r.sheets_bridge_url ?? ''),
    sheetsSpreadsheetUrl: String(r.sheets_spreadsheet_url ?? ''),
    lastSyncAt: r.last_sync_at ? String(r.last_sync_at) : null,
  };
}

function getSummary() {
  return {
    totalPorts: (db.prepare("SELECT COUNT(*) as c FROM ports WHERE id != 'general'").get() as { c: number }).c,
    totalTerminals: (db.prepare('SELECT COUNT(*) as c FROM terminals').get() as { c: number }).c,
    totalSubterminals: (db.prepare('SELECT COUNT(*) as c FROM subterminals').get() as { c: number }).c,
    totalPortTariffs: (db.prepare("SELECT COUNT(*) as c FROM tariffs WHERE tariff_category = 'port'").get() as { c: number }).c,
    totalClsClients: (db.prepare('SELECT COUNT(*) as c FROM cls_clients WHERE is_direct = 0').get() as { c: number }).c,
    totalClsTariffs: (db.prepare("SELECT COUNT(*) as c FROM tariffs WHERE tariff_category = 'cls'").get() as { c: number }).c,
    totalSurcharges: (db.prepare('SELECT COUNT(*) as c FROM surcharges').get() as { c: number }).c,
    publicAgreements: (db.prepare('SELECT COUNT(*) as c FROM agreements WHERE is_public = 1').get() as { c: number }).c,
  };
}

// 1. Bootstrap
app.get('/api/bootstrap', (_req: Request, res: Response) => {
  const ports = db
    .prepare("SELECT * FROM ports ORDER BY CASE WHEN id = 'general' THEN 1 ELSE 0 END, name ASC")
    .all()
    .map((r) => mapPort(r as Record<string, unknown>));
  const terminals = db
    .prepare('SELECT * FROM terminals ORDER BY name ASC')
    .all()
    .map((r) => mapTerminal(r as Record<string, unknown>));
  const subterminals = db
    .prepare('SELECT * FROM subterminals ORDER BY name ASC')
    .all()
    .map((r) => mapSubterminal(r as Record<string, unknown>));
  const clsClients = db
    .prepare('SELECT * FROM cls_clients ORDER BY is_direct DESC, name ASC')
    .all()
    .map((r) => mapClsClient(r as Record<string, unknown>));

  res.json({
    ports,
    terminals,
    subterminals,
    clsClients,
    cargoServices: [...CARGO_SERVICES],
    settings: getSettings(),
    summary: getSummary(),
  });
});

// 2. Ports, Terminals, Subterminals CRUD (Admin)
app.post('/api/ports', async (req: Request, res: Response) => {
  const b = req.body ?? {};
  const name = String(b.name ?? '').trim();
  const code = String(b.code ?? '').trim().toUpperCase();
  if (!name || !code) {
    res.status(400).json({ error: 'Nombre y código UN/LOCODE del puerto son obligatorios.' });
    return;
  }
  const id = slugifyId('', name);
  const exists = db.prepare('SELECT id FROM ports WHERE id = ? OR code = ?').get(id, code);
  if (exists) {
    res.status(409).json({ error: 'Ya existe un puerto con ese nombre o código.' });
    return;
  }
  const now = new Date().toISOString();
  db.prepare(
    'INSERT INTO ports (id, code, name, state, coast, authority, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
  ).run(
    id,
    code,
    name,
    String(b.state ?? 'México').trim(),
    String(b.coast ?? 'Golfo de México').trim(),
    String(b.authority ?? `ASIPONA ${name}`).trim(),
    now
  );
  const created = db.prepare('SELECT * FROM ports WHERE id = ?').get(id) as Record<string, unknown>;
  void triggerAutoSheetPushIfConfigured();
  res.status(201).json({ port: mapPort(created), summary: getSummary() });
});

app.delete('/api/ports/:id', (req: Request, res: Response) => {
  if (req.params.id === 'general') {
    res.status(400).json({ error: 'No se puede eliminar la categoría Federal Nacional.' });
    return;
  }
  const info = db.prepare('DELETE FROM ports WHERE id = ?').run(req.params.id);
  if (info.changes === 0) {
    res.status(404).json({ error: 'Puerto no encontrado.' });
    return;
  }
  void triggerAutoSheetPushIfConfigured();
  res.json({ deleted: true, summary: getSummary() });
});

app.post('/api/terminals', (req: Request, res: Response) => {
  const b = req.body ?? {};
  const portId = String(b.portId ?? '').trim();
  const code = String(b.code ?? '').trim().toUpperCase();
  const name = String(b.name ?? '').trim();
  const operator = String(b.operator ?? name).trim();
  if (!portId || !code || !name) {
    res.status(400).json({ error: 'Puerto, código y nombre de la terminal son obligatorios.' });
    return;
  }
  const id = `term_${crypto.randomBytes(5).toString('hex')}`;
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO terminals (id, port_id, code, name, operator, specialty, berths, max_draft_m, notes, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    portId,
    code,
    name,
    operator,
    String(b.specialty ?? 'Multipropósito').trim(),
    Number(b.berths) > 0 ? Math.round(Number(b.berths)) : 1,
    Number(b.maxDraftM) > 0 ? Number(b.maxDraftM) : 12,
    String(b.notes ?? '').trim(),
    now
  );
  const created = db.prepare('SELECT * FROM terminals WHERE id = ?').get(id) as Record<string, unknown>;
  void triggerAutoSheetPushIfConfigured();
  res.status(201).json({ terminal: mapTerminal(created), summary: getSummary() });
});

app.delete('/api/terminals/:id', (req: Request, res: Response) => {
  const info = db.prepare('DELETE FROM terminals WHERE id = ?').run(req.params.id);
  if (info.changes === 0) {
    res.status(404).json({ error: 'Terminal no encontrada.' });
    return;
  }
  void triggerAutoSheetPushIfConfigured();
  res.json({ deleted: true, summary: getSummary() });
});

app.post('/api/subterminals', (req: Request, res: Response) => {
  const b = req.body ?? {};
  const portId = String(b.portId ?? '').trim();
  const terminalId = String(b.terminalId ?? '').trim();
  const code = String(b.code ?? '').trim().toUpperCase();
  const name = String(b.name ?? '').trim();
  if (!portId || !terminalId || !code || !name) {
    res.status(400).json({ error: 'Puerto, terminal, código y nombre de la subterminal son obligatorios.' });
    return;
  }
  const id = `sub_${crypto.randomBytes(5).toString('hex')}`;
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO subterminals (id, port_id, terminal_id, code, name, berth_position, notes, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    portId,
    terminalId,
    code,
    name,
    String(b.berthPosition ?? '').trim(),
    String(b.notes ?? '').trim(),
    now
  );
  const created = db.prepare('SELECT * FROM subterminals WHERE id = ?').get(id) as Record<string, unknown>;
  void triggerAutoSheetPushIfConfigured();
  res.status(201).json({ subterminal: mapSubterminal(created), summary: getSummary() });
});

app.delete('/api/subterminals/:id', (req: Request, res: Response) => {
  const info = db.prepare('DELETE FROM subterminals WHERE id = ?').run(req.params.id);
  if (info.changes === 0) {
    res.status(404).json({ error: 'Subterminal no encontrada.' });
    return;
  }
  void triggerAutoSheetPushIfConfigured();
  res.json({ deleted: true, summary: getSummary() });
});

// 3. CLS Clients CRUD (Port-Independent Agency & Husbandry Clients)
app.post('/api/cls-clients', (req: Request, res: Response) => {
  const b = req.body ?? {};
  const name = String(b.name ?? '').trim();
  const code = String(b.code ?? '').trim().toUpperCase();
  if (!name || !code) {
    res.status(400).json({ error: 'Código y nombre del CLS son obligatorios.' });
    return;
  }
  const id = slugifyId('cls', code);
  const exists = db.prepare('SELECT id FROM cls_clients WHERE id = ? OR code = ?').get(id, code);
  if (exists) {
    res.status(409).json({ error: 'Ya existe un cliente CLS con ese código.' });
    return;
  }
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO cls_clients (id, code, name, category, contact_email, billing_currency, is_direct, notes, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?)`
  ).run(
    id,
    code,
    name,
    String(b.category ?? 'Naviera / CLS').trim(),
    String(b.contactEmail ?? '').trim(),
    b.billingCurrency === 'MXN' ? 'MXN' : 'USD',
    String(b.notes ?? '').trim(),
    now
  );
  const created = db.prepare('SELECT * FROM cls_clients WHERE id = ?').get(id) as Record<string, unknown>;
  void triggerAutoSheetPushIfConfigured();
  res.status(201).json({ clsClient: mapClsClient(created), summary: getSummary() });
});

app.delete('/api/cls-clients/:id', (req: Request, res: Response) => {
  if (req.params.id === 'cls-direct') {
    res.status(400).json({ error: 'No se puede eliminar la tarifa base de Atención Directa.' });
    return;
  }
  const info = db.prepare('DELETE FROM cls_clients WHERE id = ?').run(req.params.id);
  if (info.changes === 0) {
    res.status(404).json({ error: 'Cliente CLS no encontrado.' });
    return;
  }
  void triggerAutoSheetPushIfConfigured();
  res.json({ deleted: true, summary: getSummary() });
});

// 4. Tariffs CRUD (Port Disbursements + Port-Independent CLS Agency & Husbandry)
const TARIFF_SELECT = `
  SELECT t.*, p.name AS port_name, p.code AS port_code,
         term.name AS terminal_name, term.operator AS terminal_operator,
         sub.name AS subterminal_name,
         c.name AS cls_client_name
  FROM tariffs t
  LEFT JOIN ports p ON p.id = t.port_id
  LEFT JOIN terminals term ON term.id = t.terminal_id
  LEFT JOIN subterminals sub ON sub.id = t.subterminal_id
  LEFT JOIN cls_clients c ON c.id = t.cls_client_id
`;

app.get('/api/tariffs', (req: Request, res: Response) => {
  const includePrivate = req.query.includePrivate === 'true';
  const where = includePrivate ? '' : 'WHERE t.is_public = 1';
  const rows = db
    .prepare(`${TARIFF_SELECT} ${where} ORDER BY t.tariff_category ASC, p.name ASC, t.chapter ASC, t.concept_es ASC`)
    .all() as Array<Record<string, unknown>>;
  res.json({ tariffs: rows.map(mapTariff) });
});

app.post('/api/tariffs', (req: Request, res: Response) => {
  const b = req.body ?? {};
  const tariffCategory: 'port' | 'cls' = b.tariffCategory === 'cls' ? 'cls' : 'port';
  const rawRate = b.rateAmount === '' || b.rateAmount === null || b.rateAmount === undefined ? null : Number(b.rateAmount);
  const unitBase = String(b.unitBase ?? '').trim();
  const input = {
    portId: b.portId ? String(b.portId).trim() : null,
    terminalId: b.terminalId ? String(b.terminalId).trim() : null,
    subterminalId: b.subterminalId ? String(b.subterminalId).trim() : null,
    clsClientId: tariffCategory === 'cls' ? String(b.clsClientId ?? '').trim() : null,
    tariffCategory,
    chapter: String(b.chapter ?? '').trim(),
    code: String(b.code ?? '').trim(),
    optic: String(b.optic ?? '').trim(),
    description: String(b.description ?? '').trim(),
    conceptEs: String(b.conceptEs ?? '').trim(),
    conceptEn: String(b.conceptEn ?? '').trim() || String(b.conceptEs ?? '').trim(),
    cargoService: String(b.cargoService ?? (tariffCategory === 'cls' ? 'Agenciamiento (Agency Fee)' : 'Gastos Portuarios / Navegación')).trim(),
    unitBase,
    formulaExpr: String(b.formulaExpr ?? '').trim() || inferFormulaFromUnit(unitBase),
    conditionNote: String(b.conditionNote ?? '').trim(),
    currency: b.currency === 'MXN' ? ('MXN' as const) : ('USD' as const),
    rateAmount: rawRate,
    effectiveDate: String(b.effectiveDate ?? new Date().toISOString().slice(0, 10)).trim(),
    validUntil: b.validUntil ? String(b.validUntil).trim() : null,
    operatorRef: String(b.operatorRef ?? '').trim(),
    isPublic: b.isPublic !== false,
  };

  const errors = validateTariffInput(input);
  if (errors.length > 0) {
    res.status(400).json({ error: errors.join(' ') });
    return;
  }

  const id = `tar_${crypto.randomBytes(6).toString('hex')}`;
  const now = new Date().toISOString();

  db.prepare(`
    INSERT INTO tariffs (
      id, port_id, terminal_id, subterminal_id, cls_client_id, tariff_category,
      chapter, code, optic, description, concept_es, concept_en, cargo_service, unit_base, formula_expr,
      condition_note, currency, rate_amount, effective_date, valid_until,
      operator_ref, is_public, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    input.portId,
    input.terminalId,
    input.subterminalId,
    input.clsClientId,
    input.tariffCategory,
    input.chapter,
    input.code,
    input.optic,
    input.description,
    input.conceptEs,
    input.conceptEn,
    input.cargoService,
    input.unitBase,
    input.formulaExpr,
    input.conditionNote,
    input.currency,
    input.rateAmount,
    input.effectiveDate,
    input.validUntil,
    input.operatorRef,
    input.isPublic ? 1 : 0,
    now
  );

  const created = db.prepare(`${TARIFF_SELECT} WHERE t.id = ?`).get(id) as Record<string, unknown>;
  void triggerAutoSheetPushIfConfigured();
  res.status(201).json({ tariff: mapTariff(created), summary: getSummary() });
});

app.put('/api/tariffs/:id', (req: Request, res: Response) => {
  const { id } = req.params;
  const existing = db.prepare('SELECT id FROM tariffs WHERE id = ?').get(id);
  if (!existing) {
    res.status(404).json({ error: 'Tarifa no encontrada.' });
    return;
  }

  const b = req.body ?? {};
  const tariffCategory: 'port' | 'cls' = b.tariffCategory === 'cls' ? 'cls' : 'port';
  const rawRate = b.rateAmount === '' || b.rateAmount === null || b.rateAmount === undefined ? null : Number(b.rateAmount);
  const unitBase = String(b.unitBase ?? '').trim();
  const input = {
    portId: b.portId ? String(b.portId).trim() : null,
    terminalId: b.terminalId ? String(b.terminalId).trim() : null,
    subterminalId: b.subterminalId ? String(b.subterminalId).trim() : null,
    clsClientId: tariffCategory === 'cls' ? String(b.clsClientId ?? '').trim() : null,
    tariffCategory,
    chapter: String(b.chapter ?? '').trim(),
    code: String(b.code ?? '').trim(),
    optic: String(b.optic ?? '').trim(),
    description: String(b.description ?? '').trim(),
    conceptEs: String(b.conceptEs ?? '').trim(),
    conceptEn: String(b.conceptEn ?? '').trim() || String(b.conceptEs ?? '').trim(),
    cargoService: String(b.cargoService ?? '').trim() || 'Gastos Portuarios / Navegación',
    unitBase,
    formulaExpr: String(b.formulaExpr ?? '').trim() || inferFormulaFromUnit(unitBase),
    conditionNote: String(b.conditionNote ?? '').trim(),
    currency: b.currency === 'MXN' ? ('MXN' as const) : ('USD' as const),
    rateAmount: rawRate,
    effectiveDate: String(b.effectiveDate ?? '2026-01-01').trim(),
    validUntil: b.validUntil ? String(b.validUntil).trim() : null,
    operatorRef: String(b.operatorRef ?? '').trim(),
    isPublic: b.isPublic !== false,
  };

  const errors = validateTariffInput(input);
  if (errors.length > 0) {
    res.status(400).json({ error: errors.join(' ') });
    return;
  }

  const now = new Date().toISOString();
  db.prepare(`
    UPDATE tariffs
    SET port_id = ?, terminal_id = ?, subterminal_id = ?, cls_client_id = ?,
        tariff_category = ?, chapter = ?, code = ?, optic = ?, description = ?,
        concept_es = ?, concept_en = ?,
        cargo_service = ?, unit_base = ?, formula_expr = ?, condition_note = ?,
        currency = ?, rate_amount = ?, effective_date = ?, valid_until = ?,
        operator_ref = ?, is_public = ?, updated_at = ?
    WHERE id = ?
  `).run(
    input.portId,
    input.terminalId,
    input.subterminalId,
    input.clsClientId,
    input.tariffCategory,
    input.chapter,
    input.code,
    input.optic,
    input.description,
    input.conceptEs,
    input.conceptEn,
    input.cargoService,
    input.unitBase,
    input.formulaExpr,
    input.conditionNote,
    input.currency,
    input.rateAmount,
    input.effectiveDate,
    input.validUntil,
    input.operatorRef,
    input.isPublic ? 1 : 0,
    now,
    id
  );

  const updated = db.prepare(`${TARIFF_SELECT} WHERE t.id = ?`).get(id) as Record<string, unknown>;
  void triggerAutoSheetPushIfConfigured();
  res.json({ tariff: mapTariff(updated), summary: getSummary() });
});

app.delete('/api/tariffs/:id', (req: Request, res: Response) => {
  const info = db.prepare('DELETE FROM tariffs WHERE id = ?').run(req.params.id);
  if (info.changes === 0) {
    res.status(404).json({ error: 'Tarifa no encontrada.' });
    return;
  }
  void triggerAutoSheetPushIfConfigured();
  res.json({ deleted: true, summary: getSummary() });
});

// 5. Surcharges
app.get('/api/surcharges', (_req: Request, res: Response) => {
  const rows = db
    .prepare(
      `SELECT s.*, p.name AS port_name, term.name AS terminal_name, c.name AS cls_client_name
       FROM surcharges s
       LEFT JOIN ports p ON p.id = s.port_id
       LEFT JOIN terminals term ON term.id = s.terminal_id
       LEFT JOIN cls_clients c ON c.id = s.cls_client_id
       ORDER BY s.name_es ASC`
    )
    .all() as Array<Record<string, unknown>>;
  res.json({ surcharges: rows.map(mapSurcharge) });
});

app.post('/api/surcharges', (req: Request, res: Response) => {
  const b = req.body ?? {};
  const input = {
    portId: b.portId ? String(b.portId).trim() : null,
    terminalId: b.terminalId ? String(b.terminalId).trim() : null,
    clsClientId: b.clsClientId ? String(b.clsClientId).trim() : null,
    cargoService: String(b.cargoService ?? 'Gastos Portuarios / Navegación').trim(),
    nameEs: String(b.nameEs ?? '').trim(),
    nameEn: String(b.nameEn ?? '').trim() || String(b.nameEs ?? '').trim(),
    surchargeType: b.surchargeType === 'fixed' ? ('fixed' as const) : ('percentage' as const),
    value: Number(b.value),
    currency: b.currency === 'MXN' ? ('MXN' as const) : ('USD' as const),
    triggerCondition: String(b.triggerCondition ?? '').trim(),
    appliesTo: b.appliesTo === 'port' || b.appliesTo === 'both' ? b.appliesTo : ('cls' as const),
  };
  const errs = validateSurchargeInput(input);
  if (errs.length > 0) {
    res.status(400).json({ error: errs.join(' ') });
    return;
  }
  const id = `sur_${crypto.randomBytes(5).toString('hex')}`;
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO surcharges (
      id, port_id, terminal_id, cls_client_id, cargo_service, name_es, name_en,
      surcharge_type, value, currency, trigger_condition, applies_to, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    input.portId,
    input.terminalId,
    input.clsClientId,
    input.cargoService,
    input.nameEs,
    input.nameEn,
    input.surchargeType,
    input.value,
    input.currency,
    input.triggerCondition,
    input.appliesTo,
    now
  );
  const created = db
    .prepare(
      `SELECT s.*, p.name AS port_name, term.name AS terminal_name, c.name AS cls_client_name
       FROM surcharges s
       LEFT JOIN ports p ON p.id = s.port_id
       LEFT JOIN terminals term ON term.id = s.terminal_id
       LEFT JOIN cls_clients c ON c.id = s.cls_client_id
       WHERE s.id = ?`
    )
    .get(id) as Record<string, unknown>;
  void triggerAutoSheetPushIfConfigured();
  res.status(201).json({ surcharge: mapSurcharge(created), summary: getSummary() });
});

app.delete('/api/surcharges/:id', (req: Request, res: Response) => {
  const info = db.prepare('DELETE FROM surcharges WHERE id = ?').run(req.params.id);
  if (info.changes === 0) {
    res.status(404).json({ error: 'Recargo no encontrado.' });
    return;
  }
  void triggerAutoSheetPushIfConfigured();
  res.json({ deleted: true, summary: getSummary() });
});

// 6. CLS Agreements (Port-Independent Agency & Husbandry Contracts)
app.get('/api/agreements', (req: Request, res: Response) => {
  const publicOnly = req.query.publicOnly === 'true';
  const where = publicOnly ? 'WHERE a.is_public = 1' : '';
  const rows = db
    .prepare(
      `SELECT a.*, c.name AS cls_client_name, p.name AS port_name, term.name AS terminal_name
       FROM agreements a
       LEFT JOIN cls_clients c ON c.id = a.cls_client_id
       LEFT JOIN ports p ON p.id = a.port_id
       LEFT JOIN terminals term ON term.id = a.terminal_id
       ${where}
       ORDER BY a.uploaded_at DESC`
    )
    .all() as Array<Record<string, unknown>>;
  res.json({ agreements: rows.map(mapAgreement) });
});

app.post('/api/agreements/upload', (req: Request, res: Response) => {
  agreementUpload.single('file')(req, res, (err: unknown) => {
    if (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Error al procesar archivo.' });
      return;
    }
    const file = req.file;
    const b = req.body ?? {};
    const title = String(b.title ?? '').trim();
    const clsClientId = String(b.clsClientId ?? '').trim();
    const portId = b.portId ? String(b.portId).trim() : null;
    const cargoService = String(b.cargoService ?? 'Agenciamiento (Agency Fee)').trim();
    const referenceCode = String(b.referenceCode ?? '').trim() || `CLS-AGR-${Date.now().toString().slice(-6)}`;
    const effectiveDate = String(b.effectiveDate ?? new Date().toISOString().slice(0, 10)).trim();
    const expiryDate = b.expiryDate ? String(b.expiryDate).trim() : null;
    const isPublic = b.isPublic !== 'false' && b.isPublic !== false;

    const errs = validateAgreementUpload({
      title,
      clsClientId,
      fileName: file?.originalname,
      fileSize: file?.size,
    });
    if (errs.length > 0 || !file) {
      if (file?.path && fs.existsSync(file.path)) fs.unlinkSync(file.path);
      res.status(400).json({ error: errs.join(' ') || 'Adjunte un documento válido.' });
      return;
    }

    const id = `agr_${crypto.randomBytes(6).toString('hex')}`;
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO agreements (
        id, cls_client_id, port_id, terminal_id, tariff_id, cargo_service, title, reference_code,
        effective_date, expiry_date, file_name, stored_path, mime_type, file_size,
        is_public, uploaded_by, uploaded_at
      ) VALUES (?, ?, ?, NULL, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ISS Operaciones México', ?)
    `).run(
      id,
      clsClientId,
      portId,
      cargoService,
      title,
      referenceCode,
      effectiveDate,
      expiryDate,
      file.originalname,
      path.basename(file.filename),
      file.mimetype || 'application/pdf',
      file.size,
      isPublic ? 1 : 0,
      now
    );

    const created = db
      .prepare(
        `SELECT a.*, c.name AS cls_client_name, p.name AS port_name, term.name AS terminal_name
         FROM agreements a
         LEFT JOIN cls_clients c ON c.id = a.cls_client_id
         LEFT JOIN ports p ON p.id = a.port_id
         LEFT JOIN terminals term ON term.id = a.terminal_id
         WHERE a.id = ?`
      )
      .get(id) as Record<string, unknown>;

    res.status(201).json({ agreement: mapAgreement(created), summary: getSummary() });
  });
});

app.patch('/api/agreements/:id', (req: Request, res: Response) => {
  const isPublic = req.body?.isPublic ? 1 : 0;
  const info = db.prepare('UPDATE agreements SET is_public = ? WHERE id = ?').run(isPublic, req.params.id);
  if (info.changes === 0) {
    res.status(404).json({ error: 'Acuerdo no encontrado.' });
    return;
  }
  const updated = db
    .prepare(
      `SELECT a.*, c.name AS cls_client_name, p.name AS port_name, term.name AS terminal_name
       FROM agreements a
       LEFT JOIN cls_clients c ON c.id = a.cls_client_id
       LEFT JOIN ports p ON p.id = a.port_id
       LEFT JOIN terminals term ON term.id = a.terminal_id
       WHERE a.id = ?`
    )
    .get(req.params.id) as Record<string, unknown>;
  res.json({ agreement: mapAgreement(updated), summary: getSummary() });
});

function serveAgreementFile(req: Request, res: Response, disposition: 'attachment' | 'inline') {
  const row = db
    .prepare('SELECT file_name, stored_path, mime_type FROM agreements WHERE id = ?')
    .get(req.params.id) as { file_name: string; stored_path: string; mime_type: string } | undefined;
  if (!row) {
    res.status(404).json({ error: 'Acuerdo no encontrado.' });
    return;
  }
  const fullPath = path.resolve(UPLOADS_DIR, path.basename(row.stored_path));
  if (!fullPath.startsWith(UPLOADS_DIR) || !fs.existsSync(fullPath)) {
    res.status(404).json({ error: 'Archivo no disponible.' });
    return;
  }
  const safeName = row.file_name.replace(/["\r\n]/g, '_');
  res.setHeader('Content-Type', row.mime_type || 'application/octet-stream');
  res.setHeader('Content-Disposition', `${disposition}; filename="${safeName}"`);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  fs.createReadStream(fullPath).pipe(res);
}

app.get('/api/agreements/:id/download', (req, res) => serveAgreementFile(req, res, 'attachment'));
app.get('/api/agreements/:id/preview', (req, res) => serveAgreementFile(req, res, 'inline'));

app.delete('/api/agreements/:id', (req: Request, res: Response) => {
  const row = db.prepare('SELECT stored_path FROM agreements WHERE id = ?').get(req.params.id) as
    | { stored_path: string }
    | undefined;
  if (!row) {
    res.status(404).json({ error: 'Acuerdo no encontrado.' });
    return;
  }
  db.prepare('DELETE FROM agreements WHERE id = ?').run(req.params.id);
  const fullPath = path.resolve(UPLOADS_DIR, path.basename(row.stored_path));
  if (fullPath.startsWith(UPLOADS_DIR) && fs.existsSync(fullPath)) fs.unlinkSync(fullPath);
  res.json({ deleted: true, summary: getSummary() });
});

// 7. Portal Settings & Branding Media Upload (Admin Studio)
app.put('/api/settings', (req: Request, res: Response) => {
  const b = req.body ?? {};
  const cur = getSettings();
  db.prepare(`
    UPDATE portal_settings
    SET brand_name = ?, eyebrow_text = ?, hero_title = ?, hero_highlight = ?,
        hero_subtitle = ?, hero_image_url = ?, logo_image_url = ?, logo_opacity = ?,
        default_roe = ?, footer_text = ?, sheets_bridge_url = ?, sheets_spreadsheet_url = ?
    WHERE id = 1
  `).run(
    String(b.brandName ?? cur.brandName).trim() || cur.brandName,
    String(b.eyebrowText ?? cur.eyebrowText).trim(),
    String(b.heroTitle ?? cur.heroTitle).trim() || cur.heroTitle,
    String(b.heroHighlight ?? cur.heroHighlight).trim(),
    String(b.heroSubtitle ?? cur.heroSubtitle).trim(),
    String(b.heroImageUrl ?? cur.heroImageUrl).trim() || cur.heroImageUrl,
    String(b.logoImageUrl ?? cur.logoImageUrl).trim() || cur.logoImageUrl,
    Number.isFinite(Number(b.logoOpacity)) ? Math.min(Math.max(Number(b.logoOpacity), 0.1), 1) : cur.logoOpacity,
    Number.isFinite(Number(b.defaultRoe)) && Number(b.defaultRoe) > 0 ? Number(b.defaultRoe) : cur.defaultRoe,
    String(b.footerText ?? cur.footerText).trim(),
    String(b.sheetsBridgeUrl ?? cur.sheetsBridgeUrl).trim(),
    String(b.sheetsSpreadsheetUrl ?? cur.sheetsSpreadsheetUrl).trim()
  );
  res.json({ settings: getSettings() });
});

app.post('/api/settings/upload-media', (req: Request, res: Response) => {
  mediaUpload.single('file')(req, res, (err: unknown) => {
    if (err || !req.file) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Seleccione una imagen válida.' });
      return;
    }
    const target = req.body?.target === 'logo' ? 'logo_image_url' : 'hero_image_url';
    const url = `/api/media/${path.basename(req.file.filename)}`;
    db.prepare(`UPDATE portal_settings SET ${target} = ? WHERE id = 1`).run(url);
    res.status(201).json({ url, settings: getSettings() });
  });
});

// 8. CSV Bulk Import & Bidirectional Google Sheets Sync
app.post('/api/import/csv', (req: Request, res: Response) => {
  const csvText = String(req.body?.csvText ?? '');
  if (!csvText.trim()) {
    res.status(400).json({ error: 'Pegue o seleccione un archivo CSV válido.' });
    return;
  }
  const result = importPortTariffCsvIntoDb(csvText);
  void triggerAutoSheetPushIfConfigured();
  res.json({ ...result, summary: getSummary() });
});

app.get('/api/sheets/script', (_req: Request, res: Response) => {
  res.json({ script: buildGoogleAppsScriptBridgeCode() });
});

app.post('/api/sheets/push', async (req: Request, res: Response) => {
  try {
    const bridgeUrl = String(req.body?.bridgeUrl ?? getSettings().sheetsBridgeUrl).trim();
    if (req.body?.bridgeUrl) {
      db.prepare('UPDATE portal_settings SET sheets_bridge_url = ? WHERE id = 1').run(bridgeUrl);
    }
    const result = await pushPortalToGoogleSheet(bridgeUrl);
    res.json({ ...result, settings: getSettings() });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Error al enviar a Google Sheets.' });
  }
});

app.post('/api/sheets/pull', async (req: Request, res: Response) => {
  try {
    const bridgeUrl = String(req.body?.bridgeUrl ?? getSettings().sheetsBridgeUrl).trim();
    if (req.body?.bridgeUrl) {
      db.prepare('UPDATE portal_settings SET sheets_bridge_url = ? WHERE id = 1').run(bridgeUrl);
    }
    const result = await pullGoogleSheetIntoPortal(bridgeUrl);
    res.json({ ...result, settings: getSettings(), summary: getSummary() });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Error al sincronizar desde Google Sheets.' });
  }
});

// Live Google Sheets API v4 multi-tab import (reads user's real workbook tabs cleanly)
app.post('/api/sheets/import-live', (req: Request, res: Response) => {
  try {
    const b = req.body ?? {};
    const spreadsheetUrl = String(b.spreadsheetUrl ?? '').trim();
    const replaceExisting = Boolean(b.replaceExisting);
    const tabsInput = Array.isArray(b.tabs) ? b.tabs : [];

    if (tabsInput.length === 0) {
      res.status(400).json({ error: 'Seleccione al menos una pestaña con datos para importar.' });
      return;
    }

    const now = new Date().toISOString();
    const today = now.slice(0, 10);

    const findPortByName = db.prepare('SELECT id FROM ports WHERE LOWER(name) = LOWER(?) OR id = ?');
    const insertPort = db.prepare(
      'INSERT OR IGNORE INTO ports (id, code, name, state, coast, authority, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
    );
    const findTerminal = db.prepare(
      'SELECT id FROM terminals WHERE port_id = ? AND LOWER(name) = LOWER(?)'
    );
    const insertTerminal = db.prepare(
      `INSERT OR IGNORE INTO terminals (id, port_id, code, name, operator, specialty, berths, max_draft_m, notes, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    const findClsByNameOrId = db.prepare(
      'SELECT id FROM cls_clients WHERE LOWER(name) = LOWER(?) OR id = ?'
    );
    const findClsByCode = db.prepare('SELECT id FROM cls_clients WHERE LOWER(code) = LOWER(?)');
    const insertCls = db.prepare(
      `INSERT OR IGNORE INTO cls_clients (id, code, name, category, contact_email, billing_currency, is_direct, notes, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?)`
    );
    const insertTariff = db.prepare(`
      INSERT INTO tariffs (
        id, port_id, terminal_id, subterminal_id, cls_client_id, tariff_category,
        chapter, code, optic, description, concept_es, concept_en, cargo_service, unit_base, formula_expr,
        condition_note, currency, rate_amount, effective_date, valid_until,
        operator_ref, is_public, updated_at
      ) VALUES (?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, 1, ?)
    `);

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

    const runImport = db.transaction(() => {
      if (replaceExisting) {
        const targets = new Set(tabsInput.map((t: { target?: string }) => String(t.target ?? '')));
        if (targets.has('port_tariffs')) {
          db.prepare("DELETE FROM tariffs WHERE tariff_category = 'port'").run();
        }
        if (targets.has('agency')) {
          db.prepare(
            `DELETE FROM tariffs
             WHERE tariff_category = 'cls' AND cls_client_id = 'cls-direct'
               AND (
                 LOWER(cargo_service) LIKE '%agenc%'
                 OR LOWER(chapter) LIKE '%agenc%'
                 OR LOWER(chapter) IN ('agency fee', 'husbandry fee', 'crew change fee')
               )
               AND LOWER(cargo_service) NOT LIKE '%crew change service%'
               AND LOWER(cargo_service) NOT LIKE '%husbandry service%'`
          ).run();
        }
        if (targets.has('husbandry')) {
          db.prepare(
            `DELETE FROM tariffs
             WHERE tariff_category = 'cls' AND cls_client_id = 'cls-direct'
               AND (
                 LOWER(cargo_service) LIKE '%husband%'
                 OR LOWER(cargo_service) LIKE '%hsuband%'
                 OR (LOWER(chapter) LIKE '%husband%' AND LOWER(cargo_service) NOT LIKE '%agenc%')
               )`
          ).run();
        }
        if (targets.has('crew_change')) {
          db.prepare(
            `DELETE FROM tariffs
             WHERE tariff_category = 'cls' AND cls_client_id = 'cls-direct'
               AND (
                 LOWER(cargo_service) LIKE '%crew%'
                 OR (LOWER(chapter) LIKE '%crew%' AND LOWER(cargo_service) NOT LIKE '%agenc%')
               )`
          ).run();
        }
        if (targets.has('cls_tariffs')) {
          db.prepare("DELETE FROM tariffs WHERE tariff_category = 'cls' AND cls_client_id != 'cls-direct'").run();
        }
      }

      for (const tab of tabsInput) {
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
            row.rateAmount !== null && row.rateAmount !== undefined && Number.isFinite(Number(row.rateAmount))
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
            const slug = slugifyId('', rawPort);
            const existingPort = findPortByName.get(rawPort, slug) as { id: string } | undefined;
            const resolvedPortId = existingPort ? existingPort.id : slug;
            const rawTerm = String(row.terminalName ?? '').trim();
            let resolvedTerminalId = 'all';
            let resolvedTerminalName = 'Todas';
            if (rawTerm && rawTerm.toLowerCase() !== 'todas' && rawTerm.toLowerCase() !== 'general') {
              const existingTerm = findTerminal.get(resolvedPortId, rawTerm) as { id: string } | undefined;
              resolvedTerminalId = existingTerm ? existingTerm.id : slugifyId(`term-${resolvedPortId}`, rawTerm);
              resolvedTerminalName = rawTerm;
            }
            const prodNorm = conceptEs.trim().toUpperCase().replace(/\s+/g, ' ');
            const purpose = String(row.chapter ?? 'ALL').trim().toUpperCase() || 'ALL';
            const vesselType = String(row.description ?? 'ALL').trim() || 'ALL';
            const opsRateUnit = unitBase || 'MT/HR';
            const quantityUnit = optic || (opsRateUnit.toUpperCase().includes('CBM') ? 'CBM' : 'MT');
            db.prepare(`
              INSERT INTO pda_ops_rates (
                id, port_id, port_name, terminal_id, terminal_name, product, product_norm,
                vessel_type, purpose, ops_rate, ops_rate_unit, quantity_unit, notes, updated_at
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
              ON CONFLICT(port_id, terminal_id, product_norm, purpose) DO UPDATE SET
                port_name = excluded.port_name,
                terminal_name = excluded.terminal_name,
                product = excluded.product,
                vessel_type = excluded.vessel_type,
                ops_rate = excluded.ops_rate,
                ops_rate_unit = excluded.ops_rate_unit,
                quantity_unit = excluded.quantity_unit,
                notes = excluded.notes,
                updated_at = excluded.updated_at
            `).run(
              `opr_${crypto.randomBytes(5).toString('hex')}`,
              resolvedPortId,
              rawPort,
              resolvedTerminalId,
              resolvedTerminalName,
              conceptEs,
              prodNorm,
              vesselType,
              purpose,
              rateAmount,
              opsRateUnit,
              quantityUnit,
              conditionNote,
              now
            );
            counts.productRates++;
            continue;
          }

          if (target === 'port_tariffs') {
            let rawPort = String(row.portName ?? '').trim() || 'General (Federal)';
            if (rawPort.toLowerCase() === 'progreso, yuc.') {
              rawPort = 'Progreso';
            }
            const isGeneral =
              rawPort.toLowerCase().includes('general') ||
              rawPort.toLowerCase().includes('federal') ||
              rawPort.toLowerCase().includes('todos');
            let portId = 'general';

            if (!isGeneral) {
              const slug = slugifyId('', rawPort);
              const existingPort = findPortByName.get(rawPort, slug) as { id: string } | undefined;
              if (existingPort) {
                portId = existingPort.id;
              } else {
                portId = slug;
                const unCode = `MX${rawPort.replace(/[^A-Za-z]/g, '').slice(0, 3).toUpperCase().padEnd(3, 'X')}`;
                const info = insertPort.run(
                  portId,
                  unCode,
                  rawPort,
                  'México',
                  'Golfo / Pacífico',
                  `ASIPONA ${rawPort}`,
                  now
                );
                if (info.changes > 0) counts.portsCreated++;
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
              const existingTerm = findTerminal.get(portId, rawTerm) as { id: string } | undefined;
              if (existingTerm) {
                terminalId = existingTerm.id;
              } else {
                terminalId = slugifyId(`term-${portId}`, rawTerm);
                const tCode = rawTerm.replace(/[^A-Za-z0-9]/g, '').slice(0, 8).toUpperCase() || 'TERM';
                const info = insertTerminal.run(
                  terminalId,
                  portId,
                  tCode,
                  rawTerm,
                  rawTerm,
                  'Operación Portuaria',
                  2,
                  12,
                  `Importado desde hoja ${tabTitle}`,
                  now
                );
                if (info.changes > 0) counts.terminalsCreated++;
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

            insertTariff.run(
              `tar_${crypto.randomBytes(6).toString('hex')}`,
              portId,
              terminalId,
              null,
              'port',
              chapter,
              code || defaultOptic.code,
              optic || defaultOptic.optic,
              description || defaultOptic.description,
              conceptEs,
              conceptEn,
              'Gastos Portuarios / Navegación',
              unitBase,
              formulaExpr,
              conditionNote,
              currency,
              rateAmount,
              today,
              operatorRef,
              now
            );
            counts.portTariffs++;
          } else {
            // Service or CLS tariff
            let clsClientId = 'cls-direct';
            const rawClsName = String(row.clsName ?? row.clsClientName ?? '').trim();
            const resolveOrCreateClsClientSql = (clientName: string): string => {
              const targetId = slugifyId('cls', clientName);
              const existingCls = findClsByNameOrId.get(clientName, targetId) as { id: string } | undefined;
              if (existingCls) return existingCls.id;
              const baseCode =
                clientName
                  .normalize('NFD')
                  .replace(/[\u0300-\u036f]/g, '')
                  .replace(/[^A-Za-z0-9]/g, '')
                  .slice(0, 10)
                  .toUpperCase() || 'CLS';
              let clsCode = baseCode;
              let suffix = 2;
              while (findClsByCode.get(clsCode)) {
                clsCode = `${baseCode.slice(0, 8)}${suffix}`;
                suffix++;
              }
              const info = insertCls.run(
                targetId,
                clsCode,
                clientName,
                'Cliente CLS (Google Sheets)',
                '',
                currency,
                `Importado desde pestaña ${tabTitle}`,
                now
              );
              if (info.changes > 0) counts.clsClientsCreated++;
              return targetId;
            };
            if (target === 'cls_tariffs' && rawClsName && !rawClsName.toLowerCase().includes('direct')) {
              clsClientId = resolveOrCreateClsClientSql(rawClsName);
            } else if (target === 'cls_tariffs' && !rawClsName) {
              // If tab title itself is a CLS client name (not generic "Tarifas CLS"), create CLS client from tab title
              const normTitle = tabTitle.toLowerCase();
              if (
                !normTitle.includes('tarif') &&
                !normTitle.includes('cls') &&
                !normTitle.includes('hoja') &&
                !normTitle.includes('sheet')
              ) {
                clsClientId = resolveOrCreateClsClientSql(tabTitle);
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
              } else if (hay.includes('husband') || hay.includes('hsuband') || hay.includes('ctm') || hay.includes('spares')) {
                cargoService = 'Husbandry Services';
              } else {
                cargoService = 'Agenciamiento (Agency Fee)';
              }
              counts.clsTariffs++;
            }

            insertTariff.run(
              `tar_${crypto.randomBytes(6).toString('hex')}`,
              null,
              null,
              clsClientId,
              'cls',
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
              today,
              operatorRef,
              now
            );
          }
        }
      }

      if (
        replaceExisting &&
        tabsInput.some((t: { target?: string }) => String(t.target ?? '') === 'cls_tariffs')
      ) {
        db.prepare(
          `DELETE FROM cls_clients
           WHERE is_direct = 0
             AND id != 'cls-direct'
             AND id NOT IN (SELECT DISTINCT cls_client_id FROM tariffs WHERE cls_client_id IS NOT NULL)
             AND id NOT IN (SELECT DISTINCT cls_client_id FROM agreements WHERE cls_client_id IS NOT NULL)`
        ).run();
      }

      if (spreadsheetUrl) {
        db.prepare(
          'UPDATE portal_settings SET sheets_spreadsheet_url = ?, last_sync_at = ? WHERE id = 1'
        ).run(spreadsheetUrl, now);
      } else {
        db.prepare('UPDATE portal_settings SET last_sync_at = ? WHERE id = 1').run(now);
      }
    });

    runImport();
    res.json({
      ok: true,
      counts,
      settings: getSettings(),
      summary: getSummary(),
    });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Error al importar las pestañas de Google Sheets.',
    });
  }
});

// 9. PDA Workspace Configuration (Admin customizable) & Saved PDA Records
app.get('/api/pda/config', (_req: Request, res: Response) => {
  const row = db.prepare('SELECT config_json, updated_at FROM pda_config WHERE id = 1').get() as
    | { config_json: string; updated_at: string }
    | undefined;
  if (!row) {
    res.json({ config: null });
    return;
  }
  try {
    const parsed = JSON.parse(row.config_json);
    res.json({ config: { ...parsed, updatedAt: row.updated_at } });
  } catch {
    res.json({ config: null });
  }
});

app.put('/api/pda/config', async (req: Request, res: Response) => {
  const actor = await resolveRequestActor(req);
  if (!actor || actor.role !== 'admin') {
    res.status(403).json({ error: 'Solo el Administrador puede guardar cambios estructurales de la PDA.' });
    return;
  }
  const config = req.body?.config;
  if (!config || typeof config !== 'object') {
    res.status(400).json({ error: 'Configuración PDA inválida.' });
    return;
  }
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO pda_config (id, config_json, updated_at)
    VALUES (1, ?, ?)
    ON CONFLICT(id) DO UPDATE SET config_json = excluded.config_json, updated_at = excluded.updated_at
  `).run(JSON.stringify(config), now);

  res.json({ config: { ...config, updatedAt: now } });
});

app.delete('/api/pda/config', async (req: Request, res: Response) => {
  const actor = await resolveRequestActor(req);
  if (!actor || actor.role !== 'admin') {
    res.status(403).json({ error: 'Solo el Administrador puede restablecer la plantilla PDA.' });
    return;
  }
  db.prepare('DELETE FROM pda_config WHERE id = 1').run();
  res.json({ reset: true });
});

app.put('/api/pda/drive-folder', async (req: Request, res: Response) => {
  const actor = await resolveRequestActor(req);
  if (!actor || actor.role !== 'admin') {
    res.status(403).json({ error: 'Solo el Administrador puede cambiar la carpeta destino en Drive.' });
    return;
  }
  const folderUrl = String(req.body?.folderUrl ?? '').trim();
  const folderName = String(req.body?.folderName ?? '').trim();
  const now = new Date().toISOString();

  const existing = db.prepare('SELECT config_json FROM pda_config WHERE id = 1').get() as
    | { config_json: string }
    | undefined;

  let merged: Record<string, unknown> = {};
  if (existing) {
    try {
      merged = JSON.parse(existing.config_json) as Record<string, unknown>;
    } catch {
      merged = {};
    }
  }
  merged.pdaDriveFolderUrl = folderUrl;
  merged.pdaDriveFolderName = folderName;

  db.prepare(`
    INSERT INTO pda_config (id, config_json, updated_at)
    VALUES (1, ?, ?)
    ON CONFLICT(id) DO UPDATE SET config_json = excluded.config_json, updated_at = excluded.updated_at
  `).run(JSON.stringify(merged), now);

  res.json({
    pdaDriveFolderUrl: folderUrl,
    pdaDriveFolderName: folderName,
    updatedAt: now,
  });
});

function mapPdaRecord(r: Record<string, unknown>) {
  let formData = {};
  let concepts = [];
  try {
    formData = JSON.parse(String(r.form_json ?? '{}'));
  } catch {
    formData = {};
  }
  try {
    concepts = JSON.parse(String(r.concepts_json ?? '[]'));
  } catch {
    concepts = [];
  }
  return {
    id: String(r.id),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
    filename: String(r.filename),
    portId: String(r.port_id),
    portName: String(r.port_name),
    vesselName: String(r.vessel_name),
    vesselType: String(r.vessel_type),
    purpose: String(r.purpose),
    product: String(r.product),
    principal: String(r.principal),
    totalUsd: Number(r.total_usd ?? 0),
    totalMxn: Number(r.total_mxn ?? 0),
    sheetUrl: r.sheet_url ? String(r.sheet_url) : null,
    drivePdfUrl: r.drive_pdf_url ? String(r.drive_pdf_url) : null,
    driveFolderId: r.drive_folder_id ? String(r.drive_folder_id) : null,
    formData,
    concepts,
  };
}

app.get('/api/pda/records', async (req: Request, res: Response) => {
  const actor = await resolveRequestActor(req);
  if (!actor) {
    res.status(401).json({ error: 'Inicia sesión para consultar el historial de PDAs.' });
    return;
  }
  const rows = db
    .prepare('SELECT * FROM pda_records ORDER BY created_at DESC LIMIT 300')
    .all() as Array<Record<string, unknown>>;
  res.json({ records: rows.map(mapPdaRecord) });
});

function normalizeOpsProduct(value: string): string {
  return value.trim().toUpperCase().replace(/\s+/g, ' ');
}

function mapPdaOpsRate(r: Record<string, unknown>) {
  return {
    id: String(r.id),
    portId: String(r.port_id),
    portName: String(r.port_name),
    terminalId: String(r.terminal_id || 'all'),
    terminalName: String(r.terminal_name || 'Todas'),
    product: String(r.product),
    vesselType: String(r.vessel_type || 'ALL'),
    purpose: String(r.purpose || 'ALL'),
    opsRate: Number(r.ops_rate ?? 0),
    opsRateUnit: String(r.ops_rate_unit || 'MT/HR'),
    quantityUnit: String(r.quantity_unit || 'MT'),
    notes: String(r.notes || ''),
    updatedAt: String(r.updated_at),
  };
}

function upsertPdaOpsRateInDb(input: {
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
}) {
  const product = String(input.product ?? '').trim();
  const productNorm = normalizeOpsProduct(product);
  const opsRate = Number(input.opsRate);
  if (!productNorm || !Number.isFinite(opsRate) || opsRate <= 0) return null;

  const portId = String(input.portId ?? '').trim() || 'coatzacoalcos';
  const portRow = db.prepare('SELECT name FROM ports WHERE id = ?').get(portId) as
    | { name: string }
    | undefined;
  const portName = String(input.portName ?? '').trim() || portRow?.name || portId;

  const terminalId = String(input.terminalId ?? '').trim() || 'all';
  let terminalName = String(input.terminalName ?? '').trim();
  if (!terminalName) {
    if (terminalId === 'all') {
      terminalName = 'Todas';
    } else {
      const termRow = db.prepare('SELECT name FROM terminals WHERE id = ?').get(terminalId) as
        | { name: string }
        | undefined;
      terminalName = termRow?.name || terminalId;
    }
  }

  const purpose = String(input.purpose ?? 'ALL').trim().toUpperCase() || 'ALL';
  const vesselType = String(input.vesselType ?? 'ALL').trim() || 'ALL';
  const opsRateUnit = String(input.opsRateUnit ?? 'MT/HR').trim() || 'MT/HR';
  const quantityUnit =
    String(input.quantityUnit ?? '').trim() ||
    (opsRateUnit.toUpperCase().includes('CBM') ? 'CBM' : 'MT');
  const notes = String(input.notes ?? '').trim();
  const now = new Date().toISOString();
  const id = `opr_${crypto.randomBytes(5).toString('hex')}`;

  db.prepare(`
    INSERT INTO pda_ops_rates (
      id, port_id, port_name, terminal_id, terminal_name, product, product_norm,
      vessel_type, purpose, ops_rate, ops_rate_unit, quantity_unit, notes, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(port_id, terminal_id, product_norm, purpose) DO UPDATE SET
      port_name = excluded.port_name,
      terminal_name = excluded.terminal_name,
      product = excluded.product,
      vessel_type = excluded.vessel_type,
      ops_rate = excluded.ops_rate,
      ops_rate_unit = excluded.ops_rate_unit,
      quantity_unit = excluded.quantity_unit,
      notes = CASE WHEN excluded.notes != '' THEN excluded.notes ELSE pda_ops_rates.notes END,
      updated_at = excluded.updated_at
  `).run(
    id,
    portId,
    portName,
    terminalId,
    terminalName,
    product,
    productNorm,
    vesselType,
    purpose,
    opsRate,
    opsRateUnit,
    quantityUnit,
    notes,
    now
  );

  const savedRow = db
    .prepare(
      'SELECT * FROM pda_ops_rates WHERE port_id = ? AND terminal_id = ? AND product_norm = ? AND purpose = ?'
    )
    .get(portId, terminalId, productNorm, purpose) as Record<string, unknown> | undefined;

  return savedRow ? mapPdaOpsRate(savedRow) : null;
}

app.post('/api/pda/records', async (req: Request, res: Response) => {
  const actor = await resolveRequestActor(req);
  if (!actor) {
    res.status(403).json({ error: 'Solo usuarios autorizados o administradores pueden guardar PDAs.' });
    return;
  }
  const b = req.body ?? {};
  const id = `pda_${crypto.randomBytes(6).toString('hex')}`;
  const now = new Date().toISOString();

  db.prepare(`
    INSERT INTO pda_records (
      id, created_at, updated_at, filename, port_id, port_name,
      vessel_name, vessel_type, purpose, product, principal,
      total_usd, total_mxn, sheet_url, drive_pdf_url, drive_folder_id, form_json, concepts_json
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    now,
    now,
    String(b.filename ?? 'PDA').trim(),
    String(b.portId ?? 'coatzacoalcos').trim(),
    String(b.portName ?? '').trim(),
    String(b.vesselName ?? 'TBN').trim(),
    String(b.vesselType ?? 'Tanker / Chemical').trim(),
    String(b.purpose ?? 'DISCHARGE').trim(),
    String(b.product ?? '').trim(),
    String(b.principal ?? '').trim(),
    Number(b.totalUsd) || 0,
    Number(b.totalMxn) || 0,
    b.sheetUrl ? String(b.sheetUrl).trim() : null,
    b.drivePdfUrl ? String(b.drivePdfUrl).trim() : null,
    b.driveFolderId ? String(b.driveFolderId).trim() : null,
    JSON.stringify(b.formData ?? {}),
    JSON.stringify(b.concepts ?? [])
  );

  // Automatically learn & persist Product x Port operational rate when saved by Admin
  const fd = (b.formData ?? {}) as Record<string, unknown>;
  const learnedOpsRate =
    actor.role === 'admin' && String(b.product ?? '').trim() && Number(fd.opsRate) > 0
      ? upsertPdaOpsRateInDb({
          portId: String(b.portId ?? fd.portId ?? 'coatzacoalcos').trim(),
          portName: String(b.portName ?? '').trim(),
          terminalId: String(fd.terminalId ?? 'all').trim() || 'all',
          product: String(b.product ?? '').trim(),
          vesselType: String(b.vesselType ?? fd.vesselType ?? 'ALL').trim(),
          purpose: String(b.purpose ?? fd.purpose ?? 'ALL').trim(),
          opsRate: Number(fd.opsRate),
          opsRateUnit: String(fd.opsRateUnit ?? 'MT/HR').trim(),
          quantityUnit: String(fd.quantityUnit ?? 'MT').trim(),
          notes: `Aprendido de PDA ${String(b.vesselName ?? 'TBN').trim()}`,
        })
      : null;

  const created = db.prepare('SELECT * FROM pda_records WHERE id = ?').get(id) as Record<string, unknown>;
  res.status(201).json({ record: mapPdaRecord(created), opsRate: learnedOpsRate });
});

app.patch('/api/pda/records/:id', async (req: Request, res: Response) => {
  const actor = await resolveRequestActor(req);
  if (!actor) {
    res.status(403).json({ error: 'Acceso denegado.' });
    return;
  }
  const existing = db.prepare('SELECT * FROM pda_records WHERE id = ?').get(req.params.id) as
    | Record<string, unknown>
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'PDA no encontrada.' });
    return;
  }
  const now = new Date().toISOString();
  const sheetUrl = req.body?.sheetUrl !== undefined ? req.body.sheetUrl : existing.sheet_url;
  const drivePdfUrl = req.body?.drivePdfUrl !== undefined ? req.body.drivePdfUrl : existing.drive_pdf_url;
  const driveFolderId = req.body?.driveFolderId !== undefined ? req.body.driveFolderId : existing.drive_folder_id;
  db.prepare(
    'UPDATE pda_records SET sheet_url = ?, drive_pdf_url = ?, drive_folder_id = ?, updated_at = ? WHERE id = ?'
  ).run(
    sheetUrl ? String(sheetUrl) : null,
    drivePdfUrl ? String(drivePdfUrl) : null,
    driveFolderId ? String(driveFolderId) : null,
    now,
    req.params.id
  );
  const updated = db.prepare('SELECT * FROM pda_records WHERE id = ?').get(req.params.id) as Record<string, unknown>;
  res.json({ record: mapPdaRecord(updated) });
});

app.delete('/api/pda/records/:id', async (req: Request, res: Response) => {
  const actor = await resolveRequestActor(req);
  if (!actor || actor.role !== 'admin') {
    res.status(403).json({ error: 'Solo el Administrador puede eliminar PDAs del historial.' });
    return;
  }
  const info = db.prepare('DELETE FROM pda_records WHERE id = ?').run(req.params.id);
  if (info.changes === 0) {
    res.status(404).json({ error: 'PDA no encontrada.' });
    return;
  }
  res.json({ deleted: true });
});

// 10. Product x Port Operational Rates (auto-calculates Port Stay & PDA costs)
app.get('/api/pda/ops-rates', (_req: Request, res: Response) => {
  const rows = db
    .prepare('SELECT * FROM pda_ops_rates ORDER BY updated_at DESC, port_name ASC, product ASC')
    .all() as Array<Record<string, unknown>>;
  res.json({ opsRates: rows.map(mapPdaOpsRate) });
});

app.put('/api/pda/ops-rates', async (req: Request, res: Response) => {
  const actor = await resolveRequestActor(req);
  if (!actor || actor.role !== 'admin') {
    res.status(403).json({ error: 'Solo el Administrador puede guardar o modificar rates de producto.' });
    return;
  }
  const b = req.body ?? {};
  const opsRate = Number(b.opsRate);
  if (!String(b.product ?? '').trim() || !String(b.portId ?? '').trim() || !Number.isFinite(opsRate) || opsRate <= 0) {
    res.status(400).json({ error: 'Indique Puerto, Producto y un Rate operativo mayor a 0.' });
    return;
  }
  const saved = upsertPdaOpsRateInDb({
    portId: String(b.portId),
    portName: b.portName ? String(b.portName) : undefined,
    terminalId: b.terminalId ? String(b.terminalId) : 'all',
    terminalName: b.terminalName ? String(b.terminalName) : undefined,
    product: String(b.product),
    vesselType: b.vesselType ? String(b.vesselType) : 'ALL',
    purpose: b.purpose ? String(b.purpose) : 'ALL',
    opsRate,
    opsRateUnit: b.opsRateUnit ? String(b.opsRateUnit) : 'MT/HR',
    quantityUnit: b.quantityUnit ? String(b.quantityUnit) : 'MT',
    notes: b.notes ? String(b.notes) : '',
  });
  if (!saved) {
    res.status(400).json({ error: 'No se pudo guardar el rate operativo.' });
    return;
  }
  res.json({ opsRate: saved });
});

app.delete('/api/pda/ops-rates/:id', async (req: Request, res: Response) => {
  const actor = await resolveRequestActor(req);
  if (!actor || actor.role !== 'admin') {
    res.status(403).json({ error: 'Solo el Administrador puede eliminar rates operativos.' });
    return;
  }
  const info = db.prepare('DELETE FROM pda_ops_rates WHERE id = ?').run(req.params.id);
  if (info.changes === 0) {
    res.status(404).json({ error: 'Rate no encontrado.' });
    return;
  }
  res.json({ deleted: true });
});

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (!fs.existsSync(path.join(distDir, 'index.html'))) {
      console.warn(
        'Warning: dist/index.html not found. Run "npm run build" before starting in production mode.'
      );
    }
    app.use(express.static(distDir, { maxAge: '7d' }));
    app.get('*', (req, res) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ error: 'API route not found.' });
        return;
      }
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const PORT = Number(process.env.PORT) || 3000;
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`ISS Port Tariff Black Label server running on http://localhost:${PORT}`);
  });
}

startServer();
