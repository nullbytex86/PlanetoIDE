/**
 * "Vibe Check & Tuning". Every value comes from a store or a service; there are no invented
 * measurements, and anything that is sample data is labelled.
 */
import { Gauge, MonitorPlay } from 'lucide-react'
import { cx } from '../../components/ui/cx'
import { ErrorBoundary } from '../../components/ui/ErrorBoundary'
import { formatFpsReadout, QuickTweaks } from '../../features/preview'
import { usePreviewStore } from '../../state/previewStore'
import { MetricCard } from './MetricCard'
import { tr } from '../../i18n/tr'

function FpsCard() {
  const status = usePreviewStore((state) => state.status)
  const fps = usePreviewStore((state) => state.fps)
  const paused = usePreviewStore((state) => state.paused)

  return (
    <MetricCard
      icon={Gauge}
      iconClass="text-success"
      label={tr('Preview FPS')}
      value={formatFpsReadout(status, fps, paused)}
    />
  )
}

const PREVIEW_LABELS = {
  loading: tr('Loading'),
  running: tr('Running'),
  paused: tr('Paused'),
  error: tr('Error'),
  unresponsive: tr('Not responding'),
} as const

function PreviewStatusCard() {
  const status = usePreviewStore((state) => state.status)
  const paused = usePreviewStore((state) => state.paused)
  const setPaused = usePreviewStore((state) => state.setPaused)
  const errorMessage = usePreviewStore((state) => state.errorMessage)
  const unresponsive = usePreviewStore((state) => state.unresponsive)
  const shown =
    status === 'error' ? status : paused ? 'paused' : unresponsive ? 'unresponsive' : status
  const active = !paused

  return (
    <MetricCard
      icon={MonitorPlay}
      iconClass="text-accent-pink"
      label={tr('Live Preview')}
      value={PREVIEW_LABELS[shown]}
      title={errorMessage ?? undefined}
      status={
        <button
          type="button"
          role="switch"
          aria-checked={active}
          aria-label={paused ? tr('Resume Live Preview') : tr('Pause Live Preview')}
          title={paused ? tr('Resume Live Preview') : tr('Pause Live Preview')}
          onClick={() => setPaused(!paused)}
          className={cx(
            'border-line-control focus-visible:shadow-focus-inset relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border p-0.5 transition-colors outline-none',
            active ? 'bg-accent-purple border-accent-purple' : 'bg-input',
          )}
        >
          <span
            aria-hidden="true"
            className={cx(
              'bg-fg size-3.5 rounded-full transition-transform',
              active ? 'translate-x-4' : 'translate-x-0',
            )}
          />
        </button>
      }
    />
  )
}

export function RightSidebarContent() {
  return (
    <div className="short:gap-1.5 flex min-w-0 flex-col gap-2">
      <ErrorBoundary name="Metrics">
        <FpsCard />
        <PreviewStatusCard />
      </ErrorBoundary>
      <ErrorBoundary name="Quick-tweaks">
        <QuickTweaks />
      </ErrorBoundary>
    </div>
  )
}
