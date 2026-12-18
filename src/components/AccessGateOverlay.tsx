import { useState } from 'react';
import {
  Anchor,
  Globe,
  Loader2,
  LogIn,
  LogOut,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import { formatGoogleAuthError } from '../lib/googleAuth';
import type { AccessRole } from '../lib/types';

interface AccessGateOverlayProps {
  mode: 'fullscreen' | 'modal';
  targetRole: 'user' | 'admin';
  brandName: string;
  inviteEmail?: string | null;
  authUser: User | null;
  authReady: boolean;
  checkingAccess: boolean;
  authorizedRole: AccessRole;
  isAuthorizedForTarget: boolean;
  onSignIn: (loginHint?: string | null, forceSelectAccount?: boolean) => Promise<void>;
  onSignOut: () => Promise<void>;
  onContinuePublic: () => void;
  onClose?: () => void;
}

export function AccessGateOverlay({
  mode,
  targetRole,
  brandName,
  inviteEmail,
  authUser,
  authReady,
  checkingAccess,
  authorizedRole,
  isAuthorizedForTarget,
  onSignIn,
  onSignOut,
  onContinuePublic,
  onClose,
}: AccessGateOverlayProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isAdminGate = targetRole === 'admin';
  const signedInDenied = Boolean(authUser && !checkingAccess && !isAuthorizedForTarget);

  async function handleGoogleSignIn() {
    setBusy(true);
    setError(null);
    try {
      await onSignIn(inviteEmail, false);
    } catch (err) {
      setError(formatGoogleAuthError(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleSwitchAccount() {
    setBusy(true);
    setError(null);
    try {
      await onSignIn(inviteEmail, true);
    } catch (err) {
      setError(formatGoogleAuthError(err));
    } finally {
      setBusy(false);
    }
  }

  const card = (
    <div className="relative w-full max-w-md rounded-2xl border border-[#C6A15B]/30 bg-[#0C131D] p-7 shadow-2xl space-y-5">
      {mode === 'modal' && onClose && (
        <button
          type="button"
          onClick={onClose}
          aria-label="Cerrar ventana de acceso"
          className="absolute right-4 top-4 rounded-lg p-1.5 text-[#8FA0B5] hover:bg-white/10 hover:text-white cursor-pointer"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      )}

      <div className="flex items-center gap-3">
        <div
          className={`flex h-11 w-11 items-center justify-center rounded-xl border ${
            signedInDenied
              ? 'border-rose-500/40 bg-rose-500/15 text-rose-300'
              : isAdminGate
                ? 'border-[#C6A15B]/40 bg-[#C6A15B]/15 text-[#C6A15B]'
                : 'border-[#2563EB]/40 bg-[#2563EB]/15 text-[#60A5FA]'
          }`}
        >
          {signedInDenied ? (
            <ShieldAlert className="h-5 w-5" aria-hidden="true" />
          ) : isAdminGate ? (
            <ShieldCheck className="h-5 w-5" aria-hidden="true" />
          ) : (
            <UserCheck className="h-5 w-5" aria-hidden="true" />
          )}
        </div>
        <div>
          <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#C6A15B]">
            <Anchor className="h-3.5 w-3.5" aria-hidden="true" />
            {brandName}
          </div>
          <h2 className="font-display text-xl font-semibold text-white">
            {isAdminGate ? 'Acceso Administrador' : 'Acceso Vista Usuario'}
          </h2>
        </div>
      </div>

      {!authReady || checkingAccess ? (
        <div className="flex items-center gap-3 rounded-xl border border-white/10 bg-[#070B10] px-4 py-4 text-xs text-[#CBD5E1]">
          <Loader2 className="h-4 w-4 animate-spin text-[#C6A15B]" aria-hidden="true" />
          Verificando permisos de acceso en la nube...
        </div>
      ) : signedInDenied ? (
        <div className="space-y-4">
          <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 p-4 space-y-1.5 text-xs text-rose-100">
            <div className="font-semibold text-rose-200">
              {isAdminGate
                ? 'Tu cuenta no cuenta con permisos de Administrador.'
                : 'Tu correo todavía no está autorizado como Usuario.'}
            </div>
            <p className="text-rose-200/85">
              Cuenta actual: <span className="font-mono font-semibold">{authUser?.email}</span>
            </p>
            <p className="text-rose-200/80">
              {authorizedRole === 'user' && isAdminGate
                ? 'Tienes permiso de Vista Usuario, pero no de Administrador.'
                : 'Solicita al Administrador que dé de alta este correo en el panel Usuarios y Ligas.'}
            </p>
          </div>

          <div className="flex flex-col gap-2.5">
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleSwitchAccount()}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#C6A15B] px-4 py-2.5 text-xs font-semibold text-[#070B10] hover:bg-[#D5B26E] transition-colors cursor-pointer disabled:opacity-60"
            >
              {busy ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <LogIn className="h-4 w-4" aria-hidden="true" />
              )}
              Cambiar cuenta de Google
            </button>

            <button
              type="button"
              onClick={onContinuePublic}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-white/15 bg-[#070B10] px-4 py-2.5 text-xs font-medium text-[#CBD5E1] hover:text-white transition-colors cursor-pointer"
            >
              <Globe className="h-3.5 w-3.5 text-[#2DD4BF]" aria-hidden="true" />
              Entrar a Vista Pública
            </button>

            <button
              type="button"
              onClick={() => void onSignOut()}
              className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-[11px] text-[#8FA0B5] hover:text-white cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              Cerrar sesión
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <p className="text-xs leading-relaxed text-[#B2C2D4]">
            {isAdminGate
              ? 'Inicia sesión con tu cuenta de Google autorizada como Administrador para gestionar usuarios, ligas, tarifas y configuración del portal.'
              : 'Inicia sesión con el correo de Google que te asignó el Administrador para acceder a la Calculadora PDA, Control PDA y consulta operativa.'}
          </p>

          {inviteEmail && (
            <div className="rounded-xl border border-[#2DD4BF]/30 bg-[#2DD4BF]/10 px-3.5 py-2.5 text-xs text-[#CBD5E1]">
              Invitación dirigida a:{' '}
              <span className="font-mono font-semibold text-[#2DD4BF]">{inviteEmail}</span>
            </div>
          )}

          {error && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200">
              {error}
            </div>
          )}

          <div className="flex flex-col gap-2.5">
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleGoogleSignIn()}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#C6A15B] px-4 py-2.5 text-xs font-semibold text-[#070B10] hover:bg-[#D5B26E] transition-colors cursor-pointer disabled:opacity-60"
            >
              {busy ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <LogIn className="h-4 w-4" aria-hidden="true" />
              )}
              Iniciar sesión con Google
            </button>

            <button
              type="button"
              onClick={onContinuePublic}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-white/15 bg-[#070B10] px-4 py-2.5 text-xs font-medium text-[#CBD5E1] hover:text-white transition-colors cursor-pointer"
            >
              <Globe className="h-3.5 w-3.5 text-[#2DD4BF]" aria-hidden="true" />
              Continuar en Vista Pública (solo lectura)
            </button>
          </div>
        </div>
      )}
    </div>
  );

  if (mode === 'modal') {
    return (
      <div
        role="dialog"
        aria-modal="true"
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      >
        {card}
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#070B10] flex items-center justify-center p-4">
      {card}
    </div>
  );
}
