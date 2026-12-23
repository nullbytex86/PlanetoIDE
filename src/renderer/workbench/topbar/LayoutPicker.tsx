import { ChevronDown, LayoutDashboard } from 'lucide-react'
import { useCallback, useRef, useState } from 'react'
import { useT } from '../../i18n'
import { isSavedCustomLayout, layoutModeOf } from '../../layout/modes'
import { useLayoutStore } from '../../state/layoutStore'
import { LAYOUT_ENTRIES, resolveMenu, type MenuItem } from '../commands/menus'
import { MenuPopup, type InitialFocus } from './MenuPopup'
import { useOutsideDismiss, useReturnFocus } from './useMenuFocus'
import { tr } from '../../i18n/tr'

const ENTRIES = [...LAYOUT_ENTRIES.slice(0, 3), 'view.zen', ...LAYOUT_ENTRIES.slice(3)]

export function LayoutPicker() {
  const t = useT()
  const layout = useLayoutStore((state) => state.layout)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState<{
    readonly items: readonly MenuItem[]
    readonly anchor: DOMRect
    readonly focus: InitialFocus
  } | null>(null)
  const { remember, restore } = useReturnFocus()

  const mode = layoutModeOf(layout)
  const label =
    mode !== 'custom'
      ? t(`layout.${mode}`)
      : isSavedCustomLayout(layout)
        ? t('layout.custom')
        : t('layout.customUnsaved')

  const show = (focus: InitialFocus) => {
    const button = buttonRef.current
    if (!button) return
    button.focus()
    setOpen({ items: resolveMenu(ENTRIES), anchor: button.getBoundingClientRect(), focus })
  }
  const dismiss = useCallback(() => setOpen(null), [])
  useOutsideDismiss(open !== null, dismiss)
  const leave = () => {
    setOpen(null)
    restore()
  }

  return (
    <div data-menu-root onFocus={remember} className="app-no-drag flex shrink-0">
      <button
        ref={buttonRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open !== null}
        aria-label={tr('Layout mode: {0}', label)}
        title={tr('Layout mode: {0}', label)}
        onClick={() => (open ? leave() : show('first'))}
        onKeyDown={(event) => {
          if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
          event.preventDefault()
          show(event.key === 'ArrowUp' ? 'last' : 'first')
        }}
        className="h-control border-line text-label text-fg-secondary hover:bg-hover hover:text-fg focus-visible:shadow-focus-inset flex items-center gap-1.5 rounded-sm border px-2 outline-none"
      >
        <LayoutDashboard aria-hidden="true" className="size-icon-sm shrink-0" strokeWidth={1.75} />
        <span className="max-w-32 truncate max-[1440px]:hidden">{label}</span>
        <ChevronDown aria-hidden="true" className="size-icon-sm shrink-0" />
      </button>
      {open && (
        <MenuPopup
          label={tr('Layout Mode')}
          items={open.items}
          anchor={open.anchor}
          placement="below"
          initialFocus={open.focus}
          onClose={leave}
          onDismiss={leave}
          onRun={(item) => {
            leave()
            void item.run?.()
          }}
        />
      )}
    </div>
  )
}
