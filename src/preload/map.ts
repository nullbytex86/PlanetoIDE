import { MAP_INVOKE, type PlanetoMapApi } from '@shared/map'
import { invoke } from './bridge'

export const mapApi: PlanetoMapApi = {
  scan: (workspaceId) => invoke(MAP_INVOKE.scan, workspaceId),
}
