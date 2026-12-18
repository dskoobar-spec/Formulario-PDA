export type LanguageMode = 'es' | 'en' | 'both';

export type AccessRole = 'public' | 'user' | 'admin';

export type TariffCategory = 'port' | 'cls';

export type CurrencyCode = 'USD' | 'MXN';

export type SurchargeType = 'percentage' | 'fixed';

export type SurchargeScope = 'cls' | 'port' | 'both';

export type ViewMode = 'ledger' | 'matrix';

export type WorkbookTab =
  | 'port_tariffs'
  | 'agency'
  | 'husbandry'
  | 'crew_change'
  | 'cls_tariffs'
  | 'agreements'
  | 'pda_calculator'
  | 'pda_control'
  | 'admin';

export type ClsServicePillar =
  | 'all'
  | 'Agenciamiento'
  | 'Husbandry Services'
  | 'Crew Change Services';

export const CARGO_SERVICES = [
  'Gastos Portuarios / Navegación',
  'Agenciamiento',
  'Husbandry Services',
  'Crew Change Services',
  'Embarcaciones en General',
  'Embarcaciones Contenedores',
  'Embarcaciones Petroleras / Químicos',
  'Embarcaciones Car Carrier / Ro-Ro',
  'Graneles y Minerales',
  'Cruceros Turísticos',
] as const;

export interface PortRecord {
  id: string;
  code: string;
  name: string;
  state: string;
  coast: string;
  authority: string;
  updatedAt: string;
}

export interface TerminalRecord {
  id: string;
  portId: string;
  code: string;
  name: string;
  operator: string;
  specialty: string;
  berths: number;
  maxDraftM: number;
  notes: string;
  updatedAt: string;
}

export interface SubterminalRecord {
  id: string;
  portId: string;
  terminalId: string;
  code: string;
  name: string;
  berthPosition: string;
  notes: string;
  updatedAt: string;
}

export interface ClsClientRecord {
  id: string;
  code: string;
  name: string;
  category: string; // e.g. 'Directo', 'Naviera / Liner', 'Charterer / Trader', 'Hub Agency'
  contactEmail: string;
  billingCurrency: CurrencyCode;
  isDirect: boolean;
  notes: string;
  updatedAt: string;
}

export interface TariffRecord {
  id: string;
  portId: string | null; // null = applies to ANY port (used for CLS Husbandry & Agency!)
  portName?: string | null;
  portCode?: string | null;
  terminalId: string | null;
  terminalName?: string | null;
  terminalOperator?: string | null;
  subterminalId: string | null;
  subterminalName?: string | null;
  clsClientId: string | null; // null = general port disbursement (same for all CLS)
  clsClientName?: string | null;
  tariffCategory: TariffCategory;
  chapter: string;
  code: string;
  optic: string;
  description: string;
  conceptEs: string;
  conceptEn: string;
  cargoService: string;
  unitBase: string;
  formulaExpr: string; // e.g. 'tarifa', 'TRB * tarifa', 'LOA * tarifa * horas'
  conditionNote: string;
  currency: CurrencyCode;
  rateAmount: number | null; // null = "Por cotizar / Sin factor indicado"
  effectiveDate: string;
  validUntil: string | null;
  operatorRef: string;
  isPublic: boolean;
  updatedAt: string;
}

export interface SurchargeRecord {
  id: string;
  portId: string | null;
  portName?: string | null;
  terminalId: string | null;
  terminalName?: string | null;
  clsClientId: string | null;
  clsClientName?: string | null;
  cargoService: string;
  nameEs: string;
  nameEn: string;
  surchargeType: SurchargeType;
  value: number;
  currency: CurrencyCode;
  triggerCondition: string;
  appliesTo: SurchargeScope;
  updatedAt: string;
}

export interface AgreementRecord {
  id: string;
  clsClientId: string | null;
  clsClientName?: string | null;
  portId: string | null;
  portName?: string | null;
  terminalId: string | null;
  terminalName?: string | null;
  tariffId: string | null;
  cargoService: string;
  title: string;
  referenceCode: string;
  effectiveDate: string;
  expiryDate: string | null;
  fileName: string;
  mimeType: string;
  fileSize: number;
  isPublic: boolean;
  uploadedBy: string;
  uploadedAt: string;
}

export interface PortalSettings {
  brandName: string;
  eyebrowText: string;
  heroTitle: string;
  heroHighlight: string;
  heroSubtitle: string;
  heroImageUrl: string;
  logoImageUrl: string;
  logoOpacity: number;
  defaultRoe: number;
  footerText: string;
  sheetsBridgeUrl: string;
  sheetsSpreadsheetUrl: string;
  lastSyncAt: string | null;
}

export interface DirectorySummary {
  totalPorts: number;
  totalTerminals: number;
  totalSubterminals: number;
  totalPortTariffs: number;
  totalClsClients: number;
  totalClsTariffs: number;
  totalSurcharges: number;
  publicAgreements: number;
}

export interface BootstrapPayload {
  ports: PortRecord[];
  terminals: TerminalRecord[];
  subterminals: SubterminalRecord[];
  clsClients: ClsClientRecord[];
  cargoServices: string[];
  settings: PortalSettings;
  summary: DirectorySummary;
}

export interface FilterState {
  portId: string;
  terminalId: string;
  subterminalId: string;
  chapter: string;
  clsClientId: string;
  cargoService: string;
  includeGeneralFederal: boolean;
  searchQuery: string;
  roe: number;
}

export interface VesselFormulaVars {
  TRB: number;
  LOA: number;
  horas: number;
  dias: number;
  remolcadores: number;
  toneladas: number;
  personas: number;
  cabos: number;
  cantidad: number;
  montoCTM: number;
}

export interface TariffFormInput {
  portId: string | null;
  terminalId: string | null;
  subterminalId: string | null;
  clsClientId: string | null;
  tariffCategory: TariffCategory;
  chapter: string;
  code?: string;
  optic?: string;
  description?: string;
  conceptEs: string;
  conceptEn: string;
  cargoService: string;
  unitBase: string;
  formulaExpr: string;
  conditionNote: string;
  currency: CurrencyCode;
  rateAmount: number | null;
  effectiveDate: string;
  validUntil: string | null;
  operatorRef: string;
  isPublic: boolean;
}

export interface SurchargeFormInput {
  portId: string | null;
  terminalId: string | null;
  clsClientId: string | null;
  cargoService: string;
  nameEs: string;
  nameEn: string;
  surchargeType: SurchargeType;
  value: number;
  currency: CurrencyCode;
  triggerCondition: string;
  appliesTo: SurchargeScope;
}
