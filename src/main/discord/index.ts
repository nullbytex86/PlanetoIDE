/** Discord Rich Presence domain: validation, repository lookup and the IPC client. */
import {
  DISCORD_ACTIVITIES,
  DISCORD_EVENT,
  DISCORD_INVOKE,
  DISCORD_INVOKE_ALLOWLIST,
  DISCORD_LANGUAGES,
  DISCORD_TEXT_LIMIT,
  type DiscordEventMap,
  type DiscordInvokeMap,
  type DiscordPresence,
} from '@shared/discord'
import { success } from '../core/ipc-guard'
import type { ToolContext, ToolDomain } from '../core/tool-domain'
import { buildActivity } from './activity'
import { createDiscordClient, type DiscordClient, type DiscordClientOptions } from './client'
import { publicRepositoryUrl } from './repository'

/** Public identifier of the "PlanetoIDE" application in the Discord Developer Portal. */
export const DISCORD_APPLICATION_ID = '1585016911857721437'

/** A repository can become public or private, or get a remote, while the folder is open. */
const REPOSITORY_TTL_MS = 10 * 60_000

const KEYS = [
  'workspaceId',
  'project',
  'file',
  'language',
  'activity',
  'aiModel',
  'showElapsed',
  'showRepository',
]

const isText = (value: unknown): boolean =>
  value === null ||
  (typeof value === 'string' && value.length > 0 && value.length <= DISCORD_TEXT_LIMIT)

export function isPresence(value: unknown): value is DiscordPresence {
  if (typeof value !== 'object' || value === null) return false
  const v = value as Record<string, unknown>
  const { language, activity } = v
  return (
    Object.keys(v).length === KEYS.length &&
    KEYS.every((key) => Object.hasOwn(v, key)) &&
    isText(v['workspaceId']) &&
    isText(v['project']) &&
    isText(v['file']) &&
    isText(v['aiModel']) &&
    (language === null ||
      (typeof language === 'string' && Object.hasOwn(DISCORD_LANGUAGES, language))) &&
    (activity === null || DISCORD_ACTIVITIES.some((kind) => kind === activity)) &&
    typeof v['showElapsed'] === 'boolean' &&
    typeof v['showRepository'] === 'boolean'
  )
}

const isEmpty = (args: readonly unknown[]): args is [] => args.length === 0

const isUpdate = (args: readonly unknown[]): args is [DiscordPresence | null] =>
  args.length === 1 && (args[0] === null || isPresence(args[0]))

export interface DiscordDomainOptions {
  readonly createClient?: (options: DiscordClientOptions) => DiscordClient
  readonly findRepository?: (root: string) => Promise<string | null>
}

export interface DiscordDomain extends ToolDomain<DiscordInvokeMap> {
  /** Clears the status before the application exits. */
  dispose(): Promise<void>
}

export function createDiscordDomain(
  context: Pick<ToolContext<DiscordEventMap>, 'getWorkspace' | 'emit'>,
  {
    createClient = createDiscordClient,
    findRepository = publicRepositoryUrl,
  }: DiscordDomainOptions = {},
): DiscordDomain {
  const startedAt = Date.now()
  let presence: DiscordPresence | null = null
  let repository: { root: string; url: string | null; checkedAt: number } | null = null
  let lookingUp: string | null = null

  const client = createClient({
    applicationId: DISCORD_APPLICATION_ID,
    onStatus: (status) => context.emit(DISCORD_EVENT.statusChanged, status),
  })

  const repositoryUrl = (): string | null => {
    if (!presence?.showRepository || presence.workspaceId === null) return null
    const root = context.getWorkspace(presence.workspaceId)?.root
    if (root === undefined) return null
    const known = repository?.root === root ? repository : null
    if ((!known || Date.now() - known.checkedAt > REPOSITORY_TTL_MS) && lookingUp !== root) {
      lookingUp = root
      void findRepository(root)
        .catch(() => null)
        .then((url) => {
          if (lookingUp !== root) return
          lookingUp = null
          repository = { root, url, checkedAt: Date.now() }
          publish()
        })
    }
    return known?.url ?? null
  }

  const publish = (): void => {
    client.setActivity(presence && buildActivity(presence, startedAt, repositoryUrl()))
  }

  return {
    allowlist: DISCORD_INVOKE_ALLOWLIST,
    validators: {
      [DISCORD_INVOKE.update]: isUpdate,
      [DISCORD_INVOKE.getStatus]: isEmpty,
    },
    handlers: {
      [DISCORD_INVOKE.update]: (next) => {
        presence = next
        publish()
        return success()
      },
      [DISCORD_INVOKE.getStatus]: () => success(client.getStatus()),
    },
    // The closed folder must not stay on Discord if the renderer is gone.
    onWorkspaceClosed: (workspaceId) => {
      repository = null
      lookingUp = null
      if (presence?.workspaceId !== workspaceId) return
      presence = { ...presence, workspaceId: null, project: null, file: null, language: null }
      publish()
    },
    dispose: () => client.dispose(),
  }
}
