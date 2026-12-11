import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'An unexpected error occurred.',
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#050508] text-[#F4F5F7] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-[#0e0b16] border border-[#a855f7]/25 rounded-2xl p-6 space-y-4">
            <h1 className="font-display text-xl font-semibold">Something went wrong</h1>
            <p className="text-sm text-[#9BA1AE] leading-relaxed">
              soraka.tv encountered an unexpected application error. You can reload to restore your session.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="soraka-btn-primary px-4 py-2 text-sm rounded-xl transition-all"
            >
              Reload soraka.tv
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
