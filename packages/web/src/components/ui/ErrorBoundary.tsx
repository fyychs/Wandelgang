/**
 * React error boundary catching unexpected screen-region render bugs cleanly (S39).
 */
import { Component, type ErrorInfo, type ReactNode } from 'react';
import { t } from '@lingui/core/macro';
import { AlertCircle, RefreshCw } from 'lucide-react';
import { Button } from './Controls.tsx';
import { ICON_SIZE } from './iconSizes.ts';

interface ErrorBoundaryProps {
  children: ReactNode;
  resetKey: string;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  public override state: ErrorBoundaryState = { hasError: false };

  public static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  public override componentDidCatch(_error: Error, _info: ErrorInfo): void {
    // Error is rendered inline in the boundary fallback without crashing sibling regions.
  }

  public override componentDidUpdate(prevProps: ErrorBoundaryProps): void {
    if (prevProps.resetKey !== this.props.resetKey && this.state.hasError) {
      this.setState({ hasError: false });
    }
  }

  public override render(): ReactNode {
    if (this.state.hasError) {
      return (
        <div
          role="alert"
          className="motion-panel m-4 flex flex-col items-start gap-3 rounded-xl border border-[var(--danger-border)] bg-[var(--danger-subtle)] p-4"
        >
          <div className="flex items-center gap-2 text-[var(--danger-text)]">
            <AlertCircle size={ICON_SIZE.md} aria-hidden="true" />
            <p className="type-body-medium text-[var(--text-strong)]">{t`This section could not be displayed.`}</p>
          </div>
          <Button
            variant="secondary"
            size="md"
            icon={<RefreshCw size={ICON_SIZE.xs} aria-hidden="true" />}
            onClick={() => this.setState({ hasError: false })}
          >
            {t`Retry`}
          </Button>
        </div>
      );
    }
    return this.props.children;
  }
}
