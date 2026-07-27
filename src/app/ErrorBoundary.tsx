import { Component, type ErrorInfo, type ReactNode } from 'react';
import { collectDiagnostics, recordError } from '@/app/diagnostics';
import { purgeOfflinePackage } from '@/offline/register';
import { resetLocalSettings } from '@/app/store';

interface Props {
  children: ReactNode;
  /** Label shown in the fallback, so nested boundaries are distinguishable. */
  area?: string;
}

interface State {
  error: Error | null;
  info: string | null;
}

/**
 * Error boundary.
 *
 * A failure in the renderer or in the data must produce an explanation and a
 * way out, never a blank screen. Diagnostics are collected locally and can be
 * copied by the user; nothing is transmitted anywhere.
 */
export class ErrorBoundary extends Component<Props, State> {
  override state: State = { error: null, info: null };

  static getDerivedStateFromError(error: Error): State {
    return { error, info: null };
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    recordError(error, info.componentStack ?? undefined);
    this.setState({ info: info.componentStack ?? null });
  }

  private copyDiagnostics = async (): Promise<void> => {
    const text = collectDiagnostics();
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // Clipboard refused: show it instead so it can be selected by hand.
      window.prompt('Copy the diagnostic report below', text);
    }
  };

  private hardReset = async (): Promise<void> => {
    resetLocalSettings();
    await purgeOfflinePackage();
    location.reload();
  };

  override render(): ReactNode {
    const { error } = this.state;
    if (!error) return this.props.children;
    return (
      <div className="fatal" role="alert">
        <div className="fatal__inner">
          <h1>Something went wrong{this.props.area ? ` in the ${this.props.area}` : ''}</h1>
          <p className="fatal__lead">
            The application hit an error it could not recover from. Your settings and the offline package are
            untouched unless you choose to reset them below.
          </p>
          <pre className="fatal__message">{error.message}</pre>
          <div className="fatal__actions">
            <button type="button" className="btn btn--primary" onClick={() => location.reload()}>
              Reload the app
            </button>
            <button type="button" className="btn" onClick={() => void this.copyDiagnostics()}>
              Copy diagnostic report
            </button>
            <button type="button" className="btn btn--danger" onClick={() => void this.hardReset()}>
              Reset settings and offline cache
            </button>
          </div>
          <details className="fatal__details">
            <summary>Technical detail</summary>
            <pre>{this.state.info ?? error.stack ?? 'No stack trace available.'}</pre>
          </details>
          <p className="fatal__note">
            No diagnostic information is sent anywhere. The report is only placed on your clipboard so that you can
            paste it into an email or a bug report yourself.
          </p>
        </div>
      </div>
    );
  }
}
