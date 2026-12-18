import type { ClsServicePillar, TariffRecord } from './types';

export type DedicatedServiceKind = 'agency' | 'husbandry' | 'crew_change';
export type AgencyFeeChapterKey = 'agency_fee' | 'husbandry_fee' | 'crew_change_fee';

export interface ServiceDirectoryItem {
  id: string;
  indexLabel: string;
  label: string;
  chapterKey: AgencyFeeChapterKey;
  pillar: Exclude<ClsServicePillar, 'all'>;
  defaultChapter: string;
  defaultCargoService: string;
  aliases: string[];
}

export interface ServiceDirectorySection {
  chapterKey: AgencyFeeChapterKey;
  indexLabel: string;
  pillar: Exclude<ClsServicePillar, 'all'>;
  heading: string;
  subtitle: string;
  items: ServiceDirectoryItem[];
}

export interface ServiceIndexGroup {
  id: string;
  indexLabel: string;
  label: string;
  chapterKey: AgencyFeeChapterKey;
  pillar: Exclude<ClsServicePillar, 'all'>;
  isOther?: boolean;
  items: TariffRecord[];
}

export const AGENCY_FEE_CHAPTERS: Record<AgencyFeeChapterKey, ServiceDirectorySection> = {
  agency_fee: {
    chapterKey: 'agency_fee',
    indexLabel: '01',
    pillar: 'Agenciamiento',
    heading: 'Agency Fee',
    subtitle: 'Honorarios y conceptos de agenciamiento',
    items: [
      {
        id: 'ag-agency-fee',
        indexLabel: '01',
        label: 'Agency Fee',
        chapterKey: 'agency_fee',
        pillar: 'Agenciamiento',
        defaultChapter: 'Agency Fee',
        defaultCargoService: 'Agenciamiento (Agency Fee)',
        aliases: [
          'agency fee',
          'base agency fee',
          'honorarios de agenciamiento',
          'agenciamiento base',
          'full agency fee',
          'protecting agency fee',
        ],
      },
      {
        id: 'ag-extra-days',
        indexLabel: '02',
        label: 'Agency Fee - Extra Days',
        chapterKey: 'agency_fee',
        pillar: 'Agenciamiento',
        defaultChapter: 'Agency Fee',
        defaultCargoService: 'Agenciamiento (Agency Fee)',
        aliases: [
          'agency fee - extra days',
          'agency fee extra days',
          'extra days',
          'additional days',
          'dias adicionales',
          'extra day',
        ],
      },
      {
        id: 'ag-extra-berth',
        indexLabel: '03',
        label: 'Agency Fee - Extra Berth',
        chapterKey: 'agency_fee',
        pillar: 'Agenciamiento',
        defaultChapter: 'Agency Fee',
        defaultCargoService: 'Agenciamiento (Agency Fee)',
        aliases: [
          'agency fee - extra berth',
          'agency fee extra berth',
          'extra berth',
          'extra anchorage',
          'additional berth',
          'shifting berth',
          'muelle adicional',
          'enmienda',
        ],
      },
      {
        id: 'ag-other-agency-fee',
        indexLabel: '04',
        label: 'Other Agency Fee',
        chapterKey: 'agency_fee',
        pillar: 'Agenciamiento',
        defaultChapter: 'Agency Fee',
        defaultCargoService: 'Agenciamiento (Agency Fee)',
        aliases: [
          'other agency fee',
          'other agency charges',
          'otros cargos de agenciamiento',
          'otros honorarios de agencia',
        ],
      },
      {
        id: 'ag-documentation-fee',
        indexLabel: '05',
        label: 'Documentation Fee',
        chapterKey: 'agency_fee',
        pillar: 'Agenciamiento',
        defaultChapter: 'Agency Fee',
        defaultCargoService: 'Agenciamiento (Agency Fee)',
        aliases: [
          'documentation fee',
          'doc fee',
          'documentacion',
          'documentation customs',
          'customs documentation',
        ],
      },
      {
        id: 'ag-permitting-fee',
        indexLabel: '06',
        label: 'Permiting Fee',
        chapterKey: 'agency_fee',
        pillar: 'Agenciamiento',
        defaultChapter: 'Agency Fee',
        defaultCargoService: 'Agenciamiento (Agency Fee)',
        aliases: [
          'permiting fee',
          'permitting fee',
          'permits fee',
          'permit fee',
          'tramite de permisos',
          'permisos',
        ],
      },
      {
        id: 'ag-project-fee',
        indexLabel: '07',
        label: 'Project Fee',
        chapterKey: 'agency_fee',
        pillar: 'Agenciamiento',
        defaultChapter: 'Agency Fee',
        defaultCargoService: 'Agenciamiento (Agency Fee)',
        aliases: ['project fee', 'project cargo fee', 'carga proyecto'],
      },
      {
        id: 'ag-container-handling-fee',
        indexLabel: '08',
        label: 'Container Handling Fee',
        chapterKey: 'agency_fee',
        pillar: 'Agenciamiento',
        defaultChapter: 'Agency Fee',
        defaultCargoService: 'Agenciamiento (Agency Fee)',
        aliases: [
          'container handling fee',
          'container handling',
          'manejo de contenedores',
        ],
      },
      {
        id: 'ag-transportation-fee',
        indexLabel: '09',
        label: 'Agency Transportation Fee',
        chapterKey: 'agency_fee',
        pillar: 'Agenciamiento',
        defaultChapter: 'Agency Fee',
        defaultCargoService: 'Agenciamiento (Agency Fee)',
        aliases: [
          'agency transportation fee',
          'agency trasnportation fee',
          'agency transport fee',
          'transportation fee',
          'transporte agencia',
          'transporte local agencia',
        ],
      },
      {
        id: 'ag-partner-agency-fee',
        indexLabel: '10',
        label: 'Partner Agency Fee',
        chapterKey: 'agency_fee',
        pillar: 'Agenciamiento',
        defaultChapter: 'Agency Fee',
        defaultCargoService: 'Agenciamiento (Agency Fee)',
        aliases: [
          'partner agency fee',
          'partner agencyfee',
          'sub agency fee',
          'sub-agency fee',
          'partner agent fee',
        ],
      },
    ],
  },

  husbandry_fee: {
    chapterKey: 'husbandry_fee',
    indexLabel: '02',
    pillar: 'Husbandry Services',
    heading: 'Husbandry Fee',
    subtitle: 'Honorarios de atención Husbandry en agenciamiento',
    items: [
      {
        id: 'hu-husbandry-agency-fee',
        indexLabel: '01',
        label: 'Husbandry Agency Fee',
        chapterKey: 'husbandry_fee',
        pillar: 'Husbandry Services',
        defaultChapter: 'Husbandry Fee',
        defaultCargoService: 'Agenciamiento (Agency Fee)',
        aliases: [
          'husbandry agency fee',
          'hsubandry agency fee',
          'husbandry fee',
          'husbandry attendance',
          'base husbandry fee',
        ],
      },
      {
        id: 'hu-handling-technicians',
        indexLabel: '02',
        label: 'Handling Fee Technicians',
        chapterKey: 'husbandry_fee',
        pillar: 'Husbandry Services',
        defaultChapter: 'Husbandry Fee',
        defaultCargoService: 'Agenciamiento (Agency Fee)',
        aliases: [
          'handling fee technicians',
          'technicians handling fee',
          'technicians',
          'technician',
          'tecnicos',
          'superintendents',
          'inspectors',
        ],
      },
      {
        id: 'hu-documentation-delivery',
        indexLabel: '03',
        label: 'Documentation Delivery Fee',
        chapterKey: 'husbandry_fee',
        pillar: 'Husbandry Services',
        defaultChapter: 'Husbandry Fee',
        defaultCargoService: 'Agenciamiento (Agency Fee)',
        aliases: [
          'documentation delivery fee',
          'document delivery fee',
          'courier delivery fee',
          'entrega de documentos',
          'mail delivery',
        ],
      },
      {
        id: 'hu-vetting-class',
        indexLabel: '04',
        label: 'Vetting/Class Co-Ordination Fee',
        chapterKey: 'husbandry_fee',
        pillar: 'Husbandry Services',
        defaultChapter: 'Husbandry Fee',
        defaultCargoService: 'Agenciamiento (Agency Fee)',
        aliases: [
          'vetting/class co-ordination fee',
          'vetting class co-ordination fee',
          'vetting/class coordination fee',
          'vetting class coordination fee',
          'vetting',
          'class coordination',
          'class surveyor',
        ],
      },
      {
        id: 'hu-ship-sanitation',
        indexLabel: '05',
        label: 'Ship Sanitation Control Cert Fee',
        chapterKey: 'husbandry_fee',
        pillar: 'Husbandry Services',
        defaultChapter: 'Husbandry Fee',
        defaultCargoService: 'Agenciamiento (Agency Fee)',
        aliases: [
          'ship sanitation control cert fee',
          'ship sanitation control certificate',
          'ship sanitation',
          'sscec',
          'sscc',
          'sanitation cert',
          'certificado de sanidad',
        ],
      },
      {
        id: 'hu-bunkering-fee',
        indexLabel: '06',
        label: 'Bunkering Fee',
        chapterKey: 'husbandry_fee',
        pillar: 'Husbandry Services',
        defaultChapter: 'Husbandry Fee',
        defaultCargoService: 'Agenciamiento (Agency Fee)',
        aliases: [
          'bunkering fee',
          'bunkering',
          'bunker coordination',
          'suministro de combustible',
          'combustible',
        ],
      },
      {
        id: 'hu-stores-provisions',
        indexLabel: '07',
        label: 'Stores / Provisions Fee',
        chapterKey: 'husbandry_fee',
        pillar: 'Husbandry Services',
        defaultChapter: 'Husbandry Fee',
        defaultCargoService: 'Agenciamiento (Agency Fee)',
        aliases: [
          'stores / provisions fee',
          'strores / provisions fee',
          'stores provisions fee',
          'strores provisions fee',
          'stores / provisions',
          'provisions fee',
          'stores fee',
          'provisiones',
          'avituallamiento',
        ],
      },
      {
        id: 'hu-spare-parts',
        indexLabel: '08',
        label: 'Spare Parts Agency Fee',
        chapterKey: 'husbandry_fee',
        pillar: 'Husbandry Services',
        defaultChapter: 'Husbandry Fee',
        defaultCargoService: 'Agenciamiento (Agency Fee)',
        aliases: [
          'spare parts agency fee',
          'spare parts fee',
          'spare parts',
          'spares',
          'refacciones',
        ],
      },
      {
        id: 'hu-garbage-removal',
        indexLabel: '09',
        label: 'Garbage Removal Fee',
        chapterKey: 'husbandry_fee',
        pillar: 'Husbandry Services',
        defaultChapter: 'Husbandry Fee',
        defaultCargoService: 'Agenciamiento (Agency Fee)',
        aliases: [
          'garbage removal fee',
          'garbage removal',
          'sludge removal',
          'retiro de basura',
          'recoleccion de basura',
          'desechos',
        ],
      },
      {
        id: 'hu-launch-hire',
        indexLabel: '10',
        label: 'Launch Hire Coordination Fee',
        chapterKey: 'husbandry_fee',
        pillar: 'Husbandry Services',
        defaultChapter: 'Husbandry Fee',
        defaultCargoService: 'Agenciamiento (Agency Fee)',
        aliases: [
          'launch hire coordination fee',
          'launch hire cordination fee',
          'launch hire co-ordination fee',
          'launch hire',
          'launch coordination',
          'coordinacion de lancha',
        ],
      },
      {
        id: 'hu-lube-oil-sample',
        indexLabel: '11',
        label: 'Lube Oil Sample Delivery Fee',
        chapterKey: 'husbandry_fee',
        pillar: 'Husbandry Services',
        defaultChapter: 'Husbandry Fee',
        defaultCargoService: 'Agenciamiento (Agency Fee)',
        aliases: [
          'lube oil sample delivery fee',
          'lube oil sample',
          'oil sample delivery',
          'muestras de aceite',
          'lube oil',
        ],
      },
      {
        id: 'hu-nautical-charts',
        indexLabel: '12',
        label: 'Nautical Charts Delivery Fee',
        chapterKey: 'husbandry_fee',
        pillar: 'Husbandry Services',
        defaultChapter: 'Husbandry Fee',
        defaultCargoService: 'Agenciamiento (Agency Fee)',
        aliases: [
          'nautical charts delivery fee',
          'nautical charts',
          'cartas nauticas',
          'charts delivery',
        ],
      },
    ],
  },

  crew_change_fee: {
    chapterKey: 'crew_change_fee',
    indexLabel: '03',
    pillar: 'Crew Change Services',
    heading: 'Crew Change Fee',
    subtitle: 'Honorarios de coordinación de Crew Change en agenciamiento',
    items: [
      {
        id: 'cc-crew-change-handling',
        indexLabel: '01',
        label: 'Crew Change Handling Agency Fee',
        chapterKey: 'crew_change_fee',
        pillar: 'Crew Change Services',
        defaultChapter: 'Crew Change Fee',
        defaultCargoService: 'Agenciamiento (Agency Fee)',
        aliases: [
          'crew change handling agency fee',
          'crew change handling fee',
          'crew change agency fee',
          'crew change fee',
          'crew change',
          'on-signer',
          'off-signer',
          'embarco',
          'desembarco',
          'repatriacion',
          'ok to board',
          'oktb',
        ],
      },
      {
        id: 'cc-shore-leavers',
        indexLabel: '02',
        label: 'Handling Fee Shore Leavers',
        chapterKey: 'crew_change_fee',
        pillar: 'Crew Change Services',
        defaultChapter: 'Crew Change Fee',
        defaultCargoService: 'Agenciamiento (Agency Fee)',
        aliases: [
          'handling fee shore leavers',
          'shore leavers',
          'shore leave',
          'bajada a tierra',
          'permiso de tierra',
        ],
      },
      {
        id: 'cc-medical-attendance',
        indexLabel: '03',
        label: 'Medical Attendance Fee',
        chapterKey: 'crew_change_fee',
        pillar: 'Crew Change Services',
        defaultChapter: 'Crew Change Fee',
        defaultCargoService: 'Agenciamiento (Agency Fee)',
        aliases: [
          'medical attendance fee',
          'medical attendance',
          'medical assistance',
          'atencion medica',
          'consulta medica',
          'medico',
          'hospital',
          'doctor',
        ],
      },
    ],
  },
};

export const ORDERED_AGENCY_FEE_CHAPTERS: ServiceDirectorySection[] = [
  AGENCY_FEE_CHAPTERS.agency_fee,
  AGENCY_FEE_CHAPTERS.husbandry_fee,
  AGENCY_FEE_CHAPTERS.crew_change_fee,
];

export const ALL_SERVICE_DIRECTORY_ITEMS: ServiceDirectoryItem[] =
  ORDERED_AGENCY_FEE_CHAPTERS.flatMap((s) => s.items);

function normalizeText(raw: string): string {
  return String(raw ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[-/_.,]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

interface MatchRule {
  item: ServiceDirectoryItem;
  normAlias: string;
}

const SORTED_MATCH_RULES: MatchRule[] = ALL_SERVICE_DIRECTORY_ITEMS.flatMap((item) =>
  Array.from(new Set([item.label, ...item.aliases])).map((alias) => ({
    item,
    normAlias: normalizeText(alias),
  }))
)
  .filter((r) => r.normAlias.length > 0)
  .sort((a, b) => b.normAlias.length - a.normAlias.length);

const GENERIC_PILLAR_CHAPTERS = new Set([
  'agenciamiento',
  'agenciamiento agency fee',
  'agency fee',
  'husbandry fee',
  'crew change fee',
  'husbandry services',
  'crew change services',
  'tarifas cls',
]);

/**
 * Finds the best canonical fee concept inside Agency Fee / Husbandry Fee / Crew Change Fee.
 */
export function matchServiceDirectoryItem(
  tariff: TariffRecord,
  scopedChapter?: AgencyFeeChapterKey
): ServiceDirectoryItem | null {
  const rules = scopedChapter
    ? SORTED_MATCH_RULES.filter((r) => r.item.chapterKey === scopedChapter)
    : SORTED_MATCH_RULES;

  const normChapter = normalizeText(tariff.chapter);
  const specificChapter = GENERIC_PILLAR_CHAPTERS.has(normChapter) ? '' : normChapter;

  const primaryFields = [
    normalizeText(tariff.optic),
    normalizeText(tariff.conceptEs),
    normalizeText(tariff.conceptEn),
    specificChapter,
  ].filter(Boolean);

  for (const field of primaryFields) {
    for (const rule of rules) {
      if (field === rule.normAlias) return rule.item;
    }
  }

  const combinedPrimary = primaryFields.join(' | ');
  for (const rule of rules) {
    if (combinedPrimary.includes(rule.normAlias)) {
      return rule.item;
    }
  }

  const combinedSecondary = [
    normalizeText(tariff.description),
    normalizeText(tariff.conditionNote),
  ]
    .filter(Boolean)
    .join(' | ');

  if (combinedSecondary) {
    for (const rule of rules) {
      if (combinedSecondary.includes(rule.normAlias)) {
        return rule.item;
      }
    }
  }

  return null;
}

/**
 * Routes a top-level direct tariff (`cls-direct`) to the right workbook tab:
 * - 'agency' (Agenciamiento — includes Agency Fee, Husbandry Fee, and Crew Change Fee!)
 * - 'husbandry' (Standalone Husbandry Services operational sheet)
 * - 'crew_change' (Standalone Crew Change Services operational sheet)
 */
export function classifyServiceKind(t: TariffRecord): DedicatedServiceKind {
  const ch = normalizeText(t.chapter);
  const svc = normalizeText(t.cargoService);

  // Explicit standalone operational sheets tagged via cargoService always stay in their tab
  // regardless of the custom "Tipo" directory label stored in t.chapter.
  if (svc.includes('crew change service') || svc === 'crew change') {
    return 'crew_change';
  }
  if (
    svc.includes('husbandry service') ||
    svc === 'husbandry' ||
    svc.includes('hsuband')
  ) {
    return 'husbandry';
  }

  // Explicit Agenciamiento fee chapters always stay inside the Agenciamiento tab
  if (
    ch === 'agenciamiento' ||
    ch === 'agency fee' ||
    ch === 'husbandry fee' ||
    ch === 'crew change fee' ||
    svc.includes('agenciamiento')
  ) {
    return 'agency';
  }

  if (ch.includes('crew') || ch.includes('tripul') || svc.includes('crew')) {
    return 'crew_change';
  }
  if (
    ch.includes('husband') ||
    ch.includes('hsuband') ||
    svc.includes('husband') ||
    svc.includes('hsuband')
  ) {
    return 'husbandry';
  }
  if (ch.includes('agenc')) {
    return 'agency';
  }

  const hay = normalizeText(`${t.optic} ${t.conceptEs} ${t.conceptEn}`);
  if (
    hay.includes('crew') ||
    hay.includes('tripul') ||
    hay.includes('embarco') ||
    hay.includes('desembarco') ||
    hay.includes('repatriac') ||
    hay.includes('ok to board') ||
    hay.includes('oktb')
  ) {
    return 'crew_change';
  }
  if (
    hay.includes('husband') ||
    hay.includes('hsuband') ||
    hay.includes('ctm') ||
    hay.includes('spare') ||
    hay.includes('refaccion') ||
    hay.includes('bunker') ||
    hay.includes('provision') ||
    hay.includes('stores') ||
    hay.includes('avituall')
  ) {
    return 'husbandry';
  }
  return 'agency';
}

export interface TipoDirectoryGroup {
  key: string;
  indexLabel: string;
  title: string;
  items: TariffRecord[];
}

/**
 * Groups standalone Crew Change / Husbandry tariffs strictly by their "Tipo" column (stored in `chapter`),
 * so the left directory lists each unique Tipo and the right panel displays only the concepts belonging to it.
 */
export function buildTipoDirectoryGroups(tariffs: TariffRecord[]): TipoDirectoryGroup[] {
  const map = new Map<string, TariffRecord[]>();
  for (const t of tariffs) {
    const raw = (t.chapter || '').trim();
    const display = raw || 'Sin Tipo';
    const normKey = normalizeText(display) || 'sin tipo';
    const arr = map.get(normKey);
    if (arr) {
      arr.push(t);
    } else {
      map.set(normKey, [t]);
    }
  }
  return Array.from(map.entries()).map(([normKey, items], idx) => {
    const title = (items[0]?.chapter || '').trim() || 'Sin Tipo';
    return {
      key: normKey,
      indexLabel: String(idx + 1).padStart(2, '0'),
      title,
      items,
    };
  });
}

/**
 * Classifies a tariff inside Agenciamiento or Tarifas CLS into one of the 3 fee chapters:
 * 'agency_fee' (01 Agency Fee), 'husbandry_fee' (02 Husbandry Fee), or 'crew_change_fee' (03 Crew Change Fee).
 */
export function classifyAgencyFeeChapter(t: TariffRecord): AgencyFeeChapterKey {
  const ch = normalizeText(t.chapter);
  if (ch === 'crew change fee') return 'crew_change_fee';
  if (ch === 'husbandry fee') return 'husbandry_fee';
  if (ch === 'agency fee') return 'agency_fee';

  const matched = matchServiceDirectoryItem(t);
  if (matched && matched.id !== 'ag-agency-fee') {
    return matched.chapterKey;
  }

  if (ch.includes('crew') || ch.includes('tripul')) return 'crew_change_fee';
  if (ch.includes('husband') || ch.includes('hsuband')) return 'husbandry_fee';

  const hay = normalizeText(`${t.cargoService} ${t.optic} ${t.conceptEs} ${t.conceptEn}`);
  if (
    hay.includes('crew') ||
    hay.includes('shore leav') ||
    hay.includes('medical') ||
    hay.includes('medic') ||
    hay.includes('tripul')
  ) {
    return 'crew_change_fee';
  }
  if (
    hay.includes('husband') ||
    hay.includes('hsuband') ||
    hay.includes('technician') ||
    hay.includes('vetting') ||
    hay.includes('sanitation') ||
    hay.includes('bunker') ||
    hay.includes('stores') ||
    hay.includes('strores') ||
    hay.includes('provision') ||
    hay.includes('spare') ||
    hay.includes('garbage') ||
    hay.includes('launch hire') ||
    hay.includes('lube oil') ||
    hay.includes('nautical chart')
  ) {
    return 'husbandry_fee';
  }
  return 'agency_fee';
}

export function classifyClsPillar(t: TariffRecord): Exclude<ClsServicePillar, 'all'> {
  const chapterKey = classifyAgencyFeeChapter(t);
  return AGENCY_FEE_CHAPTERS[chapterKey].pillar;
}

/**
 * Groups tariffs belonging to a given Agenciamiento / CLS fee chapter into ONLY that chapter's canonical concepts
 * (plus an optional trailing "Otros conceptos" bucket only if unmatched tariffs exist).
 */
export function buildAgencyChapterConceptGroups(
  tariffs: TariffRecord[],
  chapterKey: AgencyFeeChapterKey
): ServiceIndexGroup[] {
  const section = AGENCY_FEE_CHAPTERS[chapterKey];
  const buckets = new Map<string, TariffRecord[]>();
  for (const item of section.items) {
    buckets.set(item.id, []);
  }
  const unmatched: TariffRecord[] = [];

  for (const t of tariffs) {
    const match = matchServiceDirectoryItem(t, chapterKey);
    if (match && buckets.has(match.id)) {
      buckets.get(match.id)!.push(t);
    } else {
      unmatched.push(t);
    }
  }

  const groups: ServiceIndexGroup[] = section.items.map((item) => ({
    id: item.id,
    indexLabel: item.indexLabel,
    label: item.label,
    chapterKey,
    pillar: item.pillar,
    items: buckets.get(item.id) ?? [],
  }));

  if (unmatched.length > 0) {
    groups.push({
      id: `${chapterKey}-otros`,
      indexLabel: String(section.items.length + 1).padStart(2, '0'),
      label: `Otros conceptos (${section.heading})`,
      chapterKey,
      pillar: section.pillar,
      isOther: true,
      items: unmatched,
    });
  }

  return groups;
}
