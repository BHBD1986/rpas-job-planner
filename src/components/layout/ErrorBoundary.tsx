import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, Download, RefreshCw, RotateCcw } from 'lucide-react';
import { Button, CalloutBanner, Card } from '../ui';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import { clearWorkspace } from '../../store/persistence';
import { exportWorkspaceToJson } from '../../store/projectIO';

export interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
  resetting: boolean;
  actionMessage: string | null;
}

/**
 * Catches unexpected runtime errors anywhere in the app and gives students
 * two safety nets before they lose any work:
 *   1. Download Backup .json — exports the current Zustand workspace state.
 *   2. Reset Local Storage — clears the IndexedDB workspace and reloads.
 */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  public state: ErrorBoundaryState = {
    hasError: false,
    errorMessage: '',
    resetting: false,
    actionMessage: null,
  };

  public static getDerivedStateFromError(error: unknown): Partial<ErrorBoundaryState> {
    const message =
      error instanceof Error
        ? error.message
        : typeof error === 'string'
          ? error
          : 'An unexpected error occurred.';
    return { hasError: true, errorMessage: message };
  }

  public componentDidCatch(error: Error, info: ErrorInfo): void {
    // Keep the technical details in the browser console for instructor debugging.
    console.error('PA 300 RPAS Job Planner crashed:', error, info.componentStack);
  }

  private handleDownloadBackup = (): void => {
    try {
      const workspace = useWorkspaceStore.getState().workspace;
      exportWorkspaceToJson(workspace);
      this.setState({
        actionMessage:
          'Backup downloaded. Check your Downloads folder and move the .json file to OneDrive before resetting.',
      });
    } catch (err) {
      this.setState({
        actionMessage:
          err instanceof Error
            ? `Could not download backup: ${err.message}`
            : 'Could not download backup. Try resetting browser storage instead.',
      });
    }
  };

  private handleResetStorage = async (): Promise<void> => {
    const confirmed = window.confirm(
      'Reset local browser storage? This clears the workspace auto-saved in this browser and reloads the app. Download a Backup .json first if you want to keep your work.'
    );
    if (!confirmed) return;

    this.setState({ resetting: true, actionMessage: 'Clearing browser storage...' });
    try {
      await clearWorkspace();
    } catch (err) {
      console.error('Could not clear IndexedDB workspace:', err);
    } finally {
      window.location.reload();
    }
  };

  public render(): ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const { errorMessage, resetting, actionMessage } = this.state;

    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 p-4 sm:p-6">
        <div className="w-full max-w-2xl">
          <Card
            title="Something went wrong in the PA 300 RPAS Job Planner"
            subtitle="Your work is probably still saved in this browser. Download a backup before resetting."
            actions={
              <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-200 bg-rose-50 px-2.5 py-0.5 text-xs font-medium text-rose-700">
                <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                Runtime error
              </span>
            }
          >
            <div className="flex flex-col gap-4">
              <CalloutBanner
                tone="danger"
                title="Don't close this tab yet — protect your work first"
              >
                <p>
                  Step 1: click <strong>Download Backup .json</strong> to save the current
                  workspace to your Downloads folder, then move it to OneDrive.
                </p>
                <p className="mt-1">
                  Step 2: click <strong>Reset Local Storage</strong> to clear this
                  browser&apos;s auto-save and reload a fresh workspace. You can then use{' '}
                  <strong>Open .json</strong> to restore your backup.
                </p>
              </CalloutBanner>

              <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-3">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  Error details
                </p>
                <p className="mt-1 break-words font-mono text-xs text-slate-700">
                  {errorMessage || 'Unknown runtime error'}
                </p>
              </div>

              {actionMessage && (
                <CalloutBanner tone="info" title="Status">
                  {actionMessage}
                </CalloutBanner>
              )}

              <div className="flex flex-col gap-2 sm:flex-row">
                <Button
                  variant="primary"
                  onClick={this.handleDownloadBackup}
                  disabled={resetting}
                  className="w-full sm:w-auto"
                >
                  <Download className="h-4 w-4" aria-hidden="true" />
                  Download Backup .json
                </Button>
                <Button
                  variant="danger"
                  onClick={() => {
                    void this.handleResetStorage();
                  }}
                  disabled={resetting}
                  className="w-full sm:w-auto"
                >
                  {resetting ? (
                    <RefreshCw className="h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <RotateCcw className="h-4 w-4" aria-hidden="true" />
                  )}
                  {resetting ? 'Resetting...' : 'Reset Local Storage'}
                </Button>
                <Button
                  variant="secondary"
                  onClick={() => window.location.reload()}
                  disabled={resetting}
                  className="w-full sm:w-auto"
                >
                  <RefreshCw className="h-4 w-4" aria-hidden="true" />
                  Reload App
                </Button>
              </div>
            </div>
          </Card>
        </div>
      </div>
    );
  }
}

export default ErrorBoundary;
