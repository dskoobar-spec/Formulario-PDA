import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = {
    hasError: false,
    message: '',
  };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'Ocurrió un error inesperado en la aplicación.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('Portal ErrorBoundary caught error:', error, info);
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    let friendlyDetail = this.state.message;
    try {
      const parsed = JSON.parse(this.state.message) as { error?: string; operationType?: string };
      if (parsed && typeof parsed.error === 'string') {
        friendlyDetail = `Error de permisos o conexión (${parsed.operationType || 'operación'}): ${parsed.error}`;
      }
    } catch {
      // Plain error message
    }

    return (
      <div className="min-h-screen bg-[#070B10] text-white flex items-center justify-center p-6">
        <div className="max-w-lg w-full rounded-2xl border border-rose-500/35 bg-[#0C131D] p-7 space-y-4 shadow-2xl">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-rose-500/15 text-rose-300">
              <AlertTriangle className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h1 className="font-display text-lg font-semibold text-white">
                Ocurrió un problema al cargar esta sección
              </h1>
              <p className="text-xs text-[#8FA0B5]">
                Verifica tu sesión de Google o recarga la página para continuar.
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-white/10 bg-[#070B10] p-3.5 text-xs text-rose-200 font-mono break-words">
            {friendlyDetail}
          </div>

          <button
            type="button"
            onClick={() => window.location.reload()}
            className="inline-flex items-center gap-2 rounded-xl bg-[#C6A15B] px-4 py-2.5 text-xs font-semibold text-[#070B10] hover:bg-[#D5B26E] cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Recargar aplicación
          </button>
        </div>
      </div>
    );
  }
}
