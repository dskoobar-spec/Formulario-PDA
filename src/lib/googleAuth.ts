import { getApp, getApps, initializeApp } from 'firebase/app';
import {
  browserLocalPersistence,
  getAuth,
  GoogleAuthProvider,
  inMemoryPersistence,
  onAuthStateChanged,
  setPersistence,
  signInWithPopup,
  signOut,
  type Auth,
  type User,
} from 'firebase/auth';
import firebaseConfigJson from '../../firebase-applet-config.json';

export const WORKSPACE_SCOPES = [
  'https://www.googleapis.com/auth/spreadsheets',
  'https://www.googleapis.com/auth/drive.readonly',
  'https://www.googleapis.com/auth/drive',
] as const;

const env = (import.meta as { env?: Record<string, string | undefined> }).env ?? {};

export const firebaseConfig = {
  ...firebaseConfigJson,
  apiKey: env.VITE_FIREBASE_API_KEY || firebaseConfigJson.apiKey,
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN || firebaseConfigJson.authDomain,
  projectId: env.VITE_FIREBASE_PROJECT_ID || firebaseConfigJson.projectId,
  storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET || firebaseConfigJson.storageBucket,
  messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID || firebaseConfigJson.messagingSenderId,
  appId: env.VITE_FIREBASE_APP_ID || firebaseConfigJson.appId,
};

export const firebaseApp = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
export const firebaseAuth = getAuth(firebaseApp);
const auth = firebaseAuth;

// Keep signed-in users (Google or Admin-created username/password) logged in across reloads
void setPersistence(auth, browserLocalPersistence).catch(() => {});

const PROVISIONER_APP_NAME = 'iss-pda-user-provisioner';
let cachedProvisionAuth: Auth | null = null;

/**
 * Secondary Firebase Auth instance using strictly in-memory persistence so an Admin
 * can create new username/password accounts without interrupting their own active session.
 */
export function getSecondaryProvisionAuth(): Auth {
  if (cachedProvisionAuth) return cachedProvisionAuth;
  const existing = getApps().find((a) => a.name === PROVISIONER_APP_NAME);
  const secondaryApp = existing || initializeApp(firebaseConfig, PROVISIONER_APP_NAME);
  const secondaryAuth = getAuth(secondaryApp);
  void setPersistence(secondaryAuth, inMemoryPersistence).catch(() => {});
  cachedProvisionAuth = secondaryAuth;
  return secondaryAuth;
}

// Strictly in-memory OAuth access token cache (never stored in localStorage/sessionStorage)
let cachedAccessToken: string | null = null;
let cachedTokenExpiresAt = 0;

onAuthStateChanged(auth, (user) => {
  if (!user) {
    cachedAccessToken = null;
    cachedTokenExpiresAt = 0;
  }
});

export interface GoogleWorkspaceSession {
  user: User;
  accessToken: string;
}

export function getCurrentFirebaseUser(): User | null {
  return auth.currentUser;
}

export function getCachedGoogleAccessToken(): string | null {
  if (!cachedAccessToken) return null;
  if (Date.now() >= cachedTokenExpiresAt) {
    cachedAccessToken = null;
    cachedTokenExpiresAt = 0;
    return null;
  }
  return cachedAccessToken;
}

export function clearCachedGoogleAccessToken(): void {
  cachedAccessToken = null;
  cachedTokenExpiresAt = 0;
}

export function subscribeGoogleAuthState(
  listener: (user: User | null) => void
): () => void {
  return onAuthStateChanged(auth, listener);
}

// Prevent duplicate concurrent popups (which trigger auth/cancelled-popup-request)
let signInInFlight = false;

export function getFirebaseAuthErrorCode(err: unknown): string {
  if (err && typeof err === 'object' && 'code' in err && typeof err.code === 'string') {
    return err.code;
  }
  if (err instanceof Error) {
    const match = err.message.match(/auth\/[a-z-]+/i);
    if (match) return match[0].toLowerCase();
  }
  return '';
}

export function getFirebaseProjectId(): string {
  return String(firebaseConfig.projectId || '').trim();
}

export function getFirebaseAuthProvidersUrl(): string {
  const projectId = getFirebaseProjectId();
  return projectId
    ? `https://console.firebase.google.com/project/${encodeURIComponent(projectId)}/authentication/providers`
    : 'https://console.firebase.google.com/';
}

export function getFirebaseAuthorizedDomainsUrl(): string {
  const projectId = getFirebaseProjectId();
  return projectId
    ? `https://console.firebase.google.com/project/${encodeURIComponent(projectId)}/authentication/settings`
    : 'https://console.firebase.google.com/';
}

export function getGoogleCloudAudienceUrl(): string {
  const projectId = getFirebaseProjectId();
  return projectId
    ? `https://console.cloud.google.com/auth/audience?project=${encodeURIComponent(projectId)}`
    : 'https://console.cloud.google.com/auth/audience';
}

export function isUnauthorizedDomainError(err: unknown): boolean {
  return getFirebaseAuthErrorCode(err) === 'auth/unauthorized-domain';
}

export function isEmailPasswordDisabledError(err: unknown): boolean {
  const code = getFirebaseAuthErrorCode(err);
  if (code === 'auth/operation-not-allowed' || code === 'auth/admin-restricted-operation') {
    return true;
  }
  if (err instanceof Error && err.message.includes('FIREBASE_EMAIL_PASSWORD_DISABLED')) {
    return true;
  }
  return false;
}

export function isGoogleVerificationBlockedError(err: unknown): boolean {
  const code = getFirebaseAuthErrorCode(err);
  const msg = err instanceof Error ? err.message.toLowerCase() : String(err || '').toLowerCase();
  return (
    code === 'auth/popup-closed-by-user' ||
    msg.includes('access_denied') ||
    msg.includes('403') ||
    msg.includes('verificación') ||
    msg.includes('verification')
  );
}

export function formatGoogleAuthError(
  err: unknown,
  options?: { allowLocalExcelHint?: boolean; isWorkspaceOAuth?: boolean }
): string {
  const code = getFirebaseAuthErrorCode(err);
  const host = typeof window !== 'undefined' ? window.location.hostname : '';
  const hostLabel = host ? ` (${host})` : '';
  const excelHint = options?.allowLocalExcelHint
    ? ' También puedes leer tu Google Sheet por enlace directo (sin iniciar sesión) o subir tu archivo Excel (.xlsx).'
    : '';

  if (code === 'auth/popup-closed-by-user') {
    if (options?.isWorkspaceOAuth) {
      return (
        `La ventana de Google se cerró antes de autorizar Drive/Sheets. ` +
        `Si apareció "Acceso bloqueado / Error 403: access_denied", agrega tu correo en Google Cloud Console → Público (Audience) → Usuarios de prueba (Test users).${excelHint}`
      );
    }
    return (
      `La ventana de acceso de Google se cerró antes de completar el inicio de sesión. ` +
      `Verifique que su navegador permita ventanas emergentes en este sitio${hostLabel}, ` +
      `que el dominio${hostLabel} esté autorizado en Firebase Console → Authentication → Settings → Authorized domains, ` +
      `y acepte los permisos solicitados.${excelHint}`
    );
  }
  if (code === 'auth/popup-blocked') {
    return (
      `El navegador bloqueó la ventana emergente de Google. ` +
      `Habilite las ventanas emergentes (pop-ups) para este sitio${hostLabel} e intente nuevamente.${excelHint}`
    );
  }
  if (code === 'auth/cancelled-popup-request') {
    return 'Ya hay una ventana de acceso de Google abierta. Complétela o ciérrela antes de volver a intentar.';
  }
  if (code === 'auth/unauthorized-domain') {
    return (
      `El dominio actual${hostLabel} aún no está autorizado en Firebase Authentication. ` +
      `Agréguelo en Firebase Console → Authentication → Settings → Authorized domains y recargue la página.${excelHint}`
    );
  }
  if (code === 'auth/network-request-failed') {
    return 'Error de red al conectar con Google. Verifique su conexión a internet e intente nuevamente.';
  }

  return err instanceof Error && err.message
    ? err.message
    : 'No se pudo iniciar sesión con Google. Permita las ventanas emergentes e intente nuevamente.';
}

/**
 * Lightweight Google Sign-In for portal role verification (Vista Usuario / Administrador)
 * without requesting Google Sheets / Drive write scopes.
 * NOTE: Calls signInWithPopup synchronously (no prior await) so browsers never block the popup.
 */
export async function signInWithGoogleAccount(
  loginHint?: string | null,
  forceSelectAccount = false
): Promise<User> {
  if (signInInFlight) {
    throw new Error('Ya hay una ventana de acceso de Google abierta. Complétela antes de reintentar.');
  }

  const provider = new GoogleAuthProvider();
  const params: Record<string, string> = {};
  if (forceSelectAccount) {
    params.prompt = 'select_account';
  }
  if (loginHint && loginHint.trim()) {
    params.login_hint = loginHint.trim().toLowerCase();
  }
  if (Object.keys(params).length > 0) {
    provider.setCustomParameters(params);
  }

  signInInFlight = true;
  try {
    const result = await signInWithPopup(auth, provider);
    return result.user;
  } finally {
    signInInFlight = false;
  }
}

export async function signInWithGoogleWorkspace(
  forceSelectAccount = false
): Promise<GoogleWorkspaceSession> {
  if (signInInFlight) {
    throw new Error('Ya hay una ventana de acceso de Google abierta. Complétela antes de reintentar.');
  }

  const provider = new GoogleAuthProvider();
  for (const scope of WORKSPACE_SCOPES) {
    provider.addScope(scope);
  }

  const currentEmail = auth.currentUser?.email?.trim().toLowerCase();
  const isSyntheticCustomEmail = Boolean(currentEmail && currentEmail.endsWith('@users.iss-pda.app'));
  const params: Record<string, string> = {
    include_granted_scopes: 'true',
  };
  if (forceSelectAccount || !currentEmail || isSyntheticCustomEmail) {
    params.prompt = 'select_account';
  }
  if (currentEmail && !isSyntheticCustomEmail && !forceSelectAccount) {
    params.login_hint = currentEmail;
  }
  provider.setCustomParameters(params);

  signInInFlight = true;
  try {
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    const accessToken = credential?.accessToken;

    if (!accessToken) {
      throw new Error(
        'Google no devolvió un token de acceso para Sheets/Drive. Vuelva a intentarlo y acepte los permisos solicitados.'
      );
    }

    cachedAccessToken = accessToken;
    // Standard Google OAuth access token lifetime is 3600s; refresh slightly before expiry
    cachedTokenExpiresAt = Date.now() + 55 * 60 * 1000;

    return {
      user: result.user,
      accessToken,
    };
  } finally {
    signInInFlight = false;
  }
}

export async function signOutGoogleWorkspace(): Promise<void> {
  cachedAccessToken = null;
  cachedTokenExpiresAt = 0;
  await signOut(auth);
}
