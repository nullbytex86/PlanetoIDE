/**
 * The preview panel of an Xcode project: builds the app and shows the screen of the simulator. The
 * picture cannot be touched, so the window of the simulator is one click away.
 */
import type { XcodeAppearance, XcodePhase, XcodeProblem } from '@shared/xcode'
import {
  AppWindow,
  CircleX,
  Hammer,
  LoaderCircle,
  Moon,
  Play,
  Smartphone,
  Square,
  Sun,
  TriangleAlert,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { IconButton } from '../../components/ui/IconButton'
import { tr } from '../../i18n/tr'
import { planeto } from '../../services/planeto'
import { useWorkspaceStore } from '../../state/workspaceStore'
import { isXcodeBusy, useXcodeStore } from '../../state/xcodeStore'

const PHASES: Readonly<Record<XcodePhase, string>> = {
  idle: 'Not running',
  preparing: 'Reading the project...',
  building: 'Building the app...',
  starting: 'Starting the simulator...',
  running: 'The app is running',
  failed: 'The app could not be run',
}

const SELECT =
  'border-line h-control text-label bg-sidebar focus-visible:shadow-focus min-w-0 rounded-sm border px-1 outline-none'
const PRIMARY =
  'bg-accent-purple text-on-accent h-control text-label focus-visible:shadow-focus flex items-center gap-1.5 rounded-sm px-3 font-medium outline-none disabled:opacity-50'

/** The next picture is asked for after the last one came, so a slow Mac is not flooded. */
const PICTURE_PAUSE_MS = 250
const RETRY_PAUSE_MS = 1500

function useScreen(workspaceId: string, active: boolean): string | null {
  const [picture, setPicture] = useState<string | null>(null)
  useEffect(() => {
    if (!active) return
    let stopped = false
    let timer: number | undefined
    const next = async () => {
      const result = document.hidden ? null : await planeto.xcode?.screen(workspaceId)
      if (stopped) return
      if (result?.ok) setPicture(result.value)
      timer = window.setTimeout(() => void next(), result?.ok ? PICTURE_PAUSE_MS : RETRY_PAUSE_MS)
    }
    void next()
    return () => {
      stopped = true
      window.clearTimeout(timer)
      setPicture(null)
    }
  }, [workspaceId, active])
  return active ? picture : null
}

function Problem({ problem }: { readonly problem: XcodeProblem }) {
  const { path, line, column, severity, message } = problem
  const Icon = severity === 'error' ? CircleX : TriangleAlert
  const content = (
    <>
      <Icon
        aria-label={tr(severity === 'error' ? 'Error' : 'Warning')}
        className={`mt-0.5 size-3.5 shrink-0 ${severity === 'error' ? 'text-error' : 'text-warning'}`}
      />
      <span className="min-w-0 break-words">
        {message}
        {path !== null && (
          <span className="text-fg-muted block break-all">
            {path}:{line}
          </span>
        )}
      </span>
    </>
  )
  const className = 'text-label flex w-full gap-2 rounded-sm px-2 py-1 text-left'
  if (path === null) return <div className={className}>{content}</div>
  const position = { line, column }
  return (
    <button
      type="button"
      className={`${className} hover:bg-hover focus-visible:shadow-focus outline-none`}
      onClick={() =>
        void useWorkspaceStore.getState().revealRange(path, { start: position, end: position })
      }
    >
      {content}
    </button>
  )
}

export function XcodePanel({ workspaceId }: { readonly workspaceId: string }) {
  const project = useXcodeStore((store) => store.project)
  const state = useXcodeStore((store) => store.state)
  const simulator = useXcodeStore((store) => store.simulator)
  const scheme = useXcodeStore((store) => store.scheme)
  const rebuildOnSave = useXcodeStore((store) => store.rebuildOnSave)
  const hasScreen = useXcodeStore((store) => store.hasScreen)
  const error = useXcodeStore((store) => store.error)
  const { run, stop, detect, chooseScheme, chooseSimulator, setRebuildOnSave, report } =
    useXcodeStore.getState()
  const [appearance, setAppearance] = useState<XcodeAppearance>('light')
  const picture = useScreen(workspaceId, hasScreen)

  const api = planeto.xcode
  if (project === null || api === undefined) return null
  const phase = state?.phase ?? 'idle'
  const busy = isXcodeBusy(state)
  const problems = state?.problems ?? []
  const schemes = state?.schemes ?? []
  const shownError = error ?? state?.error ?? null

  const attempt = async (action: ReturnType<typeof api.openInXcode>): Promise<boolean> => {
    const result = await action
    report(result.ok ? null : result.error.message)
    return result.ok
  }
  const toggleAppearance = async () => {
    const next = appearance === 'light' ? 'dark' : 'light'
    if (await attempt(api.setAppearance(workspaceId, next))) setAppearance(next)
  }

  if (project.xcode === null || project.simulators.length === 0) {
    return (
      <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 p-4 text-center">
        <Hammer aria-hidden className="text-fg-muted size-8" strokeWidth={1.5} />
        <p className="text-body text-fg-secondary max-w-xs">
          {project.xcode === null
            ? tr('Xcode was not found. Install it from the App Store and start it once.')
            : tr('Xcode has no iPhone simulator. Add one in Xcode > Settings > Components.')}
        </p>
        <button type="button" className={PRIMARY} onClick={() => void detect()}>
          {tr('Check Again')}
        </button>
      </div>
    )
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="border-line flex shrink-0 flex-wrap items-center gap-2 border-b px-2 py-1.5">
        <select
          aria-label={tr('Simulator')}
          className={SELECT}
          value={simulator ?? ''}
          disabled={busy}
          onChange={(event) => chooseSimulator(event.target.value)}
        >
          {project.simulators.map(({ udid, name, runtime }) => (
            <option key={udid} value={udid}>
              {name} ({runtime})
            </option>
          ))}
        </select>
        {schemes.length > 1 && (
          <select
            aria-label={tr('Scheme')}
            className={SELECT}
            value={scheme ?? state?.scheme ?? ''}
            disabled={busy}
            onChange={(event) => chooseScheme(event.target.value)}
          >
            {schemes.map((name) => (
              <option key={name}>{name}</option>
            ))}
          </select>
        )}
        <button type="button" className={PRIMARY} disabled={busy} onClick={() => void run()}>
          <Play aria-hidden className="size-3.5" />
          {tr('Build and Run')}
        </button>
        <span className="ml-auto flex items-center">
          {phase !== 'idle' && (
            <IconButton label={tr('Stop the App')} icon={Square} onClick={() => void stop()} />
          )}
          {hasScreen && (
            <>
              <IconButton
                label={tr(appearance === 'light' ? 'Dark Appearance' : 'Light Appearance')}
                icon={appearance === 'light' ? Moon : Sun}
                onClick={() => void toggleAppearance()}
              />
              <IconButton
                label={tr('Open Simulator Window')}
                icon={AppWindow}
                onClick={() => void attempt(api.openSimulator(workspaceId))}
              />
            </>
          )}
          <IconButton
            label={tr('Open in Xcode')}
            icon={Hammer}
            onClick={() => void attempt(api.openInXcode(workspaceId))}
          />
        </span>
      </div>

      <div className="border-line text-label flex shrink-0 items-center gap-2 border-b px-3 py-1">
        {busy && <LoaderCircle aria-hidden className="size-3.5 shrink-0 animate-spin" />}
        <span role="status" className="text-fg-secondary min-w-0 flex-1 truncate">
          {tr(PHASES[phase])}
        </span>
        <label className="flex items-center gap-1.5 whitespace-nowrap">
          <input
            type="checkbox"
            checked={rebuildOnSave}
            onChange={(event) => setRebuildOnSave(event.target.checked)}
          />
          {tr('Rebuild on save')}
        </label>
      </div>

      {shownError !== null && (
        <p role="alert" className="text-label text-warning border-line border-b px-3 py-1.5">
          {shownError}
        </p>
      )}
      {problems.length > 0 && (
        <div className="border-line max-h-[40%] shrink-0 overflow-auto border-b p-1">
          {problems.map((problem) => (
            <Problem key={JSON.stringify(problem)} problem={problem} />
          ))}
        </div>
      )}

      <div className="flex min-h-0 flex-1 items-center justify-center p-4">
        {picture !== null ? (
          <img
            src={picture}
            alt={tr('Screen of the simulator')}
            className="max-h-full max-w-full rounded-[2rem] border-8 border-[#111] object-contain"
          />
        ) : (
          <div className="flex flex-col items-center gap-3 text-center">
            <Smartphone aria-hidden className="text-fg-muted size-8" strokeWidth={1.5} />
            <p className="text-body text-fg-secondary max-w-xs">
              {tr('Build the app to see it here. The first build can take a few minutes.')}
            </p>
            <p className="text-label text-fg-muted break-all">
              {project.container} · Xcode {project.xcode}
            </p>
          </div>
        )}
      </div>
    </div>
  )
}
