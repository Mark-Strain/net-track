import React from 'react'

interface ErrorBoundaryProps {
  children: React.ReactNode
}

interface ErrorBoundaryState {
  error: Error | null
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { error: null }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error }
  }

  render(): React.ReactNode {
    if (this.state.error) {
      return (
        <div className="h-screen w-screen flex items-center justify-center bg-slate-950 text-slate-100 p-8">
          <div className="max-w-lg w-full rounded-2xl border border-rose-500/30 bg-slate-900 p-6 space-y-4">
            <h2 className="text-lg font-bold text-white">Something went wrong in NetTrack</h2>
            <p className="text-sm text-rose-300 break-words">{this.state.error.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold transition"
            >
              Reload NetTrack
            </button>
          </div>
        </div>
      )
    }

    return this.props.children
  }
}
