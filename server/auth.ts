import crypto from 'crypto';
import type { Request } from 'express';
import fs from 'fs';
import path from 'path';
import { db } from './db.ts';

const PRIMARY_ADMIN_EMAIL = 'dskoobar@gmail.com';
const USERNAME_PATTERN = /^[a-z0-9._-]{3,40}$/;
const TOKEN_PREFIX = 'iss1.';
const SESSION_TTL_SECONDS = 7 * 24 * 60 * 60; // 7 days

// Session signing secret: uses env var if set, otherwise a fresh cryptographically strong in-memory key
const SESSION_SECRET =
  (process.env.SESSION_SECRET && process.env.SESSION_SECRET.trim().length >= 16
    ? process.env.SESSION_SECRET.trim()
    : null) || crypto.randomBytes(32).toString('hex');

function loadFirebaseProjectId(): string {
  if (process.env.VITE_FIREBASE_PROJECT_ID?.trim()) {
    return process.env.VITE_FIREBASE_PROJECT_ID.trim();
  }
  try {
    const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    const raw = fs.readFileSync(cfgPath, 'utf8');
    const parsed = JSON.parse(raw) as { projectId?: string };
    return String(parsed.projectId || '').trim();
  } catch {
    return '';
  }
}

const FIREBASE_PROJECT_ID = loadFirebaseProjectId();

export type AppUserRole = 'user' | 'admin';

export interface AppUserPublic {
  id: string;
  username: string;
  displayName: string;
  role: AppUserRole;
  office: string;
  notes: string;
  active: boolean;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  lastLoginAt: string | null;
}

export interface AuthenticatedActor {
  kind: 'custom' | 'firebase';
  id: string;
  username: string;
  email: string | null;
  displayName: string;
  role: AppUserRole;
  office: string;
  isPrimaryAdmin: boolean;
}

export function normalizeUsername(raw: unknown): string {
  return String(raw ?? '')
    .trim()
    .toLowerCase();
}

export function isValidUsername(username: string): boolean {
  return USERNAME_PATTERN.test(username);
}

export function validatePasswordStrength(password: string): string | null {
  if (typeof password !== 'string' || password.length < 6) {
    return 'La contraseña debe tener al menos 6 caracteres.';
  }
  if (password.length > 128) {
    return 'La contraseña no puede exceder 128 caracteres.';
  }
  return null;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = String(storedHash || '').split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

export function mapAppUserRow(row: Record<string, unknown>): AppUserPublic {
  return {
    id: String(row.id),
    username: String(row.username),
    displayName: String(row.display_name),
    role: row.role === 'admin' ? 'admin' : 'user',
    office: String(row.office ?? ''),
    notes: String(row.notes ?? ''),
    active: Boolean(row.active),
    createdBy: String(row.created_by ?? ''),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
    lastLoginAt: row.last_login_at ? String(row.last_login_at) : null,
  };
}

interface CustomTokenPayload {
  sub: string;
  usr: string;
  ver: number;
  iat: number;
  exp: number;
}

export function signCustomSessionToken(user: {
  id: string;
  username: string;
  tokenVersion: number;
}): string {
  const nowSec = Math.floor(Date.now() / 1000);
  const payload: CustomTokenPayload = {
    sub: user.id,
    usr: user.username,
    ver: user.tokenVersion,
    iat: nowSec,
    exp: nowSec + SESSION_TTL_SECONDS,
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sigB64 = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payloadB64)
    .digest('base64url');
  return `${TOKEN_PREFIX}${payloadB64}.${sigB64}`;
}

export function verifyCustomSessionToken(token: string): AuthenticatedActor | null {
  if (!token.startsWith(TOKEN_PREFIX)) return null;
  const raw = token.slice(TOKEN_PREFIX.length);
  const dotIdx = raw.indexOf('.');
  if (dotIdx <= 0) return null;
  const payloadB64 = raw.slice(0, dotIdx);
  const sigB64 = raw.slice(dotIdx + 1);
  if (!payloadB64 || !sigB64) return null;

  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payloadB64)
    .digest('base64url');

  const sigBuf = Buffer.from(sigB64, 'utf8');
  const expBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  let payload: CustomTokenPayload;
  try {
    payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as CustomTokenPayload;
  } catch {
    return null;
  }

  const nowSec = Math.floor(Date.now() / 1000);
  if (!payload.sub || typeof payload.exp !== 'number' || payload.exp <= nowSec) {
    return null;
  }

  const row = db
    .prepare('SELECT * FROM app_users WHERE id = ?')
    .get(payload.sub) as Record<string, unknown> | undefined;

  if (!row) return null;
  if (!row.active) return null;
  if (Number(row.token_version) !== Number(payload.ver)) return null;

  return {
    kind: 'custom',
    id: String(row.id),
    username: String(row.username),
    email: null,
    displayName: String(row.display_name),
    role: row.role === 'admin' ? 'admin' : 'user',
    office: String(row.office ?? ''),
    isPrimaryAdmin: false,
  };
}

// ---------------------------------------------------------------------------
// Firebase ID Token RS256 Verification (Zero IAM required — public Google certs)
// ---------------------------------------------------------------------------
const GOOGLE_SECURETOKEN_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

let cachedCerts: Record<string, string> = {};
let certsExpiresAtMs = 0;

async function getGoogleSecureTokenCerts(forceRefresh = false): Promise<Record<string, string>> {
  if (!forceRefresh && Object.keys(cachedCerts).length > 0 && Date.now() < certsExpiresAtMs) {
    return cachedCerts;
  }
  const res = await fetch(GOOGLE_SECURETOKEN_CERTS_URL);
  if (!res.ok) {
    throw new Error(`No se pudieron obtener certificados de Google (${res.status})`);
  }
  const cacheControl = res.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
  const maxAgeSec = maxAgeMatch ? Number(maxAgeMatch[1]) : 3600;
  const certs = (await res.json()) as Record<string, string>;
  cachedCerts = certs;
  certsExpiresAtMs = Date.now() + Math.max(60, maxAgeSec - 30) * 1000;
  return certs;
}

export async function verifyFirebaseIdToken(token: string): Promise<AuthenticatedActor | null> {
  if (!FIREBASE_PROJECT_ID) return null;
  const segments = token.split('.');
  if (segments.length !== 3) return null;
  const [headerB64, payloadB64, sigB64] = segments;

  let header: { alg?: string; kid?: string };
  let payload: {
    aud?: string;
    iss?: string;
    sub?: string;
    exp?: number;
    iat?: number;
    auth_time?: number;
    email?: string;
    email_verified?: boolean;
    name?: string;
  };
  try {
    header = JSON.parse(Buffer.from(headerB64, 'base64url').toString('utf8'));
    payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
  } catch {
    return null;
  }

  if (header.alg !== 'RS256' || !header.kid) return null;
  const nowSec = Math.floor(Date.now() / 1000);
  if (payload.aud !== FIREBASE_PROJECT_ID) return null;
  if (payload.iss !== `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`) return null;
  if (!payload.sub || typeof payload.sub !== 'string' || payload.sub.length > 128) return null;
  if (typeof payload.exp !== 'number' || payload.exp <= nowSec) return null;
  if (typeof payload.iat !== 'number' || payload.iat > nowSec + 300) return null;
  if (typeof payload.auth_time === 'number' && payload.auth_time > nowSec + 300) return null;
  if (!payload.email || payload.email_verified !== true) return null;

  let certs = await getGoogleSecureTokenCerts(false);
  let pem = certs[header.kid];
  if (!pem) {
    certs = await getGoogleSecureTokenCerts(true);
    pem = certs[header.kid];
  }
  if (!pem) return null;

  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${headerB64}.${payloadB64}`);
  verifier.end();

  const signatureValid = verifier.verify(pem, Buffer.from(sigB64, 'base64url'));
  if (!signatureValid) return null;

  const email = payload.email.trim().toLowerCase();
  const isPrimary = email === PRIMARY_ADMIN_EMAIL;

  let role: AppUserRole | null = isPrimary ? 'admin' : null;
  if (!isPrimary) {
    const mirror = db
      .prepare('SELECT role, active FROM google_role_mirror WHERE email = ?')
      .get(email) as { role?: string; active?: number } | undefined;
    if (mirror && mirror.active) {
      role = mirror.role === 'admin' ? 'admin' : 'user';
    }
  }

  if (!role) return null;

  return {
    kind: 'firebase',
    id: payload.sub,
    username: email.split('@')[0] || email,
    email,
    displayName: String(payload.name || email.split('@')[0] || 'Usuario'),
    role,
    office: '',
    isPrimaryAdmin: isPrimary,
  };
}

export function extractBearerToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (!authHeader || typeof authHeader !== 'string') return null;
  if (!authHeader.toLowerCase().startsWith('bearer ')) return null;
  const token = authHeader.slice(7).trim();
  return token || null;
}

export async function resolveRequestActor(req: Request): Promise<AuthenticatedActor | null> {
  const token = extractBearerToken(req);
  if (!token) return null;
  if (token.startsWith(TOKEN_PREFIX)) {
    return verifyCustomSessionToken(token);
  }
  try {
    return await verifyFirebaseIdToken(token);
  } catch (err) {
    console.warn('Firebase token verification error:', err instanceof Error ? err.message : err);
    return null;
  }
}

// ---------------------------------------------------------------------------
// Login Brute-Force Rate Limiter (per IP + username)
// ---------------------------------------------------------------------------
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_MAX_ATTEMPTS = 15;
const failedLoginAttempts = new Map<string, { count: number; resetAt: number }>();

function rateLimitKey(ip: string, username: string): string {
  return `${ip || 'unknown'}::${username || '*'}`;
}

export function isLoginRateLimited(ip: string, username: string): boolean {
  const now = Date.now();
  const key = rateLimitKey(ip, username);
  const entry = failedLoginAttempts.get(key);
  if (!entry) return false;
  if (now >= entry.resetAt) {
    failedLoginAttempts.delete(key);
    return false;
  }
  return entry.count >= LOGIN_MAX_ATTEMPTS;
}

export function recordFailedLogin(ip: string, username: string): void {
  const now = Date.now();
  const key = rateLimitKey(ip, username);
  const entry = failedLoginAttempts.get(key);
  if (!entry || now >= entry.resetAt) {
    failedLoginAttempts.set(key, { count: 1, resetAt: now + LOGIN_WINDOW_MS });
  } else {
    entry.count += 1;
  }
  // Prevent unbounded memory growth
  if (failedLoginAttempts.size > 2000) {
    for (const [k, v] of failedLoginAttempts.entries()) {
      if (now >= v.resetAt) failedLoginAttempts.delete(k);
    }
  }
}

export function clearFailedLogins(ip: string, username: string): void {
  failedLoginAttempts.delete(rateLimitKey(ip, username));
}
