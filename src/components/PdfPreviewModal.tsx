import { useEffect } from 'react';
import { Download, X } from 'lucide-react';
import { resolveAgreementFileUrl } from '../lib/api';
import { formatFileSize } from '../lib/tariffLogic';
import type { AgreementRecord } from '../lib/types';

interface PdfPreviewModalProps {
  agreement: AgreementRecord | null;
  onClose: () => void;
}

export function PdfPreviewModal({ agreement, onClose }: PdfPreviewModalProps) {
  useEffect(() => {
    if (!agreement) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [agreement, onClose]);

  if (!agreement) return null;

  const isPreviewable =
    agreement.mimeType === 'application/pdf' || agreement.mimeType.startsWith('image/');
  const previewUrl = resolveAgreementFileUrl(agreement.id, 'preview');
  const downloadUrl = resolveAgreementFileUrl(agreement.id, 'download');

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="preview-agreement-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
    >
      <div className="flex h-[86vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-white/15 bg-[#0C131D] shadow-2xl">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 bg-[#0F1824] px-6 py-4">
          <div className="min-w-0">
            <h2
              id="preview-agreement-title"
              className="font-display text-base font-semibold text-white truncate"
            >
              {agreement.title}
            </h2>
            <div className="text-xs text-[#8FA0B5]">
              {agreement.referenceCode} · {agreement.fileName} ·{' '}
              <span className="font-mono tabular-nums">{formatFileSize(agreement.fileSize)}</span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <a
              href={downloadUrl}
              download={agreement.fileName}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#C6A15B] text-[#070B10] hover:bg-[#D5B26E] transition-colors whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              Descargar
            </a>
            <button
              type="button"
              aria-label="Cerrar vista previa"
              onClick={onClose}
              className="rounded-lg p-1.5 text-[#8FA0B5] hover:bg-white/5 hover:text-white cursor-pointer"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="flex-1 bg-[#070B10]">
          {isPreviewable ? (
            agreement.mimeType.startsWith('image/') ? (
              <div className="flex h-full items-center justify-center p-6 overflow-auto">
                <img
                  src={previewUrl}
                  alt={agreement.title}
                  className="max-h-full max-w-full rounded-lg border border-white/10"
                />
              </div>
            ) : (
              <iframe
                title={agreement.title}
                src={previewUrl}
                className="h-full w-full border-0 bg-white"
              />
            )
          ) : (
            <div className="flex h-full flex-col items-center justify-center p-8 text-center space-y-3">
              <p className="text-sm text-[#B2C2D4]">
                Este tipo de archivo ({agreement.mimeType}) se descarga directamente para abrirse
                en su aplicación local.
              </p>
              <a
                href={downloadUrl}
                download={agreement.fileName}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-[#C6A15B] text-[#070B10]"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                Descargar {agreement.fileName}
              </a>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
