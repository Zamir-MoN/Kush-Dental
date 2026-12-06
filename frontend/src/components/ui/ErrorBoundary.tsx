import { Component } from 'react';
import type { ErrorInfo, ReactNode } from 'react';
import { AlertCircle, RefreshCw, Home, ChevronDown, ChevronUp } from 'lucide-react';

interface Props {
  children: ReactNode;
  fallback?: ReactNode;
  resetKey?: any;
  inline?: boolean;
}

interface State {
  hasError: boolean;
  error: Error | null;
  showDetails: boolean;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    error: null,
    showDetails: false,
  };

  public static getDerivedStateFromError(error: Error): Partial<State> {
    return { hasError: true, error };
  }

  public componentDidUpdate(prevProps: Props) {
    if (this.props.resetKey !== prevProps.resetKey && this.state.hasError) {
      this.setState({ hasError: false, error: null, showDetails: false });
    }
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('[ErrorBoundary] Caught an unexpected error:', error, errorInfo);

    // Auto-reload once on dynamic import chunk failure (common after new deployments)
    const msg = (error.message || '').toLowerCase();
    const isChunkFailed =
      msg.includes('dynamically imported module') ||
      msg.includes('failed to fetch') ||
      msg.includes('importing a module script failed') ||
      msg.includes('error loading module') ||
      msg.includes('load failed') ||
      error.name === 'ChunkLoadError';

    if (isChunkFailed && typeof window !== 'undefined' && window.sessionStorage) {
      const lastReload = Number(sessionStorage.getItem('chunk_reload_ts') || '0');
      const now = Date.now();
      // Allow automatic recovery if not attempted within the last 15 seconds
      if (now - lastReload > 15000) {
        sessionStorage.setItem('chunk_reload_ts', String(now));
        window.location.reload();
      }
    }
  }

  private handleReload = () => {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      sessionStorage.removeItem('chunk_reload_ts');
      sessionStorage.removeItem('chunk_reload_attempted');
    }
    window.location.reload();
  };

  private handleGoHome = () => {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      sessionStorage.removeItem('chunk_reload_ts');
      sessionStorage.removeItem('chunk_reload_attempted');
    }
    window.location.href = '/';
  };

  private handleReset = () => {
    this.setState({ hasError: false, error: null, showDetails: false });
  };

  public render() {
    if (this.state.hasError) {
      if (this.props.fallback) {
        return this.props.fallback;
      }

      const isStaffRoute = typeof window !== 'undefined' && window.location.pathname.startsWith('/staff');
      const isInline = this.props.inline;

      return (
        <div
          className={`${
            isInline
              ? 'p-6 sm:p-10 flex items-center justify-center w-full'
              : `min-h-screen flex items-center justify-center p-6 ${isStaffRoute ? 'bg-[#0D0E12] text-zinc-100' : 'bg-[#FAF7F2] text-zinc-900'}`
          }`}
        >
          <div
            className={`max-w-lg w-full p-8 rounded-3xl text-center border shadow-xl ${
              isStaffRoute ? 'bg-[#13151A] border-[#22252E]' : 'bg-white border-[#E8E2D5]'
            }`}
          >
            <div className="w-14 h-14 rounded-2xl bg-rose-500/15 border border-rose-500/30 flex items-center justify-center text-rose-500 mx-auto mb-4">
              <AlertCircle size={28} />
            </div>

            <h2 className="text-xl font-bold mb-2">Something went wrong</h2>
            <p className={`text-xs mb-6 ${isStaffRoute ? 'text-zinc-400' : 'text-zinc-500'}`}>
              An unexpected error occurred while loading this view. You can retry, reload the page, or return to the dashboard.
            </p>

            <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
              <button
                type="button"
                onClick={this.handleReset}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl text-xs font-bold uppercase tracking-wider bg-[#DCA51B] hover:bg-[#C49216] text-[#0D0E12] transition-all cursor-pointer shadow-md active:scale-95"
              >
                <RefreshCw size={14} />
                <span>Try Again</span>
              </button>
              <button
                type="button"
                onClick={this.handleReload}
                className={`w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl text-xs font-semibold border transition-all cursor-pointer ${
                  isStaffRoute
                    ? 'border-[#2A2E3B] text-zinc-300 hover:bg-white/5'
                    : 'border-[#E8E2D5] text-zinc-700 hover:bg-[#FAF7F2]'
                }`}
              >
                <span>Reload Page</span>
              </button>
              <button
                type="button"
                onClick={this.handleGoHome}
                className={`w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl text-xs font-semibold border transition-all cursor-pointer ${
                  isStaffRoute
                    ? 'border-[#2A2E3B] text-zinc-300 hover:bg-white/5'
                    : 'border-[#E8E2D5] text-zinc-700 hover:bg-[#FAF7F2]'
                }`}
              >
                <Home size={14} />
                <span>Home</span>
              </button>
            </div>

            {/* Diagnostic Error Details Accordion */}
            {this.state.error && (
              <div className="mt-6 text-left border-t border-zinc-800/40 pt-4">
                <button
                  type="button"
                  onClick={() => this.setState((prev) => ({ showDetails: !prev.showDetails }))}
                  className="flex items-center gap-1.5 text-[11px] font-mono text-zinc-500 hover:text-zinc-300 transition-colors cursor-pointer"
                >
                  {this.state.showDetails ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                  <span>{this.state.showDetails ? 'Hide error details' : 'Show error details'}</span>
                </button>
                {this.state.showDetails && (
                  <div className="mt-2 p-3 bg-black/40 rounded-xl border border-zinc-800 text-[11px] font-mono text-rose-400 overflow-x-auto max-h-48 custom-scrollbar">
                    <p className="font-bold text-rose-300">{this.state.error.name}: {this.state.error.message}</p>
                    {this.state.error.stack && (
                      <pre className="mt-2 text-[10px] text-zinc-400 whitespace-pre-wrap">{this.state.error.stack}</pre>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
