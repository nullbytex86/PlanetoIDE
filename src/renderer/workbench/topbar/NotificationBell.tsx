import {
  ArrowUpCircle,
  Bell,
  CheckCheck,
  ExternalLink,
  GitBranch,
  Hammer,
  RefreshCw,
  RotateCcw,
  Sparkles,
  X,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { cx } from '../../components/ui/cx'
import { Tooltip } from '../../components/ui/Tooltip'
import { useUpdatesStore } from '../../state/updatesStore'

export function NotificationBell() {
  const state = useUpdatesStore((s) => s.state)
  const load = useUpdatesStore((s) => s.load)
  const check = useUpdatesStore((s) => s.check)
  const rebuildLocal = useUpdatesStore((s) => s.rebuildLocal)
  const relaunch = useUpdatesStore((s) => s.relaunch)
  const setRepo = useUpdatesStore((s) => s.setRepo)
  const markAllRead = useUpdatesStore((s) => s.markAllRead)
  const openRelease = useUpdatesStore((s) => s.openRelease)

  const [open, setOpen] = useState(false)
  const [showRepoConfig, setShowRepoConfig] = useState(false)
  const [repoDraft, setRepoDraft] = useState('')
  const [bannerDismissed, setBannerDismissed] = useState(false)
  const btnRef = useRef<HTMLButtonElement>(null)
  const [anchor, setAnchor] = useState<{ right: number; top: number }>({ right: 120, top: 40 })

  useEffect(() => {
    void load()
  }, [load])

  useEffect(() => {
    if (!open) return
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as HTMLElement | null
      if (target?.closest('[data-notifications-popover]') || btnRef.current?.contains(target)) {
        return
      }
      setOpen(false)
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    window.addEventListener('pointerdown', onPointerDown)
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('pointerdown', onPointerDown)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  const unreadCount = state.notifications.filter((n) => !n.read).length

  const toggleOpen = () => {
    if (!open && btnRef.current) {
      const rect = btnRef.current.getBoundingClientRect()
      setAnchor({ right: Math.max(12, window.innerWidth - rect.right), top: rect.bottom + 6 })
      setRepoDraft(state.githubRepo)
    }
    setOpen((v) => !v)
  }

  return (
    <>
      <Tooltip text="Powiadomienia i aktualizacje" side="bottom">
        <button
          ref={btnRef}
          type="button"
          aria-label="Powiadomienia i aktualizacje"
          aria-expanded={open}
          aria-haspopup="dialog"
          onClick={toggleOpen}
          className={cx(
            'app-no-drag relative mr-1 flex size-7 items-center justify-center rounded-[7px] text-[#999BA8] transition-colors duration-150 outline-none hover:bg-[#1A1B21] hover:text-[#F4F4F6]',
            open && 'bg-[#1A1B21] text-[#F4F4F6]',
          )}
        >
          <Bell aria-hidden="true" className="size-4" strokeWidth={1.75} />
          {(unreadCount > 0 || state.pendingRestart) && (
            <span
              aria-hidden="true"
              className="absolute top-1 right-1 flex size-2 rounded-full bg-[#BC93FF] shadow-[0_0_6px_rgba(188,147,255,0.8)]"
            />
          )}
        </button>
      </Tooltip>

      {/* Popover with Notifications, Changelog, Local Self-Update & GitHub Releases */}
      {open &&
        createPortal(
          <div
            role="dialog"
            aria-label="Powiadomienia i aktualizacje"
            data-notifications-popover
            style={{ top: anchor.top, right: anchor.right }}
            className="shadow-popover z-popover fixed flex w-[370px] max-w-[calc(100vw-24px)] flex-col overflow-hidden rounded-[12px] border border-[rgba(255,255,255,0.1)] bg-[#14151C] text-[#F4F4F6]"
          >
            {/* Header */}
            <header className="flex items-center justify-between gap-2 border-b border-[rgba(255,255,255,0.08)] px-3.5 py-2.5">
              <div className="flex items-center gap-2">
                <Bell aria-hidden="true" className="size-4 text-[#BC93FF]" />
                <h3 className="text-[13px] font-semibold">Powiadomienia</h3>
                <span className="rounded-[5px] border border-[rgba(255,255,255,0.08)] bg-[#1A1B21] px-1.5 py-[1px] font-mono text-[10px] text-[#999BA8]">
                  v{state.currentVersion}
                </span>
              </div>
              <div className="flex items-center gap-1">
                <Tooltip text="Sprawdź aktualizacje" side="bottom">
                  <button
                    type="button"
                    aria-label="Sprawdź aktualizacje"
                    disabled={state.checking}
                    onClick={() => void check()}
                    className="flex size-7 items-center justify-center rounded-[7px] text-[#999BA8] transition-colors hover:bg-[#1A1B21] hover:text-[#F4F4F6]"
                  >
                    <RefreshCw
                      aria-hidden="true"
                      className={cx('size-3.5', state.checking && 'animate-spin text-[#BC93FF]')}
                    />
                  </button>
                </Tooltip>
                {unreadCount > 0 && (
                  <Tooltip text="Oznacz jako przeczytane" side="bottom">
                    <button
                      type="button"
                      aria-label="Oznacz jako przeczytane"
                      onClick={() => void markAllRead()}
                      className="flex size-7 items-center justify-center rounded-[7px] text-[#999BA8] transition-colors hover:bg-[#1A1B21] hover:text-[#F4F4F6]"
                    >
                      <CheckCheck aria-hidden="true" className="size-3.5" />
                    </button>
                  </Tooltip>
                )}
                <Tooltip text="Konfiguruj GitHub Releases" side="bottom">
                  <button
                    type="button"
                    aria-label="Konfiguruj GitHub Releases"
                    onClick={() => setShowRepoConfig((v) => !v)}
                    className={cx(
                      'flex size-7 items-center justify-center rounded-[7px] text-[#999BA8] transition-colors hover:bg-[#1A1B21] hover:text-[#F4F4F6]',
                      showRepoConfig && 'bg-[#1A1B21] text-[#BC93FF]',
                    )}
                  >
                    <GitBranch aria-hidden="true" className="size-3.5" />
                  </button>
                </Tooltip>
              </div>
            </header>

            {/* Optional GitHub Repo Slug Configuration */}
            {showRepoConfig && (
              <div className="flex flex-col gap-1.5 border-b border-[rgba(255,255,255,0.08)] bg-[#111216] px-3.5 py-2.5">
                <span className="text-[11px] font-medium text-[#999BA8]">
                  Repozytorium GitHub Releases (np. login/PlanetoIDE)
                </span>
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={repoDraft}
                    onChange={(e) => setRepoDraft(e.target.value)}
                    placeholder="owner/PlanetoIDE"
                    className="h-7 min-w-0 flex-1 rounded-[7px] border border-[rgba(255,255,255,0.1)] bg-[#1A1B21] px-2 text-[12px] text-[#F4F4F6] placeholder:text-[#727885] outline-none focus:border-[#BC93FF]/60"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      void setRepo(repoDraft).then(() => {
                        setShowRepoConfig(false)
                        if (repoDraft.trim()) void check()
                      })
                    }}
                    className="h-7 rounded-[7px] bg-[#BC93FF] px-2.5 text-[11.5px] font-semibold text-[#111216] hover:opacity-90"
                  >
                    Zapisz
                  </button>
                </div>
              </div>
            )}

            {/* Self-Update Action when editing PlanetoIDE inside PlanetoIDE */}
            {state.isSelfProject && (
              <div className="flex items-center justify-between gap-2 border-b border-[rgba(255,255,255,0.08)] bg-[#BC93FF]/[0.07] px-3.5 py-2.5">
                <div className="min-w-0">
                  <p className="text-[12px] font-semibold text-[#F4F4F6]">Tryb edycji PlanetoIDE</p>
                  <p className="text-[11px] text-[#999BA8]">
                    {state.selfUpdateSupported
                      ? 'Zbuduj zmiany z kodu i zaktualizuj uruchomione IDE'
                      : 'Wersja portable nie może aktualizować samej siebie'}
                  </p>
                </div>
                {state.selfUpdateSupported && (
                  <button
                    type="button"
                    disabled={state.rebuilding}
                    onClick={() => void rebuildLocal()}
                    className="disabled:opacity-disabled inline-flex h-7 shrink-0 items-center gap-1.5 rounded-[7px] bg-[#BC93FF] px-2.5 text-[11.5px] font-semibold text-[#111216] transition-opacity hover:opacity-90"
                  >
                    <Hammer
                      aria-hidden="true"
                      className={cx('size-3.5', state.rebuilding && 'animate-pulse')}
                    />
                    <span>{state.rebuilding ? 'Budowanie...' : 'Zbuduj i zaktualizuj'}</span>
                  </button>
                )}
              </div>
            )}

            {state.error && (
              <div className="max-h-40 overflow-y-auto border-b border-[#EF4444]/30 bg-[#EF4444]/10 px-3.5 py-2 text-[11.5px] whitespace-pre-wrap text-[#F87171]">
                {state.error}
              </div>
            )}

            {/* Notifications Feed */}
            <div className="panel-thin-scroll max-h-[360px] overflow-y-auto p-2.5">
              {state.notifications.length === 0 ? (
                <p className="py-8 text-center text-[12px] text-[#727885]">Brak powiadomień</p>
              ) : (
                <ul className="flex flex-col gap-2">
                  {state.notifications.map((item) => (
                    <li
                      key={item.id}
                      className={cx(
                        'rounded-[10px] border p-3 transition-colors',
                        !item.read
                          ? 'border-[#BC93FF]/40 bg-[#BC93FF]/[0.07]'
                          : 'border-[rgba(255,255,255,0.07)] bg-[#1A1B21]/75',
                      )}
                    >
                      <div className="mb-1 flex items-start justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-1.5">
                          {item.kind === 'github-release' || item.kind === 'local-update' ? (
                            <ArrowUpCircle
                              aria-hidden="true"
                              className="size-4 shrink-0 text-[#BC93FF]"
                            />
                          ) : (
                            <Sparkles
                              aria-hidden="true"
                              className="size-4 shrink-0 text-[#BC93FF]"
                            />
                          )}
                          <span className="truncate text-[13px] font-semibold text-[#F4F4F6]">
                            {item.title}
                          </span>
                        </div>
                        <span className="shrink-0 rounded-[5px] border border-[rgba(255,255,255,0.1)] bg-[#111216] px-1.5 py-[1px] font-mono text-[10px] text-[#999BA8]">
                          {item.version}
                        </span>
                      </div>

                      <p className="text-[12px] leading-[1.45] text-[#B4B8C5]">{item.summary}</p>

                      {item.changelog.length > 0 && (
                        <ul className="mt-2 flex flex-col gap-1 border-t border-[rgba(255,255,255,0.06)] pt-2">
                          {item.changelog.map((line, i) => (
                            <li
                              key={i}
                              className="flex items-start gap-1.5 text-[11.5px] leading-[1.4] text-[#999BA8]"
                            >
                              <span
                                aria-hidden="true"
                                className="mt-1.5 size-1 shrink-0 rounded-full bg-[#BC93FF]"
                              />
                              <span>{line}</span>
                            </li>
                          ))}
                        </ul>
                      )}

                      {(item.requiresRestart || item.releaseUrl) && (
                        <div className="mt-2.5 flex items-center gap-2">
                          {item.requiresRestart && (
                            <button
                              type="button"
                              onClick={() => void relaunch()}
                              className="inline-flex h-7 items-center gap-1.5 rounded-[7px] bg-[#BC93FF] px-2.5 text-[11.5px] font-semibold text-[#111216] hover:opacity-90"
                            >
                              <RotateCcw aria-hidden="true" className="size-3.5" />
                              Uruchom ponownie teraz
                            </button>
                          )}
                          {item.releaseUrl && (
                            <button
                              type="button"
                              onClick={() => {
                                if (item.releaseUrl) void openRelease(item.releaseUrl)
                              }}
                              className="inline-flex h-7 items-center gap-1.5 rounded-[7px] border border-[rgba(255,255,255,0.14)] bg-[#111216] px-2.5 text-[11.5px] font-medium text-[#F4F4F6] hover:border-[#BC93FF]/50"
                            >
                              <ExternalLink aria-hidden="true" className="size-3.5" />
                              Otwórz wydanie na GitHub
                            </button>
                          )}
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>,
          document.body,
        )}

      {/* Floating Restart Required Toast when a new build/update is ready */}
      {state.pendingRestart &&
        !bannerDismissed &&
        createPortal(
          <div
            role="status"
            className="shadow-popover z-toast fixed right-4 bottom-10 flex max-w-sm items-center gap-3 rounded-[10px] border border-[#BC93FF]/50 bg-[#181922] px-3.5 py-2.5 text-[#F4F4F6]"
          >
            <ArrowUpCircle aria-hidden="true" className="size-5 shrink-0 text-[#BC93FF]" />
            <div className="min-w-0 flex-1">
              <p className="text-[12.5px] font-semibold">Aktualizacja gotowa</p>
              <p className="text-[11px] text-[#999BA8]">Uruchom ponownie, aby zastosować zmiany.</p>
            </div>
            <button
              type="button"
              onClick={() => void relaunch()}
              className="inline-flex h-7 shrink-0 items-center gap-1 rounded-[7px] bg-[#BC93FF] px-2.5 text-[11.5px] font-semibold text-[#111216] hover:opacity-90"
            >
              <RotateCcw aria-hidden="true" className="size-3" />
              Restartuj
            </button>
            <button
              type="button"
              aria-label="Zamknij komunikat"
              onClick={() => setBannerDismissed(true)}
              className="text-[#999BA8] hover:text-[#F4F4F6]"
            >
              <X aria-hidden="true" className="size-3.5" />
            </button>
          </div>,
          document.body,
        )}
    </>
  )
}
