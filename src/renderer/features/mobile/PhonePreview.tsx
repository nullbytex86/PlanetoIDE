/**
 * The app inside a drawn phone. It shows the web version served by Expo, which refreshes itself on
 * every save. The frame has its own origin, so it cannot reach the IDE.
 */
import { MOBILE_PREVIEW_ORIGIN, type MobilePlatform } from '@shared/mobile'
import { RotateCw, Square } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { IconButton } from '../../components/ui/IconButton'
import { tr } from '../../i18n/tr'
import { previewServerAnswers, useMobileStore } from '../../state/mobileStore'

/** Screen sizes in the points the app is laid out in; `border` is the body around the screen. */
const PHONES = {
  ios: { label: 'iPhone', width: 390, height: 844, radius: 56, border: 12 },
  android: { label: 'Android', width: 412, height: 915, radius: 36, border: 10 },
} as const

const STATUS_BAR = 44
const POLL_MS = 1000

/** Shrinks the phone so that all of it fits the space of the panel. */
function useFit(width: number, height: number) {
  const ref = useRef<HTMLDivElement>(null)
  const [scale, setScale] = useState(0.5)
  useEffect(() => {
    const box = ref.current
    if (box === null || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(([entry]) => {
      if (!entry) return
      const fit = Math.min(entry.contentRect.width / width, entry.contentRect.height / height, 1)
      if (fit > 0) setScale(fit)
    })
    observer.observe(box)
    return () => observer.disconnect()
  }, [width, height])
  return { ref, scale }
}

/** Asks until the server answers; the first start takes as long as the download of the packages. */
function useServerReady(waiting: boolean): boolean {
  const [ready, setReady] = useState(false)
  useEffect(() => {
    if (!waiting) return
    let stopped = false
    let timer: number | undefined
    const poll = async () => {
      const answers = await previewServerAnswers()
      if (stopped) return
      if (answers) setReady(true)
      else timer = window.setTimeout(() => void poll(), POLL_MS)
    }
    void poll()
    return () => {
      stopped = true
      window.clearTimeout(timer)
      setReady(false)
    }
  }, [waiting])
  return waiting && ready
}

export function PhonePreview({ workspaceId }: { readonly workspaceId: string }) {
  const platforms = useMobileStore((state) => state.platforms)
  const started = useMobileStore((state) => state.previewFor === workspaceId)
  const ready = useServerReady(started)
  const [chosen, setChosen] = useState<MobilePlatform>('ios')
  const [revision, setRevision] = useState(0)

  const platform = platforms.includes(chosen) ? chosen : (platforms[0] ?? chosen)
  const phone = PHONES[platform]
  const width = phone.width + 2 * phone.border
  const height = phone.height + 2 * phone.border
  const { ref, scale } = useFit(width, height)

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2 p-2">
      <div className="flex shrink-0 items-center justify-center gap-1">
        {platforms.length > 1 &&
          platforms.map((entry) => (
            <button
              key={entry}
              type="button"
              aria-pressed={platform === entry}
              onClick={() => setChosen(entry)}
              className="text-label h-control hover:bg-hover aria-pressed:bg-pressed focus-visible:shadow-focus rounded-sm px-2 outline-none"
            >
              {PHONES[entry].label}
            </button>
          ))}
        {started && (
          <>
            <IconButton
              label={tr('Reload App')}
              icon={RotateCw}
              onClick={() => setRevision((value) => value + 1)}
            />
            <IconButton
              label={tr('Stop Preview')}
              icon={Square}
              onClick={() => useMobileStore.getState().stopPreview()}
            />
          </>
        )}
      </div>

      <div ref={ref} className="flex min-h-0 flex-1 items-center justify-center overflow-hidden">
        {/* Takes the scaled size in the layout; the phone inside is drawn at full size. */}
        <div className="relative shrink-0" style={{ width: width * scale, height: height * scale }}>
          <div
            className="absolute top-0 left-0 origin-top-left overflow-hidden bg-white shadow-lg"
            style={{
              width,
              height,
              borderRadius: phone.radius,
              border: `${phone.border}px solid #111`,
              transform: `scale(${scale})`,
            }}
          >
            <div
              aria-hidden="true"
              className="flex items-center justify-center"
              style={{ height: STATUS_BAR }}
            >
              <div
                className="rounded-full bg-black"
                style={platform === 'ios' ? { width: 120, height: 32 } : { width: 18, height: 18 }}
              />
            </div>
            {ready ? (
              <iframe
                key={revision}
                title={tr('App on the phone')}
                src={MOBILE_PREVIEW_ORIGIN}
                // Its own origin (localhost), never the one of the IDE.
                sandbox="allow-scripts allow-same-origin"
                referrerPolicy="no-referrer"
                className="block w-full border-0"
                style={{ height: phone.height - STATUS_BAR }}
              />
            ) : (
              <div
                className="flex flex-col items-center justify-center gap-4 px-8 text-center text-neutral-700"
                style={{ height: phone.height - STATUS_BAR }}
              >
                {started ? (
                  <p role="status" className="text-lg">
                    {tr(
                      'Starting the app… The first run downloads packages and takes a few minutes. Progress is in the terminal.',
                    )}
                  </p>
                ) : (
                  <button
                    type="button"
                    onClick={() => void useMobileStore.getState().startPreview()}
                    className="bg-accent-purple text-on-accent focus-visible:shadow-focus rounded-lg px-6 py-4 text-xl font-medium outline-none"
                  >
                    {tr('Show Phone Preview')}
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      <p className="text-label text-fg-muted shrink-0 text-center">
        {tr(
          'This preview shows the web version of the app. Native features work only on a real phone or emulator.',
        )}
      </p>
    </div>
  )
}
