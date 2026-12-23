// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { createElement, useState } from 'react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { fpsChartPoints } from '../../../src/renderer/features/preview/fps'
import { HudControls } from '../../../src/renderer/features/preview/HudControls'
import { FPS_HISTORY_LIMIT, usePreviewStore } from '../../../src/renderer/state/previewStore'
import { DEFAULT_TWEAKS } from '../../../src/shared/types'

const store = () => usePreviewStore.getState()

function running(): string {
  const { instanceId } = store()
  store().reportState(instanceId, 'running')
  return instanceId
}

function Hud() {
  const [open, setOpen] = useState(true)
  return createElement(HudControls, { open, onOpenChange: setOpen })
}

beforeEach(() => {
  store().setPaused(false)
  store().resetTweaks()
  store().reload()
})
afterEach(cleanup)

describe('FPS history', () => {
  it('keeps at most the limit of measured samples', () => {
    const id = running()
    for (let fps = 1; fps <= FPS_HISTORY_LIMIT + 5; fps += 1) store().reportFps(id, fps)
    expect(store().fpsHistory).toHaveLength(FPS_HISTORY_LIMIT)
    expect(store().fpsHistory[0]).toBe(6)
  })

  it('adds nothing while paused or when a sample goes stale', () => {
    const id = running()
    store().reportFps(id, 60)
    store().reportFps(id, null)
    store().setPaused(true)
    store().reportFps(id, 60)
    expect(store().fpsHistory).toEqual([60])
  })

  it('is cleared by a reload and ignores the old instance', () => {
    const id = running()
    store().reportFps(id, 60)
    store().reload()
    store().reportFps(id, 60)
    expect(store().fpsHistory).toEqual([])
  })

  it('places the newest sample at the right edge of the chart', () => {
    expect(fpsChartPoints([0, 75], 60, 32)).toBe('58,32 59,0')
    expect(fpsChartPoints([], 60, 32)).toBe('')
  })
})

describe('HUD controls', () => {
  const button = (name: string) => screen.getByRole('button', { name })

  it('pauses, changes the speed and resets', () => {
    render(createElement(Hud))
    fireEvent.click(button('Pause preview'))
    expect(store().paused).toBe(true)
    expect(button('Resume preview')).toBeTruthy()

    expect(button('Reset tweaks').getAttribute('aria-disabled')).toBe('true')
    fireEvent.click(button('Increase speed'))
    expect(store().tweaks.speed).toBe(1.25)
    fireEvent.click(button('Decrease speed'))
    fireEvent.click(button('Decrease speed'))
    expect(store().tweaks.speed).toBe(0.75)
    fireEvent.click(button('Reset tweaks'))
    expect(store().tweaks).toEqual(DEFAULT_TWEAKS)
  })

  it('collapses to one button that keeps the focus', () => {
    render(createElement(Hud))
    const toggle = button('Hide HUD controls')
    toggle.focus()
    fireEvent.click(toggle)
    expect(screen.getAllByRole('button')).toEqual([button('Show HUD controls')])
    expect(document.activeElement).toBe(button('Show HUD controls'))
  })
})
