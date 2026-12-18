import { useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Check,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  LogIn,
  LogOut,
  ShieldAlert,
  ShieldCheck,
  User as UserIcon,
  UserCheck,
} from 'lucide-react';
import appInchcapeLogo from '../assets/images/inchcape_logo_nav.png';
import { isInternalCustomUserEmail, normalizeUsernameInput } from '../lib/customAuth';
import {
  formatGoogleAuthError,
  getFirebaseAuthorizedDomainsUrl,
  getFirebaseAuthProvidersUrl,
  isEmailPasswordDisabledError,
  isUnauthorizedDomainError,
} from '../lib/googleAuth';
import { OFFICIAL_PDA_LOGO_DATA_URI } from '../lib/pdaBrandAssets';
import type { AccessRole } from '../lib/types';

export const APP_INCHCAPE_LOGO_URL = appInchcapeLogo;

interface MobileAccessGateProps {
  authUser: User | null;
  authReady: boolean;
  checkingAccess: boolean;
  authorizedRole: AccessRole;
  requestedView: AccessRole | null;
  inviteEmail?: string | null;
  inviteUsername?: string | null;
  onSignIn: (loginHint?: string | null, forceSelectAccount?: boolean) => Promise<void>;
  onCredentialsSignIn: (username: string, password: string) => Promise<void>;
  onSignOut: () => Promise<void>;
  onEnterAsUser?: () => void;
}

export function MobileAccessGate({
  authUser,
  authReady,
  checkingAccess,
  authorizedRole,
  requestedView,
  inviteEmail,
  inviteUsername,
  onSignIn,
  onCredentialsSignIn,
  onSignOut,
  onEnterAsUser,
}: MobileAccessGateProps) {
  const [username, setUsername] = useState(inviteUsername || '');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busyMode, setBusyMode] = useState<'none' | 'credentials' | 'google'>('none');
  const [error, setError] = useState<string | null>(null);
  const [unauthorizedHost, setUnauthorizedHost] = useState<string | null>(null);
  const [needsEmailPasswordProvider, setNeedsEmailPasswordProvider] = useState(false);
  const [copiedHost, setCopiedHost] = useState(false);

  const isAdminOnlyRequest = requestedView === 'admin';
  const signedInButDenied = Boolean(
    authUser &&
      !checkingAccess &&
      (authorizedRole === 'public' || (isAdminOnlyRequest && authorizedRole !== 'admin'))
  );

  async function handleCredentialsSubmit(e: React.FormEvent) {
    e.preventDefault();
    const cleanUser = normalizeUsernameInput(username);
    if (!cleanUser || !password) {
      setError('Ingresa el usuario y la contraseña proporcionados por el Administrador.');
      return;
    }
    setBusyMode('credentials');
    setError(null);
    setUnauthorizedHost(null);
    setNeedsEmailPasswordProvider(false);
    try {
      await onCredentialsSignIn(cleanUser, password);
    } catch (err) {
      if (isEmailPasswordDisabledError(err)) {
        setNeedsEmailPasswordProvider(true);
        setError(
          'El proveedor "Correo electrónico/contraseña" aún no está activado en Firebase Authentication. Actívalo en Firebase Console → Sign-in method para usar usuarios con contraseña.'
        );
      } else {
        setError(
          err instanceof Error
            ? err.message
            : 'No se pudo iniciar sesión. Verifica tu usuario y contraseña.'
        );
      }
    } finally {
      setBusyMode('none');
    }
  }

  async function handleGoogleSignIn(forceSelectAccount = false) {
    setBusyMode('google');
    setError(null);
    setUnauthorizedHost(null);
    setNeedsEmailPasswordProvider(false);
    try {
      await onSignIn(inviteEmail, forceSelectAccount);
    } catch (err) {
      setError(formatGoogleAuthError(err));
      if (isUnauthorizedDomainError(err) && typeof window !== 'undefined') {
        setUnauthorizedHost(window.location.hostname);
      }
    } finally {
      setBusyMode('none');
    }
  }

  const firebaseAuthSettingsUrl = getFirebaseAuthorizedDomainsUrl();
  const firebaseAuthProvidersUrl = getFirebaseAuthProvidersUrl();

  async function handleCopyHost() {
    if (!unauthorizedHost) return;
    try {
      await navigator.clipboard.writeText(unauthorizedHost);
      setCopiedHost(true);
      window.setTimeout(() => setCopiedHost(false), 2000);
    } catch {
      // Ignore clipboard failure
    }
  }

  const busy = busyMode !== 'none';

  return (
    <div className="min-h-screen bg-[#041527] text-white flex flex-col justify-between">
      {/* Top Integrated Inchcape Brand Band */}
      <div className="bg-gradient-to-b from-[#041527] via-[#072146] to-[#004481] px-6 pt-12 pb-10">
        <div className="mx-auto w-full max-w-md space-y-6">
          <div className="flex items-center justify-between">
            <img
              src={APP_INCHCAPE_LOGO_URL}
              alt="Inchcape Shipping Services"
              onError={(e) => {
                const img = e.currentTarget;
                if (img.src !== OFFICIAL_PDA_LOGO_DATA_URI) {
                  img.src = OFFICIAL_PDA_LOGO_DATA_URI;
                }
              }}
              className="h-18 sm:h-20 w-auto max-w-full object-contain object-left select-none"
              style={{
                maskImage: 'linear-gradient(to right, black 88%, transparent 100%)',
                WebkitMaskImage: 'linear-gradient(to right, black 88%, transparent 100%)',
              }}
            />
          </div>

          <div className="space-y-1.5">
            <div className="text-xs font-semibold uppercase tracking-[0.14em] text-[#2DCCCD]">
              Proforma Disbursement Account
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
              {isAdminOnlyRequest ? 'Acceso Administrador' : 'Bienvenido a ISS PDA'}
            </h1>
            <p className="text-sm text-[#A6C8EB] leading-relaxed">
              {isAdminOnlyRequest
                ? 'Inicia sesión con tu cuenta de Administrador para gestionar tarifas, rubros y usuarios.'
                : 'Ingresa con el usuario y contraseña asignados por el Administrador o con tu cuenta de Google autorizada.'}
            </p>
          </div>
        </div>
      </div>

      {/* Bottom Elevated Card Sheet (BBVA Mobile Pattern) */}
      <div className="flex-1 bg-[#F4F6F9] text-[#072146] rounded-t-3xl -mt-4 px-5 py-7 sm:px-8">
        <div className="mx-auto w-full max-w-md space-y-5">
          {!authReady || checkingAccess ? (
            <div className="bg-white rounded-2xl border border-[#E2E8F0] p-6 shadow-sm flex items-center gap-3.5">
              <Loader2 className="h-5 w-5 animate-spin text-[#1973B8] shrink-0" aria-hidden="true" />
              <div>
                <div className="text-sm font-bold text-[#072146]">Verificando acceso</div>
                <div className="text-xs text-[#64748B]">
                  Validando tu cuenta en la nube...
                </div>
              </div>
            </div>
          ) : signedInButDenied ? (
            <div className="bg-white rounded-2xl border border-[#E2E8F0] p-6 shadow-sm space-y-5">
              <div className="flex items-start gap-3">
                <div className="h-10 w-10 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
                  <ShieldAlert className="h-5 w-5" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-base font-bold text-[#072146]">
                    {isAdminOnlyRequest && authorizedRole === 'user'
                      ? 'Esta cuenta tiene permiso de Usuario'
                      : 'Cuenta de Google no autorizada'}
                  </h2>
                  <p className="text-xs text-[#64748B] mt-1 leading-relaxed">
                    Sesión iniciada como{' '}
                    <span className="font-mono font-semibold text-[#072146]">
                      {isInternalCustomUserEmail(authUser?.email)
                        ? `@${(authUser?.email || '').split('@')[0]}`
                        : authUser?.email}
                    </span>
                    .
                  </p>
                  <p className="text-xs text-[#64748B] mt-1.5 leading-relaxed">
                    {isAdminOnlyRequest && authorizedRole === 'user'
                      ? 'Puedes continuar en modo Usuario para generar y descargar PDAs, o cambiar a una cuenta de Administrador.'
                      : 'Si el Administrador te dio un usuario y contraseña, cierra esta sesión de Google para ingresar con tus credenciales.'}
                  </p>
                </div>
              </div>

              <div className="space-y-2.5">
                {isAdminOnlyRequest && authorizedRole === 'user' && onEnterAsUser && (
                  <button
                    type="button"
                    onClick={onEnterAsUser}
                    className="w-full min-h-[48px] rounded-xl bg-[#1973B8] text-white text-sm font-bold flex items-center justify-center gap-2 hover:bg-[#1464A5] cursor-pointer"
                  >
                    <UserCheck className="h-4 w-4" aria-hidden="true" />
                    Entrar como Usuario PDA
                  </button>
                )}

                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleGoogleSignIn(true)}
                  className="w-full min-h-[48px] rounded-xl bg-[#072146] text-white text-sm font-bold flex items-center justify-center gap-2 hover:bg-[#0B2E5E] disabled:opacity-60 cursor-pointer"
                >
                  {busyMode === 'google' ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <LogIn className="h-4 w-4" aria-hidden="true" />
                  )}
                  Cambiar cuenta de Google
                </button>

                <button
                  type="button"
                  onClick={() => void onSignOut()}
                  className="w-full min-h-[44px] rounded-xl border border-[#CBD5E1] bg-white text-[#475569] text-xs font-semibold flex items-center justify-center gap-1.5 hover:bg-[#F8FAFC] hover:text-[#072146] cursor-pointer"
                >
                  <LogOut className="h-4 w-4" aria-hidden="true" />
                  Cerrar sesión e ingresar con usuario
                </button>
              </div>
            </div>
          ) : (
            <div className="bg-white rounded-2xl border border-[#E2E8F0] p-6 shadow-sm space-y-5">
              <div className="flex items-start gap-3">
                <div className="h-10 w-10 rounded-xl bg-[#EBF5FF] text-[#1973B8] flex items-center justify-center shrink-0">
                  {isAdminOnlyRequest ? (
                    <ShieldCheck className="h-5 w-5" aria-hidden="true" />
                  ) : (
                    <UserCheck className="h-5 w-5" aria-hidden="true" />
                  )}
                </div>
                <div>
                  <h2 className="text-base font-bold text-[#072146]">
                    Inicio de sesión
                  </h2>
                  <p className="text-xs text-[#64748B] mt-0.5 leading-relaxed">
                    Accede con el usuario asignado por el Administrador o con Google.
                  </p>
                </div>
              </div>

              {inviteEmail && (
                <div className="rounded-xl bg-[#E6F7F7] border border-[#2DCCCD]/40 px-3.5 py-2.5 text-xs text-[#072146]">
                  Invitación Google:{' '}
                  <span className="font-mono font-bold text-[#028484]">{inviteEmail}</span>
                </div>
              )}

              {error && (
                <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-3 text-xs font-medium text-rose-700 space-y-2.5">
                  <div>{error}</div>
                  {unauthorizedHost && (
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => void handleCopyHost()}
                        className="min-h-[34px] px-2.5 rounded-lg bg-white border border-rose-200 text-rose-800 text-[11px] font-bold inline-flex items-center gap-1.5 hover:bg-rose-100/60 cursor-pointer"
                      >
                        {copiedHost ? (
                          <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                        {copiedHost ? 'Dominio copiado' : `Copiar ${unauthorizedHost}`}
                      </button>
                      <a
                        href={firebaseAuthSettingsUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-h-[34px] px-2.5 rounded-lg bg-[#072146] text-white text-[11px] font-bold inline-flex items-center gap-1.5 hover:bg-[#0B2E5E]"
                      >
                        <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                        Abrir Firebase Console
                      </a>
                    </div>
                  )}
                  {needsEmailPasswordProvider && (
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <a
                        href={firebaseAuthProvidersUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-h-[34px] px-2.5 rounded-lg bg-[#072146] text-white text-[11px] font-bold inline-flex items-center gap-1.5 hover:bg-[#0B2E5E]"
                      >
                        <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                        Activar Correo/Contraseña en Firebase Console
                      </a>
                    </div>
                  )}
                </div>
              )}

              {/* Direct Username & Password Login Form */}
              <form onSubmit={(e) => void handleCredentialsSubmit(e)} className="space-y-3.5">
                <div>
                  <label
                    htmlFor="pda-login-username"
                    className="block text-xs font-semibold text-[#475569] mb-1"
                  >
                    Usuario
                  </label>
                  <div className="relative">
                    <UserIcon
                      className="h-4 w-4 text-[#94A3B8] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                      aria-hidden="true"
                    />
                    <input
                      id="pda-login-username"
                      type="text"
                      autoComplete="username"
                      autoCapitalize="none"
                      autoCorrect="off"
                      spellCheck={false}
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder="Ej. rdominguez"
                      className="w-full min-h-[46px] rounded-xl border border-[#CBD5E1] bg-white pl-10 pr-3.5 py-2.5 text-sm font-medium text-[#072146] placeholder-[#94A3B8] focus:border-[#1973B8] focus:ring-2 focus:ring-[#1973B8]/15 focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="pda-login-password"
                    className="block text-xs font-semibold text-[#475569] mb-1"
                  >
                    Contraseña
                  </label>
                  <div className="relative">
                    <KeyRound
                      className="h-4 w-4 text-[#94A3B8] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                      aria-hidden="true"
                    />
                    <input
                      id="pda-login-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full min-h-[46px] rounded-xl border border-[#CBD5E1] bg-white pl-10 pr-11 py-2.5 text-sm font-medium text-[#072146] placeholder-[#94A3B8] focus:border-[#1973B8] focus:ring-2 focus:ring-[#1973B8]/15 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                      className="absolute right-2 top-1/2 -translate-y-1/2 p-2 text-[#64748B] hover:text-[#072146] cursor-pointer"
                    >
                      {showPassword ? (
                        <EyeOff className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <Eye className="h-4 w-4" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={busy}
                  className="w-full min-h-[48px] rounded-xl bg-[#1973B8] text-white text-sm font-bold flex items-center justify-center gap-2 shadow-sm hover:bg-[#1464A5] active:scale-[0.99] transition-all disabled:opacity-60 cursor-pointer"
                >
                  {busyMode === 'credentials' ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <LogIn className="h-4 w-4" aria-hidden="true" />
                  )}
                  {busyMode === 'credentials' ? 'Verificando...' : 'Ingresar con usuario'}
                </button>
              </form>

              {/* Divider */}
              <div className="relative flex items-center py-0.5">
                <div className="flex-grow border-t border-[#E2E8F0]" />
                <span className="px-3 text-[11px] font-medium text-[#94A3B8]">
                  o continúa con Google
                </span>
                <div className="flex-grow border-t border-[#E2E8F0]" />
              </div>

              {/* Google Sign-In Button */}
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleGoogleSignIn(false)}
                className="w-full min-h-[46px] rounded-xl border border-[#CBD5E1] bg-white text-[#072146] text-sm font-bold flex items-center justify-center gap-2.5 hover:bg-[#F8FAFC] active:scale-[0.99] transition-all disabled:opacity-60 cursor-pointer"
              >
                {busyMode === 'google' ? (
                  <Loader2 className="h-4 w-4 animate-spin text-[#1973B8]" aria-hidden="true" />
                ) : (
                  <ShieldCheck className="h-4 w-4 text-[#1973B8]" aria-hidden="true" />
                )}
                {busyMode === 'google' ? 'Conectando...' : 'Iniciar sesión con Google'}
              </button>

              <div className="pt-2 border-t border-[#F1F5F9] grid grid-cols-2 gap-3 text-[11px] text-[#64748B]">
                <div>
                  <div className="font-semibold text-[#072146]">Usuarios PDA</div>
                  <div className="mt-0.5">Generan, guardan y descargan PDAs en tiempo real.</div>
                </div>
                <div>
                  <div className="font-semibold text-[#072146]">Administradores</div>
                  <div className="mt-0.5">Editan tarifas, rubros, Google Sheets y usuarios.</div>
                </div>
              </div>
            </div>
          )}

          <p className="text-center text-[11px] text-[#94A3B8]">
            ISS Marine Services Mexico · Proforma Disbursement Account
          </p>
        </div>
      </div>
    </div>
  );
}
