import { useCallback, useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Check,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Link2,
  Loader2,
  Mail,
  MessageCircle,
  PauseCircle,
  PlayCircle,
  RefreshCw,
  Save,
  ShieldCheck,
  Sparkles,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import {
  createCustomUser,
  deleteCustomUser,
  generateSuggestedPassword,
  listCustomUsers,
  normalizeUsernameInput,
  syncGoogleRoleMirrorToServer,
  updateCustomUser,
  type CustomUserAccount,
  type CustomUserRole,
} from '../lib/customAuth';
import {
  buildMailtoShareUrl,
  buildPortalShareLinks,
  buildUsernameShareLink,
  buildWhatsAppShareUrl,
  deleteAssignedPortalUser,
  detectDefaultShareBaseUrl,
  fetchPortalAccessConfig,
  listAssignedPortalUsers,
  PRIMARY_ADMIN_EMAIL,
  savePortalAccessConfig,
  updateAssignedPortalUserFields,
  upsertAssignedPortalUser,
  type AssignedRole,
  type PortalUserAccessRecord,
} from '../lib/firebaseAccess';

interface MobileUsersAccessPanelProps {
  authUser: User | null;
  customUser?: CustomUserAccount | null;
  brandName: string;
  onNotify: (msg: string) => void;
}

interface FreshCredentialsBanner {
  username: string;
  password: string;
  displayName: string;
  role: CustomUserRole;
  isReset: boolean;
}

export function MobileUsersAccessPanel({
  authUser,
  customUser,
  brandName,
  onNotify,
}: MobileUsersAccessPanelProps) {
  const [authTab, setAuthTab] = useState<'credentials' | 'google'>('credentials');

  // Shared invitation base URL
  const [shareBaseUrl, setShareBaseUrl] = useState<string>(() => detectDefaultShareBaseUrl());
  const [savingBaseUrl, setSavingBaseUrl] = useState(false);

  // Username & Password Accounts state
  const [customUsers, setCustomUsers] = useState<CustomUserAccount[]>([]);
  const [loadingCustom, setLoadingCustom] = useState(true);
  const [newUsername, setNewUsername] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(true);
  const [newDisplayName, setNewDisplayName] = useState('');
  const [newRole, setNewRole] = useState<CustomUserRole>('user');
  const [newOffice, setNewOffice] = useState('');
  const [newNotes, setNewNotes] = useState('');
  const [freshCreds, setFreshCreds] = useState<FreshCredentialsBanner | null>(null);

  // Inline password reset state
  const [resetTargetId, setResetTargetId] = useState<string | null>(null);
  const [resetPasswordValue, setResetPasswordValue] = useState('');
  const [showResetPassword, setShowResetPassword] = useState(true);

  // Google Email Accounts state (Firestore)
  const [googleUsers, setGoogleUsers] = useState<PortalUserAccessRecord[]>([]);
  const [loadingGoogle, setLoadingGoogle] = useState(true);
  const [email, setEmail] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [role, setRole] = useState<AssignedRole>('user');
  const [office, setOffice] = useState('');
  const [notes, setNotes] = useState('');

  const [busy, setBusy] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadCustomAccounts = useCallback(async () => {
    setLoadingCustom(true);
    setError(null);
    try {
      const list = await listCustomUsers();
      setCustomUsers(list);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'No se pudieron cargar los usuarios con contraseña.'
      );
    } finally {
      setLoadingCustom(false);
    }
  }, []);

  const loadGoogleAccounts = useCallback(async () => {
    if (!authUser) {
      setLoadingGoogle(false);
      return;
    }
    setLoadingGoogle(true);
    try {
      const [remoteUsers, remoteConfig] = await Promise.all([
        listAssignedPortalUsers(),
        fetchPortalAccessConfig().catch(() => null),
      ]);
      setGoogleUsers(remoteUsers);
      if (remoteConfig?.shareBaseUrl) {
        setShareBaseUrl(remoteConfig.shareBaseUrl);
      }
      // Keep server mirror synced so assigned Google Admins can manage custom accounts too
      void syncGoogleRoleMirrorToServer(
        remoteUsers.map((u) => ({ email: u.email, role: u.role, active: u.active }))
      );
    } catch (err) {
      if (authTab === 'google') {
        setError(
          err instanceof Error
            ? err.message
            : 'No se pudieron cargar las cuentas de Google autorizadas.'
        );
      }
    } finally {
      setLoadingGoogle(false);
    }
  }, [authUser, authTab]);

  useEffect(() => {
    void loadCustomAccounts();
  }, [loadCustomAccounts]);

  useEffect(() => {
    void loadGoogleAccounts();
  }, [loadGoogleAccounts]);

  const links = useMemo(() => buildPortalShareLinks(shareBaseUrl), [shareBaseUrl]);

  async function copyToClipboard(key: string, text: string, label: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      onNotify(`${label} copiado.`);
      window.setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 2200);
    } catch {
      setError('No se pudo copiar automáticamente; copia los datos manualmente.');
    }
  }

  async function handleSaveBaseUrl() {
    if (!authUser) {
      onNotify('URL base actualizada en esta sesión.');
      return;
    }
    setSavingBaseUrl(true);
    setError(null);
    try {
      const saved = await savePortalAccessConfig(shareBaseUrl, authUser);
      setShareBaseUrl(saved.shareBaseUrl);
      onNotify('URL base de invitaciones guardada en la nube.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar la URL base.');
    } finally {
      setSavingBaseUrl(false);
    }
  }

  // ---------------- Custom Username/Password Handlers ----------------
  async function handleCreateCustomUser(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const created = await createCustomUser({
        username: newUsername,
        password: newPassword,
        displayName: newDisplayName,
        role: newRole,
        office: newOffice,
        notes: newNotes,
      });
      setCustomUsers((prev) =>
        [...prev, created].sort((a, b) => a.username.localeCompare(b.username))
      );
      setFreshCreds({
        username: created.username,
        password: newPassword,
        displayName: created.displayName,
        role: created.role,
        isReset: false,
      });
      setNewUsername('');
      setNewPassword('');
      setNewDisplayName('');
      setNewRole('user');
      setNewOffice('');
      setNewNotes('');
      onNotify(`Usuario "${created.username}" creado. Ya puedes compartirle su acceso.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo crear el usuario.');
    } finally {
      setBusy(false);
    }
  }

  async function handleCustomRoleChange(u: CustomUserAccount, nextRole: CustomUserRole) {
    setBusy(true);
    setError(null);
    try {
      const updated = await updateCustomUser(u.id, { role: nextRole });
      setCustomUsers((prev) => prev.map((row) => (row.id === u.id ? updated : row)));
      onNotify(
        `Rol de ${u.username} actualizado a ${
          nextRole === 'admin' ? 'Administrador' : 'Usuario PDA'
        }.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo actualizar el rol.');
    } finally {
      setBusy(false);
    }
  }

  async function handleCustomToggleActive(u: CustomUserAccount) {
    setBusy(true);
    setError(null);
    try {
      const updated = await updateCustomUser(u.id, { active: !u.active });
      setCustomUsers((prev) => prev.map((row) => (row.id === u.id ? updated : row)));
      onNotify(
        updated.active
          ? `Acceso reactivado para ${u.username}.`
          : `Acceso suspendido para ${u.username}.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo actualizar el estado.');
    } finally {
      setBusy(false);
    }
  }

  async function handleSavePasswordReset(u: CustomUserAccount) {
    if (resetPasswordValue.length < 6) {
      setError('La nueva contraseña debe tener al menos 6 caracteres.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const updated = await updateCustomUser(u.id, { password: resetPasswordValue });
      setCustomUsers((prev) => prev.map((row) => (row.id === u.id ? updated : row)));
      setFreshCreds({
        username: updated.username,
        password: resetPasswordValue,
        displayName: updated.displayName,
        role: updated.role,
        isReset: true,
      });
      setResetTargetId(null);
      setResetPasswordValue('');
      onNotify(`Contraseña actualizada para "${updated.username}".`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo cambiar la contraseña.');
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteCustomUser(u: CustomUserAccount) {
    setBusy(true);
    setError(null);
    try {
      await deleteCustomUser(u.id);
      setCustomUsers((prev) => prev.filter((row) => row.id !== u.id));
      if (freshCreds?.username === u.username) setFreshCreds(null);
      onNotify(`Usuario "${u.username}" eliminado.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo eliminar el usuario.');
    } finally {
      setBusy(false);
    }
  }

  // ---------------- Google Account Handlers (Firestore) ----------------
  async function handleAssignGoogleUser(e: React.FormEvent) {
    e.preventDefault();
    if (!authUser) {
      setError('Inicia sesión con tu cuenta de Google Administrador para gestionar accesos de Google.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const saved = await upsertAssignedPortalUser(
        {
          email,
          displayName,
          role,
          office,
          notes,
          active: true,
        },
        authUser
      );
      const nextList = googleUsers.some((u) => u.id === saved.id)
        ? googleUsers.map((u) => (u.id === saved.id ? saved : u))
        : [...googleUsers, saved].sort((a, b) => a.email.localeCompare(b.email));
      setGoogleUsers(nextList);
      void syncGoogleRoleMirrorToServer(
        nextList.map((u) => ({ email: u.email, role: u.role, active: u.active }))
      );
      setEmail('');
      setDisplayName('');
      setRole('user');
      setOffice('');
      setNotes('');
      onNotify(
        `Correo ${saved.email} autorizado como ${
          saved.role === 'admin' ? 'Administrador' : 'Usuario PDA'
        }.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar el usuario de Google.');
    } finally {
      setBusy(false);
    }
  }

  async function handleGoogleRoleChange(u: PortalUserAccessRecord, nextRole: AssignedRole) {
    if (!authUser) return;
    setBusy(true);
    setError(null);
    try {
      await updateAssignedPortalUserFields(u.email, { role: nextRole }, authUser);
      const nextList = googleUsers.map((row) =>
        row.id === u.id ? { ...row, role: nextRole } : row
      );
      setGoogleUsers(nextList);
      void syncGoogleRoleMirrorToServer(
        nextList.map((item) => ({ email: item.email, role: item.role, active: item.active }))
      );
      onNotify(
        `Rol de ${u.displayName} actualizado a ${
          nextRole === 'admin' ? 'Administrador' : 'Usuario PDA'
        }.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo actualizar el rol.');
    } finally {
      setBusy(false);
    }
  }

  async function handleGoogleToggleActive(u: PortalUserAccessRecord) {
    if (!authUser) return;
    const nextActive = !u.active;
    setBusy(true);
    setError(null);
    try {
      await updateAssignedPortalUserFields(u.email, { active: nextActive }, authUser);
      const nextList = googleUsers.map((row) =>
        row.id === u.id ? { ...row, active: nextActive } : row
      );
      setGoogleUsers(nextList);
      void syncGoogleRoleMirrorToServer(
        nextList.map((item) => ({ email: item.email, role: item.role, active: item.active }))
      );
      onNotify(
        nextActive
          ? `Acceso reactivado para ${u.displayName}.`
          : `Acceso suspendido para ${u.displayName}.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo cambiar el estado.');
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteGoogleUser(u: PortalUserAccessRecord) {
    setBusy(true);
    setError(null);
    try {
      await deleteAssignedPortalUser(u.email);
      const nextList = googleUsers.filter((row) => row.id !== u.id);
      setGoogleUsers(nextList);
      void syncGoogleRoleMirrorToServer([
        ...nextList.map((item) => ({ email: item.email, role: item.role, active: item.active })),
        { email: u.email, role: 'user', active: false },
      ]);
      onNotify(`Correo ${u.email} eliminado.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo eliminar el usuario.');
    } finally {
      setBusy(false);
    }
  }

  const inputBase =
    'w-full min-h-[44px] rounded-xl border border-[#CBD5E1] bg-white px-3.5 py-2.5 text-sm font-medium text-[#072146] placeholder-[#94A3B8] focus:border-[#1973B8] focus:ring-2 focus:ring-[#1973B8]/15 focus:outline-none';

  const freshShareMessage = freshCreds
    ? `Hola ${freshCreds.displayName},\n\nTu acceso a ${brandName} (${
        freshCreds.role === 'admin' ? 'Administrador' : 'Usuario PDA'
      }) está listo:\n\nLiga: ${buildUsernameShareLink(shareBaseUrl, freshCreds.username)}\nUsuario: ${
        freshCreds.username
      }\nContraseña: ${freshCreds.password}\n\nSaludos.`
    : '';

  return (
    <div className="space-y-4">
      {/* Mode Switcher: Username/Password (Primary) vs Google Accounts */}
      <div className="bg-white rounded-2xl border border-[#E2E8F0] p-1.5 shadow-[0_2px_10px_rgba(7,33,70,0.05)] grid grid-cols-2 gap-1.5">
        <button
          type="button"
          onClick={() => {
            setAuthTab('credentials');
            setError(null);
          }}
          className={`min-h-[42px] rounded-xl px-3 text-xs font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer ${
            authTab === 'credentials'
              ? 'bg-[#072146] text-white shadow-sm'
              : 'text-[#475569] hover:bg-[#F8FAFC]'
          }`}
        >
          <KeyRound className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Usuario y Contraseña ({customUsers.length})</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setAuthTab('google');
            setError(null);
          }}
          className={`min-h-[42px] rounded-xl px-3 text-xs font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer ${
            authTab === 'google'
              ? 'bg-[#072146] text-white shadow-sm'
              : 'text-[#475569] hover:bg-[#F8FAFC]'
          }`}
        >
          <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Cuentas Google ({googleUsers.length + 1})</span>
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-700 break-words">
          {error}
        </div>
      )}

      {authTab === 'credentials' ? (
        <>
          {/* Freshly Created / Reset Credentials Ready-to-Share Card */}
          {freshCreds && (
            <div className="rounded-2xl border-2 border-[#2DCCCD] bg-[#E6F9F9] p-4 sm:p-5 space-y-3 shadow-sm">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="text-xs font-bold uppercase tracking-wider text-[#028484]">
                    {freshCreds.isReset ? 'Contraseña actualizada' : 'Usuario listo para entregar'}
                  </div>
                  <div className="text-sm font-bold text-[#072146] mt-0.5">
                    {freshCreds.displayName} (
                    {freshCreds.role === 'admin' ? 'Administrador' : 'Usuario PDA'})
                  </div>
                  <p className="text-xs text-[#475569] mt-0.5">
                    Comparte estas credenciales ahora. Por seguridad, la contraseña se guarda cifrada
                    y no vuelve a mostrarse después de cerrar este aviso.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setFreshCreds(null)}
                  aria-label="Cerrar aviso de credenciales"
                  className="p-1.5 rounded-lg text-[#475569] hover:bg-white/70 cursor-pointer"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 bg-white rounded-xl border border-[#2DCCCD]/40 p-3">
                <div>
                  <div className="text-[11px] font-semibold text-[#64748B]">Usuario</div>
                  <div className="font-mono text-sm font-bold text-[#072146] select-all">
                    {freshCreds.username}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] font-semibold text-[#64748B]">Contraseña</div>
                  <div className="font-mono text-sm font-bold text-[#028484] select-all">
                    {freshCreds.password}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    void copyToClipboard(
                      'fresh-creds',
                      freshShareMessage,
                      `Acceso de ${freshCreds.username}`
                    )
                  }
                  className="min-h-[40px] px-3.5 rounded-xl bg-[#072146] text-white text-xs font-bold inline-flex items-center gap-1.5 hover:bg-[#0B2E5E] cursor-pointer"
                >
                  {copiedKey === 'fresh-creds' ? (
                    <Check className="h-3.5 w-3.5 text-[#2DCCCD]" aria-hidden="true" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  {copiedKey === 'fresh-creds' ? 'Copiado' : 'Copiar usuario, clave y liga'}
                </button>

                <a
                  href={buildWhatsAppShareUrl(freshShareMessage)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[40px] px-3.5 rounded-xl bg-white border border-[#CBD5E1] text-[#072146] text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-[#F8FAFC]"
                >
                  <MessageCircle className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                  WhatsApp
                </a>

                <a
                  href={buildMailtoShareUrl({
                    subject: `${brandName} — Tu usuario de acceso PDA`,
                    body: freshShareMessage,
                  })}
                  className="min-h-[40px] px-3.5 rounded-xl bg-white border border-[#CBD5E1] text-[#072146] text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-[#F8FAFC]"
                >
                  <Mail className="h-3.5 w-3.5 text-[#1973B8]" aria-hidden="true" />
                  Correo
                </a>
              </div>
            </div>
          )}

          {/* Create Username & Password User Form Card */}
          <form
            onSubmit={(e) => void handleCreateCustomUser(e)}
            className="bg-white rounded-2xl border border-[#E2E8F0] shadow-[0_2px_10px_rgba(7,33,70,0.06)] p-4 sm:p-5 space-y-4"
          >
            <div className="flex items-start gap-2.5">
              <div className="h-9 w-9 rounded-xl bg-[#EBF5FF] text-[#1973B8] flex items-center justify-center shrink-0">
                <UserPlus className="h-4 w-4" aria-hidden="true" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-[#072146]">
                  Crear Usuario con Acceso Directo
                </h2>
                <p className="text-xs text-[#64748B] mt-0.5">
                  Asigna un usuario y contraseña para que puedan entrar directamente a la app sin
                  necesitar cuenta de Google.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#475569] mb-1">
                  Usuario para ingresar *
                </label>
                <input
                  type="text"
                  required
                  minLength={3}
                  maxLength={40}
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  value={newUsername}
                  onChange={(e) => setNewUsername(normalizeUsernameInput(e.target.value))}
                  placeholder="Ej. rdominguez o ops.veracruz"
                  className={`${inputBase} font-mono`}
                />
                <div className="text-[11px] text-[#94A3B8] mt-1">
                  Minúsculas, números, punto, guion o guion bajo (3 a 40 caracteres).
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#475569] mb-1">
                  Contraseña *
                </label>
                <div className="flex gap-1.5">
                  <div className="relative flex-1">
                    <input
                      type={showNewPassword ? 'text' : 'password'}
                      required
                      minLength={6}
                      maxLength={128}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="Mín. 6 caracteres"
                      className={`${inputBase} font-mono pr-10`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowNewPassword((prev) => !prev)}
                      aria-label={showNewPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                      className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-[#64748B] hover:text-[#072146] cursor-pointer"
                    >
                      {showNewPassword ? (
                        <EyeOff className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <Eye className="h-4 w-4" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setNewPassword(generateSuggestedPassword(10));
                      setShowNewPassword(true);
                    }}
                    title="Generar contraseña segura"
                    className="min-h-[44px] px-3 rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] text-[#072146] text-xs font-bold inline-flex items-center gap-1 hover:bg-[#EBF5FF] hover:border-[#1973B8] whitespace-nowrap cursor-pointer"
                  >
                    <Sparkles className="h-3.5 w-3.5 text-[#1973B8]" aria-hidden="true" />
                    Generar
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#475569] mb-1">
                  Nombre completo *
                </label>
                <input
                  type="text"
                  required
                  maxLength={120}
                  value={newDisplayName}
                  onChange={(e) => setNewDisplayName(e.target.value)}
                  placeholder="Ej. Rafael Domínguez"
                  className={inputBase}
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#475569] mb-1">
                  Nivel de acceso *
                </label>
                <select
                  value={newRole}
                  onChange={(e) => setNewRole(e.target.value as CustomUserRole)}
                  className={`${inputBase} cursor-pointer`}
                >
                  <option value="user">Usuario PDA (Generar, guardar y descargar PDF)</option>
                  <option value="admin">Administrador (Control total + Usuarios + Opciones)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#475569] mb-1">
                  Puerto / Oficina (opcional)
                </label>
                <input
                  type="text"
                  maxLength={120}
                  value={newOffice}
                  onChange={(e) => setNewOffice(e.target.value)}
                  placeholder="Ej. Coatzacoalcos / Veracruz"
                  className={inputBase}
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#475569] mb-1">
                  Notas (opcional)
                </label>
                <input
                  type="text"
                  maxLength={300}
                  value={newNotes}
                  onChange={(e) => setNewNotes(e.target.value)}
                  placeholder="Ej. Boarding Agent / Operaciones"
                  className={inputBase}
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={busy}
              className="w-full sm:w-auto min-h-[44px] px-5 rounded-xl bg-[#1973B8] text-white text-sm font-bold inline-flex items-center justify-center gap-2 hover:bg-[#1464A5] disabled:opacity-60 whitespace-nowrap cursor-pointer"
            >
              {busy ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <UserPlus className="h-4 w-4" aria-hidden="true" />
              )}
              Crear Usuario
            </button>
          </form>

          {/* Directory of Username/Password Accounts */}
          <div className="bg-white rounded-2xl border border-[#E2E8F0] shadow-[0_2px_10px_rgba(7,33,70,0.06)] overflow-hidden">
            <div className="px-4 sm:px-5 py-4 border-b border-[#F1F5F9] flex items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-[#072146]">
                  Usuarios Creados ({customUsers.length})
                </h2>
                <p className="text-xs text-[#64748B]">
                  Cambia contraseñas, modifica permisos o suspende el acceso en cualquier momento.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void loadCustomAccounts()}
                aria-label="Actualizar usuarios"
                className="min-h-[40px] min-w-[40px] rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] text-[#475569] hover:text-[#072146] flex items-center justify-center cursor-pointer"
              >
                <RefreshCw className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            {loadingCustom ? (
              <div className="py-10 flex items-center justify-center gap-2 text-xs text-[#64748B]">
                <Loader2 className="h-4 w-4 animate-spin text-[#1973B8]" aria-hidden="true" />
                Cargando usuarios...
              </div>
            ) : customUsers.length === 0 ? (
              <div className="p-6 text-center text-xs text-[#64748B]">
                Todavía no has creado usuarios con contraseña. Crea el primero arriba para entregarle
                su usuario y clave de acceso.
              </div>
            ) : (
              <div className="divide-y divide-[#F1F5F9]">
                {customUsers.map((u) => {
                  const directUrl = buildUsernameShareLink(shareBaseUrl, u.username);
                  const isOwnCustomAccount = Boolean(customUser && customUser.id === u.id);
                  const isResetting = resetTargetId === u.id;

                  return (
                    <div
                      key={u.id}
                      className={`p-4 sm:px-5 space-y-3 ${u.active ? '' : 'opacity-65 bg-[#F8FAFC]'}`}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-sm font-bold text-[#072146] flex flex-wrap items-center gap-1.5">
                            <span>{u.displayName}</span>
                            <span className="text-xs font-semibold text-[#1973B8]">
                              · {u.role === 'admin' ? 'Administrador' : 'Usuario PDA'}
                            </span>
                            {isOwnCustomAccount && (
                              <span className="text-xs font-semibold text-[#028484]">
                                · Tu sesión
                              </span>
                            )}
                            {!u.active && (
                              <span className="text-xs font-semibold text-rose-600">
                                · Suspendido
                              </span>
                            )}
                          </div>
                          <div className="font-mono text-xs text-[#475569] mt-0.5">
                            Usuario: <strong className="text-[#072146]">{u.username}</strong>
                          </div>
                          {(u.office || u.notes) && (
                            <div className="text-xs text-[#94A3B8] mt-0.5">
                              {[u.office, u.notes].filter(Boolean).join(' · ')}
                            </div>
                          )}
                          {u.lastLoginAt && (
                            <div className="text-[11px] text-[#94A3B8] mt-0.5">
                              Último ingreso:{' '}
                              {new Date(u.lastLoginAt).toLocaleString('es-MX', {
                                dateStyle: 'short',
                                timeStyle: 'short',
                              })}
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            void copyToClipboard(
                              `cu-${u.id}`,
                              directUrl,
                              `Liga de ${u.username}`
                            )
                          }
                          className="min-h-[38px] px-3 rounded-xl bg-[#EBF5FF] text-[#1973B8] text-xs font-bold inline-flex items-center gap-1.5 hover:bg-[#D7ECFF] whitespace-nowrap cursor-pointer"
                        >
                          {copiedKey === `cu-${u.id}` ? (
                            <Check className="h-3.5 w-3.5" aria-hidden="true" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                          {copiedKey === `cu-${u.id}` ? 'Copiada' : 'Copiar liga'}
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            if (isResetting) {
                              setResetTargetId(null);
                              setResetPasswordValue('');
                            } else {
                              setResetTargetId(u.id);
                              setResetPasswordValue('');
                              setShowResetPassword(true);
                            }
                          }}
                          className="min-h-[38px] px-3 rounded-xl border border-[#E2E8F0] bg-white text-[#072146] text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-[#F8FAFC] whitespace-nowrap cursor-pointer"
                        >
                          <KeyRound className="h-3.5 w-3.5 text-[#1973B8]" aria-hidden="true" />
                          {isResetting ? 'Cancelar' : 'Cambiar clave'}
                        </button>

                        {!isOwnCustomAccount && (
                          <>
                            <select
                              aria-label={`Cambiar rol de ${u.username}`}
                              disabled={busy}
                              value={u.role}
                              onChange={(e) =>
                                void handleCustomRoleChange(u, e.target.value as CustomUserRole)
                              }
                              className="min-h-[38px] rounded-xl border border-[#CBD5E1] bg-white px-2.5 text-xs font-semibold text-[#072146] cursor-pointer"
                            >
                              <option value="user">Usuario PDA</option>
                              <option value="admin">Admin</option>
                            </select>

                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleCustomToggleActive(u)}
                              title={u.active ? 'Suspender acceso' : 'Reactivar acceso'}
                              className="min-h-[38px] min-w-[38px] rounded-xl border border-[#E2E8F0] bg-white flex items-center justify-center hover:bg-[#F8FAFC] cursor-pointer"
                            >
                              {u.active ? (
                                <PauseCircle className="h-4 w-4 text-amber-600" aria-hidden="true" />
                              ) : (
                                <PlayCircle className="h-4 w-4 text-[#028484]" aria-hidden="true" />
                              )}
                            </button>

                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleDeleteCustomUser(u)}
                              title={`Eliminar a ${u.username}`}
                              className="min-h-[38px] min-w-[38px] rounded-xl border border-rose-200 bg-rose-50 text-rose-600 flex items-center justify-center hover:bg-rose-100 cursor-pointer"
                            >
                              <Trash2 className="h-4 w-4" aria-hidden="true" />
                            </button>
                          </>
                        )}
                      </div>

                      {/* Inline Password Reset Form */}
                      {isResetting && (
                        <div className="rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] p-3 flex flex-col sm:flex-row gap-2">
                          <div className="relative flex-1">
                            <input
                              type={showResetPassword ? 'text' : 'password'}
                              value={resetPasswordValue}
                              onChange={(e) => setResetPasswordValue(e.target.value)}
                              placeholder="Nueva contraseña (mín. 6 caracteres)"
                              className={`${inputBase} font-mono pr-10`}
                            />
                            <button
                              type="button"
                              onClick={() => setShowResetPassword((p) => !p)}
                              aria-label="Mostrar u ocultar nueva contraseña"
                              className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-[#64748B] cursor-pointer"
                            >
                              {showResetPassword ? (
                                <EyeOff className="h-4 w-4" aria-hidden="true" />
                              ) : (
                                <Eye className="h-4 w-4" aria-hidden="true" />
                              )}
                            </button>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setResetPasswordValue(generateSuggestedPassword(10));
                              setShowResetPassword(true);
                            }}
                            className="min-h-[44px] px-3 rounded-xl border border-[#CBD5E1] bg-white text-[#072146] text-xs font-bold inline-flex items-center justify-center gap-1 hover:bg-[#EBF5FF] whitespace-nowrap cursor-pointer"
                          >
                            <Sparkles className="h-3.5 w-3.5 text-[#1973B8]" aria-hidden="true" />
                            Generar
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleSavePasswordReset(u)}
                            className="min-h-[44px] px-4 rounded-xl bg-[#072146] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 hover:bg-[#0B2E5E] disabled:opacity-60 whitespace-nowrap cursor-pointer"
                          >
                            <Save className="h-3.5 w-3.5" aria-hidden="true" />
                            Guardar clave
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </>
      ) : (
        <>
          {!authUser && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-800">
              Para autorizar o editar correos de Google en Firebase, inicia sesión con tu cuenta de
              Google Administrador. Los usuarios con <strong>Usuario y Contraseña</strong> de la
              pestaña anterior funcionan directamente sin Google.
            </div>
          )}

          {/* Add Google Email User Form Card */}
          <form
            onSubmit={(e) => void handleAssignGoogleUser(e)}
            className="bg-white rounded-2xl border border-[#E2E8F0] shadow-[0_2px_10px_rgba(7,33,70,0.06)] p-4 sm:p-5 space-y-4"
          >
            <div className="flex items-start gap-2.5">
              <div className="h-9 w-9 rounded-xl bg-[#EBF5FF] text-[#1973B8] flex items-center justify-center shrink-0">
                <UserPlus className="h-4 w-4" aria-hidden="true" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-[#072146]">Autorizar Cuenta de Google</h2>
                <p className="text-xs text-[#64748B] mt-0.5">
                  Opcional: permite que usuarios con correo Gmail / Google Workspace ingresen usando
                  el botón de Google.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#475569] mb-1">
                  Correo de Google *
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="operaciones@empresa.com"
                  className={inputBase}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#475569] mb-1">
                  Nombre completo *
                </label>
                <input
                  type="text"
                  required
                  maxLength={120}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Ej. Rafael Domínguez"
                  className={inputBase}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#475569] mb-1">
                  Nivel de acceso *
                </label>
                <select
                  value={role}
                  onChange={(e) => setRole(e.target.value as AssignedRole)}
                  className={`${inputBase} cursor-pointer`}
                >
                  <option value="user">Usuario PDA (Generar, guardar y descargar PDF)</option>
                  <option value="admin">Administrador (Control total + Sheets + Usuarios)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#475569] mb-1">
                  Puerto / Oficina (opcional)
                </label>
                <input
                  type="text"
                  maxLength={120}
                  value={office}
                  onChange={(e) => setOffice(e.target.value)}
                  placeholder="Ej. Coatzacoalcos / Veracruz"
                  className={inputBase}
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-[#475569] mb-1">
                  Notas (opcional)
                </label>
                <input
                  type="text"
                  maxLength={300}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Ej. Boarding Agent / Operaciones"
                  className={inputBase}
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={busy || !authUser}
              className="w-full sm:w-auto min-h-[44px] px-5 rounded-xl bg-[#1973B8] text-white text-sm font-bold inline-flex items-center justify-center gap-2 hover:bg-[#1464A5] disabled:opacity-60 whitespace-nowrap cursor-pointer"
            >
              {busy ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <UserPlus className="h-4 w-4" aria-hidden="true" />
              )}
              Guardar y Autorizar Correo
            </button>
          </form>

          {/* Authorized Google Users Directory Card */}
          <div className="bg-white rounded-2xl border border-[#E2E8F0] shadow-[0_2px_10px_rgba(7,33,70,0.06)] overflow-hidden">
            <div className="px-4 sm:px-5 py-4 border-b border-[#F1F5F9] flex items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-[#072146]">
                  Cuentas de Google Autorizadas ({googleUsers.length + 1})
                </h2>
                <p className="text-xs text-[#64748B]">
                  Comparte su liga de acceso, cambia su rol o suspende el ingreso al instante.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void loadGoogleAccounts()}
                aria-label="Actualizar lista de cuentas Google"
                className="min-h-[40px] min-w-[40px] rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] text-[#475569] hover:text-[#072146] flex items-center justify-center cursor-pointer"
              >
                <RefreshCw className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            {/* Primary Admin Row */}
            <div className="px-4 sm:px-5 py-3.5 bg-[#F8FAFC] border-b border-[#E2E8F0] flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-[#1973B8] shrink-0" aria-hidden="true" />
                  <span className="text-sm font-bold text-[#072146]">Administrador Principal</span>
                  <span className="text-[11px] font-semibold text-[#028484]">· Permanente</span>
                </div>
                <div className="font-mono text-xs text-[#64748B] truncate mt-0.5">
                  {PRIMARY_ADMIN_EMAIL}
                </div>
              </div>
            </div>

            {loadingGoogle ? (
              <div className="py-10 flex items-center justify-center gap-2 text-xs text-[#64748B]">
                <Loader2 className="h-4 w-4 animate-spin text-[#1973B8]" aria-hidden="true" />
                Cargando cuentas Google...
              </div>
            ) : googleUsers.length === 0 ? (
              <div className="p-6 text-center text-xs text-[#64748B]">
                Aún no hay correos de Google adicionales autorizados.
              </div>
            ) : (
              <div className="divide-y divide-[#F1F5F9]">
                {googleUsers.map((u) => {
                  const personalLinks = buildPortalShareLinks(shareBaseUrl, u.email);
                  const directUrl =
                    u.role === 'admin'
                      ? personalLinks.adminUrl
                      : personalLinks.personalUserUrl || personalLinks.userUrl;
                  const personalMailto = buildMailtoShareUrl({
                    to: u.email,
                    subject: `${brandName} — Tu acceso PDA (${
                      u.role === 'admin' ? 'Administrador' : 'Usuario'
                    })`,
                    body: `Hola ${u.displayName},\n\nYa tienes acceso autorizado a ${brandName} como ${
                      u.role === 'admin' ? 'Administrador' : 'Usuario PDA'
                    }.\n\nIngresa con tu cuenta de Google (${u.email}):\n${directUrl}\n\nSaludos.`,
                  });
                  const personalWhatsApp = buildWhatsAppShareUrl(
                    `Hola ${u.displayName}, ya tienes acceso a ${brandName}. Entra aquí con tu correo ${u.email}:\n${directUrl}`
                  );
                  const isPrimaryRow = u.email === PRIMARY_ADMIN_EMAIL;

                  return (
                    <div
                      key={u.id}
                      className={`p-4 sm:px-5 space-y-3 ${u.active ? '' : 'opacity-60 bg-[#F8FAFC]'}`}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-sm font-bold text-[#072146] flex flex-wrap items-center gap-1.5">
                            <span>{u.displayName}</span>
                            <span className="text-xs font-semibold text-[#1973B8]">
                              · {u.role === 'admin' ? 'Administrador' : 'Usuario PDA'}
                            </span>
                            {!u.active && (
                              <span className="text-xs font-semibold text-rose-600">
                                · Suspendido
                              </span>
                            )}
                          </div>
                          <div className="font-mono text-xs text-[#64748B] truncate">{u.email}</div>
                          {(u.office || u.notes) && (
                            <div className="text-xs text-[#94A3B8] mt-0.5">
                              {[u.office, u.notes].filter(Boolean).join(' · ')}
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            void copyToClipboard(`u-${u.id}`, directUrl, `Liga de ${u.displayName}`)
                          }
                          className="min-h-[38px] px-3 rounded-xl bg-[#EBF5FF] text-[#1973B8] text-xs font-bold inline-flex items-center gap-1.5 hover:bg-[#D7ECFF] whitespace-nowrap cursor-pointer"
                        >
                          {copiedKey === `u-${u.id}` ? (
                            <Check className="h-3.5 w-3.5" aria-hidden="true" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                          {copiedKey === `u-${u.id}` ? 'Copiada' : 'Copiar liga'}
                        </button>

                        <a
                          href={personalMailto}
                          className="min-h-[38px] px-3 rounded-xl border border-[#E2E8F0] bg-white text-[#072146] text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-[#F8FAFC] whitespace-nowrap"
                        >
                          <Mail className="h-3.5 w-3.5 text-[#1973B8]" aria-hidden="true" />
                          Correo
                        </a>

                        <a
                          href={personalWhatsApp}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="min-h-[38px] px-3 rounded-xl border border-[#E2E8F0] bg-white text-[#072146] text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-[#F8FAFC] whitespace-nowrap"
                        >
                          <MessageCircle className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                          WhatsApp
                        </a>

                        {!isPrimaryRow && authUser && (
                          <>
                            <select
                              aria-label={`Cambiar rol de ${u.displayName}`}
                              disabled={busy}
                              value={u.role}
                              onChange={(e) =>
                                void handleGoogleRoleChange(u, e.target.value as AssignedRole)
                              }
                              className="min-h-[38px] rounded-xl border border-[#CBD5E1] bg-white px-2.5 text-xs font-semibold text-[#072146] cursor-pointer"
                            >
                              <option value="user">Usuario PDA</option>
                              <option value="admin">Admin</option>
                            </select>

                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleGoogleToggleActive(u)}
                              title={u.active ? 'Suspender acceso' : 'Reactivar acceso'}
                              className="min-h-[38px] min-w-[38px] rounded-xl border border-[#E2E8F0] bg-white flex items-center justify-center hover:bg-[#F8FAFC] cursor-pointer"
                            >
                              {u.active ? (
                                <PauseCircle className="h-4 w-4 text-amber-600" aria-hidden="true" />
                              ) : (
                                <PlayCircle className="h-4 w-4 text-[#028484]" aria-hidden="true" />
                              )}
                            </button>

                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleDeleteGoogleUser(u)}
                              title={`Eliminar a ${u.email}`}
                              className="min-h-[38px] min-w-[38px] rounded-xl border border-rose-200 bg-rose-50 text-rose-600 flex items-center justify-center hover:bg-rose-100 cursor-pointer"
                            >
                              <Trash2 className="h-4 w-4" aria-hidden="true" />
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </>
      )}

      {/* Shareable General Links Card */}
      <div className="bg-white rounded-2xl border border-[#E2E8F0] shadow-[0_2px_10px_rgba(7,33,70,0.06)] p-4 sm:p-5 space-y-4">
        <div className="flex items-center gap-2 text-sm font-bold text-[#072146]">
          <Link2 className="h-4 w-4 text-[#1973B8]" aria-hidden="true" />
          Ligas de Acceso de la App
        </div>

        <div className="flex flex-col sm:flex-row gap-2">
          <input
            type="url"
            value={shareBaseUrl}
            onChange={(e) => setShareBaseUrl(e.target.value)}
            placeholder="https://..."
            className={`${inputBase} font-mono text-xs flex-1`}
          />
          <button
            type="button"
            disabled={savingBaseUrl}
            onClick={() => void handleSaveBaseUrl()}
            className="min-h-[44px] px-4 rounded-xl bg-[#072146] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 hover:bg-[#0B2E5E] disabled:opacity-60 whitespace-nowrap cursor-pointer"
          >
            {savingBaseUrl ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Save className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            Guardar URL
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 space-y-2">
            <div className="text-xs font-bold text-[#1973B8]">Liga para Usuarios PDA</div>
            <div className="font-mono text-[11px] text-[#475569] break-all select-all">
              {links.userUrl}
            </div>
            <button
              type="button"
              onClick={() => void copyToClipboard('general-user', links.userUrl, 'Liga Usuarios')}
              className="min-h-[38px] px-3 rounded-xl bg-[#1973B8] text-white text-xs font-bold inline-flex items-center gap-1.5 hover:bg-[#1464A5] cursor-pointer"
            >
              {copiedKey === 'general-user' ? (
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              {copiedKey === 'general-user' ? 'Copiada' : 'Copiar liga Usuarios'}
            </button>
          </div>

          <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 space-y-2">
            <div className="text-xs font-bold text-[#072146]">Liga Administrador</div>
            <div className="font-mono text-[11px] text-[#475569] break-all select-all">
              {links.adminUrl}
            </div>
            <button
              type="button"
              onClick={() => void copyToClipboard('general-admin', links.adminUrl, 'Liga Admin')}
              className="min-h-[38px] px-3 rounded-xl bg-[#072146] text-white text-xs font-bold inline-flex items-center gap-1.5 hover:bg-[#0B2E5E] cursor-pointer"
            >
              {copiedKey === 'general-admin' ? (
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              {copiedKey === 'general-admin' ? 'Copiada' : 'Copiar liga Admin'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
