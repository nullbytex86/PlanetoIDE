import { RotateCw, TriangleAlert } from 'lucide-react'
import { Component, Fragment, type ReactNode } from 'react'
import { tr } from '../../i18n/tr'

interface ErrorBoundaryProps {
  /** Name of the guarded region, shown in the fallback. */
  readonly name: string
  readonly children: ReactNode
}

interface ErrorBoundaryState {
  readonly failed: boolean
  /** Remounts the children after a reload. */
  readonly attempt: number
}

/** The fallback never shows the error itself: messages and stacks may contain sensitive data. */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  override state: ErrorBoundaryState = { failed: false, attempt: 0 }

  static getDerivedStateFromError(): Partial<ErrorBoundaryState> {
    return { failed: true }
  }

  private readonly reload = () => {
    this.setState(({ attempt }) => ({ failed: false, attempt: attempt + 1 }))
  }

  override render() {
    const { name, children } = this.props
    if (!this.state.failed) return <Fragment key={this.state.attempt}>{children}</Fragment>

    return (
      <div
        role="alert"
        className="flex h-full min-h-0 w-full flex-col items-center justify-center gap-2 overflow-auto p-3 text-center"
      >
        <TriangleAlert aria-hidden="true" className="size-icon-lg text-error shrink-0" />
        <p className="text-body text-fg">
          {tr(name)} {tr('stopped working.')}
        </p>
        <button
          type="button"
          onClick={this.reload}
          className="h-control border-line bg-control text-label hover:bg-hover active:bg-pressed flex shrink-0 items-center gap-1.5 rounded-sm border px-3"
        >
          <RotateCw aria-hidden="true" className="size-icon-sm" />
          {tr('Reload panel')}
        </button>
      </div>
    )
  }
}
