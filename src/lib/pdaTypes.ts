import type { CurrencyCode } from './types';

export type PdaSubItemCalcMode =
  | 'per_qty'
  | 'fixed'
  | 'grt_rate'
  | 'loa_hrs'
  | 'tug_hrs'
  | 'crew_on'
  | 'crew_off'
  | 'crew_total'
  | 'inspectors'
  | 'technicians'
  | 'agency_extra_days'
  | 'pct_agency'
  | 'custom_formula';

export interface PdaRubroConfig {
  id: string;
  title: string;
  subtitle: string;
  pdfHeader: string;
}

export type PdaScheduleType = 'ordinario' | 'extraordinario';

export interface PdaSubItem {
  id: string;
  label: string;
  labelEn: string;
  unitLabel: string;
  calcMode: PdaSubItemCalcMode;
  customFormula?: string;
  scheduleType?: PdaScheduleType;
  rate: number;
  qty: number;
  nights?: number;
  manualQtyOverride?: boolean;
  linkedTariffId?: string;
  linkedSource?: string;
}

export interface PdaConcept {
  id: string;
  rubroId: string;
  code: string;
  provider: string;
  title: string;
  pdfTitle: string;
  currency: CurrencyCode;
  vatPct: number;
  active: boolean;
  mode: 'breakdown' | 'flat';
  flatCalcMode?: PdaSubItemCalcMode;
  flatCustomFormula?: string;
  flatRate?: number;
  flatQty?: number;
  customRemarks?: string;
  tariffChapterMatch?: string;
  linkedTariffId?: string;
  linkedSource?: string;
  subItems: PdaSubItem[];
}

export interface PdaCustomField {
  id: string;
  label: string;
  value: string;
  column: 'left' | 'right';
  visible: boolean;
}

export interface PdaFormData {
  // Ordered strictly per user specification:
  // 1. Producto, 2. Tipo de buque, 3. Propósito, 4. Puerto, 5. Terminal,
  // 6. Principal, 7. Invoice, 8. Buque, 9. DWT, 10. GRT, 11. LOA, 12. Beam,
  // 13. Quantity, 14. Rate, 15. Port Stay, 16. ROE, 17. ETA
  product: string;
  vesselType: string;
  purpose: string;
  portId: string;
  terminalId: string;
  principal: string;
  clsClientId: string;
  invoiceNumber: string;
  vesselName: string;
  dwt: number;
  grt: number;
  loa: number;
  beam: number;
  quantity: number;
  quantityUnit: string;
  opsRate: number;
  opsRateUnit: string;
  portStayHours: number;
  manualPortStay: boolean;
  tugHours: number;
  roe: number;
  eta: string;

  // Alternate Crew Change / Husbandry counts (auto-multiply in Crew & Husbandry formulas)
  crewOn: number;
  crewOff: number;
  inspectors: number;
  technicians: number;

  // Visibility checkboxes for official PDF / Summary
  visibility: {
    product: boolean;
    vesselType: boolean;
    purpose: boolean;
    port: boolean;
    terminal: boolean;
    principal: boolean;
    invoice: boolean;
    vessel: boolean;
    dwt: boolean;
    grt: boolean;
    loa: boolean;
    beam: boolean;
    quantity: boolean;
    opsRate: boolean;
    portStay: boolean;
    roe: boolean;
    eta: boolean;
  };

  // Independent master toggles for the 4 main PDA sections (port, crew, husbandry, agency)
  // Unchecking a section omits it from the PDA, totals, and PDF without losing inner concept selections.
  enabledRubros?: Record<string, boolean>;

  customFields: PdaCustomField[];
}

export interface PdaPdfTemplateSettings {
  documentTitle: string;
  advanceNotice: string;
  indicativeNote: string;
  officeTitle: string;
  officeLines: string[];
  bankTitle: string;
  bankLines: string[];
  remittanceNotice: string;
  disclaimer: string;
  portStayFootnote: string;
}

export interface PdaFieldLabels {
  product: string;
  vesselType: string;
  purpose: string;
  port: string;
  terminal: string;
  principal: string;
  invoice: string;
  vessel: string;
  dwt: string;
  grt: string;
  loa: string;
  beam: string;
  quantity: string;
  opsRate: string;
  portStay: string;
  roe: string;
  eta: string;
  crewOn: string;
  crewOff: string;
  inspectors: string;
  technicians: string;
}

export interface PdaWorkspaceConfig {
  vesselTypes: string[];
  purposes: string[];
  products: string[];
  rubros: PdaRubroConfig[];
  fieldLabels: PdaFieldLabels;
  pdfSettings: PdaPdfTemplateSettings;
  defaultConcepts: PdaConcept[];
  pdaDriveFolderUrl?: string;
  pdaDriveFolderName?: string;
  updatedAt?: string;
}

export interface PdaComputedSubItem {
  subItem: PdaSubItem;
  effectiveQty: number;
  isAutoLinkedCrew: boolean;
  amountNative: number;
  amountUsd: number;
  amountMxn: number;
}

export interface PdaComputedConcept {
  concept: PdaConcept;
  subItems: PdaComputedSubItem[];
  subtotalNativeBeforeVat: number;
  vatNative: number;
  totalNative: number;
  totalUsd: number;
  totalMxn: number;
  remarks: string;
}

export interface PdaComputedRubro {
  rubro: PdaRubroConfig;
  enabled: boolean;
  concepts: PdaComputedConcept[];
  subtotalUsd: number;
  subtotalMxn: number;
}

export interface PdaCalculationResult {
  rubros: PdaComputedRubro[];
  effectivePortStayHours: number;
  effectivePortStayDays: number;
  grandTotalUsd: number;
  grandTotalMxn: number;
}

export interface PdaSavedRecord {
  id: string;
  createdAt: string;
  updatedAt: string;
  filename: string;
  portId: string;
  portName: string;
  vesselName: string;
  vesselType: string;
  purpose: string;
  product: string;
  principal: string;
  totalUsd: number;
  totalMxn: number;
  sheetUrl?: string | null;
  drivePdfUrl?: string | null;
  driveFolderId?: string | null;
  formData: PdaFormData;
  concepts: PdaConcept[];
}

export interface PdaOpsRateRecord {
  id: string;
  portId: string;
  portName: string;
  terminalId: string;
  terminalName: string;
  product: string;
  vesselType: string;
  purpose: string;
  opsRate: number;
  opsRateUnit: string;
  quantityUnit: string;
  notes: string;
  updatedAt: string;
}

