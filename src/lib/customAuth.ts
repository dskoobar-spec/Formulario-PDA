import { getCurrentFirebaseUser } from './googleAuth';

export type CustomUserRole = 'user' | 'admin';

export interface CustomUserAccount {
  id: string;
  username: string;
  displayName: string;
  role: CustomUserRole;
  office: string;
  notes: string;
  active: boolean;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  lastLoginAt: string | null;
}

const USERNAME_PATTERN = /^[a-z0-9._-]{3,40}$/;

// Strictly in-memory session storage (never persisted in localStorage or sessionStorage)
let currentCustomToken: string | null = null;
let currentCustomUser: CustomUserAccount | null = null;
const listeners = new Set<(user: CustomUserAccount | null) => void>();

function notifyListeners() {
  for (const listener of listeners) {
    listener(currentCustomUser);
  }
}

export function normalizeUsernameInput(raw: string): string {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '');
}

export function isValidUsernameInput(username: string): boolean {
  return USERNAME_PATTERN.test(normalizeUsernameInput(username));
}

export function generateSuggestedPassword(length = 10): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
  const bytes = new Uint8Array(length);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  let out = '';
  for (let i = 0; i < length; i += 1) {
    out += alphabet[bytes[i] % alphabet.length];
  }
  return out;
}

export function getCurrentCustomUser(): CustomUserAccount | null {
  return currentCustomUser;
}

export function getCustomSessionToken(): string | null {
  return currentCustomToken;
}

export function subscribeCustomAuthState(
  listener: (user: CustomUserAccount | null) => void
): () => void {
  listeners.add(listener);
  listener(currentCustomUser);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * Returns the active Authorization Bearer header for Express API calls:
 * 1) In-memory custom username/password session token if signed in via credentials
 * 2) Fresh Firebase ID Token if signed in via Google
 */
export async function getActiveAuthHeaders(
  extra?: Record<string, string>
): Promise<Record<string, string>> {
  const headers: Record<string, string> = { ...(extra || {}) };
  if (currentCustomToken) {
    headers.Authorization = `Bearer ${currentCustomToken}`;
    return headers;
  }
  const fbUser = getCurrentFirebaseUser();
  if (fbUser) {
    try {
      const idToken = await fbUser.getIdToken();
      if (idToken) {
        headers.Authorization = `Bearer ${idToken}`;
      }
    } catch {
      // Ignore if token refresh fails transiently
    }
  }
  return headers;
}

async function parseJsonOrThrow<T>(res: Response): Promise<T> {
  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  if (!contentType.includes('application/json')) {
    throw new Error(
      'El acceso con usuario y contraseña requiere el servidor de la aplicación activo.'
    );
  }
  const data = (await res.json().catch(() => ({}))) as { error?: string } & T;
  if (!res.ok) {
    throw new Error(data.error || `Error de autenticación (${res.status}).`);
  }
  return data;
}

export async function loginWithUsernamePassword(
  username: string,
  password: string
): Promise<CustomUserAccount> {
  const cleanUser = normalizeUsernameInput(username);
  if (!cleanUser || !password) {
    throw new Error('Ingresa tu usuario y contraseña.');
  }

  const res = await fetch('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: cleanUser, password }),
  });

  const data = await parseJsonOrThrow<{ token: string; user: CustomUserAccount }>(res);
  currentCustomToken = data.token;
  currentCustomUser = data.user;
  notifyListeners();
  return data.user;
}

export async function logoutCustomSession(): Promise<void> {
  const token = currentCustomToken;
  currentCustomToken = null;
  currentCustomUser = null;
  notifyListeners();

  if (token) {
    try {
      await fetch('/api/auth/logout', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
    } catch {
      // Best-effort server token revocation
    }
  }
}

export async function listCustomUsers(): Promise<CustomUserAccount[]> {
  const headers = await getActiveAuthHeaders();
  const res = await fetch('/api/auth/users', { headers });
  const data = await parseJsonOrThrow<{ users: CustomUserAccount[] }>(res);
  return data.users;
}

export async function createCustomUser(input: {
  username: string;
  password: string;
  displayName: string;
  role: CustomUserRole;
  office?: string;
  notes?: string;
}): Promise<CustomUserAccount> {
  const headers = await getActiveAuthHeaders({ 'Content-Type': 'application/json' });
  const res = await fetch('/api/auth/users', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      username: normalizeUsernameInput(input.username),
      password: input.password,
      displayName: input.displayName.trim(),
      role: input.role,
      office: (input.office || '').trim(),
      notes: (input.notes || '').trim(),
    }),
  });
  const data = await parseJsonOrThrow<{ user: CustomUserAccount }>(res);
  return data.user;
}

export async function updateCustomUser(
  id: string,
  patch: {
    displayName?: string;
    role?: CustomUserRole;
    office?: string;
    notes?: string;
    active?: boolean;
    password?: string;
  }
): Promise<CustomUserAccount> {
  const headers = await getActiveAuthHeaders({ 'Content-Type': 'application/json' });
  const res = await fetch(`/api/auth/users/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers,
    body: JSON.stringify(patch),
  });
  const data = await parseJsonOrThrow<{ user: CustomUserAccount }>(res);
  return data.user;
}

export async function deleteCustomUser(id: string): Promise<void> {
  const headers = await getActiveAuthHeaders();
  const res = await fetch(`/api/auth/users/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers,
  });
  await parseJsonOrThrow<{ deleted: boolean }>(res);
}

export async function syncGoogleRoleMirrorToServer(
  users: Array<{ email: string; role: CustomUserRole; active: boolean }>
): Promise<void> {
  try {
    const headers = await getActiveAuthHeaders({ 'Content-Type': 'application/json' });
    if (!headers.Authorization) return;
    await fetch('/api/auth/google-roles/sync', {
      method: 'POST',
      headers,
      body: JSON.stringify({ users }),
    });
  } catch {
    // Non-blocking best-effort mirror for assigned Google admins
  }
}
