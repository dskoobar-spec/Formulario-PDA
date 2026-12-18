import { useEffect, useState } from 'react';
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  Building2,
  Check,
  CloudUpload,
  Copy,
  ExternalLink,
  FileSpreadsheet,
  Image as ImageIcon,
  Plus,
  Trash2,
  Upload,
  UserCheck,
  Users,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import { AdminUsersAccessPanel } from './AdminUsersAccessPanel';
import {
  createClsClient,
  createPort,
  createSubterminal,
  createTerminal,
  deleteClsClient,
  deletePort,
  deleteSubterminal,
  deleteTerminal,
  fetchSheetsBridgeScript,
  importCsvText,
  publishCurrentCatalogToCloud,
  pullSheetsIntoPortal,
  pushPortalToSheets,
  updatePortalSettings,
  uploadPortalMedia,
} from '../lib/api';
import type {
  ClsClientRecord,
  PortalSettings,
  PortRecord,
  SubterminalRecord,
  TerminalRecord,
} from '../lib/types';

type AdminSubTab = 'users_access' | 'ports_hierarchy' | 'cls_clients' | 'sheets' | 'branding_csv';

interface AdminWorkspaceTabProps {
  ports: PortRecord[];
  terminals: TerminalRecord[];
  subterminals: SubterminalRecord[];
  clsClients: ClsClientRecord[];
  settings: PortalSettings;
  authUser: User | null;
  onSettingsUpdated: (settings: PortalSettings) => void;
  onDataReloaded: () => Promise<void>;
  onOpenGoogleSheets: () => void;
  onNotify?: (msg: string) => void;
}

export function AdminWorkspaceTab({
  ports,
  terminals,
  subterminals,
  clsClients,
  settings,
  authUser,
  onSettingsUpdated,
  onDataReloaded,
  onOpenGoogleSheets,
  onNotify,
}: AdminWorkspaceTabProps) {
  const [subTab, setSubTab] = useState<AdminSubTab>('users_access');
  const selectablePorts = ports.filter((p) => p.id !== 'general');

  // 3-Column Cascading Explorer State (Super easy to add many ports/terminals/subterminals!)
  const [selectedPortId, setSelectedPortId] = useState<string>(
    selectablePorts[0]?.id || 'coatzacoalcos'
  );
  const portTerminals = terminals.filter((t) => t.portId === selectedPortId);
  const [selectedTermId, setSelectedTermId] = useState<string>(portTerminals[0]?.id || '');
  const termSubterminals = subterminals.filter((s) => s.terminalId === selectedTermId);

  // Port / Terminal / Subterminal creation inputs
  const [newPortName, setNewPortName] = useState('');
  const [newPortCode, setNewPortCode] = useState('');
  const [newTermCode, setNewTermCode] = useState('');
  const [newTermName, setNewTermName] = useState('');
  const [newSubCode, setNewSubCode] = useState('');
  const [newSubName, setNewSubName] = useState('');
  const [newSubBerth, setNewSubBerth] = useState('');

  // CLS Client creation
  const [newClsCode, setNewClsCode] = useState('');
  const [newClsName, setNewClsName] = useState('');
  const [newClsCategory, setNewClsCategory] = useState('Naviera / Liner');
  const [newClsNotes, setNewClsNotes] = useState('');

  // Branding & Sheets State
  const [form, setForm] = useState<PortalSettings>(settings);
  const [bridgeScript, setBridgeScript] = useState('');
  const [showScript, setShowScript] = useState(false);
  const [copiedScript, setCopiedScript] = useState(false);
  const [csvText, setCsvText] = useState('');

  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setForm(settings);
  }, [settings]);

  useEffect(() => {
    if (subTab === 'sheets' && !bridgeScript) {
      fetchSheetsBridgeScript()
        .then((res) => setBridgeScript(res.script))
        .catch(() => {});
    }
  }, [subTab, bridgeScript]);

  useEffect(() => {
    if (!portTerminals.some((t) => t.id === selectedTermId)) {
      setSelectedTermId(portTerminals[0]?.id || '');
    }
  }, [selectedPortId, portTerminals, selectedTermId]);

  async function runAction(fn: () => Promise<void>, successText: string) {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      await fn();
      setMessage(successText);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ocurrió un error.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Admin Sub-Navigation */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#C6A15B]/25 bg-[#0C131D] p-4">
        <div>
          <h2 className="font-display text-xl font-semibold text-white">
            Panel de Administración del Libro
          </h2>
          <p className="text-xs text-[#8FA0B5]">
            Asigne usuarios, envíe ligas de Vista Pública / Vista Usuario y gestione puertos, terminales, clientes CLS, portada y Google Sheets.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            id="admin-publish-cloud-btn"
            disabled={busy}
            onClick={() => {
              setBusy(true);
              setError(null);
              setMessage(null);
              void publishCurrentCatalogToCloud()
                .then((res) => {
                  const summaryMsg = `Tarifario sincronizado en la nube (${res.tariffCount} tarifas y ${res.clsClientCount} clientes CLS visibles para todos los usuarios).`;
                  setMessage(summaryMsg);
                  onNotify?.(summaryMsg);
                })
                .catch((err) => {
                  setError(
                    err instanceof Error
                      ? err.message
                      : 'No se pudo publicar el tarifario en la nube.'
                  );
                })
                .finally(() => {
                  setBusy(false);
                });
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border border-[#2DD4BF]/40 bg-[#2DD4BF]/12 text-[#2DD4BF] hover:bg-[#2DD4BF]/20 transition-colors cursor-pointer disabled:opacity-50"
          >
            <CloudUpload className="h-3.5 w-3.5" aria-hidden="true" />
            Publicar tarifas en la nube
          </button>

          {[
            { id: 'users_access', label: 'Usuarios y Ligas', icon: UserCheck },
            { id: 'ports_hierarchy', label: 'Puertos y Terminales', icon: Building2 },
            { id: 'cls_clients', label: 'Clientes CLS', icon: Users },
            { id: 'sheets', label: 'Google Sheets Sync', icon: FileSpreadsheet },
            { id: 'branding_csv', label: 'Textos, Fotos y CSV', icon: ImageIcon },
          ].map((item) => {
            const Icon = item.icon;
            const active = subTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                id={`admin-subtab-${item.id}`}
                onClick={() => {
                  setSubTab(item.id as AdminSubTab);
                  setError(null);
                  setMessage(null);
                }}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#C6A15B] text-[#070B10]'
                    : 'border border-white/10 bg-[#070B10] text-[#CBD5E1] hover:text-white'
                }`}
              >
                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                {item.label}
              </button>
            );
          })}
        </div>
      </div>

      {message && (
        <div className="rounded-xl border border-[#2DD4BF]/40 bg-[#2DD4BF]/10 px-4 py-3 text-xs text-[#2DD4BF]">
          {message}
        </div>
      )}
      {error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-200">
          {error}
        </div>
      )}

      {/* SUBTAB 0: CLOUD USER ASSIGNMENT & SHAREABLE LINKS */}
      {subTab === 'users_access' && (
        <AdminUsersAccessPanel
          authUser={authUser}
          brandName={settings.brandName}
          onNotify={onNotify}
        />
      )}

      {/* SUBTAB 1: 3-COLUMN CASCADING PORTS -> TERMINALS -> SUBTERMINALS MANAGER */}
      {subTab === 'ports_hierarchy' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {/* Column 1: Puertos */}
          <div className="rounded-2xl border border-white/10 bg-[#0C131D] p-5 space-y-4">
            <h3 className="font-display text-base font-semibold text-white">
              1. Puertos ({selectablePorts.length})
            </h3>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void runAction(async () => {
                  const res = await createPort({
                    name: newPortName,
                    code: newPortCode,
                    state: 'México',
                    coast: 'Golfo / Pacífico',
                    authority: `ASIPONA ${newPortName}`,
                  });
                  setNewPortName('');
                  setNewPortCode('');
                  await onDataReloaded();
                  setSelectedPortId(res.port.id);
                }, 'Puerto agregado correctamente.');
              }}
              className="space-y-2"
            >
              <div className="grid grid-cols-3 gap-2">
                <input
                  required
                  placeholder="Nombre puerto"
                  value={newPortName}
                  onChange={(e) => setNewPortName(e.target.value)}
                  className="col-span-2 rounded-lg border border-white/15 bg-[#070B10] px-3 py-2 text-xs text-white"
                />
                <input
                  required
                  placeholder="MX..."
                  value={newPortCode}
                  onChange={(e) => setNewPortCode(e.target.value)}
                  className="rounded-lg border border-white/15 bg-[#070B10] px-2.5 py-2 font-mono text-xs text-white"
                />
              </div>
              <button
                type="submit"
                disabled={busy}
                className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#C6A15B] py-2 text-xs font-semibold text-[#070B10] cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Agregar Puerto
              </button>
            </form>

            <div className="max-h-80 overflow-y-auto divide-y divide-white/10 rounded-xl border border-white/10 bg-[#070B10]">
              {selectablePorts.map((p) => {
                const active = p.id === selectedPortId;
                return (
                  <div
                    key={p.id}
                    className={`flex items-center justify-between px-3.5 py-2.5 text-xs ${
                      active ? 'bg-[#C6A15B]/15 text-white' : 'text-[#B2C2D4]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedPortId(p.id)}
                      className="flex-1 text-left cursor-pointer truncate"
                    >
                      <span className="font-semibold">{p.name}</span>
                      <span className="ml-2 font-mono text-[11px] text-[#8FA0B5]">{p.code}</span>
                    </button>
                    <button
                      type="button"
                      aria-label={`Eliminar puerto ${p.name}`}
                      onClick={() =>
                        void runAction(async () => {
                          await deletePort(p.id);
                          await onDataReloaded();
                        }, `Puerto ${p.name} eliminado.`)
                      }
                      className="p-1 text-[#64748B] hover:text-rose-400 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Column 2: Terminales del Puerto seleccionado */}
          <div className="rounded-2xl border border-white/10 bg-[#0C131D] p-5 space-y-4">
            <h3 className="font-display text-base font-semibold text-white">
              2. Terminales ({portTerminals.length})
            </h3>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void runAction(async () => {
                  const res = await createTerminal({
                    portId: selectedPortId,
                    code: newTermCode,
                    name: newTermName,
                    operator: newTermName,
                    specialty: 'Multipropósito',
                    berths: 2,
                    maxDraftM: 12,
                    notes: '',
                  });
                  setNewTermCode('');
                  setNewTermName('');
                  await onDataReloaded();
                  setSelectedTermId(res.terminal.id);
                }, 'Terminal agregada.');
              }}
              className="space-y-2"
            >
              <div className="grid grid-cols-3 gap-2">
                <input
                  required
                  placeholder="Nombre terminal"
                  value={newTermName}
                  onChange={(e) => setNewTermName(e.target.value)}
                  className="col-span-2 rounded-lg border border-white/15 bg-[#070B10] px-3 py-2 text-xs text-white"
                />
                <input
                  required
                  placeholder="Código"
                  value={newTermCode}
                  onChange={(e) => setNewTermCode(e.target.value)}
                  className="rounded-lg border border-white/15 bg-[#070B10] px-2.5 py-2 font-mono text-xs text-white"
                />
              </div>
              <button
                type="submit"
                disabled={busy}
                className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#C6A15B]/50 bg-[#C6A15B]/15 py-2 text-xs font-semibold text-[#E3C890] cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Agregar Terminal aquí
              </button>
            </form>

            <div className="max-h-80 overflow-y-auto divide-y divide-white/10 rounded-xl border border-white/10 bg-[#070B10]">
              {portTerminals.length === 0 ? (
                <div className="p-4 text-xs text-[#64748B]">
                  Sin terminales específicas aún en este puerto.
                </div>
              ) : (
                portTerminals.map((t) => {
                  const active = t.id === selectedTermId;
                  return (
                    <div
                      key={t.id}
                      className={`flex items-center justify-between px-3.5 py-2.5 text-xs ${
                        active ? 'bg-[#2DD4BF]/15 text-white' : 'text-[#B2C2D4]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => setSelectedTermId(t.id)}
                        className="flex-1 text-left cursor-pointer truncate"
                      >
                        <span className="font-semibold">{t.name}</span>
                        <span className="ml-2 font-mono text-[11px] text-[#8FA0B5]">{t.code}</span>
                      </button>
                      <button
                        type="button"
                        aria-label={`Eliminar terminal ${t.name}`}
                        onClick={() =>
                          void runAction(async () => {
                            await deleteTerminal(t.id);
                            await onDataReloaded();
                          }, `Terminal ${t.name} eliminada.`)
                        }
                        className="p-1 text-[#64748B] hover:text-rose-400 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Column 3: Subterminales de la Terminal seleccionada */}
          <div className="rounded-2xl border border-white/10 bg-[#0C131D] p-5 space-y-4">
            <h3 className="font-display text-base font-semibold text-white">
              3. Subterminales ({termSubterminals.length})
            </h3>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!selectedTermId) {
                  setError('Seleccione o cree una terminal primero.');
                  return;
                }
                void runAction(async () => {
                  await createSubterminal({
                    portId: selectedPortId,
                    terminalId: selectedTermId,
                    code: newSubCode,
                    name: newSubName,
                    berthPosition: newSubBerth,
                    notes: '',
                  });
                  setNewSubCode('');
                  setNewSubName('');
                  setNewSubBerth('');
                  await onDataReloaded();
                }, 'Subterminal agregada.');
              }}
              className="space-y-2"
            >
              <div className="grid grid-cols-3 gap-2">
                <input
                  required
                  placeholder="Nombre subterminal"
                  value={newSubName}
                  onChange={(e) => setNewSubName(e.target.value)}
                  className="col-span-2 rounded-lg border border-white/15 bg-[#070B10] px-3 py-2 text-xs text-white"
                />
                <input
                  required
                  placeholder="Código"
                  value={newSubCode}
                  onChange={(e) => setNewSubCode(e.target.value)}
                  className="rounded-lg border border-white/15 bg-[#070B10] px-2.5 py-2 font-mono text-xs text-white"
                />
              </div>
              <input
                placeholder="Posición / Muelle (opcional)"
                value={newSubBerth}
                onChange={(e) => setNewSubBerth(e.target.value)}
                className="w-full rounded-lg border border-white/15 bg-[#070B10] px-3 py-2 text-xs text-white"
              />
              <button
                type="submit"
                disabled={busy || !selectedTermId}
                className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#2DD4BF]/40 bg-[#2DD4BF]/15 py-2 text-xs font-semibold text-[#2DD4BF] disabled:opacity-40 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Agregar Subterminal aquí
              </button>
            </form>

            <div className="max-h-72 overflow-y-auto divide-y divide-white/10 rounded-xl border border-white/10 bg-[#070B10]">
              {termSubterminals.length === 0 ? (
                <div className="p-4 text-xs text-[#64748B]">
                  Sin subterminales en la terminal seleccionada.
                </div>
              ) : (
                termSubterminals.map((s) => (
                  <div
                    key={s.id}
                    className="flex items-center justify-between px-3.5 py-2.5 text-xs text-[#B2C2D4]"
                  >
                    <div className="truncate">
                      <span className="font-semibold text-white">{s.name}</span>
                      <span className="ml-2 font-mono text-[11px] text-[#2DD4BF]">{s.code}</span>
                    </div>
                    <button
                      type="button"
                      aria-label={`Eliminar subterminal ${s.name}`}
                      onClick={() =>
                        void runAction(async () => {
                          await deleteSubterminal(s.id);
                          await onDataReloaded();
                        }, `Subterminal ${s.name} eliminada.`)
                      }
                      className="p-1 text-[#64748B] hover:text-rose-400 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* SUBTAB 2: CLIENTES CLS */}
      {subTab === 'cls_clients' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void runAction(async () => {
                await createClsClient({
                  code: newClsCode,
                  name: newClsName,
                  category: newClsCategory,
                  contactEmail: '',
                  billingCurrency: 'USD',
                  notes: newClsNotes,
                });
                setNewClsCode('');
                setNewClsName('');
                setNewClsNotes('');
                await onDataReloaded();
              }, 'Cliente CLS creado correctamente.');
            }}
            className="lg:col-span-5 rounded-2xl border border-white/10 bg-[#0C131D] p-5 space-y-3"
          >
            <h3 className="font-display text-base font-semibold text-white">
              Agregar Nuevo Cliente CLS
            </h3>
            <p className="text-xs text-[#8FA0B5]">
              Cada CLS funciona en todos los puertos mexicanos para tarifas de Agenciamiento y Husbandry.
            </p>
            <input
              required
              placeholder="Código CLS (ej. HAPAG)"
              value={newClsCode}
              onChange={(e) => setNewClsCode(e.target.value)}
              className="w-full rounded-lg border border-white/15 bg-[#070B10] px-3 py-2 font-mono text-xs text-white"
            />
            <input
              required
              placeholder="Nombre del CLS"
              value={newClsName}
              onChange={(e) => setNewClsName(e.target.value)}
              className="w-full rounded-lg border border-white/15 bg-[#070B10] px-3 py-2 text-xs text-white"
            />
            <input
              placeholder="Categoría (Naviera / Trader / Hub)"
              value={newClsCategory}
              onChange={(e) => setNewClsCategory(e.target.value)}
              className="w-full rounded-lg border border-white/15 bg-[#070B10] px-3 py-2 text-xs text-white"
            />
            <input
              placeholder="Notas del acuerdo"
              value={newClsNotes}
              onChange={(e) => setNewClsNotes(e.target.value)}
              className="w-full rounded-lg border border-white/15 bg-[#070B10] px-3 py-2 text-xs text-white"
            />
            <button
              type="submit"
              disabled={busy}
              className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#C6A15B] py-2 text-xs font-semibold text-[#070B10] cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Registrar Cliente CLS
            </button>
          </form>

          <div className="lg:col-span-7 rounded-2xl border border-white/10 bg-[#0C131D] overflow-hidden">
            <div className="border-b border-white/10 bg-[#0F1824] px-5 py-3.5 text-sm font-semibold text-white">
              Clientes CLS Registrados ({clsClients.length})
            </div>
            <div className="divide-y divide-white/10">
              {clsClients.map((c) => (
                <div key={c.id} className="flex items-center justify-between px-5 py-3 text-xs">
                  <div>
                    <div className="font-semibold text-white">
                      {c.name}{' '}
                      <span className="ml-1.5 font-mono text-[#C6A15B]">{c.code}</span>
                    </div>
                    <div className="text-[#8FA0B5]">{c.category}{c.notes ? ` · ${c.notes}` : ''}</div>
                  </div>
                  {!c.isDirect && (
                    <button
                      type="button"
                      aria-label={`Eliminar CLS ${c.name}`}
                      onClick={() =>
                        void runAction(async () => {
                          await deleteClsClient(c.id);
                          await onDataReloaded();
                        }, `CLS ${c.name} eliminado.`)
                      }
                      className="p-1.5 text-[#8FA0B5] hover:text-rose-400 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* SUBTAB 3: GOOGLE SHEETS BIDIRECCIONAL */}
      {subTab === 'sheets' && (
        <div className="space-y-5">
          {/* Primary: Direct Google OAuth Connection (Reads ALL real sheets from Drive/Sheets) */}
          <div className="rounded-2xl border border-[#2DD4BF]/35 bg-[#0C131D] p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#2DD4BF]">
                Conexión Directa Recomendada · Google Workspace OAuth
              </div>
              <h3 className="font-display text-lg font-semibold text-white">
                Conectar directamente a su Google Sheets y Google Drive
              </h3>
              <p className="text-xs text-[#8FA0B5]">
                Lea todas las pestañas de su libro (Gastos Portuarios, Agenciamiento, Husbandry, Crew Change y CLS) con un clic y sincronice en ambos sentidos sin configurar scripts.
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenGoogleSheets}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-xs font-semibold rounded-lg bg-[#2DD4BF] text-[#070B10] hover:bg-[#5EEAD4] transition-colors shrink-0 cursor-pointer"
            >
              <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />
              Abrir Conector Google Sheets
            </button>
          </div>

          <div className="rounded-2xl border border-white/10 bg-[#0C131D] p-6 space-y-5">
            <div className="space-y-1">
              <h3 className="font-display text-base font-semibold text-white">
                Alternativa: Puente Google Apps Script
              </h3>
              <p className="text-xs text-[#8FA0B5]">
                Si prefiere usar una URL de Google Apps Script, péguela abajo para enviar o traer cambios.
              </p>
            </div>

          <div className="space-y-1.5">
            <label htmlFor="sheets-bridge-url" className="block text-xs font-semibold text-[#B2C2D4]">
              URL de Aplicación Web (Google Apps Script)
            </label>
            <input
              id="sheets-bridge-url"
              type="url"
              value={form.sheetsBridgeUrl}
              onChange={(e) => setForm({ ...form, sheetsBridgeUrl: e.target.value })}
              placeholder="https://script.google.com/macros/s/AKfycb.../exec"
              className="w-full rounded-lg border border-white/15 bg-[#070B10] px-3.5 py-2.5 font-mono text-xs text-white"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                void runAction(async () => {
                  const res = await pushPortalToSheets(form.sheetsBridgeUrl.trim());
                  setForm(res.settings);
                  onSettingsUpdated(res.settings);
                }, 'Datos enviados a Google Sheets y hojas actualizadas.')
              }
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[#2DD4BF] text-[#070B10] hover:bg-[#5EEAD4] cursor-pointer"
            >
              <ArrowUpFromLine className="h-3.5 w-3.5" aria-hidden="true" />
              Enviar todo a Google Sheet (Crear hojas)
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={() =>
                void runAction(async () => {
                  const res = await pullSheetsIntoPortal(form.sheetsBridgeUrl.trim());
                  setForm(res.settings);
                  onSettingsUpdated(res.settings);
                  await onDataReloaded();
                }, 'Cambios importados desde Google Sheet al portal.')
              }
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg border border-[#C6A15B]/50 bg-[#C6A15B]/15 text-[#E3C890] cursor-pointer"
            >
              <ArrowDownToLine className="h-3.5 w-3.5" aria-hidden="true" />
              Traer cambios desde Google Sheet
            </button>

            {form.sheetsSpreadsheetUrl && (
              <a
                href={form.sheetsSpreadsheetUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-white/15 text-white hover:bg-white/5"
              >
                <ExternalLink className="h-3.5 w-3.5 text-[#2DD4BF]" aria-hidden="true" />
                Abrir Sheet
              </a>
            )}
          </div>

          <div className="rounded-xl border border-white/10 bg-[#070B10] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs text-[#B2C2D4]">
                <strong className="text-white">Código Puente Apps Script:</strong> Pegue este código en Extensiones → Apps Script de su hoja, implemente como Aplicación Web (&ldquo;Cualquier persona&rdquo;) y pegue la URL arriba.
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowScript((v) => !v)}
                  className="px-3 py-1.5 text-xs rounded-lg border border-white/15 text-[#B2C2D4] hover:text-white cursor-pointer"
                >
                  {showScript ? 'Ocultar código' : 'Ver código'}
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    if (!bridgeScript) return;
                    await navigator.clipboard.writeText(bridgeScript);
                    setCopiedScript(true);
                    setTimeout(() => setCopiedScript(false), 2500);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-white/10 text-white cursor-pointer"
                >
                  {copiedScript ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-[#2DD4BF]" aria-hidden="true" />
                      Copiado
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      Copiar código
                    </>
                  )}
                </button>
              </div>
            </div>
            {showScript && (
              <pre className="max-h-60 overflow-auto rounded-lg border border-white/10 bg-[#04070B] p-3 font-mono text-[11px] text-[#B2C2D4] whitespace-pre-wrap">
                {bridgeScript || 'Cargando script...'}
              </pre>
            )}
          </div>
          </div>
        </div>
      )}

      {/* SUBTAB 4: TEXTOS, FOTOS, LOGO INCHCAPE E IMPORTAR CSV */}
      {subTab === 'branding_csv' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void runAction(async () => {
                const res = await updatePortalSettings(form);
                onSettingsUpdated(res.settings);
              }, 'Textos y portada actualizados.');
            }}
            className="lg:col-span-7 rounded-2xl border border-white/10 bg-[#0C131D] p-5 space-y-4"
          >
            <h3 className="font-display text-base font-semibold text-white">
              Textos, Foto de Portada y Logo Inchcape
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="block text-xs text-[#8FA0B5]">Marca superior</label>
                <input
                  value={form.brandName}
                  onChange={(e) => setForm({ ...form, brandName: e.target.value })}
                  className="w-full rounded-lg border border-white/15 bg-[#070B10] px-3 py-2 text-xs text-white"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-xs text-[#8FA0B5]">Antetítulo</label>
                <input
                  value={form.eyebrowText}
                  onChange={(e) => setForm({ ...form, eyebrowText: e.target.value })}
                  className="w-full rounded-lg border border-white/15 bg-[#070B10] px-3 py-2 text-xs text-white"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-xs text-[#8FA0B5]">Título principal</label>
                <input
                  value={form.heroTitle}
                  onChange={(e) => setForm({ ...form, heroTitle: e.target.value })}
                  className="w-full rounded-lg border border-white/15 bg-[#070B10] px-3 py-2 text-xs text-white"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-xs text-[#C6A15B]">Título destacado</label>
                <input
                  value={form.heroHighlight}
                  onChange={(e) => setForm({ ...form, heroHighlight: e.target.value })}
                  className="w-full rounded-lg border border-white/15 bg-[#070B10] px-3 py-2 text-xs text-white"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="block text-xs text-[#8FA0B5]">Subtítulo de portada</label>
              <textarea
                rows={2}
                value={form.heroSubtitle}
                onChange={(e) => setForm({ ...form, heroSubtitle: e.target.value })}
                className="w-full rounded-lg border border-white/15 bg-[#070B10] px-3 py-2 text-xs text-white"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-xl border border-white/10 bg-[#070B10] p-3.5">
              <div className="space-y-2">
                <div className="text-xs font-semibold text-white">Foto de Portada</div>
                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-white/15 bg-white/5 text-white cursor-pointer">
                  <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                  Subir foto nueva
                  <input
                    type="file"
                    accept=".png,.jpg,.jpeg,.webp"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) {
                        void runAction(async () => {
                          const res = await uploadPortalMedia(f, 'hero');
                          setForm(res.settings);
                          onSettingsUpdated(res.settings);
                        }, 'Foto de portada actualizada.');
                      }
                    }}
                    className="hidden"
                  />
                </label>
              </div>
              <div className="space-y-2">
                <div className="text-xs font-semibold text-white">Logo Inchcape (Mezcla)</div>
                <div className="flex flex-wrap items-center gap-2">
                  <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-white/15 bg-white/5 text-white cursor-pointer">
                    <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                    Cambiar logo
                    <input
                      type="file"
                      accept=".png,.jpg,.jpeg,.webp,.svg"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) {
                          void runAction(async () => {
                            const res = await uploadPortalMedia(f, 'logo');
                            setForm(res.settings);
                            onSettingsUpdated(res.settings);
                          }, 'Logo corporativo actualizado.');
                        }
                      }}
                      className="hidden"
                    />
                  </label>
                  <input
                    type="range"
                    min="0.2"
                    max="1"
                    step="0.05"
                    value={form.logoOpacity}
                    onChange={(e) => setForm({ ...form, logoOpacity: parseFloat(e.target.value) })}
                    className="w-20 accent-[#C6A15B]"
                  />
                  <span className="font-mono text-xs text-white">
                    {Math.round(form.logoOpacity * 100)}%
                  </span>
                </div>
              </div>
            </div>

            <button
              type="submit"
              disabled={busy}
              className="px-5 py-2 text-xs font-semibold rounded-lg bg-[#C6A15B] text-[#070B10] cursor-pointer"
            >
              Guardar Textos y Configuración
            </button>
          </form>

          {/* Bulk CSV Importer */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void runAction(async () => {
                await importCsvText(csvText);
                setCsvText('');
                await onDataReloaded();
              }, 'Tarifas importadas desde CSV correctamente.');
            }}
            className="lg:col-span-5 rounded-2xl border border-white/10 bg-[#0C131D] p-5 space-y-3"
          >
            <h3 className="font-display text-base font-semibold text-white">
              Importación Masiva CSV (9 o 6 Columnas)
            </h3>
            <p className="text-xs text-[#8FA0B5]">
              Soporta su nuevo formato con <span className="font-mono text-white">Code, Optic, Descripcion</span> para cargar cientos de tarifas en segundos.
            </p>
            <label className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg border border-white/15 bg-white/5 text-white cursor-pointer">
              <Upload className="h-3.5 w-3.5 text-[#C6A15B]" aria-hidden="true" />
              Seleccionar archivo .csv
              <input
                type="file"
                accept=".csv,text/csv"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (f) setCsvText(await f.text());
                }}
                className="hidden"
              />
            </label>
            <textarea
              rows={7}
              value={csvText}
              onChange={(e) => setCsvText(e.target.value)}
              placeholder="PUERTO,TERMINAL,CONCEPTO PRINCIPAL,Code,Optic,Descripcion,RUBRO,TARIFA ($),UNIDAD..."
              className="w-full rounded-lg border border-white/15 bg-[#070B10] p-3 font-mono text-[11px] text-white"
            />
            <button
              type="submit"
              disabled={busy || !csvText.trim()}
              className="w-full py-2 text-xs font-semibold rounded-lg bg-[#2DD4BF] text-[#070B10] disabled:opacity-40 cursor-pointer"
            >
              Importar al Tarifario
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
