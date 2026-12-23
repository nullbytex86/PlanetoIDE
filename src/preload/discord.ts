import {
  DISCORD_EVENT,
  DISCORD_INVOKE,
  DISCORD_STATUSES,
  type DiscordStatus,
  type PlanetoDiscordApi,
} from '@shared/discord'
import { invoke, subscribe } from './bridge'

const isStatus = (value: unknown): value is DiscordStatus =>
  DISCORD_STATUSES.some((status) => status === value)

export const discordApi: PlanetoDiscordApi = {
  update: (presence) => invoke(DISCORD_INVOKE.update, presence),
  getStatus: () => invoke(DISCORD_INVOKE.getStatus),
  onStatusChanged: (listener) => subscribe(DISCORD_EVENT.statusChanged, isStatus, listener),
}
