import { Copy, Minus, Square, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { cx } from '../components/ui/cx'
import { isMac } from '../platform'
import { isDesktop, planeto } from '../services/planeto'
import { tr } from '../i18n/tr'

function useWindowMaximized(): boolean {
  const [maximized, setMaximized] = useState(false)

  useEffect(() => {
    let current = true
    const unsubscribe = planeto.window.onMaximizedChange(setMaximized)
    planeto.window
      .isMaximized()
      .then((result) => {
        if (current && result.ok) setMaximized(result.value)
      })
      // Without an answer the maximize icon simply stays in its default state.
      .catch(() => {})
    return () => {
      current = false
      unsubscribe()
    }
  }, [])

  return maximized
}

/** Nothing on macOS, which draws its own buttons. */
export function WindowControls() {
  return isMac ? null : <WindowButtons />
}

function WindowButtons() {
  const maximized = useWindowMaximized()
  const controls = [
    { label: tr('Minimize'), icon: Minus, run: () => planeto.window.minimize() },
    {
      label: maximized ? tr('Restore') : tr('Maximize'),
      icon: maximized ? Copy : Square,
      run: () => planeto.window.toggleMaximize(),
    },
    { label: tr('Close'), icon: X, run: () => planeto.window.close(), danger: true },
  ]

  return (
    <div className="app-no-drag flex h-full">
      {controls.map(({ label, icon: Icon, run, danger }) => (
        <button
          key={label}
          type="button"
          aria-label={tr('{0} window', label)}
          title={isDesktop ? label : tr('{0}: only available in the desktop app', label)}
          disabled={!isDesktop}
          onClick={() => void run()}
          className={cx(
            'w-window-control focus-visible:shadow-focus-inset disabled:opacity-disabled flex h-full items-center justify-center outline-none',
            danger
              ? 'enabled:hover:bg-window-close enabled:hover:text-white'
              : 'enabled:hover:bg-hover',
          )}
        >
          <Icon aria-hidden="true" className="size-icon-sm" strokeWidth={1.75} />
        </button>
      ))}
    </div>
  )
}
