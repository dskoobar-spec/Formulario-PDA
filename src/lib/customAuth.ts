import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
} from 'firebase/firestore';
import {
  firestoreDb,
  handleFirestoreError,
  OperationType,
} from './firebaseAccess';
import {
  firebaseAuth,
  getCurrentFirebaseUser,
  getFirebaseAuthErrorCode,
  getSecondaryProvisionAuth,
  isEmailPasswordDisabledError,
} from './googleAuth';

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

export const CUSTOM_USER_EMAIL_DOMAIN = 'users.iss-pda.app';
const USERNAME_PATTERN = /^[a-z0-9._-]{3,40}$/;

// In-memory state synchronized with Firebase Auth + Firestore /portal_custom_users/{uid}
let currentCustomUser: CustomUserAccount | null = null;
const listeners = new Set<(user: CustomUserAccount | null) => void>();

function notifyListeners() {
  for (const listener of listeners) {
    listener(currentCustomUser);
  }
}

export function setCurrentCustomUserState(user: CustomUserAccount | null): void {
  currentCustomUser = user;
  notifyListeners();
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

export function usernameToInternalEmail(usernameOrEmail: string): string {
  const clean = normalizeUsernameInput(usernameOrEmail);
  if (clean.includes('@')) return clean;
  return `${clean}@${CUSTOM_USER_EMAIL_DOMAIN}`;
}

export function isInternalCustomUserEmail(email: string | null | undefined): boolean {
  return Boolean(email && email.trim().toLowerCase().endsWith(`@${CUSTOM_USER_EMAIL_DOMAIN}`));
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
 * Returns the active Authorization Bearer header for optional Express API calls
 * using the fresh Firebase ID Token (works for both Google and custom Firebase Auth users).
 */
export async function getActiveAuthHeaders(
  extra?: Record<string, string>
): Promise<Record<string, string>> {
  const headers: Record<string, string> = { ...(extra || {}) };
  const fbUser = getCurrentFirebaseUser();
  if (fbUser) {
    try {
      const idToken = await fbUser.getIdToken();
      if (idToken) {
        headers.Authorization = `Bearer ${idToken}`;
      }
    } catch {
      // Ignore transient token refresh failures
    }
  }
  return headers;
}

function timestampToIso(val: unknown): string {
  if (val instanceof Timestamp) {
    return val.toDate().toISOString();
  }
  if (
    val &&
    typeof val === 'object' &&
    'toDate' in val &&
    typeof (val as { toDate: () => Date }).toDate === 'function'
  ) {
    return (val as { toDate: () => Date }).toDate().toISOString();
  }
  if (typeof val === 'string' && val.trim()) return val;
  return new Date().toISOString();
}

function mapCustomUserDoc(id: string, data: Record<string, unknown>): CustomUserAccount {
  return {
    id,
    username: normalizeUsernameInput(String(data.username || '')),
    displayName: String(data.displayName || ''),
    role: data.role === 'admin' ? 'admin' : 'user',
    office: String(data.office || ''),
    notes: String(data.notes || ''),
    active: Boolean(data.active),
    createdBy: String(data.assignedByEmail || ''),
    createdAt: timestampToIso(data.createdAt),
    updatedAt: timestampToIso(data.updatedAt),
    lastLoginAt: null,
  };
}

function makeEmailPasswordDisabledError(): Error {
  const err = new Error(
    'Para usar usuarios con contraseña en la nube, activa el proveedor "Correo electrónico/contraseña" una sola vez en Firebase Console → Authentication → Sign-in method. (FIREBASE_EMAIL_PASSWORD_DISABLED)'
  ) as Error & { code?: string };
  err.code = 'auth/operation-not-allowed';
  return err;
}

export async function fetchCustomUserProfileByUid(uid: string): Promise<CustomUserAccount | null> {
  if (!uid) return null;
  const path = `portal_custom_users/${uid}`;
  try {
    const snap = await getDoc(doc(firestoreDb, 'portal_custom_users', uid));
    if (!snap.exists()) return null;
    return mapCustomUserDoc(snap.id, snap.data() as Record<string, unknown>);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function loginWithUsernamePassword(
  username: string,
  password: string
): Promise<CustomUserAccount> {
  const cleanUser = normalizeUsernameInput(username);
  if (!cleanUser || !password) {
    throw new Error('Ingresa tu usuario y contraseña.');
  }

  const internalEmail = usernameToInternalEmail(cleanUser);

  try {
    const cred = await signInWithEmailAndPassword(firebaseAuth, internalEmail, password);
    const profile = await fetchCustomUserProfileByUid(cred.user.uid);

    if (!profile || !profile.active) {
      await signOut(firebaseAuth).catch(() => {});
      setCurrentCustomUserState(null);
      throw new Error(
        'Tu cuenta está suspendida o fue eliminada. Contacta al Administrador.'
      );
    }

    setCurrentCustomUserState(profile);
    return profile;
  } catch (err) {
    if (isEmailPasswordDisabledError(err)) {
      throw makeEmailPasswordDisabledError();
    }
    const code = getFirebaseAuthErrorCode(err);
    if (
      code === 'auth/invalid-credential' ||
      code === 'auth/wrong-password' ||
      code === 'auth/user-not-found' ||
      code === 'auth/invalid-email'
    ) {
      throw new Error('Usuario o contraseña incorrectos. Verifica los datos con el Administrador.');
    }
    if (code === 'auth/too-many-requests') {
      throw new Error('Demasiados intentos fallidos. Espera unos minutos e intenta nuevamente.');
    }
    if (code === 'auth/user-disabled') {
      throw new Error('Esta cuenta fue deshabilitada. Contacta al Administrador.');
    }
    if (code === 'auth/network-request-failed') {
      throw new Error('Sin conexión a internet para validar tu acceso.');
    }
    throw err instanceof Error
      ? err
      : new Error('No se pudo iniciar sesión. Verifica tu usuario y contraseña.');
  }
}

export async function logoutCustomSession(): Promise<void> {
  setCurrentCustomUserState(null);
}

export async function listCustomUsers(): Promise<CustomUserAccount[]> {
  const path = 'portal_custom_users';
  try {
    const q = query(collection(firestoreDb, path), orderBy('username', 'asc'), limit(200));
    const snap = await getDocs(q);
    return snap.docs.map((d) => mapCustomUserDoc(d.id, d.data() as Record<string, unknown>));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createCustomUser(input: {
  username: string;
  password: string;
  displayName: string;
  role: CustomUserRole;
  office?: string;
  notes?: string;
}): Promise<CustomUserAccount> {
  const actingAdmin = getCurrentFirebaseUser();
  if (!actingAdmin || !actingAdmin.uid) {
    throw new Error('Debe iniciar sesión como Administrador para crear usuarios.');
  }

  const cleanUser = normalizeUsernameInput(input.username);
  if (!isValidUsernameInput(cleanUser)) {
    throw new Error(
      'El usuario debe tener entre 3 y 40 caracteres (solo letras minúsculas, números, punto, guion o guion bajo).'
    );
  }
  if (!input.password || input.password.length < 6 || input.password.length > 128) {
    throw new Error('La contraseña debe tener al menos 6 caracteres.');
  }
  const cleanName = String(input.displayName || '').trim().slice(0, 120);
  if (!cleanName) {
    throw new Error('Ingresa el nombre completo del usuario.');
  }

  const cleanOffice = String(input.office || '').trim().slice(0, 120);
  const cleanNotes = String(input.notes || '').trim().slice(0, 300);
  const cleanRole: CustomUserRole = input.role === 'admin' ? 'admin' : 'user';
  const adminActorLabel = (actingAdmin.email || currentCustomUser?.username || 'admin')
    .trim()
    .toLowerCase()
    .slice(0, 160);

  const internalEmail = usernameToInternalEmail(cleanUser);
  const provisionAuth = getSecondaryProvisionAuth();

  let newUid: string;
  try {
    const createdCred = await createUserWithEmailAndPassword(
      provisionAuth,
      internalEmail,
      input.password
    );
    newUid = createdCred.user.uid;
  } catch (err) {
    if (isEmailPasswordDisabledError(err)) {
      throw makeEmailPasswordDisabledError();
    }
    const code = getFirebaseAuthErrorCode(err);
    if (code === 'auth/email-already-in-use') {
      throw new Error(
        `El usuario "${cleanUser}" ya existe en el sistema. Usa otro nombre de usuario (ej. ${cleanUser}2) o reactívalo en la lista.`
      );
    }
    if (code === 'auth/weak-password') {
      throw new Error('La contraseña es muy débil. Usa al menos 6 caracteres.');
    }
    throw err instanceof Error ? err : new Error('No se pudo registrar el usuario en la nube.');
  } finally {
    await signOut(provisionAuth).catch(() => {});
  }

  const docRef = doc(firestoreDb, 'portal_custom_users', newUid);
  const path = `portal_custom_users/${newUid}`;
  try {
    await setDoc(docRef, {
      uid: newUid,
      username: cleanUser,
      displayName: cleanName,
      role: cleanRole,
      office: cleanOffice,
      notes: cleanNotes,
      active: true,
      assignedByUid: actingAdmin.uid,
      assignedByEmail: adminActorLabel,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    const freshSnap = await getDoc(docRef);
    return mapCustomUserDoc(freshSnap.id, (freshSnap.data() || {}) as Record<string, unknown>);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateCustomUser(
  uid: string,
  patch: {
    displayName?: string;
    role?: CustomUserRole;
    office?: string;
    notes?: string;
    active?: boolean;
  }
): Promise<CustomUserAccount> {
  const actingAdmin = getCurrentFirebaseUser();
  if (!actingAdmin || !actingAdmin.uid) {
    throw new Error('Debe iniciar sesión como Administrador.');
  }

  const adminActorLabel = (actingAdmin.email || currentCustomUser?.username || 'admin')
    .trim()
    .toLowerCase()
    .slice(0, 160);

  const docRef = doc(firestoreDb, 'portal_custom_users', uid);
  const path = `portal_custom_users/${uid}`;

  const updatePayload: Record<string, unknown> = {
    assignedByEmail: adminActorLabel,
    updatedAt: serverTimestamp(),
  };

  if (patch.displayName !== undefined) {
    const clean = patch.displayName.trim().slice(0, 120);
    if (!clean) throw new Error('El nombre no puede quedar vacío.');
    updatePayload.displayName = clean;
  }
  if (patch.role !== undefined) {
    updatePayload.role = patch.role === 'admin' ? 'admin' : 'user';
  }
  if (patch.office !== undefined) {
    updatePayload.office = patch.office.trim().slice(0, 120);
  }
  if (patch.notes !== undefined) {
    updatePayload.notes = patch.notes.trim().slice(0, 300);
  }
  if (patch.active !== undefined) {
    updatePayload.active = Boolean(patch.active);
  }

  try {
    await updateDoc(docRef, updatePayload);
    const freshSnap = await getDoc(docRef);
    return mapCustomUserDoc(freshSnap.id, (freshSnap.data() || {}) as Record<string, unknown>);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteCustomUser(uid: string): Promise<void> {
  const actingAdmin = getCurrentFirebaseUser();
  if (!actingAdmin || !actingAdmin.uid) {
    throw new Error('Debe iniciar sesión como Administrador.');
  }
  if (actingAdmin.uid === uid) {
    throw new Error('No puedes eliminar tu propia sesión activa.');
  }
  const path = `portal_custom_users/${uid}`;
  try {
    await deleteDoc(doc(firestoreDb, 'portal_custom_users', uid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function syncGoogleRoleMirrorToServer(
  _users: Array<{ email: string; role: CustomUserRole; active: boolean }>
): Promise<void> {
  // No longer needed — custom users are stored and verified natively in Firebase Auth + Firestore
}
