import { useMemo, useState } from 'react';
import { Download, FileSpreadsheet, Pencil, Printer, X } from 'lucide-react';
import {
  buildOfficialPdaViewModel,
  downloadOfficialPdaExcel,
  downloadOfficialPdaPdf,
  fmtUsd,
  OFFICIAL_MEXICO_FLAG_URL,
  OFFICIAL_PDA_LOGO_URL,
  resolveOfficialPdaLogoUrl,
} from '../lib/pdaPdfExporter';
import type {
  PdaCalculationResult,
  PdaFormData,
  PdaPdfTemplateSettings,
} from '../lib/pdaTypes';
import type { AccessRole } from '../lib/types';

interface PdaOfficialPdfModalProps {
  open: boolean;
  role: AccessRole;
  filename: string;
  portName: string;
  terminalName: string;
  form: PdaFormData;
  calc: PdaCalculationResult;
  pdfSettings: PdaPdfTemplateSettings;
  logoUrl?: string;
  onClose: () => void;
  onUpdatePdfSettings?: (next: PdaPdfTemplateSettings) => void;
}

export function PdaOfficialPdfModal({
  open,
  role,
  filename,
  portName,
  terminalName,
  form,
  calc,
  pdfSettings,
  logoUrl,
  onClose,
  onUpdatePdfSettings,
}: PdaOfficialPdfModalProps) {
  const [downloading, setDownloading] = useState(false);
  const [editingTexts, setEditingTexts] = useState(false);

  const vm = useMemo(
    () =>
      buildOfficialPdaViewModel({
        filename,
        portName,
        terminalName,
        form,
        calc,
        pdfSettings,
        logoUrl,
      }),
    [filename, portName, terminalName, form, calc, pdfSettings, logoUrl]
  );

  if (!open) return null;

  const isAdmin = role === 'admin';

  async function handleDownloadPdf() {
    setDownloading(true);
    try {
      await downloadOfficialPdaPdf({
        filename,
        portName,
        terminalName,
        form,
        calc,
        pdfSettings,
        logoUrl,
      });
    } finally {
      setDownloading(false);
    }
  }

  function handleDownloadExcel() {
    downloadOfficialPdaExcel({
      filename,
      portName,
      terminalName,
      form,
      calc,
      pdfSettings,
      logoUrl,
    });
  }

  const disclaimerMatch = vm.disclaimerMain.match(/^(DISCLAIMER\s*:)\s*([\s\S]*)$/i);

  // Adaptive density tier so adding extra tables (Crew Change, Husbandry, extra Agency items)
  // keeps texts cleanly on 1 line and fits comfortably on 1 vertical Letter page
  const totalContentRows =
    vm.infoRows.length +
    vm.sections.reduce((acc, s) => acc + s.rows.length + 2 + (s.advanceNotice ? 1 : 0), 0);
  const density: 'normal' | 'compact' | 'ultra' =
    totalContentRows > 34 || vm.sections.length >= 4
      ? 'ultra'
      : totalContentRows > 23 || vm.sections.length === 3
        ? 'compact'
        : 'normal';

  const d =
    density === 'ultra'
      ? {
          sheetPad: 'px-[11mm] pb-[9mm] pt-[18px]',
          logoW: 'w-[170px]',
          flagW: 'w-[52px]',
          headerMt: 'mt-[22px]',
          blockMb: 'mb-[7px]',
          sectionGap: 'space-y-[7px]',
          gtMt: 'mt-[6px]',
          footerMt: 'mt-[8px]',
          cellPad: 'px-[6px] py-[2px]',
          hdrPad: 'px-[6px] py-[3px]',
          tableText: 'text-[8.6px] leading-[1.22]',
          noteText: 'text-[8px]',
          footerText: 'text-[8px] leading-[1.26]',
          discText: 'text-[7.5px] leading-[1.24]',
        }
      : density === 'compact'
        ? {
            sheetPad: 'px-[11.5mm] pb-[10mm] pt-[20px]',
            logoW: 'w-[195px]',
            flagW: 'w-[58px]',
            headerMt: 'mt-[32px]',
            blockMb: 'mb-[8px]',
            sectionGap: 'space-y-[8px]',
            gtMt: 'mt-[7px]',
            footerMt: 'mt-[9px]',
            cellPad: 'px-[6px] py-[2.5px]',
            hdrPad: 'px-[6px] py-[3.5px]',
            tableText: 'text-[9.1px] leading-[1.24]',
            noteText: 'text-[8.4px]',
            footerText: 'text-[8.4px] leading-[1.28]',
            discText: 'text-[7.8px] leading-[1.26]',
          }
        : {
            sheetPad: 'px-[12mm] pb-[10mm] pt-[24px]',
            logoW: 'w-[220px]',
            flagW: 'w-[62px]',
            headerMt: 'mt-[46px]',
            blockMb: 'mb-[10px]',
            sectionGap: 'space-y-[10px]',
            gtMt: 'mt-[8px]',
            footerMt: 'mt-[10px]',
            cellPad: 'px-[6px] py-[3px]',
            hdrPad: 'px-[6px] py-[4px]',
            tableText: 'text-[9.6px] leading-[1.26]',
            noteText: 'text-[8.7px]',
            footerText: 'text-[8.8px] leading-[1.3]',
            discText: 'text-[8.1px] leading-[1.28]',
          };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Vista previa PDF Oficial PDA"
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-0 sm:p-5 overflow-hidden"
    >
      <div className="bg-[#0C131D] border-0 sm:border sm:border-white/15 rounded-none sm:rounded-2xl w-full max-w-5xl h-[100dvh] sm:h-auto sm:max-h-[94vh] flex flex-col overflow-hidden shadow-2xl">
        {/* Top Modal Action Bar */}
        <div className="px-4 sm:px-5 py-3 bg-[#002060] text-white flex flex-wrap items-center justify-between gap-2.5 border-b border-white/10 shrink-0">
          <div className="min-w-0 flex-1">
            <div className="text-[11px] font-semibold text-[#93C5FD]">
              Formato Oficial Inchcape México · 1 Página Carta
            </div>
            <div className="text-xs sm:text-sm font-bold truncate font-mono">{filename}.pdf</div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {isAdmin && onUpdatePdfSettings && (
              <button
                type="button"
                onClick={() => setEditingTexts((v) => !v)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                  editingTexts
                    ? 'bg-[#C6A15B] text-[#070B10] border-[#C6A15B]'
                    : 'bg-white/10 text-white border-white/20 hover:bg-white/20'
                }`}
              >
                <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                {editingTexts ? 'Ver Documento' : 'Editar textos del PDF'}
              </button>
            )}
            <button
              type="button"
              onClick={handleDownloadExcel}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-white/10 text-white border border-white/20 hover:bg-white/20 transition-colors cursor-pointer"
            >
              <FileSpreadsheet className="h-3.5 w-3.5 text-[#34D399]" aria-hidden="true" />
              Excel (.xlsx)
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-white/10 text-white border border-white/20 hover:bg-white/20 transition-colors cursor-pointer"
            >
              <Printer className="h-3.5 w-3.5" aria-hidden="true" />
              Imprimir
            </button>
            <button
              type="button"
              disabled={downloading}
              onClick={() => void handleDownloadPdf()}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-[#2563EB] text-white hover:bg-[#3B82F6] disabled:opacity-60 transition-colors cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              {downloading ? 'Generando PDF...' : 'Descargar PDF Oficial'}
            </button>
            <button
              type="button"
              aria-label="Cerrar vista previa"
              onClick={onClose}
              className="p-1.5 rounded-lg text-white/75 hover:text-white hover:bg-white/10 cursor-pointer"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Mobile swipe hint bar (only shown when viewing the full-width sheet on narrow viewports) */}
        {!editingTexts && (
          <div className="md:hidden px-4 py-1.5 bg-[#0B2E5E] text-[#C7DDF5] text-[11px] font-medium text-center border-b border-white/10 shrink-0 print:hidden">
            Desliza horizontal y verticalmente para ver la hoja completa sin comprimir
          </div>
        )}

        {/* Body: Either Admin PDF Text Editor OR Full-Width Scrollable 1-Page Official Inchcape Letter Sheet */}
        <div className="flex-1 overflow-x-auto overflow-y-auto overscroll-contain touch-pan-x touch-pan-y p-3 sm:p-6 bg-slate-200/90">
          {editingTexts && isAdmin && onUpdatePdfSettings ? (
            <div className="mx-auto max-w-3xl bg-white text-slate-900 rounded-xl border border-slate-200 p-6 space-y-4">
              <h3 className="text-base font-bold text-[#002060]">
                Editar textos del documento oficial PDF
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Título principal del documento
                  </label>
                  <input
                    type="text"
                    value={pdfSettings.documentTitle}
                    onChange={(e) =>
                      onUpdatePdfSettings({ ...pdfSettings, documentTitle: e.target.value })
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Nota de Port Stay
                  </label>
                  <input
                    type="text"
                    value={pdfSettings.portStayFootnote}
                    onChange={(e) =>
                      onUpdatePdfSettings({ ...pdfSettings, portStayFootnote: e.target.value })
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Aviso de anticipo (Agency Charges)
                  </label>
                  <input
                    type="text"
                    value={pdfSettings.advanceNotice}
                    onChange={(e) =>
                      onUpdatePdfSettings({ ...pdfSettings, advanceNotice: e.target.value })
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Nota de tarifa indicativa
                  </label>
                  <input
                    type="text"
                    value={pdfSettings.indicativeNote}
                    onChange={(e) =>
                      onUpdatePdfSettings({ ...pdfSettings, indicativeNote: e.target.value })
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Título Oficina (Izquierda)
                  </label>
                  <input
                    type="text"
                    value={pdfSettings.officeTitle}
                    onChange={(e) =>
                      onUpdatePdfSettings({ ...pdfSettings, officeTitle: e.target.value })
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs mb-2"
                  />
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Datos de oficina (una línea por renglón)
                  </label>
                  <textarea
                    rows={7}
                    value={pdfSettings.officeLines.join('\n')}
                    onChange={(e) =>
                      onUpdatePdfSettings({
                        ...pdfSettings,
                        officeLines: e.target.value.split('\n'),
                      })
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Título Banco (Derecha)
                  </label>
                  <input
                    type="text"
                    value={pdfSettings.bankTitle}
                    onChange={(e) =>
                      onUpdatePdfSettings({ ...pdfSettings, bankTitle: e.target.value })
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs mb-2"
                  />
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Datos bancarios (una línea por renglón)
                  </label>
                  <textarea
                    rows={7}
                    value={pdfSettings.bankLines.join('\n')}
                    onChange={(e) =>
                      onUpdatePdfSettings({
                        ...pdfSettings,
                        bankLines: e.target.value.split('\n'),
                      })
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Instrucción de remesa (texto rojo)
                  </label>
                  <textarea
                    rows={2}
                    value={pdfSettings.remittanceNotice}
                    onChange={(e) =>
                      onUpdatePdfSettings({ ...pdfSettings, remittanceNotice: e.target.value })
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Disclaimer Legal
                  </label>
                  <textarea
                    rows={4}
                    value={pdfSettings.disclaimer}
                    onChange={(e) =>
                      onUpdatePdfSettings({ ...pdfSettings, disclaimer: e.target.value })
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  />
                </div>
              </div>
            </div>
          ) : (
            /* Exact 1-Page Official Inchcape PROFORMA DISBURSEMENT ACCOUNT Sheet — Full 816px Letter Width (Scrollable, Never Compressed) */
            <div className="w-fit min-w-[816px] mx-auto pb-4">
            <div
              id="official-pda-print-sheet"
              className={`w-[816px] min-w-[816px] shrink-0 bg-white text-[#0F172A] shadow-xl border border-slate-300/90 ${d.sheetPad} ${d.tableText} font-[Arial,Helvetica,sans-serif] [print-color-adjust:exact] [-webkit-print-color-adjust:exact]`}
            >
              {/* A. TOP HEADER: Complete Unclipped Inchcape Logo + Official Mexican Flag (borderless) */}
              <div className="flex items-start justify-between gap-6">
                <img
                  src={resolveOfficialPdaLogoUrl(logoUrl)}
                  alt="Inchcape Shipping Services"
                  loading="eager"
                  decoding="sync"
                  onError={(e) => {
                    const img = e.currentTarget;
                    if (img.src !== OFFICIAL_PDA_LOGO_URL) {
                      img.src = OFFICIAL_PDA_LOGO_URL;
                    }
                  }}
                  className={`${d.logoW} max-w-full h-auto object-contain block`}
                />

                <div className="pt-0.5 shrink-0">
                  <img
                    src={OFFICIAL_MEXICO_FLAG_URL}
                    alt="Bandera de México"
                    loading="eager"
                    decoding="sync"
                    className={`${d.flagW} h-auto object-contain block`}
                  />
                </div>
              </div>

              {/* Meta Row: INVOICE NUMBER (left) & Date (right) right above banner */}
              <div className={`${d.headerMt} mb-1 flex items-baseline justify-between gap-4 ${d.tableText}`}>
                <div className="whitespace-nowrap">
                  {vm.showInvoice && (
                    <>
                      <span className="font-bold">INVOICE NUMBER:</span>{' '}
                      <span className="ml-1">{vm.invoiceNumber}</span>
                    </>
                  )}
                </div>
                <div className="flex items-baseline gap-3 shrink-0 whitespace-nowrap">
                  <span className="font-bold">Date:</span>
                  <span>{vm.dateText}</span>
                </div>
              </div>

              {/* B. FULL-WIDTH SINGLE-LINE BANNER (colSpan=6) + 6-COLUMN SINGLE-LINE VESSEL & OPS TABLE */}
              <div className={d.blockMb}>
                <table className={`w-full table-fixed border-collapse border-[1.5px] border-[#0B2A42] ${d.tableText}`}>
                  <colgroup>
                    <col className="w-[12.5%]" />
                    <col className="w-[9.5%]" />
                    <col className="w-[36%]" />
                    <col className="w-[11.5%]" />
                    <col className="w-[18.5%]" />
                    <col className="w-[12%]" />
                  </colgroup>
                  <thead>
                    <tr className="bg-[#0B2A42] text-white">
                      <th
                        colSpan={6}
                        className={`w-full ${d.hdrPad} text-center font-bold text-[12.5px] tracking-[0.04em] uppercase whitespace-nowrap`}
                      >
                        {vm.documentTitle}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {vm.infoRows.map((row, idx) => {
                      const hasLeftUnit = Boolean(row.left?.unit);
                      const hasRightUnit = Boolean(row.right?.unit);
                      const rightValLong =
                        !hasRightUnit && (row.right?.value?.length ?? 0) > 19;

                      return (
                        <tr key={idx} className="border-t border-[#B6C4D4]">
                          {/* Col 1: Etiqueta Izq (12.5%) */}
                          <td className={`${d.cellPad} font-bold whitespace-nowrap align-middle`}>
                            {row.left?.label || ''}
                          </td>

                          {/* Col 2 (9.5%) & Col 3 (36%): colspan=2 on rows without unit; PORT STAY note stays on 1 line */}
                          {hasLeftUnit ? (
                            <>
                              <td className={`${d.cellPad} text-center tabular-nums whitespace-nowrap align-middle`}>
                                {row.left?.value || ''}
                              </td>
                              <td className={`${d.cellPad} align-middle whitespace-nowrap overflow-hidden`}>
                                <span>{row.left?.unit}</span>
                                {row.left?.note && (
                                  <span className={`ml-2 ${d.noteText} text-slate-800`}>
                                    {row.left.note}
                                  </span>
                                )}
                              </td>
                            </>
                          ) : (
                            <td
                              colSpan={2}
                              className={`${d.cellPad} align-middle whitespace-nowrap overflow-hidden`}
                            >
                              {row.left?.value || ''}
                            </td>
                          )}

                          {/* Col 4: Etiqueta Der (11.5%, right-aligned) */}
                          <td className={`${d.cellPad} font-bold text-right whitespace-nowrap align-middle`}>
                            {row.right?.label || ''}
                          </td>

                          {/* Col 5 (18.5%, centered) & Col 6 (12%, left-aligned unit) */}
                          {rightValLong ? (
                            <td
                              colSpan={2}
                              className={`${d.cellPad} text-left align-middle whitespace-nowrap overflow-hidden`}
                            >
                              {row.right?.value || ''}
                            </td>
                          ) : (
                            <>
                              <td className={`${d.cellPad} text-center tabular-nums whitespace-nowrap align-middle`}>
                                {row.right?.value || ''}
                              </td>
                              <td className={`${d.cellPad} text-left whitespace-nowrap align-middle`}>
                                {row.right?.unit || ''}
                              </td>
                            </>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* C & D. CHARGE TABLES (PORT / CREW / HUSBANDRY / AGENCY — 28% / 58% / 14%) */}
              <div className={d.sectionGap}>
                {vm.sections.map((sec) => (
                  <table
                    key={sec.id}
                    className={`w-full table-fixed border-collapse border-[1.5px] border-[#0B2A42] ${d.tableText}`}
                  >
                    <colgroup>
                      <col className="w-[28%]" />
                      <col className="w-[58%]" />
                      <col className="w-[14%]" />
                    </colgroup>
                    <thead>
                      <tr className="bg-[#0B2A42] text-white">
                        <th className={`text-left ${d.hdrPad} font-bold whitespace-nowrap`}>
                          {sec.header}
                        </th>
                        <th className={`text-center ${d.hdrPad} font-bold whitespace-nowrap`}>
                          Remarks
                        </th>
                        <th className={`text-right ${d.hdrPad} font-bold whitespace-nowrap`}>
                          USD
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {sec.rows.map((row, rowIdx) => (
                        <tr
                          key={row.id}
                          className={`border-t border-[#B6C4D4] ${
                            rowIdx % 2 === 1 ? 'bg-[#FAFCFF]' : 'bg-white'
                          }`}
                        >
                          <td className={`${d.cellPad} border-r border-[#B6C4D4] align-middle`}>
                            {row.concept}
                          </td>
                          <td className={`${d.cellPad} border-r border-[#B6C4D4] align-middle`}>
                            {row.remarks}
                          </td>
                          <td className={`${d.cellPad} align-middle whitespace-nowrap`}>
                            {row.amountUsd !== null && row.amountUsd > 0 ? (
                              <div className="flex items-baseline justify-between tabular-nums">
                                <span>$</span>
                                <span>{fmtUsd(row.amountUsd)}</span>
                              </div>
                            ) : (
                              <span>&nbsp;</span>
                            )}
                          </td>
                        </tr>
                      ))}

                      {sec.advanceNotice && (
                        <tr className="border-t border-[#B6C4D4] bg-white">
                          <td
                            colSpan={3}
                            className={`${d.cellPad} text-center font-bold whitespace-nowrap`}
                          >
                            {sec.advanceNotice}
                          </td>
                        </tr>
                      )}

                      <tr className="border-t-[1.5px] border-[#0B2A42] bg-[#EEF3F9] font-bold">
                        <td
                          colSpan={2}
                          className={`${d.hdrPad} text-right border-r border-[#0B2A42] whitespace-nowrap`}
                        >
                          Sub Total:
                        </td>
                        <td className={`${d.hdrPad} whitespace-nowrap`}>
                          <div className="flex items-baseline justify-between tabular-nums">
                            <span>$</span>
                            <span>{fmtUsd(sec.subtotalUsd)}</span>
                          </div>
                        </td>
                      </tr>
                    </tbody>
                  </table>
                ))}
              </div>

              {/* GRAND TOTAL ESTIMATE BAR (Official Green #92D050 + Strong Navy Double Border) */}
              <div className={`${d.gtMt} border-b border-[#0B2A42] pb-[2px]`}>
                <table className="w-full table-fixed border-collapse border-[1.5px] border-[#0B2A42] bg-[#92D050] text-[10.5px] font-bold text-black leading-[1.25]">
                  <colgroup>
                    <col className="w-[86%]" />
                    <col className="w-[14%]" />
                  </colgroup>
                  <tbody>
                    <tr>
                      <td className={`${d.hdrPad} text-right border-r border-[#0B2A42] whitespace-nowrap`}>
                        Grand Total Estimate:
                      </td>
                      <td className={`${d.hdrPad} whitespace-nowrap`}>
                        <div className="flex items-baseline justify-between tabular-nums">
                          <span>$</span>
                          <span>{fmtUsd(vm.grandTotalUsd)}</span>
                        </div>
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>

              {/* E. CORPORATE FOOTER, OFFICE FULL STYLE, BANK DETAILS & LEGAL DISCLAIMER */}
              <p className={`${d.footerMt} ${d.footerText} font-bold`}>
                {vm.indicativeNote.startsWith('**') ? (
                  <>
                    <span className="text-[#C00000]">**</span>{' '}
                    <span>{vm.indicativeNote.slice(2).trim()}</span>
                  </>
                ) : (
                  <span className="text-[#C00000]">{vm.indicativeNote}</span>
                )}
              </p>

              {/* Strict 2-Column Top-Aligned Office Full Style (45% left, 4 emails) & Bank Details (55% right, single-line Bank Address) */}
              <table className={`${d.footerMt} w-full table-fixed border-collapse ${d.footerText}`}>
                <colgroup>
                  <col className="w-[45%]" />
                  <col className="w-[55%]" />
                </colgroup>
                <tbody>
                  <tr>
                    <td className="pr-4 align-top">
                      <div className="font-bold mb-0.5">{vm.officeTitle}</div>
                      {vm.officeLines.map((line, idx) => (
                        <div key={idx} className="whitespace-nowrap">
                          {line}
                        </div>
                      ))}
                    </td>
                    <td className="pl-2 align-top">
                      <div className="font-bold mb-0.5">{vm.bankTitle}</div>
                      {vm.bankLines.map((line, idx) => {
                        const ownerPrefix = 'Account owner:';
                        if (line.toLowerCase().startsWith(ownerPrefix.toLowerCase())) {
                          return (
                            <div key={idx} className="whitespace-nowrap">
                              <span>{line.slice(0, ownerPrefix.length)} </span>
                              <strong className="font-bold">
                                {line.slice(ownerPrefix.length).trim()}
                              </strong>
                            </div>
                          );
                        }
                        return (
                          <div key={idx} className="whitespace-nowrap">
                            {line}
                          </div>
                        );
                      })}
                    </td>
                  </tr>
                </tbody>
              </table>

              {/* Red Remittance Instructions */}
              <p className={`${d.footerMt} ${d.footerText} font-bold text-[#C00000] text-justify`}>
                {vm.remittanceNotice}
              </p>

              {/* Legal Disclaimer */}
              <div className={`mt-[8px] ${d.discText} text-[#111827] text-justify space-y-1`}>
                <p>
                  {disclaimerMatch ? (
                    <>
                      <strong className="font-bold">{disclaimerMatch[1]}</strong>{' '}
                      {disclaimerMatch[2]}
                    </>
                  ) : (
                    vm.disclaimerMain
                  )}
                </p>
                {vm.disclaimerBilling && (
                  <p className="font-semibold">{vm.disclaimerBilling}</p>
                )}
              </div>
            </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
