/** Worker thread entry: one per search or listing. A failure ends the thread, which main reports. */
import { parentPort, workerData } from 'node:worker_threads'
import { listWorkspaceFiles, runSearch, type ListJob, type SearchJob } from './run'

const port = parentPort
if (port !== null) {
  // Only `./index` starts this thread, with one of these two jobs.
  const job = workerData as SearchJob | ListJob
  if ('query' in job) void runSearch(job, (message) => port.postMessage(message))
  else void listWorkspaceFiles(job.guard).then((list) => port.postMessage(list))
}
