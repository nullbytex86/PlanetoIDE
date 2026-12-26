import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useMobileStore } from './mobileStore'
import { useTerminalStore } from './terminalStore'

const tab = { id: 's1', exitCode: null } as ReturnType<
  typeof useTerminalStore.getState
>['tabs'][number]

beforeEach(() => {
  useTerminalStore.setState({ tabs: [tab] })
  useMobileStore.setState({ previewFor: 'w1', serverSession: 's1' })
})

describe('phone preview server', () => {
  it('closes its terminal when the preview is stopped', () => {
    const closeSession = vi.fn()
    useTerminalStore.setState({ closeSession })
    useMobileStore.getState().stopPreview()
    expect(closeSession).toHaveBeenCalledWith('s1')
    expect(useMobileStore.getState().previewFor).toBeNull()
  })

  it('ends the preview when its terminal is closed', () => {
    useTerminalStore.setState({ tabs: [] })
    expect(useMobileStore.getState().previewFor).toBeNull()
  })

  it('ends the preview when its shell exits', () => {
    useTerminalStore.setState({ tabs: [{ ...tab, exitCode: 1 }] })
    expect(useMobileStore.getState().serverSession).toBeNull()
  })
})
