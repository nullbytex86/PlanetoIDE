/** Project search (PHASE 4): one worker thread per search. Owner: desktop-engineer. */
import type { SearchEventMap, SearchInvokeMap } from '@shared/search'
import type { ToolContext, ToolDomain } from '../core/tool-domain'
import { createSearchController, type StartFileListing, type StartSearchWorker } from './domain'
import createWorker from './worker?nodeWorker'

function start<T>(job: object, onMessage: (message: T) => void, onStopped: () => void) {
  const worker = createWorker({ workerData: job })
  worker.on('message', onMessage)
  // Without an `error` listener a failing worker would take down main.
  worker.on('error', onStopped)
  worker.on('exit', onStopped)
  return () => void worker.terminate()
}

const startWorker: StartSearchWorker = (job, onMessage, onStopped) =>
  start(job, onMessage, onStopped)

const startListing: StartFileListing = (job, onList, onStopped) => start(job, onList, onStopped)

export const createSearchDomain = (
  context: ToolContext<SearchEventMap>,
): ToolDomain<SearchInvokeMap> => createSearchController(context, startWorker, startListing)
