import { Component, ErrorInfo, ReactNode } from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  error?: Error | null;
}

export class ErrorBoundary extends Component<Props, State> {
  override state: State = {
    hasError: false,
    error: null,
  };

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  override componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('Uncaught error caught by ErrorBoundary:', error, errorInfo);
  }

  private handleReset = () => {
    this.setState({ hasError: false, error: null });
    window.location.reload();
  };

  override render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-slate-100 dark:bg-slate-800/80 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#111c2d] max-w-lg w-full p-6 rounded-2xl border border-slate-200 dark:border-slate-800/80 shadow-xl text-center space-y-4">
            <div className="w-12 h-12 rounded-full bg-rose-100 dark:bg-rose-500/15 text-rose-600 flex items-center justify-center mx-auto">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">Terjadi Kendala Teknis</h2>
              <p className="text-xs text-slate-500 dark:text-white mt-1">
                Aplikasi mengalami kendala sementara saat merender tampilan. Silakan muat ulang halaman.
              </p>
            </div>
            {this.state.error && (
              <div className="p-3 bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 rounded-xl text-left text-xs font-mono text-rose-800 dark:text-rose-300 overflow-x-auto max-h-48 whitespace-pre-wrap break-all">
                <div className="font-bold text-rose-900 dark:text-rose-200 mb-1">{this.state.error.name}: {this.state.error.message}</div>
                <div className="text-[10px] text-rose-700 dark:text-rose-400 opacity-80">{this.state.error.stack}</div>
              </div>
            )}
            <button
              type="button"
              onClick={this.handleReset}
              className="inline-flex items-center justify-center gap-2 w-full py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs rounded-xl shadow-xs transition-colors cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
              <span>Muat Ulang Halaman</span>
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
