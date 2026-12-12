import { Component, type ReactNode } from 'react'

/** Last-resort boundary: plain message, no stack text. */
export default class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  render() {
    if (!this.state.failed) return this.props.children
    return (
      <div role="alert" className="mx-auto max-w-xl p-8">
        <h1 className="text-xl font-semibold">Something went wrong</h1>
        <p className="mt-2">The page hit an unexpected problem. Your files were not uploaded.</p>
        <button
          type="button"
          className="mt-4 min-h-11 rounded border border-slate-500 px-4"
          onClick={() => window.location.reload()}
        >
          Reload
        </button>
      </div>
    )
  }
}
