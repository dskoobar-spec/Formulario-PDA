import { useEffect, useRef, useState } from 'react';
import { FileUp, Upload, X } from 'lucide-react';
import { uploadAgreementWithProgress } from '../lib/api';
import {
  formatFileSize,
  MAX_AGREEMENT_FILE_BYTES,
  validateAgreementUpload,
} from '../lib/tariffLogic';
import type {
  AgreementRecord,
  ClsClientRecord,
  DirectorySummary,
  PortRecord,
} from '../lib/types';

interface UploadAgreementModalProps {
  open: boolean;
  clsClients: ClsClientRecord[];
  ports: PortRecord[];
  cargoServices: string[];
  defaultClsClientId?: string;
  onClose: () => void;
  onUploaded: (agreement: AgreementRecord, summary: DirectorySummary) => void;
}

export function UploadAgreementModal({
  open,
  clsClients,
  ports,
  cargoServices,
  defaultClsClientId,
  onClose,
  onUploaded,
}: UploadAgreementModalProps) {
  const nonDirectCls = clsClients.filter((c) => !c.isDirect);
  const selectablePorts = ports.filter((p) => p.id !== 'general');

  const [clsClientId, setClsClientId] = useState(
    defaultClsClientId || nonDirectCls[0]?.id || clsClients[0]?.id || ''
  );
  const [portId, setPortId] = useState('');
  const [cargoService, setCargoService] = useState('Agenciamiento (Agency Fee)');
  const [title, setTitle] = useState('');
  const [referenceCode, setReferenceCode] = useState('');
  const [effectiveDate, setEffectiveDate] = useState(new Date().toISOString().slice(0, 10));
  const [expiryDate, setExpiryDate] = useState('');
  const [isPublic, setIsPublic] = useState(true);
  const [file, setFile] = useState<File | null>(null);
  const [dragging, setDragging] = useState(false);
  const [progress, setProgress] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setClsClientId(defaultClsClientId || nonDirectCls[0]?.id || clsClients[0]?.id || '');
    setPortId('');
    setTitle('');
    setReferenceCode('');
    setFile(null);
    setProgress(0);
    setError(null);
  }, [open, defaultClsClientId, clsClients]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, submitting, onClose]);

  if (!open) return null;

  function pickFile(candidate: File | null) {
    if (!candidate) return;
    setError(null);
    setFile(candidate);
    if (!title.trim()) {
      setTitle(candidate.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' '));
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const errs = validateAgreementUpload({
      title,
      clsClientId,
      fileName: file?.name,
      fileSize: file?.size,
    });
    if (errs.length > 0 || !file) {
      setError(errs.join(' ') || 'Seleccione un archivo para cargar.');
      return;
    }

    setSubmitting(true);
    setError(null);
    setProgress(10);
    try {
      const res = await uploadAgreementWithProgress(
        {
          file,
          title: title.trim(),
          clsClientId,
          portId: portId || null,
          cargoService,
          referenceCode: referenceCode.trim() || `CLS-${Date.now().toString().slice(-6)}`,
          effectiveDate,
          expiryDate: expiryDate.trim() || null,
          isPublic,
        },
        setProgress
      );
      onUploaded(res.agreement, res.summary);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al subir el acuerdo.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="upload-agreement-heading"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
    >
      <div className="w-full max-w-xl rounded-2xl border border-white/15 bg-[#0C131D] shadow-2xl overflow-hidden max-h-[92vh] flex flex-col">
        <div className="flex items-center justify-between border-b border-white/10 bg-[#0F1824] px-6 py-4">
          <div>
            <h2
              id="upload-agreement-heading"
              className="font-display text-lg font-semibold text-white"
            >
              Cargar Acuerdo CLS (Vista Pública)
            </h2>
            <p className="text-xs text-[#8FA0B5]">
              Adjunte el convenio comercial de Agenciamiento y Husbandry para descarga pública.
            </p>
          </div>
          <button
            type="button"
            aria-label="Cerrar modal"
            disabled={submitting}
            onClick={onClose}
            className="rounded-lg p-1.5 text-[#8FA0B5] hover:bg-white/5 hover:text-white cursor-pointer"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="overflow-y-auto p-6 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="agr-cls" className="block text-xs font-semibold text-[#B2C2D4]">
                Cliente CLS *
              </label>
              <select
                id="agr-cls"
                value={clsClientId}
                onChange={(e) => setClsClientId(e.target.value)}
                className="w-full rounded-lg border border-white/15 bg-[#070B10] px-3 py-2 text-sm text-white focus:border-[#C6A15B] focus:outline-none"
              >
                {clsClients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.code})
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="agr-port" className="block text-xs font-semibold text-[#B2C2D4]">
                Alcance Portuario
              </label>
              <select
                id="agr-port"
                value={portId}
                onChange={(e) => setPortId(e.target.value)}
                className="w-full rounded-lg border border-white/15 bg-[#070B10] px-3 py-2 text-sm text-white focus:border-[#C6A15B] focus:outline-none"
              >
                <option value="">Todos los puertos de México (Recomendado)</option>
                {selectablePorts.map((p) => (
                  <option key={p.id} value={p.id}>
                    Solo {p.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="agr-title" className="block text-xs font-semibold text-[#B2C2D4]">
              Título del Acuerdo *
            </label>
            <input
              id="agr-title"
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ej. Acuerdo Marco CLS Maersk — Agency & Husbandry 2026"
              className="w-full rounded-lg border border-white/15 bg-[#070B10] px-3.5 py-2 text-sm text-white focus:border-[#C6A15B] focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="agr-service" className="block text-xs font-semibold text-[#B2C2D4]">
                Servicio Principal
              </label>
              <select
                id="agr-service"
                value={cargoService}
                onChange={(e) => setCargoService(e.target.value)}
                className="w-full rounded-lg border border-white/15 bg-[#070B10] px-3 py-2 text-sm text-white focus:border-[#C6A15B] focus:outline-none"
              >
                {cargoServices.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="agr-ref" className="block text-xs font-semibold text-[#B2C2D4]">
                Código de Referencia
              </label>
              <input
                id="agr-ref"
                type="text"
                value={referenceCode}
                onChange={(e) => setReferenceCode(e.target.value)}
                placeholder="CLS-2026-001"
                className="w-full rounded-lg border border-white/15 bg-[#070B10] px-3.5 py-2 font-mono text-sm text-white focus:border-[#C6A15B] focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="agr-eff" className="block text-xs font-semibold text-[#B2C2D4]">
                Vigencia desde
              </label>
              <input
                id="agr-eff"
                type="date"
                value={effectiveDate}
                onChange={(e) => setEffectiveDate(e.target.value)}
                className="w-full rounded-lg border border-white/15 bg-[#070B10] px-3 py-2 text-sm text-white focus:border-[#C6A15B] focus:outline-none"
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="agr-exp" className="block text-xs font-semibold text-[#B2C2D4]">
                Vencimiento (opcional)
              </label>
              <input
                id="agr-exp"
                type="date"
                value={expiryDate}
                onChange={(e) => setExpiryDate(e.target.value)}
                className="w-full rounded-lg border border-white/15 bg-[#070B10] px-3 py-2 text-sm text-white focus:border-[#C6A15B] focus:outline-none"
              />
            </div>
          </div>

          {/* Dropzone */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              pickFile(e.dataTransfer.files?.[0] ?? null);
            }}
            onClick={() => fileInputRef.current?.click()}
            className={`rounded-xl border-2 border-dashed p-6 text-center cursor-pointer transition-colors ${
              dragging
                ? 'border-[#C6A15B] bg-[#C6A15B]/10'
                : 'border-white/15 bg-[#070B10] hover:border-white/30'
            }`}
          >
            <input
              ref={fileInputRef}
              id="agr-file-input"
              type="file"
              accept=".pdf,.docx,.xlsx,.png,.jpg,.jpeg"
              onChange={(e) => pickFile(e.target.files?.[0] ?? null)}
              className="hidden"
            />
            <FileUp className="mx-auto h-7 w-7 text-[#C6A15B]" aria-hidden="true" />
            {file ? (
              <div className="mt-2">
                <div className="text-sm font-semibold text-white">{file.name}</div>
                <div className="text-xs font-mono text-[#2DD4BF] tabular-nums">
                  {formatFileSize(file.size)}
                </div>
              </div>
            ) : (
              <div className="mt-2 space-y-1">
                <div className="text-sm font-medium text-white">
                  Arrastre su archivo aquí o haga clic para seleccionar
                </div>
                <div className="text-xs text-[#8FA0B5]">
                  PDF, DOCX, XLSX, PNG o JPG · Máximo {formatFileSize(MAX_AGREEMENT_FILE_BYTES)}
                </div>
              </div>
            )}
          </div>

          <label className="inline-flex items-center gap-2 text-xs text-[#B2C2D4] cursor-pointer">
            <input
              type="checkbox"
              checked={isPublic}
              onChange={(e) => setIsPublic(e.target.checked)}
              className="h-4 w-4 rounded accent-[#C6A15B]"
            />
            Publicar inmediatamente para descarga en Vista Pública
          </label>

          {submitting && (
            <div className="space-y-1.5">
              <div className="flex justify-between text-xs text-[#8FA0B5]">
                <span>Subiendo acuerdo CLS...</span>
                <span className="font-mono text-[#C6A15B] tabular-nums">{progress}%</span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
                <div
                  className="h-full bg-[#C6A15B] transition-all duration-150"
                  style={{ width: `${progress}%` }}
                />
              </div>
            </div>
          )}

          {error && (
            <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200">
              {error}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2 border-t border-white/10">
            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium rounded-lg border border-white/15 text-[#B2C2D4] hover:text-white cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[#C6A15B] text-[#070B10] hover:bg-[#D5B26E] disabled:opacity-60 cursor-pointer"
            >
              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
              {submitting ? 'Guardando...' : 'Cargar Acuerdo'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
