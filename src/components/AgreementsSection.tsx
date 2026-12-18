import {
  Download,
  Eye,
  EyeOff,
  FileText,
  Trash2,
  Upload,
} from 'lucide-react';
import { resolveAgreementFileUrl } from '../lib/api';
import { formatFileSize } from '../lib/tariffLogic';
import type { AccessRole, AgreementRecord } from '../lib/types';

interface AgreementsSectionProps {
  agreements: AgreementRecord[];
  role: AccessRole;
  onOpenUpload: () => void;
  onPreview: (agreement: AgreementRecord) => void;
  onTogglePublic: (agreement: AgreementRecord) => void;
  onDelete: (agreement: AgreementRecord) => void;
}

export function AgreementsSection({
  agreements,
  role,
  onOpenUpload,
  onPreview,
  onTogglePublic,
  onDelete,
}: AgreementsSectionProps) {
  const isAdmin = role === 'admin';

  return (
    <section
      id="acuerdos-cls"
      aria-label="Repositorio público de acuerdos CLS"
      className="scroll-mt-24 space-y-6"
    >
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-white/10 pb-4">
        <div>
          <div className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#2DD4BF]">
            Sección 04 · Documentación Comercial CLS
          </div>
          <h2 className="mt-1 font-display text-2xl sm:text-3xl font-semibold text-white">
            Acuerdos CLS Descargables (Vista Pública)
          </h2>
          <p className="mt-1 text-sm text-[#8FA0B5]">
            Contratos y anexos tarifarios de Agenciamiento y Husbandry por cada CLS, disponibles para vista previa y descarga pública en cualquier puerto.
          </p>
        </div>

        {isAdmin && (
          <button
            type="button"
            id="agreements-upload-btn"
            onClick={onOpenUpload}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-[#C6A15B] text-[#070B10] hover:bg-[#D5B26E] transition-colors cursor-pointer shrink-0 self-start sm:self-auto"
          >
            <Upload className="h-3.5 w-3.5" aria-hidden="true" />
            Cargar Acuerdo CLS
          </button>
        )}
      </div>

      {agreements.length === 0 ? (
        <div className="rounded-2xl border border-white/10 bg-[#0C131D] p-10 text-center space-y-2">
          <h3 className="font-display text-lg font-semibold text-white">
            Sin acuerdos CLS para el filtro seleccionado
          </h3>
          <p className="text-sm text-[#8FA0B5]">
            Seleccione &ldquo;Todos los CLS&rdquo; o cargue un nuevo documento PDF/DOCX desde la Vista Administrador.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {agreements.map((agr) => (
            <article
              key={agr.id}
              className="flex flex-col justify-between rounded-2xl border border-white/10 bg-[#0C131D] p-5 hover:border-white/20 transition-colors"
            >
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2 text-[11px] text-[#8FA0B5]">
                    <FileText className="h-4 w-4 text-[#C6A15B] shrink-0" aria-hidden="true" />
                    <span className="font-semibold text-[#E3C890]">
                      {agr.clsClientName ?? 'Acuerdo CLS'}
                    </span>
                    <span>·</span>
                    <span>{agr.portName ?? 'Válido en todos los puertos'}</span>
                  </div>
                  <span className="font-mono text-[11px] text-[#64748B] shrink-0">
                    {agr.referenceCode}
                  </span>
                </div>

                <h3 className="font-display text-base font-semibold text-white leading-snug">
                  {agr.title}
                </h3>

                <div className="text-xs text-[#8FA0B5]">
                  {agr.cargoService} · Vigencia{' '}
                  <span className="font-mono text-[#B2C2D4] tabular-nums">
                    {agr.effectiveDate}
                    {agr.expiryDate ? ` → ${agr.expiryDate}` : ''}
                  </span>
                </div>

                <div className="text-xs text-[#64748B]">
                  {agr.fileName} ·{' '}
                  <span className="font-mono tabular-nums">{formatFileSize(agr.fileSize)}</span>
                  {!agr.isPublic && (
                    <span className="ml-2 text-amber-400 font-semibold">· Oculto en vista pública</span>
                  )}
                </div>
              </div>

              <div className="mt-4 pt-3.5 border-t border-white/10 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onPreview(agr)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-white/15 bg-[#070B10] text-white hover:border-white/30 transition-colors cursor-pointer"
                  >
                    <Eye className="h-3.5 w-3.5 text-[#2DD4BF]" aria-hidden="true" />
                    Vista previa
                  </button>
                  <a
                    href={resolveAgreementFileUrl(agr.id, 'download')}
                    download={agr.fileName}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-[#C6A15B] text-[#070B10] hover:bg-[#D5B26E] transition-colors"
                  >
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    Descargar
                  </a>
                </div>

                {isAdmin && (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onTogglePublic(agr)}
                      title={agr.isPublic ? 'Ocultar de vista pública' : 'Publicar en vista pública'}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs rounded-lg border border-white/10 bg-[#070B10] text-[#8FA0B5] hover:text-white cursor-pointer"
                    >
                      {agr.isPublic ? (
                        <>
                          <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                          Ocultar
                        </>
                      ) : (
                        <>
                          <Eye className="h-3.5 w-3.5 text-[#2DD4BF]" aria-hidden="true" />
                          Publicar
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      aria-label={`Eliminar acuerdo ${agr.title}`}
                      onClick={() => onDelete(agr)}
                      className="p-1.5 rounded-lg border border-white/10 bg-[#070B10] text-[#8FA0B5] hover:text-rose-400 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
