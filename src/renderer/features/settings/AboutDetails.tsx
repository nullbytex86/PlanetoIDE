/** Logo, versions, license and links: the "About" tab and the Help > About dialog. */
import { BookOpen, Bug, CodeXml, Scale, type LucideIcon } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { AppLink, SystemInfo } from '@shared/app'
import logo from '../../assets/brand/logo-small.svg'
import { useT } from '../../i18n'
import { tr } from '../../i18n/tr'
import { isMac } from '../../platform'
import { planeto } from '../../services/planeto'
import { useShellStore } from '../../workbench/commands/shellStore'

export function AboutDetails() {
  useT()
  const info = useShellStore((state) => state.appInfo)
  const [system, setSystem] = useState<SystemInfo | null>(null)

  useEffect(() => {
    let current = true
    void planeto.system?.getSystemInfo().then((result) => {
      if (current && result.ok) setSystem(result.value)
    })
    return () => {
      current = false
    }
  }, [])

  const rows: readonly (readonly [string, string])[] = info
    ? [
        [tr('Version'), info.version],
        ['Electron', info.versions.electron],
        ['Chromium', info.versions.chrome],
        ['Node.js', info.versions.node],
        [
          tr('System'),
          system
            ? `${isMac ? 'macOS' : 'Windows'} ${system.osVersion} (${system.architecture})`
            : info.platform,
        ],
        [tr('License'), 'MIT'],
      ]
    : []

  const links: readonly (readonly [AppLink, string, LucideIcon])[] = [
    ['repository', 'GitHub', CodeXml],
    ['issues', tr('Report a problem'), Bug],
    ['documentation', tr('Documentation'), BookOpen],
    ['license', tr('License'), Scale],
  ]

  return (
    <div className="text-body flex flex-col gap-3">
      <div className="flex items-center gap-3">
        <img src={logo} alt="" className="size-12" />
        <div>
          <p className="font-semibold">PlanetoIDE</p>
          <p className="text-fg-secondary">{tr('Vibe Coding & Flow State Studio')}</p>
        </div>
      </div>
      {info === null ? (
        <p className="text-label text-fg-secondary">{tr('Browser preview')}</p>
      ) : (
        <dl className="text-label select-text">
          {rows.map(([name, value]) => (
            <div key={name} className="border-line flex justify-between gap-3 border-b py-1">
              <dt className="text-fg-secondary">{name}</dt>
              <dd className="text-fg min-w-0 text-right">{value}</dd>
            </div>
          ))}
        </dl>
      )}
      {planeto.system && (
        <div className="flex flex-wrap gap-2">
          {links.map(([link, label, Icon]) => (
            <button
              key={link}
              type="button"
              onClick={() => void planeto.system?.openLink(link)}
              className="border-line-control bg-card text-label text-fg hover:bg-hover focus-visible:shadow-focus-inset h-control inline-flex items-center gap-1.5 rounded-sm border px-2.5 font-medium outline-none"
            >
              <Icon aria-hidden="true" className="size-3.5" />
              {label}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
