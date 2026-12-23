/** Remembers where the focus was before a menu took it, and dismisses menus from outside. */
import { useCallback, useEffect, useRef, type FocusEvent } from 'react'

const inMenu = (node: EventTarget | null): boolean =>
  node instanceof Element && node.closest('[data-menu-root], [data-menu-layer]') !== null

export function useReturnFocus() {
  const previous = useRef<HTMLElement | null>(null)

  const remember = useCallback((event: FocusEvent) => {
    if (inMenu(event.relatedTarget)) return
    previous.current = event.relatedTarget instanceof HTMLElement ? event.relatedTarget : null
  }, [])

  /** Synchronous: a command that follows has to act where the focus was. */
  const restore = useCallback(() => {
    const target = previous.current
    if (target?.isConnected) target.focus()
    else if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
  }, [])

  return { remember, restore }
}

/** A click elsewhere, a resize or leaving the window closes the menu; focus is left alone. */
export function useOutsideDismiss(active: boolean, dismiss: () => void): void {
  useEffect(() => {
    if (!active) return
    const onPointerDown = (event: PointerEvent) => {
      if (!inMenu(event.target)) dismiss()
    }
    window.addEventListener('pointerdown', onPointerDown, true)
    window.addEventListener('resize', dismiss)
    window.addEventListener('blur', dismiss)
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true)
      window.removeEventListener('resize', dismiss)
      window.removeEventListener('blur', dismiss)
    }
  }, [active, dismiss])
}
