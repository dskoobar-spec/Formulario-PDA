import type { AccessRole } from './types';

export const PRIMARY_ADMIN_EMAIL = 'dskoobar@gmail.com';
export const DEFAULT_GITHUB_PAGES_URL = 'https://dskoobar-spec.github.io/Iss-Tarifas/';

const EMAIL_PATTERN = /^[a-z0-9._+\-]+@[a-z0-9.\-]+\.[a-z]{2,}$/;
const SHARE_BASE_URL_PATTERN = /^https?:\/\/[a-zA-Z0-9.\-:/_]+$/;

export function normalizeAccessEmail(email: string): string {
  return String(email || '').trim().toLowerCase();
}

/**
 * Deterministic bijection matching emailToDocId() in firestore.rules
 * so document IDs strictly match ^[a-zA-Z0-9_\-]+$.
 */
export function emailToAccessDocId(email: string): string {
  return normalizeAccessEmail(email)
    .replace(/@/g, '__at__')
    .replace(/\./g, '__dot__')
    .replace(/\+/g, '__plus__');
}

export function isValidAccessEmail(email: string): boolean {
  const normalized = normalizeAccessEmail(email);
  return (
    normalized.length >= 5 &&
    normalized.length <= 160 &&
    EMAIL_PATTERN.test(normalized) &&
    emailToAccessDocId(normalized).length <= 128
  );
}

export function sanitizeShareBaseUrl(rawUrl: string): string {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return '';
    }
    const cleanPath = parsed.pathname.endsWith('/')
      ? parsed.pathname
      : parsed.pathname.includes('.')
        ? parsed.pathname
        : `${parsed.pathname}/`;
    const candidate = `${parsed.origin}${cleanPath}`;
    if (
      candidate.length < 8 ||
      candidate.length > 300 ||
      !SHARE_BASE_URL_PATTERN.test(candidate)
    ) {
      return '';
    }
    return candidate;
  } catch {
    return '';
  }
}

export function detectDefaultShareBaseUrl(): string {
  if (typeof window === 'undefined') return DEFAULT_GITHUB_PAGES_URL;
  const current = sanitizeShareBaseUrl(`${window.location.origin}${window.location.pathname}`);
  return current || DEFAULT_GITHUB_PAGES_URL;
}

export interface PortalShareLinks {
  baseUrl: string;
  publicUrl: string;
  userUrl: string;
  adminUrl: string;
  personalUserUrl?: string;
}

export function buildPortalShareLinks(
  baseUrl: string,
  inviteEmail?: string | null
): PortalShareLinks {
  const cleanBase = sanitizeShareBaseUrl(baseUrl) || detectDefaultShareBaseUrl();
  const publicUrl = `${cleanBase}?view=public`;
  const userUrl = `${cleanBase}?view=user`;
  const adminUrl = `${cleanBase}?view=admin`;
  const normalizedInvite = inviteEmail ? normalizeAccessEmail(inviteEmail) : '';
  const personalUserUrl =
    normalizedInvite && isValidAccessEmail(normalizedInvite)
      ? `${cleanBase}?view=user&invite=${encodeURIComponent(normalizedInvite)}`
      : undefined;
  return {
    baseUrl: cleanBase,
    publicUrl,
    userUrl,
    adminUrl,
    personalUserUrl,
  };
}

export function buildUsernameShareLink(baseUrl: string, username: string): string {
  const cleanBase = sanitizeShareBaseUrl(baseUrl) || detectDefaultShareBaseUrl();
  const cleanUser = String(username || '')
    .trim()
    .toLowerCase();
  if (!cleanUser) return `${cleanBase}?view=user`;
  return `${cleanBase}?view=user&user=${encodeURIComponent(cleanUser)}`;
}

export function resolveRequestedViewFromSearch(search: string): {
  requestedView: AccessRole | null;
  inviteEmail: string | null;
  inviteUsername: string | null;
} {
  const params = new URLSearchParams(search || '');
  const rawView = (params.get('view') || params.get('vista') || '').trim().toLowerCase();
  let requestedView: AccessRole | null = null;
  if (rawView === 'public' || rawView === 'publica' || rawView === 'publico') {
    requestedView = 'public';
  } else if (rawView === 'user' || rawView === 'usuario') {
    requestedView = 'user';
  } else if (rawView === 'admin' || rawView === 'administrador') {
    requestedView = 'admin';
  }

  const rawInvite = params.get('invite') || params.get('email') || '';
  const normalizedInvite = normalizeAccessEmail(rawInvite);
  const inviteEmail = isValidAccessEmail(normalizedInvite) ? normalizedInvite : null;

  const rawUser = (params.get('user') || params.get('usuario') || '').trim().toLowerCase();
  const inviteUsername = /^[a-z0-9._-]{3,40}$/.test(rawUser) ? rawUser : null;

  return { requestedView, inviteEmail, inviteUsername };
}

export function buildMailtoShareUrl(params: {
  to?: string;
  subject: string;
  body: string;
}): string {
  const recipient =
    params.to && isValidAccessEmail(params.to) ? normalizeAccessEmail(params.to) : '';
  const queryParts = [
    `subject=${encodeURIComponent(params.subject)}`,
    `body=${encodeURIComponent(params.body)}`,
  ];
  return `mailto:${recipient}?${queryParts.join('&')}`;
}

export function buildWhatsAppShareUrl(message: string): string {
  return `https://wa.me/?text=${encodeURIComponent(message)}`;
}
