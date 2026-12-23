/**
 * Typed IPC for the preload modules, and only for them: nothing here is exposed to the page.
 */
import { ipcRenderer, type IpcRendererEvent } from 'electron'
import type { IpcEventMap, IpcInvokeMap, ToolEventMap, ToolInvokeMap } from '@shared/ipc-channels'
import type { OperationResult, Unsubscribe } from '@shared/types'

interface InvokeMap extends IpcInvokeMap, ToolInvokeMap {}
interface EventMap extends IpcEventMap, ToolEventMap {}

type Failure = Extract<OperationResult, { ok: false }>

/** Follows the language the page reports, for the one text made here. */
let isPolish = false

export async function invoke<C extends keyof InvokeMap>(
  channel: C,
  ...args: InvokeMap[C]['args']
): Promise<InvokeMap[C]['result'] | Failure> {
  if (channel === 'app:set-language') isPolish = args[0] === 'pl'
  try {
    return await ipcRenderer.invoke(channel, ...args)
  } catch {
    const message = isPolish ? 'Operacja się nie powiodła.' : 'The operation failed.'
    return { ok: false, error: { code: 'INTERNAL', message } }
  }
}

/** The listener receives only the validated payload, never the Electron event. */
export function subscribe<C extends keyof EventMap>(
  channel: C,
  isPayload: (value: unknown) => value is EventMap[C]['args'][0],
  listener: (payload: EventMap[C]['args'][0]) => void,
): Unsubscribe {
  const forward = (_event: IpcRendererEvent, payload: unknown): void => {
    if (isPayload(payload)) listener(payload)
  }
  ipcRenderer.on(channel, forward)
  return () => {
    ipcRenderer.removeListener(channel, forward)
  }
}
