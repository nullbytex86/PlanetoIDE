// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { AccountPanel } from '@/features/account/AccountPanel'
import { useAccountStore } from '@/state/accountStore'
import { ActivityBar } from '@/workbench/ActivityBar'

const AVATAR_DATA_URL = 'data:image/png;base64,iVBORw0KGgo='

afterEach(() => {
  cleanup()
  useAccountStore.setState({
    state: {
      account: null,
      owner: false,
      project: null,
      job: null,
      restarting: false,
      published: null,
      error: null,
    },
    actionError: null,
  })
})

describe('GitHub account avatar and panel', () => {
  it('renders the GitHub avatar in the bottom-left ActivityBar button while keeping its accessible name', () => {
    useAccountStore.setState({
      state: {
        account: { login: 'octocat', name: 'The Octocat', avatarUrl: AVATAR_DATA_URL },
        owner: false,
        project: null,
        job: null,
        restarting: false,
        published: null,
        error: null,
      },
    })

    render(<ActivityBar />)

    const button = screen.getByRole('button', { name: 'Account' })
    const img = button.querySelector('img')
    expect(img).not.toBeNull()
    expect(img?.getAttribute('src')).toBe(AVATAR_DATA_URL)
  })

  it('falls back to initials in ActivityBar when signed in without an avatar image', () => {
    useAccountStore.setState({
      state: {
        account: { login: 'octocat', name: 'The Octocat', avatarUrl: null },
        owner: false,
        project: null,
        job: null,
        restarting: false,
        published: null,
        error: null,
      },
    })

    render(<ActivityBar />)

    const button = screen.getByRole('button', { name: 'Account' })
    expect(button.querySelector('img')).toBeNull()
    expect(button.textContent).toContain('TO')
  })

  it('shows the signed-in GitHub profile card and avatar in AccountPanel', () => {
    useAccountStore.setState({
      state: {
        account: { login: 'octocat', name: 'The Octocat', avatarUrl: AVATAR_DATA_URL },
        owner: true,
        project: { version: '0.2.3' },
        job: null,
        restarting: false,
        published: null,
        error: null,
      },
    })

    const { container } = render(<AccountPanel />)

    expect(screen.getByText('The Octocat')).toBeTruthy()
    expect(screen.getByText('@octocat')).toBeTruthy()
    expect(screen.getByText('PlanetoIDE owner')).toBeTruthy()
    expect(container.querySelector('img')?.getAttribute('src')).toBe(AVATAR_DATA_URL)
  })
})
