import { Anchor, Globe, Lock, LogIn, LogOut, PenLine, ShieldCheck } from 'lucide-react';
import type { User } from 'firebase/auth';
import type { AccessRole, WorkbookTab } from '../lib/types';

interface TopBarProps {
  brandName: string;
  role: AccessRole;
  maxAuthorizedRole: AccessRole;
  isLockedPublicLink: boolean;
  authUser: User | null;
  activeTab: WorkbookTab;
  onSelectTab: (tab: WorkbookTab) => void;
  onRoleChange: (role: AccessRole) => void;
  onOpenSignIn: () => void;
  onSignOut: () => void;
}

const PUBLIC_NAV_ITEMS: Array<{ id: WorkbookTab; label: string }> = [
  { id: 'port_tariffs', label: 'Portuarios' },
  { id: 'agency', label: 'Agenciamiento' },
  { id: 'husbandry', label: 'Husbandry' },
  { id: 'crew_change', label: 'Crew Change' },
  { id: 'cls_tariffs', label: 'Tarifas CLS' },
];

export function TopBar({
  brandName,
  role,
  maxAuthorizedRole,
  isLockedPublicLink,
  authUser,
  activeTab,
  onSelectTab,
  onRoleChange,
  onOpenSignIn,
  onSignOut,
}: TopBarProps) {
  const navItems: Array<{ id: WorkbookTab; label: string }> =
    role === 'public'
      ? PUBLIC_NAV_ITEMS
      : [
          { id: 'pda_calculator', label: 'PDA' },
          { id: 'port_tariffs', label: 'Portuarios' },
          { id: 'agency', label: 'Agenciamiento' },
          { id: 'husbandry', label: 'Husbandry' },
          { id: 'crew_change', label: 'Crew Change' },
          { id: 'cls_tariffs', label: 'Tarifas CLS' },
          { id: 'pda_control', label: 'Control PDA' },
        ];

  const canSwitchRoles = !isLockedPublicLink && maxAuthorizedRole !== 'public';

  return (
    <header className="sticky top-0 z-40 border-b border-white/10 bg-[#070B10]/92 backdrop-blur-md print:hidden">
      <div className="mx-auto flex h-16 max-w-[1440px] items-center justify-between gap-3 md:gap-6 px-4 sm:px-6 lg:px-8">
        {/* Zone 1: Brand Wordmark */}
        <button
          type="button"
          onClick={() => onSelectTab(role !== 'public' ? 'pda_calculator' : 'port_tariffs')}
          className="flex items-center gap-2 text-white hover:text-[#D5B26E] transition-colors shrink-0 whitespace-nowrap cursor-pointer"
        >
          <Anchor className="h-5 w-5 text-[#C6A15B] shrink-0" aria-hidden="true" />
          <span className="font-display text-sm sm:text-base font-semibold tracking-tight whitespace-nowrap">
            {brandName}
          </span>
        </button>

        {/* Zone 2: Clean Sheet Navigation */}
        <nav
          aria-label="Hojas del tarifario"
          className="hidden lg:flex items-center gap-5 text-sm font-medium"
        >
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`py-1 transition-colors whitespace-nowrap cursor-pointer border-b-2 ${
                  active
                    ? 'border-[#C6A15B] text-white'
                    : 'border-transparent text-[#8FA0B5] hover:text-white'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Verified Access Control */}
        <div className="flex items-center gap-2 shrink-0">
          {isLockedPublicLink ? (
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-semibold text-[#CBD5E1]">
              <Globe className="h-3.5 w-3.5 text-[#2DD4BF]" aria-hidden="true" />
              Vista Pública
            </span>
          ) : canSwitchRoles ? (
            <>
              <div className="relative inline-flex items-center">
                <span className="pointer-events-none absolute left-2.5 flex items-center">
                  {role === 'admin' ? (
                    <ShieldCheck className="h-3.5 w-3.5 text-[#070B10]" aria-hidden="true" />
                  ) : role === 'user' ? (
                    <PenLine className="h-3.5 w-3.5 text-white" aria-hidden="true" />
                  ) : (
                    <Lock className="h-3.5 w-3.5 text-[#C6A15B]" aria-hidden="true" />
                  )}
                </span>
                <select
                  id="role-selector"
                  aria-label="Cambiar vista autorizada"
                  value={role}
                  onChange={(e) => onRoleChange(e.target.value as AccessRole)}
                  className={`appearance-none rounded-lg pl-8 pr-7 py-1.5 text-xs font-semibold transition-colors cursor-pointer focus:outline-none ${
                    role === 'admin'
                      ? 'bg-[#C6A15B] text-[#070B10] hover:bg-[#D5B26E]'
                      : role === 'user'
                        ? 'bg-[#2563EB] text-white hover:bg-[#3B82F6]'
                        : 'bg-white/10 text-white border border-white/15 hover:bg-white/15'
                  }`}
                >
                  <option value="public" className="bg-[#0C131D] text-white">
                    Vista Pública
                  </option>
                  <option value="user" className="bg-[#0C131D] text-white">
                    Vista Usuario
                  </option>
                  {maxAuthorizedRole === 'admin' && (
                    <option value="admin" className="bg-[#0C131D] text-white">
                      Administrador
                    </option>
                  )}
                </select>
                <span
                  aria-hidden="true"
                  className={`pointer-events-none absolute right-2.5 text-[10px] ${
                    role === 'admin' ? 'text-[#070B10]' : 'text-white/80'
                  }`}
                >
                  ▾
                </span>
              </div>

              {authUser && (
                <button
                  type="button"
                  onClick={onSignOut}
                  title={`Cerrar sesión (${authUser.email || ''})`}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-2.5 py-1.5 text-xs text-[#CBD5E1] hover:border-rose-400/50 hover:text-white transition-colors cursor-pointer"
                >
                  <span className="hidden xl:inline max-w-[140px] truncate text-[11px] font-mono text-[#94A3B8]">
                    {authUser.email}
                  </span>
                  <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
            </>
          ) : (
            <div className="flex items-center gap-2">
              <button
                type="button"
                id="team-access-signin-btn"
                onClick={onOpenSignIn}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#C6A15B]/45 bg-[#C6A15B]/15 px-3 py-1.5 text-xs font-semibold text-[#E5C989] hover:bg-[#C6A15B]/25 transition-colors cursor-pointer"
              >
                <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
                {authUser ? 'Cambiar cuenta' : 'Acceso Equipo'}
              </button>
              {authUser && (
                <button
                  type="button"
                  onClick={onSignOut}
                  title={`Cerrar sesión (${authUser.email || ''})`}
                  className="rounded-lg border border-white/15 bg-white/5 p-1.5 text-[#8FA0B5] hover:text-white cursor-pointer"
                >
                  <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
