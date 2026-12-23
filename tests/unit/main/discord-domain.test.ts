import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { DISCORD_INVOKE, type DiscordPresence } from '../../../src/shared/discord'
import type { ToolWorkspace } from '../../../src/main/core/tool-domain'
import { createDiscordDomain, isPresence } from '../../../src/main/discord'
import { buildActivity } from '../../../src/main/discord/activity'
import type { DiscordActivity } from '../../../src/main/discord/client'
import { originUrl, publicRepositoryUrl, webUrl } from '../../../src/main/discord/repository'

const PRESENCE: DiscordPresence = {
  workspaceId: 'ws',
  project: 'orbit',
  file: 'main.ts',
  language: 'typescript',
  activity: 'coding',
  aiModel: 'Claude Opus',
  showElapsed: true,
  showRepository: true,
}
const HIDDEN: DiscordPresence = {
  workspaceId: null,
  project: null,
  file: null,
  language: null,
  activity: null,
  aiModel: null,
  showElapsed: false,
  showRepository: false,
}
const REPOSITORY = 'https://github.com/planeto/orbit'

describe('Discord activity', () => {
  it('shows every field', () => {
    expect(buildActivity(PRESENCE, 1_700_000_000_999, REPOSITORY)).toEqual({
      type: 0,
      details: 'Editing main.ts',
      state: 'Project: orbit · AI: Claude Opus',
      timestamps: { start: 1_700_000_000 },
      assets: {
        large_image: 'planeto',
        large_text: 'PlanetoIDE',
        small_image: 'lang_typescript',
        small_text: 'TypeScript',
      },
      buttons: [{ label: 'View Repository', url: REPOSITORY }],
    })
  })

  it('leaves only the logo when everything is hidden', () => {
    expect(buildActivity(HIDDEN, 1, REPOSITORY)).toEqual({
      type: 0,
      assets: { large_image: 'planeto', large_text: 'PlanetoIDE' },
    })
  })

  it('keeps texts within the limits of Discord', () => {
    const { details } = buildActivity({ ...PRESENCE, file: 'x'.repeat(256) }, 1, null)
    expect(details).toHaveLength(128)
    const short = buildActivity({ ...HIDDEN, file: 'a' }, 1, null)
    expect(short.details).toHaveLength(2)
  })
})

describe('Discord repository', () => {
  it('reads only the origin remote', () => {
    const config = '[remote "fork"]\n\turl = a\n[remote "origin"]\n\turl = b\n[branch "main"]\n'
    expect(originUrl(config)).toBe('b')
    expect(originUrl('[core]\n\turl = a')).toBeNull()
  })

  it.each([
    ['git@github.com:planeto/orbit.git', REPOSITORY],
    ['https://user:secret@github.com/planeto/orbit.git', REPOSITORY],
    ['ssh://git@github.com:22/planeto/orbit', REPOSITORY],
    ['https://gitlab.com/a/b/c.git', 'https://gitlab.com/a/b/c'],
    ['https://git.internal.example/planeto/orbit.git', null],
    ['https://github.com/planeto', null],
    ['C:\\repos\\orbit', null],
    ['file:///repos/orbit', null],
  ])('maps %s', (remote, expected) => {
    expect(webUrl(remote)).toBe(expected)
  })

  it('returns the address only when the host answers 200 without credentials', async () => {
    const root = await mkdtemp(join(tmpdir(), 'planeto-discord-'))
    try {
      await mkdir(join(root, '.git'))
      await writeFile(
        join(root, '.git', 'config'),
        '[remote "origin"]\n\turl = git@github.com:planeto/orbit.git\n',
      )
      const answer = (status: number) => vi.fn(async () => new Response(null, { status }))
      const open = answer(200)
      expect(await publicRepositoryUrl(root, open)).toBe(REPOSITORY)
      expect(open).toHaveBeenCalledWith(
        REPOSITORY,
        expect.objectContaining({ credentials: 'omit', redirect: 'manual' }),
      )
      expect(await publicRepositoryUrl(root, answer(404))).toBeNull()
      expect(await publicRepositoryUrl(join(root, 'none'), open)).toBeNull()
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })
})

describe('Discord domain', () => {
  const setup = (url: string | null = REPOSITORY) => {
    const sent: (DiscordActivity | null)[] = []
    const dispose = vi.fn(async () => undefined)
    const findRepository = vi.fn(async () => url)
    const domain = createDiscordDomain(
      {
        emit: () => undefined,
        getWorkspace: (id) =>
          id === 'ws' ? ({ id, root: 'C:\\orbit' } as unknown as ToolWorkspace) : null,
      },
      {
        createClient: () => ({
          setActivity: (next) => void sent.push(next),
          getStatus: () => 'connected',
          dispose,
        }),
        findRepository,
      },
    )
    const update = domain.handlers[DISCORD_INVOKE.update]
    return { domain, sent, dispose, findRepository, update }
  }

  it('validates the presence', () => {
    expect(isPresence(PRESENCE)).toBe(true)
    expect(isPresence(HIDDEN)).toBe(true)
    expect(isPresence({ ...PRESENCE, language: 'toString' })).toBe(false)
    expect(isPresence({ ...PRESENCE, activity: 'sleeping' })).toBe(false)
    expect(isPresence({ ...PRESENCE, file: 'x'.repeat(257) })).toBe(false)
    expect(isPresence({ ...PRESENCE, url: 'https://evil.example' })).toBe(false)
    const validate = setup().domain.validators[DISCORD_INVOKE.update]
    expect(validate([null])).toBe(true)
    expect(validate([])).toBe(false)
    expect(validate([PRESENCE, 1])).toBe(false)
  })

  it('adds the button once the repository is known and looks it up once', async () => {
    const { sent, update, findRepository } = setup()
    await update(PRESENCE)
    expect(sent.at(-1)?.buttons).toBeUndefined()
    await vi.waitFor(() => expect(sent.at(-1)?.buttons?.[0]?.url).toBe(REPOSITORY))
    await update({ ...PRESENCE, file: 'other.ts' })
    expect(sent.at(-1)?.buttons).toHaveLength(1)
    expect(findRepository).toHaveBeenCalledTimes(1)
  })

  it('does not ask about the repository when the button is hidden', async () => {
    const { sent, update, findRepository } = setup()
    await update({ ...PRESENCE, showRepository: false })
    expect(findRepository).not.toHaveBeenCalled()
    expect(sent.at(-1)?.buttons).toBeUndefined()
  })

  it('clears the status, forgets a closed folder and disposes the client', async () => {
    const { domain, sent, update, dispose } = setup(null)
    await update(PRESENCE)
    domain.onWorkspaceClosed?.('ws')
    expect(sent.at(-1)?.state).toBe('AI: Claude Opus')
    await update(null)
    expect(sent.at(-1)).toBeNull()
    await domain.dispose()
    expect(dispose).toHaveBeenCalledOnce()
  })
})
