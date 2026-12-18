import { resolvePublicAssetUrl } from '../lib/assetUrl';
import type {
  DirectorySummary,
  LanguageMode,
  PortalSettings,
} from '../lib/types';

interface HeroBannerProps {
  settings: PortalSettings;
  summary: DirectorySummary;
  language: LanguageMode;
  onLanguageChange: (mode: LanguageMode) => void;
}

const LANG_OPTIONS: Array<{ value: LanguageMode; label: string }> = [
  { value: 'es', label: 'Español' },
  { value: 'en', label: 'English' },
  { value: 'both', label: 'Ambos' },
];

export function HeroBanner({
  settings,
  summary,
  language,
  onLanguageChange,
}: HeroBannerProps) {
  const logoSrc = resolvePublicAssetUrl(settings.logoImageUrl, '/assets/inchcape_logo.png');
  const heroSrc = resolvePublicAssetUrl(
    settings.heroImageUrl,
    '/assets/hero_maritime_terminal.jpg'
  );

  return (
    <section id="inicio" className="relative overflow-hidden border-b border-white/10">
      {/* Twilight Maritime Background Photography */}
      <div className="absolute inset-0">
        <img
          src={heroSrc}
          alt="Terminal marítima portuaria mexicana al atardecer"
          className="h-full w-full object-cover object-center opacity-50"
        />
        <div
          className="absolute inset-0"
          style={{
            background:
              'linear-gradient(108deg, rgba(7,11,16,0.95) 0%, rgba(7,11,16,0.82) 52%, rgba(7,11,16,0.70) 100%)',
          }}
        />
        <div
          className="absolute inset-0"
          style={{
            background:
              'linear-gradient(180deg, rgba(7,11,16,0.18) 0%, rgba(7,11,16,0.97) 100%)',
          }}
        />
      </div>

      {/* Calm, Airy Editorial Hero Content */}
      <div className="relative mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-8 pt-6 pb-7 lg:pt-8 lg:pb-9">
        <div className="flex flex-col lg:flex-row lg:items-stretch justify-between gap-6">
          {/* Left Editorial Headline + Clean Inline Summary (Zero Clutter) */}
          <div className="max-w-2xl space-y-3 lg:pt-2">
            <div className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#C6A15B]">
              {settings.eyebrowText}
            </div>
            <h1 className="font-display text-3xl sm:text-4xl lg:text-[42px] font-semibold tracking-tight text-white leading-[1.08]">
              {settings.heroTitle}
              {settings.heroHighlight ? (
                <span className="block text-[#C6A15B]">{settings.heroHighlight}</span>
              ) : null}
            </h1>
            <p className="text-sm text-[#B2C2D4] leading-relaxed max-w-xl">
              {settings.heroSubtitle}
            </p>

            {/* Unboxed Editorial Inline Metadata Summary */}
            <div className="pt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#8FA0B5]">
              <span>
                <strong className="font-mono text-white tabular-nums">{summary.totalPorts}</strong>{' '}
                puertos
              </span>
              <span aria-hidden="true">·</span>
              <span>
                <strong className="font-mono text-white tabular-nums">
                  {summary.totalTerminals}
                </strong>{' '}
                terminales
              </span>
              <span aria-hidden="true">·</span>
              <span>
                <strong className="font-mono text-white tabular-nums">
                  {summary.totalPortTariffs}
                </strong>{' '}
                tarifas portuarias
              </span>
              <span aria-hidden="true">·</span>
              <span>
                <strong className="font-mono text-[#C6A15B] tabular-nums">
                  {summary.totalClsClients}
                </strong>{' '}
                CLS activos
              </span>
              <span aria-hidden="true">·</span>
              <span>
                <strong className="font-mono text-[#2DD4BF] tabular-nums">
                  {summary.publicAgreements}
                </strong>{' '}
                acuerdos PDF
              </span>
            </div>
          </div>

          {/* Right: Prominent Inchcape Logo Positioned High at Top-Right + Language Selector Below */}
          <div className="flex flex-col items-start lg:items-end justify-between gap-4 shrink-0 lg:-mt-3">
            <div
              className="relative flex items-start justify-start lg:justify-end w-full max-w-[340px] sm:max-w-[420px] lg:max-w-[460px] select-none pointer-events-none"
              aria-label="Inchcape Shipping Services"
            >
              <div
                className="absolute -inset-6 rounded-full blur-2xl opacity-30"
                style={{
                  background:
                    'radial-gradient(circle, rgba(20,184,166,0.32) 0%, rgba(198,161,91,0.14) 55%, transparent 76%)',
                }}
              />
              <img
                src={logoSrc}
                alt="Inchcape Shipping Services"
                className="relative w-full h-auto max-h-28 sm:max-h-36 lg:max-h-40 object-contain object-right-top mix-blend-lighten brightness-110 contrast-125 transition-opacity duration-300"
                style={{
                  opacity: settings.logoOpacity,
                  maskImage:
                    'radial-gradient(ellipse 82% 78% at 50% 50%, black 55%, transparent 96%)',
                  WebkitMaskImage:
                    'radial-gradient(ellipse 82% 78% at 50% 50%, black 55%, transparent 96%)',
                }}
              />
            </div>

            <div className="flex flex-col items-start lg:items-end gap-1.5">
              <span className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[#8FA0B5]">
                Idioma del tarifario
              </span>
              <div
                role="group"
                aria-label="Selector de idioma"
                className="inline-flex rounded-lg border border-white/15 bg-[#0C131D]/90 p-1 backdrop-blur-md"
              >
                {LANG_OPTIONS.map((opt) => {
                  const active = language === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => onLanguageChange(opt.value)}
                      className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#C6A15B] text-[#070B10]'
                          : 'text-[#8FA0B5] hover:text-white'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
