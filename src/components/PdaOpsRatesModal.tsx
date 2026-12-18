import { useMemo, useState } from 'react';
import { Gauge, Plus, Search, Trash2, X } from 'lucide-react';
import type { PdaOpsRateRecord } from '../lib/pdaTypes';
import type { PortRecord, TerminalRecord } from '../lib/types';

interface PdaOpsRatesModalProps {
  open: boolean;
  opsRates: PdaOpsRateRecord[];
  ports: PortRecord[];
  terminals: TerminalRecord[];
  purposes: string[];
  currentPortId: string;
  currentTerminalId: string;
  currentProduct: string;
  currentPurpose: string;
  currentOpsRate: number;
  currentOpsRateUnit: string;
  currentQuantityUnit: string;
  onClose: () => void;
  onSaveRate: (input: {
    portId: string;
    portName: string;
    terminalId: string;
    terminalName: string;
    product: string;
    purpose: string;
    opsRate: number;
    opsRateUnit: string;
    quantityUnit: string;
    notes: string;
  }) => Promise<void>;
  onDeleteRate: (id: string) => Promise<void>;
  onApplyRate: (rate: PdaOpsRateRecord) => void;
}

export function PdaOpsRatesModal({
  open,
  opsRates,
  ports,
  terminals,
  purposes,
  currentPortId,
  currentTerminalId,
  currentProduct,
  currentPurpose,
  currentOpsRate,
  currentOpsRateUnit,
  currentQuantityUnit,
  onClose,
  onSaveRate,
  onDeleteRate,
  onApplyRate,
}: PdaOpsRatesModalProps) {
  const selectablePorts = useMemo(() => ports.filter((p) => p.id !== 'general'), [ports]);

  const [portId, setPortId] = useState(currentPortId || selectablePorts[0]?.id || 'coatzacoalcos');
  const [terminalId, setTerminalId] = useState(currentTerminalId || 'all');
  const [product, setProduct] = useState(currentProduct || '');
  const [purpose, setPurpose] = useState(currentPurpose || 'DISCHARGE');
  const [opsRate, setOpsRate] = useState(String(currentOpsRate || 150));
  const [opsRateUnit, setOpsRateUnit] = useState(currentOpsRateUnit || 'MT/HR');
  const [quantityUnit, setQuantityUnit] = useState(currentQuantityUnit || 'MT');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const [search, setSearch] = useState('');
  const [filterPortId, setFilterPortId] = useState('all');

  const scopedTerminals = useMemo(
    () => terminals.filter((t) => t.portId === portId),
    [terminals, portId]
  );

  const filteredRates = useMemo(() => {
    const q = search.trim().toLowerCase();
    return opsRates.filter((r) => {
      if (filterPortId !== 'all' && r.portId !== filterPortId) return false;
      if (!q) return true;
      return (
        r.product.toLowerCase().includes(q) ||
        r.portName.toLowerCase().includes(q) ||
        r.terminalName.toLowerCase().includes(q) ||
        r.purpose.toLowerCase().includes(q)
      );
    });
  }, [opsRates, search, filterPortId]);

  if (!open) return null;

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    const numeric = Number(opsRate);
    if (!product.trim() || !Number.isFinite(numeric) || numeric <= 0) return;
    setSaving(true);
    try {
      const portObj = selectablePorts.find((p) => p.id === portId);
      const termObj = scopedTerminals.find((t) => t.id === terminalId);
      await onSaveRate({
        portId,
        portName: portObj?.name || portId,
        terminalId: terminalId || 'all',
        terminalName: termObj?.name || 'Todas',
        product: product.trim().toUpperCase(),
        purpose: purpose || 'ALL',
        opsRate: numeric,
        opsRateUnit: opsRateUnit || 'MT/HR',
        quantityUnit: quantityUnit || 'MT',
        notes: notes.trim(),
      });
      setNotes('');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Catálogo de Rates Operativos por Producto y Puerto"
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
    >
      <div className="w-full max-w-4xl rounded-2xl border border-white/15 bg-[#0C131D] text-[#F1F5F9] shadow-2xl overflow-hidden my-auto max-h-[90vh] flex flex-col">
        {/* Header */}
        <div className="px-6 py-4 bg-[#101A28] border-b border-white/10 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 rounded-xl bg-[#2DD4BF]/12 border border-[#2DD4BF]/30 text-[#2DD4BF] flex items-center justify-center">
              <Gauge className="h-4 w-4" aria-hidden="true" />
            </div>
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#C6A15B]">
                Cálculo Automático de Estadía (Port Stay)
              </div>
              <h3 className="text-base font-bold text-white">
                Rates Operativos por Producto y Puerto ({opsRates.length})
              </h3>
            </div>
          </div>
          <button
            type="button"
            aria-label="Cerrar catálogo de rates"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#94A3B8] hover:text-white hover:bg-white/10 cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="overflow-y-auto p-6 space-y-5">
          {/* Quick Add / Update Form */}
          <form
            onSubmit={(e) => void handleAdd(e)}
            className="rounded-xl border border-white/10 bg-[#080D14] p-4 space-y-3"
          >
            <div className="text-xs font-bold text-[#E3C890]">
              Registrar o actualizar Rate por Producto y Puerto
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className="block text-[10px] font-bold text-[#94A3B8] mb-1">PUERTO</label>
                <select
                  value={portId}
                  onChange={(e) => {
                    setPortId(e.target.value);
                    setTerminalId('all');
                  }}
                  className="w-full rounded-lg border border-white/15 bg-[#0C131D] px-2.5 py-2 text-xs text-white focus:border-[#C6A15B] focus:outline-none"
                >
                  {selectablePorts.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-bold text-[#94A3B8] mb-1">TERMINAL</label>
                <select
                  value={terminalId}
                  onChange={(e) => setTerminalId(e.target.value)}
                  className="w-full rounded-lg border border-white/15 bg-[#0C131D] px-2.5 py-2 text-xs text-white focus:border-[#C6A15B] focus:outline-none"
                >
                  <option value="all">Todas / General del Puerto</option>
                  {scopedTerminals.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-bold text-[#94A3B8] mb-1">PRODUCTO</label>
                <input
                  type="text"
                  required
                  value={product}
                  onChange={(e) => setProduct(e.target.value)}
                  placeholder="Ej. VEG OIL, CAUSTIC SODA"
                  className="w-full rounded-lg border border-white/15 bg-[#0C131D] px-2.5 py-2 text-xs text-white focus:border-[#C6A15B] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-[#94A3B8] mb-1">PROPÓSITO</label>
                <select
                  value={purpose}
                  onChange={(e) => setPurpose(e.target.value)}
                  className="w-full rounded-lg border border-white/15 bg-[#0C131D] px-2.5 py-2 text-xs text-white focus:border-[#C6A15B] focus:outline-none"
                >
                  <option value="ALL">Todos (ALL)</option>
                  {purposes.map((pu) => (
                    <option key={pu} value={pu}>
                      {pu}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 items-end">
              <div>
                <label className="block text-[10px] font-bold text-[#94A3B8] mb-1">
                  OPS RATE / HR
                </label>
                <input
                  type="number"
                  required
                  min="0.01"
                  step="any"
                  value={opsRate}
                  onChange={(e) => setOpsRate(e.target.value)}
                  className="w-full rounded-lg border border-white/15 bg-[#0C131D] px-2.5 py-2 font-mono text-xs text-white focus:border-[#C6A15B] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-[#94A3B8] mb-1">
                  UNIDAD RATE
                </label>
                <select
                  value={opsRateUnit}
                  onChange={(e) => {
                    const next = e.target.value;
                    setOpsRateUnit(next);
                    if (next.includes('CBM')) setQuantityUnit('CBM');
                    else if (next.includes('MT')) setQuantityUnit('MT');
                  }}
                  className="w-full rounded-lg border border-white/15 bg-[#0C131D] px-2.5 py-2 text-xs text-white focus:border-[#C6A15B] focus:outline-none"
                >
                  <option value="MT/HR">MT/HR</option>
                  <option value="CBM/HR">CBM/HR</option>
                  <option value="UNITS/HR">UNITS/HR</option>
                </select>
              </div>
              <div className="col-span-2">
                <label className="block text-[10px] font-bold text-[#94A3B8] mb-1">
                  NOTAS (OPCIONAL)
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Ej. Bombeo estándar terminal"
                  className="w-full rounded-lg border border-white/15 bg-[#0C131D] px-2.5 py-2 text-xs text-white focus:border-[#C6A15B] focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#C6A15B] px-3.5 py-2 text-xs font-semibold text-[#070B10] hover:bg-[#D5B26E] disabled:opacity-60 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                {saving ? 'Guardando...' : 'Guardar Rate'}
              </button>
            </div>
          </form>

          {/* Filters */}
          <div className="flex flex-col sm:flex-row gap-2.5">
            <div className="relative flex-1">
              <Search className="h-3.5 w-3.5 text-[#64748B] absolute left-3 top-2.5" aria-hidden="true" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar por producto, puerto o terminal..."
                className="w-full rounded-xl border border-white/15 bg-[#070B10] pl-8 pr-3 py-2 text-xs text-white focus:border-[#C6A15B] focus:outline-none"
              />
            </div>
            <select
              value={filterPortId}
              onChange={(e) => setFilterPortId(e.target.value)}
              className="rounded-xl border border-white/15 bg-[#070B10] px-3 py-2 text-xs text-white focus:border-[#C6A15B] focus:outline-none"
            >
              <option value="all">Todos los puertos ({opsRates.length})</option>
              {selectablePorts.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>

          {/* Rates Table */}
          <div className="rounded-xl border border-white/10 bg-[#080D14] overflow-x-auto">
            {filteredRates.length === 0 ? (
              <div className="py-10 text-center text-xs text-[#64748B]">
                No hay rates guardados con ese filtro. Cada vez que guardes una PDA, su rate por producto y puerto se guarda automáticamente aquí y en tu libro maestro de Google Sheets.
              </div>
            ) : (
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-white/10 bg-[#101A28] text-[10px] uppercase tracking-wider text-[#8FA0B5]">
                    <th className="px-4 py-2.5">Puerto</th>
                    <th className="px-4 py-2.5">Terminal</th>
                    <th className="px-4 py-2.5">Producto</th>
                    <th className="px-4 py-2.5">Propósito</th>
                    <th className="px-4 py-2.5 text-right">Ops Rate</th>
                    <th className="px-4 py-2.5 text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/8">
                  {filteredRates.map((r) => (
                    <tr key={r.id} className="hover:bg-white/[0.025]">
                      <td className="px-4 py-2.5 font-semibold text-white">{r.portName}</td>
                      <td className="px-4 py-2.5 text-[#94A3B8]">{r.terminalName}</td>
                      <td className="px-4 py-2.5 font-semibold text-[#2DD4BF]">{r.product}</td>
                      <td className="px-4 py-2.5 text-[#CBD5E1]">{r.purpose}</td>
                      <td className="px-4 py-2.5 text-right font-mono font-bold text-[#C6A15B] tabular-nums">
                        {r.opsRate} {r.opsRateUnit}
                      </td>
                      <td className="px-4 py-2.5 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => {
                            onApplyRate(r);
                            onClose();
                          }}
                          className="mr-2 px-2.5 py-1 text-[11px] font-semibold rounded-lg border border-[#2DD4BF]/40 bg-[#2DD4BF]/10 text-[#2DD4BF] hover:bg-[#2DD4BF]/20 cursor-pointer"
                        >
                          Aplicar
                        </button>
                        <button
                          type="button"
                          onClick={() => void onDeleteRate(r.id)}
                          aria-label={`Eliminar rate ${r.product} ${r.portName}`}
                          className="p-1.5 text-[#64748B] hover:text-rose-400 cursor-pointer align-middle"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
