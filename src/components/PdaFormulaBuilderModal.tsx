import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FunctionSquare,
  RotateCcw,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import {
  PDA_FORMULA_VARIABLES,
  buildPdaFormulaVars,
  computeEffectivePortStayHours,
  formulaUsesCrewVars,
  getCalcModeShortLabel,
  validateCustomFormula,
} from '../lib/pdaEngine';
import type { PdaFormData, PdaSubItemCalcMode } from '../lib/pdaTypes';

export interface PdaFormulaBuilderTarget {
  conceptId: string;
  subItemId?: string;
  conceptTitle: string;
  itemLabel: string;
  currency: 'MXN' | 'USD';
  vatPct: number;
  rate: number;
  qty: number;
  calcMode: PdaSubItemCalcMode;
  customFormula?: string;
}

interface PdaFormulaBuilderModalProps {
  target: PdaFormulaBuilderTarget | null;
  form: PdaFormData;
  baseAgencyFeeUsd: number;
  onClose: () => void;
  onApply: (payload: {
    conceptId: string;
    subItemId?: string;
    calcMode: PdaSubItemCalcMode;
    customFormula: string;
    qty?: number;
  }) => void;
}

const FORMULA_SHORTCUTS: { label: string; expr: string; hint: string }[] = [
  {
    label: 'Tarifa × ON × Servicios',
    expr: 'TARIFA * ON * CANT',
    hint: 'Ej. Transporte por cada ON-Signer multiplicado por servicios',
  },
  {
    label: 'Tarifa × OFF × Servicios',
    expr: 'TARIFA * OFF * CANT',
    hint: 'Ej. Servicio por cada OFF-Signer multiplicado por servicios',
  },
  {
    label: 'Tarifa × (ON + OFF) × Servicios',
    expr: 'TARIFA * (ON + OFF) * CANT',
    hint: 'Por total de tripulantes embarcando y desembarcando',
  },
  {
    label: 'Tarifa × Inspectors × Servicios',
    expr: 'TARIFA * INSPECTORS * CANT',
    hint: 'Por cada Inspector registrado en Crew Change',
  },
  {
    label: 'Tarifa × Technicians × Servicios',
    expr: 'TARIFA * TECHNICIANS * CANT',
    hint: 'Por cada Technician registrado en Crew Change',
  },
  {
    label: 'Tarifa × Todo Personal × Servicios',
    expr: 'TARIFA * PERSONAL * CANT',
    hint: 'ON + OFF + Inspectors + Technicians',
  },
  {
    label: '1 unidad c/4 ON × Servicios',
    expr: 'TARIFA * CEIL(ON / 4) * CANT',
    hint: 'Redondea hacia arriba grupos de 4 tripulantes',
  },
  {
    label: 'Tarifa × ON (sin Cant.)',
    expr: 'TARIFA * ON',
    hint: 'Se calcula directo con el contador ON aunque Cant. sea 0',
  },
  {
    label: 'GRT × Tarifa × Cant.',
    expr: 'GRT * TARIFA * CANT',
    hint: 'Base arqueo bruto (TRB/GRT)',
  },
  {
    label: 'LOA × Tarifa × Hrs × Cant.',
    expr: 'LOA * TARIFA * HRS * CANT',
    hint: 'Base eslora por horas de estadía',
  },
];

const OPERATORS = ['+', '-', '*', '/', '(', ')', 'CEIL(', 'FLOOR(', 'ROUND(', 'MAX(', 'MIN(', ','];

function suggestInitialFormula(target: PdaFormulaBuilderTarget): string {
  if (target.calcMode === 'custom_formula' && target.customFormula?.trim()) {
    return target.customFormula.trim();
  }
  switch (target.calcMode) {
    case 'grt_rate':
      return 'GRT * TARIFA * CANT';
    case 'loa_hrs':
      return 'LOA * TARIFA * HRS * CANT';
    case 'tug_hrs':
      return 'TARIFA * TUG_HRS * CANT';
    case 'crew_on':
      return 'TARIFA * ON * CANT';
    case 'crew_off':
      return 'TARIFA * OFF * CANT';
    case 'crew_total':
      return 'TARIFA * (ON + OFF) * CANT';
    case 'inspectors':
      return 'TARIFA * INSPECTORS * CANT';
    case 'technicians':
      return 'TARIFA * TECHNICIANS * CANT';
    case 'agency_extra_days':
      return 'TARIFA * EXTRA_DAYS * CANT';
    case 'pct_agency':
      return 'AGENCY_FEE * (TARIFA / 100) * CANT';
    default:
      return 'TARIFA * CANT';
  }
}

export function PdaFormulaBuilderModal({
  target,
  form,
  baseAgencyFeeUsd,
  onClose,
  onApply,
}: PdaFormulaBuilderModalProps) {
  const [expr, setExpr] = useState('');
  const [draftQty, setDraftQty] = useState<number>(1);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!target) return;
    setExpr(suggestInitialFormula(target));
    setDraftQty(target.qty);
  }, [target]);

  const stay = useMemo(() => computeEffectivePortStayHours(form), [form]);
  const extraDaysAfter72 = Math.max(0, Math.ceil((stay.hours - 72) / 24));
  const safeRoe = form.roe > 0 && Number.isFinite(form.roe) ? form.roe : 19.5;

  const liveVars = useMemo(() => {
    if (!target) return {};
    return buildPdaFormulaVars({
      form,
      rate: target.rate,
      qty: draftQty,
      effectivePortStayHours: stay.hours,
      effectivePortStayDays: stay.days,
      extraDaysAfter72,
      baseAgencyFeeUsd,
    });
  }, [target, form, draftQty, stay.hours, stay.days, extraDaysAfter72, baseAgencyFeeUsd]);

  const validation = useMemo(() => validateCustomFormula(expr, liveVars), [expr, liveVars]);

  if (!target) return null;

  const usesCrew = formulaUsesCrewVars(expr);
  const usesCant = /\b(CANT|SERVICIOS|SERVICES)\b/i.test(expr);
  const vatMult = 1 + Math.max(0, target.vatPct || 0) / 100;
  const nativeWithVat = validation.valid ? Number((validation.value * vatMult).toFixed(2)) : 0;
  const previewUsd =
    target.currency === 'USD'
      ? nativeWithVat
      : Number((nativeWithVat / safeRoe).toFixed(2));

  function insertToken(token: string) {
    const el = inputRef.current;
    const needsSpaceBefore = !['(', ')', ','].includes(token);
    const needsSpaceAfter = !token.endsWith('(');

    if (!el) {
      setExpr((prev) => `${prev}${prev && needsSpaceBefore ? ' ' : ''}${token}`);
      return;
    }

    const start = el.selectionStart ?? expr.length;
    const end = el.selectionEnd ?? expr.length;
    const before = expr.slice(0, start);
    const after = expr.slice(end);

    const padLeft =
      before.length > 0 && !before.endsWith(' ') && !before.endsWith('(') && needsSpaceBefore
        ? ' '
        : '';
    const padRight =
      after.length > 0 && !after.startsWith(' ') && !after.startsWith(')') && needsSpaceAfter
        ? ' '
        : '';

    const next = `${before}${padLeft}${token}${padRight}${after}`;
    const nextCursor = before.length + padLeft.length + token.length;
    setExpr(next);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(nextCursor, nextCursor);
    });
  }

  const crewVars = PDA_FORMULA_VARIABLES.filter((v) => v.group === 'crew');
  const rowVars = PDA_FORMULA_VARIABLES.filter((v) => v.group === 'row');
  const vesselVars = PDA_FORMULA_VARIABLES.filter((v) => v.group === 'vessel');

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Constructor de fórmula libre PDA"
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4"
    >
      <div className="w-full max-w-3xl rounded-2xl border border-white/15 bg-[#0B121C] text-[#F1F5F9] shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="px-5 py-4 border-b border-white/10 bg-[#101A28] flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#C6A15B] flex items-center gap-1.5">
              <FunctionSquare className="h-3.5 w-3.5" aria-hidden="true" />
              Editor de Fórmula Libre · PDA
            </div>
            <h3 className="text-sm sm:text-base font-bold text-white truncate mt-0.5">
              {target.itemLabel}
            </h3>
            <p className="text-[11px] text-[#8FA0B5] mt-0.5 truncate">
              {target.conceptTitle} · Modo actual: {getCalcModeShortLabel(target.calcMode)} · Tarifa:{' '}
              <span className="font-mono text-white">
                {target.currency} ${target.rate.toLocaleString('en-US')}
              </span>
              {target.vatPct > 0 ? ` · IVA ${target.vatPct}%` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar constructor de fórmula"
            className="p-1.5 rounded-lg text-[#94A3B8] hover:text-white hover:bg-white/10 cursor-pointer shrink-0"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-4">
          {/* Formula Input + Live Preview */}
          <div className="rounded-xl border border-white/15 bg-[#070B10] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="pda-custom-formula-input"
                className="text-xs font-bold text-[#E3C890]"
              >
                Tu fórmula personalizada (escribe libremente o pulsa cualquier variable abajo)
              </label>
              <button
                type="button"
                onClick={() => {
                  setExpr('');
                  inputRef.current?.focus();
                }}
                className="text-[11px] text-[#8FA0B5] hover:text-white cursor-pointer"
              >
                Limpiar
              </button>
            </div>

            <input
              ref={inputRef}
              id="pda-custom-formula-input"
              type="text"
              autoFocus
              value={expr}
              onChange={(e) => setExpr(e.target.value)}
              placeholder="Ej. TARIFA * ON * CANT"
              className="w-full rounded-xl border border-[#C6A15B]/50 bg-[#0C131D] px-3.5 py-2.5 font-mono text-sm text-white placeholder-[#475569] focus:border-[#C6A15B] focus:outline-none"
            />

            {/* Operators & Math Functions */}
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B] mr-1">
                Operadores:
              </span>
              {OPERATORS.map((op) => (
                <button
                  key={op}
                  type="button"
                  onClick={() => insertToken(op)}
                  className="px-2 py-1 rounded-md border border-white/12 bg-[#101A28] hover:bg-[#1B2A40] font-mono text-xs text-[#CBD5E1] hover:text-white cursor-pointer"
                >
                  {op}
                </button>
              ))}
            </div>

            {/* Live Validation & Evaluation Strip */}
            <div
              className={`rounded-lg border px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3 ${
                validation.valid
                  ? 'border-[#2DD4BF]/35 bg-[#2DD4BF]/8'
                  : 'border-rose-500/40 bg-rose-500/10'
              }`}
            >
              <div className="flex items-start gap-2 min-w-0">
                {validation.valid ? (
                  <CheckCircle2
                    className="h-4 w-4 text-[#2DD4BF] shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                ) : (
                  <AlertTriangle
                    className="h-4 w-4 text-rose-400 shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                )}
                <div className="min-w-0">
                  {validation.valid ? (
                    <>
                      <div className="text-xs font-semibold text-white">
                        Resultado en vivo con los datos actuales de tu PDA
                      </div>
                      <div className="text-[11px] text-[#94A3B8]">
                        {usesCrew ? (
                          <span className="text-[#2DD4BF] font-medium">
                            Auto-enlazada con Crew Change (ON={liveVars.ON}, OFF={liveVars.OFF},
                            Insp={liveVars.INSPECTORS}, Tech={liveVars.TECHNICIANS})
                          </span>
                        ) : (
                          <span>
                            Tarifa={liveVars.TARIFA} · Cant. servicios={draftQty} · GRT=
                            {liveVars.GRT}
                          </span>
                        )}
                      </div>
                    </>
                  ) : (
                    <div className="text-xs font-medium text-rose-300">{validation.error}</div>
                  )}
                </div>
              </div>

              {validation.valid && (
                <div className="text-right shrink-0">
                  <div className="font-mono text-base font-bold text-[#C6A15B] tabular-nums">
                    ${previewUsd.toLocaleString('en-US', {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })}{' '}
                    USD
                  </div>
                  {target.currency === 'MXN' && (
                    <div className="font-mono text-[10px] text-[#94A3B8] tabular-nums">
                      MXN ${nativeWithVat.toLocaleString('en-US', {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                      })}{' '}
                      {target.vatPct > 0 ? `(c/IVA ${target.vatPct}%)` : ''}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Helpful CANT=0 warning if user referenced CANT on a row that is still at 0 */}
            {validation.valid && usesCant && draftQty === 0 && (
              <div className="rounded-lg border border-[#C6A15B]/40 bg-[#C6A15B]/10 px-3 py-2 flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] text-[#E3C890]">
                  Tu fórmula usa <strong className="font-mono">CANT</strong> (servicios en el
                  desplegable) y actualmente está en <strong className="font-mono">0</strong>, por
                  eso el resultado es $0.00.
                </span>
                <div className="flex items-center gap-2">
                  <label className="inline-flex items-center gap-1.5 text-[11px] text-[#CBD5E1]">
                    <span>CANT:</span>
                    <input
                      type="number"
                      min={0}
                      step="any"
                      value={draftQty}
                      onChange={(e) => setDraftQty(Math.max(0, Number(e.target.value) || 0))}
                      className="w-16 rounded border border-white/20 bg-[#070B10] px-2 py-0.5 text-center font-mono text-xs text-white"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => setDraftQty(1)}
                    className="px-2.5 py-1 rounded-md bg-[#C6A15B] text-[#070B10] text-[11px] font-bold hover:bg-[#D5B26E] cursor-pointer"
                  >
                    Poner CANT = 1
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* 1. Crew Change Auto-Linked Variables */}
          <div className="rounded-xl border border-[#2DD4BF]/30 bg-[#2DD4BF]/[0.04] p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-bold text-[#2DD4BF] flex items-center gap-1.5">
                <Users className="h-3.5 w-3.5" aria-hidden="true" />
                Variables de Crew Change (se actualizan en automático al cambiar contadores)
              </div>
              <span className="text-[10px] text-[#8FA0B5]">Pulsa para insertar</span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {crewVars.map((v) => (
                <button
                  key={v.token}
                  type="button"
                  onClick={() => insertToken(v.token)}
                  title={v.description}
                  className="text-left rounded-lg border border-[#2DD4BF]/30 bg-[#0C131D] hover:bg-[#132234] hover:border-[#2DD4BF] px-3 py-2 transition-colors cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-bold text-[#2DD4BF]">{v.token}</span>
                    <span className="font-mono text-xs font-bold text-white tabular-nums">
                      {liveVars[v.token] ?? 0}
                    </span>
                  </div>
                  <div className="text-[10px] text-[#8FA0B5] truncate mt-0.5">{v.label}</div>
                </button>
              ))}
            </div>
          </div>

          {/* 2. Row & Vessel Variables */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {/* Row / Service */}
            <div className="rounded-xl border border-white/10 bg-[#0C131D] p-3.5 space-y-2">
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#C6A15B]">
                Tarifa y Desplegable
              </div>
              <div className="grid grid-cols-1 gap-1.5">
                {rowVars.map((v) => (
                  <button
                    key={v.token}
                    type="button"
                    onClick={() => insertToken(v.token)}
                    title={v.description}
                    className="flex items-center justify-between gap-2 rounded-lg border border-white/10 bg-[#070B10] hover:border-[#C6A15B]/60 px-3 py-1.5 transition-colors cursor-pointer"
                  >
                    <div className="min-w-0 text-left">
                      <span className="font-mono text-xs font-bold text-[#E3C890]">{v.token}</span>
                      <span className="text-[11px] text-[#8FA0B5] ml-2">{v.label}</span>
                    </div>
                    <span className="font-mono text-xs text-white tabular-nums shrink-0">
                      {(liveVars[v.token] ?? 0).toLocaleString('en-US')}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            {/* Vessel / Port Stay */}
            <div className="rounded-xl border border-white/10 bg-[#0C131D] p-3.5 space-y-2">
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#94A3B8]">
                Datos del Buque y Estadía
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {vesselVars.map((v) => (
                  <button
                    key={v.token}
                    type="button"
                    onClick={() => insertToken(v.token)}
                    title={v.description}
                    className="flex items-center justify-between gap-1.5 rounded-lg border border-white/10 bg-[#070B10] hover:border-white/35 px-2.5 py-1.5 transition-colors cursor-pointer"
                  >
                    <span className="font-mono text-[11px] font-bold text-[#CBD5E1]">
                      {v.token}
                    </span>
                    <span className="font-mono text-[11px] text-[#8FA0B5] tabular-nums truncate">
                      {(liveVars[v.token] ?? 0).toLocaleString('en-US')}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* 3. Quick Editable Examples */}
          <div className="rounded-xl border border-white/10 bg-[#0C131D] p-3.5 space-y-2.5">
            <div className="text-xs font-bold text-white flex items-center gap-1.5">
              <Sparkles className="h-3.5 w-3.5 text-[#C6A15B]" aria-hidden="true" />
              Ejemplos rápidos (puedes editarlos a tu gusto)
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {FORMULA_SHORTCUTS.map((sc) => (
                <button
                  key={sc.expr}
                  type="button"
                  onClick={() => {
                    setExpr(sc.expr);
                    inputRef.current?.focus();
                  }}
                  title={sc.hint}
                  className="text-left rounded-lg border border-white/10 bg-[#070B10] hover:border-[#C6A15B]/50 px-3 py-2 transition-colors cursor-pointer"
                >
                  <div className="text-[11px] font-semibold text-white">{sc.label}</div>
                  <div className="font-mono text-[11px] text-[#C6A15B] mt-0.5">{sc.expr}</div>
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-white/10 bg-[#080D14] flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => {
              onApply({
                conceptId: target.conceptId,
                subItemId: target.subItemId,
                calcMode: 'per_qty',
                customFormula: '',
                qty: draftQty,
              });
              onClose();
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-white/15 bg-[#0C131D] text-[#94A3B8] hover:text-white cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            Restaurar a Tarifa × Cant.
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 text-xs font-semibold rounded-lg border border-white/15 bg-[#0C131D] text-[#CBD5E1] hover:text-white cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="button"
              id="pda-apply-custom-formula-btn"
              disabled={!validation.valid}
              onClick={() => {
                onApply({
                  conceptId: target.conceptId,
                  subItemId: target.subItemId,
                  calcMode: 'custom_formula',
                  customFormula: expr.trim(),
                  qty: draftQty,
                });
                onClose();
              }}
              className="px-4 py-2 text-xs font-bold rounded-lg bg-[#C6A15B] text-[#070B10] hover:bg-[#D5B26E] disabled:opacity-40 cursor-pointer"
            >
              Aplicar fórmula libre
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
