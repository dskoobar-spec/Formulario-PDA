import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  Globe,
  Link2,
  Loader2,
  Mail,
  MessageCircle,
  PauseCircle,
  PlayCircle,
  Save,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserPlus,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import {
  buildMailtoShareUrl,
  buildPortalShareLinks,
  buildWhatsAppShareUrl,
  DEFAULT_GITHUB_PAGES_URL,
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

interface AdminUsersAccessPanelProps {
  authUser: User | null;
  brandName: string;
  onNotify?: (msg: string) => void;
}

export function AdminUsersAccessPanel({
  authUser,
  brandName,
  onNotify,
}: AdminUsersAccessPanelProps) {
  const [users, setUsers] = useState<PortalUserAccessRecord[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(true);
  const [shareBaseUrl, setShareBaseUrl] = useState<string>(() => detectDefaultShareBaseUrl());
  const [savingBaseUrl, setSavingBaseUrl] = useState(false);

  // New user form
  const [email, setEmail] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [role, setRole] = useState<AssignedRole>('user');
  const [office, setOffice] = useState('');
  const [notes, setNotes] = useState('');

  const [busy, setBusy] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadUsersAndConfig = useCallback(async () => {
    if (!authUser) {
      setLoadingUsers(false);
      return;
    }
    setLoadingUsers(true);
    setError(null);
    try {
      const [remoteUsers, remoteConfig] = await Promise.all([
        listAssignedPortalUsers(),
        fetchPortalAccessConfig().catch(() => null),
      ]);
      setUsers(remoteUsers);
      if (remoteConfig?.shareBaseUrl) {
        setShareBaseUrl(remoteConfig.shareBaseUrl);
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'No se pudieron cargar los usuarios autorizados desde la nube.'
      );
    } finally {
      setLoadingUsers(false);
    }
  }, [authUser]);

  useEffect(() => {
    void loadUsersAndConfig();
  }, [loadUsersAndConfig]);

  const links = useMemo(() => buildPortalShareLinks(shareBaseUrl), [shareBaseUrl]);

  async function copyToClipboard(key: string, text: string, label: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setMessage(`${label} copiada al portapapeles.`);
      onNotify?.(`${label} copiada.`);
      window.setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 2200);
    } catch {
      setError('No se pudo copiar automáticamente; selecciona y copia la liga manualmente.');
    }
  }

  async function handleSaveBaseUrl(nextUrl?: string) {
    if (!authUser) return;
    const targetUrl = nextUrl ?? shareBaseUrl;
    setSavingBaseUrl(true);
    setError(null);
    setMessage(null);
    try {
      const saved = await savePortalAccessConfig(targetUrl, authUser);
      setShareBaseUrl(saved.shareBaseUrl);
      setMessage('URL base para compartir guardada en la nube.');
      onNotify?.('URL base de ligas actualizada.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar la URL base.');
    } finally {
      setSavingBaseUrl(false);
    }
  }

  async function handleAssignUser(e: React.FormEvent) {
    e.preventDefault();
    if (!authUser) {
      setError('Inicia sesión como Administrador para asignar usuarios.');
      return;
    }
    setBusy(true);
    setError(null);
    setMessage(null);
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
      setUsers((prev) => {
        const exists = prev.some((u) => u.id === saved.id);
        const next = exists ? prev.map((u) => (u.id === saved.id ? saved : u)) : [...prev, saved];
        return next.sort((a, b) => a.email.localeCompare(b.email));
      });
      setEmail('');
      setDisplayName('');
      setRole('user');
      setOffice('');
      setNotes('');
      const okMsg = `Usuario ${saved.email} asignado como ${
        saved.role === 'admin' ? 'Administrador' : 'Vista Usuario'
      }. Ya puedes enviarle su liga de acceso.`;
      setMessage(okMsg);
      onNotify?.(`Usuario ${saved.email} autorizado.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo asignar el usuario.');
    } finally {
      setBusy(false);
    }
  }

  async function handleRoleToggle(u: PortalUserAccessRecord, nextRole: AssignedRole) {
    if (!authUser) return;
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      await updateAssignedPortalUserFields(u.email, { role: nextRole }, authUser);
      setUsers((prev) => prev.map((row) => (row.id === u.id ? { ...row, role: nextRole } : row)));
      setMessage(
        `Rol de ${u.email} actualizado a ${nextRole === 'admin' ? 'Administrador' : 'Vista Usuario'}.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo cambiar el rol.');
    } finally {
      setBusy(false);
    }
  }

  async function handleActiveToggle(u: PortalUserAccessRecord) {
    if (!authUser) return;
    const nextActive = !u.active;
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      await updateAssignedPortalUserFields(u.email, { active: nextActive }, authUser);
      setUsers((prev) =>
        prev.map((row) => (row.id === u.id ? { ...row, active: nextActive } : row))
      );
      setMessage(
        nextActive
          ? `Acceso reactivado para ${u.email}.`
          : `Acceso suspendido para ${u.email}.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo cambiar el estado.');
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteUser(u: PortalUserAccessRecord) {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      await deleteAssignedPortalUser(u.email);
      setUsers((prev) => prev.filter((row) => row.id !== u.id));
      setMessage(`Usuario ${u.email} eliminado de la lista de accesos.`);
      onNotify?.(`Usuario ${u.email} eliminado.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo eliminar el usuario.');
    } finally {
      setBusy(false);
    }
  }

  const publicShareMailto = buildMailtoShareUrl({
    subject: `${brandName} — Liga de Vista Pública (Tarifarios)`,
    body: `Hola,\n\nComparto la liga de Vista Pública para consultar los tarifarios portuarios, servicios y acuerdos públicos de ${brandName}:\n\n${links.publicUrl}\n\nNo requiere inicio de sesión (acceso de solo lectura).\n\nSaludos.`,
  });

  const publicShareWhatsApp = buildWhatsAppShareUrl(
    `Hola, comparto la liga de Vista Pública de ${brandName} (solo consulta de tarifas y acuerdos):\n${links.publicUrl}`
  );

  const userShareMailto = buildMailtoShareUrl({
    subject: `${brandName} — Liga de Acceso Vista Usuario (PDA y Tarifas)`,
    body: `Hola,\n\nComparto la liga de acceso de Vista Usuario para operar la Calculadora PDA, Control PDA y consulta de tarifas en ${brandName}:\n\n${links.userUrl}\n\nInicia sesión con tu correo de Google autorizado por el Administrador.\n\nSaludos.`,
  });

  const userShareWhatsApp = buildWhatsAppShareUrl(
    `Hola, comparto tu liga de acceso de Vista Usuario en ${brandName} (inicia sesión con tu correo Google autorizado):\n${links.userUrl}`
  );

  return (
    <div className="space-y-6">
      {message && (
        <div className="rounded-xl border border-[#2DD4BF]/40 bg-[#2DD4BF]/10 px-4 py-3 text-xs text-[#2DD4BF]">
          {message}
        </div>
      )}
      {error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-200 break-words">
          {error}
        </div>
      )}

      {/* SECTION 1: SHAREABLE PORTAL LINKS */}
      <div className="rounded-2xl border border-[#C6A15B]/30 bg-[#0C131D] p-5 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-white/10 pb-4">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] text-[#C6A15B]">
              <Link2 className="h-4 w-4" aria-hidden="true" />
              Ligas de Acceso para Enviar
            </div>
            <h3 className="mt-1 font-display text-lg font-semibold text-white">
              Vista Pública, Vista Usuario y Administrador
            </h3>
            <p className="text-xs text-[#8FA0B5]">
              Copia o envía directamente la liga según el nivel de acceso. La Liga Pública bloquea
              el cambio de rol y no requiere login; la Liga Usuario valida el correo Google en la
              nube contra tu lista de usuarios asignados.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShareBaseUrl(DEFAULT_GITHUB_PAGES_URL)}
              className="rounded-lg border border-white/15 bg-[#070B10] px-3 py-1.5 text-[11px] font-medium text-[#CBD5E1] hover:border-[#C6A15B]/50 hover:text-white cursor-pointer"
            >
              Usar GitHub Pages
            </button>
            <button
              type="button"
              onClick={() => setShareBaseUrl(detectDefaultShareBaseUrl())}
              className="rounded-lg border border-white/15 bg-[#070B10] px-3 py-1.5 text-[11px] font-medium text-[#CBD5E1] hover:border-[#C6A15B]/50 hover:text-white cursor-pointer"
            >
              Usar URL actual
            </button>
          </div>
        </div>

        {/* Base URL Input */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-end gap-2.5">
          <div className="flex-1">
            <label
              htmlFor="share-base-url-input"
              className="block text-[11px] font-semibold uppercase tracking-wider text-[#8FA0B5] mb-1"
            >
              URL base donde está publicado el portal
            </label>
            <input
              id="share-base-url-input"
              type="url"
              value={shareBaseUrl}
              onChange={(e) => setShareBaseUrl(e.target.value)}
              placeholder="https://dskoobar-spec.github.io/Iss-Tarifas/"
              className="w-full rounded-lg border border-white/15 bg-[#070B10] px-3 py-2 font-mono text-xs text-white focus:border-[#C6A15B] focus:outline-none"
            />
          </div>
          <button
            type="button"
            disabled={savingBaseUrl}
            onClick={() => void handleSaveBaseUrl()}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#C6A15B] px-4 py-2 text-xs font-semibold text-[#070B10] hover:bg-[#D5B26E] cursor-pointer disabled:opacity-60 shrink-0"
          >
            {savingBaseUrl ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Save className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            Guardar URL base
          </button>
        </div>

        {/* 3 Link Cards */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {/* Card 1: Public View Link */}
          <div className="rounded-xl border border-[#2DD4BF]/30 bg-[#070B10] p-4 flex flex-col justify-between gap-3">
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#2DD4BF]">
                <Globe className="h-4 w-4" aria-hidden="true" />
                Liga de Vista Pública
              </div>
              <p className="text-[11px] text-[#8FA0B5]">
                Para clientes y consultas externas. Solo lectura de tarifas y acuerdos públicos; no
                muestra PDA ni selector de roles.
              </p>
              <div className="rounded-lg border border-white/10 bg-[#0C131D] px-2.5 py-2 font-mono text-[11px] text-white break-all select-all">
                {links.publicUrl}
              </div>
            </div>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => void copyToClipboard('public', links.publicUrl, 'Liga Vista Pública')}
                className="inline-flex items-center gap-1 rounded-lg bg-[#2DD4BF] px-3 py-1.5 text-[11px] font-semibold text-[#070B10] hover:bg-[#5EEAD4] cursor-pointer"
              >
                {copiedKey === 'public' ? (
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                {copiedKey === 'public' ? 'Copiada' : 'Copiar liga'}
              </button>
              <a
                href={publicShareMailto}
                className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-2.5 py-1.5 text-[11px] font-medium text-white hover:bg-white/10"
              >
                <Mail className="h-3.5 w-3.5 text-[#C6A15B]" aria-hidden="true" />
                Correo
              </a>
              <a
                href={publicShareWhatsApp}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-2.5 py-1.5 text-[11px] font-medium text-white hover:bg-white/10"
              >
                <MessageCircle className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                WhatsApp
              </a>
              <a
                href={links.publicUrl}
                target="_blank"
                rel="noopener noreferrer"
                title="Probar liga en pestaña nueva"
                className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-2 py-1.5 text-[11px] text-[#8FA0B5] hover:text-white"
              >
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
            </div>
          </div>

          {/* Card 2: User View Link */}
          <div className="rounded-xl border border-[#2563EB]/40 bg-[#070B10] p-4 flex flex-col justify-between gap-3">
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#60A5FA]">
                <UserCheck className="h-4 w-4" aria-hidden="true" />
                Liga de Vista Usuario
              </div>
              <p className="text-[11px] text-[#8FA0B5]">
                Para personal operativo asignado abajo. Pide inicio de sesión con Google y habilita
                Calculadora PDA, Control PDA y tarifas.
              </p>
              <div className="rounded-lg border border-white/10 bg-[#0C131D] px-2.5 py-2 font-mono text-[11px] text-white break-all select-all">
                {links.userUrl}
              </div>
            </div>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => void copyToClipboard('user', links.userUrl, 'Liga Vista Usuario')}
                className="inline-flex items-center gap-1 rounded-lg bg-[#2563EB] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-[#3B82F6] cursor-pointer"
              >
                {copiedKey === 'user' ? (
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                {copiedKey === 'user' ? 'Copiada' : 'Copiar liga'}
              </button>
              <a
                href={userShareMailto}
                className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-2.5 py-1.5 text-[11px] font-medium text-white hover:bg-white/10"
              >
                <Mail className="h-3.5 w-3.5 text-[#C6A15B]" aria-hidden="true" />
                Correo
              </a>
              <a
                href={userShareWhatsApp}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-2.5 py-1.5 text-[11px] font-medium text-white hover:bg-white/10"
              >
                <MessageCircle className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                WhatsApp
              </a>
              <a
                href={links.userUrl}
                target="_blank"
                rel="noopener noreferrer"
                title="Probar liga en pestaña nueva"
                className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-2 py-1.5 text-[11px] text-[#8FA0B5] hover:text-white"
              >
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
            </div>
          </div>

          {/* Card 3: Admin Link */}
          <div className="rounded-xl border border-[#C6A15B]/35 bg-[#070B10] p-4 flex flex-col justify-between gap-3">
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#C6A15B]">
                <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                Liga de Administrador
              </div>
              <p className="text-[11px] text-[#8FA0B5]">
                Exclusiva para el Administrador principal y cuentas asignadas con rol Administrador.
              </p>
              <div className="rounded-lg border border-white/10 bg-[#0C131D] px-2.5 py-2 font-mono text-[11px] text-white break-all select-all">
                {links.adminUrl}
              </div>
            </div>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => void copyToClipboard('admin', links.adminUrl, 'Liga Administrador')}
                className="inline-flex items-center gap-1 rounded-lg bg-[#C6A15B] px-3 py-1.5 text-[11px] font-semibold text-[#070B10] hover:bg-[#D5B26E] cursor-pointer"
              >
                {copiedKey === 'admin' ? (
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                {copiedKey === 'admin' ? 'Copiada' : 'Copiar liga'}
              </button>
              <a
                href={links.adminUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-2.5 py-1.5 text-[11px] font-medium text-white hover:bg-white/10"
              >
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                Abrir
              </a>
            </div>
          </div>
        </div>
      </div>

      {/* SECTION 2: ASSIGN USER FORM + DIRECTORY */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Form */}
        <form
          onSubmit={(e) => void handleAssignUser(e)}
          className="lg:col-span-4 rounded-2xl border border-white/10 bg-[#0C131D] p-5 space-y-3.5 self-start"
        >
          <div className="flex items-center gap-2">
            <UserPlus className="h-4 w-4 text-[#C6A15B]" aria-hidden="true" />
            <h3 className="font-display text-base font-semibold text-white">
              Asignar Usuario Autorizado
            </h3>
          </div>
          <p className="text-xs text-[#8FA0B5]">
            Registra el correo Google del colaborador. Al abrir la Liga de Usuario e iniciar sesión,
            su rol se validará automáticamente.
          </p>

          <div className="space-y-2.5">
            <div>
              <label className="block text-[11px] font-medium text-[#CBD5E1] mb-1">
                Correo de Google *
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="operaciones@empresa.com"
                className="w-full rounded-lg border border-white/15 bg-[#070B10] px-3 py-2 text-xs text-white focus:border-[#C6A15B] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-[#CBD5E1] mb-1">
                Nombre completo *
              </label>
              <input
                type="text"
                required
                maxLength={120}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Ej. Rafael Domínguez"
                className="w-full rounded-lg border border-white/15 bg-[#070B10] px-3 py-2 text-xs text-white focus:border-[#C6A15B] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-[#CBD5E1] mb-1">
                Nivel de acceso *
              </label>
              <select
                value={role}
                onChange={(e) => setRole(e.target.value as AssignedRole)}
                className="w-full rounded-lg border border-white/15 bg-[#070B10] px-3 py-2 text-xs text-white focus:border-[#C6A15B] focus:outline-none"
              >
                <option value="user">Vista Usuario (PDA, Control PDA y Tarifas)</option>
                <option value="admin">Administrador (Control total + Usuarios)</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-[#CBD5E1] mb-1">
                Puerto / Oficina (opcional)
              </label>
              <input
                type="text"
                maxLength={120}
                value={office}
                onChange={(e) => setOffice(e.target.value)}
                placeholder="Ej. Coatzacoalcos / Veracruz"
                className="w-full rounded-lg border border-white/15 bg-[#070B10] px-3 py-2 text-xs text-white focus:border-[#C6A15B] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-[#CBD5E1] mb-1">
                Notas (opcional)
              </label>
              <input
                type="text"
                maxLength={300}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Ej. Boarding Agent / Operaciones"
                className="w-full rounded-lg border border-white/15 bg-[#070B10] px-3 py-2 text-xs text-white focus:border-[#C6A15B] focus:outline-none"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={busy}
            className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#C6A15B] py-2.5 text-xs font-semibold text-[#070B10] hover:bg-[#D5B26E] cursor-pointer disabled:opacity-60"
          >
            {busy ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            Guardar y Autorizar Usuario
          </button>
        </form>

        {/* Directory Table */}
        <div className="lg:col-span-8 rounded-2xl border border-white/10 bg-[#0C131D] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-base font-semibold text-white">
                Usuarios Asignados ({users.length + 1})
              </h3>
              <p className="text-xs text-[#8FA0B5]">
                Envía la liga personal de cada usuario por correo o WhatsApp, cambia su rol o
                suspende su acceso al instante.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void loadUsersAndConfig()}
              className="rounded-lg border border-white/15 bg-[#070B10] px-3 py-1.5 text-[11px] text-[#CBD5E1] hover:text-white cursor-pointer"
            >
              Actualizar lista
            </button>
          </div>

          {/* Primary Admin Row (Always Protected) */}
          <div className="rounded-xl border border-[#C6A15B]/35 bg-[#C6A15B]/8 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-[#C6A15B] shrink-0" aria-hidden="true" />
                <span className="text-xs font-semibold text-white">Administrador Principal</span>
                <span className="rounded bg-[#C6A15B] px-1.5 py-0.5 text-[10px] font-bold text-[#070B10]">
                  PERMANENTE
                </span>
              </div>
              <div className="mt-0.5 font-mono text-[11px] text-[#E5C989] truncate">
                {PRIMARY_ADMIN_EMAIL}
              </div>
            </div>
            <span className="text-[11px] text-[#8FA0B5]">Acceso garantizado de administración</span>
          </div>

          {loadingUsers ? (
            <div className="flex items-center justify-center gap-2 py-10 text-xs text-[#8FA0B5]">
              <Loader2 className="h-4 w-4 animate-spin text-[#C6A15B]" aria-hidden="true" />
              Cargando usuarios autorizados...
            </div>
          ) : users.length === 0 ? (
            <div className="rounded-xl border border-dashed border-white/15 bg-[#070B10] p-8 text-center text-xs text-[#8FA0B5]">
              Aún no has asignado usuarios adicionales. Agrega un correo a la izquierda para
              generar y enviar su liga personal de Vista Usuario.
            </div>
          ) : (
            <div className="divide-y divide-white/10 rounded-xl border border-white/10 bg-[#070B10]">
              {users.map((u) => {
                const personalLinks = buildPortalShareLinks(shareBaseUrl, u.email);
                const directUrl =
                  u.role === 'admin'
                    ? personalLinks.adminUrl
                    : personalLinks.personalUserUrl || personalLinks.userUrl;
                const personalMailto = buildMailtoShareUrl({
                  to: u.email,
                  subject: `${brandName} — Tu liga de acceso (${
                    u.role === 'admin' ? 'Administrador' : 'Vista Usuario'
                  })`,
                  body: `Hola ${u.displayName},\n\nYa tienes acceso autorizado como ${
                    u.role === 'admin' ? 'Administrador' : 'Vista Usuario'
                  } en ${brandName}.\n\nIngresa desde esta liga con tu cuenta Google (${u.email}):\n${directUrl}\n\nPara compartir solo lectura con clientes externos, utiliza la Liga Pública:\n${personalLinks.publicUrl}\n\nSaludos.`,
                });
                const personalWhatsApp = buildWhatsAppShareUrl(
                  `Hola ${u.displayName}, ya tienes acceso como ${
                    u.role === 'admin' ? 'Administrador' : 'Vista Usuario'
                  } en ${brandName}. Entra aquí con tu correo ${u.email}:\n${directUrl}`
                );
                const isPrimaryRow = u.email === PRIMARY_ADMIN_EMAIL;

                return (
                  <div
                    key={u.id}
                    className={`p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                      u.active ? '' : 'opacity-60'
                    }`}
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-semibold text-white truncate">
                          {u.displayName}
                        </span>
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                            u.role === 'admin'
                              ? 'bg-[#C6A15B]/20 text-[#E5C989] border border-[#C6A15B]/35'
                              : 'bg-[#2563EB]/20 text-[#93C5FD] border border-[#2563EB]/35'
                          }`}
                        >
                          {u.role === 'admin' ? 'Administrador' : 'Vista Usuario'}
                        </span>
                        {!u.active && (
                          <span className="rounded bg-rose-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-rose-300">
                            Suspendido
                          </span>
                        )}
                      </div>
                      <div className="font-mono text-[11px] text-[#94A3B8] truncate">{u.email}</div>
                      {(u.office || u.notes) && (
                        <div className="text-[11px] text-[#64748B]">
                          {[u.office, u.notes].filter(Boolean).join(' · ')}
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          void copyToClipboard(
                            `u-${u.id}`,
                            directUrl,
                            `Liga de ${u.displayName}`
                          )
                        }
                        className="inline-flex items-center gap-1 rounded-lg border border-[#2DD4BF]/35 bg-[#2DD4BF]/10 px-2.5 py-1.5 text-[11px] font-semibold text-[#2DD4BF] hover:bg-[#2DD4BF]/20 cursor-pointer"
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
                        title={`Enviar liga por correo a ${u.email}`}
                        className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-2.5 py-1.5 text-[11px] font-medium text-white hover:bg-white/10"
                      >
                        <Mail className="h-3.5 w-3.5 text-[#C6A15B]" aria-hidden="true" />
                        Enviar
                      </a>

                      <a
                        href={personalWhatsApp}
                        target="_blank"
                        rel="noopener noreferrer"
                        title="Enviar liga por WhatsApp"
                        className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-2 py-1.5 text-[11px] text-emerald-400 hover:bg-white/10"
                      >
                        <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
                      </a>

                      {!isPrimaryRow && (
                        <>
                          <select
                            aria-label={`Cambiar rol de ${u.displayName}`}
                            disabled={busy}
                            value={u.role}
                            onChange={(e) =>
                              void handleRoleToggle(u, e.target.value as AssignedRole)
                            }
                            className="rounded-lg border border-white/15 bg-[#0C131D] px-2 py-1.5 text-[11px] text-white cursor-pointer"
                          >
                            <option value="user">Usuario</option>
                            <option value="admin">Admin</option>
                          </select>

                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleActiveToggle(u)}
                            title={u.active ? 'Suspender acceso' : 'Reactivar acceso'}
                            className="rounded-lg border border-white/15 bg-[#0C131D] p-1.5 text-[#CBD5E1] hover:text-white cursor-pointer"
                          >
                            {u.active ? (
                              <PauseCircle className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
                            ) : (
                              <PlayCircle className="h-3.5 w-3.5 text-[#2DD4BF]" aria-hidden="true" />
                            )}
                          </button>

                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleDeleteUser(u)}
                            title={`Eliminar a ${u.email}`}
                            className="rounded-lg border border-white/15 bg-[#0C131D] p-1.5 text-[#8FA0B5] hover:text-rose-400 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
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
      </div>
    </div>
  );
}
