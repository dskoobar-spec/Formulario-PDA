import { jsPDF } from 'jspdf';
import * as XLSX from 'xlsx';
import { resolvePublicAssetUrl } from './assetUrl';
import {
  OFFICIAL_MEXICO_FLAG_ASPECT_RATIO,
  OFFICIAL_MEXICO_FLAG_DATA_URI,
  OFFICIAL_PDA_LOGO_ASPECT_RATIO,
  OFFICIAL_PDA_LOGO_DATA_URI,
} from './pdaBrandAssets';
import type {
  PdaCalculationResult,
  PdaFormData,
  PdaPdfTemplateSettings,
} from './pdaTypes';

export function safeNum(val: unknown): number {
  const n = typeof val === 'number' ? val : Number(val);
  return Number.isFinite(n) ? n : 0;
}

export function fmtUsd(val: unknown): string {
  return safeNum(val).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function fmtInt(val: unknown): string {
  return Math.round(safeNum(val)).toLocaleString('en-US');
}

export function fmtDec2(val: unknown): string {
  return safeNum(val).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function fmtDateOfficial(date: Date = new Date()): string {
  const months = [
    'Jan',
    'Feb',
    'Mar',
    'Apr',
    'May',
    'Jun',
    'Jul',
    'Aug',
    'Sep',
    'Oct',
    'Nov',
    'Dec',
  ];
  const day = date.getDate();
  const suffix =
    day % 10 === 1 && day !== 11
      ? 'st'
      : day % 10 === 2 && day !== 12
        ? 'nd'
        : day % 10 === 3 && day !== 13
          ? 'rd'
          : 'th';
  return `${months[date.getMonth()]} ${day}${suffix}, ${date.getFullYear()}.`;
}

export interface OfficialPdaExportParams {
  filename: string;
  portName: string;
  terminalName: string;
  form: PdaFormData;
  calc: PdaCalculationResult;
  pdfSettings: PdaPdfTemplateSettings;
  logoUrl?: string;
}

export interface OfficialPdaInfoCell {
  label: string;
  value: string;
  unit?: string;
  note?: string;
}

export interface OfficialPdaInfoRow {
  left: OfficialPdaInfoCell | null;
  right: OfficialPdaInfoCell | null;
}

export interface OfficialPdaSectionRow {
  id: string;
  concept: string;
  remarks: string;
  amountUsd: number | null;
}

export interface OfficialPdaSection {
  id: string;
  header: string;
  rows: OfficialPdaSectionRow[];
  advanceNotice?: string;
  subtotalUsd: number;
}

export interface OfficialPdaViewModel {
  dateText: string;
  invoiceNumber: string;
  showInvoice: boolean;
  documentTitle: string;
  infoRows: OfficialPdaInfoRow[];
  sections: OfficialPdaSection[];
  grandTotalUsd: number;
  indicativeNote: string;
  officeTitle: string;
  officeLines: string[];
  bankTitle: string;
  bankLines: string[];
  remittanceNotice: string;
  disclaimerMain: string;
  disclaimerBilling: string;
}

export const OFFICIAL_PDA_LOGO_URL = OFFICIAL_PDA_LOGO_DATA_URI;
export const OFFICIAL_MEXICO_FLAG_URL = OFFICIAL_MEXICO_FLAG_DATA_URI;

export function resolveOfficialPdaLogoUrl(logoUrl?: string): string {
  const clean = (logoUrl || '').trim();
  if (
    !clean ||
    clean === '/assets/inchcape_logo.png' ||
    clean === '/assets/aistudio/LOGO_ISS_fdb3b784.png' ||
    clean.includes('inchcape_logo_nav')
  ) {
    return OFFICIAL_PDA_LOGO_DATA_URI;
  }
  return resolvePublicAssetUrl(clean);
}

const DEFAULT_OFFICE_LINES = [
  'Salvador Diaz Miron # 2115B, Col. Puerto Mexico',
  'Coatzacoalcos, Mexico. CP. 96510',
  'Telephone: +52 921 1456202',
  'Email: ISS.Coatza@iss-shipping.com',
  'Email: Ana.Ahuet@iss-shipping.com',
  'Email: Rafael.Dominguez@iss-shipping.com',
  'Email: Jose.Martinez@iss-shipping.com',
];

const DEFAULT_BANK_LINES = [
  'Citibank, N.A. London Branch',
  'Bank Address: 33 Canada Square, Canary Wharf, London E14 5LB, United Kingdom.',
  'Account No: GB90CITI18500814230531',
  'Swift Number: CITIGB2L',
  'Currency: USD US Dollar',
  'Account owner: ISS MARINE SERVICES MEXICO SA DE CV',
];

const DEFAULT_DISCLAIMER_MAIN =
  'DISCLAIMER: The information in this document is for general information purposes only. Whilst all reasonable endeavours are made to make this information as reliable as possible, including, where applicable, as regards taxes and exchange rates, we make no representations or warranties of any kind, express or implied, about the completeness, accuracy, suitability or availability of the information for any purpose. Any reliance placed on this information is therefore strictly at your own risk: in no event will we be liable for any loss or damage whatsoever, including, without limitation, indirect or consequential loss or damage, arising from or out of, or in connection with, the use of this information.';

const DEFAULT_DISCLAIMER_BILLING =
  'Our standard billing method will be via email and you will receive your final Disbursement Account ("DA") in \'.PDF\' format. If you require the DA to be sent via the mail, this should be explicitly requested at/upon appointment.';

function splitDisclaimer(rawDisclaimer: string): { main: string; billing: string } {
  const clean = (rawDisclaimer || '').trim();
  if (!clean) {
    return { main: DEFAULT_DISCLAIMER_MAIN, billing: DEFAULT_DISCLAIMER_BILLING };
  }
  const billingMarker = 'Our standard billing method';
  const idx = clean.indexOf(billingMarker);
  if (idx > 0) {
    return {
      main: clean.slice(0, idx).trim(),
      billing: clean.slice(idx).trim(),
    };
  }
  return { main: clean, billing: '' };
}

/**
 * Shared view model used by jsPDF export, Google Drive PDF upload, HTML preview modal,
 * and browser print — guarantees 100% consistent data, exact 7-row paired Vessel/Operation
 * grid alignment, and zero NaN/undefined values.
 */
export function buildOfficialPdaViewModel(
  params: OfficialPdaExportParams,
  date: Date = new Date()
): OfficialPdaViewModel {
  const { form, calc, pdfSettings } = params;
  const vis = form.visibility;

  const portDisplay =
    vis.terminal && params.terminalName
      ? `${(params.portName || 'COATZACOALCOS').toUpperCase()} · ${params.terminalName}`
      : `${(params.portName || 'COATZACOALCOS').toUpperCase()}; MX`;

  const daysPadded = String(Math.max(1, Math.round(safeNum(calc.effectivePortStayDays)))).padStart(
    2,
    '0'
  );
  const hoursClean = Math.max(0, Math.round(safeNum(calc.effectivePortStayHours)));
  const portStayFootnote =
    (pdfSettings.portStayFootnote || 'Subject to rate and weather conditions').trim();

  // Exact 7-row paired layout matching the official Inchcape PROFORMA DISBURSEMENT ACCOUNT PDF
  const pairedRows: OfficialPdaInfoRow[] = [
    {
      left: vis.principal
        ? { label: 'PRINCIPAL:', value: (form.principal || 'TO BE ADVISED').trim() }
        : null,
      right: vis.vessel
        ? { label: 'VESSEL:', value: (form.vesselName || 'TBN').trim() }
        : null,
    },
    {
      left: vis.port ? { label: 'PORT:', value: portDisplay } : null,
      right: vis.dwt ? { label: 'DWT:', value: fmtInt(form.dwt), unit: 'MT' } : null,
    },
    {
      left: vis.purpose ? { label: 'PURPOSE:', value: (form.purpose || '').trim() } : null,
      right: vis.vesselType
        ? { label: 'VESSEL TYPE:', value: (form.vesselType || '').trim() }
        : null,
    },
    {
      left: vis.product ? { label: 'CARGO:', value: (form.product || '').trim() } : null,
      right: vis.grt ? { label: 'GRT:', value: fmtInt(form.grt), unit: 'MT' } : null,
    },
    {
      left: vis.quantity
        ? {
            label: 'QUANTITY:',
            value: fmtInt(form.quantity),
            unit: (form.quantityUnit || 'CBM').trim(),
          }
        : null,
      right: vis.loa ? { label: 'LOA:', value: fmtDec2(form.loa), unit: 'MTS' } : null,
    },
    {
      left: vis.opsRate
        ? {
            label: 'OPS RATE:',
            value: fmtInt(form.opsRate),
            unit: (form.opsRateUnit || 'CBM').trim(),
          }
        : null,
      right: vis.beam ? { label: 'BEAM:', value: fmtDec2(form.beam), unit: 'MTS' } : null,
    },
    {
      left: vis.portStay
        ? {
            label: 'PORT STAY:',
            value: String(hoursClean),
            unit: 'HRS',
            note: `${daysPadded} days aprox + - /- ${portStayFootnote}`,
          }
        : null,
      right: vis.eta ? { label: 'ETA:', value: (form.eta || 'TBC').trim() } : null,
    },
  ];

  const infoRows = pairedRows.filter((row) => row.left !== null || row.right !== null);

  // Append custom visible fields & active Crew/Husbandry counts cleanly if present
  const extraLeft: OfficialPdaInfoCell[] = [];
  const extraRight: OfficialPdaInfoCell[] = [];
  for (const cf of form.customFields || []) {
    if (!cf.visible || !cf.label.trim()) continue;
    const cell: OfficialPdaInfoCell = {
      label: `${cf.label.trim().toUpperCase()}:`,
      value: (cf.value || '').trim(),
    };
    if (cf.column === 'right') extraRight.push(cell);
    else extraLeft.push(cell);
  }

  const crewOn = safeNum(form.crewOn);
  const crewOff = safeNum(form.crewOff);
  const inspectors = safeNum(form.inspectors);
  const technicians = safeNum(form.technicians);
  if (crewOn > 0 || crewOff > 0 || inspectors > 0 || technicians > 0) {
    extraRight.push({
      label: 'CREW / HUSB:',
      value: `ON:${crewOn} OFF:${crewOff} INSP:${inspectors} TECH:${technicians}`,
    });
  }

  const extraCount = Math.max(extraLeft.length, extraRight.length);
  for (let i = 0; i < extraCount; i++) {
    infoRows.push({
      left: extraLeft[i] ?? null,
      right: extraRight[i] ?? null,
    });
  }

  // Build dynamic charge tables (keep zero-amount Agency lines cleanly blank just like official PDF)
  const sections: OfficialPdaSection[] = [];
  for (const rubroBlock of calc.rubros) {
    if (rubroBlock.enabled === false) continue;
    const activeItems = rubroBlock.concepts.filter((c) => {
      if (!c.concept.active) return false;
      const usd = safeNum(c.totalUsd);
      return usd > 0 || c.concept.rubroId === 'agency';
    });
    if (activeItems.length === 0) continue;

    sections.push({
      id: rubroBlock.rubro.id,
      header: rubroBlock.rubro.pdfHeader || rubroBlock.rubro.title,
      rows: activeItems.map((item) => {
        const usd = safeNum(item.totalUsd);
        return {
          id: item.concept.id,
          concept: (item.concept.pdfTitle || item.concept.title || '').trim(),
          remarks: (item.remarks || '').trim(),
          amountUsd: usd > 0 ? usd : null,
        };
      }),
      advanceNotice:
        rubroBlock.rubro.id === 'agency'
          ? (
              pdfSettings.advanceNotice ||
              '100% Advance of the Pda sent 7 days before arrival vessel is required.'
            ).trim()
          : undefined,
      subtotalUsd: safeNum(rubroBlock.subtotalUsd),
    });
  }

  const { main: disclaimerMain, billing: disclaimerBilling } = splitDisclaimer(
    pdfSettings.disclaimer
  );

  return {
    dateText: fmtDateOfficial(date),
    invoiceNumber: (form.invoiceNumber || '').trim(),
    showInvoice: Boolean(vis.invoice),
    documentTitle: (pdfSettings.documentTitle || 'PROFORMA DISBURSEMENT ACCOUNT').trim(),
    infoRows,
    sections,
    grandTotalUsd: safeNum(calc.grandTotalUsd),
    indicativeNote: (
      pdfSettings.indicativeNote ||
      '** Indicative rate for information only, This is subject to change acc to daily rate fluctuation.'
    ).trim(),
    officeTitle: (
      pdfSettings.officeTitle || 'ISS Coatzacoalcos, Mexico. Office Full Style'
    ).trim(),
    officeLines:
      pdfSettings.officeLines && pdfSettings.officeLines.length > 0
        ? pdfSettings.officeLines
        : DEFAULT_OFFICE_LINES,
    bankTitle: (pdfSettings.bankTitle || 'ISS Bank Details for deposit purpose').trim(),
    bankLines:
      pdfSettings.bankLines && pdfSettings.bankLines.length > 0
        ? pdfSettings.bankLines
        : DEFAULT_BANK_LINES,
    remittanceNotice: (
      pdfSettings.remittanceNotice ||
      'Please arrange to remit the above total amount (full funds) to our bank account 07 DAYS BEFORE ARRIVAL OF VESSEL. In case you are acting on behalf of another party, please state clearly the name and full style of this party, stating specifically which services should be charged to their account.'
    ).trim(),
    disclaimerMain,
    disclaimerBilling,
  };
}

interface LoadedImageAsset {
  dataUrl: string;
  format: 'PNG' | 'JPEG' | 'WEBP';
  aspectRatio: number; // width / height
}

function detectDataUrlFormat(dataUrl: string): 'PNG' | 'JPEG' | 'WEBP' {
  if (dataUrl.startsWith('data:image/jpeg') || dataUrl.startsWith('data:image/jpg')) {
    return 'JPEG';
  }
  if (dataUrl.startsWith('data:image/webp')) {
    return 'WEBP';
  }
  return 'PNG';
}

async function measureDataUrlAspectRatio(
  dataUrl: string,
  defaultAspectRatio: number
): Promise<number> {
  if (dataUrl === OFFICIAL_PDA_LOGO_DATA_URI) return OFFICIAL_PDA_LOGO_ASPECT_RATIO;
  if (dataUrl === OFFICIAL_MEXICO_FLAG_DATA_URI) return OFFICIAL_MEXICO_FLAG_ASPECT_RATIO;
  if (typeof Image === 'undefined') return defaultAspectRatio;
  const dims = await new Promise<{ w: number; h: number } | null>((resolve) => {
    const img = new Image();
    img.onload = () =>
      resolve(
        img.naturalWidth > 0 && img.naturalHeight > 0
          ? { w: img.naturalWidth, h: img.naturalHeight }
          : null
      );
    img.onerror = () => resolve(null);
    img.src = dataUrl;
  });
  return dims ? dims.w / dims.h : defaultAspectRatio;
}

async function loadImageAsset(
  url: string,
  defaultAspectRatio: number = OFFICIAL_PDA_LOGO_ASPECT_RATIO
): Promise<LoadedImageAsset | null> {
  const trimmed = (url || '').trim();
  if (!trimmed) return null;

  // Direct inline Data URI fast path: zero network calls, works in browser, iframe, offline & Node
  if (trimmed.startsWith('data:image/')) {
    const format = detectDataUrlFormat(trimmed);
    const aspectRatio = await measureDataUrlAspectRatio(trimmed, defaultAspectRatio);
    return { dataUrl: trimmed, format, aspectRatio };
  }

  if (typeof fetch !== 'function' || typeof FileReader === 'undefined') return null;
  try {
    const res = await fetch(trimmed, { credentials: 'same-origin' });
    if (!res.ok) return null;
    const blob = await res.blob();
    if (blob.type && !blob.type.toLowerCase().startsWith('image/')) {
      return null;
    }
    const dataUrl = await new Promise<string | null>((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(typeof reader.result === 'string' ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
    if (!dataUrl || !dataUrl.startsWith('data:image/')) return null;

    const format = detectDataUrlFormat(dataUrl);
    const aspectRatio = await measureDataUrlAspectRatio(dataUrl, defaultAspectRatio);
    return { dataUrl, format, aspectRatio };
  } catch {
    return null;
  }
}

function drawMexicanFlagFallback(doc: jsPDF, x: number, y: number, w: number, h: number) {
  // Fallback only used in headless environments where fetch/DOM Image is unavailable
  const stripeW = w / 3;
  doc.setFillColor(0, 104, 71);
  doc.rect(x, y, stripeW, h, 'F');
  doc.setFillColor(255, 255, 255);
  doc.rect(x + stripeW, y, stripeW, h, 'F');
  doc.setFillColor(206, 17, 38);
  doc.rect(x + stripeW * 2, y, stripeW, h, 'F');
}

function drawVectorInchcapeLogo(doc: jsPDF, x: number, y: number, w: number, h: number) {
  // Clean corporate navy fallback matching Inchcape's sleek dark-teal gradient mark
  doc.setFillColor(11, 42, 66);
  doc.roundedRect(x, y, w, h, 2, 2, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(Math.min(13, h * 0.72));
  doc.text('INCHCAPE', x + 4, y + h * 0.56);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(Math.min(6.0, h * 0.34));
  doc.setTextColor(214, 70, 96);
  doc.text('S H I P P I N G   S E R V I C E S', x + 4.2, y + h * 0.8);
}

interface LayoutMetrics {
  scale: number;
  logoH: number;
  logoMaxW: number;
  flagW: number;
  flagH: number;
  headerGap: number;
  metaLineH: number;
  bannerH: number;
  infoRowH: number;
  tableHeaderH: number;
  lineH: number;
  rowPadY: number;
  minRowH: number;
  advanceRowH: number;
  subtotalRowH: number;
  sectionGap: number;
  grandTotalGap: number;
  grandTotalH: number;
  footerLineH: number;
  footerGap: number;
  fontTitle: number;
  fontInfo: number;
  fontTableHeader: number;
  fontTableBody: number;
  fontSubtotal: number;
  fontGrandTotal: number;
  fontFooterTitle: number;
  fontFooterBody: number;
  fontDisclaimer: number;
}

function computeMetrics(scale: number): LayoutMetrics {
  const s = Math.max(0.42, Math.min(1, scale));
  const fs = Math.max(0.68, Math.min(1, 0.68 + 0.32 * s));
  const flagW = 16.5 * (0.78 + 0.22 * s); // official 640/366 ratio, smoothly adapts with density
  return {
    scale: s,
    logoH: 19.5 * (0.68 + 0.32 * s),
    logoMaxW: 50.0 * (0.72 + 0.28 * s),
    flagW,
    flagH: flagW / (640 / 366),
    headerGap: 14.5 * s, // ~48px generous executive air below logo/flag before Date & Proforma table
    metaLineH: 3.6 * s,
    bannerH: 5.8 * (0.8 + 0.2 * s),
    infoRowH: 4.35 * (0.76 + 0.24 * s), // crisp single-line rows with clean vertical air
    tableHeaderH: 5.0 * (0.8 + 0.2 * s),
    lineH: 3.05 * (0.78 + 0.22 * s),
    rowPadY: 1.55 * s, // balanced top & bottom cell padding without tall bloated rows
    minRowH: 4.35 * (0.76 + 0.24 * s),
    advanceRowH: 4.45 * (0.78 + 0.22 * s),
    subtotalRowH: 4.8 * (0.8 + 0.2 * s),
    sectionGap: 2.8 * s, // ~10px cohesive gap between Vessel, Port, Crew, Husbandry & Agency tables
    grandTotalGap: 2.2 * s, // ~8px cohesive gap before Grand Total green bar
    grandTotalH: 5.2 * (0.82 + 0.18 * s),
    footerLineH: 2.95 * (0.8 + 0.2 * s),
    footerGap: 2.8 * s, // ~10px cohesive separation between footer blocks
    fontTitle: 9.6 * fs,
    fontInfo: 7.35 * fs,
    fontTableHeader: 7.6 * fs,
    fontTableBody: 7.05 * fs,
    fontSubtotal: 7.35 * fs,
    fontGrandTotal: 7.95 * fs,
    fontFooterTitle: 6.85 * fs,
    fontFooterBody: 6.4 * fs,
    fontDisclaimer: 5.95 * fs,
  };
}

interface FittedCellText {
  lines: string[];
  fontSize: number;
}

/**
 * Keeps text cleanly on 1 single line whenever it fits within a gentle font adjustment
 * (avoiding awkward 1-2 word orphan wraps onto a double row). Only genuinely long
 * multi-clause texts wrap onto multiple lines cleanly.
 */
function fitSingleOrWrappedCell(
  doc: jsPDF,
  rawText: string,
  maxW: number,
  baseFontSize: number,
  minSingleLineFontSize: number
): FittedCellText {
  const text = (rawText || '').replace(/\s+/g, ' ').trim();
  if (!text) return { lines: [' '], fontSize: baseFontSize };

  doc.setFontSize(baseFontSize);
  const baseW = doc.getTextWidth(text);
  if (baseW <= maxW) {
    return { lines: [text], fontSize: baseFontSize };
  }

  // Gently scale down font size to keep on 1 crisp single line if within comfortable legibility
  const neededFont = baseFontSize * (maxW / baseW) * 0.985;
  if (neededFont >= minSingleLineFontSize) {
    return { lines: [text], fontSize: neededFont };
  }

  // Truly long text: wrap cleanly at minSingleLineFontSize
  doc.setFontSize(minSingleLineFontSize);
  const lines = doc.splitTextToSize(text, maxW);
  return { lines: lines.length > 0 ? lines : [text], fontSize: minSingleLineFontSize };
}

function measureDocumentHeight(
  doc: jsPDF,
  vm: OfficialPdaViewModel,
  m: LayoutMetrics,
  contentW: number
): number {
  const colConceptW = contentW * 0.28;
  const colRemarksW = contentW * 0.58;
  const estLogoH = Math.min(m.logoH, m.logoMaxW / (1024 / 403));

  let h = 0;
  h += estLogoH + m.headerGap;
  h += m.metaLineH * 0.6;
  h += m.bannerH;
  h += vm.infoRows.length * m.infoRowH + m.sectionGap;

  doc.setFont('helvetica', 'normal');
  const minCellFont = Math.max(5.4, m.fontTableBody * 0.84);
  for (let sIdx = 0; sIdx < vm.sections.length; sIdx++) {
    const sec = vm.sections[sIdx];
    h += m.tableHeaderH;
    for (const row of sec.rows) {
      const cFit = fitSingleOrWrappedCell(doc, row.concept, colConceptW - 3.6, m.fontTableBody, minCellFont);
      const rFit = fitSingleOrWrappedCell(doc, row.remarks, colRemarksW - 3.6, m.fontTableBody, minCellFont);
      const lines = Math.max(cFit.lines.length, rFit.lines.length, 1);
      h += Math.max(m.minRowH, lines * m.lineH + m.rowPadY);
    }
    if (sec.advanceNotice) h += m.advanceRowH;
    h += m.subtotalRowH + (sIdx === vm.sections.length - 1 ? m.grandTotalGap : m.sectionGap);
  }

  h += m.grandTotalH + m.footerGap + 0.6;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(m.fontFooterBody);
  const indLines = doc.splitTextToSize(vm.indicativeNote, contentW);
  h += Math.max(1, indLines.length) * m.footerLineH + m.footerGap;

  // Independent 45% Left (Office) / 55% Right (Bank Details) columns
  doc.setFont('helvetica', 'normal');
  const leftColW = contentW * 0.44;
  const rightColW = contentW * 0.54;
  const minFootFont = Math.max(5.2, m.fontFooterBody * 0.86);
  let leftColH = m.footerLineH * 1.15;
  for (const line of vm.officeLines) {
    const fit = fitSingleOrWrappedCell(doc, line, leftColW, m.fontFooterBody, minFootFont);
    leftColH += fit.lines.length * m.footerLineH;
  }
  let rightColH = m.footerLineH * 1.15;
  for (const line of vm.bankLines) {
    const fit = fitSingleOrWrappedCell(doc, line, rightColW, m.fontFooterBody, minFootFont);
    rightColH += fit.lines.length * m.footerLineH;
  }
  h += Math.max(leftColH, rightColH) + m.footerGap;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(m.fontFooterBody);
  const remitLines = doc.splitTextToSize(vm.remittanceNotice, contentW);
  h += remitLines.length * m.footerLineH + m.footerGap * 0.8;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(m.fontDisclaimer);
  const discMainLines = doc.splitTextToSize(vm.disclaimerMain, contentW);
  h += discMainLines.length * (m.footerLineH * 0.92);
  if (vm.disclaimerBilling) {
    const discBillLines = doc.splitTextToSize(vm.disclaimerBilling, contentW);
    h += 0.9 * m.scale + discBillLines.length * (m.footerLineH * 0.92);
  }

  return h;
}

/**
 * Builds an exact, dynamically adaptive Letter PDF replicating Inchcape Shipping Services'
 * PROFORMA DISBURSEMENT ACCOUNT corporate format. Automatically scales spacing and typography
 * when extra rubros (Crew Change, Husbandry Services, extra Agency lines) are included so
 * standard & multi-rubro PDAs stay crisp, single-line, and cleanly fitted on 1 vertical page.
 */
export async function buildOfficialPdaPdfDoc(params: OfficialPdaExportParams): Promise<jsPDF> {
  const vm = buildOfficialPdaViewModel(params);
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'letter' });
  const pageW = doc.internal.pageSize.getWidth(); // 215.9 mm
  const pageH = doc.internal.pageSize.getHeight(); // 279.4 mm
  const marginX = 11.5; // balanced executive side margins
  const marginTop = 12; // clean top air above logo/flag
  const marginBottom = 10;
  const contentW = pageW - marginX * 2; // 192.9 mm
  const usableH = pageH - marginTop - marginBottom; // 257.4 mm

  // Pass 1: Solve smooth scale factor so standard & multi-rubro PDAs fit strictly on 1 page
  let metrics = computeMetrics(1.0);
  let measured = measureDocumentHeight(doc, vm, metrics, contentW);
  if (measured > usableH) {
    let ratio = (usableH / measured) * 0.975;
    metrics = computeMetrics(ratio);
    measured = measureDocumentHeight(doc, vm, metrics, contentW);
    if (measured > usableH) {
      ratio = ratio * (usableH / measured) * 0.965;
      metrics = computeMetrics(ratio);
    }
  }

  // Refined Executive Inchcape Palette
  const NAVY: [number, number, number] = [11, 42, 66]; // #0B2A42 deep oceanic slate-navy
  const SUBTOTAL_BG: [number, number, number] = [238, 243, 249]; // #EEF3F9 soft corporate tint
  const ZEBRA_BG: [number, number, number] = [250, 252, 255]; // #FAFCFF whisper row tint
  const GRAND_GREEN: [number, number, number] = [146, 208, 80]; // #92D050 official green highlight
  const BORDER_INNER: [number, number, number] = [182, 196, 212]; // #B6C4D4 crisp hairline
  const BORDER_OUTER: [number, number, number] = [11, 42, 66];
  const RED_LEGAL: [number, number, number] = [192, 0, 0];

  let y = marginTop;
  const pageBottomLimit = pageH - marginBottom;

  // Helper only triggered if an extreme PDA (50+ rows) exceeds minimum readable 1-page scale
  const ensureVerticalSpace = (neededH: number): boolean => {
    if (y + neededH > pageBottomLimit + 0.8) {
      doc.addPage('letter', 'portrait');
      y = marginTop;
      return true;
    }
    return false;
  };

  // =========================================================================
  // A. TOP HEADER: Complete Unclipped Inchcape Logo + Real Official Mexican Flag
  // =========================================================================
  const resolvedLogo = resolveOfficialPdaLogoUrl(params.logoUrl);
  const loadedCustomLogo = await loadImageAsset(resolvedLogo, OFFICIAL_PDA_LOGO_ASPECT_RATIO);
  const logoAsset: LoadedImageAsset = loadedCustomLogo ?? {
    dataUrl: OFFICIAL_PDA_LOGO_DATA_URI,
    format: 'PNG',
    aspectRatio: OFFICIAL_PDA_LOGO_ASPECT_RATIO,
  };
  const flagAsset: LoadedImageAsset = {
    dataUrl: OFFICIAL_MEXICO_FLAG_DATA_URI,
    format: 'PNG',
    aspectRatio: OFFICIAL_MEXICO_FLAG_ASPECT_RATIO,
  };

  let actualLogoH = metrics.logoH;
  if (logoAsset) {
    let drawW = metrics.logoMaxW;
    let drawH = drawW / logoAsset.aspectRatio;
    if (drawH > metrics.logoH) {
      drawH = metrics.logoH;
      drawW = drawH * logoAsset.aspectRatio;
    }
    actualLogoH = drawH;
    try {
      doc.addImage(logoAsset.dataUrl, logoAsset.format, marginX, y, drawW, drawH);
    } catch {
      drawVectorInchcapeLogo(doc, marginX, y, metrics.logoH * (1024 / 403), metrics.logoH);
    }
  } else {
    drawVectorInchcapeLogo(doc, marginX, y, metrics.logoH * (1024 / 403), metrics.logoH);
  }

  // Official Mexican Flag PNG (borderless, proportional width)
  if (flagAsset) {
    const drawFlagW = metrics.flagW;
    const drawFlagH = drawFlagW / flagAsset.aspectRatio;
    try {
      doc.addImage(
        flagAsset.dataUrl,
        flagAsset.format,
        pageW - marginX - drawFlagW,
        y + 0.4,
        drawFlagW,
        drawFlagH
      );
    } catch {
      drawMexicanFlagFallback(
        doc,
        pageW - marginX - metrics.flagW,
        y + 0.4,
        metrics.flagW,
        metrics.flagH
      );
    }
  } else {
    drawMexicanFlagFallback(
      doc,
      pageW - marginX - metrics.flagW,
      y + 0.4,
      metrics.flagW,
      metrics.flagH
    );
  }

  // Clean, cohesive vertical air (~18px at normal density) before Invoice & Date row
  y += actualLogoH + metrics.headerGap;

  // Single horizontal meta row directly above the banner: INVOICE NUMBER (left) | Date (right)
  doc.setTextColor(15, 23, 42);
  doc.setFontSize(metrics.fontInfo);
  if (vm.showInvoice) {
    doc.setFont('helvetica', 'bold');
    doc.text('INVOICE NUMBER:', marginX, y);
    if (vm.invoiceNumber) {
      doc.setFont('helvetica', 'normal');
      doc.text(vm.invoiceNumber, marginX + 26.5, y);
    }
  }
  doc.setFont('helvetica', 'bold');
  const dateValW = doc.getTextWidth(vm.dateText);
  doc.text('Date:', pageW - marginX - dateValW - 9.0, y);
  doc.setFont('helvetica', 'normal');
  doc.text(vm.dateText, pageW - marginX, y, { align: 'right' });

  y += metrics.metaLineH * 0.6;

  // =========================================================================
  // B. FULL-WIDTH SINGLE-LINE BANNER + 6-COLUMN SINGLE-LINE VESSEL & OPS GRID
  // =========================================================================
  const infoBlockTopY = y;

  // Navy Banner: PROFORMA DISBURSEMENT ACCOUNT (strictly 1 centered line)
  const singleLineTitle = vm.documentTitle.replace(/\s+/g, ' ').trim().toUpperCase();
  doc.setFillColor(...NAVY);
  doc.rect(marginX, y, contentW, metrics.bannerH, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  let titleFontSize = metrics.fontTitle;
  doc.setFontSize(titleFontSize);
  const titleW = doc.getTextWidth(singleLineTitle);
  if (titleW > contentW - 6) {
    titleFontSize = titleFontSize * ((contentW - 6) / titleW);
    doc.setFontSize(titleFontSize);
  }
  doc.text(singleLineTitle, pageW / 2, y + metrics.bannerH * 0.67, { align: 'center' });
  y += metrics.bannerH;

  // Balanced 6-Column Vessel Grid so PORT STAY footnote & all fields stay cleanly on 1 single line:
  // Col 1 (12.5% Left Label) | Col 2 (9.5% Left Val) | Col 3 (36% Left Unit + Note)
  // Col 4 (11.5% Right Label, right-aligned) | Col 5 (18.5% Right Val, centered) | Col 6 (12% Right Unit)
  const c1W = contentW * 0.125;
  const c2W = contentW * 0.095;
  const c3W = contentW * 0.36;
  const c4W = contentW * 0.115;
  const c5W = contentW * 0.185;
  const c6W = contentW - c1W - c2W - c3W - c4W - c5W; // 12%

  const c1X = marginX;
  const c2X = c1X + c1W;
  const c3X = c2X + c2W;
  const c4X = c3X + c3W;
  const c5X = c4X + c4W;
  const c6X = c5X + c5W;

  const minInfoFont = Math.max(5.2, metrics.fontInfo * 0.78);

  for (let i = 0; i < vm.infoRows.length; i++) {
    const row = vm.infoRows[i];
    const rowH = metrics.infoRowH;
    const rowY = y;
    const midTextY = rowY + rowH * 0.68;

    doc.setDrawColor(...BORDER_INNER);
    doc.setLineWidth(0.16);
    doc.line(marginX, rowY + rowH, marginX + contentW, rowY + rowH);

    if (row.left) {
      doc.setTextColor(15, 23, 42);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(metrics.fontInfo);
      doc.text(row.left.label, c1X + 1.8, midTextY);
      doc.setFont('helvetica', 'normal');

      if (row.left.unit) {
        doc.text(row.left.value, c2X + c2W / 2, midTextY, { align: 'center' });
        if (row.left.note) {
          const combined = `${row.left.unit}   ${row.left.note}`;
          const noteFit = fitSingleOrWrappedCell(
            doc,
            combined,
            c3W - 2.4,
            metrics.fontInfo * 0.9,
            minInfoFont
          );
          doc.setFontSize(noteFit.fontSize);
          doc.text(noteFit.lines[0], c3X + 1.6, midTextY);
          doc.setFontSize(metrics.fontInfo);
        } else {
          doc.text(row.left.unit, c3X + 1.6, midTextY);
        }
      } else {
        // Spans Col 2 + Col 3 (45.5% width) on 1 crisp line
        const leftFit = fitSingleOrWrappedCell(
          doc,
          row.left.value,
          c2W + c3W - 3.0,
          metrics.fontInfo,
          minInfoFont
        );
        doc.setFontSize(leftFit.fontSize);
        doc.text(leftFit.lines[0], c2X + 1.8, midTextY);
        doc.setFontSize(metrics.fontInfo);
      }
    }

    if (row.right) {
      doc.setTextColor(15, 23, 42);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(metrics.fontInfo);
      doc.text(row.right.label, c5X - 1.8, midTextY, { align: 'right' });
      doc.setFont('helvetica', 'normal');

      if (row.right.unit) {
        doc.text(row.right.value, c5X + c5W / 2, midTextY, { align: 'center' });
        doc.text(row.right.unit, c6X + 1.8, midTextY);
      } else {
        const rightFit = fitSingleOrWrappedCell(
          doc,
          row.right.value,
          c5W + c6W - 3.0,
          metrics.fontInfo,
          minInfoFont
        );
        doc.setFontSize(rightFit.fontSize);
        const fitsInCol5 = doc.getTextWidth(rightFit.lines[0]) <= c5W - 2.4;
        if (fitsInCol5) {
          doc.text(rightFit.lines[0], c5X + c5W / 2, midTextY, { align: 'center' });
        } else {
          doc.text(rightFit.lines[0], c5X + 1.8, midTextY);
        }
        doc.setFontSize(metrics.fontInfo);
      }
    }

    y += rowH;
  }

  // Crisp outer navy border framing Banner + 6-Column Info Grid
  doc.setDrawColor(...BORDER_OUTER);
  doc.setLineWidth(0.38);
  doc.rect(marginX, infoBlockTopY, contentW, y - infoBlockTopY, 'S');
  y += metrics.sectionGap;

  // =========================================================================
  // C & D. CHARGE TABLES (PORT / CREW / HUSBANDRY / AGENCY — 28% / 58% / 14%)
  // =========================================================================
  const colConceptW = contentW * 0.28;
  const colRemarksW = contentW * 0.58;
  const colUsdW = contentW - colConceptW - colRemarksW; // 14%
  const colRemarksX = marginX + colConceptW;
  const colUsdX = colRemarksX + colRemarksW;
  const minCellFont = Math.max(5.4, metrics.fontTableBody * 0.84);

  const drawSectionHeader = (headerTitle: string) => {
    doc.setFillColor(...NAVY);
    doc.rect(marginX, y, contentW, metrics.tableHeaderH, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(metrics.fontTableHeader);
    const hdrTextY = y + metrics.tableHeaderH * 0.67;
    doc.text(headerTitle, marginX + 1.9, hdrTextY);
    doc.text('Remarks', colRemarksX + colRemarksW / 2, hdrTextY, { align: 'center' });
    doc.text('USD', pageW - marginX - 1.9, hdrTextY, { align: 'right' });
    y += metrics.tableHeaderH;
  };

  for (let sIdx = 0; sIdx < vm.sections.length; sIdx++) {
    const sec = vm.sections[sIdx];
    ensureVerticalSpace(metrics.tableHeaderH + metrics.minRowH);
    let tableTopY = y;

    drawSectionHeader(sec.header);

    for (let rowIdx = 0; rowIdx < sec.rows.length; rowIdx++) {
      const row = sec.rows[rowIdx];
      doc.setFont('helvetica', 'normal');
      const cFit = fitSingleOrWrappedCell(
        doc,
        row.concept,
        colConceptW - 3.6,
        metrics.fontTableBody,
        minCellFont
      );
      const rFit = fitSingleOrWrappedCell(
        doc,
        row.remarks,
        colRemarksW - 3.6,
        metrics.fontTableBody,
        minCellFont
      );
      const lines = Math.max(cFit.lines.length, rFit.lines.length, 1);
      const rowH = Math.max(metrics.minRowH, lines * metrics.lineH + metrics.rowPadY);

      if (y + rowH > pageBottomLimit + 0.8) {
        doc.setDrawColor(...BORDER_OUTER);
        doc.setLineWidth(0.38);
        doc.rect(marginX, tableTopY, contentW, y - tableTopY, 'S');
        doc.addPage('letter', 'portrait');
        y = marginTop;
        tableTopY = y;
        drawSectionHeader(sec.header);
      }

      if (rowIdx % 2 === 1) {
        doc.setFillColor(...ZEBRA_BG);
        doc.rect(marginX, y, contentW, rowH, 'F');
      }

      doc.setDrawColor(...BORDER_INNER);
      doc.setLineWidth(0.16);
      doc.rect(marginX, y, colConceptW, rowH, 'S');
      doc.rect(colRemarksX, y, colRemarksW, rowH, 'S');
      doc.rect(colUsdX, y, colUsdW, rowH, 'S');

      doc.setTextColor(15, 23, 42);
      doc.setFont('helvetica', 'normal');

      const cBlockH = cFit.lines.length * metrics.lineH;
      const cStartY =
        y + Math.max(metrics.rowPadY * 0.45, (rowH - cBlockH) / 2) + metrics.lineH * 0.74;
      doc.setFontSize(cFit.fontSize);
      doc.text(cFit.lines, marginX + 1.9, cStartY);

      const rBlockH = rFit.lines.length * metrics.lineH;
      const rStartY =
        y + Math.max(metrics.rowPadY * 0.45, (rowH - rBlockH) / 2) + metrics.lineH * 0.74;
      doc.setFontSize(rFit.fontSize);
      doc.text(rFit.lines, colRemarksX + 1.9, rStartY);

      // Accounting Currency Alignment: "$" left, formatted amount right
      if (row.amountUsd !== null && row.amountUsd > 0) {
        doc.setFontSize(metrics.fontTableBody);
        const amtY = y + rowH * 0.67;
        doc.text('$', colUsdX + 1.8, amtY);
        doc.text(fmtUsd(row.amountUsd), pageW - marginX - 1.8, amtY, {
          align: 'right',
        });
      }

      y += rowH;
    }

    // Optional Agency Advance Notice Row
    if (sec.advanceNotice) {
      ensureVerticalSpace(metrics.advanceRowH + metrics.subtotalRowH);
      doc.setDrawColor(...BORDER_INNER);
      doc.setLineWidth(0.18);
      doc.rect(marginX, y, contentW, metrics.advanceRowH, 'S');
      doc.setTextColor(0, 0, 0);
      doc.setFont('helvetica', 'bold');
      const advFit = fitSingleOrWrappedCell(
        doc,
        sec.advanceNotice,
        contentW - 6,
        metrics.fontTableBody,
        minCellFont
      );
      doc.setFontSize(advFit.fontSize);
      doc.text(advFit.lines[0], pageW / 2, y + metrics.advanceRowH * 0.67, {
        align: 'center',
      });
      y += metrics.advanceRowH;
    }

    // Sub Total Row (Soft Steel Blue #EEF3F9 fill, bold black text, accounting alignment)
    ensureVerticalSpace(metrics.subtotalRowH);
    doc.setFillColor(...SUBTOTAL_BG);
    doc.setDrawColor(...BORDER_OUTER);
    doc.setLineWidth(0.28);
    doc.rect(marginX, y, colConceptW + colRemarksW, metrics.subtotalRowH, 'FD');
    doc.rect(colUsdX, y, colUsdW, metrics.subtotalRowH, 'FD');

    doc.setTextColor(0, 0, 0);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(metrics.fontSubtotal);
    const subTextY = y + metrics.subtotalRowH * 0.67;
    doc.text('Sub Total:', colUsdX - 1.9, subTextY, { align: 'right' });
    doc.text('$', colUsdX + 1.8, subTextY);
    doc.text(fmtUsd(sec.subtotalUsd), pageW - marginX - 1.8, subTextY, {
      align: 'right',
    });
    y += metrics.subtotalRowH;

    // Outer frame for the section table
    doc.setDrawColor(...BORDER_OUTER);
    doc.setLineWidth(0.38);
    doc.rect(marginX, tableTopY, contentW, y - tableTopY, 'S');

    y += sIdx === vm.sections.length - 1 ? metrics.grandTotalGap : metrics.sectionGap;
  }

  // =========================================================================
  // GRAND TOTAL ESTIMATE BAR (Official Green #92D050 + Strong Navy Double Frame)
  // =========================================================================
  ensureVerticalSpace(metrics.grandTotalH + 4);
  doc.setFillColor(...GRAND_GREEN);
  doc.setDrawColor(...BORDER_OUTER);
  doc.setLineWidth(0.42);
  doc.rect(marginX, y, colConceptW + colRemarksW, metrics.grandTotalH, 'FD');
  doc.rect(colUsdX, y, colUsdW, metrics.grandTotalH, 'FD');
  doc.setLineWidth(0.2);
  doc.line(
    marginX,
    y + metrics.grandTotalH + 0.55,
    marginX + contentW,
    y + metrics.grandTotalH + 0.55
  );

  doc.setTextColor(0, 0, 0);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(metrics.fontGrandTotal);
  const gtY = y + metrics.grandTotalH * 0.67;
  doc.text('Grand Total Estimate:', colUsdX - 1.9, gtY, { align: 'right' });
  doc.text('$', colUsdX + 1.8, gtY);
  doc.text(fmtUsd(vm.grandTotalUsd), pageW - marginX - 1.8, gtY, { align: 'right' });
  y += metrics.grandTotalH + metrics.footerGap + 0.6;

  // =========================================================================
  // E. CORPORATE FOOTER, OFFICE FULL STYLE, BANK DETAILS & LEGAL DISCLAIMER
  // =========================================================================

  // 1. Indicative Exchange Rate Note (red "**" + bold dark text)
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(metrics.fontFooterBody);
  if (vm.indicativeNote.startsWith('**')) {
    doc.setTextColor(...RED_LEGAL);
    doc.text('**', marginX, y);
    const starW = doc.getTextWidth('** ');
    doc.setTextColor(0, 0, 0);
    const restLines = doc.splitTextToSize(vm.indicativeNote.slice(2).trim(), contentW - starW);
    doc.text(restLines, marginX + starW, y);
    y += Math.max(1, restLines.length) * metrics.footerLineH + metrics.footerGap;
  } else {
    doc.setTextColor(...RED_LEGAL);
    const indLines = doc.splitTextToSize(vm.indicativeNote, contentW);
    doc.text(indLines, marginX, y);
    y += Math.max(1, indLines.length) * metrics.footerLineH + metrics.footerGap;
  }

  // 2. Office Full Style (Left 45%, 4 emails grouped together) & Bank Details (Right 55%, single-line Bank Address)
  const footerColsTopY = y;
  const footerSplitX = marginX + contentW * 0.45;
  const leftColW = contentW * 0.43;
  const rightColW = contentW * 0.55;
  const minFootFont = Math.max(5.2, metrics.fontFooterBody * 0.86);

  // Left Column: Office Full Style
  let leftY = footerColsTopY;
  doc.setTextColor(0, 0, 0);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(metrics.fontFooterTitle);
  doc.text(vm.officeTitle, marginX, leftY);
  leftY += metrics.footerLineH * 1.15;

  doc.setFont('helvetica', 'normal');
  for (const oLine of vm.officeLines) {
    const fit = fitSingleOrWrappedCell(doc, oLine, leftColW, metrics.fontFooterBody, minFootFont);
    doc.setFontSize(fit.fontSize);
    doc.text(fit.lines, marginX, leftY);
    leftY += fit.lines.length * metrics.footerLineH;
  }

  // Right Column: Bank Details (strictly top-aligned with Office Full Style)
  let rightY = footerColsTopY;
  doc.setTextColor(0, 0, 0);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(metrics.fontFooterTitle);
  doc.text(vm.bankTitle, footerSplitX, rightY);
  rightY += metrics.footerLineH * 1.15;

  for (const bLine of vm.bankLines) {
    const ownerPrefix = 'Account owner:';
    if (bLine.toLowerCase().startsWith(ownerPrefix.toLowerCase())) {
      const prefixText = bLine.slice(0, ownerPrefix.length);
      const ownerVal = bLine.slice(ownerPrefix.length).trim();
      doc.setFontSize(metrics.fontFooterBody);
      doc.setFont('helvetica', 'normal');
      doc.text(`${prefixText} `, footerSplitX, rightY);
      const prefW = doc.getTextWidth(`${prefixText} `);
      doc.setFont('helvetica', 'bold');
      const ownerFit = fitSingleOrWrappedCell(
        doc,
        ownerVal,
        Math.max(20, rightColW - prefW),
        metrics.fontFooterBody,
        minFootFont
      );
      doc.setFontSize(ownerFit.fontSize);
      doc.text(ownerFit.lines, footerSplitX + prefW, rightY);
      rightY += ownerFit.lines.length * metrics.footerLineH;
    } else {
      doc.setFont('helvetica', 'normal');
      const fit = fitSingleOrWrappedCell(doc, bLine, rightColW, metrics.fontFooterBody, minFootFont);
      doc.setFontSize(fit.fontSize);
      doc.text(fit.lines, footerSplitX, rightY);
      rightY += fit.lines.length * metrics.footerLineH;
    }
  }

  y = Math.max(leftY, rightY) + metrics.footerGap;

  // 3. Remittance Instruction (Bold Corporate Red)
  if (vm.remittanceNotice) {
    doc.setTextColor(...RED_LEGAL);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(metrics.fontFooterBody);
    const remitLines = doc.splitTextToSize(vm.remittanceNotice, contentW);
    doc.text(remitLines, marginX, y);
    y += remitLines.length * metrics.footerLineH + metrics.footerGap * 0.8;
  }

  // 4. Legal Disclaimer ("DISCLAIMER:" bold + body + email DA billing sentence)
  if (vm.disclaimerMain) {
    doc.setTextColor(20, 25, 35);
    doc.setFontSize(metrics.fontDisclaimer);
    const discBodyLineH = metrics.footerLineH * 0.92;
    const matchPrefix = vm.disclaimerMain.match(/^(DISCLAIMER\s*:)\s*/i);
    if (matchPrefix) {
      const label = matchPrefix[1];
      const rest = vm.disclaimerMain.slice(matchPrefix[0].length);
      doc.setFont('helvetica', 'bold');
      doc.text(label, marginX, y);
      const labelW = doc.getTextWidth(`${label} `);
      doc.setFont('helvetica', 'normal');
      const firstLineChunks = doc.splitTextToSize(rest, contentW - labelW);
      if (firstLineChunks.length > 0) {
        doc.text(firstLineChunks[0], marginX + labelW, y);
        const remaining = rest.slice(firstLineChunks[0].length).trim();
        y += discBodyLineH;
        if (remaining) {
          const nextLines = doc.splitTextToSize(remaining, contentW);
          doc.text(nextLines, marginX, y);
          y += nextLines.length * discBodyLineH;
        }
      }
    } else {
      doc.setFont('helvetica', 'normal');
      const discLines = doc.splitTextToSize(vm.disclaimerMain, contentW);
      doc.text(discLines, marginX, y);
      y += discLines.length * discBodyLineH;
    }

    if (vm.disclaimerBilling) {
      y += 0.9 * metrics.scale;
      doc.setFont('helvetica', 'bold');
      const billLines = doc.splitTextToSize(vm.disclaimerBilling, contentW);
      doc.text(billLines, marginX, y);
    }
  }

  return doc;
}

/**
 * Generates and downloads an official 1-page Inchcape Shipping Services Mexico PDF
 * with dynamic filename PDA-[PORT]-[VESSEL]-[PURPOSE]-[CARGO].pdf.
 */
export async function downloadOfficialPdaPdf(params: OfficialPdaExportParams): Promise<void> {
  const doc = await buildOfficialPdaPdfDoc(params);
  const safeName = params.filename.endsWith('.pdf') ? params.filename : `${params.filename}.pdf`;
  doc.save(safeName);
}

/**
 * Generates the official 1-page Inchcape PDF as a Blob ready to upload directly into Google Drive.
 */
export async function generateOfficialPdaPdfBlob(params: OfficialPdaExportParams): Promise<Blob> {
  const doc = await buildOfficialPdaPdfDoc(params);
  return doc.output('blob');
}

/**
 * Generates and downloads an Excel (.xlsx) workbook of the current PDA.
 */
export function downloadOfficialPdaExcel(params: OfficialPdaExportParams): void {
  const vm = buildOfficialPdaViewModel(params);
  const rows: (string | number)[][] = [
    ['INCHCAPE SHIPPING SERVICES MEXICO', '', '', 'Date:', vm.dateText],
    [vm.documentTitle],
    ['PRINCIPAL', params.form.principal, '', 'VESSEL', params.form.vesselName],
    [
      'PORT',
      `${params.portName}${params.terminalName ? ` - ${params.terminalName}` : ''}`,
      '',
      'DWT',
      `${fmtInt(params.form.dwt)} MT`,
    ],
    ['PURPOSE', params.form.purpose, '', 'GRT', `${fmtInt(params.form.grt)} MT`],
    ['CARGO', params.form.product, '', 'LOA', `${fmtDec2(params.form.loa)} MTS`],
    [
      'QUANTITY',
      `${fmtInt(params.form.quantity)} ${params.form.quantityUnit}`,
      '',
      'BEAM',
      `${fmtDec2(params.form.beam)} MTS`,
    ],
    [
      'OPS RATE',
      `${fmtInt(params.form.opsRate)} ${params.form.opsRateUnit}`,
      '',
      'ETA',
      params.form.eta,
    ],
    [
      'PORT STAY',
      `${Math.round(safeNum(params.calc.effectivePortStayHours))} HRS (${Math.round(safeNum(params.calc.effectivePortStayDays))} days aprox)`,
      '',
      'ROE',
      safeNum(params.form.roe),
    ],
    [''],
  ];

  for (const r of params.calc.rubros) {
    if (r.enabled === false) continue;
    const active = r.concepts.filter(
      (c) => c.concept.active && (safeNum(c.totalUsd) > 0 || c.concept.rubroId === 'agency')
    );
    if (active.length === 0) continue;
    rows.push([r.rubro.pdfHeader || r.rubro.title, 'Remarks', 'USD', 'MXN']);
    for (const c of active) {
      rows.push([
        c.concept.pdfTitle || c.concept.title,
        c.remarks,
        safeNum(c.totalUsd),
        safeNum(c.totalMxn),
      ]);
    }
    rows.push(['Sub Total:', '', safeNum(r.subtotalUsd), safeNum(r.subtotalMxn)]);
    rows.push(['']);
  }

  rows.push([
    'Grand Total Estimate:',
    '',
    safeNum(params.calc.grandTotalUsd),
    safeNum(params.calc.grandTotalMxn),
  ]);

  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws['!cols'] = [{ wch: 34 }, { wch: 56 }, { wch: 14 }, { wch: 16 }, { wch: 24 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'PROFORMA PDA');
  const safeName = params.filename.replace(/\.pdf$/i, '') + '.xlsx';
  XLSX.writeFile(wb, safeName);
}
