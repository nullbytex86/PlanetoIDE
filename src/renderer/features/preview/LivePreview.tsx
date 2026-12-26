/**
 * The page of the open folder beside the editor. The frame is sandboxed with an opaque origin, and
 * it reloads after the files of the folder change on disk (which includes saving in the editor).
 */
import { buildPreviewUrl, isPreviewablePage } from '@shared/preview-protocol'
import { ExternalLink, FileCode, Maximize2, MonitorPlay, RotateCw, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { IconButton } from '../../components/ui/IconButton'
import { isDesktop, planeto } from '../../services/planeto'
import { useLayoutStore } from '../../state/layoutStore'
import { useMobileStore } from '../../state/mobileStore'
import { useXcodeStore } from '../../state/xcodeStore'
import { MobilePanel } from '../mobile/MobilePanel'
import { XcodePanel } from '../xcode/XcodePanel'
import { usePreviewStore } from '../../state/previewStore'
import { useWorkspaceStore } from '../../state/workspaceStore'
import { tr } from '../../i18n/tr'
import { openPageExternally, previewPageFor } from './pages'

/** One save often touches several files; they end in a single reload. */
const RELOAD_DELAY_MS = 200

function useReloadOnChange(running: boolean): void {
  useEffect(() => {
    if (!running) return
    let timer: number | undefined
    const unsubscribe = planeto.workspace.onChange(() => {
      window.clearTimeout(timer)
      timer = window.setTimeout(() => usePreviewStore.getState().reload(), RELOAD_DELAY_MS)
    })
    return () => {
      window.clearTimeout(timer)
      unsubscribe()
    }
  }, [running])
}

export function LivePreview() {
  const project = useWorkspaceStore((state) => state.project)
  const activePath = useWorkspaceStore((state) => state.activeDocumentPath)
  const startedFor = usePreviewStore((state) => state.workspaceId)
  const page = usePreviewStore((state) => state.page)
  const revision = usePreviewStore((state) => state.revision)
  const [error, setError] = useState<string | null>(null)

  const workspaceId = isDesktop && project?.source === 'live' ? project.id : null
  const running = workspaceId !== null && startedFor === workspaceId && page !== null
  useReloadOnChange(running)
  const isMobile = useMobileStore((state) => state.platforms.length > 0) && workspaceId !== null
  const isXcode = useXcodeStore((state) => state.project !== null) && workspaceId !== null

  const show = async (path: string) => {
    if (workspaceId === null) return
    setError(null)
    const result = await planeto.preview.start(workspaceId, path)
    if (result.ok) usePreviewStore.getState().show(workspaceId, path)
    else if (result.error.code !== 'CANCELLED') setError(tr(result.error.message))
  }

  const openExternally = async (path: string) => {
    setError(null)
    const result = await openPageExternally(workspaceId, path)
    if (!result.ok) setError(tr(result.error.message))
  }

  const candidate = previewPageFor(activePath)
  const otherPage =
    running && activePath !== null && activePath !== page && isPreviewablePage(activePath)
      ? activePath
      : null

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="border-line bg-sidebar h-control-lg flex shrink-0 items-center gap-1 border-b pr-1 pl-3">
        <h2 className="text-label text-fg font-semibold whitespace-nowrap">{tr('Live Preview')}</h2>
        <span className="text-label text-fg-muted min-w-0 flex-1 truncate pl-2" title={page ?? ''}>
          {running ? page : ''}
        </span>
        {running && (
          <>
            {otherPage !== null && (
              <IconButton
                label={tr('Preview Current File')}
                icon={FileCode}
                onClick={() => void show(otherPage)}
              />
            )}
            <IconButton
              label={tr('Reload Preview')}
              icon={RotateCw}
              onClick={() => usePreviewStore.getState().reload()}
            />
            <IconButton
              label={tr('Open Page in Browser')}
              icon={ExternalLink}
              onClick={() => void openExternally(page)}
            />
          </>
        )}
        <IconButton
          label={tr('Maximize Preview')}
          icon={Maximize2}
          onClick={() => useLayoutStore.getState().toggleMaximized('preview')}
        />
        <IconButton
          label={tr('Close Preview')}
          icon={X}
          onClick={() => useLayoutStore.getState().hidePanel('preview')}
        />
      </div>

      {error !== null && (
        <p role="alert" className="text-label text-warning border-line border-b px-3 py-1.5">
          {error}
        </p>
      )}

      {isMobile && !running ? (
        <MobilePanel workspaceId={workspaceId} />
      ) : isXcode && !running ? (
        <XcodePanel workspaceId={workspaceId} />
      ) : running ? (
        // White is the default background of a web page; pages that set none expect it.
        <iframe
          key={revision}
          title={tr('Preview of {0}', page)}
          src={buildPreviewUrl(page, revision)}
          sandbox="allow-scripts"
          referrerPolicy="no-referrer"
          className="min-h-0 w-full flex-1 border-0 bg-white"
        />
      ) : (
        <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 overflow-auto p-4 text-center">
          <MonitorPlay aria-hidden="true" className="text-fg-muted size-8" strokeWidth={1.5} />
          {workspaceId === null ? (
            <p className="text-body text-fg-secondary">
              {tr('Open a folder to preview its pages.')}
            </p>
          ) : (
            <>
              <p className="text-body text-fg-secondary max-w-xs break-all">
                {tr('Page: {0}', candidate)}
              </p>
              <button
                type="button"
                onClick={() => void show(candidate)}
                className="bg-accent-purple text-on-accent text-body h-control-lg focus-visible:shadow-focus rounded-sm px-4 font-medium outline-none"
              >
                {tr('Start Preview')}
              </button>
            </>
          )}
        </div>
      )}
    </div>
  )
}
