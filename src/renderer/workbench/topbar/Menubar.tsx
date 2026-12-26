import { Menu as MenuIcon } from 'lucide-react'
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent,
} from 'react'
import { cx } from '../../components/ui/cx'
import { useT, type TranslationKey } from '../../i18n'
import { MENUS, resolveMenu, type MenuItem } from '../commands/menus'
import { MenuPopup, type InitialFocus } from './MenuPopup'
import { useOutsideDismiss, useReturnFocus } from './useMenuFocus'
import { tr } from '../../i18n/tr'
import { isMac } from '../../platform'

/** Below this width the menus collapse into one button. */
const COMPACT_WIDTH = 1280

function subscribeToResize(onChange: () => void): () => void {
  window.addEventListener('resize', onChange)
  return () => window.removeEventListener('resize', onChange)
}

const compactItems = (t: (key: TranslationKey) => string): MenuItem[] =>
  MENUS.map((menu) => ({
    key: menu.label,
    label: t(`menu.${menu.label}` as TranslationKey),
    role: 'menuitem',
    reason: null,
    separated: false,
    children: resolveMenu(menu.entries),
  }))

interface OpenMenu {
  readonly index: number
  readonly items: readonly MenuItem[]
  readonly anchor: DOMRect
  readonly focus: InitialFocus
}

export function Menubar() {
  const t = useT()
  const compact = useSyncExternalStore(subscribeToResize, () => window.innerWidth < COMPACT_WIDTH)
  const barRef = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState<OpenMenu | null>(null)
  const [focused, setFocused] = useState(0)
  const { remember, restore } = useReturnFocus()

  const labels = compact
    ? [tr('Menu')]
    : MENUS.map((menu) => t(`menu.${menu.label}` as TranslationKey))
  const current = Math.min(focused, labels.length - 1)

  const buttons = () => [...(barRef.current?.querySelectorAll<HTMLElement>('button') ?? [])]

  const openMenu = (index: number, focus: InitialFocus) => {
    const button = buttons()[index]
    const menu = MENUS[index]
    if (!button || !menu) return
    // Mouse users have not focused the button yet; this also records where they were.
    button.focus()
    setFocused(index)
    setOpen({
      index,
      items: compact ? compactItems(t) : resolveMenu(menu.entries),
      anchor: button.getBoundingClientRect(),
      focus,
    })
  }

  const dismiss = useCallback(() => setOpen(null), [])
  useOutsideDismiss(open !== null, dismiss)

  const leave = () => {
    setOpen(null)
    restore()
  }

  const run = (item: MenuItem) => {
    leave()
    void item.run?.()
  }

  const step = (direction: -1 | 1) => {
    if (compact || !open) return
    openMenu((open.index + direction + labels.length) % labels.length, 'first')
  }

  // Alt pressed and released alone, or F10, moves to the menu bar. AltGr starts with Ctrl.
  useEffect(() => {
    let armed = false
    const inBar = () => barRef.current?.contains(document.activeElement) === true
    const enter = () => {
      if (document.querySelector('dialog[open]')) return
      if (inBar() || document.activeElement?.closest('[data-menu-layer]')) {
        setOpen(null)
        restore()
        return
      }
      barRef.current?.querySelector<HTMLElement>('button')?.focus()
      setFocused(0)
    }
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      const plain = !event.ctrlKey && !event.shiftKey && !event.metaKey
      // Option types characters on macOS.
      armed = !isMac && event.key === 'Alt' && plain && !event.repeat
      if (event.key !== 'F10' || !plain || event.altKey || event.defaultPrevented) return
      if (event.target instanceof Element && event.target.closest('.xterm')) return
      event.preventDefault()
      enter()
    }
    const onKeyUp = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Alt' || !armed) return
      armed = false
      event.preventDefault()
      enter()
    }
    const disarm = () => {
      armed = false
    }
    window.addEventListener('keydown', onKeyDown, true)
    window.addEventListener('keyup', onKeyUp, true)
    window.addEventListener('pointerdown', disarm, true)
    window.addEventListener('wheel', disarm, true)
    window.addEventListener('blur', disarm)
    return () => {
      window.removeEventListener('keydown', onKeyDown, true)
      window.removeEventListener('keyup', onKeyUp, true)
      window.removeEventListener('pointerdown', disarm, true)
      window.removeEventListener('wheel', disarm, true)
      window.removeEventListener('blur', disarm)
    }
  }, [restore])

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const index = buttons().findIndex((button) => button === document.activeElement)
    if (index < 0) return
    const moves: Record<string, number> = {
      ArrowRight: (index + 1) % labels.length,
      ArrowLeft: (index - 1 + labels.length) % labels.length,
      Home: 0,
      End: labels.length - 1,
    }
    let next = moves[event.key]
    if (next === undefined && event.key.length === 1 && event.key !== ' ') {
      const letter = event.key.toLowerCase()
      next = labels
        .map((_, offset) => (index + 1 + offset) % labels.length)
        .find((at) => labels[at]?.toLowerCase().startsWith(letter))
    }
    if (next !== undefined) {
      if (open) openMenu(next, 'none')
      else buttons()[next]?.focus()
      setFocused(next)
    } else if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(event.key)) {
      openMenu(index, event.key === 'ArrowUp' ? 'last' : 'first')
    } else if (event.key === 'Escape') {
      leave()
    } else {
      return
    }
    event.preventDefault()
    event.stopPropagation()
  }

  return (
    <div
      ref={barRef}
      role="menubar"
      aria-label={tr('Application Menu')}
      data-menu-root
      onFocus={remember}
      onKeyDown={handleKeyDown}
      className="app-no-drag flex h-full shrink-0 items-center"
    >
      {labels.map((label, index) => (
        <button
          key={label}
          type="button"
          role="menuitem"
          aria-haspopup="menu"
          aria-expanded={open?.index === index}
          aria-label={compact ? tr('Menu') : undefined}
          tabIndex={index === current ? 0 : -1}
          onClick={() => (open?.index === index ? leave() : openMenu(index, 'first'))}
          onPointerEnter={() => {
            if (open && open.index !== index) openMenu(index, 'none')
          }}
          className={cx(
            'h-control text-label hover:bg-hover hover:text-fg focus-visible:shadow-focus-inset flex items-center rounded-sm px-2 outline-none',
            open?.index === index ? 'bg-selected text-fg' : 'text-fg-secondary',
          )}
        >
          {compact ? <MenuIcon aria-hidden="true" className="size-icon-md" /> : label}
        </button>
      ))}
      {open && (
        <MenuPopup
          key={open.index}
          label={labels[open.index] ?? tr('Menu')}
          items={open.items}
          anchor={open.anchor}
          placement="below"
          initialFocus={open.focus}
          onClose={leave}
          onDismiss={leave}
          onRun={run}
          onStep={step}
        />
      )}
    </div>
  )
}
