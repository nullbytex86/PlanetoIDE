import { TASKS_INVOKE, type PlanetoTasksApi } from '@shared/tasks'
import { invoke } from './bridge'

export const tasksApi: PlanetoTasksApi = {
  load: () => invoke(TASKS_INVOKE.load),
  save: (snapshot) => invoke(TASKS_INVOKE.save, snapshot),
}
