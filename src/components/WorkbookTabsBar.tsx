import {
  Anchor,
  Briefcase,
  Calculator,
  ClipboardList,
  FileSpreadsheet,
  FileText,
  Handshake,
  Plus,
  Settings2,
  Users,
  Wrench,
} from 'lucide-react';
import type { AccessRole, WorkbookTab } from '../lib/types';

export interface WorkbookTabCounts {
  portTariffs: number;
  agency: number;
  husbandry: number;
  crewChange: number;
  clsTariffs: number;
  agreements: number;
  pdaRecords: number;
}

interface WorkbookTabsBarProps {
  activeTab: WorkbookTab;
  role: AccessRole;
  counts: WorkbookTabCounts;
  onSelectTab: (tab: WorkbookTab) => void;
  onQuickAddTariff: () => void;
  onOpenGoogleSheets: () => void;
}

export function WorkbookTabsBar({
  activeTab,
  role,
  counts,
  onSelectTab,
  onQuickAddTariff,
  onOpenGoogleSheets,
}: WorkbookTabsBarProps) {
  const tabs: Array<{
    id: WorkbookTab;
    label: string;
    count?: number;
    icon: typeof Anchor;
  }> = [];

  if (role !== 'public') {
    tabs.push({
      id: 'pda_calculator',
      label: 'PDA',
      icon: Calculator,
    });
  }

  tabs.push(
    {
      id: 'port_tariffs',
      label: 'Portuarios',
      count: counts.portTariffs,
      icon: Anchor,
    },
    {
      id: 'agency',
      label: 'Agenciamiento',
      count: counts.agency,
      icon: Briefcase,
    },
    {
      id: 'husbandry',
      label: 'Husbandry',
      count: counts.husbandry,
      icon: Wrench,
    },
    {
      id: 'crew_change',
      label: 'Crew Change',
      count: counts.crewChange,
      icon: Users,
    },
    {
      id: 'cls_tariffs',
      label: 'Tarifas CLS',
      count: counts.clsTariffs,
      icon: Handshake,
    }
  );

  if (role !== 'public') {
    tabs.push({
      id: 'pda_control',
      label: 'Control PDA',
      count: counts.pdaRecords,
      icon: ClipboardList,
    });
  }

  tabs.push({
    id: 'agreements',
    label: 'Acuerdos CLS',
    count: counts.agreements,
    icon: FileText,
  });

  if (role === 'admin') {
    tabs.push({
      id: 'admin',
      label: 'Administración',
      icon: Settings2,
    });
  }

  return (
    <div className="border-b border-white/10 bg-[#0A1018] print:hidden">
      <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-8 flex flex-wrap items-center justify-between gap-2.5">
        {/* Workbook Sheet Tabs */}
        <div
          role="tablist"
          aria-label="Pestañas de hojas del libro"
          className="flex items-center gap-1 overflow-x-auto py-2 -mb-px max-w-full"
        >
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            const isGoldAccent =
              tab.id === 'admin' || tab.id === 'pda_calculator' || tab.id === 'pda_control';
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                id={`sheet-tab-${tab.id}`}
                aria-selected={active}
                onClick={() => onSelectTab(tab.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer shrink-0 ${
                  active
                    ? isGoldAccent
                      ? 'bg-[#C6A15B]/15 text-[#E3C890] border border-[#C6A15B]/45'
                      : 'bg-[#131E2E] text-white border border-white/15'
                    : 'text-[#8FA0B5] hover:text-white hover:bg-white/[0.04] border border-transparent'
                }`}
              >
                <Icon
                  className={`h-3.5 w-3.5 shrink-0 ${
                    active ? 'text-[#C6A15B]' : 'text-[#64748B]'
                  }`}
                  aria-hidden="true"
                />
                <span>{tab.label}</span>
                {typeof tab.count === 'number' && (
                  <span
                    className={`font-mono text-[11px] tabular-nums ${
                      active ? 'text-[#C6A15B]' : 'text-[#64748B]'
                    }`}
                  >
                    {tab.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Right Actions: Google Sheets Live Connect + Role Add Tariff */}
        <div className="flex items-center gap-2 py-2 shrink-0">
          <button
            type="button"
            id="open-google-sheets-btn"
            onClick={onOpenGoogleSheets}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-[#2DD4BF]/35 bg-[#2DD4BF]/10 text-[#2DD4BF] hover:bg-[#2DD4BF]/20 transition-colors whitespace-nowrap cursor-pointer"
          >
            <FileSpreadsheet className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            Google Sheets
          </button>

          {role !== 'public' && (
            <button
              type="button"
              id="quick-add-tariff-btn"
              onClick={onQuickAddTariff}
              className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                role === 'user'
                  ? 'bg-[#2563EB] text-white hover:bg-[#3B82F6]'
                  : 'bg-[#C6A15B] text-[#070B10] hover:bg-[#D5B26E]'
              }`}
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              {role === 'user' ? 'Ingresar Tarifa' : 'Nueva Tarifa'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
